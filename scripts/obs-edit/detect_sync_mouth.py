#!/usr/bin/env python3
"""Measure the audio/video sync offset of a talking-head recording from the mouth (lip opening vs speech envelope).

Drop-in for detect_sync.py: same CLI (`<video> [--windows N] [--window-len S] [--json] [--pooled] [--keep-tmp]`),
same JSON keys (`median_offset_ms`, `min_confidence`, `spread_ms`, `drift_ms`, `windows[]`), same exit rule (non-zero
when the measurement is unreliable) and the same sign convention as fix_sync.sh:

    negative offset: audio is LATE, advance it (trim its start)
    positive offset: audio is EARLY, delay it (pad its start)

Permissive dependencies only: MediaPipe Face Landmarker (Apache-2.0) and numpy. Run it with any python3; it re-runs
itself under `<paths.venvs>/venvs/sync` (paths from scripts/lib/vp_config.py), which `--setup` creates with uv from
requirements/sync.txt. The landmarker model is downloaded on first use from Google's storage into
`<paths.venvs>/models/` and checked against a pinned SHA-256.

Method, per window of speech (N evenly spaced windows, the first 2 s skipped):
  mouth[k]  inner lip distance (mean of three upper/lower inner-lip landmark pairs) divided by the distance between
            the outer eye corners, at each video frame's own presentation time. The landmarker runs per frame (IMAGE
            mode): its VIDEO mode tracks and smooths, which lagged the lips by about 10 ms. No face is a gap.
  audio[k]  RMS of the 1 to 4 kHz band in a 64 ms Hann window centred on the same frame time. The low band (voicing)
            stays loud through a whole phrase; 1 to 4 kHz follows each syllable and doubled the confidence.
  feature   opening velocity (positive part of the frame-to-frame change of mouth[k]) against onset strength (positive
            part of the change of sqrt(audio[k])), each with its 1 s moving average removed and z-scored. Opening
            matched to onset lands on the lip release of p/b bursts; aperture against loudness read 15 to 30 ms
            "audio late", because the mouth opens before the vowel gets loud.
  r(lag)    Pearson correlation of feature_mouth[k] with feature_audio[k - lag], lag in -500..+500 ms (whole frames).
The per-window curves are pooled weighted by their usable frames; the offset is the pooled peak refined to sub-frame by
a parabola through its three highest points. Confidence is the pooled peak minus the curve median (correlation units).
It fails (non-zero exit, JSON still printed) below MIN_CONFIDENCE, with fewer than two usable windows, or when the peak
sits on the edge of the search range; with no face and speech anywhere it fails without JSON. Window spread and drift
use the windows whose own confidence passes the floor. Default 6 windows: one window costs a few seconds, not minutes.

Sign: a peak at lag L means video frame k pairs with audio frame k - L, so the right audio sits L frames EARLIER in the
track: the audio is early by L frames, positive, exactly the fix_sync.sh convention.
"""
import argparse
import contextlib
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
import vp_platform  # noqa: E402

REQUIREMENTS = REPO / "requirements" / "sync.txt"


def base_dir():
    try:
        sys.path.insert(0, str(REPO / "scripts" / "lib"))
        import vp_config
        return vp_config.venvs_dir()
    except Exception:
        return Path("~/.local/share/video-pipelines").expanduser()


BASE = base_dir()
VENV = BASE / "venvs" / "sync"
VENV_PY = vp_platform.venv_python(VENV)
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/"
             "face_landmarker.task")
MODEL_SHA256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"
MODEL_PATH = BASE / "models" / "face_landmarker.task"

MAX_LAG_MS = 500.0
AUDIO_SR = 16000
AUDIO_WIN = 1024            # 64 ms at 16 kHz
BAND_HZ = (1000.0, 4000.0)
DETREND_S = 1.0
DECODE_LONG_SIDE = 960      # frames go to the landmarker at this size; a talking-head face stays ~200 px wide
INNER_LIP_PAIRS = ((13, 14), (82, 87), (312, 317))
EYE_CORNERS = (33, 263)
MIN_FACE_FRACTION = 0.6     # a window with fewer face frames is skipped
MIN_SPEECH_FRACTION = 0.25  # a window with less speech is skipped
MIN_CONFIDENCE = 0.12       # pooled peak minus median: synced talking heads 0.25 to 0.32, mismatched audio < 0.06
CONVENTION = "negative=audio late/advance(trim); positive=audio early/delay(pad) -- matches fix_sync.sh"


def setup():
    if not shutil.which("uv"):
        sys.exit("uv is needed to build the sync venv: https://docs.astral.sh/uv/")
    VENV.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["uv", "venv", "--python", "3.12", str(VENV)], check=True)
    subprocess.run(["uv", "pip", "install", "--python", str(VENV_PY), "-r", str(REQUIREMENTS)], check=True)
    subprocess.run([str(VENV_PY), __file__, "--fetch-model"], check=True)
    print(f"sync venv ready at {VENV}")


def ensure_deps():
    """Re-run this script under the sync venv when mediapipe is not importable here."""
    try:
        import mediapipe  # noqa: F401
        import numpy  # noqa: F401
        return
    except ImportError:
        pass
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve():
        vp_platform.rerun_under(VENV_PY, [__file__, *sys.argv[1:]])
    sys.exit(f"mediapipe is not installed and the sync venv is missing ({VENV}); run: {__file__} --setup")


def fetch_model():
    if MODEL_PATH.exists() and sha256(MODEL_PATH) == MODEL_SHA256:
        return MODEL_PATH
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = MODEL_PATH.with_suffix(".part")
    with urllib.request.urlopen(MODEL_URL, timeout=120) as r, open(tmp, "wb") as f:
        shutil.copyfileobj(r, f)
    got = sha256(tmp)
    if got != MODEL_SHA256:
        tmp.unlink()
        sys.exit(f"face landmarker model checksum mismatch ({got}), refusing to use it")
    tmp.replace(MODEL_PATH)
    return MODEL_PATH


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ------------------------------------------------------------------ media

def probe(video):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height,avg_frame_rate:format=duration", "-of", "json", video],
                       check=True, capture_output=True, text=True)
    j = json.loads(r.stdout)
    s = j["streams"][0]
    num, den = (int(x) for x in s["avg_frame_rate"].split("/"))
    return float(j["format"]["duration"]), num / den, int(s["width"]), int(s["height"])


def decode_frames(video, start, length, w, h):
    """RGB frames of [start, start+length) and each frame's presentation time in the input timeline (seconds)."""
    import numpy as np
    scale = DECODE_LONG_SIDE / max(w, h)
    ow, oh = (int(round(w * scale / 2)) * 2, int(round(h * scale / 2)) * 2) if scale < 1 else (w, h)
    cmd = ["ffmpeg", "-v", "info", "-nostats", "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-copyts", "-i", video,
           "-an", "-vf", f"scale={ow}:{oh},showinfo", "-fps_mode", "passthrough",
           "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    p = subprocess.run(cmd, capture_output=True, check=True)
    frames = np.frombuffer(p.stdout, np.uint8).reshape(-1, oh, ow, 3)
    times = [float(line.split("pts_time:")[1].split()[0])
             for line in p.stderr.decode(errors="replace").splitlines() if "pts_time:" in line]
    n = min(len(frames), len(times))
    return frames[:n], np.array(times[:n])


def decode_audio(video, start, length):
    """Mono 16 kHz float audio of [start-pad, start+length+pad) and the input-timeline time of its first sample."""
    import numpy as np
    pad = AUDIO_WIN / AUDIO_SR + MAX_LAG_MS / 1000.0
    a0 = max(0.0, start - pad)
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{a0:.3f}", "-t", f"{length + 2 * pad:.3f}", "-i", video,
           "-vn", "-ac", "1", "-ar", str(AUDIO_SR), "-f", "f32le", "-"]
    p = subprocess.run(cmd, capture_output=True, check=True)
    return np.frombuffer(p.stdout, np.float32), a0


# ---------------------------------------------------------------- signals

@contextlib.contextmanager
def native_stderr_muted():
    """MediaPipe's C++ runtime prints INFO lines on fd 2 that no setting turns off."""
    sys.stderr.flush()
    saved = os.dup(2)
    devnull = os.open(os.devnull, os.O_WRONLY)
    os.dup2(devnull, 2)
    try:
        yield
    finally:
        os.dup2(saved, 2)
        os.close(devnull)
        os.close(saved)


def mouth_signal(frames, times, landmarker):
    """Inner-lip opening / eye-corner distance per frame, NaN where no face was found."""
    import mediapipe as mp
    import numpy as np
    h, w = frames.shape[1:3]
    out = np.full(len(frames), np.nan)
    for i, fr in enumerate(frames):
        res = landmarker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(fr)))
        if not res.face_landmarks:
            continue
        lm = res.face_landmarks[0]
        p = lambda j: np.array([lm[j].x * w, lm[j].y * h])  # noqa: E731
        eye = np.linalg.norm(p(EYE_CORNERS[0]) - p(EYE_CORNERS[1]))
        if eye < 1e-3:
            continue
        out[i] = np.mean([np.linalg.norm(p(a) - p(b)) for a, b in INNER_LIP_PAIRS]) / eye
    return out


def audio_envelope(audio, a0, times):
    """RMS of the speech band in a Hann window centred on each time."""
    import numpy as np
    win = np.hanning(AUDIO_WIN)
    freqs = np.fft.rfftfreq(AUDIO_WIN, 1.0 / AUDIO_SR)
    band = (freqs >= BAND_HZ[0]) & (freqs <= BAND_HZ[1])
    padded = np.concatenate([np.zeros(AUDIO_WIN), audio, np.zeros(AUDIO_WIN)])
    centres = np.round((times - a0) * AUDIO_SR).astype(int) + AUDIO_WIN
    idx = centres[:, None] - AUDIO_WIN // 2 + np.arange(AUDIO_WIN)[None, :]
    idx = np.clip(idx, 0, len(padded) - 1)
    spec = np.abs(np.fft.rfft(padded[idx] * win, axis=1)) ** 2
    return np.sqrt(spec[:, band].sum(axis=1))


def fill_gaps(x, max_gap):
    """Linear interpolation over NaN runs up to max_gap frames; longer runs stay NaN."""
    import numpy as np
    x = x.copy()
    isn = np.isnan(x)
    if isn.all() or not isn.any():
        return x
    good = np.flatnonzero(~isn)
    interp = np.interp(np.arange(len(x)), good, x[good])
    i = 0
    while i < len(x):
        if isn[i]:
            j = i
            while j < len(x) and isn[j]:
                j += 1
            if 0 < i and j < len(x) and j - i <= max_gap:
                x[i:j] = interp[i:j]
            i = j
        else:
            i += 1
    return x


def normalise(x, fps):
    """Remove the 1 s moving average, z-score the valid part (NaN stays NaN)."""
    import numpy as np
    k = max(3, int(round(DETREND_S * fps)) | 1)
    valid = ~np.isnan(x)
    xf = np.where(valid, x, 0.0)
    ker = np.ones(k)
    num = np.convolve(xf, ker, mode="same")
    den = np.convolve(valid.astype(float), ker, mode="same")
    y = np.where(valid, x - num / np.maximum(den, 1), np.nan)
    sd = np.nanstd(y)
    return (y - np.nanmean(y)) / sd if sd > 0 else y


def features(mouth, env, fps):
    """Opening velocity and onset strength (positive parts of the frame-to-frame change), detrended and z-scored."""
    import numpy as np
    m = fill_gaps(mouth, max_gap=int(fps // 5))
    return (normalise(np.maximum(np.gradient(m), 0), fps),
            normalise(np.maximum(np.gradient(np.sqrt(env)), 0), fps))


def lag_curve(mouth, audio, max_lag):
    """r[lag] = Pearson correlation of mouth[k] with audio[k - lag], lag in -max_lag..max_lag frames."""
    import numpy as np
    lags = np.arange(-max_lag, max_lag + 1)
    n = len(mouth)
    r = np.full(len(lags), np.nan)
    for i, L in enumerate(lags):
        m = mouth[max(0, L):n + min(0, L)]
        a = audio[max(0, -L):n - max(0, L)]
        ok = ~np.isnan(m) & ~np.isnan(a)
        if ok.sum() < 30:
            continue
        mm, aa = m[ok] - m[ok].mean(), a[ok] - a[ok].mean()
        den = np.sqrt((mm * mm).sum() * (aa * aa).sum())
        r[i] = (mm * aa).sum() / den if den > 0 else 0.0
    return lags, r


def parabola_peak(curve):
    """(index, value) of the maximum, refined to sub-sample by a parabola through it and its neighbours."""
    i = int(curve.argmax())
    if i == 0 or i == len(curve) - 1:
        return float(i), float(curve[i])
    y0, y1, y2 = float(curve[i - 1]), float(curve[i]), float(curve[i + 1])
    den = y0 - 2 * y1 + y2
    d = 0.5 * (y0 - y2) / den if den < -1e-12 else 0.0
    d = max(-0.5, min(0.5, d))
    return i + d, y1 - 0.25 * (y0 - y2) * d


def curve_offset_ms(curve, max_lag, fps):
    """(offset_ms, confidence, at_edge) of an r(lag) curve."""
    import numpy as np
    idx, val = parabola_peak(curve)
    at_edge = idx in (0.0, float(len(curve) - 1))
    return (idx - max_lag) * 1000.0 / fps, float(val - np.median(curve)), at_edge


def window_starts(duration, n, window_len, skip_start=2.0):
    span = duration - skip_start - window_len
    if span < 0:
        raise SystemExit(f"video too short ({duration:.1f}s) for a {window_len:.0f}s window "
                         f"after skipping the first {skip_start:.0f}s")
    step = span / (n - 1) if n > 1 else 0.0
    return [skip_start + i * step for i in range(n)]


# ------------------------------------------------------------------- main

def measure(args):
    import numpy as np
    from mediapipe.tasks.python import BaseOptions, vision

    duration, fps, w, h = probe(args.video)
    max_lag = int(round(MAX_LAG_MS / 1000.0 * fps))
    model = fetch_model()
    windows, curves, skipped = [], [], []
    dump = Path(tempfile.mkdtemp(prefix="detect_sync_mouth_")) if args.keep_tmp else None
    if dump:
        print(f"signals: {dump}", file=sys.stderr)
    opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_buffer=model.read_bytes()),
                                        running_mode=vision.RunningMode.IMAGE, num_faces=1)
    with native_stderr_muted():
        lmk = vision.FaceLandmarker.create_from_options(opts)
    for i, start in enumerate(window_starts(duration, args.windows, args.window_len)):
        end = start + args.window_len
        frames, times = decode_frames(args.video, start, args.window_len, w, h)
        mouth = mouth_signal(frames, times, lmk)
        del frames
        audio, a0 = decode_audio(args.video, start, args.window_len)
        env = audio_envelope(audio, a0, times)
        if dump:
            np.savez(dump / f"w{i}.npz", times=times, mouth=mouth, env=env, fps=fps, audio=audio, a0=a0)
        face_frac = float((~np.isnan(mouth)).mean()) if len(mouth) else 0.0
        loud = 20 * np.log10(env + 1e-9)
        speech_frac = float((loud > np.percentile(loud, 95) - 30).mean()) if len(loud) else 0.0
        row = {"window": i, "start": round(start, 1), "end": round(end, 1), "n_frames": int(len(times)),
               "face_fraction": round(face_frac, 3), "speech_fraction": round(speech_frac, 3)}
        if face_frac < MIN_FACE_FRACTION or speech_frac < MIN_SPEECH_FRACTION:
            why = "no face" if face_frac < MIN_FACE_FRACTION else "too little speech"
            print(f"window {i} [{start:.1f}-{end:.1f}s]: skipped ({why}: face {face_frac:.0%}, "
                  f"speech {speech_frac:.0%})", file=sys.stderr)
            skipped.append({**row, "skipped": why})
            continue
        m, a = features(mouth, env, fps)
        _, r = lag_curve(m, a, max_lag)
        if np.isnan(r).any():
            skipped.append({**row, "skipped": "too few usable frames"})
            continue
        off, conf, _ = curve_offset_ms(r, max_lag, fps)
        n_used = int((~np.isnan(m)).sum())
        windows.append({**row, "offset_ms": round(off, 1), "confidence": round(conf, 3), "n_used": n_used})
        curves.append((r, n_used))
    with native_stderr_muted():
        lmk.close()
    return fps, max_lag, windows, curves, skipped


def summarise(args, fps, max_lag, windows, curves, skipped):
    import numpy as np
    total = sum(n for _, n in curves)
    pooled = sum(c * n for c, n in curves) / total
    offset_ms, confidence, at_edge = curve_offset_ms(pooled, max_lag, fps)
    offs = [w["offset_ms"] for w in windows if w["confidence"] >= MIN_CONFIDENCE] or [w["offset_ms"] for w in windows]
    rank = np.corrcoef(np.arange(len(offs)), np.array(offs))[0, 1] if len(offs) > 2 and np.ptp(offs) > 0 else 0.0
    drift_ms = round(offs[-1] - offs[0], 1) if abs(rank) > 0.8 else 0.0
    return {
        "video": args.video, "method": "mouth", "pooled": True, "fps": round(fps, 3), "windows": windows,
        "skipped_windows": skipped,
        "median_offset_ms": round(offset_ms, 1),
        "median_offset_frames": round(offset_ms * fps / 1000.0, 2),
        "spread_ms": round(max(offs) - min(offs), 1),
        "min_confidence": round(confidence, 3),
        "drift_ms": drift_ms if abs(drift_ms) > 40 else 0.0,
        "at_search_edge": bool(at_edge),
        "convention": CONVENTION,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("video", nargs="?")
    ap.add_argument("--windows", type=int, default=6)
    ap.add_argument("--window-len", type=float, default=20.0)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--pooled", action="store_true", help="accepted for detect_sync.py compatibility; always pooled")
    ap.add_argument("--keep-tmp", action="store_true", help="save each window's signals (npz) to a temp dir, for debugging")
    ap.add_argument("--setup", action="store_true", help="create the sync venv with uv and fetch the model")
    ap.add_argument("--fetch-model", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    if args.setup:
        return setup()
    ensure_deps()
    if args.fetch_model:
        print(fetch_model())
        return
    if not args.video:
        ap.error("video is required")

    fps, max_lag, windows, curves, skipped = measure(args)
    if not windows:
        sys.exit("no window had a face and speech; nothing to report (is this a talking-head recording?)")
    s = summarise(args, fps, max_lag, windows, curves, skipped)
    if args.json:
        print(json.dumps(s, indent=2))
    else:
        print(f"{'window':<8}{'start-end':<14}{'ms':<9}{'confidence':<12}")
        for w in windows:
            print(f"{w['window']:<8}{w['start']:.1f}-{w['end']:.1f}{'':<4}{w['offset_ms']:<9.1f}{w['confidence']:<12.3f}")
        off = s["median_offset_ms"]
        print(f"\npooled offset: {off:+.1f} ms, confidence {s['min_confidence']:.3f}, window spread {s['spread_ms']} ms"
              + (f", DRIFT {s['drift_ms']:+.0f} ms across the take" if s["drift_ms"] else ""))
        direction = "advance (trim) the audio" if off < 0 else "delay (pad) the audio"
        print(f"fix_sync.sh offset: {off / 1000:+.3f}  -> {direction}")
    if len(windows) < 2:
        sys.exit("only one window had a face and speech, too little to trust; rerun with more --windows")
    if s["at_search_edge"]:
        sys.exit(f"the best offset sits at the edge of the +/-{MAX_LAG_MS:.0f} ms search range; the true offset is "
                 f"larger or the signal is noise, do not trust it")
    if s["min_confidence"] < MIN_CONFIDENCE:
        sys.exit(f"pooled confidence {s['min_confidence']:.3f} is below the {MIN_CONFIDENCE} floor -- detection is "
                 f"unreliable on this footage (face too small, turned away, mouth hidden?)")


if __name__ == "__main__":
    main()
