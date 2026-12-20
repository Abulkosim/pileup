// Plain words for a pile, built from its signatures only: the headline, the why-facts and the update drafts.
// Deterministic and free (no LLM call), in the three languages the desk writes in.
import { carrierBlind, dominantFields, fieldValue, type Signature, type Symptom } from '../core/index';
import { HEADLINE_MAX, type Lang, type UpdateDraft, type WhyFact } from './contract';

export const toLang = (l: Signature['lang'] | undefined): Lang => (l === 'fr' ? 'FR' : l === 'es' ? 'ES' : 'EN');

const COUNTRY: Record<string, { EN: string; FR: string; ES: string; short?: string }> = {
  DE: { EN: 'Germany', FR: 'l’Allemagne', ES: 'Alemania' },
  IT: { EN: 'Italy', FR: 'l’Italie', ES: 'Italia' },
  US: { EN: 'the US', FR: 'les États-Unis', ES: 'EE. UU.', short: 'US' },
  FR: { EN: 'France', FR: 'la France', ES: 'Francia' },
  ES: { EN: 'Spain', FR: 'l’Espagne', ES: 'España' },
  GB: { EN: 'the UK', FR: 'le Royaume-Uni', ES: 'Reino Unido', short: 'UK' },
  BE: { EN: 'Belgium', FR: 'la Belgique', ES: 'Bélgica' },
  NL: { EN: 'the Netherlands', FR: 'les Pays-Bas', ES: 'Países Bajos', short: 'Dutch' },
  PT: { EN: 'Portugal', FR: 'le Portugal', ES: 'Portugal' },
  CH: { EN: 'Switzerland', FR: 'la Suisse', ES: 'Suiza', short: 'Swiss' },
  AT: { EN: 'Austria', FR: 'l’Autriche', ES: 'Austria' },
  PL: { EN: 'Poland', FR: 'la Pologne', ES: 'Polonia' },
  IE: { EN: 'Ireland', FR: 'l’Irlande', ES: 'Irlanda' },
  LU: { EN: 'Luxembourg', FR: 'le Luxembourg', ES: 'Luxemburgo' },
};

/** Short country word for a headline: "Germany", "US". */
export const countryShort = (code: string) => COUNTRY[code]?.short ?? COUNTRY[code]?.EN.replace(/^the /, '') ?? code;

const HEADLINE_PHRASE: Record<Symptom, string> = {
  label_failure: 'labels failing',
  order_blocked: 'orders blocked',
  order_not_imported: 'orders not imported',
  order_status_wrong: 'wrong order status',
  tracking_not_updating: 'tracking stuck',
  stock_mismatch: 'stock out of sync',
  notification_missing: 'emails not sent',
  printing_failure: 'printing down',
  access_problem: 'login problems',
  pickup_missed: 'pickups missed',
  billing_question: 'billing questions',
  how_to: 'how-to questions',
  feature_request: 'feature requests',
  parcel_damaged_lost: 'parcels lost',
  address_issue: 'address problems',
  other: 'same problem',
};

const SYSTEM_NAME: Record<string, string> = {
  shopify: 'Shopify',
  prestashop: 'PrestaShop',
  woocommerce: 'WooCommerce',
  wms: 'WMS',
  tms: 'TMS',
  email: 'Email',
  printer: 'Printer',
};

export interface PileFacts {
  symptom: Symptom;
  carrier: string | null;
  country: string | null;
  system: string | null;
  error: string | null;
}

export function pileFacts(sigs: Signature[]): PileFacts {
  const d = dominantFields(sigs);
  const symptom = ((d.symptom as Symptom | undefined) ?? 'other') as Symptom;
  // For carrier-agnostic failures the carrier of the orders is incidental (the core's own rule).
  const blind = carrierBlind(symptom, symptom);
  return {
    symptom,
    carrier: !blind && d.carrier && d.carrier !== 'other' ? d.carrier : null,
    country: !blind && d.carrier_country ? d.carrier_country : null,
    system: d.system && d.system !== 'other' ? d.system : null,
    error: d.error_signature ?? null,
  };
}

/** A word's stem for repetition checks: lower case, without a plural s ("Emails" and "email" are one word). */
const stem = (w: string) => w.toLowerCase().replace(/(?<=\w{3})s$/, '');

/** True when a word of `part` already appears in `phrase` ("Email" in "emails not sent"). */
export const repeats = (part: string, phrase: string) => {
  const have = new Set(phrase.split(/[\s-]+/).map(stem));
  return part.split(/[\s-]+/).some((w) => have.has(stem(w)));
};

/** At most HEADLINE_MAX characters, whole words, no ellipsis, no word said twice. */
export function headline(f: PileFacts): string {
  const phrase = HEADLINE_PHRASE[f.symptom];
  const named = f.carrier ?? (f.system ? SYSTEM_NAME[f.system] ?? null : null);
  // "Email emails not sent": a subject the phrase already names is left out.
  const subject = named && !repeats(named, phrase) ? named : null;
  const countryWord = f.country ? countryShort(f.country) : null;
  const country = countryWord && !repeats(countryWord, phrase) && !(subject && repeats(countryWord, subject)) ? countryWord : null;
  const options = [
    [subject, country, phrase],
    [subject, phrase],
    [country, phrase],
    [phrase],
  ].map((parts) => parts.filter(Boolean).join(' '));
  const fit = options.find((h) => h.length <= HEADLINE_MAX) ?? phrase.slice(0, HEADLINE_MAX);
  return fit.charAt(0).toUpperCase() + fit.slice(1);
}

const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Why-facts: each shared field with the requests whose own signature carries it, plus one verbatim error quote. */
export function whyFacts(members: { id: string; sig: Signature | null }[], f: PileFacts): WhyFact[] {
  const signed = members.filter((m): m is { id: string; sig: Signature } => !!m.sig);
  const out: WhyFact[] = [];
  if (f.carrier) out.push({ kind: 'carrier', title: 'Carrier', label: f.carrier, matches: signed.filter((m) => m.sig.carrier === f.carrier).map((m) => m.id) });
  else if (f.system) out.push({ kind: 'carrier', title: 'System', label: SYSTEM_NAME[f.system] ?? f.system, matches: signed.filter((m) => m.sig.system === f.system).map((m) => m.id) });
  if (f.country) out.push({ kind: 'country', title: 'Destination', label: countryShort(f.country), matches: signed.filter((m) => m.sig.carrier_country === f.country).map((m) => m.id) });
  // f.error is a normalised class (fieldValue: timeout and http_5xx are both "unavailable"): compare the same way.
  const errorOf = (sig: Signature) => fieldValue(sig, 'error_signature');
  if (f.error) out.push({ kind: 'error', title: 'Error', label: titleCase(f.error), matches: signed.filter((m) => errorOf(m.sig) === f.error).map((m) => m.id) });
  out.push({ kind: 'symptom', title: 'Symptom', label: titleCase(HEADLINE_PHRASE[f.symptom]), matches: signed.filter((m) => m.sig.symptom === f.symptom).map((m) => m.id) });
  const quoted = signed.find((m) => m.sig.error_text && (!f.error || errorOf(m.sig) === f.error));
  if (quoted?.sig.error_text) {
    const text = quoted.sig.error_text.slice(0, 120);
    out.push({ kind: 'quote', title: 'Quoted', label: text, matches: [quoted.id], quote: { requestId: quoted.id, text } });
  }
  return out;
}

// ---------------------------------------------------------------- drafts

const NOUN: Partial<Record<Symptom, Record<Lang, string>>> = {
  label_failure: { EN: 'shipping labels', FR: 'les étiquettes d’expédition', ES: 'las etiquetas de envío' },
  order_blocked: { EN: 'orders that cannot ship', FR: 'des commandes bloquées', ES: 'pedidos bloqueados' },
  order_not_imported: { EN: 'orders not arriving from your shop', FR: 'des commandes qui n’arrivent pas de votre boutique', ES: 'pedidos que no llegan desde su tienda' },
  order_status_wrong: { EN: 'order statuses', FR: 'le statut des commandes', ES: 'los estados de los pedidos' },
  tracking_not_updating: { EN: 'parcel tracking', FR: 'le suivi des colis', ES: 'el seguimiento de los paquetes' },
  stock_mismatch: { EN: 'stock levels', FR: 'les niveaux de stock', ES: 'los niveles de stock' },
  notification_missing: { EN: 'notification emails', FR: 'les e-mails de notification', ES: 'los correos de notificación' },
  printing_failure: { EN: 'label printing', FR: 'l’impression des étiquettes', ES: 'la impresión de etiquetas' },
  access_problem: { EN: 'logging in', FR: 'la connexion', ES: 'el inicio de sesión' },
  pickup_missed: { EN: 'carrier pickups', FR: 'les enlèvements transporteur', ES: 'las recogidas del transportista' },
};
const FALLBACK_NOUN: Record<Lang, string> = { EN: 'orders like yours', FR: 'des commandes comme la vôtre', ES: 'pedidos como el suyo' };

function what(f: PileFacts, lang: Lang): string {
  let s = NOUN[f.symptom]?.[lang] ?? FALLBACK_NOUN[lang];
  if (f.carrier) s += { EN: ` with ${f.carrier}`, FR: ` avec ${f.carrier}`, ES: ` con ${f.carrier}` }[lang];
  if (f.country) {
    const c = COUNTRY[f.country];
    s += { EN: ` to ${c?.EN ?? f.country}`, FR: ` vers ${c?.FR ?? f.country}`, ES: ` a ${c?.ES ?? f.country}` }[lang];
  }
  return s;
}

/**
 * The update text. It claims "several customers" only when the pile has more than one requester, and promises only
 * what the workflow does: the request stays open. It does not promise another message (a requester told once is
 * not written to again by a later update).
 */
/** Ends a sentence once: a phrase that already ends with a period ("EE. UU.") gets no second one. */
export const sentence = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);

const TEMPLATE: Record<Lang, (w: string, several: boolean) => string> = {
  EN: (w, several) =>
    `Hello, we know about a problem with ${sentence(w)}${several ? ' It affects several customers, not only you, and our team' : ' Our team'} is working on it. You don't need to do anything for now. Your request stays open until your order is moving again.`,
  FR: (w, several) =>
    `Bonjour, nous connaissons un problème qui touche ${sentence(w)}${several ? ' Il concerne plusieurs clients, pas seulement vous, et notre équipe y travaille.' : ' Notre équipe y travaille.'} Vous n’avez rien à faire pour l’instant. Votre demande reste ouverte jusqu’à ce que votre commande reparte.`,
  ES: (w, several) =>
    `Hola, conocemos un problema que afecta a ${sentence(w)}${several ? ' Afecta a varios clientes, no solo a usted, y nuestro equipo está trabajando en ello.' : ' Nuestro equipo está trabajando en ello.'} No tiene que hacer nada por ahora. Su solicitud sigue abierta hasta que su pedido vuelva a moverse.`.replace(/ a el /g, ' al '),
};

export const wordCount = (s: string) => s.trim().split(/\s+/).length;

export function draftBody(f: PileFacts, lang: Lang, opts: { requesters?: number } = {}): string {
  return TEMPLATE[lang](what(f, lang), (opts.requesters ?? 2) > 1);
}

/** Drafts per language. `requesters` is the pile's distinct requester count (the "several customers" claim). */
export function drafts(f: PileFacts, requestersByLang: Partial<Record<Lang, number>>, opts: { requesters?: number } = {}): UpdateDraft[] {
  return (['FR', 'EN', 'ES'] as const)
    .filter((l) => (requestersByLang[l] ?? 0) > 0)
    .map((lang) => {
      const body = draftBody(f, lang, opts);
      return { lang, requesters: requestersByLang[lang] ?? 0, body, words: wordCount(body) };
    });
}
