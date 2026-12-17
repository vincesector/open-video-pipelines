/**
 * Mirrors `skills/raw-edit/template/remotion/src/lib/editSchema.ts`
 * exactly, same field names, same frame-vs-CUT-frame split. Deliberately
 * loose where the renderer is loose: `editType` and the style ids are typed
 * as string unions widened with `| string`, because an unrecognized value
 * must render as a gray placeholder (see the template's Edit.tsx), never be
 * rejected here. Beats/visual arrays are `Record<string, unknown>[]` in the
 * panel layer for the same reason plan.json's events are in dynamic-edit:
 * mutate only the keys a control renders, never re-type the whole object.
 */

export type Alternate = { in: number; out: number; note?: string } & Record<string, unknown>;

export type Beat = {
  id: string;
  in: number;
  out: number;
  text: string;
  headline?: string | null;
  alternates?: Alternate[];
} & Record<string, unknown>;

export type Style = {
  editType: string;
  accent: string;
  captionStyle: string;
  headlineStyle: string;
  zoomAuto: boolean;
  music: boolean;
  notes?: string;
} & Record<string, unknown>;

export type Caption = { word: string; start: number; end: number } & Record<string, unknown>;
export type Headline = { at: number; hold: number; text: string } & Record<string, unknown>;
export type Insert = { at: number; hold: number; file: string } & Record<string, unknown>;
export type Zoom = { at: number; hold: number; scale: number } & Record<string, unknown>;
export type MusicBed = ({ file: string; volume: number } & Record<string, unknown>) | null;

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
} & Record<string, unknown>;

export const EMPTY_VISUAL: Visual = { captions: [], headlines: [], inserts: [], zooms: [], music: null };

/** Frame offset into the CUT timeline where a beat starts, beats are SOURCE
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

export const parseEditFile = (text: string): EditFile | null => {
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && Array.isArray(value.beats) && value.style) {
      return value as EditFile;
    }
    return null;
  } catch {
    return null;
  }
};
