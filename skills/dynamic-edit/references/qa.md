# QA gates

Run all of these before showing the user anything. A contact sheet alone is not QA:
a 15-frame matte dropout is invisible at 1fps sampling and glaring in playback.

Two failures that a sampled sweep missed are automated below.

---

## 1. Matte integrity, if any roto segment exists

Runs on the PNG sequence before rendering. Catches dropouts at their source.

```python
import numpy as np, glob
from PIL import Image
cov = np.array([(np.array(Image.open(f))[:, :, 3] > 128).mean()
                for f in sorted(glob.glob('public/cut/frame_*.png'))])
print(f"dead={(cov < 0.05).sum()}  min={cov.min()*100:.2f}%  "
      f"worst_jump={np.abs(np.diff(cov)).max()*100:.2f}pts")
```

| Metric | Pass |
|---|---|
| `dead` | must be **0** |
| `min` coverage | > 25% of mean |
| `worst_jump` | < 8 points |

`matte_frames.py` also prints `low_coverage=`: frames whose mask is under 25% of the
window's best. Nothing is patched (RVM streams), so any non-zero count means look at
those frames. Also look at the first frame after every cut in `cuts.json`: RVM's state
is reset there. Add one visual check: composite a gesture frame over orange and look
at the hands and the curls.

## 2. Occlusion, if anything is sandwiched

The sandwiched graphic should never be fully visible. Count its pixels per frame;
a matte dropout shows up as a spike because the whole shape becomes visible.

```python
mask = (g > 150) & (r < 140) & (b > 90) & (b < 220) & (g - r > 60)  # tune to the graphic
per = mask.reshape(n, -1).sum(axis=1)
spikes = np.where(per > np.median(per) * 1.35)[0]
```

Pass: **zero spikes**.

## 3. Edge safety, if any reframe exists

Do not eyeball this. Dark footage corners produce false positives against a dark
comp background. Re-render over magenta and count.

```bash
# temporarily set the comp background to #ff00ff, render, then:
mag = (r > 170) & (b > 170) & (g < 90)
```

Pass: **zero magenta pixels on every frame.**

## 4. Base framing untouched

Pick a frame with no active event. Diff it against the same frame of the source.

Pass: mean absolute difference < 4.

## 5. Motion floor

No frame may be static. Frame-to-frame RMSE across the whole render must be
non-zero everywhere. A parked frame reads as a stall.

`render_and_qa.sh` runs `scripts/qa/dead_frames.py` automatically and writes
`qa_frames/dead_frames.json`. This is talking-head footage, so ignore the
still%/FAIL line, a person speaking is never truly still: read the hold list
instead. A hold over 0.6s there is a frozen matte, a stuck overlay, or a punch
that parked, exactly what this gate exists to catch. FAIL is a flag to go
check those timestamps, not a reason to re-render.

## 6. Text and caption sweep

Extract at 4-5fps, not 1fps, and look at **mid-animation** frames.

- Text fully inside the safe area
- Readable over whatever sits behind it at every sampled frame, including the
  brightest one
- No twitch: fixed-width containers, `tabular-nums`
- Caption never sits over the face
- Caption stays glued to the head through every punch and reframe
- No em dashes anywhere on screen

## 6b. First-time-viewer read-through

Read every scene as a first-time scroller with zero context. Everything on screen must be understandable:
unless a term is basic, state it explicitly (what a number is, versus what, for whom) and never imply it.

- Budget per scene: one headline of at most about 8 words plus at most one short sub-line, chart labels
  of 1-3 words; anything longer moves to the caption or another scene. Never text blocks.
- Each scene carries one idea: at most one hero number plus one short plain-language line. Cut sub-labels,
  footnotes and legends, and spread multi-beat stories across more scenes (a single strong stat may be
  one scene). Simple is not empty: every scene still needs a visual that shows the idea with real motion,
  and less text must not become cryptic.
- The hero number lands right away and holds longest; build-ups are fast.
- A zoom is one continuous scale and translate of the same layer, not a wipe to an enlarged copy, with no
  breathing in and out between targets.
- Avoid flat clip-art heroes: animate data over a cinematic backdrop with real logos small.

## 7. If a 2.5D scene or generated animation is present

Use the project's motion blueprint checklist if it has one, plus the rules below.

The one that bites most: an object grows as the camera pushes in and eats the 2D
headline. Check projected bounds at the **end** of a push, where they are largest,
not at rest.

Depth staging craft for 2.5D cutout scenes:

- Far props keep their colour and lose contrast; do not tint them toward the background.
- Never certify occlusion from bounding-box math. Render and look.
- Measure every generated asset's real aspect ratio instead of trusting the spec.
- Bake blur into far textures instead of using runtime depth of field.
- Give each prop its own idle frequency (not just phase) so neighbours do not sway as one wave. Build
  each axis of idle motion from two incommensurate sinusoids, and make sure every axis completes at
  least 40 percent of a cycle inside the shortest beat.
- Scale motion amplitude by parallax so far things move less. Scatter props across height and depth,
  not on one line.

Production rules for animated graphics and reels:

- Nothing may sit static: every element needs perceptible continuous motion (an idle wiggle of
  about 1.5-2.5 degrees or 6-12 px is enough) and the background carries texture-level motion only.
- Animated text stays inside its asset across the whole animation and sits on a high-contrast region
  (use a scrim if the asset is busy).
- Emphasis boxes, underlines and circles are sized to their target: no clipped letters, the underline
  matches the word width.
- QA the mid-animation frames at a frame sweep, not only the first and last.
- Standalone objects and characters are generated or photographic images, not code-drawn icons; code
  stays for text, charts, tables and flat documents.
- No hard black cover-and-swap between scenes: use a physical push, a torn or halftone wipe, or a whip-pan.
- Every vertical reel gets a grid-safe cover built with the reel.
- For 3D or animation of anything that exists in the real world (a product, a hand, a person walking),
  collect a real-world reference pack (photos, footage frames, spec drawings, a 3D model) before
  building, and have a fresh reviewer who did not build it judge rendered stills against those refs.
  Block only on shape and proportion errors, broken anatomy, broken transitions, frozen shots and
  unreadable text; treat surface realism as minor, since the bar is premium CG, not photoreal.

## 8. Sound (every render with an SFX layer)

```bash
python3 scripts/audio/soundkit/soundkit.py audit renders/final.mp4
```

Must PASS: integrated -14 +-1 LUFS, true peak under -1.5 dBTP, no click-like discontinuities, no clipped
runs. The sync-to-cuts line from earshot is informational on a talking head. A FAIL is fixed before the
file is shown. SFX come from the sound kit at the default level (SKILL.md, Sound design); no
music unless the user asked for it, and then one constant low level with no ducking.

## 9. Fresh critic (last, after 1-8 pass)

Skill `critic-loop` (`skills/critic-loop/SKILL.md` in this repo). The builder never grades its own edit.

- The critic gets stills at every landing and 5 fps sheets of every animated beat, the bar (the last
  three shipped edits), the rules below, and a do-not-fault list (the user's approved plan: effect choices,
  timings they set, their framing). Never the plan's reasoning or the build chat.
- Extra checks for this pipeline:
  - frozen time at most 0.3 s inside full-screen scenes and kinetic captions:
    `scripts/qa/dead_frames.py renders/final.mp4 --start S --end E --max-hold 0.3` per scene range
    (not over the talking head);
  - hero words and captions at 4.5:1 contrast against the brightest frame behind them;
  - hero text contrast 4.5:1, measured on the rendered landing frame: sample the pixels just outside the
    letters in that frame, take the WCAG ratio against the text colour, and fix `bigWord.color` or the shadow
    if it is below 4.5:1 (the `auto` colour is picked from the source frame, so this confirms it after the
    punch, blur and grade);
  - scene cuts on the beat when there is music (`scripts/qa/beat_grid.py`).
- Cap: 2 rounds for an insert or short, 5 for a long-form opener or a new look. A beat still weak after
  two critics gets cut or simplified, not polished again.
- Report the verdict with the open faults. If no critic said YES, that is the first line to the user.

---

## Reporting

State what passed with its number, not "QA passed". If a gate failed and was not
fixed, say so plainly and say why. Never present a render whose matte checks were
not run.
