// Instant tier for one request: read it from JSM, extract its signature (Haiku 5.5), group it, store everything.
// Safe to run twice for the same request (async events are delivered at least once), and safe to stop anywhere:
// a request is ingested only when its membership, decision, the id sequence and its ingest number are committed
// together (one journal entry, see ./state.ts).
//
// Identity comes from Jira: the requester is the reporter's account id, the organizations are the reporter's JSM
// organizations. The `pileup.seed` issue property (demo replay metadata, editable by anyone who can edit the issue)
// is read only in demo mode (PILEUP_DEMO=1), and only for what Jira cannot express: the original time, site and
// channel, each validated.
//
// A request from the in-app demo load (its key is in demo_requests, which only the app writes) is read with the
// demo row's time, site, channel and requester instead: the Jira reporter is the agent who loaded the demo. The
// reporter stays the stored account (sending and the portal check it), and the demo email is the requester's
// identity for grouping and counting (requester_key).
import { addTicket, llmAdjudicator, llmSignatureExtractor, SIGNATURE_MODEL, TransientLlmError, type Llm, type Ticket } from '../core/index';
import { now } from './clock';
import { getRequest, getSeedMeta, organizationsOf, type JsmRequest } from './jira';
import { forgeLlm } from './llm';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { commit, loadEngine, signedFromRows, withEngineLock } from './state';

export type IngestResult = 'ingested' | 'duplicate' | 'not_jsm' | 'incident' | 'moved';

/** "2026-12-10T08:00:00+0100" (JSM) -> "2026-12-10T08:00:00+01:00", the form the core and the eval use. */
export function normalizeIso(s: string): string {
  return s.replace(/\.\d{3}(?=[+-]\d{2}:?\d{2}$|Z$)/, '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
}

/** Flattens an ADF document to plain text; strings pass through. */
export function plainText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (!v || typeof v !== 'object') return '';
  const n = v as { type?: string; text?: string; content?: unknown[] };
  if (n.type === 'text') return n.text ?? '';
  const parts = (n.content ?? []).map(plainText);
  return n.type === 'doc' ? parts.join('\n') : parts.join(n.type === 'paragraph' ? '' : '\n');
}

function field(req: JsmRequest, id: string): unknown {
  return req.requestFieldValues?.find((f) => f.fieldId === id)?.value;
}

export const demoMode = () => process.env.PILEUP_DEMO === '1';

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export interface ValidSeed {
  id: string;
  created: string;
  site: string;
  channel: 'portal' | 'email';
}

/** The seed property's fields the app uses, validated; null when it is missing or malformed in any way. */
export function validSeed(v: unknown): ValidSeed | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (r.v !== 1) return null;
  if (typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(r.id)) return null;
  if (typeof r.created !== 'string' || !ISO_WITH_OFFSET.test(r.created) || !Number.isFinite(Date.parse(r.created))) return null;
  const y = new Date(Date.parse(r.created)).getUTCFullYear();
  if (y < 2000 || y > 2100) return null;
  if (typeof r.site !== 'string' || r.site.length > 255) return null;
  if (r.channel !== 'portal' && r.channel !== 'email') return null;
  return { id: r.id, created: r.created, site: r.site, channel: r.channel };
}

/** In demo mode, a request this young without its seed property may be one the seeder has not marked yet. */
const SEED_GRACE_MS = 3 * 60_000;

/** The ingest needs more time (the seeder's marker is not written yet): the worker retries the job. */
export class RetryLater extends Error {
  readonly transient = true;
}

export async function ingestRequest(issueKey: string, projectKeyHint?: string, llm: Llm = forgeLlm): Promise<IngestResult> {
  await ensureSchema();
  let row = await repo.getTicket(issueKey);
  if (row?.ingest_seq !== null && row?.ingest_seq !== undefined) return 'duplicate';
  if (await repo.isIncidentIssue(issueKey)) return 'incident';
  const projectKey = row?.project_key ?? projectKeyHint ?? issueKey.replace(/-\d+$/, '');

  if (!row) {
    const req = await getRequest(issueKey);
    if (!req) return 'not_jsm';
    // A request moved before this job ran answers under its new key (and maybe another project): not this one.
    if (req.issueKey && req.issueKey !== issueKey) return 'moved';
    const young = Date.now() - req.createdDate.epochMillis < SEED_GRACE_MS;
    // Read in this order: no create pending first, then no row, means this request is not a demo request (the
    // load writes its intent before the POST and the key after it).
    const pending = await repo.demoCreatePending(projectKey);
    const demoRow = await repo.demoRequestByKey(issueKey);
    const demo = demoRow && demoRow.project_key === projectKey ? demoRow : null;
    let seed: ValidSeed | null = demo ? { id: demo.seed_id, created: demo.created, site: demo.site, channel: demo.channel === 'email' ? 'email' : 'portal' } : null;
    if (!demo && pending && young) throw new RetryLater(`${issueKey}: waiting for the demo load to record it`);
    if (!demo && demoMode()) {
      seed = validSeed(await getSeedMeta(issueKey));
      if (!seed && young) throw new RetryLater(`${issueKey}: waiting for its demo marker`);
    }
    const accountId = req.reporter?.accountId ?? null;
    const orgs = accountId && !demo ? (await organizationsOf(accountId)).sort((a, b) => Number(a.id) - Number(b.id) || a.id.localeCompare(b.id)) : [];
    const email = demo ? demo.requester_email.toLowerCase() : (req.reporter?.emailAddress ?? '').toLowerCase();
    const created = seed?.created ?? normalizeIso(req.createdDate.iso8601);
    const ticket: Ticket = {
      id: issueKey,
      created,
      requester: demo ? { name: demo.requester_name, email, org: demo.requester_org } : { name: req.reporter?.displayName ?? 'Unknown', email, org: orgs[0]?.name ?? '' },
      site: seed?.site ?? '',
      channel: seed?.channel ?? 'portal',
      summary: plainText(field(req, 'summary')).slice(0, 512),
      description: plainText(field(req, 'description')),
    };
    await repo.upsertTicket({
      issue_key: issueKey,
      issue_id: req.issueId ? String(req.issueId) : null,
      project_key: projectKey,
      created: ticket.created,
      created_ms: Date.parse(ticket.created),
      requester_name: ticket.requester.name,
      requester_email: email,
      requester_org: ticket.requester.org,
      requester_org_ids: demo ? null : JSON.stringify(orgs.map((o) => o.id)),
      requester_account: accountId,
      requester_key: demo ? email : null,
      site: ticket.site,
      channel: ticket.channel,
      summary: ticket.summary,
      description: ticket.description,
      seed_id: seed?.id ?? null,
      ingested_ms: now(),
    });
    row = (await repo.getTicket(issueKey))!;
  }

  let [sigRow] = await repo.signaturesByKeys([issueKey]);
  if (!sigRow) {
    let usage = { input_tokens: 0, output_tokens: 0 };
    const extract = llmSignatureExtractor(llm, {
      onUsage: (u) => (usage = { input_tokens: usage.input_tokens + u.input_tokens, output_tokens: usage.output_tokens + u.output_tokens }),
      onError: (_t, e) => console.warn(`signature ${issueKey}: ${String(e).slice(0, 300)}`),
    });
    // A transient failure throws here: nothing is stored, and the job is retried.
    const signed = await extract(signedFromRows(row, undefined).ticket);
    const full = {
      issue_key: issueKey,
      project_key: projectKey,
      sig: signed.signature ? JSON.stringify(signed.signature) : null,
      needs_look: signed.needs_look ? 1 : 0,
      model: SIGNATURE_MODEL,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      extracted_ms: now(),
    };
    await repo.upsertSignature(full);
    sigRow = full;
  }

  const ticketRow = row;
  const signed = signedFromRows(ticketRow, sigRow);
  return withEngineLock(
    projectKey,
    async () => {
      const fresh = await repo.getTicket(issueKey);
      if (!fresh) return 'duplicate' as const; // deleted meanwhile
      if (fresh.ingest_seq !== null && fresh.ingest_seq !== undefined) return 'duplicate' as const;
      const loaded = await loadEngine(projectKey, ticketRow.created_ms, { tickets: [issueKey] });
      const n = Number(loaded.meta.ingest_seq ?? 0) + 1;
      if (loaded.state.clusters.some((c) => c.members.some((m) => m.ticket.id === issueKey))) {
        // Placed before ingest numbers existed (an upgraded install): give it its number, never place it twice.
        await commit(projectKey, null, repo.ingestedStmts(projectKey, issueKey, n, ticketRow.created_ms), now());
        return 'duplicate' as const;
      }
      // A transient adjudication failure throws here, before anything is committed.
      await addTicket(loaded.state, signed, { adjudicate: llmAdjudicator(llm) });
      await commit(projectKey, loaded, repo.ingestedStmts(projectKey, issueKey, n, ticketRow.created_ms), now());
      return 'ingested' as const;
    },
    { waitMs: 20_000 },
  );
}

/**
 * A request edited in Jira (summary, description, reporter): the stored copy follows. A new reporter brings their own
 * organizations. New text makes the signature (order numbers, quoted error, gist) stale: it is dropped at once, so
 * nothing derived from the old text is shown, and extracted again from the new text. The grouping stays as it is.
 */
export async function refreshRequest(issueKey: string, llm: Llm = forgeLlm): Promise<'refreshed' | 'unknown' | 'gone'> {
  const row = await repo.getTicket(issueKey);
  if (!row) return 'unknown';
  const req = await getRequest(issueKey);
  if (!req || (req.issueKey && req.issueKey !== issueKey)) return 'gone';
  const summary = plainText(field(req, 'summary')).slice(0, 512);
  const description = plainText(field(req, 'description'));
  const account = req.reporter?.accountId ?? null;
  // A demo request keeps its demo requester (requester_key); only the reporter account follows Jira.
  const demo = !!row.requester_key;
  const orgs = !demo && account !== row.requester_account ? (account ? (await organizationsOf(account)).sort((a, b) => Number(a.id) - Number(b.id) || a.id.localeCompare(b.id)) : []) : null;
  const textChanged = summary !== row.summary || description !== row.description;
  if (textChanged) await repo.deleteSignature(issueKey);
  await repo.refreshTicket(issueKey, {
    summary,
    description,
    requester_name: demo ? row.requester_name : req.reporter?.displayName ?? 'Unknown',
    requester_email: demo ? row.requester_email : (req.reporter?.emailAddress ?? '').toLowerCase(),
    requester_account: account,
    ...(orgs ? { requester_org: orgs[0]?.name ?? '', requester_org_ids: JSON.stringify(orgs.map((o) => o.id)) } : {}),
  });
  if (!row.issue_id && req.issueId) await repo.setIssueId(issueKey, String(req.issueId));
  if (textChanged || !(await repo.signaturesByKeys([issueKey])).length) {
    const fresh = (await repo.getTicket(issueKey))!;
    const signed = await llmSignatureExtractor(llm)(signedFromRows(fresh, undefined).ticket);
    await repo.upsertSignature({
      issue_key: issueKey,
      project_key: row.project_key,
      sig: signed.signature ? JSON.stringify(signed.signature) : null,
      needs_look: signed.needs_look ? 1 : 0,
      model: SIGNATURE_MODEL,
      input_tokens: 0,
      output_tokens: 0,
      extracted_ms: now(),
    });
  }
  return 'refreshed';
}

export { TransientLlmError };
