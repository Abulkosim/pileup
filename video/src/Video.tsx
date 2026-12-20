import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { ColdOpen, COLD_OPEN_LEN } from './ColdOpen';
import { Close, CLOSE_LEN } from './Close';
import { HowCard, ProofCard, SpikeCard } from './Cards';
import { Voice, voiceFrames as vf } from './Subs';
import { Box, Flip, FULL, on, Ring, Still, Tag, ramp } from './Shots';
import B from './boxes.json';
import LOAD from './load-frames.json';
import { useFonts } from './fonts';

const bx = (shot: string, k: string): Box | undefined => (B as unknown as Record<string, Record<string, Box>>)[shot]?.[k];
const G = 14; // gap between voice lines

// ---- the single source of timing: each shot's length and its voice lines (offset in the shot)
type Shot = { id: string; dur: number; voice: [Parameters<typeof vf>[0], number][] };
const s1a = 15, s1b = s1a + vf('v01') + G;
const s2a = 75, s2b = s2a + vf('v04') + 70;
const SHOTS_RAW: Shot[] = [
  { id: 'cold', dur: COLD_OPEN_LEN, voice: [] },
  { id: 'queue', dur: s1b + vf('v02') + 16, voice: [['v01', s1a], ['v02', s1b]] },
  { id: 'spike', dur: vf('v03') + 40, voice: [['v03', 8]] },
  { id: 'load', dur: s2b + vf('v05') + 30, voice: [['v04', s2a], ['v05', s2b]] },
  { id: 'pile', dur: vf('v06') + 40, voice: [['v06', 15]] },
  { id: 'pull', dur: vf('v07') + 40, voice: [['v07', 10]] },
  { id: 'send', dur: vf('v08') + 60, voice: [['v08', 15]] },
  { id: 'portal', dur: vf('v09') + 70, voice: [['v09', 15]] },
  { id: 'rovo', dur: vf('v10') + 60, voice: [['v10', 15]] },
  { id: 'how', dur: vf('v11') + 35, voice: [['v11', 15]] },
  { id: 'proof', dur: vf('v12') + 45, voice: [['v12', 15]] },
  { id: 'close', dur: CLOSE_LEN, voice: [['v13', 74]] },
];
export const SHOTS = (() => { let at = 0; return SHOTS_RAW.map((s) => { const r = { ...s, from: at }; at += s.dur; return r; }); })();
export const TOTAL = SHOTS.reduce((a, s) => a + s.dur, 0);

// ---- shots
const QueueShot: React.FC<{ d: number }> = ({ d }) => (
  <Still src="queue" keys={[{ frame: 0, cx: 960, cy: 540, zoom: 1 }, { frame: d, cx: 1100, cy: 600, zoom: 1.22 }]} />
);

const LoadShot: React.FC<{ d: number }> = ({ d }) => {
  const f = useCurrentFrame();
  const t0 = 60, t1 = s2b - 20;                 // time-lapse window
  const frames = LOAD as string[];
  const step = (t1 - t0) / Math.max(1, frames.length - 1);
  const srcs = [{ src: 'offer', at: 0 }, { src: 'hover', at: 40 }, ...frames.map((n, i) => ({ src: n, at: Math.round(t0 + i * step) })), { src: 'main', at: t1 + 5 }];
  const head = bx('main', 'headline'), people = bx('main', 'people');
  return (
    <>
      <Flip dir="load" srcs={srcs} xfade={Math.min(10, Math.max(3, Math.floor(step)))}
        keys={[{ frame: 0, cx: 1200, cy: 520, zoom: 1.25 }, { frame: t0, cx: 1200, cy: 520, zoom: 1.25 }, { frame: t0 + 40, cx: 1085, cy: 540, zoom: 1.15 }, { frame: s2b - 10, cx: 1085, cy: 540, zoom: 1.15 }, head ? on(s2b + 30, [head.x + 520, (head.y + (people?.y ?? head.y)) / 2 + 20], 1.7) : FULL(s2b + 30), head ? on(d, [head.x + 520, (head.y + (people?.y ?? head.y)) / 2 + 20], 1.75) : FULL(d)]}>
        <Ring b={people ? { ...people, width: 790 } : undefined} at={s2b + 40} pad={6} />
      </Flip>
      <Tag text="Time-lapse · 15 minutes" at={t0} until={t1} />
    </>
  );
};

const PileShot: React.FC<{ d: number }> = ({ d }) => {
  const lane = bx('pile-top', 'lane'), why = bx('pile-detail', 'why'), blast = bx('pile-detail', 'blast');
  const sw = 130;
  return (
    <Flip srcs={[{ src: 'pile-top', at: 0 }, { src: 'pile-detail', at: sw }]}
      keys={[lane ? on(0, [1250, lane.y + 20], 1.15) : FULL(0), lane ? on(sw - 10, [1250, lane.y + 20], 1.15) : FULL(sw), why ? on(sw + 30, [why.x + 560, why.y + 20], 1.6) : FULL(sw + 30), why ? on(sw + 250, [why.x + 560, why.y + 20], 1.6) : FULL(sw + 250), blast ? on(sw + 300, [blast.x + 560, blast.y + 120], 1.3) : FULL(d), blast ? on(d, [blast.x + 560, blast.y + 120], 1.3) : FULL(d)]}>
      <Ring b={lane} at={20} until={sw - 10} pad={4} />
      <Ring b={why ? { ...why, width: 1200, height: 34 } : undefined} at={sw + 50} until={sw + 270} pad={6} />
    </Flip>
  );
};

const PullShot: React.FC<{ d: number }> = ({ d }) => {
  const x = bx('pull-hover', 'x');
  const c: [number, number] = x ? [x.x - 420, x.y] : [960, 700];
  return (
    <Flip srcs={[{ src: 'pull-hover', at: 0 }, { src: 'pull-flag', at: 70, dy: -33 }, { src: 'pull-undone', at: 150 }]} keys={[on(0, c, 1.35), on(d, c, 1.4)]}>
      <Ring b={x} at={20} until={70} pad={4} />
    </Flip>
  );
};

const SendShot: React.FC<{ d: number }> = ({ d }) => {
  const draft = bx('draft-0', 'draft'), posted = bx('sent', 'posted'), undo = bx('send-undo', 'undo');
  const c: [number, number] = draft ? [draft.x + draft.width / 2, draft.y + 30] : [1500, 800];
  return (
    <Flip srcs={[{ src: 'draft-0', at: 0 }, { src: 'draft-1', at: 95 }, { src: 'draft-2', at: 150 }, { src: 'send-undo', at: 205 }, { src: 'sent', at: 280 }]}
      keys={[on(0, c, 1.45), on(200, c, 1.5), undo ? on(230, [undo.x, undo.y], 1.45) : on(230, c, 1.45), posted ? on(300, [posted.x + 200, posted.y], 1.45) : on(300, c, 1.45), posted ? on(d, [posted.x + 200, posted.y], 1.5) : on(d, c, 1.5)]}>
      <Ring b={undo} at={215} until={275} pad={4} />
      <Ring b={posted} at={295} pad={6} />
    </Flip>
  );
};

const PortalShot: React.FC<{ d: number }> = ({ d }) => {
  const p = bx('portal', 'panel'); const st: Box = { x: 1258, y: 826, width: 90, height: 24 };
  const c: [number, number] = p ? [p.x + p.width / 2, p.y + 160] : [960, 600];
  const sw = d - 95;
  return (
    <Flip srcs={[{ src: 'portal', at: 0 }, { src: 'portal-answered', at: 150 }, { src: 'verified', at: sw }]}
      keys={[on(0, c, 1.3), on(sw - 15, c, 1.38), st ? on(sw + 15, [st.x - 300, st.y], 1.35) : FULL(sw + 15), st ? on(d, [st.x - 300, st.y], 1.4) : FULL(d)]}>
      <Ring b={st} at={sw + 25} pad={4} color="#4C6B1F" />
    </Flip>
  );
};

const RovoShot: React.FC<{ d: number }> = ({ d }) => (
  <Flip srcs={[{ src: 'rovo-ask', at: 0 }, { src: 'rovo-answer', at: 70 }]} keys={[{ frame: 0, cx: 1700, cy: 330, zoom: 1.6 }, { frame: 60, cx: 1700, cy: 330, zoom: 1.6 }, { frame: d, cx: 1700, cy: 640, zoom: 1.6 }]} />
);

const BODY: Record<string, React.FC<{ d: number }>> = {
  cold: () => <ColdOpen />, queue: QueueShot, spike: () => <SpikeCard />, load: LoadShot, pile: PileShot, pull: PullShot, send: SendShot,
  portal: PortalShot, rovo: RovoShot, how: () => <HowCard />, proof: () => <ProofCard />, close: () => <Close />,
};

export const Video: React.FC = () => {
  useFonts();
  return (
    <AbsoluteFill style={{ background: '#fff' }}>
      {SHOTS.map((s) => {
        const Body = BODY[s.id];
        return (
          <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
            <Body d={s.dur} />
            {s.voice.map(([k, at]) => <Voice key={k} k={k} from={at} top={s.id === 'send'} />)}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
export { ramp };
