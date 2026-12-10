import { describe, expect, it } from 'vitest';
import { computeMetrics } from '../eval/metrics.js';

// Expected numbers were computed by hand before the code was written. Working is in the comments.

describe('metrics: toy 1 (split group, one-off pulled into an incident)', () => {
  // Truth: A = {1,2,3}, B = {4,5}, one-offs 6, 7.  Pred: {1,2} {3} {4,5,6} {7}
  const truth = { '1': 'A', '2': 'A', '3': 'A', '4': 'B', '5': 'B', '6': null, '7': null };
  const pred = [['1', '2'], ['3'], ['4', '5', '6'], ['7']];
  const m = computeMetrics(pred, truth);

  it('b-cubed', () => {
    // P per item: 1,1,1,2/3,2/3,1/3,1 -> 17/21.  R per item: 2/3,2/3,1/3,1,1,1,1 -> 17/21.
    expect(m.bcubed.precision).toBeCloseTo(17 / 21, 6);
    expect(m.bcubed.recall).toBeCloseTo(17 / 21, 6);
    expect(m.bcubed.f1).toBeCloseTo(17 / 21, 6);
  });
  it('pairwise', () => {
    // pred pairs 12,45,46,56; true pairs 12,13,23,45; shared 12,45
    expect(m.pairwise.precision).toBeCloseTo(0.5, 6);
    expect(m.pairwise.recall).toBeCloseTo(0.5, 6);
  });
  it('groups recovered', () => {
    // A: best cluster holds 2/3 < 0.8. B: covered but 1/3 foreign > 0.1.
    expect(m.groupsRecovered).toBe(0);
    expect(m.groupsTotal).toBe(2);
  });
  it('false merges and one-off purity', () => {
    expect(m.falseMerges.length).toBe(1);
    expect(m.falseMerges[0]!.oneOffs).toEqual(['6']);
    expect(m.crossGroupMerges).toBe(0);
    expect(m.oneOffsMerged).toBe(1);
    expect(m.oneOffPurity).toBeCloseTo(0.5, 6);
  });
  it('per-group recall', () => {
    // A split 2+1: recall (2/3*2 + 1/3*1)/3 = 5/9, main share 2/3.  B intact: 1, 1.
    expect(m.perGroup.A!.recall).toBeCloseTo(5 / 9, 6);
    expect(m.perGroup.A!.mainShare).toBeCloseTo(2 / 3, 6);
    expect(m.perGroup.B!.recall).toBeCloseTo(1, 6);
  });
  it('missed joins', () => {
    expect(m.missedJoins.map((x) => x.id)).toEqual(['3']);
  });
});

describe('metrics: toy 2 (two groups of 3 merged)', () => {
  // Truth: A={1,2,3}, B={4,5,6}, C={7,8}, one-off 9.  Pred: {1..6} {7,8} {9}
  const truth = { '1': 'A', '2': 'A', '3': 'A', '4': 'B', '5': 'B', '6': 'B', '7': 'C', '8': 'C', '9': null };
  const m = computeMetrics([['1', '2', '3', '4', '5', '6'], ['7', '8'], ['9']], truth);
  it('b-cubed', () => {
    // P: six items at 3/6, three at 1 -> 6/9 = 2/3.  R: all 1.  F1 = 2*(2/3)/(5/3) = 0.8
    expect(m.bcubed.precision).toBeCloseTo(2 / 3, 6);
    expect(m.bcubed.recall).toBeCloseTo(1, 6);
    expect(m.bcubed.f1).toBeCloseTo(0.8, 6);
  });
  it('pairwise', () => {
    // pred pairs 15 + 1 = 16; true pairs 3 + 3 + 1 = 7; all true pairs predicted
    expect(m.pairwise.precision).toBeCloseTo(7 / 16, 6);
    expect(m.pairwise.recall).toBeCloseTo(1, 6);
  });
  it('groups, merges, purity', () => {
    expect(m.groupsRecovered).toBe(1); // only C
    expect(m.groupsTotal).toBe(3);
    expect(m.falseMerges.length).toBe(1);
    expect(m.crossGroupMerges).toBe(1);
    expect(m.severeMerges).toBe(1); // A and B both have 3 members
    expect(m.oneOffsMerged).toBe(0);
    expect(m.oneOffPurity).toBeCloseTo(1, 6);
  });
});

describe('metrics: toy 3 (perfect) and toy 4 (all split)', () => {
  it('perfect', () => {
    const m = computeMetrics([['1', '2'], ['3']], { '1': 'A', '2': 'A', '3': null });
    expect(m.bcubed.f1).toBeCloseTo(1, 6);
    expect(m.pairwise.precision).toBeCloseTo(1, 6);
    expect(m.pairwise.recall).toBeCloseTo(1, 6);
    expect(m.groupsRecovered).toBe(1);
    expect(m.falseMerges).toEqual([]);
    expect(m.oneOffPurity).toBe(1);
    expect(m.missedJoins).toEqual([]);
  });
  it('all split; missing predictions count as singletons', () => {
    // Truth A={1,2}. Pred {1} and 2 missing. P=1 each, R=1/2 each -> F1 = 2/3. No pred pairs -> pairwise P = 1 by convention.
    const m = computeMetrics([['1']], { '1': 'A', '2': 'A' });
    expect(m.bcubed.precision).toBeCloseTo(1, 6);
    expect(m.bcubed.recall).toBeCloseTo(0.5, 6);
    expect(m.bcubed.f1).toBeCloseTo(2 / 3, 6);
    expect(m.pairwise.precision).toBe(1);
    expect(m.pairwise.recall).toBe(0);
    expect(m.groupsRecovered).toBe(0);
    expect(m.missedJoins.map((x) => x.id)).toEqual(['2']);
  });
});

describe('metrics: toy 5 (recovery thresholds are inclusive)', () => {
  // Truth A = a1..a10, one-off x.  Pred {a1..a9, x} {a10}.
  // Coverage 9/10 = 0.9 >= 0.8, foreign 1/10 = 0.1 <= 0.1 -> recovered.
  const truth: Record<string, string | null> = { x: null };
  for (let i = 1; i <= 10; i++) truth[`a${i}`] = 'A';
  const big = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'x'];
  const m = computeMetrics([big, ['a10']], truth);
  it('recovered at the boundary', () => {
    expect(m.groupsRecovered).toBe(1);
  });
  it('b-cubed', () => {
    // P: a1..a9 9/10, x 1/10, a10 1 -> 9.2/11.  R: a1..a9 9/10, x 1, a10 1/10 -> 9.2/11.
    expect(m.bcubed.precision).toBeCloseTo(9.2 / 11, 6);
    expect(m.bcubed.recall).toBeCloseTo(9.2 / 11, 6);
    expect(m.bcubed.f1).toBeCloseTo(9.2 / 11, 6);
  });
  it('one-off pulled in', () => {
    expect(m.oneOffPurity).toBe(0);
    expect(m.oneOffsMerged).toBe(1);
    expect(m.falseMerges.length).toBe(1);
    expect(m.crossGroupMerges).toBe(0);
  });
});
