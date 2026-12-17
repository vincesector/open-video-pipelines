# Production Workflow

Use this reference for an actual animation job.

## 1. Intake and evidence

Resolve or infer only what materially changes the result:

- action and emotional/physical intent
- duration and whether it loops
- canvas size, aspect ratio, display frame rate, and delivery codec
- art medium, palette, background, and degree of intentional line/texture variation
- supplied motion, character, prop, environment, or style references
- whether the user needs every display frame or only every unique drawing as PNG

For a motion-reference video, run:

```bash
python3 scripts/analyze_reference.py /absolute/reference.mp4 --output-dir /absolute/project/analysis
```

Study the native-frame contact sheets before choosing keys. Record what to borrow—timing, staging, path, pose logic, camera—and what must remain original.

## 2. Recommended project layout

```text
project/
├── source/
├── analysis/
│   ├── probe.json
│   ├── reference-frames/
│   └── contact-sheets/
├── preproduction/
│   ├── brief.md
│   ├── style-bible.md
│   ├── motion-plan.md
│   └── exposure-sheet.csv
├── assets/
│   ├── anchors/
│   ├── keys/
│   ├── breakdowns/
│   ├── inbetweens/
│   └── layers/
├── frames/
├── qa/
└── renders/
```

Adapt the layout when the job is tiny, but retain the distinction between sources, anchors, production frames, QA, and renders.

## 3. Motion plan

Write one row per beat:

| Beat | Start/end | Intention | Key pose | Breakdown/mechanics | Arc/contact | Exposure idea |
| --- | --- | --- | --- | --- | --- | --- |
| Anticipation | 00:00–00:10 | store energy | compressed extreme | leading part reverses | hand fixed to prop | hold, then twos |

For each beat, answer:

- What changes in the silhouette?
- Which mass leads and which follows?
- Where is force applied?
- What is the path of action?
- What must stay planted?
- Where is the viewer supposed to look?
- Is the transition best explained by a normal inbetween, a breakdown, a smear, a substitution, or a hold?

## 4. Pose-to-pose blocking

Draw or generate only the storytelling poses first:

1. keys/extremes that define the action or change of intent
2. breakdowns that explain the mechanics between keys
3. contact, impact, recoil, overshoot, and settle poses where applicable

Play them stepped. If the action does not read, change poses or timing. Do not hide weak blocking with extra drawings.

A breakdown is not automatically the mathematical midpoint. It can favor a key, bend an arc, shift weight, introduce overlap, change the leading part, distort through a fast motion, or clarify an occlusion.

## 5. Timing and exposure

Use an exposure sheet with at least:

```csv
display_frame,drawing_id,layer,class,hold_frames,source_or_prompt,notes
1,A001,character,key,4,anchor-front,anticipation hold
5,A002,character,breakdown,2,key-A-to-B,thumb leads
7,A003,character,key,1,release-key,fast accent on one
```

Terminology:

- **Display fps:** encoded video frames per second.
- **Drawing rate:** unique drawings per second.
- **On ones/twos/threes:** one drawing held for one/two/three display frames.
- **Mixed exposure:** different holds within one shot or different cadence by layer.

At 24 fps, twos yield 12 drawings per second and threes yield 8. At 30 fps, strict twos yield 15; 12 drawings per second requires alternating two- and three-frame holds. Prefer an explicit x-sheet when cadence does not divide the display rate cleanly.

Spacing controls:

- even spacing: mechanical or constant-rate travel
- small gaps leaving the first key, then larger gaps: slow-out/acceleration
- large gaps followed by smaller gaps into the second key: slow-in/deceleration
- favoring: clusters drawings near one pose to make the other transition feel sharp
- skipped midpoint or smear: fast accent, used only when the silhouette still reads in playback

## 6. Inbetweening and cleanup

Fill the largest informational gaps first, then recurse. For each new drawing:

1. compare the previous and following approved drawings
2. place the primary mass on its planned arc
3. preserve construction volumes and perspective
4. resolve the lead/follow relationship
5. preserve planted contacts and object handoffs
6. flip adjacent frames in both directions; onion skin is support, not the only test

Tie down rough construction before cosmetic cleanup. Cleanup must preserve the energy and asymmetry of the rough while restoring model, readable contours, and stable details.

## 7. Compositing and line boil

Separate layers when elements need different timing: character parts, prop, shadow, effects, foreground, and background. Rigid translation/rotation/scale is acceptable when it preserves the intended drawing language; deformation requires actual drawings.

For deliberate line boil:

- keep underlying landmarks and bounding mass stable
- vary local contour or texture slightly, not the entire object indiscriminately
- use deterministic variation so rerenders are reproducible
- exclude planted contacts, critical facial features, and sharp prop alignments from jitter
- inspect the held pose in motion; if it appears to breathe, melt, or slide, reduce the variation

## 8. QA

Run structural validation:

```bash
python3 scripts/validate_sequence.py /absolute/project/frames --output-dir /absolute/project/qa
```

Then inspect:

- all keys and breakdowns in one sheet
- every drawing for short shots, or dense contact sheets for longer shots
- 1 fps overview for composition drift
- 4–6 fps sweep for silhouette and model drift
- adjacent A/B flipping around contacts, occlusion changes, and fast actions
- the first, middle, and last PNG at full resolution
- the encoded MP4 from beginning to end at normal speed and frame-stepped

Check five dimensions separately:

1. **Motion:** timing, spacing, arcs, weight, continuity.
2. **Model:** anatomy, volume, perspective, identity, prop geometry.
3. **Graphic:** silhouette, focal hierarchy, line/color consistency, background stability.
4. **Technical:** numbering, dimensions, alpha/color mode, frame rate, duration, codec, missing/corrupt files.
5. **Intent:** requested action, mood, style, loop/audio, and delivery requirements.

Duplicates are not automatically failures: they may be planned holds. A duplicate run becomes suspicious only when the exposure sheet does not account for it.

## 9. Encode and verify

For one file per unique drawing at a fixed drawing rate:

```bash
python3 scripts/encode_sequence.py /absolute/project/frames /absolute/project/renders/final.mp4 \
  --drawing-fps 12 --display-fps 24
```

If the PNG directory already contains every display frame, set both rates to the delivery rate. After encoding, use `ffprobe` to verify duration, resolution, frame rate, codec, and audio presence. Never infer these from command arguments alone.
