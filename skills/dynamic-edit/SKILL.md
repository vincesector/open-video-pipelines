---
name: dynamic-edit
description: Build a dynamic talking-head edit in Remotion by combining punch-ins, offset reframes, head-tracked captions, rotoscoped depth segments, big-word-behind-subject moments, and full-screen 2.5D animation. Use when the user asks to "edit this video like this", make a talking head "more dynamic", add punch-ins/zooms, put graphics behind the speaker, or build an opener with pizzazz. Expects PRE-CUT footage; a raw take goes to `/autocut` first. Proposes an edit plan for approval before rendering.
---

# Dynamic Edit

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.

A talking head that never moves is dead on arrival. This pipeline decides which
effect earns its place at which second, writes that decision down as a plan the user
can veto, and only then spends the expensive compute.

## Scope: what this pipeline is and is not

Video pipelines must not compete. The discriminator is **is the speaker on camera?**

| Situation | Pipeline |
|---|---|
| Raw, uncut recording | `/autocut` first, then this pipeline |
| **Speaker on camera, wants it dynamic** | **this one** |
| Captions only, simple overlays, or footage without the speaker | `/video-editor` |
| Faceless vertical reel from generated assets | a depth-scene pipeline (R3F), not this one |

This pipeline can mount a full-screen R3F depth scene as a `scene` event in
the plan. It is opt-in per video, only when the user has asked for a full-screen
animated segment. See **Full-screen R3F depth scene, opt-in, when showing beats
saying** below.

---

**Input contract: the footage is already cut.** No silence removal, no filler-word
pass, no jump cuts. If the user hands over a raw take, do not stop: hand it to `/autocut`
and come back with its `clean.mp4`.

**Never skip the plan step.** Rotoscoping costs ~2 minutes per minute of
footage (RVM on the GPU; it was ~30 with the old u2net engine) and a roto window also
means a hand-checked sandwich. A wrong guess that gets caught in a text plan costs nothing; the same
guess caught in a render costs the afternoon.

**Review gates are staged videos, never individual assets or plan pages.** The gates are the
clean cut, the edit pass and the final. Build generated cutouts and component parts straight into
the video without asking for sign-off on each. Show every new cut for approval before moving to the
next stage, and draft or publish only after approval.

---

## HARD RULE: asset icons on screen

Whenever the speaker names an asset (a coin, a company, an index, a commodity...), its logo or icon appears on screen at that word: behind the speaker in a roto window or beside them, highest quality, static or animated. Same for every caption or graphic that names an asset: icon on the LEFT of the word. The icon set is the folder named by `brand.icons_dir` in the user config.

Default every graphic to eye candy (colour, symbols, shapes, icons), never a plain block of text or a bare table of names. Prefer full-screen animated explainers over literal UI screenshots; use real UI only where the UI moment is the point. A chart marker sits at the true value: the marker for a price belongs at that price, not at the peak.

## HARD RULE: no one-side accent borders

No card, chip, lower third or panel gets a thicker or coloured line on one side (border-left accent bar). Uniform border all round, or none. AI-slop tell. Grep for borderLeft before rendering.

## HARD RULE: generous margins around full-screen containers in 16:9

On horizontal (16:9) full-screen scenes, the main card/panel must NOT run nearly edge to edge. A card sitting ~20 px from the frame edges does not look premium: good designers leave gaps where gaps are needed, all around the container. Keep at least ~120 px left/right and ~80 px top/bottom of clear space between the container and the 1920x1080 frame (more is fine), with the caption band and the wordmark also clear of the card. Shrink the card, not the gap. Check a still of every full-screen scene before rendering.

## HARD RULE: one look across a batch

Pieces cut from the same recording (inserts AND shorts, horizontal AND vertical) must go out through ONE shared final export step (same range/colorspace conversion, same grade, same tags: yuv420p tv bt709). Separate templates with their own exports make one format come out lighter and the other darker from the same footage. Before delivering a batch, put a still of the same source moment from each format side by side and check blacks, skin and whites match. Different videos may differ; the rule is about pieces that share a recording. Grade the footage only, never the graphics.

The render and the export must agree on the colour matrix: Remotion renders BT.709 (`--color-space=bt709`, set in the template's `remotion.config.ts` and `render_and_qa.sh`), and the export reads it with `in_color_matrix=bt709`. Remotion 4's default is BT.601 with no matrix tag, which shifts every colour by 4 to 7 dE00 once a player or the export reads it as BT.709. Check `color_space` reads `bt709` on the render, and run `scripts/qa/accent_drift.py` on the delivered file (`demo/run.sh` and `selftest.sh` do both).

## HARD RULE: transitions and SFX level

Never use the zigzag / jagged-teeth shutter (panels with teeth closing from top and bottom). It was
removed from the template. Scene transitions are fade + blur (default), plain fade, or a liquid
stinger. SFX sit under the voice: audible when you focus, never on top of it.

SFX level. Mixes that put the SFX 35 dB under the voice were effectively inaudible, and blind A/B
against the sound kit at the old level +12 dB won. **Current default: the sound kit at that level.**
In the kit's units that is `sfx_gain_db` -22 dB = 0.079 linear on a voice bed at -14 LUFS (SFX
loudest-100-ms RMS about 28 dB under the voice). It is ONE constant, `sfx_gain_db` in
`scripts/audio/soundkit/event_map.json`; `add_sfx.py` scales it to the loudness of the project's own
voice track, so tune it there and nowhere else.

## Workflow

### 1. Inventory the source

```bash
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,r_frame_rate,nb_frames \
  -show_entries format=duration -of default=nw=1 IN.mp4
```

Record orientation, resolution, duration, fps. Two things follow from this:

- **Zoom headroom** = source width / timeline width. A 2560x1440 source into a
  1920x1080 timeline gives 1.33x of free zoom. Past that you are upscaling.
- **Aspect is auto-detected.** `lib/layouts.ts` holds a profile per aspect and
  `resolveLayout(width, height)` picks it. One engine, two profiles, never a
  fork. Offset reframes are disabled in the vertical profile: too little lateral
  room to be worth the zoom cost.

### 2. Detect cuts FIRST

```bash
./.venv/bin/python scripts/detect_cuts.py IN.mp4 --out public/cuts.json
```

Multi-angle footage breaks every temporal assumption downstream, so this runs
before tracking and its output feeds tracking, matting and plan validation.

Single-angle footage returns zero cuts and everything behaves as before, so
there is no reason to skip it.

**The detector misses picture-in-picture transitions.** A gradual switch from a
full-frame talking head into a screenshare-with-PIP never spikes the histogram, so
it goes undetected, and the closing talking-head segment can then track at 0% (the
tracker's continuity gate keeps rejecting the jump from the tiny PIP face). After
running the detector, sample one frame per segment, look at the contact sheet, and
add any kind change by hand to `cuts.json` (keep the auto list under a separate key
for provenance). Then write `segments.json` (`TALKING_HEAD` / `SCREENSHARE`);
the plan needs it, because screenshare gets no punch-ins.

### 3. Transcribe and track

Word-level timestamps, never phrase-level. Reuse the cached transcript if the
source hash is unchanged.

```bash
uv venv --python 3.11 .venv
uv pip install --python ./.venv/bin/python opencv-contrib-python torch torchvision   # matte venv; head tracking runs in the sync venv
# opencv-contrib-python, never plain opencv-python: the optional --refine guided filter needs
# cv2.ximgproc, and having both packages installed breaks it. The matter (RVM) also needs torch.
# The legacy --engine u2net additionally needs `backgroundremover`.

# Node deps: pnpm, never npm. One global store means the second Remotion project on
# this machine costs 0 MB instead of ~600. Output is byte-identical.
pnpm install   # in <project>/remotion; if pnpm is not on PATH use `corepack pnpm install`
# ERR_PNPM_IGNORED_BUILDS about esbuild is expected and harmless: Remotion ships it
# prebuilt and renders work.
./.venv/bin/python scripts/track_head.py IN.mp4 --out public/track.json \
  --cuts public/cuts.json
```

Tracking is cheap (faster than realtime), so always run it even if the plan
ends up not using head-anchored captions. It also feeds punch-in anchoring.

Read `track.json`'s `detectionRate`. Below ~0.9, head-anchored captions and
face-anchored punches are unreliable; fall back to frame-centre and say so.

### 4. Write the plan, then stop

**Read the last three shipped plans first** (the newest `remotion/plan.json` files in the
projects folder, `paths.projects_dir` in the user config). They are what the user approved
and published, and they outrank the prose in this file whenever the two disagree: a plan
built from a prose line like "tracked captions as the cold-open accent" can ship head-tracked
captions the user does not want, when every plan they actually shipped has `trackedUntil: 0`.

**Quality gate before building animated scenes.** Ask honestly: is the animation
I've planned enough to make this video great, not just fine? If yes (it already has a clear idea,
depth, 3D, real motion craft), build it and don't search anything. If no, first think how to improve
it or what new animation would lift it. Only if you still need ideas, look on the web, for example
at product launch films and published animation showcases.

Search once per piece, pull two or three references, then go build. Don't go back online on every
iteration. Borrow the technique, not the whole look, and skip anything made with AI video
generators. If you did search, name the references in the plan.

**Plan the visuals before the words, and give long videos a visual every few seconds.**
In long explainer videos, audit every talking-head stretch longer than about 4 seconds and give it
a purposeful punch, visual cue, 3D element or explainer. Build an everyday metaphor for each
concept for non-expert viewers, open with a visual from second 1, and keep hero text low enough
to tuck slightly behind the speaker's head.

**Multi-part concepts (legs, stages, ratios) are visual first.** Do not rely on spoken numbers:
build the diagram step by step in sync with the words, show the ratio explicitly with chips or
counted icons, colour the good and bad zones with labelled break-even points, and keep the diagram
on screen under the captions.

Produce `plan.json` (schema in `references/plan-format.md`) and show the user a
readable table of it. Include for every entry: the timestamp, the effect,
and the one-line reason it earns its place.

`scene` events (full-screen R3F depth) are part of this schema too, see
**Full-screen R3F depth scene, opt-in, when showing beats saying** below for
the props shape. An optional whole-video `finish` field (grain, vignette) is
documented there as well.

Flag in the plan summary:
- total rotoscoped seconds and the matting time that implies
- any reframe whose required scale exceeds the zoom headroom
- any stretch longer than ~12s with no effect at all

Register the session with the plan review UI (`tools/edvid`) so the user can review and edit the
plan in the browser instead of in raw JSON:

```bash
node tools/edvid/scripts/session.mjs register \
  --projectDir "<project dir>" \
  --pipeline dynamic-edit --phase plan --status awaiting-review
```

Tell the user to open **http://localhost:4820**. **Wait for approval.** There is
no polling watcher for this: stop and wait for them to say they approved it
(the browser gives a copy-paste line to send back once they click approve).

### 5. Scaffold and build

Approval gate crossed: **re-read `plan.json` from disk before doing
anything else.** Disk is truth, never the in-context copy from step 4: the user
may have edited fields (timings, presets, the hero word) from the browser
after approving, and a stale in-context copy would silently undo those edits.

Scaffold with `skills/dynamic-edit/scripts/scaffold.sh <slug> [source.mp4]`. It copies `template/` into
the projects folder, writes `remotion/brand.json` from `python3 scripts/lib/vp_config.py --json`
(colours, fonts, shape tokens, wordmark and logo, read by `src/lib/brand.ts`), and records the repo
root in `.vp_root` so the project scripts find the shared engines. Drop the source into
`remotion/public/` and run only the preprocessing the approved plan actually needs.

**Build order (brief from the `critic-loop` skill, `skills/critic-loop/SKILL.md`).** First reply after approval is three
lines: what the edit will hold, the one thing it must do, what it leaves out. Keep `STATUS.md` (percent
done, next step) and `DECISIONS.md` (calls made without asking) in the project folder so a new chat can
resume from them. Numbers on screen come only from the project's NOTES facts. Before the full build,
render five seconds through the whole chain (`render_and_qa.sh`, colour tags, SFX mux) and open it.
Full-screen scenes go in as grey boxes with their real timing first, then the hero scene to final, then
the rest. QA ends with the fresh-critic pass in `references/qa.md` section 9.

**Design an animated scene in this order:** pick the scene that illustrates the beat, split it into
separate assets (never one flat image), stage them on foreground, mid and background planes with
occlusion, generate all assets as one cohesive set, and only then add motion. Depth and motion ship in
the first render, not patched in after feedback. Every element must mean something in the script or be
cut. A cursor graphic clicks with the tip of the arrow: place the tip inside the target and check it on
a zoomed still.

**Explainer pop-ins** (short full-screen inserts) must not share a fixed opening and closing frame:
each opens and closes its own way, and bridges to the next speaker only when the idea really continues.
One edited file per insert, 16:9 only unless asked.

**Screen and app beats** (product films): the body footage needs animated UI (taps, presses,
count-ups), snappy punch-ins, faster pacing and designed kinetic type instead of subtitle pills. Never put
subtitles over screen moments. Morph a hero mark into measured real UI positions, then cut to real
captures.

**Short clips cut from long recordings:** open on the speaker mid-energy with a 3-7 word headline in
the top third rather than a full-screen card. Keep emphasis as on-video pops (dim and giant word,
speaker still visible) or punch-ins, never a full-frame takeover. Give every clip a head that sets the
topic and a tail that closes it, stitching non-contiguous parts if needed. Jump-cut every filler,
repetition, false start and silence over about 1.2 s. In stacked screen-plus-camera layouts put the
captions in the seam above the head. Pad every cut edge into silence (about 0.2 s) and give the final
word about 0.5 s of tail with a short fade.

**Editorial rules for every video:**
- Open on the speaker's face and let the first full-screen scene enter only after the hook.
- If the gap between two full-screen scenes is under about 1.5 s, hide the face entirely and chain the
  scenes; otherwise hold the face at least 1.5 s.
- Never put a sustained sound bed (room tone, hiss, drone) under the voice, only short transients, and
  energy-scan the SFX stem.
- ffmpeg chain: subtitles last, 30 ms audio fades at joins, `setpts` alignment for overlays, SRT on the
  output timeline.
- A "check the caption" arrow points up when the post text sits above the video.
- Every short gets one standout creative moment.

### 6. Render and QA

QA is not optional and it is not a contact sheet at 1fps. See `references/qa.md`. The last gate is
`soundkit.py audit` on the final file (see Sound design below).
The matte checks in particular are automated for a reason: a 15-frame dropout is
invisible in a sampled sweep and glaring in playback.

### 6b. Fixes after delivery: patch the range, never re-render the video

A note lands after delivery ("the number is behind my head", "there
is a repeat at 0:20"). The fix touches seconds; the video is minutes. Re-render
only the frames the fix touches and splice them into the delivered render:

```bash
scripts/patch_render.sh --base renders/prev.mp4 --replace 0-1049 \
    --render 0-887 --out renders/next.mp4
```

`--replace` is the range of the OLD render to throw away, `--render` the range
of the current plan that replaces it. They differ in length whenever the source
was re-cut (a stumble removed), which is how removed frames are absorbed. The
script verifies the output frame count against what the arithmetic says it
must be and exits non-zero on a mismatch. Nothing outside the patch is re-encoded:
the render range is widened to the base's nearest keyframes and the head and tail
are joined by stream copy, so the splice takes seconds on a 17-minute file. (A
software re-encode of the splice was 185 s; the Apple hardware encoder was slower
still at 290 s, so do not reach for it.)

Same rule for the source: when a stumble has to come out of `raw.mp4` after
the plan exists, do not start with a full re-encode of the source. Encode only
the stretch the render needs (trim to the last frame of the patch range), point
`plan.source` at it, render the patch, deliver, and only then re-encode the full
source in the background for project consistency. Ignoring this once cost three full
17-minute re-encodes for a 35-second fix.

Before any patch render, check the plan with stills, not renders:
`npx remotion still src/index.ts Edit out.png --frame=N` at the frames that
matter (the hero word, the transition, the join). A still costs seconds; a
patch render costs minutes; a full render costs the afternoon.

### 6c. Vertical reel from a 16:9 take

The vertical layout expects a vertical source, so a landscape take is cropped first and every
downstream input is derived from the cropped file:

```bash
scripts/prep_vertical.sh "<autocut workdir>" "$PWD"   # track 16:9, crop 9:16 on the
    # median head x (static window, never a follow crop), detect cuts, track the
    # vertical file, caption words from autocut's verbatim pass with numerals as digits
# write remotion/plan.json with scripts/plan_common.py: beats are (text, hint s,
# preset, hold, reason); landings resolve from words.json BY TEXT, never typed frames
scripts/render_and_qa.sh "$PWD"                        # matte the roto range, render, QA sheets
```

**Multi-word hero on vertical = one word per line, behind the speaker.** Stack the words
(`lines: ["FIRST", "SECOND?"]`); a one-letter word rides with its neighbour, because a lone glyph
vanishes behind the head. It sits in a roto window so the last line passes behind the speaker. On a
close framing the readable band above the head is tiny: keep the stack in the top of the frame, the
first line clear and only the base of the last line tucked behind the crown. Placed lower, the head
swallows the middle letters; check a still at landing+25 and read every line. Prefer one line at a
moderate size when the framing is tight, and measure the head top before choosing `size` and `y`.

Scatter placement on a vertical crop: the body spans roughly the middle of the frame at shoulder
level and the right edge belongs to the platform's action rail, so right-shoulder marks get clamped
inward and hide behind the speaker. Put big marks on one shoulder and the rest upper right above
the shoulder, and check a still.

Captions come from the verbatim (CrisperWhisper) words mapped through autocut's timemap, not from a
general-purpose Whisper pass: in other languages Whisper rewrites mishearings into fluent wrong
sentences. `build_cues.py` chunks them (median 5 tokens, ~1 s) and marks emphasis PHRASES.

Two traps that cost a re-render each: stopping `render_and_qa.sh` mid-matte wipes
`public/cut` (rebuild it), and a plan.json edited after autocut's cut used to leave
a stale `clean.mp4` behind (fixed in `cut_video.py`, which now re-cuts when the
plan is newer; the sweep tell was 12 s of speech after the last caption).

### 7. Ask about cleanup when the user says it is done

The PNG matte sequence dwarfs everything else in the project (a 8s clip is
~350MB) and dead weight should not sit in the user's folders.

When the video is finished and delivered, **ask**: "is this video done? want
me to clean up the intermediates?" On a yes, run `./scripts/cleanup.sh`, which
deletes the matte PNGs, frame dumps, QA sheets, draft renders, the venv and
node_modules, and keeps `plan.json`, the source, `track.json`, `captions.json`
and the final render.

Never run it unprompted. Regenerating a matte costs ~2 minutes per minute of
footage.

---

## Hard rule: nothing on the speaker's face

**No logo, icon, card or graphic may sit on the speaker's face.** Two legal resolutions:
rotoscope the segment so it passes *behind* them, or move it clear. There is no
third option. Shrinking the graphic until it clears the face box across the whole window is the
cheap fix and is preferred over roto unless the graphic is meant to be occluded.

- Measure the face box from the head track before placing anything.
- Side placements anchor by **centre**, midway between the frame edge and the
  face edge. Edge-anchored marks land in the corner and read as "far left".
- In a scatter behind the speaker, keep marks out of the face box but deliberately let
  one or two cross the shoulders. Nothing occluded means the depth never reads.
- Check the whole range. A mark parked behind a cap is occluded for the entire
  beat and never appears at all.

## HARD RULE: grep the transcript for brand names before you render

Whisper mangles proper nouns and the damage is invisible in review because
the sentence still reads fluently: a misspelled brand burned into captions passes every automated check.

After transcribing, ALWAYS grep the token list for every brand, venue, ticker and person the
script names, and keep a table of confirmed corrections (what Whisper writes, what is correct)
for the vocabulary this channel uses. Two tokens that should be one (a brand written as two
words) are fine to merge: the caption layout recomputes. Fix the transcript, not the render.

## HARD RULE: a reframe ships in the same render as the thing it makes room for

A reframe exists to open canvas for a graphic. Rendering the camera move
first, with the canvas still empty, produces an unmotivated zoom next to an empty wall and
gives the reviewer nothing to approve: a zoom to one side with nothing added is not approvable.

Plan the reframes early, by all means: fit them into the punch-free gaps, measure the scale
cost, measure whether the canvas side is actually quiet. But **park them** until the graphic
that fills each one is built, then merge them in one at a time alongside their content.

The same applies to any effect whose whole purpose is to host something else: a rotoscope
segment with nothing passing behind the speaker, or an offset with an empty third. Ship the effect
and its payload together or not at all.

## HARD RULE: every effect has a purpose, an entry word and an exit word

Everything in the edit needs to be for a purpose, to improve the narrative of the video.
Otherwise it is just a bunch of things going up and down with no reason whatsoever.

This covers every event, not only punches: punch-ins, hero words, roto windows, scatters,
full-screen animations, caption emphasis. For each one the plan names three things from the
transcript:

- **Why**: the narrative job (hook, reveal, number, turn, payoff, a thing better shown than said).
  "Keeps it moving" or "it has been quiet for a while" is not a reason; leave the stretch flat.
- **In**: the word it lands on. The move starts before that word so it arrives on it.
- **Out**: the word it leaves after: the end of that thought, the next real pause, or the word
  before a de-escalation ("but", "although", "that said"). Never a frame count or a fixed hold.

A full-screen animation starts where the line it illustrates starts and leaves when the speaker moves on
to the next idea, not when the animation runs out. `plan_common.py` refuses any extra event
without a reason or with typed frames instead of word anchors for its entry and exit. The plan
table shows "lands on X, leaves after Y, because Z" for every row.

## Sound design is part of the edit

Every edit ships with SFX, tied to something visible: a soft whoosh on each transition into and out
of a full-screen animation, a soft impact when a hero word lands, a light whoosh on hard punches, and
the named beats inside each animation (taps, cards, chips, confirmations). No sound without a visible
cause: generic cues on a piece to camera read as cheap and get stripped.

**Sound (every pipeline that makes sound follows this):**
- **Kit first.** Sounds come from the house sound kit, `scripts/audio/soundkit/`
  (processed sounds, tagged, loudness-matched, with measured `peak_time`). Never a loose third-party library
  (fallback only: `add_sfx.py` still accepts `["whoosh/x.wav", volume]` with `--mixkit-library DIR`), never
  non-commercial generators, never ffmpeg-synthesised.
- **Match the sound to the motion.** Pick each effect for what the motion on screen is: rising or growing
  gets a rising pitch or tick-up, landing gets an impact, coins only when money actually drops. If the kit has
  nothing fitting, synthesize one rather than reuse a wrong one.
- **Event to tag map**, one shared file, `soundkit/event_map.json`. `sfx_map.json` names events, not files:
  scene in/out -> `transition-blur`; marker slide / draw-out / light whoosh -> `whoosh-soft`; hero word -> `hero-word`;
  hard punch -> `punch-in`, release -> `punch-out`; card or plane landing -> `card-in`; number, bar, plate landing -> `number-land`;
  hit -> `hit-low`; confirmation -> `chime-soft`; money landing -> `cash`; UI -> `ui-click` / `ui-tick` / `ui-pop`;
  typing -> `type-burst`; paper -> `card-in`; reveal build -> `riser-long`; end card -> `sting-end`.
- **Level:** the default above (`sfx_gain_db` -22 dB at a -14 LUFS voice). Do not scale single cues by hand.
  For voiceless graphics there is no voice to scale against: mix SFX peaks around -18 to -20 dBFS (impacts about
  3 dB softer than ticks) and check with `volumedetect`.
- **Music is optional and OFF by default.** When asked for, or for voiceless animated graphics, it sits at ONE
  constant low level for the whole piece, clearly under the SFX, with NO ducking under the voice:
  `soundkit.py bed music.wav --length S --under voice.wav` (a music file you have the rights to; one constant level, no ducking). Level tweaks are made once, on the bed.
- **Audit gate:** `python3 scripts/audio/soundkit/soundkit.py audit <final.mp4>` before delivery
  (loudness -14 +-1 LUFS, true peak under -1.5 dBTP, no clicks or clipped runs; its sync-to-cuts line is informational on talking heads). FAIL means fix, not ship.

Tools: `scripts/add_sfx.py` (reads the plan plus the event map, resolves kit sounds, fires each at beat minus its
peak_time, copies them to `remotion/public/sfx/kit/`, run AFTER build_plan.py) and `scripts/mix_sfx.py` (mixes the
plan's sfx onto an existing render in seconds, video copied). Check levels by RMS envelopes in the speech gaps, not
by diffing audio. Deliver social finals loudness-normalised to -14 LUFS / -1.5 dBTP (a typical mic records ~-28).

## There is no formula

**The effects below are a toolbox, not a running order.** Nothing here is a
sequence to reproduce. Do not open with a hero word, follow with tracked
captions, drop them low, raise them, then scatter assets, just because a
previous edit did.

Every effect is earned by something in the script: the hook, the turn, the
number, the punchline, the reveal. Read the transcript first, find the beats the
narrative actually has, and only then decide which tool each beat deserves.
Punch-ins already work this way; everything else must too.

Consequences to accept, not work around:

- **A video with no hero word is a valid plan.** Most will have one. Many will not.
- **A video with no rotoscoping at all is a valid plan.** If nothing wants to
  pass behind the speaker, matting is GPU time and a QA pass spent on nothing.
- **A video that is only punch-ins and captions is a valid plan** if the script
  is a straight piece to camera with no reveals.
- **Two hero moments far apart is fine**; two in the same breath is not.

The niche matters too. A trading post, a build-in-public update and a story
piece do not want the same treatment even at the same length.

The user can also direct a specific effect at a specific moment. When they do, that
is the plan for that beat and it outranks anything here.

## Choosing effects

Tools, with the conditions that earn each one. `references/effects.md` has the
measured parameters. Nothing in this list is mandatory.

### Punch-in, the default, use the most

Lands on an emphasis word: a number, a name, a reveal, a punchline. This is the
workhorse and most of a long take's dynamism comes from it.

**HARD RULE: punch-ins are chosen from the transcript, never spaced mechanically.**
They are spaced by transcript: the transcript decides where to punch in and where to punch out.

Read the transcript and find every moment that carries narrative weight. Then place a
punch on each one and check spacing afterwards. Never the reverse. A pass that picks a
target interval and hunts for a nearby word will miss the obvious moments and land on
filler, and it is instantly visible.

**One push per beat.** Land ONE push-in per beat on the word that carries it and hold it across the
whole thought. Never nest an accent bump inside a sustained push. Keep landings at least about 3
seconds apart, and make punch-ins and outs fast (roughly 8 frames in, 12 out at 30 fps for a standard
punch).

**When two phrases are interconnected, the punch goes on the half that carries the
story.** "You did not buy the stock at the strike. You paid a bill priced in the stock."
The second sentence is the reveal, so it takes the punch. The first only sets it up.

**If the caption marks a word as emphasis, that word is a punch candidate.** The two
systems flag the same thing for the same reason, and it is a defect for them to
disagree. A hero word in the captions with no punch on it is a miss.

- **The release is a transcript decision too.**
  A punch-out that is just a countdown after the punch-in reads as a timer. Every
  punch names its release word: the end of the clause or sentence the landing word
  belongs to, the next real pause, or the word before a de-escalation ("but",
  "although"), where the framing settles as the speaker softens. `plan_common.py`
  takes `until` per beat and prints "lands on X, releases after Y"; a plan whose
  reasons only name landing words is not finished.
- The plan timestamp is the **landing** frame. The move starts before the word.
- Rate limit: never two inside 2s. Density of roughly one per 6s over a long take is
  normal when the transcript earns it. Sparse is not safer: a 4 minute take with 9
  punches was rejected as "missing the good opportunities".
- Unmotivated rhythmic zooming is the clearest tell of AI-slop editing, and so is
  motivated-but-missed. Both come from not reading the transcript.
- Anchor the scale on the tracked face, not frame centre, or an off-centre head
  drifts during the move.
- **Screen-share or screen-recording layouts get no punch-ins at all.** The
  screen content is the visual interest; framing stays static.

### Offset reframe, when information needs to live on screen

Subject slides to a third, graphics fill the other side. Use when a point needs
supporting text or numbers held for more than ~2s.

- Horizontal only.
- Check the zoom cost before promising it. Minimum scale is
  `tx/fx` moving right, `(1-tx)/(1-fx)` moving left, where `fx` is the tracked
  face x. Compare against headroom.
- Pick the side by lead room: space goes in the direction the subject faces.
  Facing camera dead-on, subject-left reads "the speaker first, then the evidence";
  subject-right reads "the thing first, then the speaker's read on it".
- **Check the canvas side is visually quiet, not just empty of the subject.** Measure it.
  A bright wall is a terrible backdrop for text no matter how empty it is.

### Caption emphasis, HARD RULE, applies to every pipeline with captions

**An emphasis word changes typeface AND grows. Never one without the other.**
Every time the face changes, that word or segment is larger: not way larger, but enough
that it visibly sticks out. It is not meant to be subtle.

- Scale factor is **1.22** (`shape.text.emphasis_scale`). 1.12 read as a font swap rather than emphasis.
- Row uses `alignItems: 'baseline'` so the larger word grows upward and the line does
  not shift.
- **Emphasis applies to PHRASES, not only single words.** A named strategy or concept is
  emphasised as a whole unit: "poor man covered call", "the wheel", "cash settled",
  "cash secured put", "insurance company". Emphasising one word inside a named thing is
  a miss.
- **Never break a card inside an emphasised run.** A phrase split across two cards
  orphans a function word ("not", "the") alone in the accent face, which looks like a
  bug. The chunker must refuse the break even if the card runs long, then the width
  check catches anything that would actually wrap.

This rule is not specific to this pipeline. It applies to the R3F reel pipeline
and anything else that renders captions. `raw-edit` and `video-editor`
currently have no semantic emphasis at all, so nothing to change there yet, but if they
gain it, it follows this rule.

### No captions over screenshare, HARD RULE

Screenshare stretches (browser, charts, dashboards, with or without a
PIP) get the raw screen and the audio, nothing drawn on top: no captions, no
punch-ins, no cards. Set `captions.silence` in the plan to every SCREENSHARE
range from `segments.json`; `CaptionLayer` drops any cue that starts inside a
silenced range. QA samples at least three frames inside each screenshare range
and confirms no caption is drawn.

### Captions are fixed. Head-tracked captions are off unless asked

Every shipped plan has `trackedUntil: 0`. Keep the fixed lower-third captions with
the emphasis typeface and 1.22 scale. Only set `trackedUntil`
above 0 when the user asks for tracking on a specific video.

### Head-tracked captions, the accent, not the default

Captions anchored to the subject rather than a fixed lower third. Reserve for
the segments that are meant to feel special. Everywhere else, a fixed caption
position is calmer and more readable.

If a punch-in or reframe is active, the caption anchor must inherit the same
transform about the same origin or it slides off the head mid-move.

### Kinetic captions, the cold-open treatment

Words ACCUMULATE on one side of the frame while the subject is reframed to the other. The
phrase builds word by word, holds, then clears for the next phrase.

What actually makes it work, as opposed to just moving:
- Words accumulate, they do not replace each other card by card
- Two faces inside one phrase: plain uppercase sans for connective words, the display serif
  for the words carrying the claim
- The newest word arrives dim and settles, so the eye is pulled to it
- Ragged left edge, lines indent differently
- Brand marks appear INLINE ahead of their word, never centred behind it: an accent-coloured serif word
  on top of a coloured disc is unreadable, and at a legible disc size the mark is hidden anyway

Two hard requirements:
- **Silence the bottom caption for the window.** Two caption systems on one sentence is just
  the sentence twice. `CaptionLayer` takes a `silence` prop for this.
- **Scrim the caption side.** When the emphasis colour is close to the background (a warm accent
  against a warm room), the words that matter most fight the background. Use a directional
  gradient that fades out before it reaches the subject, never a box (`shape.scrim`).

Implementation: `template/remotion/src/lib/KineticCaption.tsx`.

### Assets on a talking head go BEHIND the speaker, all of them

Every icon, logo or object is a `scatter` inside a `roto` window, on the shoulders,
one crossing the speaker. No `logo` cards in front, no labels under anything (the captions
already carry the words). A first pass that mixes cards above the head with cutouts behind
the speaker gets rejected on sight. The roto budget below is therefore 25-30 s on a 90 s reel;
that is the price. Full-screen `depth` scenes carry an opaque textured backdrop plane as their
first layer (z -12, w 22, h 39 at fov 40); a flat `bg` colour reads as "assets pasted on black".

### Rotoscope segments, rationed hard

Graphics passing behind the subject. This is the pizzazz tool.

- **Openers and hero moments only.** Default budget: 15s per video. Warn above
  30s. Above 60s, refuse and ask, because it is never what the user wants.
- Cost: RVM mattes at 16-20 fps end to end (about 2x slower than realtime, ~2 min per
  minute of footage, ~2 GB). The old u2net engine was ~30x slower than realtime, which
  is where the 15s budget came from; it is now about taste and QA, not machine time.
  Renders run at `--concurrency 8` (about 40 fps on 1080x1920, 1.2x faster than 4); the
  scripts fall back to 4 while any matte job holds the machine.
  Revisit the budget with the user before raising it.
- Anything sandwiched must be worth occluding. A shape that passes behind a
  shoulder for no reason is worse than no shape.

### Big word behind the subject, when a line deserves to land

A hero word sandwiched between the base video and the matte, so the subject
occludes it. Requires an active rotoscope segment.

**Earned by:** a hook line, a hard turn, a punchline, a named thing the whole
video hangs on. If no line in the script carries that weight, skip it entirely.

- **Raise it above the head.** A "$1,200" centred at head height fails: the 2 is invisible behind the
  speaker, so it reads as "100". Raise the number above the head a little, still behind the speaker,
  with the number showing above the head. Shipped plans use `size` 0.45 to 0.62 with `y` about -0.2.
  A number must read as the number; no digit may sit fully behind the head. Check a still at the
  landing frame before rendering.
- One word or a short stacked phrase. A sentence is a title card, not a moment.
- It must be a word the speaker actually says, landing on the frame they say it.
- More than one is fine when they are spread far apart and each earns it
  independently. Two in the same passage is a poster.
- Never fill empty frame space with large tiled or repeated semi-transparent words. Fill it with a textured
  substrate (low-contrast printed grid, paper or halftone field matching the cutouts' treatment, locked to
  the plate) plus meaningful elements, and never add decorative furniture (fake tags, invented index
  numbers, meaningless chips) that carries no information.

### Full-screen R3F depth scene, opt-in, when showing beats saying

**Default is off.** Do not propose a `scene` event unless the user has asked for
a full-screen animated segment on this video, any phrasing: "put an R3F bit
here", "make this part a full-screen animation", "show this instead of me
saying it". When they have, propose one, at most two, each on a beat that is
clearly better shown than said, and list each with its `reason` in the plan
so it can be vetoed before the render. **Never add a scene to fill density.**

A `scene` event covers the talking head completely for the window between
`from` and `to`, both absolute frames. Captions keep rendering on top, in
screen space. Shape:

```json
{
  "type": "scene",
  "from": 1240,
  "to": 1315,
  "comp": "depth",
  "transition": "fadeblur",
  "transitionFrames": 10,
  "reason": "why this beat is better shown than said",
  "props": {
    "bg": "#0B0E12",
    "layers": [
      {"src": "scene1/vault.png", "pos": [1.6, -0.5, -4], "w": 5.2, "h": 5.2},
      {"src": "scene1/coins.png", "pos": [-1.9, -1.3, -1.2], "w": 3.4, "h": 3.4}
    ],
    "camera": {
      "fov": 40,
      "stops": [
        {"at": 0, "pos": [-0.9, 0.2, 9.6], "look": [0, -0.2, -2]},
        {"at": 1, "pos": [0.9, -0.1, 8.2], "look": [0, -0.2, -2]}
      ]
    },
    "idle": 0.03
  }
}
```

`comp` is a key in `template/remotion/src/scenes/fullscreen/registry.ts`.
Only `depth` exists today: generated cutout PNGs placed as planes in real 3D
(`pos` is `[x, y, z]` in scene units, negative z is farther away), a camera
that travels through `stops` (`at` is 0 to 1 progress through the window,
sorted ascending), and gentle per-layer yaw/pitch idle so cutouts do not
read as stickers. Text is never placed inside the scene; a word that must
land uses `bigWord` or captions instead.

Design a scene as **data** in plan.json, not as new code. Pick 2 to 4
generated images, place them at three depths (far, mid, near), give the
camera a motivated move across the `stops`. New comps are a separate
engineering task, not a per-video thing.

`transition` defaults to `fadeblur` (fade + blur + a slight scale settle); `fade` is a plain
fade. `transitionFrames` defaults to 10, spent inside the window at each end. **The zigzag
"teeth" shutter is BANNED and was deleted from the template: it looks cheesy.** Allowed: fade blur,
plain fade, or a liquid stinger built as its own component.

Reference pointers:
- Camera FEEL, not R3F code: a motion blueprint for the project (motion floor, hop timing, push
  amounts, failure modes) if the user keeps one.
- Working R3F code: `template/remotion/src/scenes/fullscreen/DepthScene.tsx` is the minimal pattern.

Non-negotiables:
- **Objects and icons are generated images, never code-drawn or SVG.** Code does
  motion, text, UI, containers and charts. Nothing else.
- **Abstract data graphics (ranges, funnels, cones, charts) use generated sprite art plus clean 2D code
  motion, never extruded 3D.** Keep 3D for real objects and UI.
- Text stays 2D in screen space, on top of the depth. World-layer text goes soft.
- Cutout idle motion must be in perspective (yaw and pitch, not just Y-bob and
  Z-spin), or cutouts read as stickers.
- Camera moves are motivated. Redesign for depth, never port a flat scene.
- In 2.5D scenes keep the background depth static (soft gradient, fixed blurred colour orbs, layered
  shadows, faint static grain, vignette) and animate the foreground. Texture-level life is fine (grain
  re-seed boil, a slow in-place light breathe); drifting shapes and scrolling grids are not.

---

## Density: bounds, not quotas

These are guard rails for sanity-checking a plan you already derived from the
script. They are **not** counts to fill. A plan that comes in under them because
the script did not earn more is a good plan, not an incomplete one.

| Video length | Punch-ins (ceiling) | Reframes (ceiling) | Roto seconds (ceiling) |
|---|---|---|---|
| Under 30s | ~5 | 1 | 6 |
| 30-90s | ~12 | 3 | 12 |
| 90s+ | ~1 per 6s | 1 per major section | 15, opener only |

The only floor worth keeping: more than ~12s with no motion event at all usually
means a beat was missed. Check the transcript again before adding one anyway. If
the script really is flat there, leave it flat.

---

## Hard-won gotchas

These cost real time to find. Do not rediscover them.

- **Every stacked layer must be its own `AbsoluteFill`.** `OffthreadVideo` and
  `Img` render statically positioned elements, which paint below any absolutely
  positioned sibling regardless of DOM order. A graphic then jumps in front of
  the matte meant to occlude it, and it looks exactly like an alpha failure.
- **Never use `backgroundremover -tv`.** Its video muxer wrote the RGB image into
  the alpha plane on 15 of 180 frames. `-wn 1 -gb 1` makes it worse. Use
  `scripts/matte_frames.py` (RVM by default), which drives the model sequentially and
  writes PNGs. `--engine u2net` is the previous engine, kept for one release.
- **Some ffmpeg builds cannot encode VP9 alpha.** They advertise `yuva420p` and
  silently write `yuv420p`. PNG sequences sidestep it entirely.
- **MediaPipe 1.0 deleted `mp.solutions`.** Every tutorial online is dead. Use
  `mediapipe.tasks.python.vision.FaceDetector` with the bundled `.tflite`.
- **MediaPipe lives in the sync venv, not the project venv.** `track_head.py` re-runs itself under
  `<paths.venvs>/venvs/sync` (mediapipe 1.4.0, built by `./install.sh`), the same way `detect_sync_mouth.py`
  does. Do not install mediapipe in the project `.venv`: older pins need numpy<2 and clash with
  `requirements/matte.txt`.
- **Use `translate + scale`, never a shifted `transform-origin`,** for reframes.
  The origin form divides by `(1 - s)` and blows up as the move starts.
- **Always pass `--cuts`.** Without it, multi-angle footage smears the head
  anchor across every shot change: measured 0.110 of frame height wrong (211px
  at 1080p) for 5 frames after each cut, so a head-anchored caption visibly
  slides after every angle change. With it, 10 bad frames became 2.
- **Boundary detection is not frame-exact.** A one-frame blend put the histogram
  spike at 1556 while the face jumped at 1557, and that single frame reintroduced
  the whole smear. The tracker guards +/-2 frames around every boundary rather
  than trusting the index.
- **Lock a reframe to the landing-frame face position.** Recomputing per frame
  makes the camera chase the subject and reads like a cheap gimbal.
- No em dashes in any on-screen text.

## Theme: brand.json and shape tokens

The template reads its colours, fonts and shape (card and caption radii, strokes, shadow recipes,
scrim, transition frames, emphasis scale) from `remotion/brand.json` through `src/lib/brand.ts`, with
the house defaults from `style/house.json` baked in as fallback. Change the look in the user config,
not in the components. `LogoCard` with an empty `logos` list draws the brand mark: `brand.logo` if set,
else the brand name (or `brand.wordmark`) in the display font with a circle monogram.

## Asset sourcing order (STANDING RULE)

Whenever this pipeline needs an asset (ornament, texture, icon, prop, background, logo), check in this order. Do not skip to generating.

1. **The user's own asset library FIRST**, if they keep one (a template or stock library on disk). Search it
   in every language its filenames use; an English grep on a foreign-language library looks empty and is not.
2. **Real object or brand logo the library lacks: look ONLINE next.** Wikimedia Commons carries clean single-colour SVGs for most brand marks. A generated approximation of a real logo reads as recognisably wrong.
3. **Only then generate** with an image generator (check the invocation for silent-failure gotchas first).
4. **Never draw an object in code.** Arrowheads especially: an arrow is always an asset, never SVG.

Copy assets OUT into the project and normalise spaces out of filenames. Note `.alpha.mp4` files are NOT RGBA: each is a separate greyscale luma matte paired by filename to a colour sibling.
