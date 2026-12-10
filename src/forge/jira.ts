// Jira and JSM REST calls. Reads and writes the app does for itself go asApp(); every check of what a person may see
// or do goes asUser(), so Jira's own permission and issue-security rules decide.
// Endpoints and scopes: research/forge-build.md section 1.10.
import api, { route } from '@forge/api';
import { SEED_PROPERTY, type SeedMeta } from './seed/meta';

export { SEED_PROPERTY, type SeedMeta };

export class JiraError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    body: string,
  ) {
    super(`Jira ${status} on ${path}: ${body.slice(0, 300)}`);
  }
  /** A 5xx or 429: the call may or may not have taken effect, or may work later. */
  get transient(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

type JiraResponse = Awaited<ReturnType<ReturnType<typeof api.asApp>['requestJira']>>;

// Every call below passes a literal method and a `route` template straight to requestJira, so `forge lint` can
// match each endpoint to the scopes it needs.
async function read<T>(res: JiraResponse, path: string, allow404 = false): Promise<T | null> {
  if (allow404 && res.status === 404) return null;
  if (!res.ok) throw new JiraError(res.status, path, await res.text());
  if (res.status === 204) return null;
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// ---------------------------------------------------------------- requests

export interface JsmRequest {
  issueId?: string;
  issueKey: string;
  serviceDeskId?: string;
  createdDate: { iso8601: string; epochMillis: number };
  reporter?: { accountId?: string; emailAddress?: string; displayName?: string };
  requestFieldValues?: { fieldId: string; value: unknown }[];
}

/** GET /rest/servicedeskapi/request/{key}. Null when the issue is not a JSM request (or not visible to the app). */
export async function getRequest(issueKey: string): Promise<JsmRequest | null> {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}`, { method: 'GET', headers: JSON_HEADERS });
  return read<JsmRequest>(res, 'GET request', true);
}

export async function getSeedMeta(issueKey: string): Promise<unknown> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${SEED_PROPERTY}`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ key: string; value: unknown }>(res, 'GET issue property', true);
  return r?.value ?? null;
}

export interface Org {
  id: string;
  name: string;
}

/** The JSM organizations a customer belongs to (paged). */
export async function organizationsOf(accountId: string): Promise<Org[]> {
  const out: Org[] = [];
  for (let start = 0; start < 1000; ) {
    const res = await api.asApp().requestJira(route`/rest/servicedeskapi/organization?accountId=${accountId}&start=${start}&limit=${50}`, {
      method: 'GET',
      headers: { ...JSON_HEADERS, 'X-ExperimentalApi': 'opt-in' },
    });
    const page = await read<{ values?: { id: string | number; name: string }[]; isLastPage?: boolean }>(res, 'GET organizations');
    const values = page?.values ?? [];
    out.push(...values.map((o) => ({ id: String(o.id), name: o.name })));
    if (page?.isLastPage !== false || !values.length) break;
    start += values.length;
  }
  return out;
}

// ---------------------------------------------------------------- permissions, as the calling user

/** The project permissions of the calling user. Any failure (no consent yet, no access) counts as none. */
export async function myProjectPermissions(projectKey: string, keys: string[]): Promise<Set<string>> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${keys.join(',')}`, { method: 'GET', headers: JSON_HEADERS });
    if (!res.ok) return new Set();
    const r = (await res.json()) as { permissions?: Record<string, { havePermission?: boolean }> };
    return new Set(keys.filter((k) => r.permissions?.[k]?.havePermission === true));
  } catch {
    return new Set();
  }
}

/**
 * The issues (by id) on which the calling user holds every one of `permissions`: Jira's issue-level check, issue
 * security included. Any failure counts as no access.
 */
export async function permittedIssues(issueIds: string[], permissions: string[]): Promise<Set<string>> {
  const ids = [...new Set(issueIds.filter((x) => /^\d+$/.test(x)))];
  const ok = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    try {
      const res = await api.asUser().requestJira(route`/rest/api/3/permissions/check`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ projectPermissions: permissions.map((p) => ({ permissions: [p], issues: part.map(Number) })) }),
      });
      if (!res.ok) continue;
      const r = (await res.json()) as { projectPermissions?: { permission: string; issues?: number[] }[] };
      const per = permissions.map((p) => new Set((r.projectPermissions ?? []).filter((x) => x.permission === p).flatMap((x) => (x.issues ?? []).map(String))));
      for (const id of part) if (per.every((s) => s.has(id))) ok.add(id);
    } catch {
      // no answer: no access
    }
  }
  return ok;
}

export interface IssueBrief {
  id: string;
  key: string;
  projectKey: string;
  issueType: { name: string; subtask: boolean };
}

async function briefOf(res: JiraResponse): Promise<IssueBrief | null> {
  if (res.status === 404 || res.status === 403 || res.status === 401) return null;
  const r = await read<{ id: string; key: string; fields?: { project?: { key?: string }; issuetype?: { name?: string; subtask?: boolean } } }>(res, 'GET issue');
  if (!r) return null;
  return { id: String(r.id), key: r.key, projectKey: r.fields?.project?.key ?? '', issueType: { name: r.fields?.issuetype?.name ?? '', subtask: r.fields?.issuetype?.subtask === true } };
}

/** An issue as the calling user sees it; null when it does not exist or they cannot open it. */
export async function issueAsUser(key: string): Promise<IssueBrief | null> {
  try {
    return await briefOf(await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=${'project,issuetype'}`, { method: 'GET', headers: JSON_HEADERS }));
  } catch {
    return null;
  }
}

/** An issue as the app sees it; null when it no longer exists. */
export async function issueAsApp(key: string): Promise<IssueBrief | null> {
  return briefOf(await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=${'project,issuetype'}`, { method: 'GET', headers: JSON_HEADERS }));
}

// ---------------------------------------------------------------- comments

/** The entity property that carries a delivery's reference on the comment the app posts. */
export const DELIVERY_PROPERTY = 'pileup.delivery';

export interface PostedComment {
  id: string;
  authorId: string | null;
}

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: text.split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
});

/**
 * POSTs a comment the customer sees (a JSM comment without the `sd.public.comment` internal flag is public). The
 * delivery reference rides on the comment as an entity property, written in the same call, so a retry can find
 * exactly this comment. The app account is the author.
 */
export async function postPublicComment(issueKey: string, body: string, ref: string): Promise<PostedComment> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body: adf(body), properties: [{ key: DELIVERY_PROPERTY, value: { ref } }] }),
  });
  const r = await read<{ id: string; author?: { accountId?: string } }>(res, 'POST comment');
  if (!r?.id) throw new Error(`comment on ${issueKey} returned no id`);
  return { id: String(r.id), authorId: r.author?.accountId ?? null };
}

export type FindResult = { found: string } | { absent: true } | { incomplete: string };

/**
 * Looks for the comment carrying `ref`, newest first, written by the app (`appAccountId` when known, else any app
 * account). The search is complete once it reaches comments older than `since` (the POST cannot be older); it is
 * `incomplete` when it stops before that, or a page fails. Only `absent` allows posting again.
 */
export async function findDelivery(issueKey: string, ref: string, since: number, appAccountId: string | null, maxPages = 20): Promise<FindResult> {
  for (let page = 0, start = 0; page < maxPages; page++) {
    let r: { comments?: { id: string; created?: string; author?: { accountId?: string; accountType?: string }; properties?: { key: string; value?: { ref?: string } }[] }[]; total?: number } | null;
    try {
      const res = await api
        .asApp()
        .requestJira(route`/rest/api/3/issue/${issueKey}/comment?orderBy=${'-created'}&expand=${'properties'}&startAt=${start}&maxResults=${100}`, { method: 'GET', headers: JSON_HEADERS });
      r = await read(res, 'GET comments');
    } catch (e) {
      return { incomplete: String((e as Error)?.message ?? e).slice(0, 200) };
    }
    const cs = r?.comments ?? [];
    for (const c of cs) {
      const ours = appAccountId ? c.author?.accountId === appAccountId : c.author?.accountType === 'app';
      if (ours && c.properties?.some((p) => p.key === DELIVERY_PROPERTY && p.value?.ref === ref)) return { found: String(c.id) };
    }
    const oldest = cs.length ? Date.parse(cs[cs.length - 1]!.created ?? '') : NaN;
    if (!cs.length || start + cs.length >= Number(r?.total ?? Infinity)) return { absent: true };
    if (Number.isFinite(oldest) && oldest < since) return { absent: true };
    start += cs.length;
  }
  return { incomplete: `searched ${maxPages} pages of comments without reaching the attempt time` };
}

// ---------------------------------------------------------------- incident issue and links

export interface LinkType {
  id: string;
  name: string;
  inward: string;
  outward: string;
}

/** The link types Pileup accepts between a request and its incident, best first. */
export const INCIDENT_LINK_TYPES = ['Problem/Incident', 'Relates'];

/** The configured incident link type, or null when the site has none of INCIDENT_LINK_TYPES (or no linking). */
export async function pickLinkType(): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issueLinkType`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ issueLinkTypes: LinkType[] }>(res, 'GET issueLinkType', true);
  const types = r?.issueLinkTypes ?? [];
  for (const want of INCIDENT_LINK_TYPES) {
    const t = types.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (t) return t.name;
  }
  return null;
}

/** True when `requestKey` already links to `incidentKey` with link type `typeName`, request inward, incident outward. */
export async function hasIncidentLink(requestKey: string, incidentKey: string, typeName: string): Promise<boolean> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${requestKey}?fields=${'issuelinks'}`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ fields?: { issuelinks?: { type?: { name?: string }; inwardIssue?: { key: string }; outwardIssue?: { key: string } }[] } }>(res, 'GET issue links');
  // Seen from the request, a link where the request is inward lists the incident as its outwardIssue.
  return (r?.fields?.issuelinks ?? []).some((l) => l.outwardIssue?.key === incidentKey && (l.type?.name ?? '').toLowerCase() === typeName.toLowerCase());
}

/** Links a request to its incident (recipe 1.10: inward = the request, outward = the incident). */
export async function linkToIncident(requestKey: string, incidentKey: string, typeName: string): Promise<void> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ inwardIssue: { key: requestKey }, outwardIssue: { key: incidentKey }, type: { name: typeName } }),
  });
  await read(res, 'POST issueLink');
}

interface IssueTypeMeta {
  id: string;
  name: string;
  subtask?: boolean;
}

/** Issue types an incident may have: the one Pileup creates and the ones an agent may name at fold. */
export const INCIDENT_TYPES = ['Incident', 'Problem', 'Major incident', 'Task'];

/** The issue type for the parent incident: Incident, then Problem, then Task. Null when the project has none. */
export async function pickIncidentType(projectKey: string): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ issueTypes?: IssueTypeMeta[]; values?: IssueTypeMeta[] }>(res, 'GET createmeta issuetypes');
  const types = (r?.issueTypes ?? r?.values ?? []).filter((t) => !t.subtask);
  for (const want of ['Incident', 'Problem', 'Task']) {
    const t = types.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (t) return t.id;
  }
  return null;
}

/** Indexed by the manifest's jira:entityProperty module, so JQL can find an incident by its token at any age. */
export const INCIDENT_PROPERTY = 'pileup.incident';

/**
 * Creates the parent incident issue. `token` lets a retry find an issue whose create response was lost. The
 * description names no request: requests are linked, and Jira shows a link only to people who may see both ends.
 */
export async function createIncident(projectKey: string, issueTypeId: string, summary: string, token: string, clusterId: string): Promise<string> {
  const description = 'Pileup found customer requests that share one cause and links each of them to this issue.';
  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      fields: { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary, description: adf(description) },
      properties: [{ key: INCIDENT_PROPERTY, value: { token, clusterId } }],
    }),
  });
  const r = await read<{ key: string }>(res, 'POST issue');
  if (!r?.key) throw new Error('incident create returned no key');
  return r.key;
}

/** The incident this app created with `token`, at any age (JQL on the indexed property). Oldest first if several. */
export async function findIncidentByToken(projectKey: string, token: string): Promise<string | null> {
  const safe = token.replace(/[^0-9a-f-]/gi, '');
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      jql: `project = "${projectKey.replace(/"/g, '')}" AND issue.property[${INCIDENT_PROPERTY}].token = "${safe}" ORDER BY created ASC`,
      fields: ['summary'],
      properties: [INCIDENT_PROPERTY],
      maxResults: 10,
    }),
  });
  const r = await read<{ issues?: { key: string; properties?: Record<string, { token?: string }> }[] }>(res, 'POST search/jql');
  return r?.issues?.find((i) => i.properties?.[INCIDENT_PROPERTY]?.token === token)?.key ?? null;
}

/** Posts a public comment on a request as the calling user (the customer answering in the portal). */
export async function postCommentAsUser(issueKey: string, body: string): Promise<boolean> {
  const res = await api.asUser().requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body, public: true }),
  });
  return res.ok;
}
