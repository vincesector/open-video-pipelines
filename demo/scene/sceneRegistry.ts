import type React from 'react';
import type {FullscreenSceneProps} from '../fullscreen/registry';
import {Endcard} from './Endcard';
import {HerdCount} from './HerdCount';
import {NitrogenMicrobes} from './NitrogenMicrobes';

export const DEMO_SCENES: Record<string, React.FC<FullscreenSceneProps>> = {
  herdCount: HerdCount,
  nitrogenMicrobes: NitrogenMicrobes,
  endcard: Endcard,
};
