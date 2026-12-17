# Demo

## The full pipeline on a sample clip

```bash
./demo/run.sh
```

One command, from any folder, after `./install.sh`. The first run needs network (the sample clip, Google Fonts,
Chrome Headless Shell) and takes about 20 minutes on an Apple Silicon laptop; later runs are faster. It downloads a public-domain clip (source, licence and trim
in `SAMPLE.md`), cleans it with autocut, crops it to 9:16, builds a dynamic edit from the committed `plan.json`,
renders it in the house style, runs the QA gates and the sound audit, and writes:

- `demo/out/demo.mp4`: the edit, 1080x1920, about 49 s
- `demo/out/sheet.jpg`: contact sheet, 1 frame per second
- `demo/out/intro_5fps.jpg`: the first 6 s at 5 frames per second
- `demo/out/transitions/`: 5 fps strips around every scene edge and every in-scene graphic's entry and exit, and
  the whole of each headroom move, in and out (16 frames across two rows)
- `demo/out/stills/`: frame 0, every punch landing, the hero word (landing, +8, +25, +45, its exit), every
  graphic's word cues (+8 frames), the last three frames
- `demo/out/qa.txt`: every gate with its result

Your own config is ignored for the demo (it runs on the house style, plus a neutral wordmark for the scenes and
the end card). The pipeline normally stops twice for your approval (the autocut plan and the edit plan); the demo
approves both as committed, plus one hand cut of a pause (see `SAMPLE.md`). `plan.json` names words, not frames (`"at": "waste@18.45"` means the word "waste"
nearest 18.45 s); `resolve_plan.py` turns it into the frame plan the template reads and runs the plan checks.
`scene/` holds the demo's graphics: five in-scene graphics (`fx`, behind or in front of the speaker), two
full-screen scenes and an end card, with the generated images they use in `scene/assets/`. `run.sh` copies them
into the scaffolded project and registers them in the template's `fx` and full-screen registries. Working files
go to `demo/work/` (several GB, safe to delete).

## Brand kit fixture

`fixtures/kit-test/` is a fake brand kit ("Tarnwick Bakery": warm cream base, deep red accent, Playfair
Display headlines, a text wordmark). It exists to show the brand kit path without making a kit of your own.
Its `config.json` points `brand.kit_dir` at the same folder (relative paths resolve against the config file)
and marks the kit as configured.

See the style change:

```bash
python3 scripts/lib/vp_config.py --validate-kit demo/fixtures/kit-test
./selftest.sh                                                            # house style
VIDEO_PIPELINES_CONFIG=demo/fixtures/kit-test/config.json ./selftest.sh  # the fake kit
```

Compare the stills in `selftest-out/` after each run. To use your own kit instead, tell your agent you have
one; the procedure is in `AGENTS.md` ("Brand kit first run") and the fill-in template is `brand/TEMPLATE.md`.
