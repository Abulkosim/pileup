// Jira and JSM REST calls, all as the app (api.asApp().requestJira with the mandatory `route` tag).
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
  issueKey: string;
  serviceDeskId?: string;
  createdDate: { iso8601: string; epochMillis: number };
  reporter?: { accountId?: string; emailAddress?: string; displayName?: string };
  requestFieldValues?: { fieldId: string; value: unknown }[];
}

/** GET /rest/servicedeskapi/request/{key}. Null when the issue is not a JSM request (or not visible). */
export async function getRequest(issueKey: string): Promise<JsmRequest | null> {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}`, { method: 'GET', headers: JSON_HEADERS });
  return read<JsmRequest>(res, 'GET request', true);
}

export async function getSeedMeta(issueKey: string): Promise<SeedMeta | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${SEED_PROPERTY}`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ key: string; value: SeedMeta }>(res, 'GET issue property', true);
  return r?.value?.v === 1 ? r.value : null;
}

/**
 * Whether the user behind a Rovo call may browse the project: Jira's own visibility rule, asked as that user.
 * Any failure (no consent yet, no access) counts as no.
 */
export async function userCanBrowse(projectKey: string): Promise<boolean> {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${'BROWSE_PROJECTS'}`, { method: 'GET', headers: JSON_HEADERS });
    if (!res.ok) return false;
    const r = (await res.json()) as { permissions?: Record<string, { havePermission?: boolean }> };
    return r.permissions?.BROWSE_PROJECTS?.havePermission === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- comments

export interface JsmComment {
  id: string;
  body: string;
  public: boolean;
  author?: { accountId?: string; accountType?: string };
}

/** All public comments on a request (paged). */
export async function listPublicComments(issueKey: string): Promise<JsmComment[]> {
  const out: JsmComment[] = [];
  for (let start = 0; start < 5000; ) {
    const res = await api
      .asApp()
      .requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment?public=${'true'}&internal=${'false'}&start=${start}&limit=${100}`, { method: 'GET', headers: JSON_HEADERS });
    const page = await read<{ values: JsmComment[]; isLastPage?: boolean; size?: number }>(res, 'GET request comments');
    const values = page?.values ?? [];
    out.push(...values);
    if (page?.isLastPage !== false || !values.length) break;
    start += values.length;
  }
  return out;
}

/** POST a public comment (visible to the customer). The app account is the author. */
export async function postPublicComment(issueKey: string, body: string): Promise<JsmComment> {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body, public: true }),
  });
  const r = await read<JsmComment>(res, 'POST request comment');
  if (!r?.id) throw new Error(`comment on ${issueKey} returned no id`);
  return r;
}

// ---------------------------------------------------------------- incident issue and links

export interface LinkType {
  id: string;
  name: string;
  inward: string;
  outward: string;
}

/** Link type names are per site: read them first. Preferred: JSM's Problem/Incident, then Relates. */
export async function pickLinkType(): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issueLinkType`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ issueLinkTypes: LinkType[] }>(res, 'GET issueLinkType');
  const types = r?.issueLinkTypes ?? [];
  for (const want of ['Problem/Incident', 'Relates']) {
    const t = types.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (t) return t.name;
  }
  if (!types[0]) throw new Error('issue linking has no link types on this site (is linking enabled?)');
  return types[0].name;
}

export async function issueLinkKeys(issueKey: string): Promise<string[]> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${'issuelinks'}`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ fields?: { issuelinks?: { inwardIssue?: { key: string }; outwardIssue?: { key: string } }[] } }>(res, 'GET issue links');
  return (r?.fields?.issuelinks ?? []).flatMap((l) => [l.inwardIssue?.key, l.outwardIssue?.key].filter((k): k is string => !!k));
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

/** The issue type for the parent incident: Incident, then Problem, then Task, then any standard type. */
export async function pickIncidentType(projectKey: string): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, { method: 'GET', headers: JSON_HEADERS });
  const r = await read<{ issueTypes?: IssueTypeMeta[]; values?: IssueTypeMeta[] }>(res, 'GET createmeta issuetypes');
  const types = (r?.issueTypes ?? r?.values ?? []).filter((t) => !t.subtask);
  for (const want of ['Incident', 'Problem', 'Task']) {
    const t = types.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (t) return t.id;
  }
  if (!types[0]) throw new Error(`no issue type to create the incident in ${projectKey}`);
  return types[0].id;
}

export const INCIDENT_PROPERTY = 'pileup.incident';

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: text.split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
});

/** Creates the parent incident issue. `token` lets a retry find an issue whose create response was lost. */
export async function createIncident(projectKey: string, issueTypeId: string, summary: string, description: string, token: string, clusterId: string): Promise<string> {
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

/** Finds an incident this app created with `token` in the last two days. */
export async function findIncidentByToken(projectKey: string, token: string): Promise<string | null> {
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ jql: `project = "${projectKey.replace(/"/g, '')}" AND created >= -2d ORDER BY created DESC`, fields: ['summary'], properties: [INCIDENT_PROPERTY], maxResults: 100 }),
  });
  const r = await read<{ issues?: { key: string; properties?: Record<string, { token?: string }> }[] }>(res, 'POST search/jql');
  return r?.issues?.find((i) => i.properties?.[INCIDENT_PROPERTY]?.token === token)?.key ?? null;
}
