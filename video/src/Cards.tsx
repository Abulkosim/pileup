import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from './theme';

const ease = Easing.bezier(0, 0, 0.2, 1);
const ramp = (f: number, a: number, d = 18) => interpolate(f, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
const rise = (f: number, a: number) => ({ opacity: ramp(f, a), transform: `translateY(${(1 - ramp(f, a, 22)) * 14}px)` });

const Box: React.FC<{ title: string; sub: string; accent?: string; style?: React.CSSProperties }> = ({ title, sub, accent = C.text, style }) => (
  <div style={{ width: 420, padding: '26px 30px', border: `2px solid ${C.border}`, borderRadius: 10, background: C.bg, boxShadow: '0 1px 3px rgba(9,30,66,.10)', ...style }}>
    <div style={{ font: `600 34px ${FONT}`, color: accent, letterSpacing: -0.4 }}>{title}</div>
    <div style={{ font: `400 25px/1.4 ${FONT}`, color: C.subtle, marginTop: 10 }}>{sub}</div>
  </div>
);
const Arrow: React.FC<{ o: number; w?: number }> = ({ o, w = 110 }) => (
  <svg width={w} height={30} style={{ opacity: o, flex: 'none' }}><line x1={6} y1={15} x2={w - 16} y2={15} stroke={C.subtlest} strokeWidth={3} /><path d={`M${w - 20} 5 L${w - 4} 15 L${w - 20} 25`} fill="none" stroke={C.subtlest} strokeWidth={3} /></svg>
);

/** Two layers: placed in seconds, then the week reread. Matches the voice line v11. */
export const HowCard: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.surface, fontFamily: FONT, padding: '120px 140px' }}>
      <div style={{ font: `600 52px ${FONT}`, color: C.text, letterSpacing: -0.8, ...rise(f, 0) }}>Two layers</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 90 }}>
        <div style={rise(f, 25)}><Box title="New request" sub="any type, any language" /></div>
        <Arrow o={ramp(f, 45)} />
        <div style={rise(f, 50)}><Box title="Placed in seconds" sub="A small model reads it and puts it in a pile, or keeps it as a one-off." accent={C.brand} /></div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 50, marginLeft: 562 }}>
        <div style={rise(f, 120)}><Box title="The week, reread" sub="A stronger model proposes merges, moves and splits, each with a reason." accent={C.forming} /></div>
        <Arrow o={ramp(f, 170)} />
        <div style={rise(f, 175)}><Box title="Rules, then you" sub="Safe changes apply. The rest waits for an agent." /></div>
      </div>
      <div style={{ position: 'absolute', left: 140, bottom: 170, font: `500 30px ${FONT}`, color: C.subtle, ...rise(f, 260) }}>
        Forge · Forge LLM · Forge SQL · Rovo. No data leaves Atlassian.
      </div>
    </AbsoluteFill>
  );
};

const Stat: React.FC<{ n: string; label: string; f: number; at: number; color?: string }> = ({ n, label, f, at, color = C.text }) => (
  <div style={{ width: 500, ...rise(f, at) }}>
    <div style={{ font: `700 112px ${FONT}`, color, letterSpacing: -3, lineHeight: 1 }}>{n}</div>
    <div style={{ font: `500 30px/1.35 ${FONT}`, color: C.subtle, marginTop: 18 }}>{label}</div>
  </div>
);

/** The proof: holdout scores, zero wrong merges, and the real-desk check. Matches v12. */
export const ProofCard: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, padding: '130px 140px' }}>
      <div style={{ font: `600 52px ${FONT}`, color: C.text, letterSpacing: -0.8, ...rise(f, 0) }}>How we know it works</div>
      <div style={{ display: 'flex', gap: 90, marginTop: 110 }}>
        <Stat f={f} at={20} n="19 of 19" label="piles found on two test sets it never saw" />
        <Stat f={f} at={95} n="0" label="merges of different causes" />
        <Stat f={f} at={230} n="9 of 9" label="piles proposed on 100 real requests from our desk, checked by our team" color={C.brand} />
      </div>
      <div style={{ position: 'absolute', left: 140, bottom: 150, width: 1640, font: `400 24px/1.45 ${FONT}`, color: C.subtlest, ...rise(f, 300) }}>
        Test sets: 436 invented requests written by a different model, scored with B-cubed (F1 100 and 98.9). Real-desk check: a whole-week review with a larger model, run offline on our own data and never shared.
      </div>
    </AbsoluteFill>
  );
};

/** A storm is a spike; a slow pile has none. Same tick vocabulary as Pileup's timeline. Matches v03. */
export const SpikeCard: React.FC = () => {
  const f = useCurrentFrame();
  const X0 = 360, X1 = 1680, W = X1 - X0;
  const storm = Array.from({ length: 22 }, (_, i) => 0.18 + (i % 11) * 0.0035 + Math.floor(i / 11) * 0.002);
  const slow = [0.08, 0.21, 0.36, 0.47, 0.6, 0.71, 0.83, 0.94];
  const lane = (y: number, label: string, ticks: number[], at: number, color: string) => (
    <>
      <div style={{ position: 'absolute', left: 140, top: y - 2, font: `600 34px ${FONT}`, color: C.text, opacity: ramp(f, at) }}>{label}</div>
      <div style={{ position: 'absolute', left: X0, top: y + 40, width: W, height: 1, background: C.border, opacity: ramp(f, at) }} />
      {ticks.map((t, i) => <div key={i} style={{ position: 'absolute', left: X0 + t * W, top: y, width: 3, height: 40, background: color, opacity: ramp(f, at + 6 + i * 3, 8) }} />)}
    </>
  );
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d, i) => (
        <div key={d} style={{ position: 'absolute', left: X0 + (i * W) / 5, top: 300, height: 480, borderLeft: `1px solid ${C.grid}`, paddingLeft: 10, font: `500 24px ${FONT}`, color: C.subtlest, opacity: ramp(f, 0) }}>{d}</div>
      ))}
      {lane(400, 'A storm', storm, 4, C.stuck)}
      <div style={{ position: 'absolute', left: X0 + 0.18 * W + 80, top: 398, font: `500 26px ${FONT}`, color: C.stuck, opacity: ramp(f, 45) }}>a spike: alarms go off</div>
      {lane(600, 'A slow pile', slow, 70, C.forming)}
      <div style={{ position: 'absolute', left: X0, top: 680, font: `500 26px ${FONT}`, color: C.forming, opacity: ramp(f, 125) }}>one or two a day, different words, different languages: no spike, no alarm</div>
    </AbsoluteFill>
  );
};
