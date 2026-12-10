// Rule-only signature extractor. No LLM. It shows what the LLM adds.
import type { Carrier, Signature, SignedTicket, Symptom, System, Ticket } from './types.js';

const CARRIER_RX: [Carrier, RegExp][] = [
  ['Colissimo', /\bcolissimo\b/i],
  ['Chronopost', /\bchronopost\b|\bchrono\s?(13|18|relais)\b/i],
  ['Colis Privé', /\bcolis\s?priv[ée]\b/i],
  ['Mondial Relay', /\bmondial\s?relay\b/i],
  ['Correos Express', /\bcorreos(\s?express)?\b/i],
  ['DHL Express', /\bdhl\b/i],
  ['Asendia', /\basendia\b/i],
  ['GLS', /\bgls\b/i],
  ['DPD', /\bdpd\b/i],
  ['UPS', /\bups\b/],
];

const ERROR_RX: [string, RegExp][] = [
  ['eori_missing', /\beori\b/i],
  ['http_5xx', /\b50[0234]\b|service unavailable|internal server error|bad gateway/i],
  ['timeout', /time[- ]?out|timed out|d[ée]lai d[ée]pass[ée]|tiempo de espera/i],
  ['phone_format_invalid', /(phone|t[ée]l[ée]phone|tel[ée]fono).{0,40}(invalid|format|rejet|rechaz)|(invalid|format).{0,20}(phone|t[ée]l[ée]phone)/i],
  ['label_limit_exceeded', /(limit|maximum|max\.?).{0,30}(label|[ée]tiquette|colis|parcel|bulto)/i],
  ['disk_full', /disk full|disque plein|no space left|espace disque/i],
  ['db_access_denied', /access denied|acc[eè]s refus[ée]|permission denied/i],
  ['auth_failed', /\b401\b|unauthori[sz]ed|authentication failed|token (expired|invalid)/i],
  ['payment_status_blocked', /(payment|paiement|pago).{0,30}(pending|en attente|pendiente|bloqu)/i],
];

const SYMPTOM_RX: [Symptom, RegExp][] = [
  ['stock_mismatch', /\bstocks?\b|inventaire|inventory/i],
  ['tracking_not_updating', /tracking|suivi|seguimiento/i],
  ['notification_missing', /notification|e-?mails? (not|pas|no)|ne re[çc]oi(t|vent) (plus )?(les|aucun) (mails?|e-?mails?)/i],
  ['printing_failure', /imprim|print/i],
  ['order_not_imported', /(n'arrive|not (arriving|imported|coming)|no llegan|pas import|non import|manquantes)/i],
  ['label_failure', /[ée]tiquette|label|etiqueta/i],
  ['access_problem', /mot de passe|password|contrase[ñn]a|login|connexion impossible|acc[eè]s/i],
  ['address_issue', /adresse|address|direcci[óo]n/i],
  ['billing_question', /factur|invoice|billing/i],
  ['how_to', /comment (faire|puis)|how (do|can) i|c[óo]mo (puedo|hago)/i],
  ['order_blocked', /bloqu|blocked|stuck/i],
];

const SYSTEM_RX: [System, RegExp][] = [
  ['shopify', /shopify/i],
  ['prestashop', /prestashop/i],
  ['woocommerce', /woocommerce|woo\b/i],
];

const COUNTRY_RX: [string, RegExp][] = [
  ['US', /\b(usa|[ée]tats[- ]unis|united states|estados unidos)\b/i],
  ['DE', /\b(germany|allemagne|alemania|deutschland)\b/i],
  ['IT', /\b(italy|italie|italia)\b/i],
  ['ES', /\b(spain|espagne|espa[ñn]a)\b/i],
  ['BE', /\b(belgium|belgique|b[ée]lgica)\b/i],
  ['GB', /\b(uk|united kingdom|royaume[- ]uni|reino unido)\b/i],
];

const FOLLOWUP_RX = /\b(toujours|still|relance|sigue|seguimos|see (my )?previous|cf\.? (mon|notre) (mail|ticket)|suite [àa]|re:|fw:|tr:)/i;
const ORDER_RX = /\b(?:[A-Z]{2,5}-?\d{4,}|#\d{4,}|\d{8,})\b/g;

const first = <T>(rx: [T, RegExp][], text: string): T | null => rx.find(([, r]) => r.test(text))?.[0] ?? null;

export function baselineSignature(t: Ticket): Signature {
  const text = `${t.summary}\n${t.description}`;
  const symptom = first(SYMPTOM_RX, text) ?? 'other';
  const individual = ['address_issue', 'billing_question', 'how_to', 'access_problem'].includes(symptom);
  return {
    lang: 'other',
    gist_en: t.summary.slice(0, 120),
    symptom,
    carrier: first(CARRIER_RX, text),
    carrier_country: first(COUNTRY_RX, text),
    system: first(SYSTEM_RX, text),
    error_signature: first(ERROR_RX, text),
    error_text: null,
    order_refs: [...new Set(text.match(ORDER_RX) ?? [])],
    sites: t.site ? [t.site] : [],
    scope: 'unknown',
    is_followup: FOLLOWUP_RX.test(text),
    individual_cause_likely: individual,
  };
}

export const baselineExtractor = async (t: Ticket): Promise<SignedTicket> => ({ ticket: t, signature: baselineSignature(t), needs_look: false });
