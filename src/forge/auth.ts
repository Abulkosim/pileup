// Who may see and do what. The app reads SQL as itself, so every caller is checked against Jira, as that caller,
// before any read or write: first that they are an agent of the service project, then, per request, that they may
// open it (and comment on it, link it) before anything about it is shown or done.
import { issueAsUser, myProjectPermissions, permittedIssues } from './jira';

export class Denied extends Error {}

export const AGENT_PERMISSIONS = ['BROWSE_PROJECTS', 'SERVICEDESK_AGENT'];

/** Throws Denied unless the calling user is an agent of the project (Jira's SERVICEDESK_AGENT, as them). */
export async function requireAgent(projectKey: string, accountId: string | null | undefined): Promise<void> {
  if (!accountId) throw new Denied('agents only');
  const have = await myProjectPermissions(projectKey, AGENT_PERMISSIONS);
  if (!AGENT_PERMISSIONS.every((p) => have.has(p))) throw new Denied(`Only agents of ${projectKey} can use Pileup here.`);
}

/** A row Pileup stored for a request: its key and Jira's immutable issue id. */
export interface Keyed {
  issue_key: string;
  issue_id: string | null;
}

/**
 * The keys of `rows` on which the caller holds every permission in `perms` (issue-level, as the caller). A row
 * without an issue id fails closed.
 */
export async function permittedKeys(rows: Keyed[], perms: string[] = ['BROWSE_PROJECTS']): Promise<Set<string>> {
  const withId = rows.filter((r) => r.issue_id);
  if (!withId.length) return new Set();
  const ok = await permittedIssues(
    withId.map((r) => String(r.issue_id)),
    perms,
  );
  return new Set(withId.filter((r) => ok.has(String(r.issue_id))).map((r) => r.issue_key));
}

/** The visibility filter the snapshot uses: what the caller may open. */
export type Visibility = (rows: Keyed[]) => Promise<Set<string>>;

export const callerVisibility: Visibility = (rows) => permittedKeys(rows, ['BROWSE_PROJECTS']);

/** Whether the caller may open one issue (exists and visible to them). */
export async function canOpen(key: string): Promise<boolean> {
  return (await issueAsUser(key)) !== null;
}
