import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CamKey, PageCam } from './PageCam';
import { C, FONT } from './theme';

export type Box = { x: number; y: number; width: number; height: number };
const ease = Easing.bezier(0, 0, 0.2, 1);
export const ramp = (f: number, a: number, d = 18) => interpolate(f, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

/** Camera key centred on a box, or on a point. */
export const on = (frame: number, b: Box | [number, number], zoom: number): CamKey =>
  Array.isArray(b) ? { frame, cx: b[0], cy: b[1], zoom } : { frame, cx: b.x + b.width / 2, cy: b.y + b.height / 2, zoom };
export const FULL = (frame: number): CamKey => ({ frame, cx: 960, cy: 540, zoom: 1 });

/** Keeps the camera inside the screenshot. */
export const clampKeys = (keys: CamKey[]) => keys.map((k) => {
  const hw = 960 / k.zoom, hh = 540 / k.zoom;
  return { ...k, cx: Math.min(1920 - hw, Math.max(hw, k.cx)), cy: Math.min(1080 - hh, Math.max(hh, k.cy)) };
});

/** A soft focus ring around a box, in page space. */
export const Ring: React.FC<{ b?: Box; at: number; until?: number; pad?: number; color?: string }> = ({ b, at, until = 99999, pad = 8, color = C.brand }) => {
  const f = useCurrentFrame();
  if (!b) return null;
  const o = Math.min(ramp(f, at, 12), 1 - ramp(f, until, 12));
  if (o <= 0) return null;
  return <div style={{ position: 'absolute', left: b.x - pad, top: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2, border: `3px solid ${color}`, borderRadius: 8, opacity: o, boxShadow: `0 0 0 6px ${color}22` }} />;
};

/** A still from the live site under a slow camera, with page-space overlays. */
export const Still: React.FC<{ src: string; keys: CamKey[]; children?: React.ReactNode; fadeIn?: number }> = ({ src, keys, children, fadeIn = 10 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: fadeIn ? ramp(f, 0, fadeIn) : 1, background: C.bg }}>
      <PageCam src={`shots/${src}.jpg`} pageH={1080} keys={clampKeys(keys)}>{children}</PageCam>
    </AbsoluteFill>
  );
};

/** Several stills of one screen in sequence, cross-faded, under one camera. */
export const Flip: React.FC<{ srcs: { src: string; at: number; dy?: number }[]; keys: CamKey[]; children?: React.ReactNode; xfade?: number; dir?: string }> = ({ srcs, keys, children, xfade = 8, dir = 'shots' }) => {
  const f = useCurrentFrame();
  // Only two images are ever mounted: the last one fully in, and the one fading in over it.
  let cur = 0;
  for (let i = 1; i < srcs.length; i++) if (f >= srcs[i].at) cur = i;
  const o = cur > 0 ? ramp(f, srcs[cur].at, xfade) : 1;
  const base = o < 1 && cur > 0 ? cur - 1 : cur;
  const img = (i: number, opacity: number) => (
    <Img key={srcs[i].src} src={staticFile(`${dir}/${srcs[i].src}.jpg`)} style={{ position: 'absolute', left: 0, top: srcs[i].dy ?? 0, width: 1920, height: 1080, opacity }} />
  );
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <PageCam src={null} pageH={1080} keys={clampKeys(keys)}>
        {img(base, 1)}
        {base !== cur && img(cur, o)}
        {children}
      </PageCam>
    </AbsoluteFill>
  );
};

/** A small label pinned to the frame, e.g. a time-lapse clock. */
export const Tag: React.FC<{ text: string; at?: number; until?: number }> = ({ text, at = 0, until = 99999 }) => {
  const f = useCurrentFrame();
  const o = Math.min(ramp(f, at, 10), 1 - ramp(f, until, 10));
  return <div style={{ position: 'absolute', right: 48, top: 40, font: `600 26px ${FONT}`, color: '#fff', background: 'rgba(23,24,28,.82)', padding: '8px 16px', borderRadius: 6, opacity: o }}>{text}</div>;
};
