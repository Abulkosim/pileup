// Core types. No Forge imports, no Node imports: the Forge app imports this unchanged.

export interface Requester {
  name: string;
  email: string;
  /** Organization name, for display. Matching uses `orgIds` when given. */
  org: string;
  /** Stable requester identity (a Jira account id). When both tickets have one, it decides "same requester". */
  id?: string;
  /** Organization ids (JSM organizations). When both tickets have them, they decide "same organization". */
  orgIds?: string[];
}

export interface Ticket {
  id: string;
  created: string; // ISO 8601 with offset
  requester: Requester;
  site: string;
  channel: string;
  summary: string;
  description: string;
}

export const LANGS = ['fr', 'en', 'es', 'other'] as const;
export type Lang = (typeof LANGS)[number];

export const SYMPTOMS = [
  'label_failure',
  'order_blocked',
  'order_not_imported',
  'order_status_wrong',
  'tracking_not_updating',
  'stock_mismatch',
  'notification_missing',
  'printing_failure',
  'access_problem',
  'pickup_missed',
  'billing_question',
  'how_to',
  'feature_request',
  'parcel_damaged_lost',
  'address_issue',
  'other',
] as const;
export type Symptom = (typeof SYMPTOMS)[number];

export const CARRIERS = [
  'Colissimo',
  'Chronopost',
  'GLS',
  'DPD',
  'Colis Privé',
  'Mondial Relay',
  'UPS',
  'DHL Express',
  'Asendia',
  'Correos Express',
  'other',
] as const;
export type Carrier = (typeof CARRIERS)[number];

export const SYSTEMS = ['shopify', 'prestashop', 'woocommerce', 'wms', 'tms', 'email', 'printer', 'other'] as const;
export type System = (typeof SYSTEMS)[number];

export const SCOPES = ['single_order', 'several_orders', 'all_orders', 'unknown'] as const;
export type Scope = (typeof SCOPES)[number];

export const CANONICAL_ERRORS = [
  'http_5xx',
  'timeout',
  'auth_failed',
  'eori_missing',
  'phone_format_invalid',
  'label_limit_exceeded',
  'address_invalid',
  'disk_full',
  'db_access_denied',
  'payment_status_blocked',
  'orders_not_received',
  'tracking_stale',
  'stock_sync_failed',
  'email_not_sent',
  'printer_offline',
] as const;

export interface Signature {
  lang: Lang;
  gist_en: string;
  symptom: Symptom;
  carrier: Carrier | null;
  carrier_country: string | null; // ISO2, upper case
  system: System | null;
  error_signature: string | null; // snake_case
  error_text: string | null;
  order_refs: string[];
  sites: string[];
  scope: Scope;
  is_followup: boolean;
  individual_cause_likely: boolean;
}

/** A ticket plus its signature. `needs_look` means extraction failed twice; such a ticket is never merged. */
export interface SignedTicket {
  ticket: Ticket;
  signature: Signature | null;
  needs_look: boolean;
}

// ---- LLM adapter ----

/**
 * A model call that failed for a reason that may pass (rate limit, overload, network, timeout, a deadline). The
 * caller retries later; the failure is never stored as an outcome (a null signature, an "unsure").
 */
export class TransientLlmError extends Error {
  readonly transient = true;
  constructor(
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'TransientLlmError';
  }
}

const TRANSIENT_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504, 529]);
const TRANSIENT_CODES = /^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|EPIPE|UND_ERR_\w+|RATE_LIMITED|TOO_MANY_REQUESTS|SERVICE_UNAVAILABLE)$/;

/** True for errors worth retrying later: HTTP 408/429/5xx, network errors, timeouts, TransientLlmError. */
export function isTransientLlmError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const x = e as { transient?: unknown; status?: unknown; code?: unknown; name?: unknown; cause?: unknown };
  if (x.transient === true) return true;
  if (typeof x.status === 'number' && TRANSIENT_STATUS.has(x.status)) return true;
  if (typeof x.code === 'string' && TRANSIENT_CODES.test(x.code)) return true;
  if (x.name === 'AbortError' || x.name === 'TimeoutError' || x.name === 'FetchError') return true;
  if (e instanceof TypeError && /fetch failed|network/i.test(e.message)) return true;
  return false;
}

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema of the arguments object
}

export interface LlmUsage {
  input_tokens: number;
  output_tokens: number;
  /** Known only for the local CLI adapter. */
  cost_usd?: number;
}

export interface LlmRequest {
  system: string;
  user: string;
  tool: ToolDef;
  model: string;
}

export interface Llm {
  callTool<T>(req: LlmRequest): Promise<{ args: T; usage: LlmUsage }>;
}

// ---- Grouping ----

export type SameCause = 'yes' | 'no' | 'unsure';

export interface Adjudication {
  same_cause: SameCause;
  reason: string;
}

export interface ClusterCard {
  shared: Partial<Record<DominantField, string>>;
  size: number;
  members: { id: string; created: string; org: string; site: string; gist: string; order_refs?: string[] }[];
  /** The evidence that put the ticket in the ASK band, so the adjudicator knows what tied it in. */
  asked_because?: string[];
}

export type DominantField = 'carrier' | 'error_signature' | 'symptom' | 'system' | 'carrier_country';

export interface Candidate {
  clusterId: string;
  score: number;
  vetoes: string[];
  evidence: string[];
  adjudication?: Adjudication;
}

export interface Decision {
  ticketId: string;
  joined: string | null; // cluster id joined, or null if a new cluster was opened
  clusterId: string; // the cluster the ticket ended up in
  why: string | null; // shown in the UI; null for a new cluster
  candidates: Candidate[]; // top candidates, best first
  needs_look: boolean;
  /** Set when the engine refused a link on purpose, for the UI (for example an ambiguous follow-up). */
  note?: string;
  /** Reconcile changes that moved this ticket after its instant decision, oldest first. */
  reconciled?: { pass: number; op: ProposalOp; reason: string; from: string; to: string }[];
}

/** A change to a cluster made by the reconcile tier. The instant tier's own joins live in each ticket's Decision. */
export interface ClusterEvent {
  pass: number;
  op: ProposalOp;
  reason: string;
  evidence: string[];
  /** For a merge: the clusters folded into this one, with the instant tier's members of each. */
  merged?: { id: string; members: string[] }[];
  /** For a move, split or new cluster: the tickets that came in or went out. */
  added?: string[];
  removed?: string[];
}

export interface Cluster {
  id: string;
  members: string[]; // ticket ids in arrival order
  lastActivity: number; // epoch ms
  history?: ClusterEvent[];
}

export interface GroupingResult {
  clusters: Cluster[];
  decisions: Decision[];
  /** Every reconcile proposal seen, applied or not, in order. */
  proposals?: AppliedProposal[];
}

// ---- Reconcile ----

export type ProposalOp = 'merge' | 'move' | 'split' | 'new_cluster';

/**
 * A change the reconcile tier proposes to the instant tier's clusters.
 * - merge: fold `cluster_ids` (2+) into one cluster (the oldest keeps its id).
 * - move: take `ticket_ids` out of their clusters and add them to `to_cluster`.
 * - split: take `ticket_ids` out of their clusters, each alone.
 * - new_cluster: take `ticket_ids` (2+) out of their clusters and group them together.
 */
export interface Proposal {
  op: ProposalOp;
  cluster_ids: string[];
  ticket_ids: string[];
  to_cluster: string | null;
  reason: string;
  evidence_ids: string[];
}

export interface AppliedProposal {
  pass: number;
  proposal: Proposal;
  status: 'applied' | 'rejected' | 'declined';
  /** Why it was rejected (invalid or conflicting), or declined by the accept policy. */
  detail?: string;
  /** Hard-rule conflicts (for example two different known carriers), shown to the agent; not a block. */
  warnings: string[];
}
