import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from './theme';

const ease = Easing.bezier(0, 0, 0.2, 1);
const ramp = (f: number, a: number, d = 18) => interpolate(f, [a, a + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

// Story cards. Times in frames (30 fps). Words are the owner's, approved for the Devpost text.
export const CARDS: { from: number; to: number; lines: string[] }[] = [
  { from: 10, to: 150, lines: ['October 27.', 'We shipped a release.'] },
  { from: 160, to: 390, lines: ['Over the next three days, nine customers wrote to us.', 'In French and in English. Each in their own words.'] },
  { from: 400, to: 570, lines: ['It was one cause.', 'We answered them one by one.'] },
  { from: 580, to: 780, lines: ['By the third day we knew the cause.', 'The last of them were still waiting to hear it.'] },
];
export const COLD_OPEN_LEN = 960;

// Nine requests: hours after the release, and language. Illustrative positions; no real text is shown.
const REQ: { h: number; lang: 'FR' | 'EN'; reply?: number }[] = [
  { h: 4, lang: 'FR', reply: 9 },
  { h: 8, lang: 'EN', reply: 15 },
  { h: 21, lang: 'FR', reply: 27 },
  { h: 27, lang: 'FR', reply: 34 },
  { h: 32, lang: 'EN', reply: 41 },
  { h: 45, lang: 'EN', reply: 53 },
  { h: 50, lang: 'FR' },
  { h: 56, lang: 'EN' },
  { h: 63, lang: 'FR' },
];
const CAUSE_H = 58; // the cause is known on day three

const X0 = 330, X1 = 1720, HOURS = 72;
const xh = (h: number) => X0 + ((X1 - X0) * h) / HOURS;
const ROW0 = 560, ROW = 42;
const DAYS = ['Mon 27 Oct', 'Tue 28 Oct', 'Wed 29 Oct'];

const Chip: React.FC<{ lang: string; dim: number }> = ({ lang, dim }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 34, padding: '0 10px', background: C.bg, border: `1.5px solid ${C.border}`, borderRadius: 6, boxShadow: '0 1px 2px rgba(9,30,66,.12)', opacity: 1 - dim * 0.55 }}>
    <span style={{ font: `600 17px ${FONT}`, color: C.subtle, background: C.sunken, borderRadius: 3, padding: '1px 5px' }}>{lang}</span>
    <span style={{ width: 24, height: 7, borderRadius: 3, background: C.border }} />
  </div>
);

export const ColdOpen: React.FC = () => {
  const f = useCurrentFrame();
  const stageOut = 1 - ramp(f, 790, 24);
  const dimAnswered = ramp(f, 700, 30);
  const titleIn = ramp(f, 815, 30);
  const tagIn = ramp(f, 850, 30);

  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      {/* Story text */}
      {CARDS.map((c, i) => {
        const o = Math.min(ramp(f, c.from), 1 - ramp(f, c.to - 12, 12));
        if (o <= 0) return null;
        return (
          <div key={i} style={{ position: 'absolute', left: X0 - 130, top: 170, width: 1500, opacity: o, transform: `translateY(${(1 - ramp(f, c.from, 22)) * 14}px)` }}>
            {c.lines.map((l, j) => (
              <div key={j} style={{ font: `${j === 0 ? 600 : 500} 58px/1.3 ${FONT}`, color: j === 0 ? C.text : C.subtle, letterSpacing: -0.6, opacity: ramp(f, c.from + j * 28) }}>{l}</div>
            ))}
          </div>
        );
      })}

      {/* Three-day timeline, in Pileup's own vocabulary */}
      <div style={{ position: 'absolute', inset: 0, opacity: ramp(f, 30, 30) * stageOut }}>
        {DAYS.map((d, i) => (
          <React.Fragment key={d}>
            <div style={{ position: 'absolute', left: xh(i * 24) + 8, top: ROW0 - 46, font: `500 18px ${FONT}`, color: C.subtlest }}>{d}</div>
            <div style={{ position: 'absolute', left: xh(i * 24), top: ROW0 - 50, width: 1, height: ROW * 9 + 40, background: C.grid }} />
          </React.Fragment>
        ))}
        <div style={{ position: 'absolute', left: xh(0) - 1, top: ROW0 - 50, width: 3, height: ROW * 9 + 40, background: C.brand, opacity: 0.85 }} />
        <div style={{ position: 'absolute', left: xh(0) - 112, top: ROW0 - 46, font: `600 18px ${FONT}`, color: C.brand }}>Release</div>

        {/* Cause known */}
        {(() => {
          const o = ramp(f, 600, 20);
          return o > 0 ? (
            <>
              <div style={{ position: 'absolute', left: xh(CAUSE_H), top: ROW0 - 50, width: 2, height: ROW * 9 + 40, background: C.text, opacity: o }} />
              <div style={{ position: 'absolute', left: xh(CAUSE_H) + 10, top: ROW0 + ROW * 9 - 2, font: `600 18px ${FONT}`, color: C.text, opacity: o }}>Cause known</div>
            </>
          ) : null;
        })()}

        {REQ.map((r, i) => {
          const y = ROW0 + i * ROW;
          const arrive = 190 + i * 21;
          const a = ramp(f, arrive, 16);
          const drop = (1 - a) * -26;
          const replyAt = 420 + i * 17;
          const rp = r.reply !== undefined ? ramp(f, replyAt, 14) : 0;
          const waiting = r.reply === undefined;
          const wGrow = waiting ? interpolate(f, [610, 690], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease }) : 0;
          const dim = waiting ? 0 : dimAnswered;
          return (
            <div key={i} style={{ opacity: a }}>
              {/* answered: a thin line from request to reply */}
              {rp > 0 && (
                <>
                  <div style={{ position: 'absolute', left: xh(r.h) + 84, top: y + 15, width: (xh(r.reply!) - xh(r.h) - 84) * rp, height: 2, background: C.brand, opacity: 0.55 * (1 - dim * 0.6) }} />
                  <div style={{ position: 'absolute', left: xh(r.reply!) - 6, top: y + 10, width: 12, height: 12, borderRadius: 6, background: C.brand, opacity: rp * (1 - dim * 0.6) }} />
                </>
              )}
              {/* still waiting: an amber band from the request to the moment the cause was known, and on */}
              {waiting && wGrow > 0 && (
                <>
                  <div style={{ position: 'absolute', left: xh(r.h) + 84, top: y + 9, width: (xh(HOURS) - xh(r.h) - 84) * wGrow, height: 16, background: C.formingFill, border: `1.5px solid ${C.forming}`, borderRadius: 3 }} />
                  <div style={{ position: 'absolute', left: xh(HOURS) + 14, top: y + 3, font: `600 18px ${FONT}`, color: C.forming, opacity: ramp(f, 680, 16) }}>waiting</div>
                </>
              )}
              <div style={{ position: 'absolute', left: xh(r.h) - 4, top: y + drop }}>
                <Chip lang={r.lang} dim={dim} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Title */}
      {titleIn > 0 && (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', transform: `translateY(${(1 - titleIn) * 16}px)` }}>
            <div style={{ font: `700 128px ${FONT}`, color: C.text, letterSpacing: -3, opacity: titleIn }}>Pileup</div>
            <div style={{ font: `500 50px ${FONT}`, color: C.subtle, marginTop: 18, opacity: tagIn, letterSpacing: -0.5 }}>Answer once. Nobody's the last to know.</div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
