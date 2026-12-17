# Depth compositing: shared 2.5D system

Used by every style (`styles/_registry.md`). This is the physics layer under both motion-graphics and animated-overlays: one camera, per-layer parallax, and a small set of depth cues borrowed from the shipped Vox/collage engines.

## Camera rig

One `camera = {x, y, zoom}` object per scene, animated via `spring`/`interpolate`. Use `damping: 200` for camera moves. That's a deliberate no-bounce push; the camera never settles with a wobble because a real dolly move doesn't bounce.

Every layer derives its transform from the camera plus its own `depth`, via a pinhole-projection parallax factor:

```
k = FOCAL / (FOCAL + depth)          // FOCAL = 1000
translate = -camera.pan * k          // near layers (small depth) move more
scale = 1 + (camera.zoom - 1) * k    // near layers grow more
```

Near layers (small `depth`) move and scale close to 1:1 with the camera; far layers (large `depth`) barely shift. Same math as an After Effects camera or a real lens, no CSS 3D required.

Reference implementation, drop this into the Remotion scaffold as-is:

```tsx
const FOCAL = 1000;
type Camera = {x: number; y: number; zoom: number};

const useCameraRig = (startFrame = 0, durationInFrames = 45): Camera => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = spring({frame: frame - startFrame, fps, durationInFrames, config: {damping: 200}});
  return {
    x: interpolate(t, [0, 1], [0, 60]),
    y: interpolate(t, [0, 1], [0, -20]),
    zoom: interpolate(t, [0, 1], [1, 1.35]),
  };
};

const Layer: React.FC<{src: string; depth: number; camera: Camera; blurPx?: number}> = ({src, depth, camera, blurPx = 0}) => {
  const k = FOCAL / (FOCAL + depth);
  return (
    <AbsoluteFill style={{
      transform: `translate(${-camera.x * k}px, ${-camera.y * k}px) scale(${1 + (camera.zoom - 1) * k})`,
      filter: blurPx ? `blur(${blurPx}px)` : undefined,
    }}>
      <Img src={src} style={{width: '100%', height: '100%', objectFit: 'contain'}} />
    </AbsoluteFill>
  );
};
```

## Production primitives to port

Straight from `templates/remotion/src/engine.tsx` (the Vox/collage engines). These are shipped, working code, not a new design.

**`Push`**: slow linear scale drift, foreground-only, over the scene duration:

```tsx
export const Push: React.FC<{durF: number; children: React.ReactNode; amount?: number}> = ({durF, children, amount = 0.045}) => {
  const frame = useCurrentFrame();
  const sc = interpolate(frame, [0, durF], [1, 1 + amount], clamp);
  return <AbsoluteFill style={{transform: `scale(${sc})`}}>{children}</AbsoluteFill>;
};
```

Amount range: **0.03-0.045** over the scene. This is a push, not a zoom. It should be barely perceptible frame-to-frame and only obvious across the full scene duration.

**`ZoomPulse`**: eased-in, hold, eased-out scale punch on a beat (anchor word), with its own `transformOrigin`. Nestable inside `Push` (pulse rides on top of the slower drift):

```tsx
export type ZoomBeat = {at: number; hold: number; scale?: number; origin?: string; inF?: number; outF?: number};
export const ZoomPulse: React.FC<{beats: ZoomBeat[]; children: React.ReactNode}> = ({beats, children}) => {
  const frame = useCurrentFrame();
  let scale = 1;
  let origin = '50% 50%';
  for (const b of beats) {
    const inF = b.inF ?? 5;
    const outF = b.outF ?? 8;
    const peak = b.scale ?? 1.12;
    const outStart = b.at + inF + b.hold;
    if (frame >= b.at && frame < outStart + outF) {
      origin = b.origin ?? '50% 50%';
      scale = frame < b.at + inF
        ? interpolate(frame, [b.at, b.at + inF], [1, peak], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)})
        : frame < outStart
          ? peak
          : interpolate(frame, [outStart, outStart + outF], [peak, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
      break;
    }
  }
  return (
    <AbsoluteFill style={{transform: `scale(${scale})`, transformOrigin: origin, willChange: 'transform'}}>
      {children}
    </AbsoluteFill>
  );
};
```

**The camera stays the smooth mover, never 12fps-stepped.** `Push` and `ZoomPulse` both run at full frame rate. Quantizing the camera itself would read as jittery footage, not stop-motion charm. Only idle-life primitives (`useWiggle` below) get the 12fps step.

**`useWiggle`**: 12fps-quantized sine idle jitter, seeded per layer so multiple cutouts don't move in lockstep, amplitude scaled by depth tier (fore gets the most, bg gets zero; a static bg layer should never wiggle):

```tsx
export const useWiggle = (seed: number, ampR = 1.4, ampY = 7, speed = 0.09) => {
  const frame = useCurrentFrame();
  const q = Math.floor(frame / 2.5) * 2.5; // 12fps step at 30fps timeline
  const r = Math.sin((q + seed * 37) * speed) * ampR;
  const y = Math.cos((q + seed * 23) * speed * 0.82) * ampY;
  return `translateY(${y.toFixed(2)}px) rotate(${r.toFixed(3)}deg)`;
};
```

Depth-tier amplitude guide: fore ~1.0-1.4x base amp, mid ~0.5-0.7x, bg 0 (bg never wiggles, see the static-background rule below).

## The load-bearing rule

**Background renders OUTSIDE any camera transform. Always static.** Every shipped comp in this pipeline obeys this: the bg layer sits outside the `Layer`/camera wrapper entirely, receiving no translate/scale from the rig. It can still have texture-level life (grain reseed, a slow light-breathing gradient, per `Newsprint` in `engine.tsx`) but it never pans, scales, or travels with the camera. Get this backwards and the whole scene reads as zooming into a hole rather than moving through real space.

## Depth cues

- **Occlusion by JSX paint order.** Later in the tree means closer to camera. Text and numbers rendering behind a subject (paint the subject after the text) reads as depth, not as a bug; this is a deliberate, mandated pattern in motion-graphics scenes (see `scene-breakdown.md` step (c)).
- **Blur tiers**, both straight from `engine.tsx`:
  - `Ghost`: blur ~8px, opacity ~0.16, sits behind mid-ground layers (a faded echo, e.g. a ghost silhouette or a faint oversized word behind the main subject).
  - `Bokeh`: blur ~13px, drifting slowly, sits in front of the main subject (a soft foreground element, e.g. an out-of-focus object passing near the lens). Drift is a slow sine on y and rotation, seeded per instance, not a static blur.
- **DoF sandwich**: static blurred plates both behind and in front of the sharp mid-ground subject reinforces depth without any extra camera work.
- **Slight desaturation on far layers**: bg/far-mid assets read further away with a touch less saturation, matching how atmosphere de-saturates distant objects in real photography.
- **Drop-shadow depth cue on near cutouts**: an offset opaque shadow shape under a fore-layer cutout sells "this is above the surface," but see the alpha-render gotcha below for how to implement it safely.

## Depth staging craft (2.5D cutout scenes)

- Far props keep their colour and lose contrast; do not tint them toward the background.
- Never certify occlusion from bounding-box math: render and look.
- Measure every generated asset's real aspect ratio instead of trusting the spec.
- Bake blur into far textures instead of using runtime depth of field.
- Give each prop its own idle frequency (not just phase) so neighbours do not sway as one wave. Build each axis of idle motion from two incommensurate sinusoids, and make sure every axis completes at least 40 percent of a cycle inside the shortest beat.
- Scale motion amplitude by parallax so far things move less.
- Scatter props across height and depth, not on one line. Idle wiggle magnitude of about 1.5 to 2.5 degrees and 6 to 12 px reads as alive without looking nervous.

## Gotchas

- **Use manual parallax, not CSS `preserve-3d`.** Any `opacity`, `filter`, or `overflow` on a wrapper silently flattens 3D children in Chromium; Remotion's renderer will not warn you, it just looks flat. The manual math above is the identical pinhole projection anyway, so there's no capability lost by avoiding `preserve-3d`.
- **`@remotion/three` only for real rotation-in-depth or true bokeh** (actual lens blur, not the CSS approximation above). Never call `useFrame()`, only `useCurrentFrame()` for timing inside a Three scene. A `<Sequence>` nested inside `<ThreeCanvas>` needs `layout="none"` or it breaks the canvas sizing.
- **Blurred `box-shadow`/`drop-shadow` ghosts as a visible halo in alpha-channel renders.** Use an offset flat opaque duplicate shape instead of a CSS blur-based shadow whenever the composition will render with alpha (see `remotion-gotchas.md`'s alpha workaround).
- **`perspective(100px)` + `willChange: 'transform'` on animated text** is a Chrome sub-pixel rendering fix (kills text shimmer/twitch during transform animation). Apply it to any animated display text, but it is NOT a depth technique. Don't reach for it thinking it adds parallax.
- **Vox cut-disguise trick**: a global blur ramp on the outermost wrapper, peaking exactly on the scene-cut frame, then easing back to zero. Disguises a hard cut as a soft whip, cheap to add, no extra assets needed.
