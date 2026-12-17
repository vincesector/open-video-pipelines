# Edit plan format

The plan is the approval gate. It is cheap to change and expensive to skip.

`remotion/plan.json` sits inside the Remotion project and is imported by the root
composition, so approving a plan and rendering are the same artifact.

## Schema

```jsonc
{
  "source": "raw.mp4",
  "fps": 30,
  "width": 1920,
  "height": 1080,
  "durationInFrames": 1800,

  // Measured at inventory time. Every reframe is checked against this.
  "zoomHeadroom": 1.33,

  // From detect_cuts.py. Required for multi-angle footage; without it the
  // tracker smears the anchor across every shot change.
  "cuts": [200, 1165, 1557],

  "captions": {
    "mode": "fixed",              // "fixed" | "head"
    "pairing": "brand",
    "position": 0.82              // normalized y, fixed mode only
  },

  // Optional. Static grain and vignette over the whole video, 0 to 1 opacities.
  "finish": {"grain": 0.12, "vignette": 0.35},

  "events": [
    {
      "type": "punch",
      "at": 142,                  // LANDING frame, not the start
      "hold": 60,
      "preset": "standard",       // micro | standard | hard | cut
      "reason": "lands on '1.48x'"
    },
    {
      "type": "reframe",
      "at": 300,
      "hold": 120,
      "subjectSide": "left",      // graphics go on the other side
      "scale": null,              // null = computed minimum + margin
      "cards": [
        {"label": "SCALE NEEDED", "value": "1.21x"}
      ],
      "reason": "three numbers to hold while the speaker explains the cost"
    },
    {
      "type": "roto",
      "from": 0,
      "to": 180,
      "reason": "opener"
    },
    {
      "type": "bigWord",
      "at": 96,
      "hold": 40,
      "text": "BROKEN",
      "color": "auto",             // optional: "auto" (default) | "#rrggbb". See "Hero word colour" below
      "width": 0.88,               // optional: fraction of frame width the longest line may fill (default: the layout's limit)
      "outline": 0.028,            // optional: opaque base-colour outline, fraction of the font size, for a background the fill does not hold on
      "vignette": 0.5,             // optional: soft base-colour vignette behind the word, peak opacity 0 to 1; it fades out past the letters, so it is never a bar
      "inFrames": 14,              // optional: frames the word takes to arrive (ending on "at") and to leave; default 9 and 12.
      "outFrames": 18,             //   over a headroom move, give it that move's frames so it rides in and out with the picture
      "reason": "said here; inside the opener roto range"
    },
    {
      "type": "headroom",         // the head sits against the top edge and a hero word or hook needs room above it
      "at": 96,                    // frame the move completes on; 0 opens the clip already in place
      "hold": 40,
      "shift": 0.17,               // the picture slides down by this fraction of frame height; the band it opens is filled with the picture's own backdrop
      "trim": 0.019,               // optional: rows at the very top of the picture the fill covers and the mirror starts below (a screen bezel, a dark lens edge). Default 0
      "band": 0.06,                // optional: the strip below the trim that is mirrored into the opening (backdrop only, no hair). Default: the room above the hair, from the head track
      "blur": 6,                   // optional: blur of the fill away from the join, px (default 6)
      "inFrames": 14,              // optional: frames the move in takes, ending on "at" (default 14; 30 or more reads as a slow tilt). "outFrames" likewise (default 18)
      "reason": "room for the hero word; the source frames his head at the top edge"
    },
    {
      "type": "scene",            // full-screen R3F depth, subject leaves. OPT-IN: only when the user asked
      "from": 900,
      "to": 975,
      "comp": "depth",            // the only registered comp today
      "transition": "fadeblur",   // "fadeblur" (default) | "fade". The zigzag shutter is banned. A scene whose "to" is the last frame of the
                                  //   video (an end card) has no out transition: it holds to the end instead of fading back to the footage
      "transitionFrames": 10,
      "props": {                  // full shape in SKILL.md, "Full-screen R3F depth scene"
        "bg": "#0B0E12",
        "layers": [{"src": "scene1/vault.png", "pos": [1.6, -0.5, -4], "w": 5.2, "h": 5.2}],
        "camera": {"stops": [
          {"at": 0, "pos": [-0.9, 0.2, 9.6], "look": [0, -0.2, -2]},
          {"at": 1, "pos": [0.9, -0.1, 8.2], "look": [0, -0.2, -2]}
        ]}
      },
      "reason": "four numbers compared; showing beats saying"
    },
    {
      "type": "fx",               // an in-scene graphic from scenes/fx/registry.ts (the registry ships empty; add yours)
      "comp": "myCard",           // key in FX
      "layer": "front",           // "front": above the matte | "behind": between the video and the matte (needs a roto window over [from, to])
      "from": 1100,
      "to": 1190,
      "props": {"shown": 1120},   // handed to the component; word START frames by convention
      "sfx": {"shown": "card_in", "_in": null},  // optional, read by add_sfx.py: a sound at props[key] - 3 frames; "_in" and "_out" are the edges (from + 4, to - 4)
      "reason": "the name is said here and is hard to hold by ear"
    }
  ]
}
```

## The `reason` field is the point

Every event carries a `reason`, and it must cite the script, not the effect.

- Good: `"lands on 'which is trash'"`, `"three numbers to hold while the speaker explains the cost"`, `"the turn in the story, he names the company here"`
- Bad: `"opener"`, `"adds dynamism"`, `"big moment"`, `"pizzazz"`

If an event cannot be justified by something in the transcript, delete it rather
than reword it. A plan where one effect class is absent entirely is normal.

## Validation before showing the user

Run these and put the results in the summary. Do not silently fix anything.

### Hero word colour

`bigWord.color` is optional and defaults to `"auto"`. `plan_common.py` resolves it when it writes the plan,
so the renderer only ever reads a concrete colour:

1. Sample the mean colour of the source frame (`raw.mp4`) at the landing, inside the word's box (the widest
   the word may be, `widthLimit` of the frame, by the stack height, centred and nudged by `y`).
2. Pick the brand `text` or brand `base` colour, whichever has the higher WCAG contrast against that mean.
3. If neither reaches 4.5:1, the plan also gets `"shadow": true` and the renderer adds the template's soft
   text shadow (`shape.shadow.kinetic_text`).

A dark background keeps the default (brand `text`), so the default look does not change. Pass a hex string to
override; an explicit colour skips the check, so measure it (qa.md, hero text contrast).

### Headroom: room above a head framed at the top edge

`headroom` slides the whole picture down and fills the band it opens with the picture's own backdrop, never a
flat bar: the top `band` of the same video frame is mirrored about the picture's top edge and stretched to the
height of the opening, sharp at the join and blurred away from it. It is the same frame, so it moves with the
picture, and a mirror is continuous at the join, so there is no seam to find. `band` must hold backdrop only;
the default takes the room above the hair from the head track, and a wrong value shows as a second crown above
the head, so check a still. A hard horizontal edge in the top rows of the frame (a screen bezel, a shelf, a
dark lens edge) would sit doubled at the join as a bar: measure how many rows it takes (row luma on a raw
frame) and set `trim` to cover them, and the mirror then starts below it.

A hero word that uses the opening sits inside the scene, not on a title bar:

- Set it low enough that the head covers 25 to 40% of its height, so the matte cuts into the letters, and every
  letter is still identifiable.
- Keep its top edge below the platform UI band, about 12% of frame height.
- Contrast comes from `outline` plus `vignette`, both in the brand base colour. Measure each letter on a still
  (qa.md, hero text contrast).
- Give the word the move's `at`, `hold`, `inFrames` and `outFrames`. It then rides in with the picture, lands as
  the move completes on the spoken word, and leaves on the frames of the move back, so the opening is never empty.

| Check | Rule |
|---|---|
| Roto budget | sum of `roto` ranges <= 15s default. Warn >30s. Refuse >60s |
| bigWord inside roto | every `bigWord` must sit inside a `roto` range |
| bigWord count | max 1 per video |
| Punch spacing | no two `punch` landings within 60 frames |
| Punch density | at most one per 4s across the whole timeline |
| Reframe cost | computed min scale <= `zoomHeadroom`, else flag the upscale % |
| Reframe orientation | no `reframe` when `width < height` |
| Dead air | no gap >12s between events |
| Overlap | `reframe` and `punch` must not overlap |
| Screen-share | no `punch` or `reframe` over screen-recording sections |
| **Spans a cut** | no `punch`, `reframe` or `bigWord` may cross a shot boundary. A move that starts in one angle and lands in another is nonsense |
| **Lands on a cut** | no `punch` landing within 4 frames of a boundary. The cut already provides the visual jolt; a punch on top reads as a glitch |
| **Roto across cuts** | allowed, but each shot mattes separately and framing changes, so check the sandwich still reads in every shot it spans |
| **Scene opt-in** | `scene` events only when the user asked for a full-screen segment on this video. Max 2. Never to fill density |
| **Scene overlap** | no `punch`, `reframe`, `headroom`, `bigWord` or `roto` inside a `scene` window. The subject is not on screen, so a punch is invisible and a roto is wasted matting |

## What to show the user

A table, not the JSON. One row per event:

```
  0:00-0:06   ROTO      opener
  0:03.2      BIGWORD   "BROKEN"        said here
  0:04.7      PUNCH     hard            lands on "never"
  0:10.0      REFRAME   subject left    three numbers to hold
  0:30.0-0:32.5  SCENE  depth, fadeblur  four numbers compared
  ...

  Roto budget:  6.0s of 68s  (matting ~15 s)
  Punch-ins:    9
  Reframes:     2  (max scale 1.26x, within 1.33x headroom)
  Longest gap:  9.4s
```

Then wait.
