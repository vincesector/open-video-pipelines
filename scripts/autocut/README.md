# autocut/

Turns a raw OBS recording into a clean cut, automatically, without you doing anything by
hand -- except approving the plan before it renders.

## What goes in, what comes out

In: one raw `.mp4` straight off OBS. Nothing pre-cut, nothing pre-transcribed.

Out (after two runs, see below): a `clean.mp4` with the dead air and long pauses removed,
plus a report of exactly what got cut and why, plus a list of spots that look like you
flubbed a line and restated it (for you to review, never applied automatically).

Everything autocut writes goes into a new folder next to the raw file:
`<raw file name>_autocut/`. Your original recording is never touched or moved.

## The two-run approval flow (this is the whole point)

**Run 1 -- plan.** No video is rendered. autocut reads the recording, fixes the audio/video
sync, transcribes it, and figures out what it *would* cut. It writes `plan.json` (the
machine-readable plan) and `plan.md` (a report for you to read), then stops.

```
python3 autocut.py "/path/to/recording.mp4"
```

**You read `plan.md`.** It's plain text, open it in any editor or just `cat` it. See "How
to read plan.md" below.

**Run 2 -- render.** Only after you're happy with the plan (or have edited it):

```
python3 autocut.py "/path/to/recording.mp4" --render
```

This re-reads `plan.json` from disk (so if you hand-edited it, your edits are what gets
rendered) and produces `clean.mp4`, plus `qa.md` (a sanity report on the result).

Nothing renders on run 1. Nothing is auto-approved. If you never run `--render`, nothing
ever gets cut.

## How to read plan.md

- **Top summary**: raw duration, planned duration, how much gets saved, what audio sync
  offset was used (and how confident that was), and how much the word-timing "alignment"
  step had to correct mlx-whisper's own guesses.
- **Cuts table**: every silence/pause it plans to remove, with a timestamp, why (usually
  "silence" or "word gap"), and how many seconds it saves. This is a *preview* -- the
  actual render re-derives the same cuts itself, so this table should match what you get,
  but the render is the source of truth.
- **Retake proposals table**: pairs of near-identical things you said close together in
  time (you said a line, stumbled or didn't like it, said it again). These are **never**
  applied automatically. The later one is proposed as the keeper, per your usual pattern
  of restating and moving on. If `find_retakes.py` finds a large cluster of "candidates"
  crammed into a couple of seconds, that's not real retakes -- see "A known false alarm"
  below.
- **Stumbles section**: false starts and self-repeats inside a single sentence ("So let's
  talk about, so let's talk about what happened") that mlx-whisper's own transcript
  smooths away before it ever reaches this pipeline. A second pass (stage 07b) re-transcribes
  the audio in verbatim mode specifically to catch these. Only the confident matches are
  **applied by default** -- already split out of the `keep` ranges above; a murkier one is
  listed as an unapplied `restart?` candidate instead. Read the list, put back anything
  applied that's a deliberate repeat rather than a stumble, and accept any `restart?` you
  agree with by hand (see "Stumbles" below).
- **Render command**: the exact command to run when you're ready.

## Accepting a retake proposal

Retake proposals live in `plan.json` under `proposed_removals` and are ignored by the
renderer on purpose -- nothing gets cut just because it *looks* like a retake. To actually
cut one, open `plan.json`, find the `"keep"` list (by default it's one entry covering the
whole recording), and split it around the range you want gone. Example: to drop
`[12.30, 14.80]` from a plan whose `"keep"` is `[[0.0, 107.94]]`, change it to:

```json
"keep": [[0.0, 12.30], [14.80, 107.94]]
```

Leave `"tighten": true` alone -- that's what removes the silences inside whatever ranges
you keep. Then run `--render` again. Re-running plan mode (run 1) after you've edited
`plan.json` will **not** overwrite your edits (it refreshes `plan.md`'s report against
your edited plan, but leaves `plan.json` itself alone) unless you pass `--force`.

## A known false alarm: whisper decoder loops

mlx-whisper (and Whisper models generally) can get stuck near trailing silence or noise
and repeat the last thing it heard over and over, sometimes generating timestamps past the
actual end of the recording. When that happens, `find_retakes.py` correctly flags every
one of those repeats as a "retake" against the one before it, so you can get thousands of
proposals that are all really one glitch. `plan.md` detects this pattern (many proposals
crammed into a few seconds) and says so instead of dumping the whole list on you; the raw
data is still in `retakes.json` if you want it. This does not affect the actual cut --
those trailing silences get removed by the ordinary silence-cutting step regardless of
what the transcript says.

## Transcription: Parakeet for English, Whisper for the rest

English takes go to NVIDIA Parakeet TDT 0.6B v3 (CC-BY-4.0, see `../../NOTICE`) through `parakeet-mlx`;
Brazilian Portuguese and every other language stay on mlx-whisper, because Parakeet's Portuguese is
European and drifts into English mid-sentence. `autocut.py` checks the language when `--lang auto`
(Whisper's detector on three 30 s samples) and sends anything but a confident English to Whisper.
Parakeet is only ever run in windows of at most 30 s cut at real silences with the MLX cache capped at
512 MB: one pass over the whole file silently drops 35 to 94 s of speech and peaks at 24 to 27 GB. The
result is written in the mlx-whisper JSON shape, so every later stage reads it unchanged. The verbatim
stumble pass is CrisperWhisper when it was installed (`--with-crisper`, optional), otherwise WhisperX
(`align/backends/whisperx_transcribe.py`), with a one-line notice; WhisperX smooths some repeats, so
fewer stumbles are found.

## Script as a hint (`--script`)

`autocut.py --script SCRIPTS.md` (repeatable; auto-detects `SCRIPTS.md` / `script.md` next to the take or
in its parent folder) hands the teleprompter script to `find_stumbles.py`: a repeated phrase that the script
also says twice at that point is intended speech and is kept. It never forces a cut. The plan prints how many
of the take's 4-word runs the script contains (right script ~15% to 90%, wrong one under 1%).
`find_stumbles.py` also skips an immediate repeat that straddles a sentence end when the first occurrence began
mid-sentence ("... a bouncer at the door. The door opens ..."), with or without a script.

## Stumbles: what mlx-whisper can't see

mlx-whisper's decoder favors the fluent reading of a sentence, so a phrase said twice in
a row comes back as one clean sentence with the abandoned first attempt gone -- there's
no second segment left for `find_retakes.py` to compare against, since it only works
segment by segment. Stage 07b (`find_stumbles.py`) fixes that by re-transcribing the
audio with CrisperWhisper in verbatim mode, which doesn't smooth, then scanning that
word-by-word transcript for repeated phrases, false starts ("mo-, you could have")
and filler words.

Precision beats recall: a wrong cut costs a reshoot, a missed stumble costs one manual
edit to `plan.json`. Only the confident matches -- an immediate repeat, or an abandonment
with no punctuation between the two takes -- are cut by default, split straight out of
`plan.json`'s `keep` ranges the same way accepting a retake proposal by hand would be,
and listed in `plan.md` under "Stumbles" for you to review and veto anything that's a
deliberate repeat rather than a flub. A murkier match (a clause boundary sits between the
two takes, or they're 3-4 words apart) is written out as an unapplied `restart?` candidate
instead -- read it and accept the real ones by hand, same as a retake proposal. Filler
words are only flagged, never cut.

## Restarts that find_stumbles misses (stage 07c)

`find_stumbles.py` only drops immediate repeats. A phrase said, abandoned, then said again after a
pause or a different tail ("there will be a loss at about ... [pause] there will be a loss at about")
slipped through. `find_restarts.py` scans the verbatim words for an n-gram (>= 3
tokens) repeated within 12 s and keeps the last take. Only the single-word + fragment case
("expiring exp- expiring") is applied automatically; the rest are listed in plan.md under
"Restarts (proposed, review each)" with the `apply_spans.py --span` command that accepts each one,
because generic short n-grams in long takes are false positives ("Nine hundred and" twenty-eight
vs thirty-nine).

## What each stage costs (measured on an M3 Max, 108s test recording, Portuguese)

| Stage | What it does | Time |
|---|---|---|
| 01 probe | ffprobe the raw file | <0.1s |
| 02 sync | measure or apply audio/video offset | ~2s (`--offset` given) / ~40 s (auto-detect, see below) |
| 03 audio | extract mono 16kHz wav | ~0.1s |
| 04 transcribe | English: Parakeet TDT 0.6B v3 in <=30 s silence windows (`parakeet_asr.py`). Other languages / unknown: mlx-whisper, word timestamps. `--lang auto` checks the language first | EN ~10s for 8.5 min (~11 s per 10 min incl. the 3 s check; Whisper was 18.5 s). PT/other ~16s for 5.7 min (model already cached; first-ever run also downloads the model) |
| 05 align | re-time word edges with a forced aligner | ~24s (Portuguese/CrisperWhisper; first-ever run per language downloads that aligner's model, which can take several minutes) |
| 06 silences | ffmpeg silencedetect | ~3s |
| 07 retakes | find near-duplicate lines | <1s |
| 07b stumbles | CrisperWhisper verbatim pass + find repeats/false starts/fillers | ~20-40s (verbatim transcription; first-ever run downloads the model) |
| 08 plan | build plan.json + plan.md | <0.1s |
| **plan mode total** | | **~40s** (with everything cached; add several minutes on a machine's first-ever run per language, for model downloads) |
| 09p pauses | cap_pauses.py, long form only (raw over 3 min, `--no-cap-pauses` to skip) | ~2s |
| 09a snap | snap_edges.py: every cut edge into real silence | ~2s |
| 09 render | cut_video.py: per-piece re-encode (x264 veryfast, CRF 17) + concat | ~20s (2.1x faster than the old `medium` preset) |
| 10 qa | duration/silence/frame checks + 8 sanity frames | ~10s |
| 11 removed-span audit | per-gap energy + isolated whisper check (see below) | ~30s for 59 spans (one Whisper process for all spans; was 94s with one process per span) |
| **render mode total** | | **~55s plus the audit** |

All of the above scale roughly with recording length except stage 02's auto-detect, which
always analyzes a fixed number of 20s windows (2 by default) regardless of how long the
recording is. Face detection runs on the Mac GPU over 720p proxy copies of the windows:
about 30s per window, was 2 to 5 minutes on the CPU (identical offsets). That's
still the slowest stage. `--offset`
skips it entirely if you already know the number (measure it once, it's usually stable
across a session).

Every stage is skipped and re-uses its existing output on a re-run, unless you pass
`--force`. This means a second `--render` after tweaking `plan.json`'s `keep` list is
cheap -- it doesn't re-transcribe or re-detect sync, it just re-cuts.

## Pauses and word edges (long form)

A gated mic makes a pause digital zero and a 0.7 s gap reads as dead air. On takes over
3 minutes, `--render` first runs `cap_pauses.py`: a pause is a stretch where every 5 ms frame of
`audio.wav` is under -55 dB (one louder frame ends it, nothing is bridged), and only pauses over
0.65 s are cut, keeping 0.30 s after the last sound and 0.20 s before the next. Shorter pauses are
the speaker's rhythm and stay. Its edges are never pinned, so `snap_edges.py` checks them next.

Two rules this exists to keep (a -42 dB version with bridging and pinned edges ate
final S's and word onsets all through a long form cut):

- **Silence for pause capping is under -55 dB only.** Word tails on this mic decay through
  -42..-55 dB for 50 ms or more at almost half of phrase ends.
- **Never pin an auto-generated edge.** `_meta.pinned_edges` is for edges a human checked
  against the waveform; pinning skips the snapper's clearance rules.

`cut_video.py` also merges silence spans that touch (silencedetect sometimes splits one pause in
two), and `drop_silent_slivers` enforces a hard rule: **never ship a stitched piece under 1 s
without speech.** Any final piece shorter than 1.0 s whose loudest 10 ms frame is under -45 dB is
dropped; a sub-1 s piece WITH sound is kept and printed as `CHECK short piece with sound ...` for a
human to listen to.

## Removed-span audit

Built after a recording that needed four renders because a couple of the spans
`tighten_ranges`/`silence_tighten` removed actually had speech in them, caught only by
listening to every gap by hand. `--render` now does that check itself, as stage 11, and
writes the result into `qa.md` under `## Removed-span audit`.

For every gap between two consecutive `timemap.json` entries (source seconds of
`synced.mp4`), it extracts that slice of `audio.wav` and runs two independent checks:
an energy check (the loudest 100ms RMS window in the slice, flagged if it's more than
12dB louder than the recording's own silence threshold -- real silence shouldn't have a
window that hot) and a Whisper check (transcribe the slice on its own with the same
mlx-whisper settings the pipeline already uses; flagged unless the result is empty or
pure filler -- "um", "you", "thank you", a lone "so" or "yeah"). A span that trips either
check is `FLAGGED`, unless it overlaps an entry in `plan.json`'s `_meta.content_cuts`
(a removal already signed off by hand), in which case it's reported as
`approved cut` instead. Spans under 0.3s are listed but not analyzed -- too short to
carry a word.

The stdout summary line (`removed-span audit: N spans, K flagged`) is the thing not to
miss; the table in `qa.md` is what to actually read. Exit code stays 0 either way -- this
does not block the render, it makes sure nobody has to hand-check the gaps again to know
whether they can trust it.

To re-run just the audit against an already-rendered workdir (after hand-editing
`plan.json`'s `_meta.content_cuts`, say, without re-cutting the video):

```
python3 autocut.py --qa-only --workdir <workdir>
```

This reads `timemap.json`, `audio.wav` and `plan.json` as they already are and rewrites
the audit section of `qa.md` in place; everything else in that file is left alone.

## Verbatim of the cut, restarts and edge scan (stages 09b, 12)

mlx-whisper smooths repeats away, so it cannot be used to check a cut. After the removed-span audit,
`qa_checks.py` runs CrisperWhisper on `clean.mp4`'s audio and writes `qa/verbatim_cut.json` and
`qa/verbatim_cut.txt` (full text, one line per pause). **Read the .txt end to end before showing
the user.** It then writes two sections into `qa.md`:

- `## Restarts still in the cut`: `find_restarts.py` over that verbatim, FLAGGED rows. Number
  sequences (928 vs 939) can be false positives.
- `## Edge clipping`: for every cut edge, 5 ms RMS frames on `audio.wav`. Sound above -55 dB running
  >= 20 ms right before a start is `START x: onset clipped, silence at y`; sound continuing >= 20 ms
  past an end is `END x: tail clipped`.

Before the cut, stage 09b applies the same scan to `plan.json`'s keep ranges and moves each clipped
start back to its silence point (when that point is inside the removed span), pinning it in
`_meta.pinned_edges`. `qa.md` starts with the reminder to read the verbatim text.

Re-run alone, without re-rendering: `autocut.py --qa-only --workdir <dir>` (audit plus these), or
`qa_checks.py <dir>` / `qa_checks.py <dir> --edges-only` (no CrisperWhisper run).

## What to install

`autocut.py` itself needs `ffmpeg`, `ffprobe`, `uv`/`uvx` and Python 3 (pinned package versions
per area are in `requirements/autocut.txt`, `align.txt`, `qa.txt`; the mlx parts need Apple Silicon).
Everything else it calls manages its own dependencies:

- **Sync detection** (`detect_sync_mouth.py`, the default `--sync-engine mouth`) uses a small
  MediaPipe venv and model that `./install.sh` builds (`python3 ../obs-edit/detect_sync_mouth.py --setup`
  does just that part). `--sync-engine syncnet` is the opt-in alternative and needs
  `./install.sh --with-syncnet` first. To skip detection, pass `--offset` with a number you
  already know (measure it once with `detect_sync_mouth.py` directly, or read it off a clap test).
- **Transcription** (`parakeet-mlx` for English, `mlx-whisper` for everything else), **alignment** (`align_words.py`) and the **stumbles**
  stage's verbatim pass all run through `uvx`/`uv run` in throwaway
  environments -- nothing to install by hand, but read `../align/README.md` if you want
  the details on what each aligner needs and why.

## Dead-air second pass and script numerals

After a cut, run a second dead-air pass. autocut treats -40 to -55 dB as word tails, and mouth
clicks inside a pause keep a silence from being capped, so re-measure the finished short with
silencedetect (about -38 dB, 0.7 s) plus the word gaps, and trim any no-speech pause over about 1 s
(0.8 s at 1.2x speed) down to about 0.5 s before the visual edit. It is a second QA pass, not a
threshold change.

When writing a teleprompter script (`SCRIPTS.md` / `script.md`), write every number as digits,
never spelled out: digits are faster to read and to say.

## Why this exists

Two problems kept showing up in cut videos from this recording setup:

1. **Munched words** -- a cut clipping the first or last sound of a word. Caused by
   mlx-whisper's own word timestamps being mistimed by up to half a second; fixed by
   re-timing every word against the real audio with a forced aligner (`align_words.py`)
   before anything gets cut, instead of just padding harder around a wrong boundary.
2. **Audio drift** -- picture and sound slipping out of sync. Caused by the wireless mic,
   which drifts a different amount every session; fixed by measuring the actual offset
   from lip motion (`detect_sync_mouth.py`) or supplying a known one (`--offset`), then shifting
   the audio to match before anything else runs.

`autocut.py` doesn't fix either problem itself -- it just makes sure both fixes always
happen, in the right order, before the cut, without you having to remember the five
separate commands or get the order wrong.

## Files this writes (in `<raw name>_autocut/`)

`info.json`, `synced.mp4` (or a symlink to the raw file if no offset applies), `audio.wav`,
`transcript.raw.json`, `transcript.json` (the canonical, aligned transcript -- everything
after stage 05 reads this one; a copy of it as it stood before stage 07b spliced in verbatim
words around any stumble is kept as `transcript.pre-stumbles.json`), `silences.json`,
`retakes.json`, `verbatim.json` (the CrisperWhisper verbatim pass), `stumbles.json`
(what stage 07b found in it), `plan.json`, `plan.md`,
and after `--render`: `clean.mp4`, `captions.json`, `timemap.json`, `qa.md`, `qa/*.png`,
`qa/verbatim_cut.json` + `qa/verbatim_cut.txt` (CrisperWhisper of the cut), `qa/removed/spanNN.wav` + `spanNN.txt` (one pair per removed span, the audit's own
working files, worth keeping if a FLAGGED span needs a second listen),
plus a couple of small cache files cut_video.py and the QA step write for themselves
(`clean.silences.json`, `qa_silences.json`) and a `tmp/` folder of per-piece intermediates
from the render.
