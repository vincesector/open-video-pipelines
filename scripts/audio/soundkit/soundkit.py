#!/usr/bin/env python3
"""House sound kit for the video pipelines: about 120 processed SFX, an optional music bed, an SFX track placer and an audit.

    soundkit.py sfx <tag|event> [--variant N|random] [--json]   library path + peak_time + duration
    soundkit.py place events.json --out sfx_track.wav [--graphics|--profile P]   [{t, tag|event}] -> one mixed SFX track, each transient on t
    soundkit.py export <public_dir> [--tags a,b]             copy kit wavs + manifest.json into a Remotion public/ (soundkit/)
    soundkit.py bed <music.wav> --length S [--under voice.wav] [--out bed.wav]   OPTIONAL music (off by default), one constant level
    soundkit.py audit <video> [--target -14]                 loudness, true peak, clicks
    soundkit.py list                                          tags, counts, engines
    soundkit.py build [--tags a,b] [--force]                  (re)build the code-made tags (procedural_sfx.py, musical.py)

Timing rule (dynamic-edit): a sound fires at  beat - peak_time  so its transient lands on the beat. `place` does that
for you: give it the beat as t.

Level: every library file is loudness-matched (loudest 100 ms RMS -20 dBFS, sample peak capped at -2 dBFS, a -2 dBTP
ceiling), so one gain fits all tags. The default lives in event_map.json (`sfx_gain_db`, read through kit.py): -22 dB =
0.079 on a voice bed at -14 LUFS, SFX about 28 dB under the voice. `place` applies it unless --gain, or an event's own
`gain` (linear) or `gain_db`, says otherwise; --voice-lufs keeps the same distance under a voice bed that is not at -14 LUFS.
Events: name an event from event_map.json (scene_in, hero_word, card_in, ...) or a tag; the map is the one place that
decides which sound answers which thing on screen.

Sources: every shipped sound is made by code, no samples and no model (catalog.py says which engine made each tag).
A tag missing from the library is built procedurally when catalog.py has a recipe for it, otherwise it is an error.
Needs numpy, scipy, soundfile and pyloudnorm in the Python that runs it.
"""
import argparse
import json
import math
import os
import random
import re
import subprocess
import sys
import tempfile
from collections import Counter

try:
    import numpy as np
    import pyloudnorm
    import soundfile as sf
    from scipy.signal import resample_poly
except ImportError as e:
    raise SystemExit(f"soundkit needs numpy, scipy, soundfile and pyloudnorm ({e}); "
                     "pip install numpy scipy soundfile pyloudnorm in the venv that runs it")

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from catalog import TAGS  # noqa: E402
import kit  # noqa: E402

SR = 48000
LIB = kit.LIB
INDEX = f"{LIB}/index.json"
TARGET_RMS_DB = -20.0   # loudest 100 ms RMS of every library file
CEIL_DB = -2.0          # sample-peak ceiling
PER_TAG = 3
DEFAULT_GAIN = kit.gain()


def log(*a):
    print("[soundkit]", *a, file=sys.stderr, flush=True)

# ------------------------------------------------------------------------------------------------ audio helpers
def load_mono(path, sr=SR):
    x, s = sf.read(path, dtype="float32", always_2d=True)
    x = x.mean(1)
    if s != sr:
        g = math.gcd(s, sr)
        x = resample_poly(x, sr // g, s // g).astype(np.float32)
    return x


def db(v):
    return 20 * math.log10(max(float(v), 1e-12))


def rms100_db(y):
    """loudest 100 ms RMS (dBFS); sounds shorter than 100 ms are zero-padded to it"""
    n = int(0.1 * SR)
    if len(y) < n:
        y = np.pad(y, (0, n - len(y)))
    cs = np.concatenate([[0.0], np.cumsum(y.astype(np.float64) ** 2)])
    ms = (cs[n:] - cs[:-n]) / n
    return 10 * math.log10(max(float(ms.max()), 1e-12))


def lufs_max(y):
    """loudest-block loudness: BS.1770 on the sound padded to 1 s (gating drops the empty blocks)"""
    z = np.pad(y, (int(0.3 * SR), max(int(1.0 * SR) - len(y) - int(0.3 * SR), int(0.3 * SR)))).astype(np.float64)
    try:
        v = pyloudnorm.Meter(SR).integrated_loudness(z)
        return round(float(v), 1) if np.isfinite(v) else None
    except Exception:  # noqa: BLE001
        return None


def peak_time(y):
    """seconds to the transient: the loudest 10 ms window, then its largest sample (what beat - peak_time needs)"""
    w = int(0.010 * SR)
    cs = np.concatenate([[0.0], np.cumsum(y.astype(np.float64) ** 2)])
    if len(y) <= w:
        return int(np.argmax(np.abs(y))) / SR
    ms = cs[w:] - cs[:-w]
    i = int(np.argmax(ms))
    return (i + int(np.argmax(np.abs(y[i:i + w])))) / SR


def onset_time(y):
    """first moment the 10 ms RMS envelope is within 12 dB of its maximum"""
    w = int(0.010 * SR)
    cs = np.concatenate([[0.0], np.cumsum(y.astype(np.float64) ** 2)])
    ms = (cs[w:] - cs[:-w]) if len(y) > w else np.array([cs[-1]])
    return (int(np.argmax(ms >= ms.max() * 10 ** (-12 / 10))) + w // 2) / SR


def analyse(y, anchor="peak"):
    return dict(duration=round(len(y) / SR, 4), peak_time=round(onset_time(y) if anchor == "onset" else peak_time(y), 4), peak_db=round(db(np.abs(y).max()), 2),
                rms100_db=round(rms100_db(y), 2), lufs_m_max=lufs_max(y))


def process(x, tail_db=52.0, max_dur=None, pre_ms=6.0, fin_ms=5.0, fout_ms=10.0):
    """raw generator output (mono 48 kHz) -> trimmed, faded, loudness-matched one-shot"""
    x = x.astype(np.float64) - float(np.mean(x))
    pk = float(np.abs(x).max())
    if db(pk) < -60:
        raise ValueError("silent")
    onset = int(np.argmax(np.abs(x) > pk * 10 ** (-40 / 20)))
    w = int(0.005 * SR)
    env = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, mode="same"))
    above = np.nonzero(env > pk * 10 ** (-tail_db / 20))[0]
    end = min(len(x), int(above[-1]) + int(0.010 * SR)) if len(above) else len(x)
    start = onset - int(pre_ms * SR / 1000)
    y = x[max(start, 0):end]
    if start < 0:
        y = np.pad(y, (-start, 0))
    if max_dur and len(y) > int(max_dur * SR):
        y = y[:int(max_dur * SR)]
    for n, head in ((int(fin_ms * SR / 1000), True), (int(fout_ms * SR / 1000), False)):
        n = min(n, len(y) // 2)
        ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(n) / max(n, 1))
        if head:
            y[:n] *= ramp
        else:
            y[len(y) - n:] *= ramp[::-1]
    g = min(10 ** ((TARGET_RMS_DB - rms100_db(y)) / 20), 10 ** ((CEIL_DB - db(np.abs(y).max())) / 20))
    return (y * g).astype(np.float32)


def edge_ok(y):
    """first and last sample inside -60 dBFS: nothing to click when the sound starts or stops"""
    return bool(abs(y[0]) < 1e-3 and abs(y[-1]) < 1e-3)


def write_wav(path, y, sr=SR):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    sf.write(path, y, sr, subtype="PCM_24")


# ------------------------------------------------------------------------------------------------ index
def load_index():
    if os.path.exists(INDEX):
        return json.load(open(INDEX))
    return {"version": 1, "sample_rate": SR, "normalisation": f"loudest 100 ms RMS {TARGET_RMS_DB} dBFS, sample peak capped {CEIL_DB} dBFS",
            "tags": {}}


def save_index(idx):
    os.makedirs(LIB, exist_ok=True)
    tmp = INDEX + ".tmp"
    json.dump(idx, open(tmp, "w"), indent=1, ensure_ascii=False)
    os.replace(tmp, INDEX)


def entries(tag, idx=None):
    return (idx or load_index())["tags"].get(tag, [])


# ------------------------------------------------------------------------------------------------ build (code-made tags only)
def build(tags, force=False):
    """rebuild code-made tags: catalog engine "procedural" (procedural_sfx.py) and the musical-* family (musical.py)"""
    import musical
    import procedural_sfx
    idx = load_index()
    todo = [t for t in tags if force or len(idx["tags"].get(t, [])) < PER_TAG]
    proc = [t for t in todo if TAGS.get(t, {}).get("engine") == "procedural"]
    mus = [t for t in todo if t.startswith("musical-")]
    other = sorted(set(todo) - set(proc) - set(mus))
    if other:
        raise SystemExit(f"cannot build {other}: only catalog.py engine 'procedural' tags and musical-* tags are made by code here "
                         f"(earshot-bank tags ship pre-rendered); map the event to an existing tag in event_map.json")
    if proc:
        procedural_sfx.build(proc)
    if mus:
        musical.build()
    return load_index()


def ensure_tag(tag):
    if len(entries(tag)) >= PER_TAG:
        return
    if TAGS.get(tag, {}).get("engine") != "procedural":
        raise SystemExit(f"no library sounds for '{tag}' and no procedural recipe in catalog.py; pick an existing tag "
                         f"(soundkit.py list) or map the event in event_map.json")
    log(f"tag '{tag}' not in the library: building it procedurally")
    build([tag])

def pick(tag, variant=None):
    es = entries(tag)
    if not es:
        raise SystemExit(f"no sounds for tag '{tag}'")
    if variant == "random":
        return random.choice(es)
    n = int(variant or 1)
    return es[(n - 1) % len(es)]


# ------------------------------------------------------------------------------------------------ commands
def cmd_sfx(a):
    a.tag = kit.tag_for(a.tag)
    ensure_tag(a.tag)
    e = pick(a.tag, a.variant)
    out = dict(e, path=f"{LIB}/{e['file']}")
    if a.json:
        print(json.dumps(out))
    else:
        print(f"{out['path']}  peak_time={e['peak_time']}s duration={e['duration']}s variant={e['variant']}/{len(entries(a.tag))} engine={e['engine']}")


def cmd_export(a):
    """kit wavs + manifest.json into <public>/soundkit/, for a Remotion project's staticFile()"""
    import shutil
    idx = load_index()
    tags = a.tags.split(",") if a.tags else list(idx["tags"])
    out = os.path.join(a.public, "soundkit")
    man = dict(gain_db=kit.SFX_GAIN_DB, ref_voice_lufs=kit.REF_VOICE_LUFS, events=kit.MAP["events"], profiles=kit.MAP.get("profiles", {}), tags={})
    for t in tags:
        ensure_tag(t)
        rows = entries(t)
        man["tags"][t] = [dict(file=e["file"], peak_time=e["peak_time"], duration=e["duration"]) for e in rows]
        for e in rows:
            os.makedirs(os.path.dirname(f"{out}/{e['file']}"), exist_ok=True)
            shutil.copy(f"{LIB}/{e['file']}", f"{out}/{e['file']}")
    json.dump(man, open(f"{out}/manifest.json", "w"), indent=1)
    print(f"{out}: {sum(len(v) for v in man['tags'].values())} sounds, {len(tags)} tags, gain {kit.SFX_GAIN_DB} dB")


def cmd_list(a):
    idx = load_index()
    for t, es in idx["tags"].items():
        print(f"{t:16s} {len(es)}  {','.join(sorted({e['engine'] for e in es})):24s} "
              f"peak_time {min(e['peak_time'] for e in es):.3f}-{max(e['peak_time'] for e in es):.3f}s  dur {min(e['duration'] for e in es):.2f}-{max(e['duration'] for e in es):.2f}s")
    print(f"{sum(len(v) for v in idx['tags'].values())} sounds, {len(idx['tags'])} tags")


def cmd_build(a):
    tags = a.tags.split(",") if a.tags else [t for t, s in TAGS.items() if s["engine"] == "procedural"] + \
        sorted(t for t in load_index()["tags"] if t.startswith("musical-"))
    build(tags, force=a.force)
    cmd_list(a)


def render_events(events, gain=DEFAULT_GAIN, variant=None, length=None, profile=None):
    """[{t, tag, variant?, gain?, gain_db?}] -> (stereo float track, report). Each transient lands on t."""
    for e in events:
        name = e.get("tag") or e["event"]
        e["tag"], e["trim_db"] = kit.tag_for(name, profile), kit.profile_gain_db(name, profile)
    for t in {e["tag"] for e in events}:
        ensure_tag(t)
    seen, placed, clipped = Counter(), [], 0
    for e in events:
        seen[e["tag"]] += 1
        v = e.get("variant") or variant or seen[e["tag"]]  # default: round-robin so repeats do not machine-gun
        ent = pick(e["tag"], v)
        g = e["gain"] if e.get("gain") is not None else (10 ** (e["gain_db"] / 20) if e.get("gain_db") is not None else gain)
        g *= 10 ** (e["trim_db"] / 20)
        y = load_mono(f"{LIB}/{ent['file']}")
        s0 = int(round((e["t"] - ent["peak_time"]) * SR))
        if s0 < 0:
            y, s0, clipped = y[-s0:], 0, clipped + 1
        placed.append((s0, y * g, e, ent))
    n = max([s + len(y) for s, y, _, _ in placed] + [int((length or 0) * SR)])
    track = np.zeros(n, np.float32)
    for s, y, _, _ in placed:
        track[s:s + len(y)] += y
    rep = dict(events=len(placed), starts_before_zero=clipped, peak_dbfs=round(db(np.abs(track).max()), 1), seconds=round(n / SR, 3))
    return np.stack([track, track], 1), rep


def cmd_place(a):
    ev = json.load(open(a.events))
    ev = ev["events"] if isinstance(ev, dict) else ev
    g = a.gain if a.gain is not None else kit.gain(a.voice_lufs)
    prof = a.profile or (kit.MAP.get("graphics_profile") if a.graphics else None)
    track, rep = render_events(ev, g, a.variant, a.length, prof)
    rep["profile"] = prof
    rep["gain_db"] = round(db(g), 1)
    if np.abs(track).max() > 0.99:
        track /= np.abs(track).max() / 0.99
        rep["normalised_to_avoid_clipping"] = True
    write_wav(a.out, track)
    print(json.dumps(dict(out=a.out, **rep)))


def lufs_of(x, sr=SR):
    v = pyloudnorm.Meter(sr).integrated_loudness(x.astype(np.float64))
    return float(v)


def cmd_bed(a):
    """a music file you have the rights to -> looped, faded bed at ONE constant level (no ducking under the voice)"""
    if not os.path.isfile(a.music):
        raise SystemExit(f"bed: '{a.music}' is not a file. The kit does not generate music: pass a music file you have the rights to "
                         f"(soundkit.py bed music.wav --length S [--under voice.wav])")
    x, s = sf.read(a.music, dtype="float32", always_2d=True)
    if s != SR:
        g = math.gcd(s, SR)
        x = resample_poly(x, SR // g, s // g, axis=0).astype(np.float32)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    n = int(a.length * SR)
    if len(x) < n:  # shorter than the video: loop with a 3 s crossfade
        xf = min(int(3 * SR), len(x) // 2)
        out = x
        while len(out) < n:
            fade = np.linspace(0, 1, xf)[:, None]
            out = np.concatenate([out[:-xf], out[-xf:] * (1 - fade) + x[:xf] * fade, x[xf:]])
        x = out
    x = x[:n].astype(np.float64)
    fi, fo = int(0.5 * SR), int(min(2.0, a.length / 4) * SR)
    x[:fi] *= np.linspace(0, 1, fi)[:, None]
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    if a.under:
        v, vs = sf.read(a.under, dtype="float32", always_2d=True)
        target = lufs_of(v, vs) + a.rel_db
    else:
        target = a.level_lufs
    x *= 10 ** ((target - lufs_of(x)) / 20)
    write_wav(a.out, x.astype(np.float32))
    print(json.dumps(dict(out=a.out, music=a.music, seconds=a.length, target_lufs=round(target, 1), under=a.under,
                          level="constant, no ducking", note="OPTIONAL, off by default")))


def _ffmpeg_loudness(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    s = r[r.rindex("Summary"):]
    f = lambda pat: float(re.search(pat, s).group(1))  # noqa: E731
    return dict(lufs=f(r"I:\s+(-?[\d.]+) LUFS"), lra=f(r"LRA:\s+([\d.]+) LU"), true_peak=f(r"Peak:\s+(-?[\d.]+) dBFS"))


def find_clicks(x, k=25.0, floor=0.08):
    """isolated sample-level discontinuities: second difference far above its own 20 ms neighbourhood, merged within 5 ms"""
    dd = np.abs(np.diff(x.astype(np.float64), 2))
    w = int(0.020 * SR)
    local = np.convolve(dd, np.ones(w) / w, mode="same")
    hits = np.nonzero((dd > floor) & (dd > k * local))[0]
    out, last = [], -10 ** 9
    for h in hits:
        if h - last > int(0.005 * SR):
            out.append(round(float(h) / SR, 3))
        last = h
    return out


def clip_runs(x):
    hot = np.abs(x) >= 0.999
    runs = np.diff(np.concatenate([[0], hot.astype(np.int8), [0]]))
    starts, ends = np.nonzero(runs == 1)[0], np.nonzero(runs == -1)[0]
    return int(((ends - starts) >= 3).sum())


def cmd_audit(a):
    res, fails, warns = {}, [], []
    ld = _ffmpeg_loudness(a.video)
    res["loudness"] = ld
    if a.target is not None and abs(ld["lufs"] - a.target) > 1.0:
        fails.append(f"integrated {ld['lufs']} LUFS, target {a.target} +-1")
    if ld["true_peak"] > a.tp + 0.5:
        fails.append(f"true peak {ld['true_peak']} dBTP over the {a.tp} ceiling")
    elif ld["true_peak"] > a.tp:
        warns.append(f"true peak {ld['true_peak']} dBTP is within 0.5 dB of the {a.tp} ceiling")
    fd, wav = tempfile.mkstemp(suffix=".wav", prefix="soundkit_audit_")
    os.close(fd)
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.video, "-vn", "-ac", "1", "-ar", str(SR), wav], check=True)
        x = load_mono(wav)
    finally:
        os.remove(wav)
    clicks, runs = find_clicks(x), clip_runs(x)
    res["clicks"] = dict(count=len(clicks), at_s=clicks[:20])
    res["clipping_runs"] = runs
    if len(clicks) > a.max_clicks:
        fails.append(f"{len(clicks)} click-like discontinuities (limit {a.max_clicks}), first at {clicks[:5]} s")
    if runs:
        fails.append(f"{runs} clipped runs")
    res["pass"] = not fails
    res["fails"], res["warnings"] = fails, warns
    if a.json:
        print(json.dumps(res, indent=1))
    else:
        print(f"{os.path.basename(a.video)}: {ld['lufs']} LUFS, LRA {ld['lra']}, true peak {ld['true_peak']} dBTP, "
              f"{len(clicks)} clicks, {runs} clipped runs")
        for w in warns:
            print("  warn:", w)
        for f in fails:
            print("  FAIL:", f)
        print("PASS" if not fails else "FAIL")
    sys.exit(0 if not fails else 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("sfx", help="library path, peak_time and duration for a tag")
    p.add_argument("tag")
    p.add_argument("--variant", default=None, help="1..3 or random (default 1)")
    p.add_argument("--json", action="store_true")
    p.set_defaults(fn=cmd_sfx)
    p = sub.add_parser("place", help="events.json [{t, tag}] -> mixed SFX track")
    p.add_argument("events")
    p.add_argument("--out", required=True)
    p.add_argument("--gain", type=float, default=None, help=f"linear gain for events without their own (default: event_map.json sfx_gain_db = {DEFAULT_GAIN:.3f})")
    p.add_argument("--voice-lufs", type=float, help="integrated LUFS of the voice bed, when it is not at -14: the default gain follows it")
    p.add_argument("--variant", default=None)
    p.add_argument("--length", type=float, help="pad the track to this many seconds")
    p.add_argument("--profile", help="sound family from event_map.json profiles (musical = the default musical family, musical-a/b/c)")
    p.add_argument("--graphics", action="store_true", help="graphics render: use event_map.json graphics_profile (musical) unless --profile says otherwise")
    p.set_defaults(fn=cmd_place)
    p = sub.add_parser("bed", help="optional music bed from a music file you have the rights to, one constant level")
    p.add_argument("music", help="music file (wav, flac, ...); licence-clean for where the video goes")
    p.add_argument("--length", type=float, required=True)
    p.add_argument("--under", help="voice wav: the bed sits --rel-db under its integrated loudness, constant, no ducking")
    p.add_argument("--rel-db", type=float, default=-20.0, help="bed loudness relative to the voice's integrated LUFS (default -20)")
    p.add_argument("--level-lufs", type=float, default=-30.0, help="bed loudness when there is no voice file")
    p.add_argument("--out", default="bed.wav")
    p.set_defaults(fn=cmd_bed)
    p = sub.add_parser("audit", help="loudness, true peak, clicks, pass/fail")
    p.add_argument("video")
    p.add_argument("--target", type=float, default=-14.0, help="integrated LUFS target (+-1); social finals are -14")
    p.add_argument("--tp", type=float, default=-1.5, help="true-peak ceiling in dBTP")
    p.add_argument("--max-clicks", type=int, default=3)
    p.add_argument("--json", action="store_true")
    p.set_defaults(fn=cmd_audit)
    p = sub.add_parser("export", help="copy the kit into a Remotion public/ dir with a manifest")
    p.add_argument("public")
    p.add_argument("--tags")
    p.set_defaults(fn=cmd_export)
    p = sub.add_parser("list", help="tags, counts, engines")
    p.set_defaults(fn=cmd_list)
    p = sub.add_parser("build", help="(re)build the code-made tags")
    p.add_argument("--tags", help="default: every procedural and musical tag")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_build)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
