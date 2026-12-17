#!/usr/bin/env python3
"""Musical SFX family, synthesised in code (numpy): every sound in C major pentatonic, so any mix of them stays in key.

    musical.py build            (re)write library/musical-{a,b,c}-*/ and their index.json rows

Families (event_map.json profiles musical-a/b/c; "musical" points at the default one):
    a  marimba / mallets        b  glassy bells + celesta        c  soft synth pluck + pad
Tags per family:
    musical-<f>-swell   short build that ENDS on its beat (anchor = the last, loudest note): fire it at the draw start
    musical-<f>-step    10 variants = the pentatonic ladder C5 D5 E5 G5 A5 C6 D6 E6 G6 A6 (C: an octave lower);
                        progress notes, variant k = k-th rung, so ascending variants make an ascending run
    musical-<f>-land    resolve chord (C add9 voicings) + a soft high sparkle, whole sound 0.6 s (0.4 s fade), so the loop end stays clean
    musical-<f>-tick    soft tuned tick for small UI beats
    musical-c-pad       c only: quiet Cadd9 pad bed (4, 6, 7 s) under a draw
Anchors: swell = its loudest point (the last note), everything else = its onset (place puts the attack on t).
No third-party audio and no model: original synthesis, no licence question. Same loudness matching as the kit (process()).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import soundkit as sk  # noqa: E402

np = sk.np
SR = sk.SR
LADDER = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93]
RNG = np.random.default_rng(7)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def tt(dur):
    return np.arange(int(dur * SR)) / SR


def att(t, ms):
    return np.minimum(1.0, t / (ms / 1000))


def mix_at(parts, dur):
    """[(start_s, signal, gain)] -> one buffer"""
    out = np.zeros(int(dur * SR))
    for s, y, g in parts:
        i = int(s * SR)
        n = min(len(y), len(out) - i)
        out[i:i + n] += g * y[:n]
    return out


def room(y, tau=0.07, wet=0.16):
    """small, dark synthetic room so the dry synths sit in a space"""
    t = tt(tau * 7)
    ir = RNG.standard_normal(len(t)) * np.exp(-t / tau)
    ir = np.convolve(ir, np.ones(12) / 12, mode="same")
    ir /= np.sqrt(np.sum(ir ** 2))
    w = np.convolve(y, ir)
    return np.pad(y, (0, len(ir) - 1)) * (1 - wet) + w * wet


def cap(y, dur, fade=0.4):
    """hard length cap with a cosine fade, for landings that must end clean"""
    y = y[:int(dur * SR)].copy()
    n = int(fade * SR)
    y[-n:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(n) / n)
    return y


# ------------------------------------------------------------------------------------------------ voices
def marimba(m, dur=0.9, hard=1.0):
    f, t = hz(m), tt(dur)
    k = (440 / f) ** 0.35
    y = (np.sin(2 * np.pi * f * t) * np.exp(-t / (0.42 * k))
         + 0.22 * hard * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t / (0.07 * k))
         + 0.05 * hard * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / 0.025))
    click = RNG.standard_normal(len(t)) * np.exp(-t / 0.0025) * 0.12 * hard
    click = np.convolve(click, np.ones(6) / 6, mode="same")
    return (y + click) * att(t, 1.5)


def celesta(m, dur=0.9):
    f, t = hz(m), tt(dur)
    y = (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.38)
         + 0.35 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.06)
         + 0.08 * np.sin(2 * np.pi * 10.1 * f * t) * np.exp(-t / 0.02))
    return y * att(t, 1.0)


def fm_bell(m, dur=1.2, ratio=3.5, index=2.2, tau=0.5):
    f, t = hz(m), tt(dur)
    i_t = index * np.exp(-t / 0.22)
    y = np.sin(2 * np.pi * f * t + i_t * np.sin(2 * np.pi * ratio * f * t)) * np.exp(-t / tau)
    y += 0.25 * np.sin(2 * np.pi * 2.0 * f * t) * np.exp(-t / (tau * 0.5))
    return y * att(t, 2.0)


def pluck(m, dur=0.7, tau=0.26, bright=1.0):
    """additive saw whose upper harmonics die first, like a closing low-pass"""
    f, t = hz(m), tt(dur)
    y = np.zeros(len(t))
    for k in range(1, 40):
        if k * f > 9000:
            break
        y += np.sin(2 * np.pi * k * f * t) / k ** 1.15 * np.exp(-t / (tau / (1 + 0.55 * (k - 1) / bright)))
    y += 0.5 * np.sin(2 * np.pi * f * 1.003 * t) * np.exp(-t / tau)
    return y * att(t, 3.0)


def pad(notes, dur, a=0.9, r=0.6, open_=None):
    """detuned soft saw chord; open_ = 0..1 brightness ramp (swell) or None (steady)"""
    t = tt(dur)
    bright = np.ones(len(t)) if open_ is None else open_
    y = np.zeros(len(t))
    for m in notes:
        for det in (-0.07, 0.07):
            f = hz(m + det)
            for k in range(1, 12):
                if k * f > 6000:
                    break
                y += np.sin(2 * np.pi * k * f * t + RNG.uniform(0, 6.28)) / k ** 1.8 * (bright ** (k - 1) if k > 1 else 1)
    env = np.minimum(att(t, a * 1000), np.clip((dur - t) / r, 0, 1))
    return y * env


# ------------------------------------------------------------------------------------------------ sounds
def swell_roll(length, final):
    """marimba roll crescendo (C4/G4 alternating, ~16 strokes/s) into one accented note"""
    strokes = int(length * 16)
    parts = [(i / 16, marimba(60 if i % 2 == 0 else 67, 0.5, 0.5), 10 ** ((-26 + 20 * i / strokes) / 20)) for i in range(strokes)]
    parts.append((length, marimba(final, 0.9), 1.0))
    return mix_at(parts, length + 0.9)


def swell_reverse_bell(length, final):
    """reversed bell chord swelling into a forward celesta ping"""
    rev = sum(fm_bell(m, length, tau=length * 0.45) for m in (72, 79, 88))[::-1]
    rev *= np.linspace(0, 1, len(rev)) ** 1.5
    return mix_at([(0, rev, 0.45), (length, celesta(final, 0.9), 1.0)], length + 0.9)


def swell_pad(length, final):
    """pad chord opening up (brightness + level) into a soft pluck"""
    n = int(length * SR)
    ramp = np.linspace(0, 1, n)
    p = pad([48, 55, 64, 74], length, a=length * 0.9, r=0.05, open_=0.15 + 0.6 * ramp)
    return mix_at([(0, p * ramp ** 1.4, 0.35), (length, pluck(final, 0.8), 1.0)], length + 0.8)


def land(voice, chord, sparkle, tail=0.6):
    parts = [(i * 0.009, voice(m), 1.0 / len(chord) ** 0.5) for i, m in enumerate(chord)]
    parts += [(0.05 + i * 0.035, celesta(m, 0.5) if voice is not marimba else marimba(m, 0.5, 0.6), 0.16) for i, m in enumerate(sparkle)]
    return cap(room(mix_at(parts, 1.2)), tail)


def land_pluck(chord, sparkle, tail=0.6):
    parts = [(i * 0.012, pluck(m, 1.0, 0.4), 1.0 / len(chord) ** 0.5) for i, m in enumerate(chord)]
    parts.append((0, pad(chord[:3], 1.0, a=0.02, r=0.6), 0.25))
    parts += [(0.06 + i * 0.04, pluck(m, 0.4, 0.12, 2.0), 0.14) for i, m in enumerate(sparkle)]
    return cap(room(mix_at(parts, 1.2)), tail)


CHORDS = [([60, 64, 67, 74], [91, 96, 100]),        # C add9, sparkle G6 C7 E7
          ([60, 67, 72, 76, 81], [93, 96, 98]),      # C6/9 open, sparkle A6 C7 D7
          ([55, 64, 72, 74, 79], [88, 91, 96])]      # C/G add9, sparkle E6 G6 C7

FAMILIES = {
    "a": dict(desc="marimba / mallets",
              swell=[lambda L=L: room(swell_roll(L, 72)) for L in (0.5, 0.7, 0.9)],
              step=[lambda m=m: room(marimba(m, 0.7)) for m in LADDER],
              land=[lambda c=c, s=s: land(marimba, c, s) for c, s in CHORDS],
              tick=[lambda m=m: marimba(m, 0.12, 0.3) for m in (91, 93, 96)]),
    "b": dict(desc="glassy bells + celesta",
              swell=[lambda L=L: room(swell_reverse_bell(L, 84)) for L in (0.5, 0.7, 0.9)],
              step=[lambda m=m: room(celesta(m, 0.7)) for m in LADDER],
              land=[lambda c=c, s=s: land(lambda m: fm_bell(m + 12, 1.2, tau=0.45), c, s) for c, s in CHORDS],
              tick=[lambda m=m: fm_bell(m, 0.12, ratio=2.76, index=0.8, tau=0.03) for m in (91, 93, 96)]),
    "c": dict(desc="soft synth pluck + pad",
              swell=[lambda L=L: room(swell_pad(L, 72)) for L in (0.5, 0.7, 0.9)],
              step=[lambda m=m: room(pluck(m - 12, 0.6)) for m in LADDER],
              land=[lambda c=c, s=s: land_pluck(c, s) for c, s in CHORDS],
              tick=[lambda m=m: pluck(m, 0.1, 0.03, 0.6) for m in (79, 81, 84)],
              pad=[lambda L=L: pad([48, 55, 64, 74], L, a=1.2, r=0.8) for L in (4.0, 6.0, 7.0)]),
}
NOTES = {"swell": "0.5/0.7/0.9 s build", "step": "ladder " + " ".join(str(m) for m in LADDER) + " (midi)",
         "land": "C add9 / C6/9 / C/G add9 + sparkle", "tick": "tuned tick", "pad": "Cadd9 pad 4/6/7 s"}


def build():
    import shutil
    idx = sk.load_index()
    for fam, spec in FAMILIES.items():
        for kind in ("swell", "step", "land", "tick", "pad"):
            if kind not in spec:
                continue
            tag = f"musical-{fam}-{kind}"
            shutil.rmtree(f"{sk.LIB}/{tag}", ignore_errors=True)
            anchor = "peak" if kind == "swell" else "onset"
            rows = []
            for n, gen in enumerate(spec[kind], 1):
                y = sk.process(gen(), tail_db=60.0, max_dur=0.8 if kind == "land" else None, pre_ms=0.0 if kind == "pad" else 6.0,
                               fout_ms=60.0 if kind in ("land", "step") else 10.0)
                fn = f"{tag}/{tag}_{n:02d}.wav"
                sk.write_wav(f"{sk.LIB}/{fn}", y)
                rows.append(dict(tag=tag, variant=n, file=fn, **sk.analyse(y, anchor), anchor=anchor, engine="procedural",
                                 source=f"musical.py {spec['desc']}: {NOTES[kind]}", seed=7, rank_z=None, clean=sk.edge_ok(y), warnings=[],
                                 license="original synthesis (no third-party audio)"))
            idx["tags"][tag] = rows
            sk.log(f"{tag}: {len(rows)} variants, dur {min(r['duration'] for r in rows):.2f}-{max(r['duration'] for r in rows):.2f}s, "
                   f"peak_time {min(r['peak_time'] for r in rows):.3f}-{max(r['peak_time'] for r in rows):.3f}s")
    sk.save_index(idx)


if __name__ == "__main__":
    if sys.argv[1:] != ["build"]:
        raise SystemExit(__doc__)
    build()
