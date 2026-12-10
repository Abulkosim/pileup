// Scoring of a predicted clustering against truth labels. Only the scorer reads labels.

export type Truth = Record<string, string | null>; // ticket id -> group id, or null for a one-off

export interface FalseMerge {
  clusterIndex: number;
  members: string[];
  groups: Record<string, string[]>; // true group -> member ids
  oneOffs: string[];
}

export interface MissedJoin {
  id: string;
  group: string;
  mainCluster: number; // index of the predicted cluster that holds most of the group
  inCluster: number;
}

export interface Metrics {
  n: number;
  bcubed: { precision: number; recall: number; f1: number };
  pairwise: { precision: number; recall: number; f1: number };
  groupsRecovered: number;
  groupsTotal: number;
  recovered: Record<string, boolean>;
  /** Per true group: size, B-cubed recall averaged over its members, and the share held by its main cluster. */
  perGroup: Record<string, { size: number; recall: number; mainShare: number }>;
  falseMerges: FalseMerge[];
  crossGroupMerges: number;
  /** Clusters that mix two or more true groups of size 3 or more. The bar requires zero. */
  severeMerges: number;
  oneOffsMerged: number;
  oneOffPurity: number;
  missedJoins: MissedJoin[];
}

const f1 = (p: number, r: number) => (p + r === 0 ? 0 : (2 * p * r) / (p + r));
const pairs = (n: number) => (n * (n - 1)) / 2;

/** `pred` is a list of clusters (ticket ids). Ids in truth but absent from pred count as singletons; ids not in truth are ignored. */
export function computeMetrics(pred: string[][], truth: Truth): Metrics {
  const ids = Object.keys(truth);
  const clusters: string[][] = [];
  const seen = new Set<string>();
  for (const c of pred) {
    const kept = c.filter((id) => id in truth && !seen.has(id));
    kept.forEach((id) => seen.add(id));
    if (kept.length) clusters.push(kept);
  }
  for (const id of ids) if (!seen.has(id)) clusters.push([id]);

  const clusterOf = new Map<string, number>();
  clusters.forEach((c, i) => c.forEach((id) => clusterOf.set(id, i)));
  // A one-off is its own class.
  const cls = (id: string) => truth[id] ?? `__oneoff__${id}`;
  const classMembers = new Map<string, string[]>();
  for (const id of ids) classMembers.set(cls(id), [...(classMembers.get(cls(id)) ?? []), id]);

  // B-cubed
  let bp = 0;
  let br = 0;
  for (const id of ids) {
    const c = clusters[clusterOf.get(id)!]!;
    const L = classMembers.get(cls(id))!;
    const inter = c.filter((x) => cls(x) === cls(id)).length;
    bp += inter / c.length;
    br += inter / L.length;
  }
  const bP = ids.length ? bp / ids.length : 1;
  const bR = ids.length ? br / ids.length : 1;

  // Pairwise
  let predPairs = 0;
  let truePos = 0;
  for (const c of clusters) {
    predPairs += pairs(c.length);
    const counts = new Map<string, number>();
    for (const id of c) counts.set(cls(id), (counts.get(cls(id)) ?? 0) + 1);
    for (const n of counts.values()) truePos += pairs(n);
  }
  let truePairs = 0;
  for (const m of classMembers.values()) truePairs += pairs(m.length);
  const pP = predPairs ? truePos / predPairs : 1;
  const pR = truePairs ? truePos / truePairs : 1;

  // Groups recovered and missed joins
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const g = truth[id];
    if (g) groups.set(g, [...(groups.get(g) ?? []), id]);
  }
  const recovered: Record<string, boolean> = {};
  const perGroup: Metrics['perGroup'] = {};
  const missedJoins: MissedJoin[] = [];
  for (const [g, members] of groups) {
    const counts = new Map<number, number>();
    for (const id of members) counts.set(clusterOf.get(id)!, (counts.get(clusterOf.get(id)!) ?? 0) + 1);
    let main = -1;
    let mainN = 0;
    for (const [ci, n] of counts) if (n > mainN || (n === mainN && ci < main)) [main, mainN] = [ci, n];
    recovered[g] = [...counts].some(([ci, n]) => {
      const size = clusters[ci]!.length;
      return n >= 0.8 * members.length && (size - n) / size <= 0.1 + 1e-9;
    });
    let rs = 0;
    for (const n of counts.values()) rs += (n / members.length) * n; // each of the n members recalls n / |G|
    perGroup[g] = { size: members.length, recall: rs / members.length, mainShare: mainN / members.length };
    if (members.length > 1)
      for (const id of members) {
        const ci = clusterOf.get(id)!;
        if (ci !== main) missedJoins.push({ id, group: g, mainCluster: main, inCluster: ci });
      }
  }

  // False merges and one-off purity
  const falseMerges: FalseMerge[] = [];
  let crossGroupMerges = 0;
  let severeMerges = 0;
  let oneOffsMerged = 0;
  clusters.forEach((c, i) => {
    if (c.length < 2) return;
    const byGroup: Record<string, string[]> = {};
    const oneOffs: string[] = [];
    for (const id of c) {
      const g = truth[id];
      if (g) (byGroup[g] ??= []).push(id);
      else oneOffs.push(id);
    }
    const gs = Object.keys(byGroup);
    if (gs.length >= 2) {
      crossGroupMerges++;
      if (gs.filter((g) => groups.get(g)!.length >= 3).length >= 2) severeMerges++;
    }
    oneOffsMerged += oneOffs.length;
    if (gs.length >= 2 || oneOffs.length > 0) falseMerges.push({ clusterIndex: i, members: c, groups: byGroup, oneOffs });
  });
  const oneOffIds = ids.filter((id) => truth[id] === null);
  const alone = oneOffIds.filter((id) => clusters[clusterOf.get(id)!]!.length === 1).length;

  return {
    n: ids.length,
    bcubed: { precision: bP, recall: bR, f1: f1(bP, bR) },
    pairwise: { precision: pP, recall: pR, f1: f1(pP, pR) },
    groupsRecovered: Object.values(recovered).filter(Boolean).length,
    groupsTotal: groups.size,
    recovered,
    perGroup,
    falseMerges,
    crossGroupMerges,
    severeMerges,
    oneOffsMerged,
    oneOffPurity: oneOffIds.length ? alone / oneOffIds.length : 1,
    missedJoins,
  };
}
