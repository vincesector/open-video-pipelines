import React, {createContext, useContext} from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';

/**
 * The 2.5D parallax camera engine.
 *
 * A scene composes the hooks below (usePush/usePull/useTravel/useCrane/useDrift)
 * into a single {x, y, zoom} value per frame, then hands it to <CameraProvider>.
 * <Layer> (see Layer.tsx) reads that value back out via useCamera() and applies
 * it at its own parallax ratio. Drift is always additive — a scene sums it onto
 * whatever deliberate move (push/travel/crane) is active that frame.
 */
export type CameraState = {x: number; y: number; zoom: number};

export const IDLE_CAMERA: CameraState = {x: 0, y: 0, zoom: 1};

const CameraContext = createContext<CameraState>(IDLE_CAMERA);

export const CameraProvider: React.FC<{
  camera: CameraState;
  children: React.ReactNode;
}> = ({camera, children}) => <CameraContext.Provider value={camera}>{children}</CameraContext.Provider>;

export const useCamera = (): CameraState => useContext(CameraContext);

const clampExtrapolate = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// The cubic-bezier the style guide specifies for lateral travel + crane hops.
const travelEasing = Easing.bezier(0.45, 0, 0.25, 1);

/**
 * Trapezoidal (parabola-in / linear / parabola-out) progress curve: 0 -> 1
 * over `durationInFrames`, easing for `easeFrames` at each end and holding a
 * constant velocity in between. This is what the spec calls "linear middle
 * with ~20f ease at each end" for push/pull — it's continuous in position
 * AND velocity at both easing boundaries, so there is no visible snap into
 * or out of the linear middle.
 */
const trapezoidProgress = (localFrame: number, durationInFrames: number, easeFrames: number): number => {
  const d = Math.max(1, durationInFrames);
  const a = Math.min(easeFrames, d / 2);
  const t = Math.min(Math.max(localFrame, 0), d);
  const v = 1 / (d - a); // cruise velocity so total displacement integrates to exactly 1

  if (t <= a) {
    return (v * t * t) / (2 * a || 1);
  }
  if (t >= d - a) {
    const tau = d - t;
    return 1 - (v * tau * tau) / (2 * a || 1);
  }
  return (v * a) / 2 + v * (t - a);
};

/** Slow zoom in. 4-8% over the scene (hero max 12%), linear mid, ~20f ease at each end. */
export const usePush = (opts: {
  amount?: number;
  durationInFrames: number;
  startFrame?: number;
  easeFrames?: number;
}): number => {
  const {amount = 0.06, durationInFrames, startFrame = 0, easeFrames = 20} = opts;
  const frame = useCurrentFrame();
  const p = trapezoidProgress(frame - startFrame, durationInFrames, easeFrames);
  return 1 + amount * p;
};

/** Slow zoom out. 5-10% over the scene, same easing shape as usePush, opposite sign. */
export const usePull = (opts: {
  amount?: number;
  durationInFrames: number;
  startFrame?: number;
  easeFrames?: number;
}): number => {
  const {amount = 0.07, durationInFrames, startFrame = 0, easeFrames = 20} = opts;
  const frame = useCurrentFrame();
  const p = trapezoidProgress(frame - startFrame, durationInFrames, easeFrames);
  return 1 - amount * p;
};

type StationOpts = {
  hopDurationInFrames?: number;
  holdDurationInFrames?: number;
  startFrame?: number;
};

/** Shared timeline engine for useTravel (x) and useCrane (y): hold at a station, hop to the next, repeat. */
const useStationSequence = (stations: number[], defaults: Required<StationOpts>, opts?: StationOpts): number => {
  const {
    hopDurationInFrames = defaults.hopDurationInFrames,
    holdDurationInFrames = defaults.holdDurationInFrames,
    startFrame = defaults.startFrame,
  } = opts ?? {};
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - startFrame);

  if (stations.length === 0) return 0;
  if (stations.length === 1) return stations[0];

  let t = 0;
  for (let i = 0; i < stations.length - 1; i++) {
    const holdEnd = t + holdDurationInFrames;
    const hopEnd = holdEnd + hopDurationInFrames;
    if (local < holdEnd) return stations[i];
    if (local < hopEnd) {
      const p = interpolate(local, [holdEnd, hopEnd], [0, 1], {...clampExtrapolate, easing: travelEasing});
      return interpolate(p, [0, 1], [stations[i], stations[i + 1]]);
    }
    t = hopEnd;
  }
  return stations[stations.length - 1];
};

/** Lateral travel between x-stations. 36-48f/hop, holds of 60-150f, cubic-bezier(0.45,0,0.25,1). */
export const useTravel = (stations: number[], opts?: StationOpts): number =>
  useStationSequence(stations, {hopDurationInFrames: 42, holdDurationInFrames: 90, startFrame: 0}, opts);

/** Vertical travel between y-levels. 300-700px hops, 45-75f/level, same easing as travel. */
export const useCrane = (levels: number[], opts?: StationOpts): number =>
  useStationSequence(levels, {hopDurationInFrames: 60, holdDurationInFrames: 90, startFrame: 0}, opts);

/**
 * Always-on ambient wander — the "motion floor". 8-16px total displacement,
 * very slow ease-in-out sine on both axes at different periods so it reads
 * as organic wander rather than a perfect circle. Never has a start/end —
 * a scene adds this on top of whatever deliberate move is active.
 */
export const useDrift = (opts?: {amount?: number; seed?: number}): {x: number; y: number} => {
  const {amount = 12, seed = 0} = opts ?? {};
  const frame = useCurrentFrame();
  const ampX = amount * 0.55;
  const ampY = amount * 0.45;
  const x = Math.sin((frame + seed * 41) * ((2 * Math.PI) / 260)) * ampX;
  const y = Math.sin((frame + seed * 67) * ((2 * Math.PI) / 190) + 1.3) * ampY;
  return {x, y};
};
