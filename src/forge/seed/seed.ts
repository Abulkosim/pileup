// Demo seeder: replays a synthetic set (data/<set>/raw.json) as real JSM requests on a demo site, through REST,
// as the site admin running it. Not part of the Forge bundle (no handler imports it).
//
// Idempotent: every request it creates carries the issue property `pileup.seed` with the source ticket id, and a
// rerun first lists the project's issues with that property and skips what exists. A request whose property write
// was lost (crash between the two calls) is adopted by exact summary and reporter instead of being created twice.
//
// The property also carries the source ticket's time, site, channel and requester, which the app reads instead of
// Jira's own creation time: a replay takes minutes, but Pileup should see the set's real timeline (shifted so the
// last request is "now" with --anchor now). Labels are never sent; only ticket fields are.
//
// Usage (dry run first; it only reads):
//   JIRA_API_TOKEN=... npx tsx src/forge/seed/seed.ts --site https://<demo>.atlassian.net --email you@example.com \
//     --project SUP [--set dev] [--anchor now|original] [--delay-ms 1500] [--limit N] [--dry-run]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Ticket } from '../../core/index';
import { anchorDelta, onlySummaryAndDescription, preferredRequestTypes, SEED_PROPERTY, shiftIso, type SeedMeta } from './meta';

export { shiftIso };

export type Http = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }>;

export interface SeedOptions {
  http: Http;
  projectKey: string;
  tickets: Ticket[];
  dryRun: boolean;
  /** 'now': shift every time so the last ticket is at nowMs (gaps kept). 'original': keep the set's times. */
  anchor: 'now' | 'original';
  nowMs?: number;
  delayMs?: number;
  requestTypeName?: string;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

export interface SeedReport {
  dryRun: boolean;
  serviceDeskId: string;
  requestTypeId: string;
  alreadySeeded: number;
  adopted: string[];
  created: { id: string; key: string }[];
  wouldCreate: string[];
  customersCreated: string[];
  orgsCreated: string[];
}

const EXPERIMENTAL = { 'X-ExperimentalApi': 'opt-in' };

function ok(r: { status: number; json: any }, what: string) {
  if (r.status < 200 || r.status >= 300) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
  return r.json;
}

async function paged<T>(http: Http, path: string, headers?: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  for (let start = 0; start < 10_000; ) {
    const sep = path.includes('?') ? '&' : '?';
    const page = ok(await http('GET', `${path}${sep}start=${start}&limit=50`, undefined, headers), `GET ${path}`);
    const values: T[] = page.values ?? [];
    out.push(...values);
    if (page.isLastPage !== false || !values.length) break;
    start += values.length;
  }
  return out;
}

interface ExistingIssue {
  key: string;
  summary: string;
  reporter: string | null;
  /** Who raised it: the seeder's own account for a replayed request, the customer for a genuine one. */
  creator: string | null;
  seed: SeedMeta | null;
}

async function existingIssues(http: Http, projectKey: string): Promise<ExistingIssue[]> {
  const out: ExistingIssue[] = [];
  let token: string | undefined;
  for (let i = 0; i < 200; i++) {
    const page = ok(
      await http('POST', '/rest/api/3/search/jql', {
        jql: `project = "${projectKey}" ORDER BY created ASC`,
        fields: ['summary', 'reporter', 'creator'],
        properties: [SEED_PROPERTY],
        maxResults: 100,
        ...(token ? { nextPageToken: token } : {}),
      }),
      'search issues',
    );
    for (const is of page.issues ?? []) {
      const seed = is.properties?.[SEED_PROPERTY];
      out.push({ key: is.key, summary: is.fields?.summary ?? '', reporter: is.fields?.reporter?.accountId ?? null, creator: is.fields?.creator?.accountId ?? null, seed: seed?.v === 1 ? seed : null });
    }
    token = page.nextPageToken;
    if (!token || page.isLast) break;
  }
  return out;
}

export async function seed(o: SeedOptions): Promise<SeedReport> {
  const { http } = o;
  const log = o.log ?? (() => {});
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const desks = await paged<{ id: string; projectKey: string }>(http, '/rest/servicedeskapi/servicedesk');
  const desk = desks.find((d) => d.projectKey === o.projectKey);
  if (!desk) throw new Error(`${o.projectKey} is not a service project on this site`);
  const types = await paged<{ id: string; name: string }>(http, `/rest/servicedeskapi/servicedesk/${desk.id}/requesttype`);
  type Rt = { id: string; name: string };
  const fieldsOf = async (rt: Rt) => (ok(await http('GET', `/rest/servicedeskapi/servicedesk/${desk.id}/requesttype/${rt.id}/field`), 'request type fields').requestTypeFields ?? []) as { fieldId: string; required: boolean }[];
  let rt: Rt | undefined;
  if (o.requestTypeName) {
    rt = types.find((t) => t.name.toLowerCase() === o.requestTypeName!.toLowerCase());
    if (!rt) throw new Error(`no request type "${o.requestTypeName}" in ${o.projectKey}`);
    const fields = await fieldsOf(rt);
    if (!onlySummaryAndDescription(fields)) {
      const extraRequired = fields.filter((f) => f.required && !['summary', 'description'].includes(f.fieldId));
      throw new Error(`request type "${rt.name}" requires ${extraRequired.map((f) => f.fieldId).join(', ')}; pick another with --request-type`);
    }
  } else {
    // Support-like types first, billing and licensing last (meta.ts), and only one that needs nothing but the text.
    for (const t of preferredRequestTypes(types)) {
      if (onlySummaryAndDescription(await fieldsOf(t))) {
        rt = t;
        break;
      }
    }
    if (!rt) throw new Error(`no request type in ${o.projectKey} needs only a summary and a description; pick one with --request-type`);
  }
  log(`service desk ${desk.id}, request type "${rt.name}" (${rt.id})`);

  const sorted = [...o.tickets].sort((a, b) => Date.parse(a.created) - Date.parse(b.created) || a.id.localeCompare(b.id));
  const delta = o.anchor === 'now' && sorted.length ? anchorDelta(sorted.map((t) => t.created), o.nowMs ?? Date.now()) : 0;

  const existing = await existingIssues(http, o.projectKey);
  // Only a request this seeder's account raised (on a customer's behalf) can be an orphan of an earlier run.
  const me = (ok(await http('GET', '/rest/api/3/myself'), 'who am I') as { accountId?: string }).accountId ?? null;
  const seeded = new Map(existing.filter((e) => e.seed).map((e) => [e.seed!.id, e.key]));
  const unmarked = existing.filter((e) => !e.seed);
  const todo = sorted.filter((t) => !seeded.has(t.id));
  log(`${seeded.size} already seeded, ${todo.length} to go`);

  const report: SeedReport = {
    dryRun: o.dryRun,
    serviceDeskId: desk.id,
    requestTypeId: rt.id,
    alreadySeeded: sorted.length - todo.length,
    adopted: [],
    created: [],
    wouldCreate: [],
    customersCreated: [],
    orgsCreated: [],
  };
  if (!todo.length) return report;

  // Customers: one portal account per requester email (example.* addresses only in the synthetic sets).
  const accountOf = new Map<string, string>();
  for (const email of [...new Set(todo.map((t) => t.requester.email.toLowerCase()))]) {
    const found = await paged<{ accountId: string; emailAddress?: string }>(http, `/rest/servicedeskapi/servicedesk/${desk.id}/customer?query=${encodeURIComponent(email)}`, EXPERIMENTAL);
    const hit = found.find((c) => c.emailAddress?.toLowerCase() === email);
    if (hit) {
      accountOf.set(email, hit.accountId);
      continue;
    }
    const name = todo.find((t) => t.requester.email.toLowerCase() === email)!.requester.name;
    if (o.dryRun) {
      report.customersCreated.push(email);
      continue;
    }
    const c = ok(await http('POST', '/rest/servicedeskapi/customer', { email, displayName: name }), `create customer ${email}`);
    ok(await http('POST', `/rest/servicedeskapi/servicedesk/${desk.id}/customer`, { accountIds: [c.accountId] }), 'add customer to service desk');
    accountOf.set(email, c.accountId);
    report.customersCreated.push(email);
  }

  // Organizations: one per requester org, with its customers.
  const orgs = await paged<{ id: string; name: string }>(http, '/rest/servicedeskapi/organization');
  for (const name of [...new Set(todo.map((t) => t.requester.org))]) {
    let org = orgs.find((x) => x.name === name);
    if (!org) {
      report.orgsCreated.push(name);
      if (o.dryRun) continue;
      org = ok(await http('POST', '/rest/servicedeskapi/organization', { name }), `create organization ${name}`) as { id: string; name: string };
      orgs.push(org);
      ok(await http('POST', `/rest/servicedeskapi/servicedesk/${desk.id}/organization`, { organizationId: Number(org.id) }), 'add organization to service desk');
    }
    if (o.dryRun) continue;
    const ids = [...new Set(todo.filter((t) => t.requester.org === name).map((t) => accountOf.get(t.requester.email.toLowerCase())!))];
    ok(await http('POST', `/rest/servicedeskapi/organization/${org.id}/user`, { accountIds: ids }), 'add customers to organization');
  }

  for (const t of todo) {
    const meta: SeedMeta = {
      v: 1,
      id: t.id,
      created: shiftIso(t.created, delta),
      site: t.site,
      channel: t.channel,
      org: t.requester.org,
      name: t.requester.name,
      email: t.requester.email,
    };
    if (o.dryRun) {
      report.wouldCreate.push(t.id);
      continue;
    }
    const account = accountOf.get(t.requester.email.toLowerCase())!;
    const orphan = unmarked.find((e) => e.summary === t.summary && e.reporter === account && !!me && e.creator === me);
    let key: string;
    if (orphan) {
      key = orphan.key;
      unmarked.splice(unmarked.indexOf(orphan), 1);
      report.adopted.push(key);
    } else {
      const r = ok(
        await http('POST', '/rest/servicedeskapi/request', {
          serviceDeskId: desk.id,
          requestTypeId: rt.id,
          raiseOnBehalfOf: account,
          isAdfRequest: false,
          requestFieldValues: { summary: t.summary, description: t.description },
        }),
        `create request ${t.id}`,
      );
      key = r.issueKey;
      report.created.push({ id: t.id, key });
    }
    ok(await http('PUT', `/rest/api/3/issue/${key}/properties/${SEED_PROPERTY}`, meta), `mark ${key}`);
    log(`${t.id} -> ${key}`);
    if (o.delayMs) await sleep(o.delayMs);
  }
  return report;
}

// ---------------------------------------------------------------- CLI

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

/** HTTP over fetch with basic auth (Atlassian email + API token), against https://<site>.atlassian.net. */
export function basicAuthHttp(site: string, email: string, token: string): Http {
  const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
  return async (method, path, body, headers) => {
    const res = await fetch(`${site.replace(/\/$/, '')}${path}`, {
      method,
      headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json };
  };
}

async function main(argv: string[]) {
  const site = arg(argv, 'site');
  const email = arg(argv, 'email');
  const projectKey = arg(argv, 'project');
  const token = process.env[arg(argv, 'token-env') ?? 'JIRA_API_TOKEN'];
  if (!site || !email || !projectKey || !token) throw new Error('need --site, --email, --project and the API token in $JIRA_API_TOKEN');
  const set = arg(argv, 'set') ?? 'dev';
  const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
  const raw = JSON.parse(readFileSync(join(root, 'data', set, 'raw.json'), 'utf8')) as { tickets: Ticket[] };
  const limit = arg(argv, 'limit') ? Number(arg(argv, 'limit')) : undefined;
  const report = await seed({
    http: basicAuthHttp(site, email, token),
    projectKey,
    tickets: limit ? [...raw.tickets].sort((a, b) => Date.parse(a.created) - Date.parse(b.created)).slice(0, limit) : raw.tickets,
    dryRun: argv.includes('--dry-run'),
    anchor: arg(argv, 'anchor') === 'original' ? 'original' : 'now',
    delayMs: Number(arg(argv, 'delay-ms') ?? 1500),
    requestTypeName: arg(argv, 'request-type'),
    log: (l) => console.error(l),
  });
  console.log(JSON.stringify({ ...report, created: report.created.length, wouldCreate: report.wouldCreate.length }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(String(e));
    process.exit(1);
  });
}
