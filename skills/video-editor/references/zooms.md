# Zooms: talking-head/webcam only, punch-hold-release

## Hard rule (read this first, it overrides everything below)

Zooms only ever transform the talking-head layer or the webcam-card layer. Never the
screenshare/content layer. Never the full frame during `screenshare` or `both` runs.

Cross-check every candidate against `edit/layout.json` runs before accepting it:

- Candidate lands in a `talking_head` run: allowed, target the whole frame (it's all
  subject).
- Candidate lands in a `screenshare` run: **drop it**, no exceptions.
- Candidate lands in a `both` run: allowed, but the transform must wrap **only the
  webcam-card `CropVideo` div**, not the content card, not the outer stage.

**Correctness note on the shipped code:** Stage.tsx's screenshare branch currently applies
one `scale(...)` transform to a wrapper `<div>` that contains both the content card and the
webcam card:

```tsx
<div style={{ position: "absolute", inset: 0, transform: `scale(${scale})`, transformOrigin: origin, willChange: "transform" }}>
  <div>{/* content card */}<CropVideo crop={seg.crop} .../></div>
  <div>{/* cam card */}<CropVideo crop={camCrop} .../></div>
</div>
```

That's fine for the reel format, where a zoom is meant to push the whole stage. It is
**not** fine for video-editor's hard rule above. When porting this for `both` runs: split
the wrapper so the zoom transform wraps only the webcam-card `<div>`, and the content-card
`<div>` sits outside it as an untransformed sibling. Don't carry the shipped structure over
unchanged. It's the one place the production code and the new rule actually disagree.

## Motion spec (revising the older `remotion-talking-head` numbers down)

- **~1s eased in:** `Easing.out(Easing.cubic)`.
- **Hold ~2s** on the emphasis word: flat, no easing needed (see "hold is free" below).
- **~1s eased release:** `Easing.inOut(Easing.cubic)`.
- Never linear ramps, never hard cuts, never rhythmic/cyclical drift. Every zoom ties to a
  specific word, not a metronome.
- Scale: **ambient 1.05-1.15**, **hero up to 1.3**. (The older `remotion-talking-head`
  skill used 1.06-1.09 ambient / 1.3-1.35 hero / 1.4 hard ceiling. This spec tightens the
  hero ceiling to 1.3; don't reach for 1.35+ without asking the user first.)

## `ZoomEvent`: port the actual production structure

The shipped zoom types:

```ts
export type ZoomEvent = {
  from: number;        // frame
  to: number;           // frame
  startScale: number;
  endScale: number;
  origin: string;        // CSS transform-origin, e.g. "50% 30%"
  type: "push" | "punch" | "release";
};
```

Three types, not two: `push` (ambient drift), `punch` (fast emphasis zoom-in), `release`
(eased return to rest). The easing function only special-cases one of them,
`ZoomVideo.tsx`:

```ts
const easeFor = (type: ZoomEvent["type"]) => {
  if (type === "punch") {
    return Easing.out(Easing.cubic);
  }
  return Easing.inOut(Easing.quad);
};
```

Everything that isn't `"punch"`, both `"push"` and `"release"`, falls through to the same
`Easing.inOut(Easing.quad)`. The spec above asks for the release phase to use
`Easing.inOut(Easing.cubic)` instead, a snappier settle than the shipped quad curve. When
you port `easeFor`, add an explicit `"release"` branch rather than relying on the shared
default. Don't assume the fallback already gives you cubic, it doesn't.

## The hold is free: don't build a third event

The frame-to-scale resolver walks the events list and, once the current frame passes an
event's `to`, holds that event's `endScale` until the next event's `from` starts:

```ts
const scaleAt = (frame: number, zooms: ZoomEvent[]): { scale: number; origin: string } => {
  let scale = 1;
  let origin = zooms[0]?.origin ?? "50% 35%";
  for (const z of zooms) {
    if (frame < z.from) break;
    if (frame >= z.from && frame <= z.to) {
      scale = interpolate(frame, [z.from, z.to], [z.startScale, z.endScale], {
        easing: easeFor(z.type),
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      origin = z.origin;
      return { scale, origin };
    }
    // past this event: hold its end state
    scale = z.endScale;
    origin = z.origin;
  }
  return { scale, origin };
};
```

This means a punch-hold-release only needs **two `ZoomEvent` entries**, not three:

1. `{ from: frame_in, to: frame_peak_start, startScale: 1, endScale: scale, type: "punch" }`,
   the ~1s eased-in ramp.
2. `{ from: frame_peak_end, to: frame_out, startScale: scale, endScale: 1, type: "release" }`,
   the ~1s eased-out release.

The gap between event 1's `to` (`frame_peak_start`) and event 2's `from` (`frame_peak_end`)
is the ~2s hold. `scaleAt` holds `endScale` flat across it automatically, no event
required. Don't add a redundant flat-scale "hold" event; it does nothing the resolver
doesn't already do, and it's one more place to get the frame math wrong.

`edit/zooms.json` still records `frame_peak_start`/`frame_peak_end` explicitly (schema
below), that's for the picker's own spacing math and for a human reading the file, not
because the comp needs a third event.

## Origin: target the face, not a hardcoded percentage

Both `Stage.tsx` and `ZoomVideo.tsx` default `origin` to a fixed string (`"50% 35%"` /
`"50% 40%"`) when no zoom is active. Don't leave picked zooms on that default: compute
`origin` from `layout.json`'s `face_zone` (or `cam_rect`, for a `both`-run zoom on the
webcam card) so the punch actually centers on the face:

```
origin_x_pct = ((face_zone.x + face_zone.w / 2) - crop.x) / crop.w * 100
origin_y_pct = ((face_zone.y + face_zone.h / 2) - crop.y) / crop.h * 100
```

`crop` is the active run's crop rect from `references/layout-and-reframe.md` (the box that
`CropVideo` renders into `w`x`h`). `face_zone` and `crop` are both in source pixels, so
subtracting `crop.x`/`crop.y` re-bases the face position into the crop's own coordinate
space before converting to a percentage. Clamp the result to roughly 15-85% on both axes so
`transformOrigin` never sits at the very edge of the box, which makes the zoom pan look
like it's tearing toward the frame boundary.

## Transform order gotcha

The shipped `ZoomVideo.tsx`/`Stage.tsx` don't pan at all. They achieve framing purely via
`transformOrigin` + `scale`, no separate `translateX`. That works because the crop rect is
already centered on the subject; scaling from an origin near the face is enough.

If a zoom variant needs an explicit pan on top of scale (the `remotion-talking-head`
hero-zoom technique, panning the subject to one side to make room for on-screen text), the
order matters:

```ts
transform: `translateX(${panX}px) scale(${scale})`
// translateX FIRST. Translation is in screen pixels, not scaled pixels.
```

Write `scale(${scale}) translateX(${panX}px)` instead and the translation gets amplified by
the scale factor: the subject flies off-screen. This only applies if you introduce a
`panX`; plain origin-based zooms don't need it.

**Wrapper requirements**, both from production: `overflow: hidden` and
`willChange: "transform"`. `ZoomVideo.tsx`'s own outer `<AbsoluteFill>` doesn't need an
explicit `overflow: hidden` because it already fills the render frame edge-to-edge (nothing
scales past a boundary that matters). But the moment a zoom layer sits inside a rounded,
bordered card, Stage.tsx's content/cam cards, `borderRadius: 28`, that card's own wrapper
needs `overflow: hidden`, or the scaled-up video bleeds past the rounded corners.

## Selection algorithm (`scripts/zoom_picker.py`)

The script scores mechanically. You review its output against the transcript's actual
meaning before anything gets used. The script cannot tell a genuinely emphasized moment
from a word that happens to match a pattern. Prune false positives; don't ship the raw
list.

**Scoring:**

| Signal | Weight |
|---|---|
| Numbers, stats, `%`, `$`, "million/billion/times/x" | HIGH |
| Reveal/contrast markers: "but", "actually", "turns out", "here's the thing", "nobody", "the truth is", "secret" | MEDIUM-HIGH |
| Short clause immediately before a pause > 0.6s (punchline proxy) | MEDIUM |
| Proper nouns, tickers, product names | MODERATE |

**Selection:**
1. Greedy pick by score, highest first.
2. Enforce 8-12s minimum spacing between accepted anchors: reject a lower-scoring
   candidate that falls inside another accepted anchor's spacing window, even if its raw
   score is decent. Rhythmic, evenly-spaced zooms are explicitly banned, but a hard minimum
   gap stops the video from feeling like it's zooming every other sentence.
3. Coverage pass: after greedy selection, scan for any gap longer than 20s with no
   accepted zoom. Fill it with the best-scoring candidate in that gap even if it's below
   the acceptance threshold used elsewhere. A long zoom-less stretch reads as flat, and a
   modest zoom beats none.
4. Drop every candidate whose word falls inside a `screenshare` layout run (per the hard
   rule above) before the spacing/coverage passes run, not after. A dropped screenshare
   candidate shouldn't consume a spacing slot that a valid candidate could've used.

Every zoom anchors to an exact word's `start`/`end` from the transcript (`transcript.repaired.json` when it exists, else `transcript.json`), never an
eyeballed timestamp.

**Output** `edit/zooms.json`:

```json
[
  {
    "word": "million",
    "phrase": "we did three million in volume",
    "t_word_start": 42.18,
    "t_word_end": 42.55,
    "frame_in": 1012,
    "frame_peak_start": 1042,
    "frame_peak_end": 1102,
    "frame_out": 1132,
    "scale": 1.22,
    "origin": "38% 41%",
    "reason": "stat-high: number plus implied scale claim",
    "score": 0.91
  }
]
```

`frame_in` to `frame_peak_start` is the ~1s ramp, `frame_peak_start` to `frame_peak_end` is
the ~2s hold (no event, see above), `frame_peak_end` to `frame_out` is the ~1s release.
`scale` is the picked hero/ambient value for this anchor; `origin` is computed per the
face-zone formula above, not left at a default.

## Agent review, mandatory

Before any zoom in `edit/zooms.json` reaches the comp:
1. Read the phrase in context from `transcript.md`: does the word actually land on
   something emphasized, or did it just match a keyword pattern in a throwaway clause?
2. Confirm it isn't inside a `screenshare` run (the script should have dropped these
   already, verify it did).
3. Confirm spacing actually holds once your prunes are applied. Removing a false positive
   can leave its neighbors closer together than the 8-12s minimum; re-run the spacing check
   after pruning, don't assume the script's pass survives your edits.
