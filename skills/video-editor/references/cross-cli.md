# Cross-CLI: host detection and the image-gen branch

This skill runs identically from Claude Code and from Codex. The skill dir is
also reachable from Codex through a symlink into its skills folder, so both CLIs load the same files.
Almost everything is host-agnostic. There is exactly ONE branch point: how you
generate an image. Detect your host once, early, and apply the branch every
time Phase 4 or Phase 5 needs a pictorial asset.

## Detection

Check your available tools:

- **You have a native image generation tool** (Codex's `image_gen`) → you are
  the **Codex host**. Call it directly.
- **You do not have a native image generation tool** → you are the **Claude
  host**. Generate every image by shelling out to `scripts/gen_image_asset.py`.

Do this check once per session, not once per asset: the host doesn't change
mid-run.

## Codex host

Call `image_gen` directly with the prompt for that scene brief or asset. Save
the resulting PNG to the exact path the calling phase expects (scene brief:
`edit/scene-briefs/scene-NN.png`; per-asset: `assets/scene-NN/<layer>.png` before
keying). Nothing else changes. Proceed straight into Phase 4/5's key/erode/trim
steps described in `asset-generation.md`.

## Claude host

You have no native image tool. Every image asset, scene-brief concept image or
per-asset generation, goes through:

```
python3 scripts/gen_image_asset.py "<prompt>" <output_path>
```

What the script does, so you know what you're relying on:

1. Runs `codex exec --skip-git-repo-check -c 'model_reasoning_effort="low"' -- "<prompt>"`
   as a subprocess.
2. Parses the string `session id: <uuid>` out of the codex exec log output.
3. Copies the newest `*.png` file (codex 0.144+ names them `exec-*.png`, older versions `ig_*.png`, so glob all PNGs in the session dir) from your image generator's output folder (`<session-id>/` subfolder)
   to the output path you gave it.

Treat the script as the single source of truth for this. Don't hand-roll your
own `codex exec` invocation or your own log parsing. If the script fails, read
its stderr before retrying; a missing/unauthenticated `codex` CLI is a stop-and-tell-the-user
failure (see `SKILL.md` Section 8), not a retry loop.

## Everything else is identical on both hosts

Do not branch on host for any of the following. Same commands, same scripts,
same behavior:

- `ffmpeg` / `ffprobe` (probing, rendering, contact sheets)
- `magick` (keying, erode, bbox trim, checkerboard composites)
- `mlx-whisper` (transcription)
- `npx remotion` (render, still)
- Vision-based QA reads (Gates 1-4)
- Heartbeat writes (`scripts/beat.py`) and the watchdog

If you ever find yourself about to write host-specific logic for anything other
than image generation, stop. That's a sign you're solving a problem this skill
doesn't have.

## Parallel image generation

Phase 5 (asset generation) is the widest fan-out in the pipeline: many
independent images generated at once. There are no per-asset subagents
anymore on either host. That saves the tokens that used to go to babysitting
one worker per asset:

1. Decompose the approved briefs into `edit/asset-manifest.json` (this is the
   one step that still needs your judgment: one manifest line per asset, see
   `asset-generation.md`).
2. Run `scripts/asset_pipeline.py edit/asset-manifest.json --status-file
   edit/status/asset-pipeline.jsonl` as a **main-session background job**,
   with a watchdog roster of just `["asset-pipeline"]` (one worker, not one
   per asset). Wait for it.
3. Review the QA composites it produced in `edit/qa/asset-qa/` yourself
   (vision judgment, not automatable). Retry any flagged asset with
   `--only id1,id2` after editing that asset's prompt in the manifest.

The same script works on both hosts because it shells out to `codex exec`
internally (via `gen_image_asset.py`), the same subprocess call either host
would otherwise make by hand. On the Codex host, native `image_gen` is only a
fallback for the rare case the `codex` CLI itself is unavailable; normally you
just run the script like the Claude host does.

The fan-out width and the per-asset QA gate (Gate 2) are unchanged from
before. Only the transport for "run many image generations at once" changed:
one script and one watchdog target instead of one subagent per asset.
