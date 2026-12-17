#!/usr/bin/env python3
"""detect_sync --pooled arithmetic: sub-frame minimum of a pooled curve. Run: python3 -m unittest tests.test_detect_sync_pooled
(from scripts/obs-edit; needs numpy)."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import detect_sync as ds  # noqa: E402


def curve(center, depth=1.0, base=5.0):
    return base - depth + 0.01 * (np.arange(31) - center) ** 2


class Pooled(unittest.TestCase):
    def test_parabola_finds_the_sub_frame_minimum(self):
        idx, _ = ds.parabola_min(curve(12.3))
        self.assertAlmostEqual(idx, 12.3, places=3)

    def test_offset_is_vshift_minus_index_in_ms(self):
        off, conf = ds.pooled_offset_ms([(curve(12.3), 100)], vshift=15)
        self.assertAlmostEqual(off, (15 - 12.3) * 40, places=1)   # 108 ms, audio early
        self.assertGreater(conf, 0.5)

    def test_two_windows_between_two_bins_pool_to_the_middle(self):
        # one window reads 2 frames, the other 3: the integer path rejects 40 ms spread, the pool says 2.5 frames
        a, b = curve(13.0), curve(12.0)
        off, _ = ds.pooled_offset_ms([(a, 100), (b, 100)], vshift=15)
        self.assertAlmostEqual(off, 100.0, delta=4.0)

    def test_weighted_by_frames(self):
        off_heavy, _ = ds.pooled_offset_ms([(curve(13.0), 400), (curve(12.0), 100)], vshift=15)
        off_even, _ = ds.pooled_offset_ms([(curve(13.0), 100), (curve(12.0), 100)], vshift=15)
        self.assertLess(off_heavy, off_even)

    def test_edge_minimum_falls_back_to_argmin(self):
        c = curve(0.0)
        self.assertEqual(ds.parabola_min(c)[0], 0.0)


if __name__ == "__main__":
    unittest.main()
