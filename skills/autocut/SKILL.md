---
name: autocut
description: Turn a raw talking-head recording (OBS or any screen/camera recorder) into a clean pre-cut file. Measures the audio/video sync from the speaker's lips and fixes it, removes silences, proposes retakes, renders with intact word edges. Use when the user says "cut this", "clean this recording", "remove the silences and mistakes", "autocut", "prep this for dynamic-edit", or drops a raw recording and asks to get it ready. Plan first, render only after the user approves. The user never runs the scripts themselves; this skill runs them for them. Works for English and Portuguese takes.
---

# /autocut

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.

Script paths below are relative to the repo root.

Raw recording in, clean pre-cut file out. The user asks, you run everything, they
approve a plan, you render and QA. The user does not run scripts, ever. If you find
yourself about to hand them a command line, stop and run it instead.

## Scope: what this pipeline is and is not

| Situation | Pipeline |
|---|---|
| **Raw recording, no script. Silences, flubs and sync need fixing** | **this one** |
| Raw footage PLUS a `script.md` to cut against | `/raw-edit` |
| Already-cut footage, speaker on camera, wants it dynamic | `/dynamic-edit`, fed with this skill's `clean.mp4` |
| Captions or overlays on footage that is not a talking head | `/video-editor` |

This skill does not add effects, captions or graphics. It produces the file the
other pipelines take as input. Chaining is the normal path: `/autocut` then
`/dynamic-edit`.

## Why it exists (so you explain it right)

Two measured facts. A wireless mic can deliver audio
a few hundred ms EARLY relative to the camera (240 ms on the reference setup), and the amount drifts between
recording sessions. And every earlier auto-cut "munched" word edges because it padded
around mlx-whisper's word timestamps, which land on a real boundary about 2
times in 12. The pipeline measures sync per file from lip motion and re-times
every word with a forced aligner before any cut is decided. Padding was never
the problem; the numbers under the padding were.

## Transcription models

| Language | Main transcript (plan text, captions) | Speed | Verbatim stumble/QA pass |
|---|---|---|---|
| English | Parakeet TDT 0.6B v3 via `parakeet-mlx`, `scripts/autocut/parakeet_asr.py` | about 11 s per 10 min of audio, including the language check (Whisper: about 22 s) | CrisperWhisper, unchanged |
| Brazilian Portuguese, Italian, anything else, or language unknown | mlx-whisper large-v3-turbo, unchanged (output byte-identical to before) | about 22 s per 10 min, plus the 3 s language check | CrisperWhisper, unchanged |

Why: on English takes Parakeet kept sentences Whisper dropped and put no words inside long silences (Whisper
did, which left dead air in the plan). Why not Portuguese: Parakeet's Portuguese is European and flips into
English mid-sentence. The rules the code enforces: NEVER one Parakeet pass over the whole file (full attention
silently dropped 35 to 94 s of speech on 6 to 10 min takes and peaked at 24 to 27 GB); audio is cut at real
silences into windows of at most 30 s, with the MLX cache capped at 512 MB (about 3.5 GB). If Parakeet fails or
the machine is not Apple Silicon, it falls back to Whisper. The output has the mlx-whisper JSON shape, so
`align_words`, `find_retakes`, `cut_video`, `snap_edges`, `cap_pauses`, captions read it unchanged. Known
weak spot: it spells some numbers as words ("twenty-six") and brand names drift (a coined brand name came out right
6 of 10 times, Whisper 7 of 10), so check names in captions. `info.json` records the
engine under `asr`. Qwen3-ForcedAligner for word edges was measured and not adopted (onsets slightly better,
ends worse; see the audit note). Attribution: NVIDIA Parakeet TDT 0.6B v3, CC-BY-4.0 (see `NOTICE`).

## Portuguese takes

A take whose language is Portuguese (`--lang pt`, or `--lang auto` and Whisper's detector says pt) takes extra,
PT-only code paths; English runs the exact code it ran before (identity-tested). What changes for Portuguese: `find_stumbles_pt.py` and `find_restarts_pt.py` (Portuguese number
lists are never cut, fragments are transparent, longer pauses between two takes count, variant repeats like
"eles podem / ele pode", a finished sentence is never proposed as a retake, 3-word restarts of an abandoned take
apply on their own, spoken cues like "cancela essa parte" are proposed), `snap_edges.py --lang pt` (a cut in
connected speech stays at the word boundary instead of jumping over the dropped take), a plan that already shows
the pause cap and the snap (planned vs output duration within about 0.5 s), a removed-span audit that flags
speech outside the approved cuts and skips Whisper on silence, sync measured on 6 pooled sync windows with a
sub-frame offset (a failed measurement stops plan mode and you ask the user), and plan.md / qa.md in Portuguese
(`FLAGGED`, `approved cut` and the section names stay English). Cut quality on PT is still a bench number, not a
promise: read `qa/verbatim_cut.txt` end to end as always, and `plan.md`'s "Restarts" table lists what was only proposed.

## Workflow

### 1. Find the file, never touch it

If the user named a file, use it. Otherwise take the newest recording in
your recording folder (an `.mp4` and an `.mkv` with the same timestamp are the same
take; prefer the `.mp4`). Confirm the filename and duration in one line. The
raw file is read-only for the whole job; every output goes to
`<raw dir>/<raw stem>_autocut/`.

### 1b. Find the script (before planning)

Speakers often record from a teleprompter script. The stumble pass uses it as a HINT: a phrase
the script also says twice at that point ("a bouncer at the door. The door opens") is intended speech and
is not cut. It never forces a cut, and speakers ad-lib, so a repeat that is not in the script is judged by the
normal rules. Python cannot read this conversation, you can, so pick the script in this order:

1. **The most recent script in THIS conversation**: a script file path mentioned or written in the session
   (a `SCRIPTS.md` this session created or edited), or script text pasted or written in the chat. Pasted text
   only: save it to `<workdir>/script_from_chat.md` (create the workdir first) and use that.
2. **Otherwise the auto-detect next to the take**: `SCRIPTS.md` or `script.md` in the raw's folder or its
   parent (the day or project folder). `autocut.py` does this by itself when `--script` is absent.
3. **Otherwise no script.** The sentence-boundary rule in `find_stumbles.py` still stops the worst false cut.

Always pass the chosen file with `--script <path>` (repeatable). The plan prints `script ... N% of the take's
4-word runs are in it`; a right script scores about 15% to 90% (ad-libs lower it), a wrong one under 1%. If the
score is under 5% the script does not match this take: say so, drop it, and re-plan with step 2's
auto-detect (delete `stumbles.json` and `plan.json` in the workdir first, or add `--force`). State which
script was used, and where it came from, in the plan summary (step 3) so the user can correct it.

Optional, not built: the same script could also help choose which take of a retake to keep.

### 2. Run plan mode

```
python3 scripts/autocut/autocut.py "<raw.mp4>" --script "<script path, if any>"
```

Transcription is chosen by language: **English goes to Parakeet TDT 0.6B v3, everything else (Brazilian
Portuguese above all) stays on mlx-whisper**. `--lang auto` (default) checks the language first with
Whisper's own detector on three 30 s samples (about 3 s); anything but a confident English, or a failed
check, uses Whisper. `--lang en` skips the check. Details and numbers in "Transcription models" below.

Sync detection is on by default and is still the slowest step. The default detector is
`scripts/obs-edit/detect_sync_mouth.py`, a MediaPipe mouth-movement detector (set up by `install.sh`,
no research-only weights). SyncNet (`detect_sync.py`) is an opt-in extra: install it with
`install.sh --with-syncnet` (its weights are research-only) and pick it with `--sync-engine syncnet`.
Expect about 40 s for the mouth detector (SyncNet: about a minute per window pair), longer when the machine is
loaded (`uptime` load over 10). Tell the user that before you start so the wait is expected. The rest of
plan mode is under a minute. Add `--lang en|pt|it` only if the transcript language came out wrong.

If detection fails (no face on screen, screen recording only, low confidence)
the script says so and continues at offset 0. Do not invent a number. Tell the user
the sync could not be measured and ask whether to proceed unsynced or use a
value they give you.

### 3. Show the plan as a table in chat, then STOP

Read `plan.md` from the workdir and present it, never paste the file. One
compact block:

```
  Source    take.mp4                  01:47.9
  Sync      +240 ms (audio early), confidence 0.31, spread 0 ms
  Words     Parakeet TDT 0.6B v3 (en)   |   mlx-whisper (pt)
  Script    SCRIPTS.md (auto-detected), 18% match, 2 repeats kept as intended
  Result    01:40.5 planned, 7.3 s removed, 5 cuts

  00:00.0-00:02.8   cut   silence 3.0 s          2.8 s
  00:23.6-00:24.9   cut   silence 2.0 s          1.3 s
  ...

  Retake proposals (not applied):
  1  01:45.9-01:47.0  "E aí"   ->  keep 01:47.0-01:48.1 "E aí"
```

Flag in the same block: sync spread over 40 ms or confidence under 0.18 (the detector itself fails below 0.12; typical good reads are 0.25 to 0.37);
alignment start-shift p90 over 500 ms (the transcript is shaky, cuts may need
a second look); any retake row marked as a Whisper decoder loop (the transcript
lies at the tail of files, trust the audio).

**Repetitions are cut by default.** The first pass transcribes word by word precisely so
repeated words can be seen. mlx-whisper's own
transcript can't answer that question on its own -- its decoder SMOOTHS a
repeated phrase into one clean reading ("So let's talk about, so let's talk
about what happened" comes back as just "So let's talk about what happened"),
so the abandoned first attempt is gone before anything downstream gets a look
at it. Stage 07b (`find_stumbles.py`) fixes this by re-transcribing the audio
with CrisperWhisper in verbatim mode, which does not smooth, and finding
every repeated phrase, false start and self-restart in that word-by-word
output ("just by putting, just by putting money", "So around half. So around
half").

Precision wins over recall here -- a wrong cut costs a reshoot, a missed
stumble costs one manual cut in `plan.json`. Only the confident matches
(immediate repeats, and a mid-clause abandonment with no punctuation between
the two takes) apply by default, splitting the `keep` ranges around each one;
read `plan.md`'s "## Stumbles" section (already applied) and veto anything
that's a rhetorical repeat, not a stumble (a deliberate list, "below 60k,
below 70k, below 80k"), by removing that span from the `keep` split. A
murkier match -- a clause boundary sits between the two takes, or they're
3-4 words apart -- is written out as a `restart?` candidate instead, listed
but never applied; read those and accept the real ones the same way you'd
accept a retake proposal (split `keep` around its `[from, to]`). Filler
words (um, uh, ...) are flagged in a separate list, never applied --
cutting them needs a human ear.

Then ask one question: approve as is, or name anything to put back.
Wait for the answer. Nothing renders without it.

### 4. Apply the user's edits from the numbers, not from memory

Accepting a retake means splitting the `keep` range in `plan.json` around the
drop candidate's `[from, to]` taken from `retakes.json`. Never type timestamps
by hand. Re-read `plan.json` from disk before rendering; they may have edited it. A plan edited after a
cut is re-cut automatically (`clean.mp4` older than `plan.json`); `--force` is only for redoing
sync detection or a cut whose inputs did not change.

**Accepting cuts by words, not timestamps.** `scripts/autocut/apply_spans.py <workdir>
--drop "seja que ela@22" --drop "Então [UH]@75.5"` drops that phrase occurrence (nearest
the time hint) up to the next word, resolved against the verbatim word list, and rewrites
the `keep` list plus `_meta.content_cuts`. Those edges are pinned: the cutter never widens
them into the neighbouring word. Print the context it echoes back and read every line.

**Captions for the next stage come from the verbatim words**
(`scripts/autocut/verbatim_cut_words.py <workdir> -o words.json`), mapped through
`timemap.json`, bracket tags dropped, spelled-out numbers as digits. mlx-whisper's own
words mangle Portuguese ("quero o clito"); the verbatim pass had every word right.

### 5. Render and QA

**Render snaps every edge to the waveform first** (`snap_edges.py`, stage 09a).
Word times from the transcriber drift 200-400 ms, so
removals decided from them left fragments ("sá-", a leaked "já", the tail of a dropped take) and
noises between phrases. The snapper moves every content-cut edge out of sound runs and at least
50 ms clear of the sound it removes, trims the head and tail to the first and last real word,
and cuts bracket noises ([UH], [UM], [lipsmack], [throatclearing], [laughter]) sitting in
>= 0.4 s gaps. An edge you checked by hand goes in `_meta.pinned_edges` and is never moved.

**Long form caps pauses first** (`cap_pauses.py`, stage 09p, raw takes over 3 min; `--no-cap-pauses`
skips it). Pauses over 0.65 s, measured as every frame under -55 dB, go down to 0.50 s in total (0.30 s
after the last sound + 0.20 s before the next, not 0.30 s overall); shorter pauses stay. This leaves the right amount of space around words without chewing them. Do not
add other pause passes, output-side passes, or a higher threshold: a -42 dB version with 80 ms
bridging and pinned edges ate final S's and word onsets on a long form. The
cutter also drops any piece under 1 s with no sound (the silent sliver between two jump cuts)
and prints `CHECK short piece with sound` for every sub-1 s
piece it keeps: listen to each one before showing the user.

**Dead-air second pass.** Mouth clicks inside a pause keep a silence from being capped, so after cutting, re-measure with
`silencedetect` (about -38 dB, 0.7 s) plus word gaps and trim any no-speech pause over about 1 s (0.8 s at 1.2x speed) down to
about 0.5 s before the visual edit. This is a second QA pass, not a change to the -55 dB threshold above.

**Cut edges.** Pad every cut edge into silence (about 0.2 s) and give the final word about 0.5 s of tail with a short fade.

**Scripted pauses are content, not silence.** A fill-in-the-blank beat ("hoje
eu acordei e fui tomar... [pause] café") has a deliberate pause the viewer uses to guess. Tightening
squeezed it to 0.5 s. Read the script for such beats; list each pause as `keep_silences: [[s, e]]`
(source seconds) in plan.json so the cutter never tightens it, and trim it to the length the
script wants (~1 s) with a content cut inside pure silence, edges pinned.

**Restarts, verbatim of the cut, edge scan.** A short once shipped with
"expiring, exp-, expiring", "there will be a loss at about" x3 and "and under about [4 s] and under
about" because find_stumbles only drops immediate repeats, the cut was checked with mlx-whisper
(which smooths repeats away), and a kept range started at a verbatim word time 190 ms after the real
onset ("ex-" clipped). Three permanent fixes:
- Plan (07c): `find_restarts.py` on the verbatim finds a phrase said, abandoned and said again within
  12 s and keeps the last take. Single word + fragment is applied automatically; everything else is
  listed in plan.md under "Restarts (proposed, review each)" with its `apply_spans.py --span` command,
  because long takes give false positives on generic n-grams. Read each one in context at the plan gate.
- Render (09b): any kept start with sound (> -55 dB, 5 ms frames) running >= 20 ms right before it is
  moved back to the silence inside the removed span and pinned (the one allowed machine pin: it
  restores a measured onset, it does not skip clearance).
- QA (12): CrisperWhisper runs on `clean.mp4`; `qa/verbatim_cut.txt` is the full text and
  `qa/verbatim_cut.json` the words. `qa.md` gets "Restarts still in the cut" and "Edge clipping" with
  FLAGGED rows (a 928/939 style number-sequence hit is a likely false positive; read it). **The final
  check is always the verbatim transcript of the cut, read end to end before the user sees it. Never use an
  mlx-whisper transcript to check a cut.** Re-run alone with `autocut.py --qa-only --workdir <dir>`
  or `qa_checks.py <dir>`.

**Then re-listen to EVERY join, not a sample.** Re-transcribe `clean.mp4` with CrisperWhisper and
diff it word by word against the kept verbatim words; any extra word, fragment or repeat at a
join is a defect. Checking only the joins that look suspicious is how three leaks reached the user.
Also audit every edge on `audio.wav` (5 ms RMS): no audio above -40 dB in the 60 ms on the removed
side except at retake cuts (list those and listen), no piece without a frame above -45 dB, and no
pause over 1.0 s in `clean.mp4`. Two retakes
said back to back can hide a THIRD take; when a repeat survives, read the energy runs, not the
transcript.

```
python3 scripts/autocut/autocut.py "<raw.mp4>" --render
```

Read `qa.md`. **Read the `## Removed-span audit` table first, before anything
else in the file and before showing anything to the user.** It checks every gap
the render actually cut for leftover speech (isolated energy + Whisper, per
span) and is the thing that catches what a human otherwise has to catch by
listening to every cut by hand. A `FLAGGED` row means the cut is not
shippable: go investigate it (loudest-window dB first, then actually listen
to `qa/removed/spanNN.wav`), fix `plan.json`'s `keep` ranges, and re-render.
Do not show `qa.md` to the user with an unresolved FLAGGED row in it. A row marked
`approved cut` is fine to ship -- it matched something in `plan.json`'s
`_meta.content_cuts`, meaning the user already signed off on that removal.

One trap when you go listen to a flagged span: Whisper hallucinates a single
short word out of a mouse click or a breath, especially over near-silence. A
lone one- or two-word fragment paired with a LOW loudest-window dB (close to
the silence threshold, not near the +12dB flag line) is almost always a
click or a breath, not speech -- the energy number is the tell, trust it over
the transcript text. A fragment paired with a genuinely loud window is the
real thing.

Then do the checks the script cannot:

- Output duration versus planned: a delta beyond 0.6 s is a problem, not a
  rounding error (the known 0.5 s breathing tail past end-of-file is fine).
- Sweep the joins at 5 fps, not 1 fps: take each piece boundary from
  `timemap.json`, extract frames 0.5 s either side, look at them. A join must
  not land mid-gesture-blur or on a duplicated frame.
- Word edges at joins: for each boundary, confirm from `transcript.json` that
  the cut sits in a gap between words, not inside one. If a join is inside a
  word, the aligner disagreed with the silence detector; report it, do not
  ship it.
- Longest internal gap under 1.5 s.
- Constant frame rate: `ffprobe -count_frames` frame count divided by the video
  stream duration must equal the nominal fps (30.0000, not 29.98). The recorder drops
  frames under load, and a cut that inherits that timing makes every
  frame-indexed tool downstream (head track, captions, punch landings) drift,
  0.55 s by the end of a 17 min video. cut_video now encodes pieces
  at constant rate; this line is the check that it did.

Open `clean.mp4` for the user; they will not go looking for it.

**Review gates are staged videos**, never individual assets or plan pages: the clean cut, then the edit pass, then the final. Show every new cut for approval before moving to the next stage, build generated cutouts and component parts straight into the video without asking for sign-off, and only draft or publish after approval.

### 6. Report and hand off

Table of what was removed, where `clean.mp4` is, and one line: this is
pre-cut input, say "make it dynamic" to continue with `/dynamic-edit`.

### 7. Cleanup, only when the user says the video is done

The workdir holds `synced.mp4` (a full copy of the take) and `tmp/` render
pieces, hundreds of MB. Ask before deleting, same rule as `/dynamic-edit`.
`plan.json`, `transcript.json` and `qa.md` are small and worth keeping.

## Hard rules

- **Plan gate is mandatory.** No render without the user's word.
- **Never touch recorder settings.** Sync is fixed in the pipeline, not in the
  recorder. Do not suggest changing it.
- **Never hardcode a sync offset.** It is measured per file or asked for.
- **Retakes are proposals.** When in doubt, leave the take in. A wrongly cut
  sentence costs a reshoot; a leftover repeat costs one manual cut.
- **The raw file is never modified.**
- **Never pin an auto-generated edge.** `_meta.pinned_edges` is only for edges a human checked
  against the waveform. Pinning machine edges skips snap_edges' clearance and eats words.
  The one exception is the render-time onset restore (stage 09b), which pins a start moved back to a
  measured silence point.
- **Check a cut with the verbatim transcript of the cut, never mlx-whisper.** Read
  `qa/verbatim_cut.txt` end to end before showing the user.
- **Never ship a stitched piece under 1 s without speech.** `cut_video.py`
  drops them; any `CHECK short piece with sound` line in the render log gets a listen.
- **Silence for pause capping is under -55 dB only.** -40..-55 dB is word tails and onsets on
  a gated mic, never silence. No bridging of short sounds.
- **No em dashes** in anything you show the user.

## Gotchas, all hit for real

- Whisper hallucinates empty and zero-length segments on trailing room tone,
  with timestamps past the end of the file. `find_retakes.py` filters them;
  if you look at `transcript.json` and see them, that is expected.
- Sync detection needs the speaker's face. Screen-recording-only footage gives no
  reading. Use `--no-sync` there and say so.
- Raw recordings are often quiet (around -33 LUFS on the reference setup). The
  pipeline does not normalize. If the deliverable is final audio, offer a
  loudnorm pass to -16 LUFS; do not apply it silently.
- Two scripts, `fix_sync.sh` and `measure_sync.py`, exist in
  `scripts/obs-edit/` for manual work. They are internal. The user does not run them.
- Teleprompter scripts: write every number as digits, never spelled out; digits are faster to read and say.
- For a voice-over, prefer dry and warm over bright: record with a lav about 15 to 20 cm off-axis in a treated or blanketed spot,
  add no presence or brightness in post, and check input gates or noise suppression that produce long stretches of digital silence.

## Where things live

Everything is in this repo. `scripts/autocut/README.md` explains the stages
in plain language, `scripts/align/README.md` the aligner benchmark. The default sync
detector is `scripts/obs-edit/detect_sync_mouth.py`; `scripts/obs-edit/setup_syncnet.sh`
(run through `install.sh --with-syncnet`) installs the optional SyncNet detector
(research-only weights, opt-in). This SKILL.md is the only thing the user needs to know exists.
