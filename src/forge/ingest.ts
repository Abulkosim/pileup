// Instant tier for one request: read it from JSM, extract its signature (Haiku 5.5), group it, store everything.
// Safe to run twice for the same request (async events are delivered at least once).
import { addTicket, llmAdjudicator, llmSignatureExtractor, SIGNATURE_MODEL, type Ticket } from '../core/index';
import { now } from './clock';
import { getRequest, getSeedMeta, type JsmRequest } from './jira';
import { forgeLlm } from './llm';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { loadEngine, saveEngine, signedFromRows, withEngineLock } from './state';

export type IngestResult = 'ingested' | 'duplicate' | 'not_jsm' | 'incident';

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

const domainOf = (email: string) => email.split('@')[1] ?? '';

export async function ingestRequest(issueKey: string, projectKeyHint?: string): Promise<IngestResult> {
  await ensureSchema();
  if (await repo.membershipOf(issueKey)) return 'duplicate';
  if (await repo.isIncidentIssue(issueKey)) return 'incident';
  const projectKey = projectKeyHint ?? issueKey.replace(/-\d+$/, '');

  let row = await repo.getTicket(issueKey);
  if (!row) {
    const req = await getRequest(issueKey);
    if (!req) return 'not_jsm';
    const seed = await getSeedMeta(issueKey);
    const email = seed?.email ?? req.reporter?.emailAddress ?? '';
    const created = seed?.created ?? normalizeIso(req.createdDate.iso8601);
    const ticket: Ticket = {
      id: issueKey,
      created,
      requester: { name: seed?.name ?? req.reporter?.displayName ?? 'Unknown', email, org: seed?.org ?? domainOf(email) },
      site: seed?.site ?? '',
      channel: seed?.channel ?? 'portal',
      summary: plainText(field(req, 'summary')).slice(0, 512),
      description: plainText(field(req, 'description')),
    };
    await repo.upsertTicket({
      issue_key: issueKey,
      project_key: projectKey,
      created: ticket.created,
      created_ms: Date.parse(ticket.created),
      requester_name: ticket.requester.name,
      requester_email: ticket.requester.email,
      requester_org: ticket.requester.org,
      requester_account: req.reporter?.accountId ?? null,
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
    const extract = llmSignatureExtractor(forgeLlm, {
      onUsage: (u) => (usage = { input_tokens: usage.input_tokens + u.input_tokens, output_tokens: usage.output_tokens + u.output_tokens }),
      onError: (_t, e) => console.warn(`signature ${issueKey}: ${String(e).slice(0, 300)}`),
    });
    const signed = await extract(signedFromRows(row, undefined).ticket);
    sigRow = {
      issue_key: issueKey,
      project_key: projectKey,
      sig: signed.signature ? JSON.stringify(signed.signature) : null,
      needs_look: signed.needs_look ? 1 : 0,
      model: SIGNATURE_MODEL,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      extracted_ms: now(),
    };
    await repo.upsertSignature(sigRow);
  }

  const signed = signedFromRows(row, sigRow);
  return withEngineLock(
    projectKey,
    async () => {
      if (await repo.membershipOf(issueKey)) return 'duplicate' as const;
      const loaded = await loadEngine(projectKey, row.created_ms);
      await addTicket(loaded.state, signed, { adjudicate: llmAdjudicator(forgeLlm) });
      await saveEngine(loaded, now());
      await repo.noteTicketIngested(projectKey, row.created_ms);
      return 'ingested' as const;
    },
    { waitMs: 20_000 },
  );
}
