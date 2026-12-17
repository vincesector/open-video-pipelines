# Asset generation: the image pipeline

Phase 5. Prompts are DERIVED from the approved Gate-1 briefs. Never write an asset prompt from scratch, and never generate an asset before its brief is approved.

Your job in this phase is to decompose briefs into `edit/asset-manifest.json` and run `scripts/asset_pipeline.py` (see "Parallelism" below) - that script performs every step in this file per asset. The sections below (Invocation, Cutout assets, full-bleed plates) document what the script does under the hood, useful when a log shows a failure and you need to know what step broke.

## Brief to asset contract

After Gate 1 approves a scene's brief (the composed concept image for motion-graphics, the text-only brief for animated-overlays), decompose it into one generation prompt per asset/layer. Each prompt inherits four things from the brief and the scene-plan, always in this order:

1. **Subject**: specific and unambiguous, one subject per asset. Never "a phone and some money," that's two assets. If a layer needs two distinct things, it's two layers.
2. **Treatment/palette**: the `treatment` block locked once in `scene-plan.json` (`scene-breakdown.md` step (d)), quoted **verbatim, identical wording, across every asset in the project**. This is what makes the set read as one cohesive world instead of stock art bolted together. Don't paraphrase it per-asset, copy-paste it.
3. **Layer role**: `fore`/`mid`/`bg` from the scene-plan controls framing: fore = tight crop on the subject (fills the asset canvas), mid = medium shot with some surrounding context, bg = wide environment shot.
4. **Occlusion needs**: if the scene plan marks this layer as needing to be occluded by or occlude another (e.g. text passing behind it), say so explicitly: "full body including feet" if something must overlap it low, "leave headroom above" if text sits above it, etc.

## Invocation

`asset_pipeline.py` calls `scripts/gen_image_asset.py --prompt "<...>" --out assets/scene-NN/<layer>.png` for each asset (Claude host). If you ever need to run one generation by hand outside the batch script, this is the same call.

Under the hood, this shells out to codex (adapted from the shipped `gen_covers.py`):

```bash
codex exec --skip-git-repo-check -c 'model_reasoning_effort="low"' -- "<prompt>"
```

The prompt string MUST start with exactly:

> "Call the built-in image_gen tool exactly once to generate this image, then stop. Do not use the shell, do not read or write files, do not output markdown or commentary."

followed by the actual image description (subject + treatment + role framing + occlusion needs, per the contract above).

Parse the codex log for `session id: <uuid>` (regex `session id: ([0-9a-f-]+)`), then copy the newest file matching `<generated-images-dir>/<session>/*.png` (your image generator's output folder) to the target `assets/scene-NN/<layer>.png` (newest by `max(..., key=os.path.getmtime)`). Glob all PNGs, not a name prefix: codex 0.144+ names files `exec-*.png`, older versions used `ig_*.png`, and the session dir only ever contains that one session's images.

Codex host (running natively inside Codex, not shelling out): call `image_gen` directly, skip the subprocess wrapper entirely.

## Cutout assets

Any asset that needs to sit on a transparent background (most fore/mid layers in motion-graphics; nearly all overlay assets in animated-overlays) gets this appended to its prompt:

> "place the subject on a SOLID FLAT PURE CHROMA-KEY GREEN background (bright green screen, like #00B140), the green is ONLY the background"

`asset_pipeline.py` then runs `scripts/key_and_trim.py` on the raw PNG, which does, in order:

1. Key the green: `magick -fuzz 28% -transparent 'srgb(0,177,64)'`.
2. **Erode the alpha channel 1-2px.** The green bakes into the anti-aliased edge pixels around the subject. Raising the fuzz percentage alone does not remove that green fringe, only an alpha erode does.
3. **Trim to content bbox** (`+repage` after trim). Some generations ship with as much as 60% padding around the subject, which causes tiny-asset layout bugs downstream if you don't trim it away first.

## Full-bleed background plates

No chroma key needed. Generate directly at the target aspect. These are bg-role assets that fill the frame; they don't need a transparent edge because nothing sits visually outside them in the layer stack.

## QA per asset (Gate 2)

`asset_pipeline.py` already ran `scripts/checkerboard_composite.py` for every asset into `edit/qa/asset-qa/`; your job here is to **actually view** each composite. It drops the asset over a checkerboard plus the scene's real treatment-colored plate so you can judge the cutout against its real context, not a blank canvas.

Check, per asset, against its own brief line:
- Right subject. Expect roughly a 20% wrong-subject generation rate. This checkerboard review step is not optional, don't skip it because "the prompt looked fine."
- Clean edges: no green fringe, no stray padding artifacts.
- Matches the treatment: same palette/style as the rest of the set, not a subtly different rendering style that'll stick out once composited.

Max **2 regens per asset**, tightening the prompt each time (usually: naming the subject more specifically, or repeating the treatment block more forcefully). Don't loop indefinitely, escalate to the user after 2 failed regens.

## Parallelism: one batch script, not one subagent per asset

Don't spawn a worker subagent per asset. Instead:

1. Decompose every approved brief into one manifest line per asset, and write
   the whole set to `edit/asset-manifest.json`:

```json
{"defaults": {"plate_color": "#F3EEE3", "chroma": true},
 "assets": [
   {"id": "scene01-mid", "prompt": "<full image description, per the contract above>",
    "out": "assets/scene-01/mid.png", "chroma": true, "plate_color": "#F3EEE3",
    "label": "scene01-mid", "fuzz": 28, "erode": 1}
 ]}
```

Paths in `out` are relative to the manifest's parent directory (the project
root). Writing this manifest is the one part of Phase 5 that still needs your
judgment: deriving each prompt from its brief per the contract above.

2. Run `scripts/asset_pipeline.py edit/asset-manifest.json --concurrency 3
   --status-file edit/status/asset-pipeline.jsonl` as a **main-session
   background job** (see `heartbeat-protocol.md`, same root-cause rule as
   renders: never start it from inside a subagent). It does everything the
   rest of this file describes, per asset: generate the raw PNG, key/erode/trim
   (or copy through if not a cutout), checkerboard-composite for QA, and
   heartbeat every step. Each generation is still an independent `codex exec`
   call taking roughly 20-90 seconds; a manifest with 5 assets and
   `--concurrency 3` takes about as long as two waves of the slowest asset, not
   5x a single asset serially.
3. Launch `scripts/watchdog.py` with an expected roster of just
   `["asset-pipeline"]` (one worker, not one per asset) and monitor it the same
   way you would for any other fan-out phase.
4. When it finishes, read `edit/asset-pipeline-report.json` for what
   succeeded, was cached, or failed, then move to Gate 2 below.
5. To retry only the assets Gate 2 flags: edit their prompt lines in the
   manifest, then rerun with `--only id1,id2` (force is implied for those ids;
   everything else is left untouched).

This is what makes Phase 5 cheap: one script invocation and one watchdog
target instead of an agent per asset, for a phase that used to be the widest
fan-out in the pipeline.

## Prompting tips

- **image_gen washes out blacks.** For any dark/night look, force it explicitly: "pure black, crushed true-black shadows, not HDR."
- **No negative prompts.** Phrase everything positively. "Solid green background" works; "no background clutter" does not reliably suppress clutter.
- **Aspect ratios**: only square, 1536x1024, or 1024x1536 are reliable. Generate at the largest usable size for the target role, then crop down in `key_and_trim.py` rather than asking for an odd aspect directly.
