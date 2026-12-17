import type {Asset, Beat, BeatTag, Device, PlannedBeat} from './types';

/**
 * ── The selection model ────────────────────────────────────────────────────
 *
 * Every beat competes for a device. A device wins only if it beats the
 * threshold AFTER the penalties, otherwise the beat plays clean.
 *
 *   score = affinity(tag, device)          what the line is doing
 *         × assetGate(device, assets)      can we even build it
 *         × lengthGate(device, duration)   is there room for it
 *         × noveltyPenalty(device, recent) have we just used it
 *         × cooldownPenalty(gap)           is the frame still busy
 *
 * WHERE THE RESTRAINT ACTUALLY LIVES — this is worth stating because the
 * intuitive answer is wrong. The reference is NOT sparse. It fires 3.5-3.8
 * graphic entries per 10 seconds and something is on screen most of the time.
 * What it does is hold: every block is enter (0.3-0.6s) -> build (0.5-2.1s) ->
 * HOLD DEAD STILL (2-8s) -> exit (0.23s) -> a 0.14-0.25s gap of clean frame.
 * Motion occupies only ~35% of runtime.
 *
 * So the discipline is in MOTION, not in presence. Density is controlled by
 * maxPerWindow; stillness is controlled by the long device holds and the
 * absence of any idle animation. An earlier version of this file enforced a 40%
 * clean-frame floor, which measured against the source is simply wrong.
 */

const AFFINITY: Record<BeatTag, Partial<Record<Device, number>>> = {
  hook:       {neonPill: 0.85, punchIn: 0.6, clean: 0.3},
  stat:       {neonPanel: 0.97, neonPill: 0.5, punchIn: 0.35},
  brand:      {neonPill: 0.9, perspectiveCard: 0.45},
  list:       {satelliteChips: 0.95, neonPill: 0.4},
  demo:       {screenTakeover: 0.98, perspectiveCard: 0.9, neonPanel: 0.4},
  claim:      {neonPill: 0.55, punchIn: 0.45, clean: 0.5},
  emphasis:   {punchIn: 0.8, neonPill: 0.4},
  connective: {clean: 0.95},
  cta:        {neonPill: 0.7, punchIn: 0.4},
};

/** What each device physically needs to exist. */
const NEEDS: Record<Device, (a: Asset[]) => number> = {
  neonPill: () => 1,
  satelliteChips: () => 1,
  punchIn: () => 1,
  clean: () => 1,
  // Media devices need a file on disk, not just a manifest entry — otherwise the
  // planner reports a device that renders as an empty box.
  neonPanel: (a) =>
    a.some((x) => x.kind === 'chartData')
      ? 1
      : a.some((x) => x.kind === 'screenshot' && x.src)
        ? 1
        : 0.35,
  perspectiveCard: (a) =>
    a.some((x) => (x.kind === 'screenRecording' || x.kind === 'screenshot') && x.src) ? 1 : 0,
  screenTakeover: (a) => (a.some((x) => x.kind === 'screenRecording' && x.src) ? 1 : 0),
};

/** Minimum beat duration in seconds for the device to be worth building. */
const MIN_DURATION: Record<Device, number> = {
  clean: 0,
  punchIn: 0.6,
  neonPill: 1.4,
  satelliteChips: 1.8,
  neonPanel: 2.4,
  perspectiveCard: 2.6,
  // A viewer needs about two seconds before an unfamiliar UI is readable at all.
  screenTakeover: 3.2,
};

/** How long the device occupies the frame after it fires, in seconds. */
/**
 * Seconds the device occupies the frame after it fires. Measured block lengths
 * in the reference run 3.0-11.6s with a mean of 5.9s.
 */
export const DEVICE_HOLD: Record<Device, number> = {
  clean: 0,
  punchIn: 1.2,
  neonPill: 3.5,
  satelliteChips: 4.0,
  neonPanel: 5.5,
  perspectiveCard: 5.9,
  screenTakeover: 6.5,
};

/**
 * Focus treatment per device, corrected against measurement.
 *
 * The dim is delivered as a black rectangle in the graphics slot, so it darkens
 * the background and NOT the subject (measured: background x0.60, subject
 * x0.95). It therefore requires a matte; see DepthStack.
 *
 * Global plate blur is rare and shallow. The reference blurs the plate exactly
 * once in 104 seconds, at sigma ~6px, for a 9.5s beat. Most graphics get no
 * plate treatment at all — an earlier version of this table had blur values up
 * to 14px on ordinary devices, which is far more aggressive than the source.
 */
const FOCUS: Record<Device, {bgBlur: number; bgDim: number; fgBlur: number}> = {
  clean:           {bgBlur: 0,   bgDim: 0,    fgBlur: 0},
  // Measured once in 62s: punch to 1.45x, dim x0.71, and the SUBJECT going soft
  // via a blur on the roto layer while the background stays sharp. Needs a
  // matte; without one, set fgBlur to 0.
  punchIn:         {bgBlur: 0,   bgDim: 0.29, fgBlur: 6},
  neonPill:        {bgBlur: 0,   bgDim: 0.18, fgBlur: 0},
  satelliteChips:  {bgBlur: 0,   bgDim: 0.18, fgBlur: 0},
  neonPanel:       {bgBlur: 0,   bgDim: 0.30, fgBlur: 0},
  // Only a long beat that must own the frame earns a global plate blur.
  perspectiveCard: {bgBlur: 6,   bgDim: 0.40, fgBlur: 0},
  // The takeover covers the plate outright, so there is nothing to treat.
  screenTakeover:  {bgBlur: 0,   bgDim: 0,    fgBlur: 0},
};

export type PlanOptions = {
  /** A device must clear this to fire at all. Raise it for a calmer edit. */
  threshold?: number;
  /**
   * Seconds of clean frame between two graphic devices. The measured gap
   * between blocks is 0.14-0.25s, so this is small on purpose — but it must be
   * non-zero, because those gaps are what make the next card land.
   */
  cooldown?: number;
  /** Ceiling on graphic entries per 10s window. Measured: 3.5-3.8. */
  maxPerWindow?: number;
  /**
   * Fraction of runtime with no device at all. The reference is around 0.15,
   * plus one deliberate long breath after its loudest section. Raise it for a
   * calmer edit; do NOT raise it expecting to match the source.
   */
  cleanFloor?: number;
};

const GRAPHIC: Device[] = [
  'neonPill',
  'satelliteChips',
  'neonPanel',
  'perspectiveCard',
  'screenTakeover',
];

export const planBeats = (
  beats: Beat[],
  assets: Asset[],
  opts: PlanOptions = {},
): PlannedBeat[] => {
  const floor = opts.cleanFloor ?? 0.15;
  // Re-plan in a loop. Cutting a graphic frees density for later beats, which
  // can fire new ones, so a single drop pass does not converge on the floor.
  const drops = new Set<number>();
  let plan = planOnce(beats, assets, opts, drops);
  const total = plan.reduce((s2, p) => s2 + (p.end - p.start), 0);
  // A device occupies the frame for its hold, not for the whole beat — otherwise
  // the cheapest way to satisfy the floor is always to cut the longest beat,
  // which is usually the one that most deserved a graphic.
  const busy = (p: PlannedBeat[]) =>
    p
      .filter((x) => x.device !== 'clean')
      .reduce((s2, x) => s2 + Math.min(DEVICE_HOLD[x.device], x.end - x.start), 0);

  for (let i = 0; i < beats.length && busy(plan) / total > 1 - floor; i++) {
    const weakest = plan
      .filter((p) => GRAPHIC.includes(p.device) && !drops.has(p.beat))
      .sort((a, b) => a.score - b.score)[0];
    if (!weakest) break;
    drops.add(weakest.beat);
    plan = planOnce(beats, assets, opts, drops);
  }
  return plan;
};

const planOnce = (
  beats: Beat[],
  assets: Asset[],
  opts: PlanOptions,
  forcedClean: Set<number>,
): PlannedBeat[] => {
  const threshold = opts.threshold ?? 0.55;
  const cooldown = opts.cooldown ?? 0.6;
  const maxPerWindow = opts.maxPerWindow ?? 4;

  const fired: {device: Device; at: number}[] = [];
  const out: PlannedBeat[] = [];

  for (const b of beats) {
    const duration = b.end - b.start;
    if (forcedClean.has(b.index)) {
      out.push({
        beat: b.index,
        start: b.start,
        end: b.end,
        device: 'clean',
        score: 0,
        why: 'held quiet to keep the clean-frame floor',
        focus: FOCUS.clean,
        camera: {scale: 1, y: 0},
      });
      continue;
    }
    const candidates: {device: Device; score: number; why: string; assetId?: string}[] = [];

    for (const device of [...GRAPHIC, 'punchIn', 'clean'] as Device[]) {
      let base = 0;
      let drivingTag: BeatTag | null = null;
      for (const tag of b.tags) {
        const a = AFFINITY[tag]?.[device] ?? 0;
        if (a > base) {
          base = a;
          drivingTag = tag;
        }
      }
      if (base === 0) continue;

      const asset = assets.find((x) =>
        x.matches.some((m) => b.text.toLowerCase().includes(m)),
      );
      const gate = NEEDS[device](asset ? [asset] : assets);
      if (gate === 0) continue;
      if (duration < MIN_DURATION[device]) continue;

      // Novelty. The reference NEVER fires the same device twice in a row —
      // consecutive identical devices are the loudest tell of an automated edit.
      // This is deliberately harsh: inside 12s a repeat has to be much stronger
      // than the alternatives to win, and inside ~3s it effectively cannot.
      const lastSame = [...fired].reverse().find((f) => f.device === device);
      const sinceSame = lastSame ? b.start - lastSame.at : 999;
      const novelty =
        device === 'clean' ? 1 : Math.max(0.25, Math.min(1, sinceSame / 12));

      // Cooldown: the frame has to breathe between graphics.
      const lastGraphic = [...fired].reverse().find((f) => GRAPHIC.includes(f.device));
      const sinceGraphic = lastGraphic ? b.start - lastGraphic.at : 999;
      const cool =
        GRAPHIC.includes(device) && sinceGraphic < cooldown
          ? Math.max(0, sinceGraphic / cooldown) * 0.5
          : 1;

      // Density: never more than N graphics inside any 10s window.
      const inWindow = fired.filter(
        (f) => GRAPHIC.includes(f.device) && b.start - f.at < 10,
      ).length;
      const density = GRAPHIC.includes(device) && inWindow >= maxPerWindow ? 0 : 1;

      // Fast delivery gets fewer graphics — there is no time to read them.
      const paceFit = GRAPHIC.includes(device) && b.pace > 4.2 ? 0.6 : 1;

      const score = base * gate * novelty * cool * density * paceFit;
      candidates.push({
        device,
        score,
        why: `${drivingTag} → ${device} (base ${base.toFixed(2)}, novelty ${novelty.toFixed(
          2,
        )}, cooldown ${cool.toFixed(2)}, pace ${paceFit.toFixed(2)})`,
        assetId: asset?.id,
      });
    }

    candidates.sort((a, b2) => b2.score - a.score);
    const win = candidates[0];
    const chosen =
      win && win.score >= threshold && win.device !== 'clean'
        ? win
        : {device: 'clean' as Device, score: 0, why: 'below threshold — frame rests', assetId: undefined};

    if (chosen.device !== 'clean') fired.push({device: chosen.device, at: b.start});

    out.push({
      beat: b.index,
      start: b.start,
      end: b.end,
      device: chosen.device,
      score: Number(chosen.score.toFixed(3)),
      why: chosen.why,
      assetId: chosen.assetId,
      focus: FOCUS[chosen.device],
      camera:
        chosen.device === 'punchIn'
          ? {scale: 1.09, y: -22}
          : GRAPHIC.includes(chosen.device)
            ? {scale: 1.05, y: -14}
            : {scale: 1.0, y: 0},
    });
  }

  return out;
};
