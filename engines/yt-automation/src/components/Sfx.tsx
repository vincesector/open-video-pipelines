import React from 'react';
import {Audio, Sequence, staticFile, useVideoConfig} from 'remotion';
import {SFX_GAIN, SfxEventName, kitSound} from '../lib/soundkit';

/**
 * A one-shot sound effect from the house sound kit. `at` is the BEAT: the frame the transient should land on.
 * The sound starts at beat minus its measured peak time, so a whoosh swells into the beat instead of starting on it.
 *
 * LEVEL: one value for every pipeline, SFX_GAIN (kit sfx_gain_db, -22 dB at a -14 LUFS voice). Do not scale
 * individual calls; the kit is loudness-matched. `db` is a rare per-call offset. Sounds only where something
 * visible happens. Music is off by default and not handled here.
 */
export const Sfx: React.FC<{event: SfxEventName; at: number; variant?: number; db?: number}> = ({
  event,
  at,
  variant,
  db = 0,
}) => {
  const {fps} = useVideoConfig();
  const s = kitSound(event, variant ?? (Math.abs(Math.round(at)) % 3) + 1);
  return (
    <Sequence from={Math.max(0, at - Math.round(s.peak * fps))} layout="none">
      <Audio src={staticFile(s.src)} volume={SFX_GAIN * 10 ** (db / 20)} />
    </Sequence>
  );
};
