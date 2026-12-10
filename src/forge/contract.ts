// The one place the UI contract is defined for both sides.
// The view types live in frontend/src/data/types.ts (the page renders only that shape). The backend imports them
// from there and nowhere else, and the resolver definitions below are what `makeResolver<PileupDefs>` enforces, so
// the resolver's return type and the page's type cannot drift. The page can use the same map with
// `makeInvoke<PileupDefs>()` from @forge/bridge.
import type { HEADLINE_MAX as FRONTEND_HEADLINE_MAX, Lang, QueueView } from '../../frontend/src/data/types';

export type {
  ArrivalView,
  BlastRadius,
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

/** Resolver definitions for the agent-facing UI (queue page and request panel). */
export type PileupDefs = {
  getQueueView: (p: { timeZone?: string }) => QueueView;
  /** Fold a forming pile into one incident. Optionally name an existing incident issue to link requests to. */
  fold: (p: { pileId: string; incidentKey?: string }) => ActionResult<{ decisionId: string }>;
  /** Take one request out of its pile. It becomes a one-off and reconcile may not put it back without an agent. */
  pullOut: (p: { pileId: string; requestId: string }) => ActionResult<{ decisionId: string }>;
  /** Undo a fold or a pull-out. Sent updates cannot be undone. */
  undo: (p: { decisionId: string }) => ActionResult;
  /**
   * Post update `n` of a pile: one public comment on every request of a requester not told yet, in that requester's
   * language, and a link from every request to the pile's parent incident issue. Idempotent per (pile, n).
   */
  sendUpdate: (p: { pileId: string; n: number; bodies: Partial<Record<Lang, string>> }) => ActionResult<{ posted: number; skipped: number; linked: number; incidentKey: string }>;
  markVerified: (p: { pileId: string; requestId: string; verified: boolean }) => ActionResult;
  listProposals: (p: Record<string, never>) => PendingProposalView[];
  acceptProposal: (p: { proposalId: string }) => ActionResult<{ status: string }>;
  declineProposal: (p: { proposalId: string }) => ActionResult;
};

/** The customer portal action gets its own resolver function and sees only this. */
export type PortalDefs = {
  getRequestStatus: (p: Record<string, never>) => { grouped: boolean; updates: number; lastUpdateAt: string | null };
};
