import { useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';

const faces: [string, string][] = [['400', 'Inter-Regular'], ['500', 'Inter-Medium'], ['600', 'Inter-SemiBold'], ['700', 'Inter-Bold']];
let loaded: Promise<void> | null = null;

export const useFonts = () => {
  useState(() => {
    const h = delayRender('fonts');
    loaded ??= Promise.all(faces.map(([w, f]) => {
      const ff = new FontFace('Inter', `url(${staticFile(`fonts/${f}.ttf`)})`, { weight: w });
      return ff.load().then((x) => { document.fonts.add(x); });
    })).then(() => undefined);
    loaded.then(() => continueRender(h));
    return h;
  });
};
