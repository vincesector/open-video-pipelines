import type React from 'react';
import type {TrackFrame} from '../../lib/track';

/** `f` is the absolute frame, `head` the tracked face at this frame. Named word frames arrive in `props`. */
export type FxProps = {from: number; to: number; props: Record<string, unknown>; f: number; head: TrackFrame};

export const FX: Record<string, React.FC<FxProps>> = {};
