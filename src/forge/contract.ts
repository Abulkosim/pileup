// The one place the UI contract is defined for both sides.
// The view types live in frontend/src/data/types.ts (the page renders only that shape). The backend imports them
// from there and nowhere else, and the resolver definitions below are what `makeResolver<PileupDefs>` enforces, so
// the resolver's return type and the page's type cannot drift. The page can use the same map with
// `makeInvoke<PileupDefs>()` from @forge/bridge.
import type { DemoStatusView, HEADLINE_MAX as FRONTEND_HEADLINE_MAX, Lang, OneOffView, PileView, QueueView } from '../../frontend/src/data/types';

export type {
  ArrivalView,
  BlastRadius,
  DemoStatusView,
  Lang,
  MemberState,
  MemberView,
  OneOffView,
  PileState,
  PileView,
  QueueView,
  SentUpdate,
  UpdateDraft,
  WhyFact,
} from '../../frontend/src/data/types';

/** Same value as the frontend's; the annotation fails to compile if the frontend changes it. */
export const HEADLINE_MAX: typeof FRONTEND_HEADLINE_MAX = 28;

export type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface PendingProposalView {
  id: string;
  pass: number;
  source: 'reconcile' | 'rovo';
  op: string;
  reason: string;
  ticketIds: string[];
  clusterIds: string[];
  toCluster: string | null;
  warnings: string[];
  createdAt: string;
}

/** Progress of one background send (getSendStatus). Counts are of the requests the caller can open. */
export interface SendStatusView {
  ok: true;
  sendId: string;
  pileId: string;
  n: number;
  /** queued: not started; sending: in progress; done: every request posted, cancelled or failed; failed: stopped. */
  state: 'queued' | 'sending' | 'done' | 'failed';
  total: number;
  posted: number;
  /** Could not be posted or confirmed; `error` says why. */
  failed: number;
  /** No longer sent: the request left the pile, or was deleted or moved. */
  cancelled: number;
  incidentKey: string | null;
  error?: string;
}

/** One request, in full, for the request panel (its description is cut in the queue view). */
export interface RequestDetailView {
  id: string;
  at: string;
  summary: string;
  description: string;
  requester: { name: string; org: string };
  site: string;
  pileId: string | null;
}

/** Resolver definitions for the agent-facing UI (queue page and request panel). */
export type PileupDefs = {
  getQueueView: (p: { timeZone?: string }) => QueueView;
  /** Fold a forming pile into one incident. Optionally name an existing incident issue to link requests to. */
  fold: (p: { pileId: string; incidentKey?: string }) => ActionResult<{ decisionId: string }>;
  /**
   * Take one request out of its pile. It becomes a one-off and reconcile may not put it back without an agent. Its
   * unsent updates for the pile are cancelled; `updateInFlight` is true when one was already being posted and may
   * still arrive.
   */
  pullOut: (p: { pileId: string; requestId: string }) => ActionResult<{ decisionId: string; updateInFlight?: boolean }>;
  /** Undo a fold or a pull-out. Sent updates cannot be undone. */
  undo: (p: { decisionId: string }) => ActionResult;
  /** Undo the current fold of a pile, whoever folded it and whenever (same rules as undo). */
  unfold: (p: { pileId: string }) => ActionResult;
  /**
   * Start update `n` of a pile: one public comment on every request of a requester not told yet, in that
   * requester's language, and a link from every request to the pile's parent incident issue. Returns at once with a
   * send id; a background consumer posts in batches. Idempotent per (pile, n) with the same text.
   */
  sendUpdate: (p: {
    pileId: string;
    n: number;
    bodies: Partial<Record<Lang, string>>;
    /**
     * Optional (round 3): the request ids the agent reviewed as recipients (the pile's members not yet told). When
     * given, a request that joined since is not added silently: the send is refused with "review it again".
     */
    audience?: string[];
  }) => ActionResult<{ sendId: string }>;
  getSendStatus: (p: { sendId: string }) => SendStatusView | { ok: false; error: string };
  markVerified: (p: { pileId: string; requestId: string; verified: boolean }) => ActionResult;
  /** Close a verifying incident once every request in it is verified. */
  clearPile: (p: { pileId: string }) => ActionResult;
  /** One request with its full description, if the caller can open it. */
  getRequest: (p: { requestId: string }) => ActionResult<{ request: RequestDetailView }>;
  /** The request panel: the pile of one request (or the request as a one-off), as the caller may see it. */
  getRequestPile: (p: { issueKey: string }) => ActionResult<{ pile: PileView | null; oneOff: OneOffView | null }>;
  /** Pending proposals the caller may see in full. `reason` is written by Pileup from the operation, not by the model. */
  listProposals: (p: Record<string, never>) => PendingProposalView[];
  acceptProposal: (p: { proposalId: string }) => ActionResult<{ status: string }>;
  declineProposal: (p: { proposalId: string }) => ActionResult;
  /** Demo load state for the current project (Dec 20). */
  getDemoStatus: (p: Record<string, never>) => ActionResult<{ demo: DemoStatusView }>;
  /**
   * Create the next batch of demo requests in the current project, as the caller (an agent of the project), and
   * return the new state. The page calls it repeatedly (about every 20 s) while it shows `loading`. Idempotent:
   * a request already created is never created again, and concurrent calls are serialized.
   */
  loadDemoBatch: (p: Record<string, never>) => ActionResult<{ demo: DemoStatusView }>;
};

/** The customer portal action gets its own resolver function and sees only this. */
export type PortalDefs = {
  /**
   * The caller's own request. `others`: how many other people (distinct requesters, by the identity that decides who
   * was told) have a request in the same incident; 0 when the request is not grouped. A count only, never who.
   */
  getRequestStatus: (p: Record<string, never>) => { grouped: boolean; updates: number; lastUpdateAt: string | null; others: number };
  /**
   * The customer's own answer on their own request: "moving" (their orders move again) or "blocked". Recorded as
   * evidence for the request in its current incident, and posted as the customer's public comment.
   */
  answerRequestStatus: (p: {
    answer: 'moving' | 'blocked';
    comment?: string;
    /** Optional (round 3): a client id per submission; a retry with the same id is never posted twice. */
    submissionId?: string;
  }) => ActionResult<{ recorded: boolean; posted: boolean }>;
};
