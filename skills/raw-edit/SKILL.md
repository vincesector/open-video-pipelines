---
name: raw-edit
description: Take raw, uncut footage plus a script.md with beat headings and turn it into a reviewable cut, then a styled Remotion edit. Use when the user hands over raw footage (multiple takes, false starts, retakes) and a script with `## BEAT` headings, or asks to "cut this footage to my script", "find the takes for this script", or "/raw-edit". Starts from uncut footage WITH a script; raw footage without a script (silences, flubs, mic sync) goes to /autocut instead. If the footage is already cut, stop and use /dynamic-edit or /video-editor.
---

# Raw Edit

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.

Script paths below are relative to the repo root (or to wherever the skills are installed).

Raw footage plus a script becomes a cut the speaker can approve, in their words, on
their timing. This pipeline finds where the speaker actually said each beat (usually
more than once), proposes cut points that snap to silence, and waits. It
never guesses past an approval gate.

It is the agent side of the `raw` pipeline in the local edvid control room
(`localhost:4820`, source in `tools/edvid/`). This skill never touches the web app, it
only writes the files the app reads: `edit.json`, `session.json`, and the
`~/.edvid/sessions.json` registry.

## Scope: what this pipeline is and is not

Several video pipelines exist and they must not compete. Discriminator: **is the
footage already cut?**

| Situation | Pipeline |
|---|---|
| **Raw footage (retakes, false starts) plus a script** | **this one** |
| Raw footage, no script, just sync, silences and flubs to clean up | `/autocut` |
| Pre-cut footage, speaker on camera, wants it dynamic | `/dynamic-edit` |
| Pre-cut footage, captions/overlays only, or not a talking head | `/video-editor` |

The two raw-footage rows split on one thing: a `script.md` to cut against
means this pipeline; no script, just sync, silences and flubs, means
`/autocut`.

This pipeline does not reframe, track the speaker's head, rotoscope, or split-screen.
`editType` ships one value, `"limpa"` (clean cut, captions, optional headline
card, optional zoom, optional music bed). No split-screen component exists
anywhere in this codebase and none gets built here. Tracking-based moves are
`/dynamic-edit` tech (`track_head.py`, real matting, real QA) and are
explicitly out of scope for raw v1.

## Preconditions -- refuse without these

1. **Raw footage**, a real video file. If it looks already cut (hard cuts back
   to back, no retakes, no false starts) say so and point at `/dynamic-edit` or
   `/video-editor` instead of running this pipeline on the wrong input.
2. **`script.md`**, beat headings as `## LABEL` (e.g. `## HOOK`, `## QUEM`,
   `## PROVA`, `## FECHO`), free text under each heading: the line(s) the speaker
   intends to say for that beat. This is the ONLY input format this skill
   parses. A body line starting with `HEADLINE:` marks that beat's headline
   text (optional, used in Fase 2 -- see below).

   ```markdown
   ## HOOK
   Pedi isso aqui, né, direto no editor.

   ## PROVA
   HEADLINE: FEZ TUDO SOZINHO
   Fez isso daqui.
   ```

Missing either: tell the user exactly what's missing and stop. Do not infer beats
from the footage itself and do not invent a script.

## Workflow

### 1. Set up the project, check for resume

Project folder: `<paths.projects_dir>/<slug>/` (`python3 scripts/lib/vp_config.py --get paths.projects_dir`; same convention as
`/video-editor` and `/dynamic-edit`).
Every phase below checks for its own terminal artifact first (`edit.json`
with the keys that phase writes, `cut.mp4`, `transcript.cut.json`) and skips
straight to the next step if it already exists and parses. Never assume you
are starting from zero just because you were just invoked; a killed session
resumes from disk.

Clone the source into the project rather than reading it in place:

```bash
cp -c "<raw file>" "<project>/source.mp4"
```

`-c` is an APFS clone (copy-on-write, instant, zero extra disk even for an
850MB OBS capture). Falls back to a normal `cp` if the source volume doesn't
support cloning. Quote every path; recorder filenames like
`2026-08-03 16-42-45.mp4` contain spaces.

### 2. Probe, then transcribe

```bash
python3 skills/video-editor/scripts/probe.py "<project>/source.mp4" --out "<project>/edit/probe.json"
python3 skills/video-editor/scripts/transcribe.py "<project>/source.mp4" --out-dir "<project>/edit/transcribe"
python3 skills/video-editor/scripts/retranscribe_slices.py "<project>/edit/transcribe"
```

`probe.json` gives `fps`/`width`/`height`/`duration_s` for `edit.json`'s top
level. `transcribe.py` writes word-level `transcript.json` plus
`transcript.flags.json` (stretched / gap / dedupe words) and never edits
anything itself -- it only detects. `retranscribe_slices.py` re-transcribes
the flagged windows in isolation and writes `transcript.repaired.json`; use
the repaired file for beat-location if it exists, the raw one otherwise.

### 3. Locate beats

```bash
python3 skills/raw-edit/scripts/locate_beats.py "<project>/script.md" \
  --transcript "<project>/edit/transcribe/transcript.repaired.json" \
  --flags "<project>/edit/transcribe/transcript.flags.json" \
  --fps <fps from probe.json, rounded> \
  --duration <duration_s from probe.json> \
  --out "<project>/edit/beat-candidates.json"
```

This is a MECHANICAL locator, same philosophy as `zoom_picker.py`: it scores,
it does not decide. For every beat it finds every plausible take (retakes
cluster into separate candidates, not one smeared match), snaps each
candidate's in/out to the surrounding word gaps (150ms pad before the first
matched word, 200ms after the last, clamped so the pad only ever eats into
silence, never into a neighboring word), and marks the top-ranked one
`recommended`. Read the printed table. For every beat:

- If there is one strong candidate, that is the pick.
- If there are several (a retake), the ranking already prefers a higher
  match, then fewer stumble flags, then the latest take chronologically (in
  practice: the fix usually comes last). Override the recommendation when a
  cleaner take covers the same content and the top pick doesn't.
- **Any candidate with `stumble_flags` populated carries a word longer than
  1.2s inside its span.** This is a standing rule and the #1 predicted
  failure mode of this whole pipeline: whisper hides a stumble by stretching
  the timestamp of a neighboring word instead of marking a gap, so a stretch
  flag is often a hidden re-take-in-place, not a slow word. Listen to that
  span (or read the surrounding words) before proposing it. Prefer a clean
  alternate over a flagged top pick whenever one exists.
- Low-ratio candidates (roughly under 0.6, two or three words matching out of
  a longer line) are usually noise from common short words appearing
  elsewhere, not real alternate takes. Use judgment before promoting one to
  `alternates` -- don't paste every row the script prints into the JSON.

Build each beat's final `{id, in, out, text, alternates}` from this output.
`alternates` holds the takes you rejected, each with a one-line `note` (why
it lost: false start, earlier attempt, stumble). `text` is the transcript of
the KEPT take, display-only -- it renders nowhere, retyping it does nothing
(this is why Fase 1 never ships editing it).

### 4. Write edit.json and session.json, then STOP

```jsonc
{
  "source": "source.mp4", "fps": 30, "width": 2560, "height": 1440,
  "beats": [ /* from step 3 */ ],
  "style": {
    "editType": "limpa", "accent": "<colors.accent>",
    "captionStyle": "batida", "headlineStyle": "anton-block",
    "zoomAuto": true, "music": false, "notes": "..."
  }
}
```

`style` ships with defaults on this first write -- the user edits them in the
Estilo tab later, this pipeline does not ask upfront. Defaults: accent
`colors.accent` from the config (`python3 scripts/lib/vp_config.py --get colors.accent`,
falling back to `style/house.json`), `captionStyle` `"batida"` (the karaoke workhorse,
see `references/caption-styles.md` for the full nine-style catalogue and
picker rule), `headlineStyle`
`"anton-block"` (deliberately a different family than the captions, so a
headline reads as a distinct register, not a bigger caption). `music: false`
unless a real bed file already exists in the project -- there is no bundled
music-bed library, so defaulting it on would be a toggle with nothing behind it.

Write both files (use the helper so writes are atomic and `createdAt` is
preserved on re-writes):

```bash
python3 skills/raw-edit/scripts/edvid_io.py session --project "<project>" \
  --pipeline raw --phase cut --status awaiting-review
python3 skills/raw-edit/scripts/edvid_io.py register --project "<project>" --pipeline raw
```

(`edit.json` itself: write it directly, `json.dump(..., indent=2,
ensure_ascii=False)` -- keep the Portuguese accents literal, don't escape
them.)

Show the user a table, not the JSON: one row per beat, timestamp range, the kept
line, and a one-line note for any beat that had a real retake. Then tell them
to open **`http://localhost:4820`** and select this project, or reply here
once the review is done there. **STOP. Do not poll, do not sleep-loop waiting
for approval.** The plan that governs the whole edvid app deliberately cut an
agent-side polling watcher (`until grep -q approved; do sleep 2; done`) --
it holds a process open for however long the review takes and churns if the user walks
away. The browser shows the user a copy-paste "continue" line after he approves;
that, or the user telling you directly, is what resumes you.

### 5. On Fase 1 approval: re-read, then assemble

**Before doing anything else, re-read `edit.json` and `session.json` from
disk.** Never act on the copy you wrote in step 4 from memory. The user may have
dragged a beat boundary, swapped in an alternate, or deleted a beat entirely
in the panel while you were stopped; disk is truth, always, after every
approval gate. This is the single rule that prevents the real stomp vector in
this system, which is your stale memory, not a simultaneous write.

```bash
python3 skills/raw-edit/scripts/edvid_io.py session --project "<project>" --status rendering
python3 skills/raw-edit/scripts/assemble_cut.py "<project>/edit.json" "<project>/source.mp4" \
  --out "<project>/cut.mp4"
```

`assemble_cut.py` ALWAYS re-encodes (`trim`/`atrim` + `concat`, one ffmpeg
pass, libx264 crf 17 veryfast). **Never `-c copy`** -- stream copy snaps every cut to
the nearest keyframe and silently moves boundaries the user just approved. This is
non-negotiable across the whole edvid system, not a raw-edit-specific
preference.

### 6. Re-transcribe the cut

```bash
python3 skills/video-editor/scripts/transcribe.py "<project>/cut.mp4" --out-dir "<project>/edit/cut-transcribe"
python3 skills/video-editor/scripts/retranscribe_slices.py "<project>/edit/cut-transcribe"
cp "<project>/edit/cut-transcribe/transcript.repaired.json" "<project>/transcript.cut.json"
# fall back to transcript.json if no repair was needed / possible
```

**Every Fase 2 time is a CUT frame, timed against this transcript, never
remapped from the source transcript.** Beats can move, alternates can swap,
padding differs per boundary -- the only trustworthy clock for anything after
the cut is the cut's own audio. Before touching Fase 2, watch or skim
`cut.mp4` itself; this is the point in the plan where the user reviews the real
assembled file, not the virtual scrub the panel showed him in Fase 1.

Known limitation, found while building this: re-transcribing a very short,
isolated clip (a single beat can be under a second) is measurably less
reliable than the original full-context pass -- occasional mis-heard words
and, rarer, a short hallucinated filler word at a segment's start, right
after a hard cut into near-silence. Neither is caught by `transcribe.py`'s
existing stretched/gap/dedupe flags (they're not stretched, not gapped, not a
literal repeat). This is why Fase 2 ships caption word text as editable --
treat that as the intended safety net for this specific gap, not a nice-to-have.

### 7. Fase 2: build the visual proposal, then STOP again

```bash
# only if style.zoomAuto is true AND the footage has a talking_head run --
# screen-recordings and screenshare get zero zooms, by design
python3 skills/video-editor/scripts/layout_sweep.py "<project>/cut.mp4" \
  --out-dir "<project>/edit/cut-layout" --interval 2
# visually confirm the candidate before trusting it (see script interface notes below),
# then: cp edit/cut-layout/layout.candidate.json edit/cut-layout/layout.json
python3 skills/video-editor/scripts/zoom_picker.py "<project>/transcript.cut.json" \
  --layout "<project>/edit/cut-layout/layout.json" --fps <fps> --out "<project>/edit/zooms.json"
# prune every candidate by hand against what was actually said and against the
# confirmed layout runs -- see script interface notes, short clips have a real
# coverage-gap failure mode here

python3 skills/raw-edit/scripts/build_visual.py "<project>" \
  --cut-transcript "<project>/transcript.cut.json" --fps <fps> \
  [--zooms "<project>/edit/zooms.json"] \
  [--music-file assets/bed.mp3 --music-volume 0.18]

# music: separate step, run AFTER build_visual.py (never before -- build_visual.py's
# write replaces the whole `visual` key, so running it after fetch_music.py would
# wipe the music it just wrote). Only does anything if style.music is true.
python3 skills/raw-edit/scripts/fetch_music.py "<project>" --mood "calm confident"
```

`build_visual.py` read-modifies-writes `edit.json`: it only replaces the
`visual` key, `beats` and `style` are left exactly as they are on disk. This
is rule 1 of the shared plan applied to the agent's own writes, not just the
panel's -- never regenerate the whole file from your in-context copy here
either.

Headlines come from `HEADLINE:` markers in `script.md`, one per beat that has
one, landing at that beat's own start in the CUT timeline, 2s hold by
default. Inserts stay empty -- there is no asset browser in raw v1, proposing
a B-roll file that doesn't exist would violate the honorability rule (JSON
that renders nothing is worse than no JSON).

**Zooms.** `--zooms` only does anything if `style.zoomAuto` is true; if it's
false, `build_visual.py` writes zero zooms even when a reviewed `zooms.json`
is passed in, no exceptions. When it does run, it enforces the hard rule of
**one push per beat**: candidates are grouped by which beat's CUT-frame range
their anchor word falls in (`at` is `frame_peak_start` -- the zoom lands ON
the anchor word, never before it), and only the highest-scoring candidate per
beat survives; the rest are dropped, not merged. A candidate's `hold` is also
clamped to its own beat's end, so a punch never bleeds its scale into the
next beat's footage -- some beats here run under 1.5s, shorter than
`zoom_picker.py`'s own ~2s default hold. A further minimum-gap pass
(`MIN_ZOOM_GAP_S = 3.0` in `build_visual.py`) catches the case where two
short beats sit back to back and each gets a (correctly one-per-beat) pick
that's still too close to the other's. None of this replaces the by-hand
review step above -- `build_visual.py` does not call `zoom_picker.py` itself,
on purpose, so the review stays a real step a script can't skip.

**Music.** `fetch_music.py` is a separate script, not a `build_visual.py`
flag, because it does real work (a network call, a file download) that
`--music-file` (a plain local-path passthrough, still supported for a bed
that's already sitting in the project) does not. It respects `style.music`
the same way zooms respect `zoomAuto`: false means it does nothing, no
network call at all. `--mood` is free text ("calm confident", "upbeat
determined") describing the beat the user wants under this edit; every query gets
organic/acoustic bias terms appended before it reaches Pixabay, because
the house preference is real instruments, not electronic, and that bias
is deliberate (see the script's own docstring, don't remove it). Downloads
land in `<project>/assets/`, cached by a filename derived from `--mood`, so
running it again with the same mood string skips both the download and the
API call. Needs the `PIXABAY_API_KEY` environment variable -- missing key, no results, or a request failure all
exit cleanly and write no music. A bed is optional; nothing here is worth
crashing the pipeline over.

Pixabay was chosen over Jamendo (free tier is non-commercial only, wrong
license for commercial content). Music cached by an editing app is that
app's licensed catalogue and is never used here.
One caveat worth knowing before touching this script again: Pixabay's public
docs (`pixabay.com/api/docs/`) document only the image and video search
endpoints, not audio -- verified by reading the actual page, not assumed.
`https://pixabay.com/api/audio/` is nonetheless a real, live endpoint (a bad
key gets the same structured `[ERROR 400] Invalid or missing API key` reply
the documented endpoints give, not a 404), so `fetch_music.py` uses it, but
the exact JSON field name for a track's download URL is an educated guess
from Pixabay's documented image/video shapes, not confirmed against a real
key -- none was available while building this. If a real run's parsing fails,
the script prints the raw hit JSON instead of guessing wrong into `edit.json`;
fix `FIELD_CANDIDATES` at the top of the script from what that print shows.

Once a bed lands in `<project>/assets/`, measure its grid before locking zoom/insert
timing against it:

```bash
<paths.venvs>/mlxaudio/bin/python3 scripts/qa/beat_grid.py \
  "<project>/assets/<bed>.mp3" --fps <fps> --json "<project>/assets/beat_grid.json"
```

Beats here are narration beats first, the music bed sits under them at low volume, not the
other way round -- don't move a beat boundary to chase a downbeat. Use the grid only to nudge
a zoom or insert `at` that already lands within a frame or two of a beat/downbeat onto it
exactly, so a cut that was already close to the music reads as deliberate instead of close.

```bash
python3 skills/raw-edit/scripts/edvid_io.py session --project "<project>" --phase visual --status awaiting-review
```

Show the user what changed (caption count, any headline text, zoom count, music
on/off) and STOP the same way as step 4.

### 8. On Fase 2 approval: re-read, scaffold, render

Re-read `edit.json` from disk first, same rule as step 5 -- the user may have
edited caption words, headline text/timing, insert nudges, or music volume in
the panel.

```bash
mkdir -p "<project>/remotion"
cp -R skills/raw-edit/template/. "<project>/"
# brand.json: merged user config (colours, fonts) read by src/lib/brand.ts;
# without a user config the template's own house-default brand.json stays.
python3 scripts/lib/vp_config.py --json > "<project>/remotion/brand.json" \
  || cp style/house.json "<project>/remotion/brand.json"
cp -c "<project>/source.mp4" "<project>/remotion/public/source.mp4"
cp -c "<project>/edit.json" "<project>/remotion/edit.json"
# only if fetch_music.py (or a manually supplied bed) wrote something to <project>/assets/ --
# MusicBed.tsx and InsertsLayer.tsx both resolve their file paths via staticFile(),
# which is relative to remotion/public/, not the project root
if [ -d "<project>/assets" ]; then
  mkdir -p "<project>/remotion/public/assets"
  cp -c "<project>/assets/"* "<project>/remotion/public/assets/"
fi
cd "<project>/remotion" && pnpm install
```

`remotion/edit.json`, `remotion/public/source.mp4`, and `remotion/public/assets/*`
are clones of the project-root files at scaffold time, not a live link --
**re-run the `cp -c` lines above after any later edit.json or assets/ change**
before previewing or rendering, or Remotion Studio hot-reloads a stale copy.
(Re-running the `cp -R` of the whole template is also safe and idempotent; it
only ever touches template code, never `edit.json` itself once it exists.)

```bash
pnpm run studio    # review live, or:
pnpm run draft      # crf 28, scale 0.5, fast checking render
pnpm run render     # crf 18, only after the user is happy with the draft
```

After `pnpm run render`, run the freeze gate on the output:

```bash
python3 scripts/qa/dead_frames.py "<project>/renders/final.mp4" --json "<project>/renders/dead_frames.json"
```

This is talking-head footage, so treat a FAIL on the still%/longest-hold line
as expected, not a defect -- the speaker is never truly still. Read the hold list
instead: a hold over 0.6s there is a headline, insert or zoom that held past
its own timing. Flag it to review, don't abort or re-render over it alone.

**Reopening Fase 1 after this point invalidates `visual`.** If the user nudges a
beat boundary after Fase 2 has already been proposed, treat the existing
`visual` block as stale (captions/headlines/zooms were all timed against the
transcript of the OLD cut) and warn him before re-running step 5 onward: the
cut, the transcript, and the whole visual block all need to regenerate
together.

## Script interface notes (read before calling any of these)

Every script below is `skills/video-editor/scripts/` unless noted.
Two didn't fit and are not used:

- **`beat.py` -- not used.** It's a heartbeat-JSONL logger for
  `video-editor`'s parallel fan-out phases (scene briefs, asset generation)
  with a watchdog that restarts stalled workers. raw-edit is a serial,
  gate-based pipeline with no fan-out and, per the edvid plan, no
  agent-side watcher of any kind. Nothing here needs it.
- **`scaffold_remotion.py` -- not used.** It scaffolds `video-editor`'s OWN
  Remotion template (`VideoComp.tsx`, `engine.tsx`, `ZoomTrack.tsx`,
  fetch-based `captions.json`) and is hardcoded to that skill's own
  `templates/remotion` directory. raw-edit needs `edit.json` statically
  imported (so Remotion Studio hot-reloads it), which is a different shape
  entirely -- see `skills/raw-edit/template/`, copied with plain
  `cp -R` the same way `/dynamic-edit` copies its own template.

The rest were used as-is and fit, with two real gotchas found while testing
end to end on real footage:

- **`layout_sweep.py` on a short `cut.mp4` has a coverage-gap.** It samples
  at a fixed interval from t=0 and does not force a final sample near the
  true end, so a 13s cut at the default `--interval 15` (or even `--interval
  3`) can leave several seconds at the tail with no confirmed run at all.
  `zoom_picker.py` fails OPEN on an unresolvable run (`run is None` does not
  match its `"screenshare"`/`"both"` exclusion, so an uncovered-tail
  candidate survives the filter that would have correctly rejected it on
  covered footage). Verified on the test clip: a screen-recording with zero
  talking-head content produced one zoom candidate anchored in the
  uncovered tail. Use a smaller `--interval` on short cuts (duration/6 or
  finer) and manually reject any zoom candidate whose anchor falls after the
  last confirmed run boundary.
- **`retranscribe_slices.py`'s final dedupe can drop a real repeated word.**
  Its `dedupe()` runs across the whole spliced word list, not just its own
  repaired windows, and collapses any same-word pair under 0.45s apart --
  including a genuine emphatic repeat like "Muito, muito top" ("very, very
  cool"), which is common, deliberate Portuguese phrasing, not a whisper
  artifact. Verified on the test clip: the repaired transcript silently lost
  the first "Muito,". Not fixed here (it's a shared script, out of this
  skill's scope to change) -- caption word text is editable in Fase 2
  specifically to recover from exactly this class of transcription error, so
  treat any repeated-word beat as worth a second look before proposing
  captions built from the repaired transcript.
- **`zoom_picker.py`'s `--min-gap` is a flat time gap across the whole clip,
  not beat-aware** -- it has no concept of raw-edit's beats at all (it's a
  video-editor script; the layout sweep it scores against runs on `cut.mp4`
  as one continuous timeline). `build_visual.py` adds the beat-awareness on
  top, after the agent's by-hand review: one push per beat, `hold` clamped to
  the beat it lands in. See step 7.

## What the UI owns vs. what the agent owns

So a future run of this skill doesn't fight the panel:

**UI owns (the user edits these directly, re-read before you touch the file
again):** beat in/out (drag + word-gap snap, or a modifier-key freeform
override), swapping in an alternate take, deleting a beat, caption word text
(edit + delete), headline text/at/hold, insert at/hold nudge, music
volume/on-off, every `style` field.

**Agent owns:** locating beats and their alternates in the first place,
assembling `cut.mp4`, re-transcribing it, proposing the initial `visual`
block (captions from the transcript, zooms from `zoom_picker.py` reviewed by
hand, headlines from `script.md`'s `HEADLINE:` markers), and every write to
`session.json` / the registry.

Neither side retypes caption text into new timing, reorders beats, or swaps
an insert's file -- none of that ships in raw v1 (retyping renders nothing;
reordering and file-swapping need machinery this pipeline doesn't have yet).
Route those asks to Observações rather than improvising a fake version of
them.

## Sound (house sound kit)

Applies whenever this pipeline puts a sound on the video. Music stays off here: `style.music` is `false` unless the user asks, and `fetch_music.py` is the old bed route, kit beds are the new one.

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
- **Music:** optional, off by default. When used it sits at ONE constant low level under the whole edit: no ducking, no volume
  automation under the voice. `soundkit.py bed music.wav --length S --under voice.wav` (a music file you have the rights to) only when the user asks.
- **Audit gate:** `python3 scripts/audio/soundkit/soundkit.py audit <final.mp4>` must PASS before
  the file goes to the user (-14 +-1 LUFS, true peak under -1.5 dBTP, no clicks, no clipped runs).

## Look rules (apply to every headline, caption and overlay this pipeline draws)

- No card, chip, lower third or panel gets a thicker or coloured line on one side (border-left accent bar). Uniform border all round, or none. Grep for `borderLeft` before rendering.
- Exit animations fade the whole frame together (never the containers while the title stays), and a graphic ends on its full composed frame, held.
- Pieces cut from the same recording share one grade and one final export step (same range, colourspace and tags: yuv420p tv bt709). Different videos may differ.
- Never hardcode an absolute second for a graphic in a re-cuttable video: derive every time from a word anchor, and grep for absolute times before shipping a re-cut.

## Hard rules

1. **Mutate in place, never re-emit.** Every write after the first is a
   read-modify-write on the existing `edit.json`. Never regenerate the whole
   file from an in-context copy, not even when only one field changed.
2. **Re-read from disk after every approval gate**, before writing or
   rendering anything. This is not a suggestion, it's what makes the baton
   protocol hold.
3. **Never `-c copy` on cut assembly.** Always re-encode.
4. **`editType` is `"limpa"` only.** Do not build a second value's worth of
   rendering, even a stub -- an option that exists in the schema but renders
   nothing is worse than no option (honorability rule).
5. **Fonts load via `@remotion/google-fonts` only**, never a local file path,
   even for families that are also installed on the machine.
   The local copies are irrelevant to what Remotion
   renders and referencing them breaks portability.
6. **No agent-side polling watcher.** Stop and wait for the copy-paste
   continue line or for the user to say so directly.
7. Quote every path. Recorder filenames with timestamps and
   `<projectDir>` can contain spaces.

## Known failure modes

1. **Take selection on retakes.** Whisper hides a stumble by stretching a
   neighboring word's timestamp instead of marking a gap. Audit every word
   over 1.2s inside a candidate span before proposing it (`locate_beats.py`
   surfaces this as `stumble_flags`; it does not filter on it, you must).
2. **Isolated re-transcription noise on very short beats.** See the
   `retranscribe_slices.py` note above; a beat under ~1s is where this shows
   up, and it's not caught by any existing audit heuristic.
3. **Coverage gaps in `layout_sweep.py` on short cuts** feeding false-open
   zoom candidates through `zoom_picker.py`. See script interface notes.
4. **Preview/render divergence.** Bounded by actually reviewing `cut.mp4`
   before opening Fase 2, and by timing all of `visual` against the cut's own
   re-transcription rather than anything remapped from source.
5. **The template's render is not delivery-clean out of the box.** Found
   while integration-testing the zoom/music wiring, present on a totally
   vanilla render with no zooms and no music -- not caused by either. Every
   `pnpm run draft` / `pnpm run render` output used to need
   `verify_delivery.py --fix-color` (Remotion's default BT.601 matrix, not
   `bt709`; the template now renders with `--color-space=bt709`, and
   `--fix-color` converts the matrix rather than re-tagging it, since a new tag
   on BT.601 pixels shifts every colour) and has a consistent ~40ms / ~1.3-frame audio offset against `cut.mp4` that
   `--fix-color`/`--fix-audio` cannot touch (no drift across windows, so it's
   a fixed offset, not desync creeping in -- likely AAC encoder priming
   compounding between `assemble_cut.py`'s encode of `cut.mp4` and Remotion's
   own encode of the render, but not root-caused here). Always run
   `verify_delivery.py` (with `--fix-color` if the matrix check fails) before
   showing the user a render. The sync offset is a real,
   separate bug in the shared cut/render pipeline, out of scope for this
   skill's own scripts -- flag it rather than silently shipping a render that
   fails `verify_delivery.py`'s sync check.
