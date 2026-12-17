// Types for edit.json. Mirrors the edit.json schema exactly -- do not add fields
// here speculatively. An unrecognized value in a union (e.g. an editType this
// template doesn't render) must fail soft in the component, never here: this
// file only describes shape, it must never throw on a value it doesn't like.

export type Beat = {
  id: string;
  in: number; // SOURCE frame
  out: number; // SOURCE frame
  text: string;
  headline?: string | null; // agent-side authoring convenience, not in the panel schema
  alternates?: {in: number; out: number; note?: string}[];
};

export type Style = {
  editType: 'limpa' | string; // only "limpa" renders; anything else fails soft
  accent: string;
  captionStyle: string;
  headlineStyle: string;
  zoomAuto: boolean;
  music: boolean;
  notes?: string;
};

export type Caption = {word: string; start: number; end: number}; // CUT frames
export type Headline = {at: number; hold: number; text: string}; // CUT frames
export type Insert = {at: number; hold: number; file: string}; // CUT frames
export type Zoom = {at: number; hold: number; scale: number}; // CUT frames
export type MusicBed = {file: string; volume: number} | null;

export type Visual = {
  captions: Caption[];
  headlines: Headline[];
  inserts: Insert[];
  zooms: Zoom[];
  music: MusicBed;
};

export type EditFile = {
  source: string;
  fps: number;
  width: number;
  height: number;
  beats: Beat[];
  style: Style;
  visual?: Visual;
};

/** Frame offset into the CUT timeline where a beat starts: beats are SOURCE
 * ranges laid end to end, not adjacent in source. */
export const cutOffsets = (beats: Beat[]): Record<string, number> => {
  const offsets: Record<string, number> = {};
  let running = 0;
  for (const b of beats) {
    offsets[b.id] = running;
    running += b.out - b.in;
  }
  return offsets;
};

export const totalCutDuration = (beats: Beat[]): number =>
  beats.reduce((sum, b) => sum + (b.out - b.in), 0);

export const EMPTY_VISUAL: Visual = {captions: [], headlines: [], inserts: [], zooms: [], music: null};
