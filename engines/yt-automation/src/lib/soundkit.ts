import manifest from '../../public/soundkit/manifest.json';

/**
 * The house sound kit (scripts/audio/soundkit at the repo root) as seen from Remotion.
 * `soundkit.py export public` copies the wavs and writes manifest.json; event_map.json and the default
 * level (sfx_gain_db) come from the kit, never from here.
 */
export type SfxEventName = keyof typeof manifest.events;

type Row = {file: string; peak_time: number; duration: number};

/** default SFX gain, linear: -22 dB at a voice bed of -14 LUFS (scale by the voice loudness when it differs) */
export const SFX_GAIN = 10 ** (manifest.gain_db / 20);

export const kitSound = (name: SfxEventName | string, variant = 1) => {
  const tag = (manifest.events as Record<string, string>)[name] ?? name;
  const rows = (manifest.tags as Record<string, Row[]>)[tag];
  if (!rows) throw new Error(`soundkit: no tag '${tag}' for '${name}'`);
  const r = rows[(variant - 1) % rows.length];
  return {src: `soundkit/${r.file}`, peak: r.peak_time, duration: r.duration, volume: SFX_GAIN};
};
