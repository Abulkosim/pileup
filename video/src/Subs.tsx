import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { C, FONT, FPS } from './theme';
import VOICE from './voice.json';
import DUR from './voice-dur.json';

type Key = keyof typeof VOICE;
const shown = (t: string) => t.replace(/Pile-up/g, 'Pileup');

/** Splits a narration line into caption chunks of at most ~70 characters, timed by length. */
const chunks = (text: string, frames: number) => {
  const parts: string[] = [];
  for (const s of shown(text).split(/(?<=[.?!])\s+/)) {
    if (s.length <= 74) { parts.push(s); continue; }
    const words = s.split(' '); let cur = '';
    for (const w of words) { if ((cur + ' ' + w).trim().length > 64 && cur) { parts.push(cur.trim()); cur = w; } else cur += ' ' + w; }
    if (cur.trim()) parts.push(cur.trim());
  }
  // merge very short fragments with the next one
  const merged: string[] = [];
  for (const p of parts) { const last = merged[merged.length - 1]; if (last && (last + ' ' + p).length <= 60 && (last.length < 26 || p.length < 18)) merged[merged.length - 1] = last + ' ' + p; else merged.push(p); }
  const total = merged.reduce((a, p) => a + p.length, 0);
  let at = 0;
  return merged.map((p) => { const d = Math.round((frames * p.length) / total); const r = { text: p, from: at, dur: d }; at += d; return r; });
};

const Line: React.FC<{ text: string; dur: number; top?: boolean }> = ({ text, dur, top }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 4, dur - 4, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: top ? 'flex-start' : 'flex-end', alignItems: 'center', paddingBottom: 46, paddingTop: 40, pointerEvents: 'none' }}>
      <div style={{ opacity: o, maxWidth: 1500, textAlign: 'center', font: `500 38px/1.3 ${FONT}`, color: '#fff', background: 'rgba(23,24,28,0.82)', padding: '10px 24px', borderRadius: 8 }}>{text}</div>
    </AbsoluteFill>
  );
};

export const voiceFrames = (k: Key) => Math.ceil(DUR[k] * FPS);

/** One narration clip: the voice and its burned-in captions. */
export const Voice: React.FC<{ k: Key; from: number; subs?: boolean; top?: boolean }> = ({ k, from, subs = true, top }) => {
  const frames = voiceFrames(k);
  return (
    <Sequence from={from} durationInFrames={frames + 2} layout="none">
      <Audio src={staticFile(`voice/${k}.wav`)} />
      {subs && chunks(VOICE[k], frames).map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={c.dur}><Line text={c.text} dur={c.dur} top={top} /></Sequence>
      ))}
    </Sequence>
  );
};
export { C };
