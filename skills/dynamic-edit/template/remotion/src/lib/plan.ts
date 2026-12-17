import {Easing, interpolate} from 'remotion';
import type {DisplayFaceId} from './displayFaces';
import type {LogoSpec} from './LogoCard';
import type {ScatterItem} from './LogoScatter';
import type {FontPairingId} from './fontPairings';
import {punchScale, type PunchPreset} from './punchIn';
import {reframeAt, type ReframeShot, type ReframeState} from './reframe';
import {sampleTrack, type Track} from './track';

export type PunchEvent = {
  type: 'punch';
  at: number;
  hold: number;
  preset?: PunchPreset;
  scale?: number;
  reason?: string;
};

export type ReframeEvent = {
  type: 'reframe';
  at: number;
  hold: number;
  subjectSide: 'left' | 'right';
  targetX?: number;
  scale?: number | null;
  cards?: {label: string; value: string}[];
  reason?: string;
};

export type RotoEvent = {type: 'roto'; from: number; to: number; reason?: string};

export type BigWordEvent = {
  type: 'bigWord';
  at: number;
  hold: number;
  text: string;
  /** Explicit line breaks, e.g. ['NOT','AMERICAN']. Stacked lines go bigger. */
  lines?: string[];
  /** Tall condensed face. Defaults to the brand display face (anton). See displayFaces.ts */
  face?: DisplayFaceId;
  /** Cap height as a fraction of frame height. Defaults to 0.8. */
  size?: number;
  /** Vertical nudge, fraction of frame height. Negative is up. */
  y?: number;
  /** Resolved by plan_common.py ("auto" there); the renderer only reads it. Defaults to the brand text colour. */
  color?: string;
  /** Set by plan_common.py when neither brand colour reaches 4.5:1 on the background: adds the soft text shadow. */
  shadow?: boolean;
  /** Fraction of frame width the longest line may fill. Defaults to the layout profile's limit. */
  width?: number;
  /** Opaque outline in the brand base colour, as a fraction of the font size, for a background the fill alone does not hold on. */
  outline?: number;
  /** Soft local vignette in the brand base colour behind the word, peak opacity 0 to 1. It fades out past the letters, so it never reads as a bar. */
  vignette?: number;
  /** Frames the word takes to arrive (ending on `at`) and to leave. Default 9 and 12. Over a `headroom` move use that move's frames, so the word rides in and out with the picture. */
  inFrames?: number;
  outFrames?: number;
  reason?: string;
};

/**
 * Opens headroom above a subject framed tight to the top edge. The whole picture slides down by `shift`
 * (a fraction of frame height) and the band it leaves is filled with the picture's own backdrop: a strip
 * at the top of the same frame, mirrored about its top edge and stretched to fill, sharp at the join and
 * blurring away from it. It is the same video frame, so it moves with the picture and has no seam; a
 * hero word or a hook graphic then has room above the head and still sits inside the scene. `at` is the
 * frame the move completes on (an event at frame 0 opens already in place), and it adds to a punch on the
 * same beat.
 */
export type HeadroomEvent = {
  type: 'headroom';
  at: number;
  hold: number;
  shift: number;
  /**
   * Rows at the very top of the picture, as a fraction of frame height, that the fill covers and the mirror
   * starts below: a hard edge there (a screen bezel, a dark lens edge) would otherwise sit doubled at the
   * join as a bar. Defaults to 0.
   */
  trim?: number;
  /**
   * Height of the strip below the `trim` rows that is mirrored into the opened band, as a fraction of
   * frame height. It must hold backdrop only (no hair), or a second crown appears above the head. Defaults to
   * the room above the hair measured from the head track over the event, less `trim`, at most `shift`.
   */
  band?: number;
  /** Blur of the fill away from the join, in pixels. Defaults to 6. */
  blur?: number;
  /** Frames the move in takes, ending on `at`. Defaults to 14. A longer move reads as a slow tilt. */
  inFrames?: number;
  outFrames?: number;
  reason?: string;
};

export type ScatterEvent = {
  type: 'scatter';
  at: number;
  hold: number;
  items: ScatterItem[];
  reason?: string;
};

export type LogoEvent = {
  type: 'logo';
  from: number;
  to: number;
  logos: LogoSpec[];
  side?: 'left' | 'right';
  /** Horizontal centre, normalized. Defaults to the measured gap centre. */
  x?: number;
  y?: number;
  reason?: string;
};

export type SceneEvent = {
  type: 'scene';
  from: number;
  to: number;
  /** Key in scenes/fullscreen/registry.ts. */
  comp: string;
  /** Handed straight to the scene component. Shape is per comp. */
  props?: Record<string, unknown>;
  /**
   * Boundary treatment. Defaults to 'fadeblur' (fade + blur). The zigzag shutter was removed for
   * good (it looks cheesy, never again).
   */
  transition?: 'fadeblur' | 'fade';
  /** Frames spent on each of the in and out transitions, inside [from, to]. Defaults to 10. */
  transitionFrames?: number;
  reason?: string;
};

/** An in-scene graphic from scenes/fx/registry.ts. `behind` draws inside the roto sandwich (needs a roto
 * window over [from, to]); `front` draws above the matte, still inside the punch transform. */
export type FxEvent = {
  type: 'fx';
  /** Key in scenes/fx/registry.ts. */
  comp: string;
  layer: 'behind' | 'front';
  from: number;
  to: number;
  /** Handed straight to the component. Shape is per comp. */
  props?: Record<string, unknown>;
  reason?: string;
};

/** A sound effect. `at` is the frame the file STARTS; fire it at beat - (file peak time) so its
 * loudest moment lands on the beat (most library files have a build before the peak). */
export type SfxEvent = {
  type: 'sfx';
  at: number;
  src: string;
  volume?: number;
  reason?: string;
};

export type EditEvent =
  | PunchEvent
  | ReframeEvent
  | RotoEvent
  | BigWordEvent
  | LogoEvent
  | ScatterEvent
  | SceneEvent
  | HeadroomEvent
  | FxEvent
  | SfxEvent;

export type Plan = {
  source: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  zoomHeadroom: number;
  /**
   * Defocus for sandwiched graphics, in PIXELS at this comp's resolution.
   *
   * Not a constant, because lenses range 23mm / 50mm / 85mm at f1.4 / f1.8 /
   * f2.5 and background separation changes enormously between them. Set it per
   * clip from the lens table in references/effects.md. Omit and the layout
   * profile's fallback is used, which is a guess.
   */
  defocus?: {hero: number; scatter: [number, number]};
  /** Folder under public/ holding the matte PNG sequence. Defaults to 'cut'. */
  cutDir?: string;
  /** Final-pass grade. Opacities 0 to 1. Omit a key, or the whole object, for none. */
  finish?: {grain?: number; vignette?: number};
  captions?: {
    pairing?: FontPairingId;
    /** Frames before this get head-tracked captions; after, fixed bottom. */
    trackedUntil?: number;
    position?: number;
    accent?: string;
    /** Frame ranges where no caption renders at all, e.g. screenshare with no head to caption over. */
    silence?: {from: number; to: number}[];
  };
  events: EditEvent[];
};

export const eventsOfType = <T extends EditEvent['type']>(
  plan: Plan,
  type: T,
): Extract<EditEvent, {type: T}>[] =>
  plan.events.filter((e) => e.type === type) as Extract<EditEvent, {type: T}>[];

export const isRotoActive = (plan: Plan, frame: number): boolean =>
  eventsOfType(plan, 'roto').some((r) => frame >= r.from && frame <= r.to);

export const activeScene = (plan: Plan, frame: number): SceneEvent | undefined =>
  eventsOfType(plan, 'scene').find((s) => frame >= s.from && frame <= s.to);

export const activeReframe = (
  plan: Plan,
  frame: number,
): ReframeEvent | undefined =>
  eventsOfType(plan, 'reframe').find((r) => {
    const inF = 14;
    const outF = 18;
    return frame >= r.at - inF && frame <= r.at + r.hold + outF;
  });

const HEADROOM_IN = 14;
const HEADROOM_OUT = 18;
const HEADROOM_EASE = Easing.bezier(0.32, 0, 0.16, 1);

export type HeadroomState = {
  /** How far the picture is shifted down right now, as a fraction of frame height. */
  shift: number;
  /** The event's full shift: the fill keeps that height while the move plays, so it rides with the picture. */
  full: number;
  /** The event driving it, for its `band` and `blur`. */
  event?: HeadroomEvent;
};

/** The headroom at this frame. */
export const headroomState = (plan: Plan, frame: number): HeadroomState => {
  let state: HeadroomState = {shift: 0, full: 0};
  for (const h of eventsOfType(plan, 'headroom')) {
    const inF = h.inFrames ?? HEADROOM_IN;
    const outF = h.outFrames ?? HEADROOM_OUT;
    const release = h.at + h.hold;
    if (frame < h.at - inF || frame > release + outF) continue;
    const p =
      frame <= h.at
        ? interpolate(frame, [h.at - inF, h.at], [0, 1], {easing: HEADROOM_EASE, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
        : interpolate(frame, [release, release + outF], [1, 0], {easing: HEADROOM_EASE, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    if (h.shift * p > state.shift) state = {shift: h.shift * p, full: h.shift, event: h};
  }
  return state;
};

/**
 * The strip of clean backdrop below the `trim` rows over a headroom event, as a fraction of frame height:
 * from the trim down to the lowest the top of the hair gets (the face box top less 0.62 of its height, which
 * clears the hair on a head-and-shoulders shot), clamped to [0.02, shift]. `band` on the event overrides it.
 */
export const headroomBand = (h: HeadroomEvent, track: Track): number => {
  if (h.band !== undefined) return h.band;
  const a = Math.max(0, h.at - (h.inFrames ?? HEADROOM_IN));
  const b = Math.min(track.track.length - 1, h.at + h.hold + (h.outFrames ?? HEADROOM_OUT));
  let room = h.shift;
  for (let f = a; f <= b; f++) {
    const t = track.track[f];
    room = Math.min(room, t.top - 0.62 * t.h - (h.trim ?? 0));
  }
  return Math.max(0.02, room);
};

const IDENTITY: ReframeState = {
  scale: 1,
  dx: 0,
  dy: 0,
  progress: 0,
  clamped: false,
};

/**
 * One transform for the whole stack, whichever effect is driving it.
 *
 * A punch scales about the tracked face, a reframe uses translate+scale about
 * the centre. Expressing both as {scale, dx, dy} means the video, the sandwiched
 * graphics, the matte and the caption anchors all take the identical transform,
 * so nothing can drift relative to anything else.
 *
 * Converting a face-anchored scale to the centre form:
 *   scaling about origin ox maps fx -> fx*s + ox*(1-s)
 *   translate+scale maps  fx -> fx*s + 0.5*(1-s) + dx
 * therefore dx = (ox - 0.5) * (1 - s).
 */
export const resolveTransform = (
  frame: number,
  plan: Plan,
  track: Track,
): ReframeState => {
  const base = baseTransform(frame, plan, track);
  const {shift} = headroomState(plan, frame);
  return shift === 0 ? base : {...base, dy: base.dy + shift};
};

const baseTransform = (frame: number, plan: Plan, track: Track): ReframeState => {
  const reframe = activeReframe(plan, frame);
  if (reframe) {
    const shot: ReframeShot = {
      at: reframe.at,
      hold: reframe.hold,
      subjectSide: reframe.subjectSide,
      targetX: reframe.targetX,
      scale: reframe.scale ?? undefined,
    };
    return reframeAt(frame, [shot], track);
  }

  const punches = eventsOfType(plan, 'punch').map((p) => ({
    at: p.at,
    hold: p.hold,
    preset: p.preset,
    scale: p.scale,
  }));
  const scale = punchScale(frame, punches);
  if (scale === 1) {
    return IDENTITY;
  }

  const face = sampleTrack(track, frame);
  return {
    scale,
    dx: (face.cx - 0.5) * (1 - scale),
    dy: (face.cy - 0.5) * (1 - scale),
    progress: 0,
    clamped: false,
  };
};
