#!/usr/bin/env python3
"""Tests for find_stumbles.py. Run directly (python3 -m tests.test_find_stumbles
from scripts/align/) or with pytest.

Fixtures:
  crisper.json, crisper0.json -- real CrisperWhisper verbatim output from the
    intro-fix job, a ~35s slice.
  crisper-full.json -- real CrisperWhisper verbatim output for an entire
    19-minute recording (3298 words), used to measure precision: the MUST/
    MUST-NOT lists below are a real reviewer's read of what should and should
    not get auto-applied across the whole file, and the total-applied-seconds
    cap is the actual "precision wins" acceptance bar (a wrong cut costs a
    reshoot, a missed stumble costs one manual cut).
"""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from find_stumbles import build_spans, load_words  # noqa: E402

FIXTURES = HERE / "fixtures"
TOL = 0.1
MAX_TOTAL_APPLIED_S = 40.0


def applied(spans):
    return [s for s in spans if s["apply"]]


def overlaps(span, lo, hi):
    return not (span["to"] < lo or span["from"] > hi)


class TestFixture1(unittest.TestCase):
    """crisper.json (offset 16s). NOTE: the same "two weeks ago" moment,
    re-transcribed as part of the full 19-minute file (crisper-full.json),
    comes back as "ago," (trailing comma) -- CrisperWhisper punctuates a
    short isolated slice differently than the same audio in full context.
    This fixture's actual word is "ago" (no comma), so under rule 2's
    punctuation check it legitimately applies (no punctuation on either the
    first occurrence's last word or the intervening "almost"); it does NOT
    reproduce the "ago," restart? case crisper-full.json's real data shows
    (see TestFullFixtureMustNot -- that exact pattern IS covered there,
    correctly landing as restart?, not applied)."""

    def test_three_stumbles(self):
        words = load_words(FIXTURES / "crisper.json", offset=16.0)
        spans = applied(build_spans(words))
        self.assertEqual(len(spans), 3, spans)

        expected = [
            (17.06, 18.52, "two weeks ago"),
            (19.54, 20.48, "So let's talk about"),
            (24.82, 27.42, "you mo- you could have been you could have made"),
        ]
        for got, (exp_from, exp_to, exp_drop) in zip(spans, expected):
            self.assertAlmostEqual(got["from"], exp_from, delta=TOL, msg=got)
            self.assertAlmostEqual(got["to"], exp_to, delta=TOL, msg=got)
            self.assertEqual(got["drop_text"], exp_drop)


class TestFixture0(unittest.TestCase):
    def test_no_stumbles(self):
        words = load_words(FIXTURES / "crisper0.json", offset=0.0)
        spans = applied(build_spans(words))
        self.assertEqual(spans, [], spans)


class TestSyntheticNEquals1(unittest.TestCase):
    def test_very_very_good_no_gap_survives(self):
        words = [
            {"word": "very", "start": 0.0, "end": 0.30},
            {"word": "very", "start": 0.35, "end": 0.65},
            {"word": "good", "start": 0.65, "end": 0.95},
        ]
        self.assertEqual(applied(build_spans(words)), [])

    def test_you_pause_you_could_flagged(self):
        words = [
            {"word": "you", "start": 0.0, "end": 0.30},
            {"word": "you", "start": 0.60, "end": 0.90},
            {"word": "could", "start": 0.90, "end": 1.20},
        ]
        spans = applied(build_spans(words))
        self.assertEqual(len(spans), 1, spans)
        self.assertAlmostEqual(spans[0]["from"], 0.0, delta=TOL)
        self.assertAlmostEqual(spans[0]["to"], 0.60, delta=TOL)
        self.assertEqual(spans[0]["drop_text"], "you")


class TestFragmentAndFiller(unittest.TestCase):
    def test_fragment_drops_to_next_word_start(self):
        words = [
            {"word": "I", "start": 0.0, "end": 0.10},
            {"word": "mo-", "start": 0.10, "end": 0.25},
            {"word": "money", "start": 0.60, "end": 0.90},
        ]
        spans = build_spans(words)
        frag = [s for s in spans if s["kind"] == "fragment"]
        self.assertEqual(len(frag), 1, spans)
        self.assertAlmostEqual(frag[0]["from"], 0.10, delta=TOL)
        self.assertAlmostEqual(frag[0]["to"], 0.60, delta=TOL)
        self.assertTrue(frag[0]["apply"])

    def test_filler_flagged_not_applied(self):
        words = [
            {"word": "so", "start": 0.0, "end": 0.20},
            {"word": "um", "start": 0.30, "end": 0.45},
            {"word": "yeah", "start": 0.50, "end": 0.80},
        ]
        spans = build_spans(words)
        fillers = [s for s in spans if s["kind"] == "filler"]
        self.assertEqual(len(fillers), 1, spans)
        self.assertFalse(fillers[0]["apply"])
        self.assertEqual(fillers[0]["drop_text"], "um")

    def test_bracketed_disfluency_tag_is_filler(self):
        words = [
            {"word": "the", "start": 0.0, "end": 0.20},
            {"word": "[UH]", "start": 0.30, "end": 0.45},
            {"word": "the", "start": 0.45, "end": 0.65},
            {"word": "analytics", "start": 0.65, "end": 1.0},
        ]
        spans = build_spans(words)
        # "the [UH] the analytics" -- filler is transparent, "the" repeats immediately;
        # the surviving "the" keeps its noun ("analytics") attached
        applied_spans = applied(spans)
        self.assertEqual(len(applied_spans), 1, spans)
        self.assertEqual(applied_spans[0]["drop_text"], "the [UH]")
        self.assertEqual(applied_spans[0]["keep_text"], "the analytics")


class TestFullFixtureMust(unittest.TestCase):
    """Every one of these regions of crisper-full.json (the real 19-minute
    transcript) must have an applied span overlapping it."""

    @classmethod
    def setUpClass(cls):
        words = load_words(FIXTURES / "crisper-full.json", offset=0.0)
        cls.applied = applied(build_spans(words))

    def _assert_found(self, lo, hi, label):
        hits = [s for s in self.applied if overlaps(s, lo, hi)]
        self.assertTrue(hits, f"expected an applied span in [{lo},{hi}] for {label!r}, found none")

    def test_so_lets_talk_about(self):
        self._assert_found(19, 21, "So let's talk about (first take)")

    def test_you_could_have_been_made(self):
        self._assert_found(24, 28, "you mo- you could have been you could have made")

    def test_so_so_around_half(self):
        self._assert_found(57, 61, "so so around half")

    def test_the_the_zero_dt(self):
        self._assert_found(86, 90, "The the zero DT")

    def test_just_by_putting(self):
        self._assert_found(124, 130, "just by putting money just by putting")

    def test_fray_fragment(self):
        self._assert_found(279, 282, "fray- fragment")

    def test_more_more(self):
        self._assert_found(466, 470, "more more")

    def test_ive_ive(self):
        self._assert_found(509, 513, "I've I've")


class TestFullFixtureMustNot(unittest.TestCase):
    """None of these regions of crisper-full.json may have an applied span
    overlapping it -- rhetorical lists, deliberate ranges/idioms, and
    sentence-boundary coincidences that a naive n-gram match would catch."""

    @classmethod
    def setUpClass(cls):
        words = load_words(FIXTURES / "crisper-full.json", offset=0.0)
        cls.spans = build_spans(words)
        cls.applied = applied(cls.spans)

    def _assert_not_applied(self, needle, label):
        hits = [s for s in self.applied if needle.lower() in s["drop_text"].lower()]
        self.assertEqual(hits, [], f"{label!r} must not be applied, found: {hits}")

    def test_very_very_is_never_cut(self):
        # exact-word check, not substring ("everything" contains "very")
        hits = [s for s in self.applied if s["drop_text"].strip().lower() == "very very"]
        self.assertEqual(hits, [])

    def test_bitcoin_altcoin_auction_strategy(self):
        self._assert_not_applied("Auction strategy", "Bitcoin Auction / Altcoin Auction strategy")

    def test_the_history_the_last_trades(self):
        hits = [s for s in self.applied if overlaps(s, 74, 78)]
        self.assertEqual(hits, [], hits)

    def test_transparent_for_you(self):
        self._assert_not_applied("transparent", "for you. We're transparent for you")

    def test_you_can_go_check_see_list(self):
        hits = [s for s in self.applied if overlaps(s, 96, 102)]
        self.assertEqual(hits, [], hits)

    def test_you_can_filter_you_can_check(self):
        self._assert_not_applied("filter", "you can filter everything right here. You can check")

    def test_and_just_have_fun_and_just(self):
        self._assert_not_applied("have fun", "and just have fun with options and just")

    def test_december_i_opened(self):
        self._assert_not_applied("December", "December. I opened a twenty-five ... December")

    def test_so_lets_so_with_that_out_of_the_way(self):
        hits = [s for s in self.applied if overlaps(s, 228, 232)]
        self.assertEqual(hits, [], hits)

    def test_maybe_ill_go_into_bitcoin_again(self):
        self._assert_not_applied("Maybe I'll go into Bitcoin", "Maybe I'll go into Bitcoin ... again")

    def test_total_applied_seconds_under_cap(self):
        total = sum(s["to"] - s["from"] for s in self.applied)
        print(f"\n  total applied seconds on crisper-full.json: {total:.2f}s "
              f"({len(self.applied)} spans), cap is {MAX_TOTAL_APPLIED_S}s")
        self.assertLess(total, MAX_TOTAL_APPLIED_S)


if __name__ == "__main__":
    unittest.main()
