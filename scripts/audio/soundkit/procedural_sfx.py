#!/usr/bin/env python3
"""Procedural one-shots for the kit (catalog.py engine "procedural"): numpy + scipy synthesis, seeded, no samples.

    procedural_sfx.py build [--tags a,b]     (re)write library/<tag>/<tag>_0N.wav and their index.json rows

    ui-tick     short bright tick                ui-click    soft UI click (press, sometimes a quiet release)
    hit-low     low punchy impact, sub thump     hero-word   weighty whoosh into an impact, for a big word landing
    riser-long  tension riser that ENDS on its beat: peak_time is the end, nothing after it, so fire it at beat - peak_time
    cash        ka-ching: latch click, then struck metallic bell partials and a few coin pings
    punch       tight punch-in accent            ui-pop      soft bubbly pop
Each variant is deterministic (its catalog seed). Level: the kit's process() normalisation, then a trim to the tag's
catalog `lufs` under the -2 dBFS sample-peak ceiling. Kept soft on purpose: low-passed tops, no harsh resonances.
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import soundkit as sk  # noqa: E402
from catalog import TAGS  # noqa: E402
from scipy.signal import butter, sosfilt  # noqa: E402

np = sk.np
SR = sk.SR
LICENSE = "original synthesis (no third-party audio)"


# ------------------------------------------------------------------------------------------------ building blocks
def tt(dur):
    return np.arange(int(dur * SR)) / SR


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x)


def sine_glide(f, t):
    """sine whose frequency follows the array f (Hz) over time t"""
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def svf_band(x, fc, q=1.2):
    """band-pass with a time-varying centre (array fc, Hz): TPT state-variable filter, stable at any cutoff"""
    g = np.tan(np.pi * np.clip(fc, 20, SR * 0.45) / SR)
    k = 1.0 / q
    a1 = 1.0 / (1.0 + g * (g + k))
    a2, a3 = g * a1, g * g * a1
    out = np.empty_like(x)
    ic1 = ic2 = 0.0
    for i in range(len(x)):
        v3 = x[i] - ic2
        v1 = a1[i] * ic1 + a2[i] * v3
        v2 = ic2 + a2[i] * ic1 + a3[i] * v3
        ic1, ic2 = 2 * v1 - ic1, 2 * v2 - ic2
        out[i] = v1
    return out


def room(y, rng, rt=0.25, wet=0.12):
    """small dark room so the dry synthesis sits in a space"""
    t = tt(rt)
    ir = filt(rng.standard_normal(len(t)), "lowpass", 5000) * np.exp(-6.9 * t / rt)
    ir /= np.sqrt(np.sum(ir ** 2))
    w = np.convolve(y, ir)
    return np.pad(y, (0, len(ir) - 1)) * (1 - wet) + w * wet


def place(parts, dur):
    """[(start_s, signal, gain)] -> one buffer"""
    out = np.zeros(int(dur * SR))
    for s, y, g in parts:
        i = int(s * SR)
        n = min(len(y), len(out) - i)
        out[i:i + n] += g * y[:n]
    return out


def thump(rng, d, f_hi, f_lo, sweep, tau):
    """pitch-dropping sine (kick-drum body) with a 1 ms attack"""
    t = tt(d)
    y = sine_glide(f_lo + (f_hi - f_lo) * np.exp(-t / sweep), t) * np.exp(-t / tau)
    return y * np.minimum(1.0, t / 0.001)


def noise_burst(rng, d, band, tau, kind="bandpass"):
    t = tt(d)
    return filt(rng.standard_normal(len(t)), kind, band) * np.exp(-t / tau)


def whoosh_in(rng, d, f0, f1, curve=2.0):
    """noise swept up through a band-pass, rising into its end"""
    t = tt(d)
    p = t / d
    fc = f0 * (f1 / f0) ** p
    return svf_band(rng.standard_normal(len(t)), fc, 1.4) * (0.03 + 0.97 * p ** curve)


def taper(y, sec):
    """cosine fade over the last `sec` seconds, so a ringing sound ends clean"""
    n = min(int(sec * SR), len(y))
    y = y.copy()
    y[-n:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(n) / n)
    return y


def soft_sat(y, drive):
    return np.tanh(drive * y) / np.tanh(drive)


# ------------------------------------------------------------------------------------------------ sounds (v = variant 0..2)
def ui_tick(rng, v):
    f = (3300.0, 3800.0, 2900.0)[v]
    t = tt(0.1)
    ping = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.0045) + 0.18 * np.sin(2 * np.pi * 2.31 * f * t) * np.exp(-t / 0.002)
    body = np.sin(2 * np.pi * f * 0.37 * t) * np.exp(-t / 0.008) * 0.35
    click = noise_burst(rng, 0.1, [1800, 9000], 0.0007)
    y = ping + body + 0.5 * click
    return filt(y * np.minimum(1.0, t / 0.0003), "lowpass", 9000)


def ui_click(rng, v):
    def one(f, g):
        t = tt(0.06)
        body = sine_glide(f * (1 + 0.25 * np.exp(-t / 0.002)), t) * np.exp(-t / 0.006)
        snap = noise_burst(rng, 0.06, [1200, 4500], 0.0012)
        return g * (body + 0.6 * snap) * np.minimum(1.0, t / 0.0004)
    f = (950.0, 1250.0, 800.0)[v]
    parts = [(0, one(f, 1.0), 1.0)]
    if v != 1:  # press and a quieter release, like a real switch
        parts.append(((0.022, 0.0, 0.028)[v], one(f * 1.18, 1.0), 0.3))
    return filt(place(parts, 0.08), "lowpass", 7000)


def hit_low(rng, v):
    d = 2.2
    f_lo = (42.0, 38.0, 46.0)[v]
    sub = thump(rng, d, 120 + 15 * v, f_lo, 0.05, 0.33)
    body = thump(rng, d, 240, 90, 0.03, 0.07) * 0.6
    knock = noise_burst(rng, d, [140, 900], 0.04) * 1.5   # mid knock: keeps the hit audible on phone speakers
    click = noise_burst(rng, d, [2000, 6000], 0.0025) * 0.25
    rumble = noise_burst(rng, d, 160, 0.4, "lowpass") * 0.35
    y = soft_sat(sub + body + knock + click + rumble, 2.0)
    return room(y, rng, 0.5, 0.1)


def hero_word(rng, v):
    w = (0.26, 0.22, 0.3)[v]
    sweep = whoosh_in(rng, w, (300, 380, 260)[v], (2600, 3200, 2300)[v], 2.4)
    sub = thump(rng, 0.55, 110, (48, 52, 45)[v], 0.045, 0.1)
    knock = noise_burst(rng, 0.55, [120, 700], 0.03)
    snap = noise_burst(rng, 0.55, [1500, 5000], 0.003) * 0.2
    hit = soft_sat(sub + 0.8 * knock + snap, 1.4)
    return room(place([(0, sweep, 0.22), (w, hit, 1.0)], w + 0.55), rng, 0.25, 0.1)


def riser_long(rng, v):
    d = (2.05, 2.2, 2.3)[v]
    t = tt(d)
    p = t / d
    amp = 0.02 + 0.98 * p ** 2.2
    air = svf_band(rng.standard_normal(len(t)), 240 * (5200 / 240) ** (p ** 1.3), 1.6)
    f0 = (98.0, 110.0, 87.3)[v] * 2 ** (2 * p ** 1.2)   # two octaves up, accelerating
    tone = sum(sine_glide(f0 * k * (1 + det), t) / k for k in (1, 2, 3) for det in (-0.004, 0.004)) * 0.25
    pulse = 0.72 + 0.28 * np.sin(2 * np.pi * np.cumsum(3 + 15 * p ** 2) / SR)
    sub = sine_glide(55 * 2 ** p, t) * 0.35
    y = (air * 1.0 + tone * pulse + sub) * amp
    n = int(0.012 * SR)   # ends at full level on the beat: only a 12 ms cosine release so it does not click
    y[-n:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(n) / n)
    return filt(y, "lowpass", 9000)


def bell(f, dur, rng, bright=1.0):
    """small struck dome bell: inharmonic partials, the higher ones dying first, slight beating pairs"""
    t = tt(dur)
    y = np.zeros(len(t))
    for r, a, tau in ((1.0, 1.0, 0.36), (1.59, 0.5, 0.26), (2.14, 0.35 * bright, 0.18), (2.65, 0.25 * bright, 0.12),
                      (3.5, 0.12 * bright, 0.08), (4.07, 0.06 * bright, 0.05)):
        if f * r > 9500:
            continue
        beat = rng.uniform(0.8, 2.5)
        y += a * 0.5 * (np.sin(2 * np.pi * f * r * t) + np.sin(2 * np.pi * (f * r + beat) * t + rng.uniform(0, 6.28))) * np.exp(-t / tau)
    return y * np.minimum(1.0, t / 0.0008)


def cash(rng, v):
    d = 1.2
    t0 = (0.085, 0.07, 0.1)[v]
    f = (1880.0, 2120.0, 1660.0)[v]
    latch = noise_burst(rng, 0.15, [1200, 5000], 0.004) * 0.7 + thump(rng, 0.15, 260, 160, 0.01, 0.025) * 0.5
    clank = sum(np.sin(2 * np.pi * fr * tt(0.15)) * np.exp(-tt(0.15) / 0.018) for fr in (1130, 2370, 3710)) * np.minimum(1.0, tt(0.15) / 0.0005) * 0.18
    parts = [(0, latch + clank, 1.0), (t0, bell(f, d - t0, rng), 1.0), (t0 + 0.045, bell(f * 1.5, d - t0 - 0.05, rng, 0.6), 0.45)]
    for _ in range(5):   # coins settling in the drawer
        fc = rng.uniform(4200, 6800)
        c = sum(np.sin(2 * np.pi * fc * r * tt(0.12)) / (i + 1) for i, r in enumerate((1.0, 1.34, 1.81))) * np.exp(-tt(0.12) / rng.uniform(0.015, 0.035)) * np.minimum(1.0, tt(0.12) / 0.001)
        parts.append((t0 + rng.uniform(0.03, 0.32), c, rng.uniform(0.05, 0.11)))
    return room(taper(filt(place(parts, d), "lowpass", 10000), 0.45), rng, 0.35, 0.1)


def punch(rng, v):
    w = (0.09, 0.075, 0.11)[v]
    pre = whoosh_in(rng, w, 700, (3200, 3800, 2800)[v], 1.8)
    body = thump(rng, 1.4, (210, 230, 190)[v], 85, 0.025, 0.07) * 0.55
    crack = noise_burst(rng, 1.4, [450, 3200], 0.028)
    snap = noise_burst(rng, 1.4, [2500, 7000], 0.003) * 0.35
    air = noise_burst(rng, 1.4, [1000, 5000], 0.24) * 0.1
    hit = soft_sat(body + crack + snap + air, 1.8)
    return room(place([(0, pre, 0.35), (w, hit, 1.0)], w + 1.4), rng, 0.6, 0.16)


def ui_pop(rng, v):
    f0 = (430.0, 520.0, 380.0)[v]
    d = (0.13, 0.11, 0.16)[v]
    t = tt(d)
    f = f0 * (1 + 1.6 * (1 - np.exp(-t / 0.014)))   # bubble: resonance rising as it closes
    y = sine_glide(f, t) * np.exp(-t / (0.022 + 0.008 * v)) * np.minimum(1.0, t / 0.0015)
    plop = thump(rng, d, 260, 150, 0.01, 0.012) * 0.35
    return taper(filt(y + plop + noise_burst(rng, d, [800, 3000], 0.001) * 0.15, "lowpass", 6000), 0.4 * d)


SYNTH = {"ui-tick": ui_tick, "ui-click": ui_click, "hit-low": hit_low, "hero-word": hero_word, "riser-long": riser_long,
         "cash": cash, "punch": punch, "ui-pop": ui_pop}


# ------------------------------------------------------------------------------------------------ build
def render(tag, n):
    """variant n (1-based) of a procedural tag -> (processed mono float32, seed, anchor)"""
    spec = TAGS[tag]
    seed = spec["seeds"][n - 1]
    raw = SYNTH[tag](np.random.default_rng(seed), n - 1)
    y = sk.process(raw, tail_db=spec.get("tail_db", 52.0), max_dur=spec.get("max_dur"),
                   fout_ms=2.0 if tag == "riser-long" else 10.0).astype(np.float64)
    lu = sk.lufs_max(y)
    if lu is not None and spec.get("lufs") is not None:
        g = min(10 ** ((spec["lufs"] - lu) / 20), 10 ** ((sk.CEIL_DB - sk.db(np.abs(y).max())) / 20))
        y *= g
    return y.astype(np.float32), seed, spec.get("anchor", "peak")


def build(tags):
    idx = sk.load_index()
    for tag in tags:
        if TAGS.get(tag, {}).get("engine") != "procedural":
            raise SystemExit(f"'{tag}' has no procedural recipe in catalog.py")
        d = f"{sk.LIB}/{tag}"
        for f in (os.listdir(d) if os.path.isdir(d) else []):
            if f.endswith(".wav"):
                os.remove(f"{d}/{f}")
        rows = []
        for n in range(1, len(TAGS[tag]["seeds"]) + 1):
            y, seed, anchor = render(tag, n)
            fn = f"{tag}/{tag}_{n:02d}.wav"
            sk.write_wav(f"{sk.LIB}/{fn}", y)
            rows.append(dict(tag=tag, variant=n, file=fn, **sk.analyse(y, anchor), anchor=anchor, engine="procedural",
                             source=f"procedural_sfx.py {SYNTH[tag].__name__}: {TAGS[tag]['desc']}", seed=seed, rank_z=None,
                             clean=sk.edge_ok(y), warnings=[], license=LICENSE))
        idx["tags"][tag] = rows
        sk.log(f"{tag}: {len(rows)} variants, dur {min(r['duration'] for r in rows):.2f}-{max(r['duration'] for r in rows):.2f}s, "
               f"lufs {min(r['lufs_m_max'] for r in rows)}..{max(r['lufs_m_max'] for r in rows)}")
    sk.save_index(idx)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["build"])
    ap.add_argument("--tags", help="default: every procedural tag in catalog.py")
    a = ap.parse_args()
    build(a.tags.split(",") if a.tags else [t for t, s in TAGS.items() if s["engine"] == "procedural"])
