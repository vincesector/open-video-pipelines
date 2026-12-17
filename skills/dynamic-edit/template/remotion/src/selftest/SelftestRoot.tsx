import React from 'react';
import {Composition} from 'remotion';
import {Selftest, SELFTEST_FRAMES} from './Selftest';

export const SelftestRoot: React.FC = () => (
  <Composition id="Selftest" component={Selftest} durationInFrames={SELFTEST_FRAMES} fps={30} width={1920} height={1080} />
);
