# The pipeline

Raw footage in, finished edit out. Agnostic: nothing here is specific to a brand,
a topic, or a video.

```
  footage.mp4 ─┬─> whisper (word timings) ──> buildBeats() ──> tagBeat()
               │                                                   │
               ├─> asset manifest (recordings, shots, chart data)   │
               │                        │                          │
               │                        └──────> planBeats() <──────┘
               │                                     │
               ├─> [optional] matte pass ──────┐     │  labels (LLM)
               │                               │     │      │
               └──────────────> AutoScene <────┴─────┴──────┘
                                    │
                                 render
```

---

## Step 0 — Shoot for it

The style is nearly impossible to fake in post, and nearly free if the plate is
right. Four requirements:

1. **Lock the camera.** No gimbal, no reframe, no cuts. All four reference videos
   are single unbroken takes.
2. **Dark background with practical lights.** Navy or near-black wall, a warm
   lamp or LED strip in frame. The glows need somewhere to spill.
3. **Fast lens.** The background bokeh is optical, not post. Do not fake it.
4. **Frame with a billboard zone.** Subject chest-up, head top at ~28% of frame
   height, leaving the top ~40% empty. Every graphic lives there. Nothing ever
   crosses the face.

Also capture, separately: **screen recordings with a visible moving cursor**.
Not screenshots. The cursor hovering a chart and a tooltip advancing is doing
more for perceived production value than any of the motion code.

---

## Step 1 — Transcribe

Word-level timings. Everything downstream is driven by them; there is no music
grid and nothing is beat-synced.

```bash
mlx_whisper footage.mp4 --word-timestamps True --output-format json
```

Grep the transcript for brand names before rendering. Whisper reliably mangles
them, and a wrong brand name burned into a caption is a re-render.

---

## Step 2 — Beats and tags

```ts
import {buildBeats} from './src/pipeline/tag';
const beats = buildBeats(words, ['YourBrand', 'CompetitorName']);
```

Splits on sentence ends and gaps > 0.42s, capped at 16 words. Each beat gets
tags: `hook`, `stat`, `brand`, `list`, `demo`, `claim`, `emphasis`,
`connective`, `cta`.

The tagger is regex. It is deliberately dumb and inspectable. Swap in a model
call if you want nuance — the interface is `tagBeat(text, brands) => BeatTag[]`.

---

## Step 3 — Declare assets

```ts
const assets: Asset[] = [
  {id: 'rec-dashboard', kind: 'screenRecording', matches: ['dashboard', 'open the'], src: staticFile('rec1.mp4')},
  {id: 'shot-pricing',  kind: 'screenshot',      matches: ['pricing', 'fees'],       src: staticFile('pricing.png')},
  {id: 'volume',        kind: 'chartData',       matches: ['volume', 'transactions']},
];
```

`matches` are lowercase substrings tested against the beat text. **A media device
cannot win without a real `src`** — the planner gates it out rather than
rendering an empty box.

---

## Step 4 — Plan

```ts
const plan = planBeats(beats, assets, {
  threshold: 0.55,     // raise for a calmer edit
  cooldown: 0.6,       // seconds of clean frame between graphics
  maxPerWindow: 4,     // graphic entries per rolling 10s
  cleanFloor: 0.15,    // fraction of runtime with nothing on screen
});
```

Every decision is inspectable — each `PlannedBeat` carries a `why` string with
the affinity, novelty, cooldown and pace multipliers that produced it. Read the
plan before rendering; it is far cheaper than reading a render.

See `DECISION-RULES.md` for the reasoning behind the weights.

---

## Step 5 — Write the copy (do not skip this)

The planner decides **which device** fires. It should not decide **what words go
in it** — "first three words of the sentence" makes a poor panel title, and that
is the weakest part of the regex path.

Fill `PlannedBeat.labels` from a model:

> For each beat, given the device, write the label. `neonPill`: 2–4 words, the
> claim itself. `satelliteChips`: one noun phrase per item, max 3 words each.
> `neonPanel`: a 2–3 word title. Never a full sentence. Never punctuation.

`AutoScene` prefers `labels` over its own keyword extraction wherever present.

---

## Step 6 — Matte, only if you need it

Two of the four reference videos put graphics **behind** the subject. One does
not, and instead places them in an arc that misses her silhouette. The second
option is free; take it unless the composition genuinely needs occlusion.

Go behind only when all three hold:
1. The graphic would otherwise cover the face.
2. It stays on screen ≥ 2s. A matte flaw is invisible for 10 frames and obvious
   for 60.
3. The subject is fairly still through the shot.

```bash
# Robust Video Matting on the Mac GPU (the shared engine; any aspect ratio, no letterboxing).
# Needs the dynamic-edit venv: torch, torchvision, opencv-contrib-python.
PY=<venv>/bin/python
$PY <repo-root>/skills/dynamic-edit/template/scripts/matte_frames.py \
  plate.mp4 --out public/cut          # RGBA PNG sequence, frame_NNNNN.png
# optional: one ProRes 4444 file for <OffthreadVideo>
ffmpeg -framerate 30 -start_number 0 -i public/cut/frame_%05d.png -c:v prores_ks -profile:v 4444 \
  -pix_fmt yuva444p10le fg.mov
```

Add `--from-frame/--to-frame` for a window (then `-start_number <from>` on the ffmpeg line) and `--cuts cuts.json` for multi-angle
footage. One matte job at a time machine-wide (the script takes the lock itself).
**ffmpeg cannot write VP9 alpha**: use the PNG sequence or ProRes 4444. Pass the
result to `DepthStack` as `subject`.

---

## Step 7 — Render

```ts
<AutoScene
  plan={plan}
  beats={beats}
  assets={assets}
  accent={ACCENTS.accent}                // the brand being discussed
  plate={<OffthreadVideo src={staticFile('footage.mp4')} />}
  subject={matte ? <OffthreadVideo src={staticFile('fg.mov')} /> : undefined}
/>
```

```bash
pnpm exec remotion render src/index.ts AutoDemo out/final.mp4 --color-space=bt709
```

---

## Step 8 — QA before presenting

Non-negotiable, and it catches things a preview will not:

```bash
ffmpeg -i out/final.mp4 -vf "fps=1,scale=300:-1" out/qa/%03d.jpg
```

Look for, specifically:

- **Any element drifting while held.** Held graphics must be pixel-frozen. This
  is the most common way a rebuild of this style gives itself away.
- **Two identical devices back to back.** The planner penalises it; verify.
- **Empty containers** — a panel that won with no asset behind it.
- **Captions colliding with the subject's face**, or running to three lines.
- **Brand names mangled by whisper.**
- **Grain strobing** — if it shimmers frame to frame, something is generating
  turbulence per frame instead of using the baked tile.

---

## Re-skinning for a different video

Change one thing: the accent hex. It should be the brand being discussed. Every
glow, stroke, chip and label derives from it.

```ts
import {ACCENTS, makeTheme} from './src/kit';
const theme = makeTheme('#CFFE2A');
```

Everything else — devices, timings, type scale, blur values — is invariant
across all four reference videos and should not be touched per project.
