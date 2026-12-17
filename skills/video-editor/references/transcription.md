# Transcription (Phase 1)

Everything downstream reads word timestamps from this phase: captions, zoom anchors,
scene cut times, overlay timing. Get this wrong and every later phase inherits the error
silently. Do the audit. Don't skip it because the transcript "reads fine": a clean-reading
transcript is exactly what a smoothed-over stumble looks like.

## Step 1: extract audio

```bash
ffmpeg -i <video> -ar 16000 -ac 1 -c:a pcm_s16le edit/audio.wav -y
```

16kHz mono PCM. That's the input format Whisper models expect. Feeding them the original
sample rate wastes time and buys nothing.

## Step 2: transcribe

```bash
uvx --from mlx-whisper mlx_whisper edit/audio.wav \
  --model mlx-community/whisper-large-v3-turbo \
  --word-timestamps True \
  --output-format json \
  --output-dir .
```

Or run `scripts/transcribe.py`, which wraps this command plus the audit in Step 3 and
writes `transcript.flags.json` directly.

Use the mlx model, not `openai-whisper` on CPU. Two reasons: CPU inference is too slow for
word-level timestamps on anything longer than a couple minutes, and CPU-path Whisper
normalizes fillers and stumbles more aggressively than the mlx path, so you lose exactly
the signal the audit in Step 3 depends on. The mlx model downloads once and is cached
(`~/.cache/huggingface`); every run after the first is fast.

If you pass `--output_format all` for some reason, know that Whisper's CLI takes the last
`--output-format` flag silently if you pass it twice. Don't duplicate the flag.

## `transcript.json` is the source of truth

Never modify it in place once the audit (Step 3) is complete. Once Step 3's repair script
has run, downstream phases read `transcript.repaired.json` instead (falling back to
`transcript.json` if no repair was needed). Either way, this is the file every other phase
reads word timestamps from:

- **Captions** (`references/captions.md`): every caption token's `fromMs`/`toMs` comes
  straight from a transcript word.
- **Zoom anchors** (`references/zooms.md`): every zoom's `t_word_start`/`t_word_end` is
  an exact word boundary from this file.
- **Scene cut times** (`references/scene-breakdown.md`): scene boundaries snap to word
  boundaries, never arbitrary timestamps.
- **Overlay timing**: same rule, overlays enter/exit on word boundaries.

If you re-cut or re-record the audio after this phase, re-transcribe. A stale transcript
against changed audio breaks every downstream timing reference at once.

## Step 3: the audit (mandatory, not optional)

Whisper hides pauses and stumbles by absorbing them into a neighboring word's timestamp
instead of representing them as a gap or a repeated word. A transcript that reads clean,
grammatical, no repeated clauses, can still be hiding a word that actually took 9.6
seconds to say because it silently swallowed three false starts and a retake. Cutting or
captioning from the smoothed version keeps stumble audio in the edit and drops real words
from captions.

**Flag thresholds:**
- Word duration > 1.2s
- Inter-word gap > 1.5s

`scripts/transcribe.py` computes both and writes `transcript.flags.json`. A five-line dump
(print each word with its start/end, flag any gap > 0.5s) is enough to eyeball a flagged
window before deciding it actually needs re-transcription. Don't build tooling beyond
that.

**Run the repair script, don't do this by hand:**

```bash
python3 scripts/retranscribe_slices.py <out-dir>
```

`<out-dir>` is the directory that already holds `transcript.json`, `transcript.flags.json`,
and `audio.wav` (what `transcribe.py` wrote). The script does the whole recipe below in
one shot for every stretched/gap flag: window the flagged region with padding, extract the
slice with ffmpeg, re-transcribe it with conditioning on previous text disabled, re-anchor
the result against the main transcript, splice in whatever agrees, and dedupe. It writes:

- `transcript.repaired.json` -- same schema as `transcript.json`, safe to hand to
  `zoom_picker.py` or any downstream phase. `transcript.json` itself is never touched.
- `repair-report.json` -- one entry per window: `fixed`, or `skipped` with a reason
  (`no-anchor-agreement`, `slice-transcribe-failed`, `no-change`, `slice-extract-failed`).

Read `repair-report.json` after running it. Windows marked `fixed` need no further look.
Windows marked `skipped` are the only ones that need your manual judgment: open
`transcript.md` around that timestamp, listen to the slice ffmpeg left behind in
`<out-dir>/repair_tmp/`, and decide by ear/context whether the flagged duration is real
speech or a Whisper artifact worth hand-correcting.

From here on, every downstream phase (captions, zooms, scene breakdown, overlays) reads
`transcript.repaired.json` when it exists, and falls back to `transcript.json` only if it
doesn't.

**Why the script works this way** (background, not steps you need to run by hand
anymore):

Re-transcribing an isolated slice with `--condition-on-previous-text False` reveals the
true word onsets that a full-video pass can absorb into a neighboring word -- but it does
not automatically "smooth" a genuinely long word into a shorter one. If the isolated run
independently agrees with the original on a word's duration, that duration is real, not an
artifact, and the script leaves it alone.

The catch is that isolated-slice timing drifts +/-0.2-0.5s at the slice edges even when
both runs agree on the word itself: a word right at the slice boundary gets its onset
clamped to the slice's own start/end, which is a fake onset, not a real one. So the script
never anchors on edge words (anything within 0.25s of the slice bounds); it only accepts a
splice when the first and last interior words that match by text also agree in absolute
timing within 0.35s between the two runs. Splicing at a slice edge can also produce
duplicate or near-duplicate tokens where the original and the re-transcribed slice both
claim the same word -- the script's final cleanup pass dedupes adjacent identical words
that land less than 450ms apart, keeping the later one.

## Step 4: write `transcript.md`

Only after the audit passes. Human-readable, `[M:SS]` markers per segment.

Read `transcript.md` end to end. Not skim, read it, and understand what the video is
actually about: topic, structure, key claims, emotional beats. Then write a 5-10 line
content summary at the top of the file, above the segments.

This isn't busywork. The scene breakdown in Phase 3 (`references/scene-breakdown.md`)
depends on you actually understanding what the video says. You cannot break a video into
scenes you haven't read.
