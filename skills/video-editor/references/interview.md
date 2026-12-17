# Interview, Phase 2

Ask this every run. Never skip it, never infer it from a previous project's
`edit/interview.json`, never assume "the user probably wants the same as last time."
A stale style setting silently corrupts every phase downstream, and it's cheap to
just ask.

## When

Immediately after Phase 1 (transcription) completes and passes its audit, and
before Phase 3 (scene breakdown) starts. Scene breakdown branches on the style
answer.

## The call

One single `AskUserQuestion` call, four questions, asked together. Do not split
this into multiple calls or multiple turns.

### Question 1, Edit style

> **Which edit style for this video?**

Options are NOT hardcoded to two. Read `styles/_registry.md` first and build the
option list from its table: every row is one selectable option, in the order
listed there. New style files that get added to the registry become new options
automatically; do not hand-write a style list here that can drift out of sync
with the registry.

At minimum, the registry currently defines:

- **Motion graphics**, Full Vox-style generated scenes. Many layered 2D assets
  moving in 3D space, parallax, occlusion, camera pushes. Can go fullscreen.
- **Animated overlays**, Simpler. Assets animate in and out on top of the
  existing footage while the speaker talks. Never fullscreen. Never covers the face.

Present each option with a one-line description pulled from the registry, not
just the name. The user picks by what it does, not by a label to memorize.

### Question 2, Captions

> **Add animated captions?**

- **Yes, animated word-by-word**, word-level timed captions from the transcript,
  TikTok-style active-word highlight.
- **No captions**

### Question 3, Output aspect

> **Output aspect ratio?**

- **Vertical 1080x1920**
- **Horizontal 1920x1080**

Note in the question context: input aspect may not match either option. Reframe
is handled automatically later by `references/layout-and-reframe.md`. The user is
only choosing the deliverable shape, not doing the reframe math.

### Question 4, Zooms

> **Add zooms on the talking head?**

- **Yes**, the skill auto-picks emphasis phrases from the transcript and does
  eased fast punch-ins, about 1s in and about 1s out. Talking-head footage only,
  never on screenshare.
- **No zooms**

## Before scripting a how-to video

Walk each step in the real UI first and mark which segments are exact screen-share and which are animation-only, because a step the UI cannot show breaks the recording.

## Handling "Other" / free text

If the user answers any question with free text instead of picking a listed option:

1. Record the literal free text in the corresponding field.
2. Interpret it against the pipeline's actual capabilities. Do not invent a
   feature that doesn't exist downstream.
3. Before Phase 3 starts, confirm your interpretation back to the user in one short
   line (not another full AskUserQuestion round unless the interpretation is
   genuinely ambiguous). Example: "Got it, treating 'overlays but can go fullscreen
   for b-roll moments' as animated-overlays with a fullscreen exception flagged in
   scene-plan.json." Then proceed.

Do not silently guess and move on. Do not silently discard the free text and
fall back to a default.

## Output

Write verbatim answers to `edit/interview.json`:

```json
{
  "style": "motion-graphics",
  "captions": true,
  "aspect": "1080x1920",
  "zooms": true,
  "asked_at": "2026-07-12T20:14:00Z"
}
```

Field notes:

- `style`: the registry key (e.g. `motion-graphics`, `animated-overlays`, or a
  new registry key), not the display label.
- `captions`: boolean. `true` = "Yes, animated word-by-word", `false` = "No captions".
- `aspect`: literal string `"1080x1920"` or `"1920x1080"`.
- `zooms`: boolean.
- `asked_at`: UTC ISO timestamp of when the interview was conducted.

If any answer came from free text, also add a `raw` object next to the field
holding the literal text the user typed, e.g. `"style_raw": "overlays but fullscreen for b-roll"`.
Don't drop the original wording once you've normalized it. Later phases or a
human reviewing `edit/interview.json` should be able to see what the user actually said.

## Downstream contract

Every later phase reads `edit/interview.json`. None of them re-ask. If you find
yourself about to call AskUserQuestion again for style/captions/aspect/zooms
after Phase 2 has already written this file in the current project run, stop:
read the file instead. The only exception is the free-text confirmation step
above, and even that's a plain message, not a fresh AskUserQuestion.
