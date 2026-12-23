---
name: video-editor
version: 1.0
description: >
  Use for ANY request to edit, animate, or caption a video file the user has provided -
  "edit this video", "add captions", "add overlays", "make this a reel", "add zooms",
  "motion graphics", "vertical/horizontal reframe this clip", "compose this in Remotion",
  or any variant asked from Claude Code or Codex. Input must already be pre-cut (no
  silence removal, no re-editing of timing - see Section 0). Covers: transcription with
  word-level timestamps, word-level animated captions, animated overlays, Vox-style
  motion-graphics scenes, talking-head zooms, vertical/horizontal reframing, Remotion
  composition, and QA-gated draft/final rendering. This is the ONE auto-triggering video
  editing skill - the older video-director family (video-transcribe, video-edit-plan,
  video-asset-scout, video-compose, remotion-talking-head) is explicit-invocation-only.
  SCOPE BOUNDARY: do NOT use this when the footage is a speaker on camera and the ask is a
  dynamic edit (punch-ins, rotoscoped depth, head-tracked captions, hero words behind
  the speaker, logos in scene). That is /dynamic-edit. Use this one for caption-only jobs,
  simple overlays, reframing, and footage that is not a talking head.
metadata:
  author: open-video-pipelines
  tags: [video, remotion, captions, motion-graphics, reels, codex, claude-code, qa-gated]
---

# video-editor

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

You are running the unified video-editing pipeline. Read this file fully before starting.
If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.
Load `references/*.md` on demand, per phase - not all upfront. Everything below is
imperative instruction to you, the agent running this skill.

Skill root: `skills/video-editor/` in this repo (or wherever the skills are installed; resolve
paths relative to the skill root regardless of which CLI invoked you).

## Section 0a - Which pipeline is this?

Several video pipelines exist and they must not compete. Discriminator: **is a speaker on
camera?**

| Situation | Skill |
|---|---|
| Raw, uncut recording | `/autocut` first, then the right pipeline below |
| Speaker on camera, wants it made dynamic | **`/dynamic-edit`**, stop and use that |
| Captions only, simple overlays, reframe, or footage that is not a talking head | this skill |
| Raw footage plus a script to cut against | `/raw-edit` |

## Section 0 - Premise (non-negotiable)

- The input video is **already pre-cut**. Never remove silence, never cut mistakes,
  never re-edit timing, never trim the source. Your job starts after editing, not before.
- Pictorial/image assets are **never** created with CSS/HTML/SVG-drawn imagery. Every
  pictorial asset comes from Codex `image_gen`. Typography, captions, and vector
  annotations rendered natively in Remotion (text, lines, shapes via JSX/SVG) are fine -
  that's composition, not illustration.
- Long-running renders run **only** as main-session background jobs (`run_in_background`
  Bash), **never** inside a subagent. A subagent's background jobs die the instant its
  turn ends - this killed a render silently for an hour in production. Treat this as a
  hard rule, not a preference.
- **Scripts execute, you judge.** Every deterministic step has a script in `scripts/`;
  run the script instead of doing the work in tool-call loops (that burns tokens for
  nothing). Your tokens go to judgment only: the interview, scene creativity, per-scene
  comp code, prompt writing, and vision QA of script outputs. If you catch yourself
  doing a mechanical multi-step task by hand, stop and check `scripts/` first.

## Section 1 - Host detection

Check first, before any image generation step:

- You have a native `image_gen` tool available → you're running on **Codex**. Call
  `image_gen` directly.
- No native `image_gen` tool → you're running on **Claude**. Shell out via
  `scripts/gen_image_asset.py`, which drives `codex exec` as a subprocess and parses the
  generated image path from its log.

Read `references/cross-cli.md` before Phase 5 (asset generation) for the exact
invocation shape on each host.

## Section 2 - Project setup + resume

Working folder: `<paths.projects_dir>/<project>/` (`python3 scripts/lib/vp_config.py --get paths.projects_dir`), structure:

```
<project>/
├── source/                 # original pre-cut video, untouched
├── transcript.json
├── edit/
│   ├── probe.json
│   ├── layout.json
│   ├── interview.json
│   ├── scene-plan.json
│   ├── zooms.json
│   ├── scene-briefs/
│   ├── status/             # heartbeat JSONL, one file per worker
│   └── qa/                 # asset-qa composites, contact sheets
├── assets/scene-NN/
├── remotion/
├── renders/                # draft.mp4, final.mp4
└── PLAN.md
```

**Every phase checks for its own terminal artifact before doing any work.** If the
artifact exists and validates (parses, non-empty, matches expected schema), skip that
phase and move to the next. This is what makes the whole pipeline resumable after a
crash, a killed render, or a restarted session - never assume phase 0 needs to be
run just because you were just invoked.

## Section 3 - Pipeline phases

9 phases, numbered 0-8. Read the listed reference file immediately before executing
that phase - not before, not all at once.

| # | Phase | Does | Writes | Parallel? | Read first |
|---|-------|------|--------|-----------|------------|
| 0 | Intake | ffprobe + layout sweep (1 frame/15s, min 4 frames); detects talking-head / screenshare / both, can switch mid-video | `edit/probe.json`, `edit/layout.json` | serial (~2 min) | `references/layout-and-reframe.md` |
| 1 | Transcribe | `scripts/transcribe.py` (mlx-whisper word-level + flag detection) then `scripts/retranscribe_slices.py` (auto-repairs flagged slices); you only judge windows the repair report marks skipped | `transcript.json`, `transcript.repaired.json` + reports | serial (~4 min) | `references/transcription.md` |
| 2 | Interview | Ask the user 4 questions via AskUserQuestion, every run, no skipping | `edit/interview.json` | human gate | `references/interview.md` |
| 3 | Scene breakdown | Scene funnel (scene → assets → depth layers → cohesive gen → motion) + zoom phrase selection | `edit/scene-plan.json`, `edit/zooms.json` | serial (~4 min) | `references/scene-breakdown.md` |
| 4 | Scene briefs | Style-dependent brief per scene (motion-graphics: one concept image via image_gen; animated-overlays: text-only brief) → QA gate 1 | `edit/scene-briefs/` | parallel per scene | `references/styles/_registry.md` + the chosen style file |
| 5 | Asset generation | You write `edit/asset-manifest.json` from the approved briefs (judgment), then ONE background run of `scripts/asset_pipeline.py` does gen → key/erode/trim → QA composites for every asset in parallel; you only review the composites (Gate 2) and retry flagged ids with `--only` | `assets/`, `edit/asset-manifest.json`, pipeline report | script-parallel, no per-asset subagents | `references/asset-generation.md` + `references/depth-compositing.md` |
| 6 | Comp + draft render | `scripts/scaffold_remotion.py` copies the prebuilt engine/captions/zoom templates and generates `timings.ts` + `captions.json` from the artifacts; you write ONLY `src/scenes/*` + VideoComp wiring; draft render (`--crf 28 --x264-preset ultrafast --scale 0.5`) → `scripts/qa_checks.py` then 1fps sweep → QA gate 3 | `remotion/`, `renders/draft.mp4` | scene files parallel; render serial in main session | `references/remotion-gotchas.md`, `references/captions.md`, `references/zooms.md` |
| 7 | Final render | Final render (`--crf 18 --x264-preset slower`) → `scripts/qa_checks.py` then 1fps sweep + contact sheets → QA gate 4 | `renders/final.mp4` | serial, main session | `references/qa-gates.md` |
| 8 | Deliver | Hand the final + contact sheets to the user | - | - | - |

Before Phase 4/5 fan-out and before Phase 6/7 renders, also read `references/parallelization.md`
for the wall-clock budget map, and `references/heartbeat-protocol.md` for how to run the fan-out
safely (Section 6 below summarizes the rules; the reference has the exact schema/thresholds).

**Quality gate before building animated scenes.** Ask honestly: is the animation
I've planned enough to make this video great, not just fine? If yes (it already has a clear idea,
depth, 3D, real motion craft), build it and don't search anything. If no, first think how to improve
it or what new animation would lift it. Only if you still need ideas, look on the web, starting with:
- public showcases of AI-built videos that publish the creator's prompt, and product launch films.

Search once per piece, pull two or three references, then go build. Don't go back online on every
iteration. Borrow the technique, not the whole look, and skip anything made with AI video
generators (Seedance, Higgsfield, fal). If you did search, name the references in the plan.

## Section 4 - Interview (Phase 2, every run)

Ask the user, via `AskUserQuestion`, every single run - never infer or skip even if a prior
project's interview.json exists for a *different* project:

1. **Style** - motion-graphics (full Vox-style scenes) or animated-overlays (overlays over
   live footage, never fullscreen, never over the face)?
2. **Captions** - on or off?
3. **Aspect** - 1080x1920 (vertical) or 1920x1080 (horizontal)?
4. **Zooms** - on or off?

Write answers **verbatim** to `edit/interview.json`. Full question wording, option text,
and schema are in `references/interview.md` - read it before asking.

## Section 5 - QA gates

| Gate | Checks | Retry cap |
|------|--------|-----------|
| 1 | Scene briefs - visual/textual sanity per brief, style-appropriate | 1 per scene |
| 2 | Generated assets vs. their own brief line - right subject, right treatment, fits the set | 2 per asset |
| 3 | Draft render - full 1fps frame sweep | 2 |
| 4 | Final render - 1fps sweep + contact sheets | 1 |
| 5 | Sound (when the video has any): `soundkit.py audit` on the final file, see Sound below | 1 |
| 6 | Fresh critic (skill `critic-loop`) on the draft stills, then on the final: fixed form, never the builder | 2 (5 for a hero piece) |

**When a cap is hit: stop retrying that unit, escalate it to the user with what failed and
why, and keep making progress on everything else that isn't blocked.** Never loop
silently past the cap - a silent infinite retry is worse than a flagged failure.
Full gate mechanics and escalation message format: `references/qa-gates.md`.

**Brief and critic (from `skills/critic-loop/SKILL.md`).** Before the Phase 6 draft, render
five seconds through the whole chain (scaffold, render, encode) to prove it works. Gate 6: a fresh critic
gets the stills, the bar (the chosen style file and its references), the rules (frozen time at most 0.3 s,
frame zero finished, text contrast 4.5:1, cuts on the beat when there is music) and a do-not-fault list
(the user's interview answers). Never the scene plan's reasoning. Numbers on screen are real, never fabricated. If no critic said YES, say so first when delivering.

## Section 6 - Heartbeat & liveness

Four rules, always on, no exceptions:

1. Every worker (scene-brief agent, asset-gen agent, render process) appends a line to
   `edit/status/<worker>.jsonl` via `scripts/beat.py` after every meaningful step -
   not just at start/end.
2. Renders launch **only** via `run_in_background` Bash from the main session, using
   `scripts/render_bg.sh`. Never from inside a subagent (see Section 0 - this is the
   root cause of the lost-hour incident).
3. For every fan-out phase (4, 5), launch `scripts/watchdog.py` as a background job from
   the main session and monitor it. Stale thresholds: **180s** for workers, **120s**
   (with live PID check) for renders. Exit codes: `0` = all done, `2` = a worker stalled
   (named in output), `3` = overall timeout.
4. Restart policy: stalled worker → stop it and respawn that single unit only
   (idempotent: it checks existing output first), max **2** restarts. Stalled render → kill and
   relaunch, max **1** restart (draft falls back to `--scale 0.35`; final falls back to
   delivering the draft plus an escalation note). Past the cap: escalate to the user, do not
   keep retrying.

Exact JSONL schema, watchdog exit codes, and restart sequencing:
`references/heartbeat-protocol.md`.

## Section 7 - Non-negotiables

- Zooms transform the talking-head/webcam layer **only** - never the screenshare layer.
- Captions never render over the face.
- Use `<OffthreadVideo>`, never `<Video>`.
- Every comp calls `registerRoot()`.
- `tsconfig` has `"jsx": "react-jsx"`.
- Backgrounds render **outside** the camera transform - static background, animated
  foreground only.
- Draft render flags: `--crf 28 --x264-preset ultrafast --scale 0.5`.
- Final render flags: `--crf 18 --x264-preset slower`.
- Never run the final render without the user's explicit go-ahead after Gate 3.
- Every image asset gets a checkerboard-composite review before it's used in a comp.
- Target ≤40 min end-to-end. Parallelize scene briefs (Phase 4) and asset generation
  (Phase 5) - these are the phases with the most slack to reclaim.

## Sound (house sound kit)

Applies whenever this pipeline puts a sound on the video.

- **Kit first:** `scripts/audio/soundkit/` (63 processed sounds, 21 tags, measured `peak_time`).
  Free stock SFX are a fallback only. Never MMAudio (non-commercial), never ffmpeg-synthesised sounds.
- **Event to tag map:** one shared file, `soundkit/event_map.json` (`scene_in/out` -> `transition-blur`, `whoosh` -> `whoosh-soft`,
  `hero_word` -> `hero-word`, `hard_punch` -> `punch-in`, `card_in` -> `card-in`, `number_land` -> `number-land`, `hit` -> `hit-low`,
  `chime` -> `chime-soft`, `cash` -> `cash`, `click` -> `ui-click`, `typing` -> `type-burst`, `paper` -> `card-in`,
  `riser` -> `riser-long`, `end_card` -> `sting-end`). Python: `soundkit.py place events.json` or `import kit`.
  Remotion: `soundkit.py export <remotion>/public`, then play `soundkit/<file>` fired at `beat - peak_time`.
- **Level:** default `sfx_gain_db` -22 dB (0.079 linear) on a voice bed at -14 LUFS, SFX about 28 dB under the voice: audible
  but never competing with the voice (chosen by blind A/B against a quieter level). One constant in `event_map.json`; scale it to the voice loudness
  (`kit.py level --voice-lufs L`), never per cue. SFX only where something visible happens.
- **Music:** optional, off by default. When used it sits at ONE constant low level under the whole video: no ducking, no volume
  automation under the voice. Never a sustained sound bed (room tone, hiss, drone) under the voice, only short transients.
  `soundkit.py bed music.wav --length S --under voice.wav` (a music file you have the rights to) only when the user asks.
- **Audit gate:** `python3 scripts/audio/soundkit/soundkit.py audit <final.mp4>` must PASS before
  the file goes to the user (-14 +-1 LUFS, true peak under -1.5 dBTP, no clicks, no clipped runs).

## Section 8 - Failure modes

| Symptom | Response |
|---|---|
| `mlx-whisper` not installed | Tell the user, give the install command, stop - don't fake a transcript |
| `codex` CLI missing or unauthenticated | Tell the user immediately - you cannot generate assets without it |
| image_gen returns the wrong subject | Regenerate with a tightened prompt, max 2 attempts, then escalate (QA gate 2 cap) |
| Render stalls | Handled by watchdog + restart policy (Section 6); don't manually babysit it |
| Scene count > ~12 | Ask the user to consolidate scenes rather than let the plan balloon |
| Interview answer ambiguous | Re-ask via AskUserQuestion - never guess the user's intent |

## Asset sourcing order (standing rule)

Whenever this pipeline needs an asset (ornament, texture, icon, prop, background, logo), check in this order. Do not skip to generating.

1. **The user's own library first:** the folder named by `brand.icons_dir` in the config (`python3 scripts/lib/vp_config.py --get brand.icons_dir`) and any asset folder the user points you at. Search file names in the user's language as well as English (a library with non-English names looks empty when grepped for `star|arrow|icon`).
2. **Real object or brand logo the library lacks: look ONLINE next.** Wikimedia Commons carries clean single-colour SVGs for most brand marks. A generated approximation of a real logo reads as recognisably wrong.
3. **Only then generate** with the image generator (codex imagegen is one option, see `references/cross-cli.md`).
4. **Never draw an object in code.** Arrowheads especially: a code-drawn arrow head always looks wrong. An arrow is always an asset, never SVG.

Copy assets OUT into the project and normalise spaces out of filenames. Note `.alpha.mp4` files are NOT RGBA: each is a separate greyscale luma matte paired by filename to a colour sibling.

## Content rules

- **First-time-viewer pass.** Every script, voiceover and caption gets a pass as if the viewer knew nothing: each verb has its object ("fund your account", not "fund it"), each "it/this/here" is unambiguous, product terms are spoken in full on first use, and sentences are connected and natural rather than choppy fragments.
- **Check the genre before auditing a script.** An explainer defines every term on first mention. An ad may withhold the subject on purpose as a curiosity gap paid off visually, not verbally. Fact accuracy and fee honesty bind both.
- **Format.** Default a graphic to a static image and animate only when motion is the point. Use 16:9 for one idea at a glance and 4:5 only for a single hero element.
- **Series variety.** In a set of different videos each piece gets its own visual world and technique up front, with varied pacing and transitions; share only fonts, a short end sting and the hard rules, so the set does not read as one template. (Pieces cut from the same recording are the opposite: one batch, one look, one grade and one export.)
- **Licences.** For drafts any asset licence is fine, but every output keeps a "licences to clear before posting" table (asset, source, licence, commercial yes or no, route to clear), and nothing with an uncleared non-commercial asset is posted.
- **No side accent borders.** No card, chip, lower third or panel gets a thicker or coloured line on one side (border-left accent bar). Uniform border all round, or none.
- **3D.** Start from free pre-made assets (CC0 HDRIs, materials, models) and tweak them instead of building from zero, with commercial-safe licences credited in a SOURCES file. Before any full 3D render, review one hero still or viewport screenshot; if 3D cannot hit the quality bar, switch to code or shader-based visuals. Toy-like or generic 3D undercuts a premium look.
- **Motion formats.** A named motion format (receipt or ticket printing) is either built as the real mechanism (body, stepped feed, tear-off) or not used. Never fly small number chips into a hero counter to add them up; let the hero count on its own.
