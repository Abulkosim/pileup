import { CANONICAL_ERRORS, type DominantField, type Signature, type Symptom } from './types.js';

export type Family = 'shipping' | 'intake' | 'tracking' | 'stock' | 'notify' | 'access';

/** Symptom families. order_blocked sits in two families. */
export const SYMPTOM_FAMILIES: Partial<Record<Symptom, readonly Family[]>> = {
  label_failure: ['shipping'],
  order_blocked: ['shipping', 'intake'],
  printing_failure: ['shipping'],
  pickup_missed: ['shipping'],
  order_not_imported: ['intake'],
  order_status_wrong: ['intake'],
  tracking_not_updating: ['tracking'],
  stock_mismatch: ['stock'],
  notification_missing: ['notify'],
  access_problem: ['access'],
};

/** One-off symptoms never form groups unless the ticket is a follow-up. */
export const ONE_OFF_SYMPTOMS: ReadonlySet<Symptom> = new Set([
  'billing_question',
  'how_to',
  'feature_request',
  'parcel_damaged_lost',
  'address_issue',
]);

export type Dominant = Partial<Record<DominantField, string>>;

/**
 * Failures that sit in the shop connector, stock sync, mail or access. The carrier and destination of the order are
 * incidental there: a connector or a mail worker fails for every carrier at once.
 */
export const CARRIER_AGNOSTIC: ReadonlySet<Symptom> = new Set([
  'order_not_imported',
  'order_status_wrong',
  'stock_mismatch',
  'notification_missing',
  'access_problem',
]);

/**
 * True when carrier and country should be ignored for this ticket/cluster pair. Printing is carrier-blind only against
 * another printing failure (a print server stops every carrier's labels); against a label failure, a printing ticket
 * for the same carrier and country is evidence, since a label that was never generated also "does not print".
 */
export function carrierBlind(a: Symptom, b: Symptom | undefined): boolean {
  if (CARRIER_AGNOSTIC.has(a) || (b !== undefined && CARRIER_AGNOSTIC.has(b))) return true;
  return a === 'printing_failure' && b === 'printing_failure';
}

/** The value of a field for vetoes and evidence. "other" carries no identity, so it counts as unknown. */
export function known(v: string | null | undefined): string | null {
  return v && v !== 'other' ? v : null;
}

/**
 * Error classes. A 5xx and a timeout are two faces of one unavailable endpoint: customers of the same outage
 * report either, depending on when they clicked.
 */
const ERROR_CLASS: Record<string, string> = { http_5xx: 'unavailable', timeout: 'unavailable' };

const CANONICAL: ReadonlySet<string> = new Set(CANONICAL_ERRORS);

/** The normalised value of a field, as used by vetoes, evidence and dominant fields. */
export function fieldValue(sig: Signature, f: DominantField): string | null {
  const v = known(sig[f]);
  if (f === 'error_signature' && v) return ERROR_CLASS[v] ?? v;
  return v;
}

/** An error is reliable enough to veto only if it comes from the canonical list (a class counts as canonical). */
export function isCanonicalError(v: string): boolean {
  return CANONICAL.has(v) || Object.values(ERROR_CLASS).includes(v);
}

export function familiesDisjoint(a: Symptom, b: Symptom): boolean {
  const fa = SYMPTOM_FAMILIES[a];
  const fb = SYMPTOM_FAMILIES[b];
  if (!fa || !fb) return false; // "other" or one-off: handled elsewhere
  return !fa.some((f) => fb.includes(f));
}

/**
 * Vetoes of a ticket against a cluster, decided from the cluster's dominant fields.
 * `followup` is true when the ticket continues a thread in the cluster: a follow-up from the same requester, or a
 * ticket quoting the same order. It lifts the one-off vetoes.
 */
export function vetoes(sig: Signature, dom: Dominant, followup: boolean): string[] {
  const out: string[] = [];
  const pairs: [DominantField, string][] = [
    ['carrier', 'carriers differ'],
    ['error_signature', 'errors differ'],
    ['carrier_country', 'countries differ'],
  ];
  const ds = dom.symptom as Symptom | undefined;
  const blind = carrierBlind(sig.symptom, ds);
  for (const [f, label] of pairs) {
    if (blind && f !== 'error_signature') continue;
    const a = fieldValue(sig, f);
    const b = known(dom[f]);
    if (!a || !b || a === b) continue;
    // Invented error names paraphrase the customer's words; they are not a reliable identity, so they never veto.
    if (f === 'error_signature' && (!isCanonicalError(a) || !isCanonicalError(b))) continue;
    out.push(`${label} (${a} vs ${b})`);
  }
  if (ds && familiesDisjoint(sig.symptom, ds)) out.push(`symptom families disjoint (${sig.symptom} vs ${ds})`);
  if (!followup) {
    if (ONE_OFF_SYMPTOMS.has(sig.symptom)) out.push(`one-off symptom (${sig.symptom})`);
    else if (ds && ONE_OFF_SYMPTOMS.has(ds)) out.push(`cluster is a one-off (${ds})`);
  }
  return out;
}
