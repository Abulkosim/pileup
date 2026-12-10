// Product event trigger. Its runtime is short, so it only filters and enqueues; the work runs in the consumer.
// Payload fields: research/forge-build.md section 2.
import { now } from './clock';
import { pushJob } from './jobs';

interface User {
  accountId?: string;
  accountType?: string;
}
export interface IssueEvent {
  eventType?: string;
  issue?: { id?: string; key?: string; fields?: { project?: { key?: string; projectTypeKey?: string }; reporter?: User } };
  comment?: { jsdPublic?: boolean; author?: User; created?: string };
  changelog?: { items?: { field?: string; fieldId?: string; fromString?: string | null; toString?: string | null }[] };
}

/** manifest: trigger pileup-issue-events -> function on-issue-event. */
export async function onIssueEvent(event: IssueEvent): Promise<void> {
  const issue = event.issue;
  if (!issue?.key) return;
  const project = issue.fields?.project;
  if (event.eventType === 'avi:jira:deleted:issue') {
    await pushJob({ kind: 'forget', issueKey: issue.key, ...(issue.id ? { issueId: String(issue.id) } : {}) });
    return;
  }
  if (event.eventType === 'avi:jira:updated:issue') {
    // A move to another project changes the project and the key: the request leaves the project it was read in.
    const items = event.changelog?.items ?? [];
    const keyChange = items.find((i) => (i.field ?? i.fieldId ?? '').toLowerCase() === 'key');
    const moved = keyChange || items.some((i) => (i.field ?? i.fieldId ?? '').toLowerCase() === 'project');
    if (moved) {
      await pushJob({ kind: 'forget', issueKey: keyChange?.fromString || issue.key, ...(issue.id ? { issueId: String(issue.id) } : {}) });
      return;
    }
    // An edit of what Pileup stores (text, reporter): the stored copy is refreshed.
    if (items.some((i) => ['summary', 'description', 'reporter'].includes((i.field ?? i.fieldId ?? '').toLowerCase()))) await pushJob({ kind: 'refresh', issueKey: issue.key });
    return;
  }
  // 'service_desk' is the documented project type for JSM. When the payload has no type, the consumer checks
  // by reading the request from the JSM API (a non-JSM issue has none).
  if (project?.projectTypeKey && project.projectTypeKey !== 'service_desk') return;
  if (event.eventType === 'avi:jira:created:issue') {
    await pushJob({ kind: 'ingest', issueKey: issue.key, ...(project?.key ? { projectKey: project.key } : {}) });
    return;
  }
  if (event.eventType === 'avi:jira:commented:issue') {
    const c = event.comment;
    if (!c || c.jsdPublic === false) return; // internal note: agents only
    const reporter = issue.fields?.reporter?.accountId;
    const byRequester = (!!c.author?.accountId && c.author.accountId === reporter) || c.author?.accountType === 'customer';
    if (!byRequester) return;
    await pushJob({ kind: 'reply', issueKey: issue.key, atMs: Date.parse(c.created ?? '') || now() });
  }
}
