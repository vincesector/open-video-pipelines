#!/usr/bin/env python3
"""detect_sync_mouth signal arithmetic on synthetic speech: sign convention, sub-frame peak, pooling, gaps, drift.
Run: python3 -m unittest tests.test_detect_sync_mouth (from scripts/obs-edit; needs numpy, not mediapipe)."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import detect_sync_mouth as dsm  # noqa: E402

FPS = 30.0
SR = dsm.AUDIO_SR


def syllables(seconds=20.0, seed=0):
    """Random syllable onsets (s) at a speech-like rate, 4 to 6 per second."""
    rng = np.random.default_rng(seed)
    t, out = 0.3, []
    while t < seconds - 0.5:
        out.append(t)
        t += rng.uniform(0.14, 0.3)
    return np.array(out)


def synth(audio_early_ms, seconds=20.0, seed=0):
    """(mouth per frame, frame times, audio, a0) for a take whose audio runs audio_early_ms ahead of the picture."""
    rng = np.random.default_rng(seed + 1)
    onsets = syllables(seconds, seed)
    times = np.arange(int(seconds * FPS)) / FPS
    mouth = np.zeros(len(times))
    for t0 in onsets:   # lips open over ~70 ms and close over ~120 ms
        x = times - t0
        mouth += np.where(x >= 0, np.exp(-x / 0.12) * (1 - np.exp(-x / 0.025)), 0.0)
    mouth = 0.02 + 0.1 * mouth + rng.normal(0, 0.002, len(times))
    n = int((seconds + 1.0) * SR)
    ts = np.arange(n) / SR
    audio = 0.001 * rng.normal(size=n)
    carrier = rng.normal(size=n)   # broadband noise burst, like a consonant plus vowel
    for t0 in onsets - audio_early_ms / 1000.0:
        x = ts - t0
        audio += np.where(x >= 0, np.exp(-x / 0.08), 0.0) * carrier * 0.3
    return mouth, times, audio.astype(np.float32), 0.0


def measure(audio_early_ms, seed=0):
    mouth, times, audio, a0 = synth(audio_early_ms, seed=seed)
    env = dsm.audio_envelope(audio, a0, times)
    m, a = dsm.features(mouth, env, FPS)
    max_lag = int(round(dsm.MAX_LAG_MS / 1000 * FPS))
    _, r = dsm.lag_curve(m, a, max_lag)
    return r, max_lag


class Sign(unittest.TestCase):
    def test_in_sync_reads_near_zero(self):
        r, L = measure(0)
        off, conf, edge = dsm.curve_offset_ms(r, L, FPS)
        self.assertLess(abs(off), 1000 / FPS)   # within one frame; the synthetic lips open over ~25 ms
        self.assertGreater(conf, 0.2)
        self.assertFalse(edge)

    def test_audio_early_is_positive_and_late_is_negative(self):
        base = dsm.curve_offset_ms(*measure(0), FPS)[0]
        early = dsm.curve_offset_ms(*measure(120), FPS)[0]
        late = dsm.curve_offset_ms(*measure(-80), FPS)[0]
        self.assertAlmostEqual(early - base, 120, delta=12)
        self.assertAlmostEqual(late - base, -80, delta=12)

    def test_sub_frame_shift_is_resolved(self):
        base = dsm.curve_offset_ms(*measure(0), FPS)[0]
        half = dsm.curve_offset_ms(*measure(50), FPS)[0]   # 1.5 frames at 30 fps
        self.assertAlmostEqual(half - base, 50, delta=12)

    def test_unrelated_audio_has_low_confidence(self):
        mouth, times, _, _ = synth(0, seed=3)
        _, _, audio, a0 = synth(0, seed=7)
        env = dsm.audio_envelope(audio, a0, times)
        m, a = dsm.features(mouth, env, FPS)
        L = int(round(dsm.MAX_LAG_MS / 1000 * FPS))
        pooled = np.mean([dsm.lag_curve(m, a, L)[1]], axis=0)
        self.assertLess(dsm.curve_offset_ms(pooled, L, FPS)[1], dsm.MIN_CONFIDENCE)


class Pieces(unittest.TestCase):
    def test_parabola_finds_the_sub_sample_maximum(self):
        c = 1.0 - 0.01 * (np.arange(31) - 17.4) ** 2
        self.assertAlmostEqual(dsm.parabola_peak(c)[0], 17.4, places=3)

    def test_edge_peak_is_flagged(self):
        c = np.linspace(0, 1, 31)
        self.assertTrue(dsm.curve_offset_ms(c, 15, FPS)[2])

    def test_short_gaps_are_filled_long_gaps_stay(self):
        x = np.arange(40, dtype=float)
        x[5:8] = np.nan
        x[20:35] = np.nan
        y = dsm.fill_gaps(x, max_gap=6)
        self.assertTrue(np.allclose(y[5:8], [5, 6, 7]))
        self.assertTrue(np.isnan(y[20:35]).all())

    def test_envelope_follows_a_tone_burst_in_band(self):
        ts = np.arange(2 * SR) / SR
        audio = np.where((ts > 1.0) & (ts < 1.2), np.sin(2 * np.pi * 2000 * ts), 0.0).astype(np.float32)
        times = np.arange(60) / FPS
        env = dsm.audio_envelope(audio, 0.0, times)
        self.assertGreater(env[33], 100 * (env[10] + 1e-9))   # 1.1 s is inside the burst, 0.33 s is silence

    def test_window_starts_skip_the_head_and_end_at_the_tail(self):
        s = dsm.window_starts(100.0, 3, 20.0)
        self.assertEqual(s, [2.0, 41.0, 80.0])
        with self.assertRaises(SystemExit):
            dsm.window_starts(15.0, 2, 20.0)

    def test_summary_keys_match_detect_sync_and_drift_is_reported(self):
        L = 15
        curves, windows = [], []
        for i, off_frames in enumerate([0.0, 1.5, 3.0, 4.5]):
            c = 1.0 - 0.01 * (np.arange(31) - (L + off_frames)) ** 2
            curves.append((c, 500))
            windows.append({"window": i, "start": 2.0 + 30 * i, "end": 22.0 + 30 * i,
                            "offset_ms": off_frames * 1000 / FPS, "confidence": 0.3})
        s = dsm.summarise(SimpleNamespace(video="x.mp4"), FPS, L, windows, curves, [])
        for key in ("median_offset_ms", "min_confidence", "spread_ms", "drift_ms", "windows", "convention"):
            self.assertIn(key, s)
        self.assertAlmostEqual(s["median_offset_ms"], 2.25 * 1000 / FPS, delta=3)
        self.assertAlmostEqual(s["drift_ms"], 150.0, delta=1)


if __name__ == "__main__":
    unittest.main()
