# QA gates: loop mechanics and retry caps

Four gates, one after each of phases 4, 5, 6, 7. Every gate follows the same
shape: check against a concrete spec (not vibes), FLAG anything that fails, fix
within a capped number of retries, and if the cap is hit, stop looping and
escalate instead. A silent infinite retry is a worse failure than a flagged one.

## Gate 1: Scene briefs (after Phase 4)

Review each scene brief against that scene's intent in `edit/scene-plan.json`.
What "against intent" means depends on style:

- **Motion-graphics briefs** are concept images. Check:
  - Subject count matches the scene's asset list: nothing missing, nothing extra.
  - Every layer is legible at brief resolution: no layer buried or unreadable.
  - Text placement (if the brief includes on-image text) doesn't collide with a
    subject or get cut at the frame edge.
  - No dead frame regions: every quadrant of the frame is doing something.
  - The occlusion plan (what's meant to sit in front of / behind what) is
    visible in the composed brief, not just implied.

- **Overlay briefs are text**, not images. Check:
  - Every overlay has a purpose tied to a specific transcript beat: no overlay
    added just to fill time.
  - Placement avoids the face zone recorded in `edit/layout.json`.
  - Timing doesn't collide with caption timing (if captions are on per
    `edit/interview.json`).

**Loop**: FLAG → one revision max → if still failing, simplify the brief (cut
scope, not quality) or escalate to the user. Do not attempt a third full revision.

**Report**: `edit/qa/scene-briefs-qa.md`, one line per scene: `PASS` or `FLAG`
plus the specific reason.

## Gate 2: Assets (after Phase 5)

Every asset gets composited two ways before review: over a checkerboard AND
over a scene-colored plate (`scripts/checkerboard_composite.py` produces both).
Then visually verify each composite against its OWN brief line: the specific
line in the brief that generated this asset, not the scene brief as a whole.

Check, in order:

1. **Right subject.** Codex has roughly a 20% wrong-subject rate on this kind of
   prompt. Actually look; don't assume the prompt was followed.
2. **Right treatment / palette.** Must match the set's cohesion call from the
   brief (same rendering style, same color language as sibling assets in the
   scene).
3. **Clean key.** No green fringe at the edges, alpha erode actually applied
   (1-2px per `asset-generation.md`).
4. **Sensible bbox.** Trim didn't clip a real part of the subject, and didn't
   leave a huge transparent margin that will throw off layout math.

**Loop**: FLAG → regenerate with a tightened prompt (name the specific defect
in the new prompt, don't just resubmit the same one) → max 2 regens per asset →
if still failing, escalate that asset to the user rather than shipping it or trying
a third time.

**Report**: `edit/qa/asset-qa/report.md`.

## Gate 3: Draft comp (after Phase 6)

Two layers, mechanical first, vision second. Never skip the vision pass just because
the mechanical layer passed: the script only proves the render isn't structurally
broken, it has no opinion on whether the edit actually looks good.

**Layer 1, mechanical, near-zero tokens.** Run `scripts/qa_checks.py` against the
draft render before looking at a single frame:

    python3 scripts/qa_checks.py renders/draft.mp4 --project . --out edit/qa/qa-checks.json

It checks duration against source, black/frozen frames, audio presence and long
silences, caption integrity, zoom placement inside talking_head runs, overlay area
caps, and render-log errors. Any **fail** means the comp is structurally broken (a
dropped audio track, a zoom landing in a screenshare run, a caption coverage gap):
fix it and re-run this layer before spending any tokens on the vision pass below.
Warns don't block, but read them, a warn is often exactly what the vision pass
should look at first.

For finer-grained numbers on a motion-graphics/animation scene than the freeze-span
warn above (% still frames, longest hold and where it is, hard cuts per 10s), run
`scripts/qa/dead_frames.py` from the video-pipelines repo root. Not for raw
talking-head footage, see that script's docstring.

**Extra mechanical checks (run them on every render):**

- Deliver yuv420p, bt709, limited range. Remotion often writes `yuvj420p`, which plays BLANK in QuickTime: re-encode and `ffprobe` before showing anything.
- Render with `--color-space=bt709` (the template's `remotion.config.ts` sets it). Remotion 4's default encodes BT.601 pixels with no matrix tag, so a player or a bt709 export shifts every colour by 4 to 7 dE00. The render's `color_space` must read `bt709` before any export, and `python3 scripts/qa/accent_drift.py <final.mp4> --accent <hex> --frame <N>` on a frame with a flat brand-colour area must PASS. Never re-tag a matrix without converting it.
- Blank-frame scan: per-frame pixel standard deviation, flag any frame under 60 percent of the median. Also compare the output file size to similar renders: a missing texture renders empty without an error.
- Machine-check that every `interpolate` input range is strictly increasing.
- ffmpeg hygiene: subtitles last in the filter chain, 30 ms audio fades at joins, `setpts` alignment for overlays, SRT written on the output timeline.

**Layer 2, vision, the 1fps frame sweep.** Run `scripts/contact_sheet.py`, then walk
the contact sheets checking only what a machine cannot judge:

- Composition quality: the frame reads as intentional, not just correctly
  positioned.
- Z-order / occlusion matches each scene's brief (foreground/background pairs
  render in the intended order).
- Caption placement vs the face: clears `face_zone` AND reads clean against the
  actual footage, not just "the coordinates didn't overlap."
- Style cohesion: same rendering language and palette across sibling scenes and
  assets.
- Motion feel: zooms, entrances, and holds read as deliberate and tied to the
  transcript, not mechanical or rhythmic.
- 1 fps contact sheets are the floor. Sweep every scene transition at 5 fps, judge style at native resolution, check occlusion before blaming timing, and QA the mid-animation frames, not only first and last.
- Animated text stays inside its asset for the whole animation and sits on a high-contrast region (use a scrim if the asset is busy). Emphasis boxes, underlines and circles are sized to their target: no clipped letters, underline matches the word width.
- Nothing sits static: every element has perceptible continuous motion, and the background carries texture-level motion only.
- No hard black cover-and-swap between scenes: use a physical push, a torn or halftone wipe, or a whip-pan.

**Loop**: fix, re-render the draft, re-run Layer 1, then re-sweep ONLY the affected
frame ranges for Layer 2, not the whole video, unless the fix is global (e.g. a
camera-rig bug). Max 2 loops. Past the cap: ship with a documented known-issues list
and ask the user. Do not keep iterating on your own judgment past two rounds.

## Gate 4: Final (after Phase 7)

Render final, then the same two layers as Gate 3, mechanical first:

    python3 scripts/qa_checks.py renders/final.mp4 --project . --out edit/qa/qa-checks.json

A fail here usually means an asset path broke between draft and final (moved,
renamed, or a relative-path assumption that didn't hold), or a duration/audio drop
Gate 3 didn't catch. Then run the 1fps sweep + contact sheets, same vision-only focus
as Gate 3 (composition quality, z-order/occlusion, caption placement vs the face,
style cohesion, motion feel). Never skip this vision pass just because the mechanical
layer passed. This is a single confirmation pass, not an open loop: Gate 3 already did
the iterating; Gate 4 exists to catch regressions introduced by the final-vs-draft
render settings, not to re-litigate creative choices.

If it fails: the most common cause is an asset path that broke between draft
and final (moved, renamed, or a relative-path assumption that didn't hold).
Fix the path issue, do ONE full re-render, then escalate. Don't attempt a
second re-render. If the second attempt would also fail, fall back to
delivering the draft to the user with the issue flagged rather than blocking delivery
entirely.

## Global rule across all four gates

Hitting a retry cap **never** means silently looping again. When a cap is hit:

1. Write the failure to that gate's QA report file.
2. Give the failing unit's heartbeat line `step:"error"` with a `detail` field
   explaining what failed (see `heartbeat-protocol.md`).
3. Keep making progress on every other scene/asset/unit that isn't blocked by
   this failure: one bad asset doesn't stall the whole pipeline.
4. Surface the failure to the user at the next natural checkpoint (end of that
   phase's fan-out, not mid-fan-out).

Never present a gate as "PASS" when you actually hit a cap and moved on with a
known issue. Say so explicitly in the report and in what you tell the user.
