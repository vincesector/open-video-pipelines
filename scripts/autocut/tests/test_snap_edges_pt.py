#!/usr/bin/env python3
"""snap_edges.py --lang pt on synthetic audio: connected speech must not undo a cut, kept islands go, the default
(English) path is unchanged. Run: python3 -m unittest tests.test_snap_edges_pt (from scripts/autocut)."""
import json
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SNAP = HERE.parent / "snap_edges.py"
SR = 16000


def write_wav(path, total_s, loud, dips=()):
    """loud: [(a, b)] stretches of a 200 Hz tone at -20 dB; dips: [(a, b)] 25 ms quiet spots inside them."""
    x = np.zeros(int(total_s * SR))
    t = np.arange(len(x)) / SR
    for a, b in loud:
        m = (t >= a) & (t < b)
        x[m] = 0.1 * np.sin(2 * np.pi * 200 * t[m])
    for a, b in dips:
        x[(t >= a) & (t < b)] *= 0.001
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def word(w, s, e):
    return {"word": w, "start": s, "end": e}


def run(wd, keep, words, loud, dips, lang):
    write_wav(wd / "audio.wav", 8.0, loud, dips)
    (wd / "verbatim.json").write_text(json.dumps({"words": words}))
    (wd / "plan.json").write_text(json.dumps({"keep": keep, "_meta": {"content_cuts": []}}))
    cmd = [sys.executable, str(SNAP), str(wd)] + (["--lang", lang] if lang else [])
    subprocess.run(cmd, check=True, capture_output=True)
    return json.loads((wd / "plan.json").read_text())


class SnapPt(unittest.TestCase):
    # "... doze por cento | da sua renda bruta | da sua renda bruta tributável ..."; the first take of "da sua renda
    # bruta" (1.0-2.0) is dropped. Everything from 0.2 to 4.0 is one sound run with 25 ms dips between words.
    WORDS = [word("por", 0.2, 0.5), word("cento", 0.55, 0.95), word("da", 1.0, 1.2), word("sua", 1.25, 1.5),
             word("renda", 1.55, 1.8), word("bruta", 1.85, 2.1), word("da", 2.15, 2.35), word("sua", 2.4, 2.65),
             word("renda", 2.7, 2.95), word("bruta", 3.0, 3.3), word("tributável", 3.35, 3.9)]
    LOUD = [(0.2, 3.9)]
    DIPS = [(0.975, 1.0), (2.125, 2.15)]

    def test_connected_speech_cut_stays_at_the_word_boundaries(self):
        with tempfile.TemporaryDirectory() as d:
            plan = run(Path(d), [[0.0, 1.0], [2.15, 8.0]], self.WORDS, self.LOUD, self.DIPS, "pt")
        (a0, a1), (b0, b1) = plan["keep"][0], plan["keep"][1]
        self.assertLessEqual(a1, 1.0 + 0.03 + 0.011)     # END: no further than 30 ms into the first "da"
        self.assertGreaterEqual(a1, 1.0 - 0.08 - 0.011)
        self.assertGreaterEqual(b0, 2.1 - 0.03 - 0.011)  # START: not into the dropped "bruta"
        self.assertLessEqual(b0, 2.15 + 0.08 + 0.011)

    def test_default_path_is_unchanged(self):
        with tempfile.TemporaryDirectory() as d:
            plan = run(Path(d), [[0.0, 1.0], [2.15, 8.0]], self.WORDS, self.LOUD, self.DIPS, None)
        # the English rule moves the END past the whole run: the cut is undone (this is the bug the PT flag fixes)
        self.assertGreater(plan["keep"][0][1], 3.0)

    def test_island_between_cuts_is_dropped(self):
        words = [word("e", 0.2, 0.3), word("o", 0.3, 0.4), word("foco", 0.4, 0.9), word("xx", 0.95, 1.1),
                 word("na", 1.2, 1.32), word("su-", 1.4, 1.8), word("e", 2.4, 2.5), word("o", 2.5, 2.6),
                 word("foco", 2.6, 3.1)]
        loud = [(0.2, 0.9), (0.95, 1.1), (1.2, 1.32), (1.4, 1.8), (2.4, 3.1)]
        keep = [[0.0, 0.93], [1.15, 1.35], [2.3, 8.0]]
        with tempfile.TemporaryDirectory() as d:
            plan = run(Path(d), keep, words, loud, [], "pt")
            self.assertTrue(all(not (k[0] < 1.25 < k[1]) for k in plan["keep"]), plan["keep"])
            en = run(Path(d), keep, words, loud, [], None)
            self.assertTrue(any(k[0] < 1.25 < k[1] for k in en["keep"]), en["keep"])  # the default keeps the island


if __name__ == "__main__":
    unittest.main()
