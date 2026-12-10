// Usage: npx tsx eval/run.ts --set dev|fixture --method core|baseline|twin|tiered [--variant normal|stripped]
//        tiered: [--reconcile-model claude-sonnet-5-5|claude-haiku-5-5|claude-opus-5-5] [--cadence-hours 24] [--window-days 7]
//                [--salt x: a fresh sample of the reconcile calls only; the instant tier stays cached]
//                [--accept all|safe: safe declines proposals that carry a warning; all is the default]
//                [--cadence end|tickets:N: one pass at the end, or a pass every N tickets; default every --cadence-hours]
//                [--instant core|baseline: the instant tier under review; baseline is a stress test for splits]
//        [--join N] [--ask N] [--label name] [--cache subdir-of-eval/cache, for a cold-cache repeat]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baselineExtractor } from '../src/core/baseline.js';
import { DEFAULT_PARAMS, groupTickets, type EngineParams } from '../src/core/engine.js';
import { llmAdjudicator } from '../src/core/adjudicate.js';
import { llmSignatureExtractor } from '../src/core/signature.js';
import { cliLlm, limiter } from '../src/core/llm/cli.js';
import type { Decision, SignedTicket, Ticket } from '../src/core/types.js';
import { cachedLlm, newLedger } from './cached-llm.js';
import { computeMetrics, type Metrics, type Truth } from './metrics.js';
import { runTwin } from './twin.js';
import { stripTicket } from './strip.js';
import { project, runTiered, tieredSection } from './tiered.js';
import type { ReconcilePass } from '../src/core/reconcile.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

interface RawSet {
  tickets: Ticket[];
  labels: Record<string, { group: string | null; cause: string }>;
  groups: Record<string, { cause: string; carrier: string | null; start?: string; scope?: string }>;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function loadSet(set: string): RawSet {
  if (set === 'holdout' && process.env.PILEUP_ALLOW_HOLDOUT !== '1') {
    throw new Error('holdout is run by the lead only, once per frozen version (set PILEUP_ALLOW_HOLDOUT=1)');
  }
  const file = set === 'fixture' ? join(ROOT, 'eval/fixtures/raw.json') : join(ROOT, 'data', set, 'raw.json');
  return JSON.parse(readFileSync(file, 'utf8')) as RawSet;
}

const pct = (x: number) => (x * 100).toFixed(1);
const oneLine = (s: string, n = 140) => s.replace(/\s+/g, ' ').trim().slice(0, n);

async function main() {
  const set = arg('set') ?? 'fixture';
  const method = arg('method') ?? 'baseline';
  const label = arg('label');
  const variant = arg('variant') ?? 'normal';
  if (!['core', 'baseline', 'twin', 'tiered'].includes(method)) throw new Error(`unknown method ${method}`);
  const reconcileModel = arg('reconcile-model') ?? 'claude-sonnet-5-5';
  const cadenceH = Number(arg('cadence-hours') ?? 24);
  const windowDays = Number(arg('window-days') ?? 7);
  const cadenceArg = arg('cadence'); // "end", "tickets:25", or unset for every --cadence-hours
  const cadenceTickets = cadenceArg?.startsWith('tickets:') ? Number(cadenceArg.slice(8)) : undefined;
  const endOnly = cadenceArg === 'end';
  const instant = arg('instant') ?? 'core'; // tiered: the instant tier under review, core or baseline (a stress test)
  if (!['normal', 'stripped'].includes(variant)) throw new Error(`unknown variant ${variant}`);
  const data = loadSet(set);
  let tickets = data.tickets;
  if (variant === 'stripped') {
    tickets = tickets.map(stripTicket);
    mkdirSync(join(ROOT, 'eval/cache'), { recursive: true });
    writeFileSync(join(ROOT, `eval/cache/${set}-stripped-tickets.json`), JSON.stringify(tickets, null, 1));
  }
  const byId = new Map(tickets.map((t) => [t.id, t]));
  const truth: Truth = Object.fromEntries(tickets.map((t) => [t.id, data.labels[t.id]?.group ?? null]));

  const params: EngineParams = {
    ...DEFAULT_PARAMS,
    ...(arg('join') ? { join: Number(arg('join')) } : {}),
    ...(arg('ask') ? { ask: Number(arg('ask')) } : {}),
  };

  const ledger = newLedger();
  const llm = cachedLlm(cliLlm({ concurrency: 6, timeoutMs: method === 'twin' || method === 'tiered' ? 900_000 : 180_000, onFailedCost: (usd) => (ledger.failedCostUsd += usd) }), join(ROOT, 'eval/cache', arg('cache') ?? ''), ledger, arg('salt') ? { value: arg('salt')!, tools: ['propose_changes'] } : undefined);
  const t0 = Date.now();

  let clusters: string[][];
  let decisions: Decision[] = [];
  let signed: SignedTicket[] = [];
  let causes: string[] = [];
  let engineClusters = new Map<string, string[]>();
  let passes: ReconcilePass[] = [];

  if (method === 'twin') {
    ({ clusters, causes } = await runTwin(llm, tickets));
  } else {
    if (method === 'baseline' || (method === 'tiered' && instant === 'baseline')) {
      signed = await Promise.all(tickets.map(baselineExtractor));
    } else {
      const extract = llmSignatureExtractor(llm, { onError: (t, e) => console.error(`signature ${t.id}: ${String(e).slice(0, 200)}`) });
      const pool = limiter(6);
      let done = 0;
      signed = await Promise.all(
        tickets.map((t) =>
          pool(async () => {
            const r = await extract(t);
            if (++done % 25 === 0) console.error(`signatures ${done}/${tickets.length}`);
            return r;
          }),
        ),
      );
    }
    const adjudicate = method === 'core' || (method === 'tiered' && instant === 'core') ? llmAdjudicator(llm) : undefined;
    let res;
    if (method === 'tiered') {
      // --accept safe: decline any proposal that carries a warning (hard-rule conflict, flip-flop, or undoing hard evidence).
      const accept = arg('accept') === 'safe' ? (_p: unknown, w: string[]) => w.length === 0 : undefined;
      ({ result: res, passes } = await runTiered(signed, { params, adjudicate, llm, model: reconcileModel, cadenceH, cadenceTickets, endOnly, windowDays, accept }));
    } else {
      res = await groupTickets(signed, { params, adjudicate });
    }
    clusters = res.clusters.map((c) => c.members);
    decisions = res.decisions;
    engineClusters = new Map(res.clusters.map((c) => [c.id, c.members]));
  }

  const m = computeMetrics(clusters, truth);
  const modelTag =
    method === 'tiered'
      ? `-${reconcileModel.replace(/^claude-/, '').replace(/-\d.*$/, '')}${instant !== 'core' ? `-on-${instant}` : ''}${endOnly ? '-end' : cadenceTickets ? `-every${cadenceTickets}` : ''}`
      : '';
  const name = `${set}-${variant === 'stripped' ? 'stripped-' : ''}${method}${modelTag}${label ? `-${label}` : ''}`;
  const proj = method === 'tiered' ? project(passes, reconcileModel, cadenceTickets ? { tickets: cadenceTickets } : { hours: cadenceH }, windowDays) : undefined;
  const bar = barCheck(m, variant);
  const groupInfo = groupStats(m, tickets, truth);
  const outDir = join(ROOT, 'eval/results');
  mkdirSync(outDir, { recursive: true });
  const sigById = Object.fromEntries(signed.map((s) => [s.ticket.id, s.signature]));
  writeFileSync(
    join(outDir, `${name}.json`),
    JSON.stringify(
      {
        set,
        method,
        params: method === 'twin' ? null : params,
        elapsedMs: Date.now() - t0,
        cost: ledger,
        variant,
        metrics: m,
        bar,
        groupStats: groupInfo,
        clusters: clusters.filter((c) => c.length > 1),
        causes: method === 'twin' ? causes.filter(Boolean) : undefined,
        decisions,
        signatures: method === 'twin' ? undefined : sigById,
        reconcile: method === 'tiered' ? { model: reconcileModel, instant, cadence: cadenceArg ?? `hours:${cadenceH}`, windowDays, passes, projection: proj } : undefined,
      },
      null,
      1,
    ),
  );
  let md = report(name, method, params, m, clusters, decisions, causes, data, byId, sigById, ledger, engineClusters, bar, groupInfo);
  if (method === 'tiered') md += `\n${tieredSection(passes, proj!, reconcileModel, (id) => data.labels[id]?.group ?? (id.startsWith('C') ? '' : 'one-off'))}\n`;
  writeFileSync(join(outDir, `${name}.md`), md);
  console.log(
    `${name}: B3 P ${pct(m.bcubed.precision)} R ${pct(m.bcubed.recall)} F1 ${pct(m.bcubed.f1)} | pair P ${pct(m.pairwise.precision)} R ${pct(m.pairwise.recall)} | groups ${m.groupsRecovered}/${m.groupsTotal} | false merges ${m.falseMerges.length} (cross ${m.crossGroupMerges}, severe ${m.severeMerges}, one-offs in incidents ${m.oneOffsMerged}) | one-off purity ${pct(m.oneOffPurity)} | missed joins ${m.missedJoins.length} | cost fresh $${ledger.freshCostUsd.toFixed(4)} total $${ledger.totalCostUsd.toFixed(4)} (${ledger.freshCalls} fresh, ${ledger.cachedCalls} cached; failed calls $${ledger.failedCostUsd.toFixed(4)})`,
  );
}

function report(
  name: string,
  method: string,
  params: EngineParams,
  m: Metrics,
  clusters: string[][],
  decisions: Decision[],
  causes: string[],
  data: RawSet,
  byId: Map<string, Ticket>,
  sigs: Record<string, SignedTicket['signature']>,
  ledger: ReturnType<typeof newLedger>,
  engineClusters: Map<string, string[]>,
  bar: BarItem[],
  groupInfo: GroupStats,
): string {
  const dec = new Map(decisions.map((d) => [d.ticketId, d]));
  const label = (id: string) => data.labels[id]?.group ?? 'one-off';
  const sigLine = (id: string) => {
    const s = sigs[id];
    if (!s) return '';
    return ` \`${[s.symptom, s.carrier, s.carrier_country, s.system, s.error_signature, s.is_followup ? 'followup' : '', s.individual_cause_likely ? 'individual' : ''].filter(Boolean).join(' · ')}\``;
  };
  const line = (id: string) => {
    const t = byId.get(id)!;
    const d = dec.get(id);
    const why = (d?.why ? ` — why: ${d.why}` : '') + (d?.note ? ` — note: ${d.note}` : '');
    return `- **${id}** [${label(id)}] ${t.created.slice(5, 16)} ${t.requester.org}: ${oneLine(t.summary, 90)}${sigLine(id)}${why}`;
  };
  const candLine = (id: string) => {
    const d = dec.get(id);
    if (!d) return '';
    if (d.needs_look) return '  - needs_look (signature failed)';
    if (!d.candidates.length) return '  - no open cluster was eligible';
    return d.candidates
      .slice(0, 3)
      .map((c) => {
        const mem = engineClusters.get(c.clusterId) ?? [];
        const members = ` (${mem.slice(0, 3).map((i) => `${i}[${label(i)}]`).join(' ')}${mem.length > 3 ? ` +${mem.length - 3}` : ''})`;
        const adj = c.adjudication ? `, adjudicated ${c.adjudication.same_cause}: ${c.adjudication.reason}` : '';
        return `  - vs ${c.clusterId}${members}: score ${c.score} [${c.evidence.join(', ')}]${c.vetoes.length ? ` VETO ${c.vetoes.join('; ')}` : ''}${adj}`;
      })
      .join('\n');
  };

  const out: string[] = [];
  out.push(`# ${name}`, '');
  out.push(`Method: ${method}. ${method === 'twin' ? '' : `JOIN ${params.join}, ASK ${params.ask}.`} LLM cost this run: $${ledger.freshCostUsd.toFixed(4)} fresh, $${ledger.totalCostUsd.toFixed(4)} including cached (${ledger.freshCalls} fresh calls, ${ledger.cachedCalls} cached; failed calls cost $${ledger.failedCostUsd.toFixed(4)}).`, '');
  out.push('| metric | value |', '|---|---|');
  out.push(`| tickets | ${m.n} |`);
  out.push(`| B-cubed P / R / F1 | ${pct(m.bcubed.precision)} / ${pct(m.bcubed.recall)} / **${pct(m.bcubed.f1)}** |`);
  out.push(`| pairwise P / R | ${pct(m.pairwise.precision)} / ${pct(m.pairwise.recall)} |`);
  out.push(`| groups recovered | ${m.groupsRecovered} / ${m.groupsTotal} |`);
  out.push(`| false merges (clusters) | ${m.falseMerges.length} (cross-group ${m.crossGroupMerges}, severe ${m.severeMerges}) |`);
  out.push(`| true one-offs placed in incidents | ${m.oneOffsMerged} |`);
  out.push(`| one-off purity | ${pct(m.oneOffPurity)} |`);
  out.push(`| missed joins (tickets) | ${m.missedJoins.length} |`, '');

  out.push('## Bar', '', '| check | target | value | pass |', '|---|---|---|---|');
  for (const b of bar) out.push(`| ${b.name} | ${b.target} | ${b.value} | ${b.pass ? 'yes' : '**NO**'} |`);
  out.push('');
  out.push(`Slow piles (first to last ticket >= ${SLOW_H}h): B-cubed recall ${pct(groupInfo.slowRecall)} over ${groupInfo.slowTickets} tickets. Fast piles: ${pct(groupInfo.fastRecall)} over ${groupInfo.fastTickets} tickets.`, '');
  out.push('| group | size | span h | pace | recall | main share | recovered |', '|---|---|---|---|---|---|---|');
  for (const [g, x] of Object.entries(groupInfo.groups)) {
    out.push(`| ${g} | ${x.size} | ${x.spanH.toFixed(0)} | ${x.slow ? 'slow' : 'fast'} | ${pct(x.recall)} | ${pct(x.mainShare)} | ${m.recovered[g] ? 'yes' : 'no'} |`);
  }
  out.push('');
  out.push('## Groups', '');
  const clusterOf = new Map<string, number>();
  clusters.forEach((c, i) => c.forEach((id) => clusterOf.set(id, i)));
  for (const [g, info] of Object.entries(data.groups)) {
    const members = Object.entries(data.labels).filter(([, l]) => l.group === g).map(([id]) => id);
    const split = new Map<number, number>();
    members.forEach((id) => split.set(clusterOf.get(id) ?? -1, (split.get(clusterOf.get(id) ?? -1) ?? 0) + 1));
    const parts = [...split.values()].sort((a, b) => b - a).join('+');
    out.push(`- ${m.recovered[g] ? 'recovered' : '**not recovered**'} ${g} (${members.length}; split ${parts}): ${oneLine(info.cause, 120)}`);
  }
  out.push('');

  out.push(`## False merges (${m.falseMerges.length})`, '');
  for (const f of m.falseMerges) {
    const ci = f.clusterIndex;
    out.push(`### Cluster of ${f.members.length}: ${Object.entries(f.groups).map(([g, ids]) => `${g}×${ids.length}`).join(', ')}${f.oneOffs.length ? `, one-offs×${f.oneOffs.length}` : ''}${causes[ci] ? ` — twin cause: ${oneLine(causes[ci]!, 120)}` : ''}`);
    for (const id of f.members) out.push(line(id));
    out.push('');
  }

  out.push(`## Missed joins (${m.missedJoins.length})`, '');
  const byGroup = new Map<string, typeof m.missedJoins>();
  for (const x of m.missedJoins) byGroup.set(x.group, [...(byGroup.get(x.group) ?? []), x]);
  for (const [g, xs] of byGroup) {
    const main = clusters[xs[0]!.mainCluster] ?? [];
    out.push(`### ${g}: main cluster holds ${main.filter((id) => data.labels[id]?.group === g).length} (${main.slice(0, 6).join(', ')}${main.length > 6 ? ', ...' : ''})`);
    for (const x of xs) {
      const where = clusters[x.inCluster]!;
      out.push(`${line(x.id)}${where.length > 1 ? ` (sits in a cluster of ${where.length} with ${where.filter((i) => i !== x.id).slice(0, 4).join(', ')})` : ' (alone)'}`);
      const c = candLine(x.id);
      if (c) out.push(c);
    }
    out.push('');
  }
  const looks = decisions.filter((d) => d.needs_look);
  if (looks.length) out.push(`## needs_look (${looks.length})`, '', ...looks.map((d) => line(d.ticketId)), '');
  return out.join('\n');
}

interface BarItem {
  name: string;
  target: string;
  value: string;
  pass: boolean;
}

/** The lead's bar (2026-12-10) plus the design's holdout bar, checked here on dev. */
function barCheck(m: Metrics, variant: string): BarItem[] {
  const attachedRate = 1 - m.oneOffPurity;
  const items: BarItem[] = [
    { name: 'merges across two true causes (any size)', target: '0', value: String(m.crossGroupMerges), pass: m.crossGroupMerges === 0 },
    { name: 'one-offs wrongly attached', target: '<= 2%', value: `${pct(attachedRate)}%`, pass: attachedRate <= 0.02 + 1e-9 },
    { name: 'merges between true groups of size >= 3', target: '0', value: String(m.severeMerges), pass: m.severeMerges === 0 },
  ];
  if (variant === 'stripped') items.push({ name: 'B-cubed recall (stripped)', target: '>= 90%', value: pct(m.bcubed.recall), pass: m.bcubed.recall >= 0.9 });
  else items.push({ name: 'B-cubed F1 (normal)', target: '>= 95%', value: pct(m.bcubed.f1), pass: m.bcubed.f1 >= 0.95 });
  return items;
}

const SLOW_H = 24;

interface GroupStats {
  groups: Record<string, { size: number; spanH: number; slow: boolean; recall: number; mainShare: number }>;
  slowRecall: number;
  slowTickets: number;
  fastRecall: number;
  fastTickets: number;
}

/** Per-group recall, split into slow piles (spread over 2+ days: first to last ticket >= 24h) and fast ones. */
function groupStats(m: Metrics, tickets: Ticket[], truth: Truth): GroupStats {
  const times = new Map<string, number[]>();
  for (const t of tickets) {
    const g = truth[t.id];
    if (g) times.set(g, [...(times.get(g) ?? []), Date.parse(t.created)]);
  }
  const groups: GroupStats['groups'] = {};
  let sR = 0, sN = 0, fR = 0, fN = 0;
  for (const [g, pg] of Object.entries(m.perGroup)) {
    const ts = times.get(g) ?? [0];
    const spanH = (Math.max(...ts) - Math.min(...ts)) / 3_600_000;
    const slow = spanH >= SLOW_H;
    groups[g] = { size: pg.size, spanH, slow, recall: pg.recall, mainShare: pg.mainShare };
    if (pg.size < 2) continue;
    if (slow) { sR += pg.recall * pg.size; sN += pg.size; } else { fR += pg.recall * pg.size; fN += pg.size; }
  }
  return { groups, slowRecall: sN ? sR / sN : 1, slowTickets: sN, fastRecall: fN ? fR / fN : 1, fastTickets: fN };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
