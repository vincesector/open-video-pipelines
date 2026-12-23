# Agent guide

This repo is a set of video-editing pipelines (skills, scripts, Remotion templates) that give your own footage a
consistent look and pace. You are the agent that runs them for the user; the user never runs the scripts.

## Where things are

- `skills/`: one folder per pipeline, each with a `SKILL.md` you read before using it: `autocut` (raw
  recording to clean pre-cut), `dynamic-edit` (talking-head edit in Remotion), `video-editor` (captions,
  overlays, reframing), `raw-edit`, `frame-by-frame-animation`, `critic-loop` (fresh-critic review of
  every visual build).
- `HOUSE_STYLE.md`: the rules every pipeline follows. `style/house.json`: the default look as tokens.
- `scripts/lib/vp_config.py`: the config loader (house style, brand kit and user config merged).
- `selftest.sh`: renders a 5 second composition in the current style and checks the export format.
- `brand/`: brand kit template, schema and a filled example. `demo/fixtures/kit-test/`: a fake kit for testing.

## Windows

On Windows read "For the agent" in `docs/WINDOWS.md` first: `python3` and the `.sh` files do not exist there, and every
command goes through `vp.cmd` in this folder. Some features are optional or missing; the table there says which.
Never tell the user to turn off a security feature.

## Config

- `python3 scripts/lib/vp_config.py --json` prints the merged config; `--get a.b` prints one value.
- User config lookup: `$VIDEO_PIPELINES_CONFIG`, then `./video-pipelines.config.json`, then
  `~/.config/video-pipelines/config.json`. `--set a.b=value` writes to that file and creates it if needed.
- If `rules_overlay` names a markdown file, read it before planning; its rules win over the defaults.

## Brand kit first run

Do this BEFORE planning any video, whenever `python3 scripts/lib/vp_config.py --kit-status` prints `unasked`.
Ask once and remember the answer; ask again only when the user asks to change style.

1. Ask exactly: "Do you have a brand kit you'd like to share so we can lock in a specific style?" Say what
   counts: a PDF, an image board, a Figma export, a folder of files, or just hex codes, fonts and a logo.
2. If the user says no:
   - Run `python3 scripts/lib/vp_config.py --set brand.kit_status=none brand.kit_asked_at=<today, YYYY-MM-DD>`.
   - Use the neutral house style. Offer to build a starter kit from three questions: the vibe (calm, loud,
     playful, serious), two or three colours (names are fine, you pick the hex), and a logo or just a name.
     If they answer, build the kit as in step 3 from those answers. Otherwise say they can add a kit
     later by telling you, then continue.
3. If the user says yes (or answers the three questions):
   1. Choose the kit folder: the existing `brand.kit_dir` (`python3 scripts/lib/vp_config.py --get brand.kit_dir`,
      default `~/.config/video-pipelines/brand/`). Create it with an `assets/` folder inside. It lives outside
      the repo so updates never overwrite it.
   2. Copy `brand/TEMPLATE.md` to `<kit_dir>/BRAND.md` and fill all eleven sections from the input. Write
      `<kit_dir>/brand.json` following `brand/SCHEMA.md` (look at `brand/example/` for a finished kit). Keys you
      cannot fill stay out of the file and fall back to the house value.
   3. Convert by input type:
      - PDF or brand guidelines: read the text and look at the pages as images. Take colours from stated hex
        values; if only swatches are shown, sample the pixel colours from a rendered page. Take font names
        from the type page. Take Never rules from the "do not" pages. Copy the logo pages into `assets/`.
      - Image board or screenshots: look at them, pick the base, panel, text and accent colours by sampling
        pixels, name the fonts you can identify (say when you are guessing), save the images in
        `assets/refs/` as references.
      - Figma export or design files: read the colour styles and text styles, export the logo and icons as
        SVG or PNG into `assets/`.
      - A folder: sort logos, wordmarks and icons into `assets/`, and read any text or PDF inside as above.
      - Only hex codes, fonts and a logo: that is enough. Fill the rest from the house values and the three
        questions above.
   4. Fonts must be open-licence Google Fonts names, or font files the user may redistribute placed in
      `assets/` and named in `brand.json`. If the kit uses a paid face, say so, and propose the closest
      Google Font; use it only if the user agrees.
   5. If `colors.text` fails 4.5:1 on `base` or `panel`, tell the user and propose the nearest passing
      colour. Do not ship a failing palette silently.
   6. Ask for what is missing in one short message, not one question at a time. Typical gaps: no wordmark,
      no dark-background logo variant, no caption style, no sound preference, no Never rules. Anything still
      unknown goes under "Still to make" in `BRAND.md`.
   7. Validate: `python3 scripts/lib/vp_config.py --validate-kit <kit_dir>`. Fix every FAIL. An SVG wordmark
      with live `<text>` fails: ask the user for an outlined export (or a PNG), see `brand/SCHEMA.md`.
   8. Confirm with the user: summarise the palette (with hex), fonts, wordmark placement, caption style and
      Never list in a few lines and wait for approval or corrections.
   9. Record it: `python3 scripts/lib/vp_config.py --set brand.kit_dir=<kit_dir> brand.kit_status=configured brand.kit_asked_at=<today>`.
   10. Run `./selftest.sh` and show the user the stills and the mp4 in `selftest-out/` (it renders in the new
       style). Ask for approval; adjust the kit and re-render until they approve. Only then plan the video.
4. Every later run: read `<kit_dir>/BRAND.md` and the merged config (`vp_config.py --json`) before planning and
   before rendering, and obey the Never list. The critic loop receives the kit as part of its bar.

To change style later, the user just says so: re-run this procedure, update the kit files, and keep
`kit_status=configured`. To drop a kit, `--set brand.kit_status=none`.

To try the "user has a kit" path without making one, run
`VIDEO_PIPELINES_CONFIG=demo/fixtures/kit-test/config.json ./selftest.sh` (see `demo/README.md`).

## House rules

Read `HOUSE_STYLE.md` before planning, and the SKILL.md of the pipeline you are running. Visual work goes
through `skills/critic-loop` before the user sees it. No em dashes or en dashes in anything you write or put
on screen.
