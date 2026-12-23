# open-video-pipelines

Video-editing skills and render engines for [Claude Code](https://claude.com/claude-code). You give it
your own talking-head footage, and it cuts the silences and flubs, plans a dynamic edit
(punch-ins, word-timed captions, hero words behind the speaker, full-screen explainer scenes,
sound effects), waits for your approval, renders in Remotion, and QA-checks every frame before
calling the result done.

The repo ships a complete brand-neutral **house style**: a dark base with a mint-teal accent,
specific card shapes and motion timings, pacing rules and a sound kit. Every render gets the
same look and pace until you swap in your own brand through one config file.

Supported platforms: **macOS on Apple Silicon** (transcription runs on MLX) and, new and lightly tested,
**Windows 10 and 11** (transcription runs on the processor). See [Windows](#windows).

## Quick start (macOS)

```bash
git clone https://github.com/vincesector/open-video-pipelines.git
cd open-video-pipelines
./install.sh            # checks tools, builds Python venvs, downloads models (up to 6-10 GB on a machine that has none cached)
./selftest.sh           # renders a 5 s house-style clip, no models needed
./demo/run.sh           # fetches a public-domain sample clip and runs the full pipeline on it
```

## Windows

You do not need to know programming, WSL or the command line.

1. On this page: green **Code** button, **Download ZIP**. Extract it into your Videos folder (not OneDrive).
2. Double-click `install-windows.cmd`. It shows what it will download, with sizes and licences, and asks once.
3. When it says "All good", open the folder in a terminal (right-click, **Open in Terminal**) and type `.\vp selftest`.

It needs a 64-bit Intel or AMD PC, 8 GB of memory (16 GB is better) and 13 to 17 GB of free disk. With 8 GB, use the
smaller install: `install-windows.cmd -Light`. No administrator rights, except to add Microsoft's Visual C++ runtime
on a PC that lacks it.

Limits: it is slower than on a Mac, transcription on an NVIDIA card is untested, graphics behind the speaker are an
optional slow extra, and SyncNet does not run. The installer and the pipeline, from recording to captioned video, passed
on GitHub's Windows Server runner with the small speech model on the CPU. Home PCs and the larger speech model of the full
install are untested. If something fails, `.\vp diagnostic` writes a text file with the error and no
personal data, for you to read and send. Details: [`docs/WINDOWS.md`](docs/WINDOWS.md).

## Using it

In Claude Code:

- "autocut ~/Movies/my-take.mp4": removes silences, flubs and retakes and fixes audio sync. You
  get a pre-cut file.
- "dynamic edit this": plans punch-ins, captions, hero words and scenes, and stops for your
  approval before rendering.

## Which pipeline?

| Your footage | Use |
|---|---|
| A raw recording with silences, false starts and sync drift | `skills/autocut` |
| Pre-cut, you on camera, and you want it dynamic | `skills/dynamic-edit` |
| Captions only, simple overlays, reframing, or footage that is not you on camera | `skills/video-editor` |
| Raw multi-take footage plus a script | `skills/raw-edit` |
| Illustrated frame-by-frame animation from a storyboard | `skills/frame-by-frame-animation` |
| Any visual build, before you look at it | `skills/critic-loop` |

The engines are used by the skills: `engines/yt-automation` (a 2.5D "fake 3D" camera for
full-screen explainer scenes) and `engines/hud-overlay-kit` (a glass-HUD overlay style).
`tools/edvid` is a local web app (`localhost:4820`) for reviewing and editing a plan before it
renders.

## How a job runs

1. **Footage comes in.** autocut cleans a raw take first. dynamic-edit and video-editor expect
   pre-cut footage.
2. **Word-level transcript.** Parakeet or Whisper (local) plus a forced aligner give
   exact word timings. Every cut, caption and zoom keys off them.
3. **A plan, then a stop.** The skill writes every decision to `plan.json` or `edit.json` and
   waits for you. You can review and edit the plan in edvid.
4. **Scaffold and render.** The skill copies a Remotion template into your project, writes your
   merged brand config into it (`brand.json`), runs only the preprocessing the plan needs (head
   tracking, matting), and renders.
5. **QA.** Frame sweeps (1 fps everywhere, 5 fps at every transition), a blank-frame scan, a
   sound audit and colour-tag checks.
6. **Critic loop.** A fresh reviewer, never the builder, judges the rendered stills before you
   see them.

## Your brand

Copy `config.example.json` to `~/.config/video-pipelines/config.json` and fill in what you want.
Empty fields keep the house default from `style/house.json`.

- `brand`: name, wordmark, logo and icon folder.
- `colors`: base, panel, text, muted, accent, alert, secondary, highlight.
- `fonts`: display, body, caption and emphasis. Any Google Font works.
- `paths.projects_dir`: where new video projects go.
- `voice.ref`: an optional voice reference for TTS steps.
- `rules_overlay`: a markdown file of your own house rules. Every skill reads it before
  planning, and its rules win over the defaults.

`python3 scripts/lib/vp_config.py --json` prints the merged result.

**Brand kit.** On the first run, or whenever no kit is set up, your agent asks whether you have a
brand kit to share: a PDF, an image board, a Figma export, a folder, or just hex codes, fonts and a
logo. It turns that into a kit outside the repo (default `~/.config/video-pipelines/brand/`), so
updates never overwrite it. It confirms the kit with you and renders `./selftest.sh` in the new
style for your approval. Say no and you get the neutral house style; you can add a kit later. The
steps are in `AGENTS.md`, the fill-in guide is `brand/TEMPLATE.md`, the keys are in
`brand/SCHEMA.md`, and a finished example is in `brand/example/`. To see the effect without
making a kit, run `VIDEO_PIPELINES_CONFIG=demo/fixtures/kit-test/config.json ./selftest.sh`.

## House rules

[`HOUSE_STYLE.md`](HOUSE_STYLE.md) is the cross-pipeline law: pace, layout and text, motion,
sound, delivery and QA. Each skill's `SKILL.md` adds its own rules. A few that shape the look
most:

- **No code-drawn illustration.** Objects and icons are generated or sourced images. Code does
  the motion, text, UI and charts.
- **Nothing on the speaker's face.** A graphic either passes behind them (rotoscoped) or moves
  clear.
- **One push-in per beat,** fast in and out, at least 3 s between landings.
- **Fade + blur transitions.** No zigzag or shutter wipes.
- **Sound effects** come from the bundled kit at -22 dB under a -14 LUFS voice. Music is
  optional, and when it is used it sits at one constant low level, with no ducking.
- **One batch, one look.** Pieces cut from the same recording share one grade and one export.

## Requirements

For Windows, see [Windows](#windows). On macOS, `install.sh` checks for all of these and says what is missing:

- macOS on Apple Silicon, ffmpeg and ffprobe, [uv](https://docs.astral.sh/uv/), Node 22 and
  pnpm (via corepack).
- About 6-10 GB of model weights, downloaded into the Hugging Face cache.
- Robust Video Matting is GPL-3.0, so it is fetched at install time and not distributed here.
- Optional extras:
  - `--with-crisper`: CrisperWhisper verbatim transcription. Check its licence before using it
    commercially.
  - `--with-syncnet`: SyncNet lip-sync, research-only weights. The default sync check uses
    MediaPipe and needs neither.
- An image generator, optional, for cutouts and icons.

`./install.sh --check` re-verifies everything without changing anything.

## Licence

MIT (see `LICENSE`). Third-party models and fonts keep their own licences (see `NOTICE`).
Remotion has its own licence, and some companies need a Remotion company licence. The sound
kit is generated by code in this repo.
