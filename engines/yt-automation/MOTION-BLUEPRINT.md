# THE 2.5D PARALLAX MOTION BLUEPRINT
### How to replicate this camera work with ANY assets, in ANY style

This document is **asset-agnostic and style-agnostic**. It describes only the *motion system*: the fake-3D camera, the depth math, the timing, and the rules that keep it feeling alive. Swap the art, swap the palette, swap the subject — the motion below still works.

Proven in: `src/scenes/FactoryRun.tsx` (1920×1080, 30fps).

---

## 0. The one-sentence idea

> Cut a scene into a handful of flat image layers, give each layer a **speed multiplier**, and move **one single camera value** — the layers do the rest.

There is no 3D. There is no per-object animation of position. There is one `{x, y, zoom}` per frame, and every layer reacts to it at its own rate. That's the whole trick, and it's why it scales: a new scene is new plates and new camera keyframes, never new machinery.

---

## 1. The layer stack

Five slots. Minimum three per scene. The **parallax ratio** is the multiplier on the camera.

| Slot | Ratio | What goes here | Behaviour |
|---|---|---|---|
| **FAR** | `0.12` | horizon, sky, giant soft shapes, the environment | barely moves — reads as "far away" |
| **BG** | `0.40` | secondary scenery, distant light forms, context | drifts gently behind the subject |
| **STAGE** | `1.00` | **the subject** — whatever the scene is about | the camera's anchor; moves 1:1 |
| **FG** | `1.35` | framing props that touch a frame edge | rips past fastest — this is what SELLS the depth |
| **SCREEN** | `0.00` | all text, labels, charts, counters, UI | **pinned** — receives no camera transform, ever |

**The two rules that matter most:**

1. **FG is the whole illusion.** Without something fast in the foreground, the shot reads flat no matter how good the art is. Always put something at 1.35 that crosses the frame edge.
2. **Text never moves with the world.** Pin it at ratio 0. It stays tack-sharp, never drifts out of safe area, and never sub-pixel-twitches. Non-negotiable.

**Depth budget (restraint):** a 100px camera move displaces FG 135px, STAGE 100px, BG 40px, FAR 12px. Push the ratios wider and it stops looking cinematic and starts looking like a pop-up book.

**Atmospheric falloff:** each step back from STAGE loses ~10% saturation and ~6% contrast. Cheap, automatic, and does more for depth perception than any amount of blur.

---

## 2. The coordinate math (the part worth memorising)

Layers are built on an **overscan canvas** larger than the frame — `2400×1350` for a 1920×1080 output (25% bleed) — so a camera move never drags an empty edge into shot.

The canvas is centred, so its left edge sits at `(1920 − 2400) / 2 = −240`.

**Where an element lands on screen:**
```
screen_x = world_x − (ratio × camera_x) − 240
```

**The placement formula — the one you actually use:**
```
world_x = (WORLD_WIDTH / 2) + (ratio × camera_x)
        = 1200 + ratio × camera_x
```
> To have an element at ratio `r` sit **dead centre** when the camera is at `C`, place it at world x = `1200 + r × C`.

Vertical is identical with `WORLD_HEIGHT / 2 = 675`.

**Coverage check (the thing people forget):** as the camera travels from `C₀` to `C₁`, each layer's visible window slides from `1200 + r·C₀` to `1200 + r·C₁`. Your art on that layer must span that whole range, plus half a frame either side, or you'll get a hole. Fast layers (FG at 1.35) need content spread MUCH wider than slow ones (FAR at 0.12 barely needs any).

Worked example from the built scene — three stations 900px apart, camera `C = 0 → 900 → 1800`:

| Layer | ratio | window travels | so art must span |
|---|---|---|---|
| FAR | 0.12 | 1200 → 1416 | one wide plate covers it all |
| BG | 0.40 | 1200 → 1920 | ~700 → 2600 |
| STAGE | 1.00 | 1200 → 3000 | subjects AT 1200, 2100, 3000 |
| FG | 1.35 | 1200 → 3630 | ~390 → 3155, spread wide |

---

## 3. The camera moves

**The one-move rule: exactly one camera intention per scene.** Pick one. Never combine a push with a pan (a single planned diagonal counts as one move).

| Move | Use for | Magnitude | Duration @30fps | Easing |
|---|---|---|---|---|
| **Push** (zoom in) | focusing, revealing detail, tension | 4–8% (hero max 12%) | whole scene, 180–450f | linear middle, ~20f ease each end |
| **Pull** (zoom out) | reveal of scale, conclusions | 5–10% | 120–300f | same |
| **Travel** (lateral) | sequences, pipelines, timelines | 400–900px per hop | 36–48f hop, 60–150f hold | `cubic-bezier(0.45, 0, 0.25, 1)` |
| **Crane** (vertical) | hierarchy, above/below, layers | 300–700px per level | 45–75f per level | same as travel |
| **Drift** (ambient) | ALWAYS ON, every scene | 8–16px total wander | continuous | slow ease-in-out sine |

**Why push/pull uses a trapezoid, not an ease-in-out:** a symmetric ease spends the whole move accelerating or decelerating, which reads as drifting. A trapezoid (ease in → constant velocity → ease out) holds a steady cruise in the middle, which reads as a *camera operator*. It's continuous in velocity at both boundaries, so there's no snap.

**Never:** rotation, shake, handheld noise, move-on-move, or a second move layered on the first.

---

## 4. The motion floor — nothing is ever parked

This is what separates "alive" from "a slideshow with sliding". **Two independent always-on systems:**

**a) Camera drift** — the whole world wanders 8–16px continuously, on two sine waves at different periods per axis so it never traces a visible circle. Applies to world layers only, never to pinned text. Even a "locked" shot has it.

**b) Per-plate float** — every individual asset also floats on its *own* clock:
- vertical: `sin(period ~150f) × A + sin(period ~91f) × 0.35A`
- horizontal: `sin(period ~205f) × 0.55A + sin(period ~118f) × 0.25A`
- tilt: `sin(period ~178f) × T + sin(period ~97f) × 0.3T`

**Two sine components per axis at incommensurate periods.** One sine reads as a pendulum; the sum of two never repeats on a period the eye can lock onto, so it reads as organic drift.

**Amplitudes that work** (`A` = float px, `T` = tilt degrees):

| Element | A | T | note |
|---|---|---|---|
| full-bleed backdrop | 5 | **0** | never rotate a full-bleed plate — it drags its edges into frame |
| background elements | 16–20 | 1.2–1.5 | can be loose, they're soft and out of focus |
| main subject | 17–19 | 1.3–1.5 | must be clearly perceptible |
| heavy/grounded objects | ~11 | ~0.7 | mass reads as less float |
| foreground props | 15–16 | 1.1–1.4 | |

**Phase-offset every plate by a different seed.** If two elements share a phase the frame instantly looks mechanical.

---

## 5. Grain and atmosphere (the finishing 10%)

- **Vignette:** one radial gradient, transparent at ~45% out to ~55% black at the corners. Free depth, focuses the eye.
- **Film grain over everything:** SVG `feTurbulence`, `baseFrequency ≈ 0.85`, 2 octaves, `mixBlendMode: overlay`, opacity ~0.3.
- **Make the grain BOIL, not slide.** Cycle the turbulence `seed` through a small fixed set (6 values, one per frame). A fixed set keeps the browser's filter cache warm so it costs almost nothing, while a single static sheet that merely translates reads as a dirty lens instead of film stock. Add a slow translate on top so the 6-frame cycle never becomes visible.

Grain also does real work: it dithers gradient banding and glues generated assets and code-drawn UI into one image.

---

## 6. Building a new scene — the recipe

1. **Pick the one camera move.** Travel for a sequence, push for a single idea, crane for hierarchy. Write down the camera keyframes (`C` values) and the frame timings first.
2. **Decide the stations.** For a travel: how many beats, 900px apart is a good default hop.
3. **Place the STAGE subjects** using `world_x = 1200 + 1.00 × C` for each station's `C`.
4. **Place BG/FG** with the same formula at their own ratios, then run the coverage check so nothing empties out mid-move.
5. **Put one FG element in frame for every hold.** Compute it — don't eyeball it. This is the depth.
6. **Fill FAR** with one wide plate; it barely moves, so one is plenty.
7. **Pin the text** at ratio 0 inside safe area (120px sides, 90px top/bottom). Put a scrim/chip behind it if it lands on busy art.
8. **Set float + tilt per plate** from the table above, each with a unique seed.
9. **Add vignette + grain.**
10. **QA the frames** (below) before showing anyone.

---

## 7. Timing defaults that work

- Element enter: **12–18f**, transform + opacity only, `cubic-bezier(0.22, 1, 0.36, 1)`.
- Element exit: **8–12f**, accelerating out.
- Sibling stagger: **4f**.
- Hold on a station: **90f** (3s) — enough to read a short label.
- Hop between stations: **42f**.
- **No overshoot or bounce on anything informational.** Text and data settle at exact rest values. Springs with `damping: 200`, or plain interpolation. A wobbling label destroys authority.

---

## 8. The hybrid rule (what's art vs what's code)

- **Generated image plates:** every illustrative object, icon, character, prop, environment. Anything you could photograph.
- **Code:** all motion, all text, UI, containers, chips, charts, data bars, timelines, callouts — and anything that must *register onto* a plate.

**The trick worth stealing:** generate an object with a deliberately **blank** area (a monitor with an empty dark screen, a sign with no lettering, an empty frame), then draw the UI/text into that area in code as a child of the plate. It inherits the plate's float and camera transform automatically, so it stays locked to the object — and you get crisp, editable, data-driven content on a beautifully generated object. Best of both mediums.

Measure the blank area once off the asset (bounding box of the dark region), store it as percentage insets, done.

---

## 9. QA checklist — run before showing anyone

Extract at 1fps (`ffmpeg -i out.mp4 -vf fps=1 sweep/%02d.png`), tile into contact sheets, and actually look at **mid-animation** frames, not just first and last.

- [ ] Every frame has perceptible motion — nothing parked
- [ ] FG element present during each hold (depth is visible)
- [ ] No layer runs out of art mid-move (no empty regions)
- [ ] Text fully inside safe area, readable over whatever is behind it
- [ ] No text twitch (fixed-width containers, tabular numbers)
- [ ] No element clipped at the wrong edge; backdrop edges never enter frame
- [ ] Nothing important hidden behind an FG plate
- [ ] Frame-to-frame delta is non-zero (`magick compare -metric RMSE`) — proves motion + grain are live

---

## 10. Component API (this repo)

```
engine/Camera.tsx   CameraProvider, useCamera
                    usePush, usePull, useTravel, useCrane, useDrift
engine/Layer.tsx    <Layer ratio={FAR|BG|STAGE|FG|SCREEN}>
                    exports the ratio constants + WORLD_WIDTH/HEIGHT
engine/theme.ts     palette + type scale + safe areas (swap this file to reskin)
components/Plate    generated PNG at world x/y, with float/tilt + children
components/TextIn   twitch-free text enter/exit
components/Callout  anchor dot + leader line + label chip
components/Counter  tabular count-up
components/DrawOn   strokeDashoffset path reveal
```

Minimal scene skeleton:

```tsx
const camX = useTravel([0, 900, 1800], {hopDurationInFrames: 42, holdDurationInFrames: 90});
const drift = useDrift({amount: 14});
const camera = {x: camX + drift.x, y: drift.y, zoom: 1};

<CameraProvider camera={camera}>
  <Layer ratio={FAR}>   <Plate .../> </Layer>
  <Layer ratio={BG}>    <Plate .../> </Layer>
  <Layer ratio={STAGE}> <Plate ...>{/* code UI on the plate */}</Plate> </Layer>
  <Layer ratio={FG}>    <Plate .../> </Layer>
  {/* vignette + grain */}
  <Layer ratio={SCREEN}>{/* pinned text */}</Layer>
</CameraProvider>
```

---

## 11. Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Looks flat despite layers | nothing in FG | add a prop at 1.35 touching a frame edge |
| Looks like a pop-up book | ratios too far apart | pull back toward the depth budget |
| Text goes soft / jitters | text is in a world layer | move it to SCREEN (ratio 0) |
| Feels like a slideshow | no drift, no per-plate float | turn on the motion floor |
| Movement looks mechanical | plates share a phase, or single sine | unique seed per plate, two sines per axis |
| Empty gap mid-travel | layer ran out of art | re-run the coverage check |
| Backdrop edge slides into frame | rotating a full-bleed plate | `tiltAmount = 0` on backdrops |
| Banding in gradients | no grain | add the grain overlay |
