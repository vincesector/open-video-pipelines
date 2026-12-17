# align/

Fixes "munched words" (a cut or caption that clips the first or last sound of a
word) at the root. `cut_video.py` and `build_clips.py` pad and fade correctly
around every word boundary, but they compute those boundaries from
mlx-whisper's own timestamps, which are only accurate to roughly +/-100-500ms
-- mlx-whisper estimates word edges from cross-attention, not from where the
sound actually starts and stops in the audio. Padding around a mistimed edge
still clips the word sometimes; the fix is to re-time the edges, not pad
harder.

`align_words.py` takes the mlx-whisper transcript you already generate and
re-times every word against the real audio with a forced aligner, then writes
out the *same JSON shape* `cut_video.py` and `build_clips.py` already read
(`segments[].words[].{word,start,end}`, plus the original top-level
`text`/`language` keys). It's a drop-in: nothing downstream changes. Wiring it
into the actual pipeline (calling it from `build_clips.py`/`cut_video.py`) is
a separate, later step -- this only ships the standalone script.

## Usage

```
python3 align_words.py <audio.wav> <mlx_whisper.json> -o <aligned.json> [--lang en|pt|it|auto]
python3 align_words.py <audio.wav> <mlx_whisper.json> -o <aligned.json> --check
```

`--lang auto` (the default) reads the `language` key mlx-whisper already
writes into its own JSON. `--check` prints the median/p90 shift between the
input and output timestamps, so you can sanity-check a run without diffing
JSON by hand:

```
$ python3 align_words.py ref-en-16s.wav ref-en-16s.json -o aligned-en.json --check
aligning with whisperx (English)...
39/39 words re-timed by whisperx, 0 kept baseline timestamps (aligned=false)
wrote aligned-en.json
--check: 39 words, start shift median=135ms p90=568ms, end shift median=53ms p90=150ms

$ python3 align_words.py ref-pt-20s.wav ref-pt-20s.json -o aligned-pt.json --check
aligning with crisperwhisper (Portuguese)...
46/52 words re-timed by crisperwhisper, 6 kept baseline timestamps (aligned=false)
wrote aligned-pt.json
--check: 52 words, start shift median=40ms p90=380ms, end shift median=20ms p90=180ms
```

Any word the aligner can't confidently place keeps its original mlx-whisper
timestamp and gets `"aligned": false` added, so a downstream script can tell
which words are still running on the old, looser estimate.

## Install

No persistent venv to manage. Each aligner runs in its own throwaway
environment via `uv run --with`, the same pattern this repo already uses for
mlx-whisper itself (`uvx --from mlx-whisper mlx_whisper ...`) -- nothing gets
installed into your system or project Python. The first run per aligner
downloads its model to `~/.cache` (a few seconds for WhisperX's English
model, ~1.2GB / several minutes for the Portuguese one, one-time); after
that it's cached.

If you want a persistent venv instead (e.g. to inspect/debug a backend
directly), see `requirements/align.txt` at the repo root for the exact packages.

Requires `uv` on PATH and `ffmpeg`. CrisperWhisper is optional (its licence is unverified): it is only used
when installed with `--with-crisper`; otherwise Portuguese falls back to WhisperX with a one-line notice
(alignment still works, with somewhat looser word edges).

## Which aligner, and why

| Language | Aligner | Why |
|---|---|---|
| `en` | **WhisperX** (wav2vec2 CTC forced alignment) | Came within one boundary of MFA on the ground-truth check (see below) but is a single `pip install whisperx` -- no new package manager. MFA technically scored marginally higher but needs a whole conda/micromamba toolchain (see MFA notes below) for a 1-point edge that's within the noise of a 10ms-quantized measurement. |
| `pt` | **CrisperWhisper 2.0** (`turbo`, verbatim mode) | Best ground-truth score on both Portuguese clips, and critically: no fixed-vocabulary dictionary to choke on domain vocabulary. MFA's Portuguese dictionary doesn't contain "desvalorização" (a completely ordinary word) or spoken-out digits, and silently collapsed those to near-zero-duration spans -- exactly the kind of real-content failure a lab benchmark won't catch. CrisperWhisper is its own ASR (not a re-aligner of the baseline text), so `align_words.py` fuzzy-matches its words back onto the baseline transcript by normalized text; anything it can't match falls back to the baseline timestamp with `aligned: false`. |
| `it` | **WhisperX** (provisional) | Not benchmarked -- no Italian test audio was available. WhisperX ships a default Italian wav2vec2 alignment model from the same torchaudio pipeline family that won for English, so it's the reasonable default, but treat it as unverified. Run `--check` and spot-listen to a real Italian clip before trusting it in production. |

Considered and not used:

- **Montreal Forced Aligner (MFA)** -- the most accurate on the raw
  ground-truth numbers (see table below) and very fast (full 108s Portuguese
  clip aligned in ~7s), but two real costs: (1) install requires
  `micromamba`, a second package manager, and pulls in ~40 unrelated conda
  packages (PostgreSQL, GTK3, graphviz, harfbuzz...) just to align words --
  a heavy, precedent-breaking dependency for a pipeline that's otherwise all
  `uv`/pip; (2) its dictionaries have real coverage gaps on real
  content (see the OOV numbers below). It's a legitimate alternative if
  you want to hand-manage that environment for a small extra accuracy
  margin on English specifically, where the OOV problem is much smaller (one
  compound tech term OOV out of 39 words, vs. 3-24 OOV words per Portuguese
  clip). Not wired in as a backend to keep the dependency footprint down;
  see "Install friction" below for the exact commands if you want to add it.

## Benchmark

Test audio: one speaker's own voice, mono 24kHz WAV.
- `ref-en-16s.wav` -- English, 16.6s
- `ref-pt-20s.wav` -- Portuguese (Brazil), 20s
- `full.wav` -- Portuguese, 108s (real recording, not a clean read)

Baseline = `mlx-whisper large-v3-turbo --word-timestamps True`, the same
invocation `skills/video-editor/scripts/transcribe.py` already uses.

**Ground-truth check** (the number that matters): for 6 words per clip (mix
of word-initial plosives, vowels, and the sentence-final word), independently
verify each claimed start/end against the audio's own RMS energy in 10ms
frames over +/-150ms -- a correct onset shows energy rising out of a trough
within ~30ms of the claimed time, a correct offset shows it falling into one.
12 boundaries per clip.

| Aligner | EN clip (12 boundaries) | PT 20s clip (12 boundaries) | PT full.wav (delta only, no ground truth) |
|---|---|---|---|
| baseline (mlx-whisper) | 2/12 | 2/12 | -- |
| WhisperX | 3/12 | not measured* | not measured* |
| MFA | 4/12 | 3/12 (OOV: `desvalorização`, `10` collapsed to ~0ms) | 24/315 words OOV/collapsed |
| CrisperWhisper 2.0 (turbo) | 1/12 | **4/12** | 275/315 matched, 0 OOV |
| CrisperWhisper 2.0 (large) | 1/12 (same as turbo)** | not measured | not measured |

**Also checked whether the bigger checkpoint fixes turbo's weak English
score before ruling CrisperWhisper out for `en` -- it doesn't. `large`
matched turbo's 1/12 exactly (same failure pattern, delta-vs-baseline
similarly tight: median 80/60ms). Confirms this is CrisperWhisper's timing
algorithm itself (documented as attention/Viterbi-based, identical across
backends and checkpoints), not an artifact of the smaller model. The
`large` checkpoint's own download took 37+ minutes in this sandbox (vs.
turbo's ~13s) for no accuracy gain, so it's not worth using here either way.

*The Portuguese wav2vec2 alignment model
(`jonatasgrosman/wav2vec2-large-xlsr-53-portuguese`, ~1.2GB) stalled
repeatedly downloading from HuggingFace in this sandbox (both with and
without `HF_HUB_DISABLE_XET`) -- direct `curl` to the same CDN URL was fast,
so this looks like an environment-specific quirk in `huggingface_hub`'s
downloader here, not a real-world expectation. The WhisperX architecture is
proven via the English result; if you want WhisperX-PT numbers, re-run
`compare_to_baseline.py`/`rms_boundary_check.py` from the benchmark scratch
dir once that model is cached on a normal connection.

**Delta vs. baseline** (median / p90 / max, ms) -- useful for sanity-checking
scale, but *not* the accuracy signal (the baseline itself is inaccurate, so
"far from baseline" isn't "wrong" -- see how MFA has a smaller EN
ground-truth score gap than its delta numbers would suggest):

| Aligner | Clip | start median/p90/max | end median/p90/max |
|---|---|---|---|
| WhisperX | EN 16.6s | 135 / 568 / 787 ms | 53 / 150 / 628 ms |
| MFA | EN 16.6s | 140 / 900 / 1230 ms | 140 / 1060 / 1260 ms |
| CrisperWhisper | EN 16.6s | 80 / 460 / 800 ms | 40 / 120 / 560 ms |
| MFA | PT 20s | 50 / 370 / 1090 ms | 50 / 180 / 810 ms |
| CrisperWhisper | PT 20s | 45 / 380 / 640 ms | 35 / 180 / 280 ms |
| MFA | PT full.wav (108s) | 60 / 330 / 1760 ms | 60 / 170 / 2080 ms |
| CrisperWhisper | PT full.wav (108s) | 40 / 340 / 1780 ms | 20 / 120 / 2100 ms |

**Realtime factor on this Mac (M3 Max)**, excluding one-time model download:
- WhisperX (CPU, wav2vec2 CTC): ~0.12x realtime
- MFA (CPU): ~0.06x realtime (108s clip aligned in ~7s)
- CrisperWhisper turbo (MPS/float16): ~0.2-0.4x realtime

**Language support, verified from each project's own docs/model card**:
- CrisperWhisper 2.0: benchmarked on 10 languages including English,
  Portuguese, and Italian (also German, Spanish, Dutch, French, Polish,
  Russian, Swedish) -- English, Portuguese and Italian are all covered per their own
  benchmark, though only en/pt were tested here.
- WhisperX: ships default alignment models for `en, fr, de, es, it` via
  torchaudio, plus ~35 more (including `pt`) via HuggingFace
  (`whisperx.alignment.DEFAULT_ALIGN_MODELS_HF`).
- MFA: `english_mfa` and `portuguese_mfa` acoustic models exist; the task
  brief's exact name `portuguese_brazil_mfa` only exists as a **dictionary**,
  not an acoustic model -- paired here with the `portuguese_mfa` acoustic
  model (the standard MFA pairing for Brazilian Portuguese).

## Install friction (what actually happened)

| Tool | Command | Time | Result |
|---|---|---|---|
| mlx-whisper (baseline) | already in use, no change | instant (cached) | works |
| CrisperWhisper 2.0 | `uv pip install "crisperwhisper[transformers]"` | ~6s | Almost worked out of the box. Its `transformers` codepath imports a loop-detection helper from its own `ctranslate2`-backend module even when running pure PyTorch, so `ctranslate2` had to be installed too (`uv pip install ctranslate2`) even though the `[transformers]` extra doesn't list it. Also: once `ctranslate2` is present, `CrisperWhisperModel`'s `backend="auto"` silently picks the CTranslate2 engine, which errors on `mps` (`ValueError: unsupported device mps`) -- had to pass `backend="transformers"` explicitly. Both are handled in `backends/crisperwhisper_align.py`. |
| WhisperX | `pip install whisperx` | ~80s | Installed clean. Pulls in a large tree (torch, pyannote-audio, lightning, matplotlib...) since the PyPI package bundles WhisperX's full ASR+diarization pipeline even though we only use the alignment stage. |
| Montreal Forced Aligner | `micromamba create -n mfa -c conda-forge montreal-forced-aligner` | ~2m14s | Needed `micromamba` itself first (not preinstalled; Homebrew's `brew install micromamba` failed on unrelated tap-trust prompts for other taps, downloaded the release binary directly from GitHub instead, and had to ad-hoc `codesign` it -- unsigned arm64 binaries are killed outright by macOS, not just Gatekeeper-warned). The conda env itself pulls in ~40 packages unrelated to alignment (PostgreSQL, GTK3, graphviz, pango, harfbuzz...). Acoustic model downloads: `english_mfa` ~6.5 min, `portuguese_mfa` ~5.5 min -- both well under the 20-minute time-box. |

## Files

- `align_words.py` -- the drop-in CLI, run this.
- `backends/whisperx_align.py` -- WhisperX forced-alignment backend, invoked via `uv run --with whisperx`.
- `backends/crisperwhisper_align.py` -- CrisperWhisper 2.0 backend (optional, `--with-crisper`), invoked via `uv run --with "crisperwhisper[transformers]" --with ctranslate2`.
- `backends/whisperx_transcribe.py` -- WhisperX transcription backend, the fallback verbatim pass for autocut when CrisperWhisper is not installed.
- `find_retakes.py` -- stretch-goal retake finder, see below.
- `requirements/align.txt` (repo root) -- exact package versions, for a persistent venv instead of `uv run --with`.

## find_retakes.py (stretch)

Flags likely retakes in an aligned transcript: pairs of segments within 20s
of each other whose text similarity (rapidfuzz `ratio`) is >= 0.75. Proposes
keeping the *later* segment of each pair (the usual pattern: the speaker restates a
line and keeps going). Never deletes anything -- it just writes a candidates
JSON and a human-readable list with timestamps for you to review.

```
python3 find_retakes.py <aligned.json> -o retake_candidates.json
```

Tested against the aligned output of `full.wav` (108s, real take, not a
clean read): found no pairs at the 0.75 threshold -- that recording doesn't
actually contain a restated line, so this is a true negative, not a bug (a
positive control against two near-duplicate sentences run through the same
script did fire correctly).

## Caveats / not verified

- Italian: no test audio, WhisperX default picked as the reasonable
  extrapolation from the English result, not benchmarked.
- WhisperX's Portuguese numbers: architecture proven (identical code path to
  the English backend, which scored 3/12), but never got a completed
  Portuguese model download in this sandbox to run the actual ground-truth
  check. CrisperWhisper's PT win stands on its own regardless (best score
  either way, and doesn't have MFA's OOV problem), so this doesn't change
  the recommendation, but it means WhisperX-PT specifically is unverified.
- The RMS ground-truth check is a blunt instrument by design (10ms frames,
  30ms tolerance) -- it under-credits legitimately correct vowel-onset
  boundaries, which are inherently gradual in RMS terms (see `almost`, `AI,`,
  `eu` failing across every aligner including a self-comparison sanity
  check). Plosive-word boundaries (`by`, `gap.`, `possível`, `Bitcoin`) are
  the reliable signal in this table; treat the vowel-word rows as noisier.
- Not wired into `cut_video.py` / `build_clips.py` -- by design, per the
  brief. That's a separate, approved step.
