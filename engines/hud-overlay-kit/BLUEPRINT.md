# The floating-HUD talking-head style

Reverse-engineered from four videos (62s, 104s, 95s, 83s) at single-frame
resolution. Every number here was measured off the source, not estimated. Where
the four videos disagree, that is stated rather than averaged away.

---

## 1. What it actually is

A **locked-off talking head** with a **glass HUD layer** floating in the room
above the subject's head, plus a **word-level caption engine**, plus occasional
**full-screen screen recordings** on a slightly tilted plane.

That is the whole grammar. There is no B-roll, no illustration, no stock, no
character animation, and almost no camera work. What reads as expensive is
restraint plus three or four devices executed with unusual precision.

**The invariants — true in all four videos:**

| | |
|---|---|
| Camera on the A-roll | **None.** V2 is one unbroken 104s locked take. V4 measured RMSE 0.039 between t=1.0 and t=82.5 on a static background patch. V3 has exactly one move in 95s (an opening push 1.00→1.145 over 17 frames). |
| Overshoot | **None**, except circular logo tokens at +2.8%. Every position and width curve decays at 0.77–0.86 per frame — exponential ease-out into a dead stop. |
| Idle drift | **None.** Held graphics are pixel-frozen. One card measured an identical bbox across 16 consecutive frames. |
| Grain | **None.** High-frequency residual on a flat wall measured σ = 0.14–0.23, i.e. codec noise only. |
| Vignette | **None** added beyond the lens's own falloff. |
| Colours per scene | **Two.** One accent plus white. The accent is the brand being discussed. |
| Hard cuts | Vanishingly few. 2 in V1, ~0 in V2's A-roll, 8 in 95s in V3, 2 dissolves in V4. |

**The single most common way a rebuild gives itself away** is adding an idle
float to held elements. The second is using a spring.

---

## 2. Motion law

**Use exponential ease-out. Do not use springs.**

Remotion's default `spring({frame, fps})` is `damping: 10, stiffness: 100,
mass: 1` → ζ = 0.5 → **16.3% overshoot**. Apple's own `Spring` struct classifies
that same triple as `bounce: 0.5`. Vercel's shipped curves peak at +0.17% to
+2.25%. The reference footage overshoots by 0% almost everywhere.

Working values:

| Need | Use |
|---|---|
| House curve | `cubic-bezier(0.32, 0.72, 0, 1)` — shipped by both Linear and Vercel, 78% of travel in the first quarter |
| Entrances | 12–22 frames |
| **Exits** | **7 frames**, blur + opacity only, no scale, no translate |
| Camera pushes (B-roll only) | 16–40 frames, ease-in-out |
| Blur/dim ramps | 12 in, 14 out |

**Exits are roughly twice as fast as entrances** (0.23s out against 0.45–0.73s
in). That asymmetry is a large part of why the edit feels crisp. Do not make
them symmetric.

If you want a spring anyway, convert from Apple's model:

```
stiffness = (2π / duration)² × mass
damping   = 4π × mass × (1 − bounce) / duration
```

Verified against Apple's own printed output: `Spring(duration: 0.5, bounce: 0.3)`
→ stiffness 157.9, damping 17.6. Stay in **bounce 0.10–0.20** (0.15%–1.5%
overshoot). Never 0.5.

---

## 3. The device catalogue

### 3.1 The pill — the signature device

A neon capsule that grows out of a vertical light sliver and widens word by word.

Measured build, frame 0 = the sliver's first frame:

| f | State |
|---|---|
| 0 | 4px wide × 81px tall sliver, **at the seed point** |
| 0–3 | grows to the capsule's full height (81 → 155) while barely widening (4 → 37) |
| 3–5 | 37 → 59 → 115 |
| **6** | **snaps to 319 in one frame**, almost entirely motion smear |
| 6–9 | the first word resolves inside it |
| 0–17 | the accent glyph fades up underneath, slowly |

Two things people get wrong:

- **It does not expand about its centre.** The seed sits at ~80% of the finished
  width, so it unfurls ~80% leftward, ~20% right. Measured: left edge travels
  241px, right edge 66px.
- **It is a snap, not a grow.** Six frames of a sliver doing almost nothing, then
  the capsule arrives in two. Widths 4, 11, 21, 37, 59, 115 are close to a
  doubling per frame. Ease that evenly and it dies.

Geometry (1080-wide frame): capsule 332 × 155, radius = height/2, stroke 3.5px
carrying a **gradient from the accent on the left to near-white on the right**.
Glass interior is **frosted and LIGHTER than the plate** — measured lift from
`#080808` to `#343434`. Getting that backwards is the easiest way to look wrong.

Exit: collapse back to a 3px sliver at the capsule's own centreline, 15 frames,
or the universal 7-frame blur-fade.

### 3.2 Satellite chips

Small frosted capsules that fly out of a pill and park around it, overlapping
its rounded end. Ease-out over ~9 frames, staggered 3 frames apart. Stagger
tracks the voice, not a fixed grid — measured intervals of 16, 26, 26, 20 frames
in one sequence.

### 3.3 The container panel

A glowing rounded rect that unfurls from a small seed, wearing its title on the
border like a fieldset legend, then fills with content. Radius ~56px, stroke
3–4px, interior frosted. Content (a chart, a screenshot) fades up ~14 frames in.

### 3.4 Screen recordings

Two presentations:

- **Floating card**: flat, pinned, soft shadow, radius 16–24px. Often behind the
  subject (see §6).
- **Full-screen on a tilted plane**: `perspective: 1400–2200px`, `rotateX 4–9°`,
  `rotateZ −2 to −4.8°`, `rotateY ≈ 0`. Vanishing point solved from row spacing
  growing 115 → 155px top to bottom. Sometimes paired with a slow linear
  translate (measured −34 px/s, dead linear) and a push (1.00 → 2.28× over 1.33s,
  ease-out, no overshoot).

**These must be real recordings with a visible cursor**, not screenshots. The
tooltip dates advancing under a moving cursor is doing more for the perceived
production value than any of the motion code.

A cheap, high-value trick: a **magnified callout** is just a second copy of the
same video, scaled ~3×, clipped to a rounded rect, floating over the source card
with the same `startFrom` so the numbers stay in lockstep.

### 3.5 Charts

Genuine `stroke-dasharray` / `stroke-dashoffset` draws, ~60 frames, decelerating,
with the end marker riding the head of the stroke via `getPointAtLength()`.

---

## 4. Type

**One geometric sans carries everything.** Diagnostic features: single-storey
`a` with a small spur, single-storey `g`, circular bowls, and an **angled cut on
the top-left of the `t`**. That is the look of a geometric sans in that family. **Poppins is the
wrong substitute** — its `t` is flat-topped and the difference shows at caption
size. Use **Outfit** or **Figtree**.

| Role | Size (% of frame width) | Weight |
|---|---|---|
| Hero number | 11.1% | Bold |
| Pill / panel label | 5.7–7.8% | Medium |
| Caption | 6.0–6.9% | SemiBold/Bold |
| Axis, supporting | 4.3% | Medium |

Captions sit at **69–81% of frame height**, max two lines, centred, line-height
0.99–1.09 (set solid), sentence case, no tracking. Legibility comes from a
**0-offset ~35px black glow at ~30% alpha** — one shadow that works over both a
navy room and a cream product page.

### The reveal — there are two, and they are not interchangeable

**Tracking collapse** (V1, hero lines): the line is pre-laid-out in a ghost state
at **+0.32em letter-spacing, 0.30 opacity, 5px blur**, and a wave resolves it
left to right, ~5 frames per word. The tail physically pulls inward as tracking
collapses. Already-resolved words do not move.

**Per-character cascade** (V4): blur 14px → 0, opacity 0.55 → 1, colour
`#8A8A8A` → `#FFFFFF`, staggered ~0.45 frames per character. A 21-character line
completes in 13–14 frames. The drop shadow lands a frame before the glyphs.

**Plain word blur-in** (V2, V3, running captions): 12px blur and 0.35 opacity
clearing over 3–4 frames, no tracking change. Words **append** as spoken; they
do not sit on screen greyed out waiting their turn.

Use tracking collapse on headlines, plain blur-in on running captions. Using
tracking everywhere makes captions sludgy; using plain blur everywhere loses the
expensive feel on hero lines.

---

## 5. Colour and light

Real sampled values:

| Role | Hex |
|---|---|
| Accent, example A | blue core with a cyan logo tint |
| Accent, example B | lime family, three close shades |
| Room wall | `#172136` / `#1B2027` / `#2C3A4D` |
| Ceiling bounce | `#574338` / `#5B5150` |
| Caption white | `#FDFAF9` / `#F4F6F8` |
| Frosted interior over black | `#343434` (plate `#080808`) |

**The accent is the brand being discussed.** One token drives every glow, stroke
and label. That is why each video looks bespoke off one system.

**Glow is three layers, not one.** Measured falloff off a lime stroke: half-max
at ~15px but still 19% of peak at 110px. One shadow cannot produce that curve.

```
filter:
  drop-shadow(0 0 14px  <accent>)
  drop-shadow(0 0 60px  <accent 60%>)
  drop-shadow(0 0 140px <accent 45%>);
```

Use `drop-shadow`, not `box-shadow` — it follows the element's alpha and its
gradient stroke. Keep chains to 2–3 layers with big blur jumps; Chromium's filter
functions chain sequentially, so each one shadows the previous one's output and
they compound faster than an equivalent box-shadow stack.

For real bloom over a multi-coloured source, shadows cannot help — draw the
element twice, blur the copy hard, and `mix-blend-mode: screen` it back, inside
an `isolation: isolate` parent.

---

## 6. Depth and compositing

**All four videos use a subject matte.** This is the core of the style, not an
optional extra, and it is the one thing Remotion cannot produce on its own.

### Every scene graphic goes behind the subject

Pills, chips, logos, cards, UI panels, charts and neon frames are all cut by her
hair, in all four videos. Only **captions** and **full-screen b-roll** sit in
front. Proof, one of many: a chart's bottom axis line has contrast for
x=240-345 and x=770-1005 and exactly zero for x=350-765. The gap is her head.

**The framing exists to make the matte cheap.** In every behind-composite, the
only thing crossing a graphic is hair or the crown of the head. Never a finger,
never a hand, never the microphone. That unusual amount of headroom is what
keeps the matte solving the one problem these models solve best.

**A graphic's outer glow is not masked, only its solid body.** A logo's coloured
bloom washes over the hair while the disc itself is cut. Cheap, and it sells the
"light in the room" read.

Matte quality: about **3px feather through the solid hairline and 16-25px of
genuine partial alpha through flyaways**, content-adaptive. Boundary moves
0.2-1.1px per frame with no jitter. That is a machine matte at the Roto Brush 3
or Resolve Magic Mask tier, not a hand mask and not a consumer auto-remove,
which move 3-6px per frame.

### The exposure rule, and the trick that falls out of it

**The plate is never graded. Every luminance change is delivered by a layer
sitting behind the subject.**

Measured across a dim ramp: **background x0.60, subject x0.95**. Dividing the
two aligned frames and rendering the ratio produces a map that traces her
silhouette. Her cheek actually gets *brighter* through the dim, 110 to 129 luma.

The elegant consequence for the build: **the dim needs no mask of its own.** A
plain black rectangle in the graphics slot darkens the plate and is then covered
by the subject layer, so the person is spared for free. The same slot is where
V4's panels *lift* the plate, x1.2 to x6.3 inside the panel and x1.00 outside it,
snapping to 1.00 exactly at the rounded-rect edge.

Layer order:

```
plate (RGB, only ever globally blurred)
  -> graphics + dim/lift rectangles
    -> subject (plate masked by the matte)
      -> captions
```

### Blur, corrected

Four distinct uses, all of them post effects:

1. **Global plate defocus.** Used once in 104 seconds, for a 9.5-second beat
   where the graphics had to own the frame. Sigma about **6px at 1080**, ramping
   in over **30 frames** and out over **32**. Overlaid chips stay fully sharp.
   When a graphic only needs 3-5s, the plate is left alone entirely. This one IS
   a plate blur; the subject blur below is not.
2. **Subject-only defocus, and it is a ROTO LAYER BLUR, not a focus pull.**
   The subject's acutance drops 4.8x while the background stays sharp. The
   proof that it is post and not in-camera: hair strands that escaped the matte
   stay tack sharp about 20px from a hair mass that is heavily blurred. Measured
   at the same depth, 20px apart, the relationship inverts through the punch:

   | | hair mass, inside the matte | escaped strands, outside it |
   |---|---|---|
   | before | 47.0 | 25.0 |
   | during | **3.0** | **20.0** |

   No lens can do that. The editor blurred the cut-out subject layer they
   already had for the behind-the-subject compositing. This matters a lot for
   the rebuild: the move is **cheap and repeatable**, not an unrepeatable
   in-camera accident. Sigma about 6px at 1080. It exits on a hard cut.

3. **Backdrop blur inside frosted pills.** Permanent, all four videos. Interior
   detail measures 36x lower than the identical plate content just above it,
   plus a white lift.
4. **Directional motion blur on graphic entrances.** On the graphic layer only;
   the plate behind is untouched.

**No blur on cuts.** Cuts are straight cuts; b-roll uses a 0.5-1.0s
cross-dissolve.

### No vignette, no depth of field on graphics

Vignette: absent in all four, permanent or animated. Shadow-lifted frames show
no dark ring, and the outermost columns are sometimes brighter than the ones
inside them. The vignetted feel is the set plus each graphic's own radial glow.

Depth of field on graphics: **never**. A panel sitting behind her measured the
sharpest thing in the frame, sharper than the pills in front of it and far
sharper than the plate. A graphic at "head depth" is rendered at the same
acutance as one at "camera depth".

### Generating the matte

One matte per talking-head clip, not per graphic. Resolve Magic Mask v2 (free
tier, temporally stable) or After Effects Roto Brush 3 (best hair). Locally,
Robust Video Matting or BiRefNet per frame with a one-frame temporal median to
kill flicker. Avoid consumer auto-removal.

Letterbox 9:16 footage to square before segmenting or u2net squashes the subject
and invents a second person. Export ProRes 4444 or a colour/luma-matte pair;
ffmpeg cannot write VP9 alpha.

## 7. Rhythm

- **Graphic events: 3.5–3.8 per 10 seconds** across V1, V2 and V3. V4 runs hotter
  at ~9.5 including caption changes.
- **Every block follows the same shape**: enter (0.3–0.6s) → internal build
  (0.5–2.1s) → **hold static 2–8s** → exit (0.23s) → **0.14–0.25s of clean frame**.
- Those short dead gaps between blocks are load-bearing. They are what makes the
  next card land.
- Motion occupies roughly **35% of runtime**. The rest is holds and clean frame.
- V4 has one deliberate **7.4-second breath** with no graphics at all, placed
  right after its loudest section.
- **Everything syncs to spoken nouns, not to a grid.** Build the timeline off a
  word-level transcript. There is no music bed driving it — measured room tone
  between phrases at −24 to −35 dB.

---

## 8. Glass, specifically

Real refraction, not blur. The constraint that decides the design:
`backdrop-filter: url(#svgFilter)` works in current Chromium, **but any ancestor
carrying `filter`, `opacity < 1`, `mask`, `contain`, or its own `backdrop-filter`
becomes a backdrop root and silently kills it** — the element renders empty, no
error. Every entrance animation in this style animates opacity on a wrapper, so
that failure is guaranteed in practice.

Since a Remotion scene owns its own background, the robust route is to **paint a
second counter-positioned copy of the plate and run a normal `filter: url()` on
it**, clipped to the glass shape. The SVG working group lists this as the
sanctioned workaround.

Three things that separate real glass from a grey smear:

1. **The displacement scale must be NEGATIVE.** Positive pinches like a fish-eye;
   negative magnifies, which is the lens look.
2. **The map must be SDF-derived** — flat through the interior, bending only in
   the rim bevel. The two-gradient maps that circulate online ramp across the
   whole element and shear the middle of the image.
3. **Skip chromatic aberration by default.** Three displacement passes
   screen-blended produce coloured speckle over a low-detail plate. Confine it to
   the rim, or leave it off.

`color-interpolation-filters="sRGB"` is load-bearing — the default linearRGB
remaps neutral 128 and ghosts the whole backdrop up-and-left.

---

## 9. Gotchas that cost real time

- `blur(26px 0)` is invalid. CSS `blur()` takes one length; the two-value form
  silently does nothing. Directional blur needs SVG `feGaussianBlur` with a
  two-axis `stdDeviation`.
- The CSS `mask` shorthand **resets `mask-composite`**, so the composite must be
  declared after it. Get it backwards and a conic rim paints across the whole
  shape as a fake lens flare.
- A displacement filter's region must match the element box exactly. Widening it
  re-bases the coordinate space and `feImage`'s 100% then resolves against the
  region, sliding the refraction off the shape.
- Never generate `feTurbulence` grain per frame. It re-rolls every frame and
  strobes like TV static. Bake one tile and repeat it.
- `useCurrentFrame()` must be called INSIDE a `@remotion/motion-blur` wrapper.
  Called in a parent, you get zero blur and no error.
