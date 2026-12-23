#!/usr/bin/env python3
"""Whisper for machines without MLX (Windows): faster-whisper behind the mlx_whisper command line.

`cli()` returns the command prefix every script puts in front of the same mlx_whisper flags:

    macOS    uvx --from mlx-whisper==0.4.3 mlx_whisper            (unchanged)
    Windows  uv run ... python scripts/lib/whisper_backend.py     (this file; same flags, same JSON)

JSON written, key for key what mlx_whisper writes, so nothing downstream knows which one ran:

    {"text", "segments": [{"id","seek","start","end","text","tokens","temperature","avg_logprob",
     "compression_ratio","no_speech_prob","words":[{"word","start","end","probability"}]}], "language"}

Device: the CPU, always, unless the transcription device is set to cuda (VP_WHISPER_DEVICE=cuda, or
install-windows.cmd -Gpu). The GPU run is a child process, so a missing or broken NVIDIA library, even one that
kills the process, falls back to the CPU with a one-line notice. The GPU path has not been tested on real hardware.

Model: large-v3-turbo; the light install uses small. VP_WHISPER_MODEL overrides both.
VP_WHISPER_BACKEND=faster runs this path on a Mac (tests).
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vp_platform  # noqa: E402

REQUIREMENTS = vp_platform.REPO / "requirements"
MLX_VERSION = "0.4.3"
DEFAULT_MODEL = "large-v3-turbo"
SAMPLE_RATE = 16000


def is_mlx():
    forced = os.environ.get("VP_WHISPER_BACKEND")
    return forced == "mlx" if forced else not vp_platform.IS_WINDOWS


def model_name():
    return os.environ.get("VP_WHISPER_MODEL") or vp_platform.install_info().get("whisper_model") or DEFAULT_MODEL


def device():
    return os.environ.get("VP_WHISPER_DEVICE") or vp_platform.install_info().get("device") or "cpu"


def uv_python(dev=None):
    """`uv run ... python` with faster-whisper available."""
    req = "whisper-gpu.txt" if (dev or device()) == "cuda" else "whisper-cpu.txt"
    return ["uv", "run", "--no-project", "--python", "3.11", "--with-requirements", str(REQUIREMENTS / req), "python"]


def cli(mlx_spec="mlx-whisper"):
    """Command prefix for a word transcript. Append the audio path and mlx_whisper flags."""
    if is_mlx():
        return ["uvx", "--from", mlx_spec, "mlx_whisper"]
    return [*uv_python("cpu"), str(Path(__file__).resolve())]


def engine():
    return "mlx-whisper-large-v3-turbo" if is_mlx() else f"faster-whisper-{model_name()}"


def detect_language(wav, starts):
    """(language, probability) averaged over the 30 s that follow each start time. Raises on failure."""
    r = subprocess.run([*uv_python("cpu"), str(Path(__file__).resolve()), str(wav), "--detect", json.dumps(starts)],
                       capture_output=True, text=True, check=True)
    d = json.loads(r.stdout.strip().splitlines()[-1])
    return d["lang"], d["prob"]


def texts(wavs, language, out_json):
    """Plain text of many short clips with one model load, {wav: text} written to out_json."""
    return [*uv_python("cpu"), str(Path(__file__).resolve()), *map(str, wavs), "--texts", str(out_json),
            *(["--language", language] if language else [])]


# ------------------------------------------------------------ worker (inside the faster-whisper environment)

def _add_nvidia_dlls():
    """The pip packages put cublas and cudnn in site-packages\\nvidia\\*\\bin, where Windows does not look."""
    if vp_platform.IS_WINDOWS:
        for p in sys.path:
            for d in Path(p).glob("nvidia/*/bin"):
                os.add_dll_directory(str(d))
                os.environ["PATH"] = f"{d}{os.pathsep}{os.environ['PATH']}"


def _load(dev):
    from faster_whisper import WhisperModel
    if dev == "cuda":
        _add_nvidia_dlls()
        return WhisperModel(model_name(), device="cuda", compute_type="int8_float16")
    # int8 is the CPU format: a quarter of the memory of float32
    return WhisperModel(model_name(), device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)


def _to_json(segments, language):
    out = []
    for i, s in enumerate(segments):
        seg = {"id": i, "seek": s.seek, "start": float(s.start), "end": float(s.end), "text": s.text,
               "tokens": list(s.tokens), "temperature": s.temperature, "avg_logprob": s.avg_logprob,
               "compression_ratio": s.compression_ratio, "no_speech_prob": s.no_speech_prob}
        if s.words is not None:
            seg["words"] = [{"word": w.word, "start": round(float(w.start), 2), "end": round(float(w.end), 2),
                             "probability": float(w.probability)} for w in s.words]
        out.append(seg)
    return {"text": "".join(s["text"] for s in out), "segments": out, "language": language}


def _transcribe(model, wav, a):
    kw = {"language": a.language, "word_timestamps": a.word_timestamps,
          "condition_on_previous_text": a.condition_on_previous_text}
    if a.word_timestamps and a.hallucination_silence_threshold is not None:
        kw["hallucination_silence_threshold"] = a.hallucination_silence_threshold
    if a.temperature is not None:
        kw["temperature"] = a.temperature
    segments, info = model.transcribe(str(wav), **kw)
    return _to_json(segments, info.language)   # the generator does the work here


def _detect(model, wav, starts):
    from faster_whisper.audio import decode_audio
    audio = decode_audio(str(wav), sampling_rate=SAMPLE_RATE)
    total, n = {}, 0
    for t in starts:
        chunk = audio[int(t * SAMPLE_RATE):int((t + 30) * SAMPLE_RATE)]
        if len(chunk) < SAMPLE_RATE * 3:
            continue
        for code, p in model.detect_language(chunk)[2]:
            total[code] = total.get(code, 0.0) + float(p)
        n += 1
    lang = max(total, key=total.get) if n else None
    return {"lang": lang, "prob": total[lang] / n if n else 0.0}


def _run(a, dev):
    model = _load(dev)
    if a.detect is not None:
        print(json.dumps(_detect(model, a.audio[0], json.loads(a.detect))))
    elif a.texts:
        a.temperature, a.word_timestamps, a.condition_on_previous_text = 0, False, False
        got = {p: "\n".join(s["text"].strip() for s in _transcribe(model, p, a)["segments"]) for p in a.audio}
        Path(a.texts).write_text(json.dumps(got, ensure_ascii=False), encoding="utf-8")
    else:
        out = Path(a.output_dir)
        out.mkdir(parents=True, exist_ok=True)
        for p in a.audio:
            data = _transcribe(model, p, a)
            (out / f"{Path(p).stem}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def _flag(s):
    if s not in ("True", "False"):
        raise argparse.ArgumentTypeError(f"expected True or False, got {s!r}")
    return s == "True"


def parse(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("audio", nargs="+")
    ap.add_argument("--model", help="accepted for mlx_whisper compatibility; the installed model is used")
    ap.add_argument("--language")
    ap.add_argument("--word-timestamps", type=_flag, default=False)
    ap.add_argument("--condition-on-previous-text", type=_flag, default=True)
    ap.add_argument("--hallucination-silence-threshold", type=float)
    ap.add_argument("--temperature", type=float)
    ap.add_argument("--output-format", choices=["json"], default="json")
    ap.add_argument("--output-dir", default=".")
    ap.add_argument("--texts", metavar="OUT.json", help="write {path: plain text} instead of one JSON per file")
    ap.add_argument("--detect", metavar="[SECONDS,...]", help="print the spoken language at these times")
    ap.add_argument("--device", choices=["cpu", "cuda"], help=argparse.SUPPRESS)
    return ap.parse_args(argv)


def main():
    a = parse(sys.argv[1:])
    if a.device is None and a.detect is None and device() == "cuda":
        r = subprocess.run([*uv_python("cuda"), str(Path(__file__).resolve()), *sys.argv[1:], "--device", "cuda"])
        if r.returncode == 0:
            return
        print(f"notice: transcription on the NVIDIA GPU failed (exit {r.returncode}); repeating it on the CPU, "
              "which is slower and gives the same kind of result.", file=sys.stderr)
    _run(a, a.device or "cpu")


if __name__ == "__main__":
    main()
