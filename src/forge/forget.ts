// A request deleted from Jira or moved out of its service project: its stored copy leaves Pileup. It leaves its
// pile (the pile's activity is recomputed), its unsent deliveries are cancelled and its verification is dropped, all
// in one journal entry.
import { removeTicket } from '../core/index';
import { now } from './clock';
import * as repo from './repo';
import { commit, loadEngine, withEngineLock } from './state';

export async function forgetRequest(issueKey: string, issueId?: string): Promise<'forgotten' | 'unknown'> {
  const row = (issueId ? await repo.getTicketById(issueId) : undefined) ?? (await repo.getTicket(issueKey));
  if (!row) return 'unknown';
  return withEngineLock(
    row.project_key,
    async () => {
      const t = now();
      const loaded = await loadEngine(row.project_key, t, { tickets: [row.issue_key] });
      removeTicket(loaded.state, row.issue_key);
      await commit(row.project_key, loaded, repo.forgetTicketStmts(row.issue_key), t);
      return 'forgotten' as const;
    },
    { waitMs: 20_000 },
  );
}
