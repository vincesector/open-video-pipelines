# When does each effect fire?

The rulebook the planner implements. Every rule here exists as code in
`src/pipeline/plan.ts` — this document is the reasoning, that file is the
authority.

---

## 1. The core idea

A talking-head video is a sequence of **beats** (roughly, sentences). Each beat
has a *job*. The job determines the device. Nothing else does — not "it has been
a while since something moved", not "this bit feels flat".

**Where the restraint actually lives.** The intuitive answer is wrong, and I got
it wrong first time. The reference is *not* sparse — it fires **3.5 to 3.8
graphic entries per 10 seconds** and something is on screen most of the time.
What it does is **hold**. Every block runs: enter (0.3–0.6s) → build (0.5–2.1s)
→ **hold dead still for 2–8s** → exit (0.23s) → a **0.14–0.25s gap of clean
frame**. Motion occupies only about 35% of the runtime.

So the discipline is in motion, not in presence. Fire freely; then freeze.

## 2. Beat → device

| Beat is doing | Device | Why |
|---|---|---|
| Naming a product or company for the first time | **NeonPill** | The name is the payload. A pill makes it an object. |
| Stating a number with data behind it | **NeonPanel** + chart | Numbers want a frame and an axis. |
| Stating a number with nothing behind it | **NeonPill** | Do not fake a chart. |
| Listing 2-4 things | **SatelliteChips** | One chip per item, staggered — the list assembles itself. |
| Describing a UI action or process | **PerspectiveCard** | Show the actual screen. |
| Making a claim you cannot prove visually | **NeonPill** or nothing | Text-as-object, or trust the caption. |
| Landing a punchline | **punch-in only** | Camera, no new graphic. The face is the graphic. |
| Connective tissue ("so", "but here's the thing") | **nothing** | This is where the frame breathes. |
| CTA | **NeonPill** or nothing | |

## 3. The penalties (this is the actual work)

Affinity alone produces a video where something happens on every line, which
looks frantic. Four multipliers pull it back:

**Asset gate.** `PerspectiveCard` scores zero without a recording or screenshot.
`NeonPanel` drops to 0.35 without chart data or an image. A device you cannot
actually build should never win.

**Length gate.** A panel needs ≥2.4s, a card ≥2.6s, chips ≥1.8s, a pill ≥1.4s.
A device that has not finished animating in before it animates out is worse than
no device.

**Novelty.** `clamp(secondsSinceSameDevice / 12, 0.25, 1)`. The reference never
fires the same device twice in a row. Two panels back to back is the single most
common tell of an automated edit, so this penalty is deliberately harsh: inside
12s a repeat must be much stronger than the alternatives, and inside ~3s it
effectively cannot win.

**Cooldown.** 0.6s of clean frame between graphics. Small on purpose — the
measured inter-block gap is only 0.14–0.25s — but it must be non-zero, because
those gaps are what make the next card land.

**Density cap.** No more than 4 graphic entries in any rolling 10s window.

**Pace fit.** Above ~4.2 words/second the delivery is too fast to read a graphic;
score drops to 0.6. Fast lines get captions and camera, nothing else.

Then: **threshold**. Default 0.55. Below it, the beat plays clean. Raise the
threshold for a calmer edit — that single number is the main tuning knob.

Finally: **clean-frame floor**. Default 15%, matching the source. The planner
re-plans in a loop, cutting the weakest graphic each pass, until enough runtime
has no device on screen. Occupancy is measured by each device's *hold*, not by
the beat length — otherwise the cheapest way to satisfy the floor is always to
cut the longest beat, which is usually the one that most deserved a graphic.

Raise it for a calmer edit, but do not raise it expecting to match the source.

## 4. Focus: blur, dim, and depth

Blur is not decoration. It is an attention instruction, and it must always say
the same thing: **the sharp thing is the thing you should be reading.**

| While this is on screen | Background blur | Background dim | Subject blur |
|---|---|---|---|
| nothing | 0 | 0 | 0 |
| NeonPill / chips | 4px | 0.22 | 0 |
| NeonPanel | 9px | 0.40 | 0 |
| PerspectiveCard | 14px | 0.52 | 2.5px |
| punch-in | 18px | 0.10 | 0 |

Ramps are 12 frames in, 14 frames out — slower out than in, so the room comes
back gently instead of snapping. The one exception is the measured "blur punch":
its defocus ramps in over 8 frames and **out over 5**, deliberately snappier on
the way out.

**The blur punch appears once in 62 seconds.** It is a signature moment reserved
for the hook line, not a habit. If your plan fires more than one or two per
video, the threshold is too low.

Rules behind that table:

- **Blur scales with how much reading the graphic demands.** A three-word pill
  needs almost no help. A screen recording full of small UI needs the room gone.
- **Never blur without dimming.** A blurred but still-bright background is
  *more* distracting than a sharp one — blur spreads the highlights out.
- **Only blur the subject when the graphic is genuinely the subject of the
  shot.** Softening the person is a strong move and it gets weaker every time
  you use it. Reserve it for full screen-recording moments.
- **Never blur background and subject at once** unless the graphic is the entire
  point of the shot, and then only briefly. Blur both and the shot has no anchor.
- **The camera and the blur move together.** A punch-in with no focus change
  reads as a zoom; a punch-in with a focus change reads as a decision.

## 5. Does anything go *behind* the subject?

Putting a graphic behind the person requires a matte, and a matte is the single
most expensive thing in this pipeline. So the rule is: **default to in front.**

Go behind only when all three hold:
1. The graphic would otherwise cover the face.
2. It stays on screen ≥2s (a matte flaw is invisible for 10 frames, obvious for 60).
3. The subject is fairly still through the shot.

When you do need one, `DepthStack` takes a `subject` layer — an alpha cut-out
rendered on top of the HUD. Generate it with the shared Robust Video Matting engine,
`skills/dynamic-edit/template/scripts/matte_frames.py` (RVM on the Mac GPU, ~16-20 fps,
RGBA PNG sequence; measured on a local GPU).
The old advice (backgroundremover u2net, letterbox to square) is retired.

## 6. Placement

- Graphics alternate sides beat to beat. Two consecutive graphics in the same
  corner reads as a static layout.
- Nothing lands on the face. Side placements anchor by centre, not by edge.
- Vertical band: HUD elements live in the top 45% of the frame, captions at 63%.
  The gap between them is the subject's head — keep it empty.

## 7. Tuning cheatsheet

| You want | Change |
|---|---|
| A calmer edit | `threshold` 0.55 → 0.7 |
| More graphics | `cleanFloor` 0.4 → 0.25, `maxPerWindow` 2 → 3 |
| Less repetition | widen the novelty divisor (14 → 20) |
| Punchier | `cooldown` 2.5 → 3.5 and raise device holds |
