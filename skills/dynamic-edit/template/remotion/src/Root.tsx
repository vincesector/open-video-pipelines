import React from 'react';
import {Composition} from 'remotion';
import {Edit} from './scenes/Edit';
import {Selftest, SELFTEST_FRAMES} from './selftest/Selftest';
import type {Cue} from './lib/CaptionLayer';
import type {Plan} from './lib/plan';
import type {Track} from './lib/track';

import planData from '../plan.json';
import trackData from '../public/track.json';
import captionData from '../public/captions.json';

import vPlanData from '../plan_vertical.json';
import vTrackData from '../public/vert_track.json';
import vCaptionData from '../public/vert_captions.json';

/**
 * One component, two aspect ratios. The layout profile in lib/layouts.ts
 * supplies the geometry that differs; everything else is shared.
 */
// via unknown: a JSON import widens defocus.scatter to number[], which will not
// narrow to the [number, number] tuple Plan declares. Any plan that sets a lens
// fails `npm run check` without this.
// Same via-unknown reasoning for captions: cue authoring formats have drifted (some
// fixtures still carry the older {text, emphasis} shape instead of {tokens}), so a
// direct cast can fail to overlap depending on which captions.json is loaded.
const horizontal = {
  plan: planData as unknown as Plan,
  track: trackData as Track,
  captions: captionData as unknown as Cue[],
};

const vertical = {
  plan: vPlanData as unknown as Plan,
  track: vTrackData as Track,
  captions: vCaptionData as unknown as Cue[],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Edit"
        component={Edit}
        defaultProps={horizontal}
        durationInFrames={horizontal.plan.durationInFrames}
        fps={horizontal.plan.fps}
        width={horizontal.plan.width}
        height={horizontal.plan.height}
      />
      <Composition
        id="EditVertical"
        component={Edit}
        defaultProps={vertical}
        durationInFrames={vertical.plan.durationInFrames}
        fps={vertical.plan.fps}
        width={vertical.plan.width}
        height={vertical.plan.height}
      />
      <Composition id="Selftest" component={Selftest} durationInFrames={SELFTEST_FRAMES} fps={30} width={1920} height={1080} />
    </>
  );
};
