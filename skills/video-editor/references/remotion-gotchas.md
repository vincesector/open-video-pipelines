# Remotion gotchas: hygiene checklist

Read before assembling any composition. Every one of these has bitten a shipped project.

## Phase 6 starts with the scaffold, not a blank folder

Phase 6 (comp + draft render) starts by running `scripts/scaffold_remotion.py <project-dir> --name <CompId>`, not by hand-writing `Root.tsx`, `package.json`, or the engine from scratch. The script copies `templates/remotion/` into `<project-dir>/remotion/` and generates `src/timings.ts` and `public/captions.json` from whatever artifacts already exist (`edit/interview.json`, `edit/probe.json`, the transcript, `edit/scene-plan.json`, `edit/zooms.json`).

The camera rig, `Push`, `ZoomPulse`, `useWiggle`, `Cutout`, `Ghost`, `Bokeh`, `CropVideo`, `DualCard`, `CaptionsTrack`, `ZoomTrack`, and the grain/static-background primitives are already in the scaffold (`templates/remotion/src/engine.tsx`, `CaptionsTrack.tsx`, `ZoomTrack.tsx`). Do not rewrite them per project. The only files an agent writes per project are `src/scenes/*.tsx` and the scene-wiring in `src/VideoComp.tsx`.

Re-running the script is safe: it skips any file that already exists in `remotion/` unless `--force`, so a second run never clobbers scene code already written. `src/timings.ts` and `public/captions.json` are the exception, they're derived data and always regenerate.

## Setup

- **`<OffthreadVideo>`, never `<Video>`.** `<Video>` produces render Code 4 failures on this pipeline. Always `OffthreadVideo`.
- **`registerRoot()` must be called in `Root.tsx`**, not buried in a component file. Remotion won't find the composition list otherwise.
- **`tsconfig.json` needs `"jsx": "react-jsx"`.** Wrong jsx mode fails the bundle step with an unhelpful error.
- **Assets live in `public/`, referenced via `staticFile()`.** Never a raw relative path or an absolute filesystem path in `src`.

## Timing

- **Exit animations derive from `useVideoConfig().durationInFrames`, never a hardcoded frame number.** Re-timing a scene should never require hunting for a magic number buried in an animation.
- **Never hardcode an absolute second for a graphic in a re-cuttable video.** Derive every time from a word anchor, and before shipping any re-cut variant grep for absolute times and check each against the new end. Align ASR tokens to the script text (script for spelling, ASR for timing) with a similarity floor instead of patching tokenisation. To prove a refactor of approved work changed nothing, render the same frame before and after and compare hashes.
- **`durationInFrames` must be recomputed from the final timing data** every time timing changes: `Math.round(T.end * fps) + tail`. Update `Root.tsx` after any re-timing; a stale duration silently truncates or leaves dead frames at the end.

## Backgrounds

- **Backgrounds are always static.** Texture-level boil is fine: grain reseed frame to frame, a slow light-breathing gradient (see `Newsprint` in `engine.tsx`). But traveling motion is banned: no drifting orbs or colour blobs, no scrolling dot grids, no sliding grain tiles, nothing that pans or moves position. Background depth is a soft gradient, fixed blurred colour orbs, layered shadows, faint static grain and a vignette; animate only the foreground. The only allowed life is texture-level (grain boil, a slow in-place light breathe), and halftone layers stay static. See `depth-compositing.md` for why (camera-outside-background rule).

## Grain

- **Grain via inline SVG `feTurbulence`, not a CSS data-URI.** A CSS `background-image: url("data:image/svg+xml...")` approach breaks internal filter references (the `<filter>` id lookups don't resolve across the data-URI boundary). Render the SVG with the turbulence filter directly in JSX instead.
- **Never generate per-frame `feTurbulence` grain in moving video.** It is slow and shimmers. Bake one grain tile (or two or three for a boil, cycled every few frames) and repeat it.

## Text-twitch fixes

Sub-pixel shimmer/jitter on animated or changing text, all fixes from the shipped Vox pipeline:

- **Fixed width + `flexShrink: 0`** on any container whose text content changes (a counter, a changing word). Without it the container reflows every frame and the text visibly twitches.
- **`fontVariantNumeric: 'tabular-nums'`** on any numeric text that changes. Proportional digit widths cause horizontal jitter as digits change.
- **Never change `fontWeight` mid-animation.** Triggers a full text reflow/re-render each frame, visible as a shimmer.
- **`whiteSpace: nowrap`** on single-line text that must not wrap mid-animation.
- **Clamp interpolations to land exactly at 0** (or whatever the resting value is) at the end of the animation. An interpolation that asymptotically approaches but never exactly hits its target leaves a permanent sub-pixel twitch even after the animation "finishes."
- **Never `damping: 200` on entrances that must visibly settle.** That damping is for camera moves that never need to visibly stop, not for text/UI entrances that need to look landed. Use a normal spring (damping ~11-15) for anything that should read as settling into place.
- Verify settled frames with lossless stills and an image compare, not H.264 frames: compression noise hides or fakes a twitch.
- `perspective(100px)` + `willChange: 'transform'` on animated text is also a valid fix here (Chrome sub-pixel rendering); see `depth-compositing.md` gotchas for the caveat that this is NOT a depth technique, just a rendering fix.

## CSS and easing gotchas

- The default `spring` overshoots about 16 percent. Tune bounce to 0.1 to 0.2 and use one house easing curve across the piece.
- `filter: blur()` takes one isotropic length, not two.
- The `mask` shorthand resets `mask-composite`: set the longhands after it.
- `backdrop-filter` silently dies under any ancestor with `filter`, `opacity`, `mask` or `contain`.
- An SVG displacement filter's region must match the element box, and `scale` must be negative to magnify.
- Slow drifts and slow-motion pushes stutter on sub-pixel steps: give the moving layer `transform: translateZ(0)` and `backfaceVisibility: hidden`, and run `scripts/qa/smooth_motion.py` on the render.
- Exit animations fade the whole frame together, never the containers while the title stays. A graphic ends on its full composed frame, held.

## Alpha-channel renders

Remotion 4.0.237's `--prores-profile=4444 --pix-fmt=yuva444p10le` flags are **silently ignored**. The render completes with no error but produces an opaque video, not an alpha-channel one. Workaround:

```
npx remotion render <Comp> --sequence --image-format=png
```

then ffmpeg-overlay the resulting PNG sequence onto whatever base it composites over. Watch the zero-padding width of the `%0Nd` sequence pattern; it varies with total frame count (e.g. `%04d` for under 10,000 frames), so don't hardcode the padding width.

Also: blurred `box-shadow`/`drop-shadow` ghosts as a visible halo in alpha renders. Use an offset flat opaque duplicate shape instead (see `depth-compositing.md`). A text-shadow directly on text is fine.

## Render commands

Draft (fast, for the Gate 3 sweep):

```
npx remotion render <Comp> renders/draft.mp4 --codec h264 --crf 28 --x264-preset ultrafast --scale 0.5 --color-space=bt709
```

Final (quality, for delivery):

```
npx remotion render <Comp> renders/final.mp4 --codec h264 --crf 18 --x264-preset slower --color-space=bt709
```

`--color-space=bt709` is not optional: Remotion 4's default encodes BT.601 with no matrix tag, and players read it as BT.709, so every colour shifts (4 to 7 dE00 on saturated brand colours).

Renders launch ONLY via `run_in_background` Bash from the main session, never inside a subagent. A subagent's background jobs die when its turn ends, which is exactly how a past render silently lost an hour of wall-clock time.
