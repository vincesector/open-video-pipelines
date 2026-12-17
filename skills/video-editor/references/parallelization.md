# Parallelization: fan-out map and wall-clock budget

Target: ≤40 min end-to-end. Budget below sums to roughly 35-45 min. Treat 40
as the number to protect, not a hard ceiling that blocks delivery if a scene
runs long.

## Wall-clock budget

| # | Phase | Minutes | Parallel? |
|---|-------|---------|-----------|
| 0 | Intake (ffprobe + layout sweep) | ~2 | serial |
| 1 | Transcribe + audit | ~4 | serial |
| 2 | Interview the user | human gate, not counted against the clock | serial |
| 3 | Scene breakdown + zoom picking | ~4 | serial |
| 4 | Scene briefs + Gate 1 | ~6-8 | **parallel per scene** |
| 5 | Asset generation + Gate 2 | ~10-14 | **one batch script**, thread-parallel per asset |
| 6 | Comp authoring + draft render + Gate 3 | ~6-9 | components parallel; render serial |
| 7 | Final render + Gate 4 | ~3-4 | serial |
| 8 | Deliver | <1 | serial |

Total: ~35-45 min against the 40-min target.

## Which phases are serial and why

Phases 0, 1, and 3 are serial because each needs holistic judgment over the
whole video or is a single shared resource. You can't parallelize "figure out
where the layout switches mid-video" or "build one coherent scene plan" across
workers without them stepping on each other. Phase 2 is a human gate, not
compute: it doesn't parallelize, it waits.

Phases 7 and 8 are serial: one final render, one delivery. Nothing to fan out.

## Which phases parallelize, and how wide

- **Phase 4 (scene briefs)**: parallel **per scene**. Each scene's brief is
  independent of every other scene's brief: spawn one worker per scene.
- **Phase 5 (asset generation)**: parallel per asset, but through ONE script,
  not one subagent per asset. You write `edit/asset-manifest.json` (all prompts,
  derived from the approved briefs), then run `scripts/asset_pipeline.py` with
  `--concurrency 3` as a main-session background job. The script runs the
  gen/key/trim/composite chain for every asset itself (thread pool, each
  `codex exec` call is 20-90s and fully independent). Watchdog roster is just
  `["asset-pipeline"]`. Spawning subagents per asset is banned: it burns tokens
  babysitting deterministic work the script already does.
- **Phase 6 (comp authoring)**: component authoring is parallel per scene: each
  scene's Remotion component can be written independently once its assets exist.
  Assembly (wiring components into one composition) and the render itself are
  serial: there's one composition file and one render process.

## Guards

- **Cap scenes at 10-12.** If scene breakdown (Phase 3) produces more than
  that, don't silently proceed. Ask the user to consolidate scenes rather than let
  the plan balloon. More scenes doesn't just cost more wall-clock: it multiplies
  the fan-out width in Phase 5 and the number of things that can go wrong.
- **If the codex queue slows down** (each `image_gen` call is 20-90s and queueing
  behind other calls stacks up), prioritize hero and midground assets first:
  those are what comp work in Phase 6 needs to start. Background/far-layer
  assets can land slightly later without blocking anything.
- **QA retry caps protect the budget, not just quality.** Every gate's retry
  cap (see `qa-gates.md`) exists partly so a single stubborn asset or scene
  can't quietly eat the whole 40-minute budget. Escalate rather than iterate
  past a cap: that's a budget decision as much as a quality one.

## Worker prompts for fan-out phases

Phase 5 uses no subagents (see above: manifest + `asset_pipeline.py`). Every
subagent worker spawned for Phase 4 (and Phase 6 scene-file
authoring) uses a **Sonnet model worker** with a fully self-contained prompt:
the worker cannot see this session's context. Each worker's prompt must include:

1. **Its unit spec**: for a brief worker, the one scene from `edit/scene-plan.json`
   it's responsible for; for an asset worker, the one asset line from the
   approved brief it's generating.
2. **The beat contract**: worker name, `edit/status/<worker>.jsonl` path, when
   to beat (see `heartbeat-protocol.md`).
3. **The relevant reference file paths to read** (not the content pasted
   inline): the paths, so the worker reads the current version (e.g.
   `references/styles/motion-graphics.md`, `references/asset-generation.md`,
   `references/depth-compositing.md`).
4. **Its exact output path**: where its artifact must land, so both the
   worker and the QA gate that reviews it agree on the location.

Fan out all workers for a phase in a single batch (one message, multiple Agent
calls) rather than launching them one at a time: sequential launches waste
the parallelism the phase exists to capture.
