#!/usr/bin/env node
/**
 * Build frontend/src/data/fixture.json from data/dev/raw.json.
 *
 * FROM LABELS, NOT FROM THE CORE. Piles here are the dev set's ground-truth
 * groups, so the page can be built and judged before the core is wired in.
 * The core's real output later fills the same contract (src/data/types.ts).
 *
 * Every count, time, client, site and order on the page is computed below.
 * Hand-written: the headline and signature wording per pile, the patterns
 * that count each "why" fact, the demo lifecycle per pile, and the drafts.
 *
 * Run: node scripts/make-fixture.mjs   (from frontend/)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const RAW = JSON.parse(readFileSync(resolve(ROOT, 'data/dev/raw.json'), 'utf8'));
const OUT = resolve(HERE, '..', 'src/data/fixture.json');

/*
 * "Now" for the demo: Sun 6 Dec 2026, 15:00 Paris time.
 * Why this moment (checked against the data, see README):
 * - GLS Germany is a fast storm: 25 requests from Tue 1 Dec 07:43 to Fri 4 Dec 09:46.
 * - Colissimo US duty-paid is a slow pile: 9 requests over 3 days, the last at 12:56 today.
 * - GLS Italy tracking is slow too: its 15th and last request landed at 14:42, 18 minutes before now.
 * - DPD's pile is still forming (6 so far), and the Shopify import pile is long cleared.
 * Later dev-set requests (after now) are left out: this is a snapshot at now.
 */
const NOW = '2026-12-06T15:00:00+01:00';
const TIME_ZONE = 'Europe/Paris';
const nowMs = Date.parse(NOW);

const HOUR = 3600e3;
/** Demo rule: a pile is folded when its 3rd request lands. */
const FOLD_AT_REQUEST = 3;
/** Demo rule: the first update goes out this long after the fold. */
const UPDATE_LAG = 1 * HOUR;

// ------------------------------------------------------------------ language
// Same word-list vote as eval/checks/check_dataset.py (hand-checked there).
const FRW = new Set('le la les des du de un une et est pas on nous vous je mon ma mes ce cette sur pour avec sans mais encore depuis toujours commande commandes étiquette bloquée personne client qui quoi comment où faut'.split(' '));
const ESW = new Set('el la los las del un una y es no hay nosotros mi mis este esta sobre para con sin pero todavía desde pedido pedidos etiqueta cliente que cómo dónde sigue ayer hoy'.split(' '));
const ENW = new Set('the a an and is not we you i my our this that on for with without but still since order orders label customer who what how where why'.split(' '));
function langOf(t) {
	const w = (t.summary + ' ' + t.description).toLowerCase().match(/[a-zà-ÿ']+/g) ?? [];
	const sc = {
		FR: w.filter((x) => FRW.has(x)).length,
		ES: w.filter((x) => ESW.has(x)).length,
		EN: w.filter((x) => ENW.has(x)).length,
	};
	return Object.entries(sc).sort((a, b) => b[1] - a[1])[0][0];
}

const ORDER_RE = /\b[A-Z]{2}-P?\d{4}\b/g;
const text = (t) => t.summary + ' ' + t.description;

// ------------------------------------------------------------------ tickets
const tickets = RAW.tickets
	.map((t) => ({
		...t,
		ms: Date.parse(t.created),
		group: RAW.labels[t.id].group,
		lang: langOf(t),
		orders: [...new Set(text(t).match(ORDER_RE) ?? [])],
	}))
	.filter((t) => t.ms <= nowMs)
	.sort((a, b) => a.ms - b.ms);

// ------------------------------------------------------------------ piles (hand wording)
// Headlines must fit a lane whole at 1024 px: the page never ends text in "…".
const HEADLINE_MAX = 28; // same as src/data/types.ts
// Each why-fact has a short title ("Carrier") and a short value ("Colissimo"); the page adds "in n of N".
const PILES = {
	'G-colissimo-us-ddp': {
		headline: 'Colissimo refuses US DDP',
		state: 'incident',
		updates: [],
		why: [
			{ kind: 'carrier', title: 'Carrier', label: 'Colissimo', re: /colissimo/i },
			{ kind: 'country', title: 'Destination', label: 'US', re: /\bUSA?\b|\bUS\b|États-Unis|Etats-Unis|Boston/i },
			{ kind: 'symptom', title: 'Terms', label: 'Duties paid', re: /DDP|duty paid|duties|droits (acquittés|payés)|taxes (à notre charge|payées)|douane réglés|todo pagado|aduana/i },
			{ kind: 'quote', title: 'Quoted', re: /« ?sender customs ID: missing ?»/ },
		],
	},
	'G-dpd-parcel-count': {
		headline: 'DPD rejects big consignments',
		state: 'forming',
		updates: [],
		why: [
			{ kind: 'carrier', title: 'Carrier', label: 'DPD', re: /\bDPD\b/ },
			{ kind: 'symptom', title: 'Parcels', label: '11 or more to one address', re: /\b(1[1-9]|[2-9]\d)\s*(cartons|packages|bultos|colis)\b|\btreize\b/i },
			{ kind: 'quote', title: 'Quoted', re: /'parcel list invalid'/ },
		],
	},
	'G-gls-it-events': {
		headline: 'GLS Italy tracking stuck',
		state: 'update_sent',
		updates: ['fold'],
		why: [
			{ kind: 'carrier', title: 'Carrier', label: 'GLS', re: /\bGLS\b/ },
			{ kind: 'country', title: 'Destination', label: 'Italy', re: /Ital|Parma|Bologna|Turin|Pisa|Bari|Milan|Gênes|Modène|Trieste|consegna/i },
			{ kind: 'quote', title: 'Quoted', re: /« ?in consegna ?»/ },
		],
	},
	'G-gls-de-labels': {
		headline: 'GLS Germany labels failing',
		state: 'verifying',
		updates: ['fold', 'last'],
		why: [
			{ kind: 'carrier', title: 'Carrier', label: 'GLS', re: /\bGLS\b/ },
			{ kind: 'country', title: 'Destination', label: 'Germany', re: /Allemagne|Germany|German|\bDE\b|Alemania|Essen|Kiel|Leipzig|Bremen|Hambourg|Hamburg|Düsseldorf|Ulm|Berlin|Bonn|Cologne|Köln|München|Munich|Frankfurt|Stuttgart|Dortmund|Hannover/i },
			{ kind: 'quote', title: 'Quoted', re: /« ?503 Service Unavailable ?»/ },
		],
	},
	'G-shopify-orders': {
		headline: 'Shopify orders not in WMS',
		state: 'cleared',
		updates: ['fold', 'last'],
		why: [
			{ kind: 'carrier', title: 'System', label: 'Shopify', re: /shopify|storefront|boutique|tienda|caisse web/i },
			{ kind: 'symptom', title: 'Symptom', label: 'Paid order missing', re: /paid|paiement|cobrado|payment|missing|rien chez nous|no entra|pas en prépa|hasn't appeared|ends at/i },
		],
	},
};
for (const [g, p] of Object.entries(PILES)) {
	if (p.headline.length > HEADLINE_MAX) throw new Error(`${g}: headline over ${HEADLINE_MAX} characters`);
}
// Lane order on the page: most in need of a decision first.
const ORDER = ['forming', 'incident', 'update_sent', 'verifying', 'cleared'];
const SELECTED = 'G-colissimo-us-ddp';

// ------------------------------------------------------------------ drafts (selected pile)
const DRAFTS = {
	'G-colissimo-us-ddp': {
		FR: "Bonjour, nous savons pourquoi Colissimo refuse les étiquettes vers les États-Unis en droits payés (DDP) : Colissimo demande maintenant l'identifiant douane de l'expéditeur, et notre modèle douane ne l'envoie pas encore. Nous corrigeons le modèle. Vous n'avez rien à changer. Votre demande reste ouverte jusqu'à ce que votre colis ait quitté l'entrepôt.",
		EN: "Hello, we know why Colissimo refuses labels to the US with duties paid (DDP): Colissimo now asks for the sender's customs ID, and our customs template does not send it yet. We are fixing the template. You don't need to change anything. Your request stays open until your parcel has left the warehouse.",
		ES: 'Hola, sabemos por qué Colissimo rechaza las etiquetas a EE. UU. con derechos pagados (DDP): Colissimo pide ahora el identificador aduanero del remitente y nuestra plantilla de aduana aún no lo envía. Estamos corrigiendo la plantilla. No tiene que cambiar nada. Su solicitud sigue abierta hasta que su paquete salga del almacén.',
	},
};

// ------------------------------------------------------------------ helpers
const iso = (ms) => {
	// Keep the data's own offset (+01:00 in December, Paris).
	const d = new Date(ms + HOUR);
	return d.toISOString().replace(/\.\d{3}Z$/, '+01:00');
};
const words = (s) => s.trim().split(/\s+/).length;
const uniq = (xs) => [...new Set(xs)];
const countBy = (xs, f) => xs.reduce((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});

/** Each requester counts once, in the language of their latest request. */
function requesterLangs(members) {
	const latest = new Map();
	for (const m of members) latest.set(m.requester.email, m.lang);
	return countBy([...latest.values()], (l) => l);
}

// ------------------------------------------------------------------ build piles
const piles = [];
for (const [gid, spec] of Object.entries(PILES)) {
	const members = tickets.filter((t) => t.group === gid);
	if (members.length < 2) throw new Error(`${gid}: fewer than 2 requests before now`);
	const n = members.length;

	const foldedMs = spec.state === 'forming' ? null : members[FOLD_AT_REQUEST - 1].ms;
	const sentMs = spec.updates.map((a) => (a === 'fold' ? foldedMs : members.at(-1).ms) + UPDATE_LAG);
	for (const s of sentMs) if (s > nowMs) throw new Error(`${gid}: update after now`);
	const lastSent = sentMs.at(-1) ?? null;
	// A requester is told once any of their requests in the pile existed when an update went out.
	const reached = new Set(members.filter((t) => lastSent !== null && t.ms <= lastSent).map((t) => t.requester.email));

	const firstDay = new Date(members[0].ms + HOUR).toISOString().slice(0, 10);
	const verifiedOf = (t) => {
		if (spec.state === 'cleared') return true;
		// Demo rule: in a verifying pile, the first day's orders got labels first and are confirmed moving.
		if (spec.state === 'verifying') return new Date(t.ms + HOUR).toISOString().slice(0, 10) === firstDay;
		return false;
	};

	const memberViews = members
		.map((t) => ({
			id: t.id,
			at: t.created,
			summary: t.summary,
			description: t.description,
			requester: { name: t.requester.name, org: t.requester.org },
			site: t.site,
			channel: t.channel,
			lang: t.lang,
			orders: t.orders,
			state: spec.state === 'forming' ? 'proposed' : verifiedOf(t) ? 'verified' : 'waiting',
			told: reached.has(t.requester.email),
		}))
		.reverse();

	const why = [];
	for (const w of spec.why) {
		if (w.kind === 'quote') {
			const hit = members.find((t) => w.re.test(t.description));
			if (!hit) throw new Error(`${gid}: quote ${w.re} not found`);
			const q = hit.description.match(w.re)[0].replace(/^« ?| ?»$|^'|'$/g, '');
			why.push({ kind: 'quote', title: w.title, label: q, matches: [hit.id], quote: { requestId: hit.id, text: q } });
		} else {
			const matches = members.filter((t) => w.re.test(text(t))).map((t) => t.id);
			why.push({ kind: w.kind, title: w.title, label: w.label, matches });
		}
	}

	const updates = sentMs.map((ms, i) => {
		const reached = members.filter((t) => t.ms <= ms);
		const byLang = requesterLangs(reached);
		return {
			n: i + 1,
			sentAt: iso(ms),
			requesters: Object.values(byLang).reduce((a, b) => a + b, 0),
			byLang,
		};
	});
	const untoldMembers = members.filter((t) => !reached.has(t.requester.email));
	const untold = spec.state === 'forming' ? {} : requesterLangs(untoldMembers);

	let drafts = null;
	if (DRAFTS[gid]) {
		drafts = Object.entries(DRAFTS[gid]).map(([lang, body]) => {
			const wc = words(body);
			if (wc >= 60) throw new Error(`${gid} ${lang} draft has ${wc} words`);
			return { lang, requesters: untold[lang] ?? 0, body, words: wc };
		});
	}

	const verified = memberViews.filter((m) => m.state === 'verified').length;
	piles.push({
		id: gid,
		headline: spec.headline,
		state: spec.state,
		first: members[0].created,
		last: members.at(-1).created,
		members: memberViews,
		why,
		blast: {
			requests: n,
			requesters: uniq(members.map((t) => t.requester.email)).length,
			clients: uniq(members.map((t) => t.requester.org)).sort(),
			sites: uniq(members.map((t) => t.site)).sort(),
			orders: uniq(members.flatMap((t) => t.orders)).sort(),
		},
		verified,
		waiting: spec.state === 'forming' ? 0 : n - verified,
		foldedAt: foldedMs === null ? null : iso(foldedMs),
		updates,
		untold,
		drafts,
	});
}
piles.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Date.parse(b.last) - Date.parse(a.last));

// Every group with requests before now must be a pile on the page.
const seen = new Set(tickets.filter((t) => t.group).map((t) => t.group));
for (const g of seen) if (!PILES[g]) throw new Error(`group ${g} has requests before now but no pile`);

const oneOffTickets = tickets.filter((t) => t.group === null);
const oneOffs = oneOffTickets
	.map((t) => ({ id: t.id, at: t.created, summary: t.summary, org: t.requester.org, lang: t.lang }))
	.reverse();

// Error demo: the two one-offs with the longest text (pasted logs, forwarded mail)
// stand in for requests the reader failed on.
const unreadDemo = [...oneOffTickets]
	.sort((a, b) => text(b).length - text(a).length)
	.slice(0, 2)
	.map((t) => ({ id: t.id, at: t.created, summary: t.summary, org: t.requester.org, lang: t.lang }));

const fixture = {
	source: {
		kind: 'labels',
		note: 'From labels, not from the core: piles are the dev set’s ground-truth groups (data/dev/raw.json).',
	},
	now: NOW,
	timeZone: TIME_ZONE,
	readSince: tickets[0].created,
	readCount: tickets.length,
	arrivals: tickets.map((t) => ({ requestId: t.id, at: t.created, pileId: t.group })),
	piles,
	oneOffs,
	selectedPileId: SELECTED,
	unreadDemo,
};

writeFileSync(OUT, JSON.stringify(fixture, null, '\t') + '\n');

/*
 * Demo proposal (hand-written, same shape as listProposals in src/forge/resolvers.ts):
 * a reconcile pass wants to move a one-off that names GLS into the GLS Germany pile, and the
 * hard-rule check holds it for an agent because the countries differ. It is the dev set's hard
 * case "a one-off that mentions a carrier with an outage that week, but has its own cause".
 */
const held = tickets.find((t) => t.id === 'T-085');
if (!held || held.group !== null) throw new Error('T-085 must be a one-off before now');
const proposals = [
	{
		id: 'demo-p1',
		pass: 2,
		source: 'reconcile',
		op: 'move',
		reason: 'Names GLS and a label it cannot use, like the requests in this pile.',
		ticketIds: [held.id],
		clusterIds: [],
		toCluster: 'G-gls-de-labels',
		warnings: ['countries differ (DE vs GB)'],
		createdAt: new Date(Date.parse(held.created) + 20 * 60e3).toISOString(),
	},
];
writeFileSync(resolve(HERE, '..', 'src/data/fixture-proposals.json'), JSON.stringify(proposals, null, '\t') + '\n');

// Short report so the choice of "now" can be checked at a glance.
console.log(`now ${NOW} · read ${tickets.length} requests since ${tickets[0].created} · ${piles.length} piles · ${oneOffs.length} one-offs`);
for (const p of piles) {
	console.log(
		`  ${p.state.padEnd(11)} ${String(p.blast.requests).padStart(2)} req ${p.first.slice(5, 16)} → ${p.last.slice(5, 16)}  ${p.headline}` +
			`  · ${p.blast.requesters} requesters · ${p.blast.clients.length} clients · ${p.blast.sites.length} sites · ${p.blast.orders.length} orders · verified ${p.verified}`,
	);
	for (const w of p.why) console.log(`      why: ${w.title}: ${w.quote ? `«${w.quote.text}» ${w.quote.requestId}` : `${w.label} in ${w.matches.length} of ${p.blast.requests}`}`);
	if (p.drafts) console.log(`      drafts: ${p.drafts.map((d) => `${d.lang} ${d.requesters} req, ${d.words} words`).join(' · ')}`);
	if (p.updates.length) console.log(`      updates: ${p.updates.map((u) => `#${u.n} ${u.sentAt.slice(5, 16)} → ${u.requesters}`).join(' · ')} · untold ${JSON.stringify(p.untold)}`);
}
console.log(`  unread demo: ${unreadDemo.map((u) => u.id).join(', ')}`);
