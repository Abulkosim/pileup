import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from './theme';

const ease = Easing.bezier(0.33, 0, 0.15, 1);
const ramp = (f: number, a: number, d = 18) => interpolate(f, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
const LANGS = ['FR', 'EN', 'FR', 'FR', 'EN', 'EN', 'FR', 'EN', 'FR'];
export const CLOSE_LEN = 300;

/** The cold open's nine requests again, this time answered at once. */
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const gather = ramp(f, 10, 40);
  const send = ramp(f, 70, 16);
  const told = ramp(f, 86, 10);
  const out = 1 - ramp(f, 175, 20);
  const title = ramp(f, 195, 28);
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      <div style={{ position: 'absolute', inset: 0, opacity: out }}>
        {LANGS.map((l, i) => {
          const x0 = 330 + i * 150, y0 = 560 + i * 42;   // where they sat on the three days
          const x1 = 1245, y1 = 300 + i * 54;              // one pile
          const x = x0 + (x1 - x0) * gather, y = y0 + (y1 - y0) * gather;
          return (
            <React.Fragment key={i}>
              <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1920} height={1080}>
                <line x1={825} y1={540} x2={825 + (x1 - 825) * send} y2={540 + (y1 + 14 - 540) * send} stroke={C.brand} strokeWidth={2.5} opacity={0.5 * send * (1 - told * 0.4)} />
              </svg>
              <div style={{ position: 'absolute', left: x, top: y, display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px', background: C.bg, border: `1.5px solid ${told > 0.5 ? C.brand : C.border}`, borderRadius: 6 }}>
                <span style={{ font: `600 13px ${FONT}`, color: C.subtle, background: C.sunken, borderRadius: 3, padding: '1px 5px' }}>{l}</span>
                <span style={{ width: 22, height: 6, borderRadius: 3, background: C.border }} />
              </div>
              <div style={{ position: 'absolute', left: x + 84, top: y + 8, width: 12, height: 12, borderRadius: 6, background: C.brand, opacity: told, transform: `scale(${0.6 + 0.4 * told})` }} />
              <div style={{ position: 'absolute', left: x + 108, top: y + 2, font: `500 19px ${FONT}`, color: C.brand, opacity: told }}>told</div>
            </React.Fragment>
          );
        })}
        <div style={{ position: 'absolute', left: 535, top: 492, width: 290, padding: '18px 22px', border: `2px solid ${C.brand}`, borderRadius: 10, background: C.bg, opacity: ramp(f, 40, 20) }}>
          <div style={{ font: `600 26px ${FONT}`, color: C.text }}>Update 1</div>
          <div style={{ font: `400 20px ${FONT}`, color: C.subtle, marginTop: 6 }}>written once · FR · EN</div>
        </div>
      </div>
      {title > 0 && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', opacity: title, transform: `translateY(${(1 - title) * 14}px)` }}>
            <div style={{ font: `700 128px ${FONT}`, color: C.text, letterSpacing: -3 }}>Pileup</div>
            <div style={{ font: `500 50px ${FONT}`, color: C.subtle, marginTop: 18, letterSpacing: -0.5 }}>Answer once. Nobody's the last to know.</div>
            <div style={{ font: `500 28px ${FONT}`, color: C.subtlest, marginTop: 56 }}>For Jira Service Management · Built on Forge</div>
            <div style={{ font: `500 28px ${FONT}`, color: C.subtle, marginTop: 14 }}>Try it on any empty service project: Queues, Pileup, Load demo requests.</div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
