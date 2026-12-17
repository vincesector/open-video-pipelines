# House style

The rules every pipeline in this repo follows, whichever skill is running. A skill's own SKILL.md adds
rules for its pipeline; where the two disagree, the skill's own rule wins for that pipeline. The look
(colours, fonts, shapes, motion numbers) lives in `style/house.json`, the sections below say how it is used.

Some rules name a tool: the critic loop is `skills/critic-loop`, the sound kit is
`scripts/audio/soundkit`, the QA scripts are in `scripts/qa`.

## Look and tokens

- The default look is a dark base, a mint-teal accent, a coral alert colour and a violet secondary.
  Every colour, font, radius, stroke, blur and motion number comes from `style/house.json`, never from
  a literal in a scene file. Open the file for the current values.
- Tokens: `colors` (base, panel, text, muted, accent, alert, secondary, highlight), `fonts` (display,
  body, caption, emphasis), `layout` (safe margins, headline word cap), `motion` (punch-in and punch-out
  frames, minimum seconds between landings, transition, spring bounce), `audio` (voice loudness, SFX
  gain, music on or off), `shape` (corner radii, pill and card shapes, stroke weights, glass blur,
  glow and shadow).
- All text and accent pairs pass WCAG AA (4.5:1) on both the base and panel colours. A custom palette
  must keep that.
- Fonts are open-licence faces loaded at render time. A face the machine does not have falls back to
  an open face, never to a paid one.
- The wordmark and logo are placeholders until the user supplies their own. No shipped file carries a
  real brand.

## Your brand kit

A kit locks a specific style (colours, type, wordmark, caption look, sound feel and a Never list) on top of
the house look. It lives outside the repo (`brand.kit_dir`) so updates never overwrite it. The first-run
procedure an agent follows is in `AGENTS.md`; fill-in guide: `brand/TEMPLATE.md`; every key explained:
`brand/SCHEMA.md`; a finished one: `brand/example/`. Where a kit and the house defaults disagree, the kit wins.

## Config

- `config.example.json` shows every field. Copy it to one of the places below and change only what you
  want; an empty value means the house default.
- Lookup order, first hit wins: `$VIDEO_PIPELINES_CONFIG`, then `./video-pipelines.config.json`
  in the working folder, then `~/.config/video-pipelines/config.json`.
- `python3 scripts/lib/vp_config.py --json` prints the merged result (house defaults plus the user
  config); `--get a.b` prints one value, for example `--get paths.venvs`.
- `rules_overlay` is a path to a markdown file of the user's own rules (brand wordmark placement, icon
  set, client facts, taste). Every skill reads it before planning and its rules win over the defaults.
  It stays outside this repo.
- The scaffold step copies the merged config into each Remotion project as `brand.json`; the templates
  read it through `brand.ts`, with the house defaults baked in as a fallback.
- `paths.projects_dir` is where per-video folders live; `paths.venvs` is where `install.sh` builds the
  Python environments.

## Pace

- Cut tight. A pause longer than a breath is removed, the word edges stay intact (no clipped
  consonants), and a retake keeps only the last good take.
- A new visual event lands at least every few seconds (`motion.min_seconds_between_landings`), and never
  two heavy effects on one beat.
- The hero number or hero word lands right away and holds longest. Build-ups are fast.
- Each scene carries one idea: one hero number plus one short plain-language line. Spread a multi-beat
  story across more scenes; a single strong stat may be a scene on its own.
- In a set of videos, each piece gets its own visual world and technique, with varied pacing and
  transitions. Share only fonts, a short end sting and the hard rules, so the set does not read as one
  template.
- One batch, one look: pieces cut from the same recording share one grade, one export setting and one
  caption style. Different videos may differ.
- Hooks: write a creative, varied first sentence for every short and mix hook types across a batch
  (context move, contrast or reveal, big number with a twist, question, myth, stake). Never open with
  the flat "someone did X" line, and never name a person in a hook without a two to four word
  descriptor of who they are.

## Layout and text

- Nothing on the speaker's face. A graphic either passes behind them (rotoscoped) or moves clear.
  There is no third option. The opening frame of a talking head shows the face.
- In-scene graphics live in world space, so a camera move scales and shifts them exactly as it does the
  subject, rather than sitting pinned on top like a sticker.
- No code-drawn assets. Objects and icons are generated images. Code does motion, text, UI and charts,
  never illustration.
- No em dashes on screen, ever, in any caption, title or on-screen text.
- Everything on screen must be understandable to a first-time scroller with zero context. Unless a term
  is basic, state it explicitly (what a number is, versus what, for whom) and never imply it.
- Text budget per scene: one headline of at most about 8 words plus at most one short sub-line; chart
  labels of one to three words. Anything longer moves to the caption or another scene. No text blocks.
  Cut sub-labels, footnotes and legends. Less text must not become cryptic.
- Default every graphic to eye candy: colour, symbols, shapes, icons. Never a plain block of text or a
  bare table of names. The asset icon sits left of the asset name, every time.
- Prefer full-screen animated explainers over literal UI screenshots; use real UI only where the UI
  moment is the point.
- Chart markers sit at the true value: the marker for a price belongs at that price, not at the peak.
- When a concept has several parts (legs, stages, ratios), do not rely on spoken numbers. Build the
  diagram step by step in sync with the words, show ratios explicitly with chips or counted icons,
  colour the good and bad zones with labelled break-even points, and keep the diagram on screen under
  the captions. Plan the visual explanation before writing the script.
- Default a graphic to a static image and animate only when motion is the point. Use 16:9 for one idea
  at a glance and 4:5 only for a single hero element.
- Avoid flat clip-art heroes. Animate data over a cinematic backdrop, with real logos small.
- For abstract data graphics (ranges, funnels, cones, charts) prefer generated sprite art plus clean 2D
  code motion over extruded 3D. Never extrude a chart or a volatility cone. Keep 3D for real objects and
  UI.

## Motion

- Design animated scenes in this order: pick the scene that illustrates the beat, split it into
  separate assets (never one flat image), stage them on foreground, mid and background planes with
  occlusion, generate all assets as one cohesive set, and only then add motion. Depth and motion ship in
  the first render, never patched in after feedback. Every element must mean something in the script or
  be cut.
- A zoom is one continuous scale and translate of the same layer, never a wipe to an enlarged copy, and
  it does not breathe in and out between targets.
- Keep background depth static: a soft gradient, fixed blurred colour orbs, layered shadows, faint static
  grain, a vignette. Animate only the foreground. No drifting shapes, scrolling dot grids or sliding grain
  tiles. Only texture-level life is allowed (a grain re-seed boil, a slow in-place light breathe), and
  halftone layers stay static.
- A named motion format (receipt or ticket printing, a counter, a funnel) is either built as the real
  mechanism (body, stepped feed, tear-off) or not used. Never fly small number chips into a hero counter
  to add them up; let the hero count on its own.
- Never use the zigzag shutter transition (panels with teeth closing from top and bottom). Use fade plus
  blur (the default), a plain fade, or a liquid stinger.
- In alpha renders use an opaque outline instead of a blurred glow.
- 3D or animation of anything that exists in the physical world starts with a real-world reference pack
  (photos, footage frames, spec drawings, a 3D model), and a fresh reviewer who did not build it judges
  rendered stills against it. Block only on shape and proportion errors, broken anatomy, broken
  transitions, frozen shots and unreadable text; surface realism is minor, because the bar is premium CG,
  not photoreal. See `skills/critic-loop`, step 0.

## Sound

- Sound comes from the sound kit. `scripts/audio/soundkit` is the default SFX source for every pipeline,
  with one event map (`event_map.json`) and one level (`audio.sfx_gain_db`, -22 dB with the voice at
  -14 LUFS). SFX are audible but never compete with the voice.
- One sound per event, fired at the event time minus the file's peak offset, so the peak lands on the
  frame.
- Music is optional and off by default. When it is on it sits at one constant low level with no ducking
  under the voice, far below the SFX.
- Animated graphics may get a light code-composed ensemble score (plucks, harp, piano, pad, bells; no
  film-scale brass or timpani) combined with beat-synced SFX and UI blips landing within one frame. For
  data stories the music is barely audible. Master that mix around -16 LUFS and do not renormalise it
  upward.
- A premium hero or launch film gets a composed, beat-synced instrumental score, mastered to social
  loudness (about -14 LUFS, -2 dBTP) from licence-clean samples; offer an orchestral and a
  non-orchestral option. A quick data post gets a small understated ensemble (plucks, soft pad, one low
  pulse) at about -16 to -17 LUFS.
- For voiceless graphics mix SFX peaks around -18 to -20 dBFS, impacts about 3 dB softer than ticks, and
  check with `volumedetect`.
- `soundkit.py audit` must PASS before a file goes to the owner. Critics cannot hear, so a human signs off
  the mix.

## Delivery and QA

- QA every render with frame sweeps before calling it done: 1 frame per second as the floor, 5 frames per
  second at every transition, plus a blank-frame scan. A render that skipped this is not done. A file
  size far from its siblings is a tell worth opening.
- Objective gates first: `scripts/qa/dead_frames.py` (no frozen hold over 0.3 s in animation),
  `scripts/qa/smooth_motion.py` (slow zooms and drifts move every frame, evenly), `scripts/qa/beat_grid.py`
  (cuts on the beat when there is music).
- The builder never grades its own work. After the objective gates pass, a fresh critic judges the
  rendered stills on a fixed form (yes or no, at most 5 ranked faults), capped at 2 rounds for a small
  piece and 5 for a hero. See `skills/critic-loop`, which also holds the brief template every new build
  starts from.
- Check every claim on the delivered file, not on the log or the plan. Report what was measured (with the
  number), what was not, and what nobody checked. If the critics never said YES, say so in the first line.
- Frame zero is a finished picture, never a blank or half-built frame.

## Scripts

- No invented numbers. Every figure on screen comes from the facts file or carries an "example" or
  "illustrative" tag. Product facts are checked against live data before they go in a script.
- Check the genre before auditing a script. An explainer defines every term on first mention. An ad may
  deliberately withhold the subject as a curiosity gap that is paid off visually, not verbally. Fact
  accuracy and honest fees bind both.
- In any script, caption or graphic that quotes money figures, state what was actually paid or received
  first, label any larger figure as notional, and never call a notional amount a bet. Run a consistency
  pass so every number has a clear meaning and the numbers add up when read cold by a first-time viewer.
- A script file meant to be read on camera contains only a title per script and the spoken lines.
  Sweeps, fact checks, sources, cues and captions go in a separate notes file, and flags to act on before
  recording go in the message that hands the script over.
