// Jira and JSM REST calls. Reads and writes the app does for itself go asApp(); every check of what a person may see
// or do goes asUser(), so Jira's own permission and issue-security rules decide.
// Endpoints and scopes: research/forge-build.md section 1.10.
import api, { route } from '@forge/api';
import { onlySummaryAndDescription, preferredRequestTypes, SEED_PROPERTY, type SeedMeta } from './seed/meta';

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

/** Jira could not answer a permission check (rate limit, outage). Never read as "no access" for part of a list. */
export class PermissionCheckUnavailable extends Error {
  readonly transient = true;
}

/**
 * The issues (by id) on which the calling user holds every one of `permissions`: Jira's issue-level check, issue
 * security included. An answered check is definitive; an unanswered batch throws PermissionCheckUnavailable, so a
 * caller never acts on a partial list (a send would otherwise freeze a partial audience).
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
      if (res.status === 401 || res.status === 403) return new Set(); // the caller has no access at all (or no consent)
      if (!res.ok) throw new PermissionCheckUnavailable(`Jira could not check permissions (${res.status}). Try again in a minute.`);
      const r = (await res.json()) as { projectPermissions?: { permission: string; issues?: number[] }[] };
      const per = permissions.map((p) => new Set((r.projectPermissions ?? []).filter((x) => x.permission === p).flatMap((x) => (x.issues ?? []).map(String))));
      for (const id of part) if (per.every((s) => s.has(id))) ok.add(id);
    } catch (e) {
      if (e instanceof PermissionCheckUnavailable) throw e;
      throw new PermissionCheckUnavailable(`Jira could not check permissions (${String((e as Error)?.message ?? e).slice(0, 100)}). Try again in a minute.`);
    }
  }
  return ok;
}

export interface IssueBrief {
  id: string;
  key: string;
  projectKey: string;
  issueType: { name: string; subtask: boolean };
  /** The reporter's account (the requester of a JSM request). */
  reporter: string | null;
  /** The issue security level id, null when none. */
  security: string | null;
}

type RawIssue = { id: string; key: string; fields?: { project?: { key?: string }; issuetype?: { name?: string; subtask?: boolean }; reporter?: { accountId?: string } | null; security?: { id?: string } | null } };
const BRIEF_FIELDS = 'project,issuetype,reporter,security';

const toBrief = (r: RawIssue): IssueBrief => ({
  id: String(r.id),
  key: r.key,
  projectKey: r.fields?.project?.key ?? '',
  issueType: { name: r.fields?.issuetype?.name ?? '', subtask: r.fields?.issuetype?.subtask === true },
  reporter: r.fields?.reporter?.accountId ?? null,
  security: r.fields?.security?.id ? String(r.fields.security.id) : null,
});

async function briefOf(res: JiraResponse): Promise<IssueBrief | null> {
  if (res.status === 404 || res.status === 403 || res.status === 401) return null;
  const r = await read<RawIssue>(res, 'GET issue');
  return r ? toBrief(r) : null;
}

/** Up to 100 issues per call as the app, by key or id; missing ones are absent from the map (keyed by the given id or key). */
export async function issuesAsApp(idsOrKeys: string[]): Promise<Map<string, IssueBrief>> {
  const out = new Map<string, IssueBrief>();
  for (let i = 0; i < idsOrKeys.length; i += 100) {
    const part = idsOrKeys.slice(i, i + 100);
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/bulkfetch`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ issueIdsOrKeys: part, fields: BRIEF_FIELDS.split(',') }) });
    const r = await read<{ issues?: RawIssue[] }>(res, 'POST issue bulkfetch');
    for (const raw of r?.issues ?? []) {
      const b = toBrief(raw);
      const asked = part.find((x) => x === b.id || x === b.key);
      out.set(asked ?? b.key, b);
    }
  }
  return out;
}

/** An issue as the calling user sees it; null when it does not exist or they cannot open it. */
export async function issueAsUser(key: string): Promise<IssueBrief | null> {
  try {
    return await briefOf(await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=${BRIEF_FIELDS}`, { method: 'GET', headers: JSON_HEADERS }));
  } catch {
    return null;
  }
}

/** An issue as the app sees it; null when it no longer exists. */
export async function issueAsApp(key: string): Promise<IssueBrief | null> {
  return briefOf(await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=${BRIEF_FIELDS}`, { method: 'GET', headers: JSON_HEADERS }));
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
 * POSTs a comment the customer sees. Visibility is set explicitly (`sd.public.comment` with internal: false): JSM has
 * shown app-authored comments as internal without it. The delivery reference rides on the same comment as an entity
 * property, so a retry can find exactly this comment. The app account is the author. Confirm with commentIsPublic.
 */
export async function postPublicComment(issueKey: string, body: string, ref: string): Promise<PostedComment> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      body: adf(body),
      properties: [
        { key: 'sd.public.comment', value: { internal: false } },
        { key: DELIVERY_PROPERTY, value: { ref } },
      ],
    }),
  });
  const r = await read<{ id: string; author?: { accountId?: string } }>(res, 'POST comment');
  if (!r?.id) throw new Error(`comment on ${issueKey} returned no id`);
  return { id: String(r.id), authorId: r.author?.accountId ?? null };
}

/** Whether JSM shows the comment to the customer: true, false, or null when JSM could not be asked. */
export async function commentIsPublic(issueKey: string, commentId: string): Promise<boolean | null> {
  try {
    const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment/${commentId}`, { method: 'GET', headers: JSON_HEADERS });
    if (!res.ok) return null;
    const r = (await res.json()) as { public?: boolean };
    return typeof r.public === 'boolean' ? r.public : null;
  } catch {
    return null;
  }
}

/** Whether `key` is a JSM customer request (as the app sees it). */
export async function isCustomerRequest(key: string): Promise<boolean> {
  return (await getRequest(key)) !== null;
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

/** The id of the link from `requestKey` (inward) to `incidentKey` (outward) of type `typeName`, if there is one. */
export async function incidentLinkId(requestKey: string, incidentKey: string, typeName: string): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${requestKey}?fields=${'issuelinks'}`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ fields?: { issuelinks?: { id?: string; type?: { name?: string }; outwardIssue?: { key: string } }[] } }>(res, 'GET issue links');
  const l = (r?.fields?.issuelinks ?? []).find((x) => x.outwardIssue?.key === incidentKey && (x.type?.name ?? '').toLowerCase() === typeName.toLowerCase());
  return l?.id ? String(l.id) : null;
}

/** Removes one issue link by id (only links Pileup made itself). A link already gone counts as removed. */
export async function deleteLink(linkId: string): Promise<void> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issueLink/${linkId}`, { method: 'DELETE', headers: JSON_HEADERS });
  await read(res, 'DELETE issueLink', true);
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

/** Parent incident types, best first; after them any other type except these (wrong for an incident). */
export const PARENT_TYPE_ORDER = ['Incident', 'Problem', 'Task', 'Support', 'Bug'];
const NOT_A_PARENT = /epic|feature|story|improvement|idea|change|service request|request/i;

/** Issue types in the order Pileup tries them for a parent incident (non-subtasks only). */
export function parentTypeOrder(types: IssueTypeMeta[]): IssueTypeMeta[] {
  const usable = types.filter((t) => !t.subtask);
  const rank = (t: IssueTypeMeta) => {
    const i = PARENT_TYPE_ORDER.findIndex((w) => w.toLowerCase() === t.name.toLowerCase());
    return i >= 0 ? i : NOT_A_PARENT.test(t.name) ? -1 : PARENT_TYPE_ORDER.length;
  };
  return usable
    .map((t, i) => ({ t, i, r: rank(t) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.t);
}

/** The fields Pileup fills when it creates the parent incident. */
const PARENT_FIELDS = new Set(['project', 'issuetype', 'summary', 'description', 'reporter']);

/**
 * The issue type for the parent incident: Incident, then Problem, Task, Support, Bug, then any other non-subtask type
 * that is not obviously wrong (epics, features, stories). A type that requires a field Pileup does not fill (and has
 * no default) is skipped. Null when the project has none.
 */
export async function pickIncidentType(projectKey: string): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ issueTypes?: IssueTypeMeta[]; values?: IssueTypeMeta[] }>(res, 'GET createmeta issuetypes');
  for (const t of parentTypeOrder(r?.issueTypes ?? r?.values ?? [])) {
    const fr = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${t.id}?maxResults=${200}`, { method: 'GET', headers: JSON_HEADERS });
    type FieldMeta = { fieldId?: string; key?: string; required?: boolean; hasDefaultValue?: boolean };
    const f = await read<{ fields?: FieldMeta[]; results?: FieldMeta[]; values?: FieldMeta[] }>(fr, 'GET createmeta fields', true);
    const fields = f?.fields ?? f?.results ?? f?.values ?? [];
    if (!fields.some((x) => x.required && !x.hasDefaultValue && !PARENT_FIELDS.has(x.fieldId ?? x.key ?? ''))) return t.id;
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

/**
 * The incident this app created with `token`, at any age (JQL on the indexed property), oldest first. A candidate
 * counts only if the app created it, in this project, as a non-request, non-subtask issue (the property is editable).
 */
export async function findIncidentByToken(projectKey: string, token: string, appAccountId: string | null = null): Promise<string | null> {
  const safe = token.replace(/[^0-9a-f-]/gi, '');
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      jql: `project = "${projectKey.replace(/"/g, '')}" AND issue.property[${INCIDENT_PROPERTY}].token = "${safe}" ORDER BY created ASC`,
      fields: ['summary', 'creator', 'project', 'issuetype'],
      properties: [INCIDENT_PROPERTY],
      maxResults: 10,
    }),
  });
  type Hit = { key: string; fields?: { creator?: { accountId?: string; accountType?: string }; project?: { key?: string }; issuetype?: { subtask?: boolean } }; properties?: Record<string, { token?: string }> };
  const r = await read<{ issues?: Hit[] }>(res, 'POST search/jql');
  const byApp = (h: Hit) => (appAccountId ? h.fields?.creator?.accountId === appAccountId : h.fields?.creator?.accountType === 'app');
  return (
    r?.issues?.find((i) => i.properties?.[INCIDENT_PROPERTY]?.token === token && byApp(i) && i.fields?.project?.key === projectKey && i.fields?.issuetype?.subtask !== true)?.key ?? null
  );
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

// ---------------------------------------------------------------- demo load

/** Whether the project holds any issue at all (as the app sees it). */
export async function projectHasIssues(projectKey: string): Promise<boolean> {
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ jql: `project = "${projectKey.replace(/"/g, '')}"`, fields: ['summary'], maxResults: 1 }),
  });
  const r = await read<{ issues?: unknown[] }>(res, 'POST search/jql');
  return (r?.issues?.length ?? 0) > 0;
}

/**
 * Where demo requests are created: the project's service desk and a request type that needs only a summary and a
 * description, support-like names first (seed/meta.ts, shared with the CLI seeder). A string says why there is none.
 */
export async function demoTarget(projectKey: string): Promise<{ deskId: string; requestTypeId: string } | string> {
  type Page<T> = { values?: T[]; isLastPage?: boolean };
  let deskId: string | null = null;
  for (let start = 0; start < 1000 && !deskId; ) {
    const res = await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk?start=${start}&limit=${50}`, { method: 'GET', headers: JSON_HEADERS });
    const page = await read<Page<{ id: string | number; projectKey: string }>>(res, 'GET servicedesk');
    const values = page?.values ?? [];
    deskId = values.find((d) => d.projectKey === projectKey)?.id?.toString() ?? null;
    if (page?.isLastPage !== false || !values.length) break;
    start += values.length;
  }
  if (!deskId) return `${projectKey} is not a service project.`;
  const types: { id: string; name: string }[] = [];
  for (let start = 0; start < 1000; ) {
    const res = await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${deskId}/requesttype?start=${start}&limit=${50}`, { method: 'GET', headers: JSON_HEADERS });
    const page = await read<Page<{ id: string | number; name: string }>>(res, 'GET requesttype');
    const values = page?.values ?? [];
    types.push(...values.map((t) => ({ id: String(t.id), name: t.name })));
    if (page?.isLastPage !== false || !values.length) break;
    start += values.length;
  }
  for (const t of preferredRequestTypes(types)) {
    const res = await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${deskId}/requesttype/${t.id}/field`, { method: 'GET', headers: JSON_HEADERS });
    const r = await read<{ requestTypeFields?: { fieldId: string; required: boolean }[] }>(res, 'GET requesttype fields');
    if (onlySummaryAndDescription(r?.requestTypeFields ?? [])) return { deskId, requestTypeId: t.id };
  }
  return `No request type in ${projectKey} needs only a summary and a description.`;
}

/** Raises one request as the calling user (the agent who loads the demo is its reporter). Returns its key. */
export async function createRequestAsUser(deskId: string, requestTypeId: string, summary: string, description: string): Promise<string> {
  const res = await api.asUser().requestJira(route`/rest/servicedeskapi/request`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ serviceDeskId: deskId, requestTypeId, isAdfRequest: false, requestFieldValues: { summary, description } }),
  });
  const r = await read<{ issueKey?: string }>(res, 'POST request');
  if (!r?.issueKey) throw new Error('request create returned no key');
  return r.issueKey;
}

export interface RecentIssue {
  key: string;
  summary: string;
  reporter: string | null;
  createdMs: number | null;
}

/** The project's issues created in the last `minutes`, newest first (a few pages at most). */
export async function recentIssues(projectKey: string, minutes: number): Promise<RecentIssue[]> {
  const out: RecentIssue[] = [];
  let token: string | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({
        jql: `project = "${projectKey.replace(/"/g, '')}" AND created >= -${Math.max(1, Math.ceil(minutes))}m ORDER BY created DESC`,
        fields: ['summary', 'reporter', 'created'],
        maxResults: 100,
        ...(token ? { nextPageToken: token } : {}),
      }),
    });
    type Hit = { key: string; fields?: { summary?: string; reporter?: { accountId?: string } | null; created?: string } };
    const r = await read<{ issues?: Hit[]; nextPageToken?: string; isLast?: boolean }>(res, 'POST search/jql');
    for (const i of r?.issues ?? []) {
      const ms = Date.parse(i.fields?.created ?? '');
      out.push({ key: i.key, summary: i.fields?.summary ?? '', reporter: i.fields?.reporter?.accountId ?? null, createdMs: Number.isFinite(ms) ? ms : null });
    }
    token = r?.nextPageToken;
    if (!token || r?.isLast) break;
  }
  return out;
}
