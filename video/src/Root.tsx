import React from 'react';
import { Composition } from 'remotion';
import { ColdOpen, COLD_OPEN_LEN } from './ColdOpen';
import { Video, TOTAL } from './Video';
import { useFonts } from './fonts';

const ColdOpenComp: React.FC = () => { useFonts(); return <ColdOpen />; };

export const Root: React.FC = () => (
  <>
    <Composition id="Pileup" component={Video} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
    <Composition id="ColdOpen" component={ColdOpenComp} durationInFrames={COLD_OPEN_LEN} fps={30} width={1920} height={1080} />
  </>
);
