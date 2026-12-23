#!/usr/bin/env python3
"""Tests for find_stumbles_pt.py (Portuguese rules). Fixtures are hand-typed word lists with the timings of the
bench takes they come from (no model output is stored here)."""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import find_stumbles as fs  # noqa: E402
import find_stumbles_pt as pt  # noqa: E402


def mk(spec):
    """spec: [(word, start, end), ...] -> verbatim word dicts."""
    return [{"word": w, "start": s, "end": e} for w, s, e in spec]


def chain(text, t0=0.0, step=0.3, dur=0.25, gaps=None):
    """Words of `text` spaced `step` apart; gaps={index_of_word: silence_before_it_s} adds pauses."""
    gaps = gaps or {}
    t, out = t0, []
    for i, w in enumerate(text.split()):
        t += gaps.get(i, 0.0)
        out.append((w, round(t, 3), round(t + dur, 3)))
        t += step
    return mk(out)


def applied(spans):
    return [s for s in spans if s["apply"]]


class NumberTests(unittest.TestCase):
    def test_parse(self):
        toks = "vinte e cinco trinta trinta e cinco".split()
        self.assertEqual(pt.parse_number(toks, 0), (25, 3))
        self.assertEqual(pt.parse_number(toks, 3), (30, 1))
        self.assertEqual(pt.parse_number(toks, 4), (35, 3))
        self.assertEqual(pt.parse_number("dois mil e vinte".split(), 0), (2020, 4))
        self.assertIsNone(pt.parse_number(["um"], 0))

    def test_number_list_is_not_cut(self):
        words = chain("para seus vinte e cinco trinta trinta e cinco anos eles podem", dur=0.3)
        self.assertEqual(applied(pt.build_spans(words)), [])
        # the English rules cut it (this is the bug)
        self.assertTrue(applied(fs.build_spans(words)))

    def test_different_numbers_are_not_cut(self):
        words = chain("quinze vinte trinta anos")
        self.assertEqual(applied(pt.build_spans(words)), [])

    def test_equal_number_repeat_is_cut(self):
        words = chain("de vinte e cinco vinte e cinco por cento", gaps={4: 0.4})
        self.assertEqual([s["drop_text"] for s in applied(pt.build_spans(words))], ["vinte e cinco"])


def drops(words):
    """The text of every applied span, in order."""
    return [s["drop_text"] for s in applied(pt.build_spans(words))]


def proposals(words):
    return [s["drop_text"] for s in pt.build_spans(words) if not s["apply"] and s["kind"] != "filler"]


class FragmentTests(unittest.TestCase):
    def test_fragment_inside_a_two_word_restart(self):
        # a1-e13 (230 s): "apenas pra com- [0.30] apenas [0.36] pra acompanhar"
        words = mk([("apenas", 229.94, 230.3), ("pra", 230.42, 230.5), ("com-", 230.54, 230.8), ("apenas", 231.06, 231.4),
                    ("pra", 231.46, 231.7), ("acompanhar", 231.76, 232.2), ("o", 232.22, 232.3)])
        self.assertEqual(drops(words), ["apenas pra com-"])

    def test_fragment_before_the_retake_of_one_clause(self):
        # a1-e15 (258 s): "e o foco na su- e o foco da sucessão" is one span, no kept "na" island
        words = mk([("e", 257.8, 257.9), ("o", 257.82, 258.0), ("foco", 257.92, 258.4), ("na", 258.52, 258.64),
                    ("su-", 258.64, 258.8), ("e", 258.83, 258.9), ("o", 258.9, 259.0), ("foco", 259.06, 259.3),
                    ("da", 259.32, 259.4), ("sucessão", 259.42, 259.9)])
        self.assertEqual(drops(words), ["e o foco na su-"])

    def test_three_takes_with_a_fragment(self):
        # a2-e14 (193 s)
        words = mk([("o", 193.6, 193.8), ("imposto", 193.9, 194.1), ("vai", 194.2, 194.4), ("o", 194.5, 194.6),
                    ("imposto", 194.9, 195.3), ("ins-", 195.4, 195.6), ("o", 195.7, 195.8), ("imposto", 195.8, 196.2),
                    ("incidirá", 196.3, 196.9)])
        self.assertEqual(drops(words), ["o imposto vai o imposto ins-"])


class GapTests(unittest.TestCase):
    def test_pause_between_two_takes_over_the_english_limit(self):
        # a2-e03: "que é [1.20 s] que é o abatimento"
        words = mk([("renda,", 57.9, 58.4), ("que", 58.9, 59.0), ("é", 58.9, 59.1), ("que", 60.3, 60.4), ("é", 60.4, 60.7),
                    ("o", 60.8, 60.9), ("abatimento", 60.8, 61.5)])
        self.assertEqual(drops(words), ["que é"])

    def test_triple_word_after_a_pause(self):
        # a1-e01: "como está como [1.24 s] como eu acabei de falar"
        words = mk([("aula,", 10.46, 10.9), ("como", 11.0, 11.17), ("está", 11.18, 11.3), ("como", 11.30, 11.5),
                    ("como", 12.76, 12.9), ("eu", 12.82, 12.9), ("acabei", 12.92, 13.1)])
        self.assertEqual(drops(words), ["como está como"])

    def test_restart_after_a_fragment_with_a_pause_inside_the_first_take(self):
        # a1-e05: "mas quando tem mais retorno [0.48] tem me- [0.70] mas quando tem mais retorno,"
        words = mk([("mas", 73.56, 73.8), ("quando", 74.06, 74.2), ("tem", 74.25, 74.4), ("mais", 74.4, 74.55),
                    ("retorno", 74.58, 75.0), ("tem", 75.44, 75.55), ("me-", 75.58, 75.7), ("mas", 76.4, 76.55),
                    ("quando", 76.86, 77.0), ("tem", 77.04, 77.15), ("mais", 77.18, 77.3), ("retorno,", 77.34, 77.8),
                    ("também", 77.98, 78.2)])
        self.assertEqual(drops(words), ["mas quando tem mais retorno tem me-"])


class NearRepeatTests(unittest.TestCase):
    def test_variant_words_after_a_pause_are_applied(self):
        # a1-e16: "eles podem [0.68] ele pode aceitar mais risco"
        words = mk([("anos,", 266.74, 266.9), ("eles", 267.40, 267.7), ("podem", 267.76, 268.1), ("ele", 268.66, 268.9),
                    ("pode", 268.94, 269.05), ("aceitar", 269.06, 269.4), ("mais", 269.39, 269.6), ("risco,", 269.86, 270.2)])
        self.assertEqual(drops(words), ["eles podem"])

    def test_variant_without_a_pause_is_only_a_proposal(self):
        words = chain("os fundos dentro deles dentro dele forem adequados", dur=0.3)
        self.assertEqual(drops(words), [])

    def test_extension_back_to_the_first_takes_real_start(self):
        # a2-e17: "Por isso, é uma estratégia muito inteligente. por isso uma estratégia muito inteligente"
        words = mk([("Por", 214.7, 214.85), ("isso,", 214.9, 215.1), ("é", 215.3, 215.4), ("uma", 215.3, 215.5),
                    ("estratégia", 215.4, 215.9), ("muito", 215.9, 216.2), ("inteligente", 216.3, 216.7),
                    ("por", 217.3, 217.4), ("isso", 217.8, 217.95), ("uma", 218.0, 218.1),
                    ("estratégia", 218.2, 218.65), ("muito", 218.7, 218.9), ("inteligente", 219.0, 219.4),
                    ("pra", 219.5, 219.7)])
        spans = applied(pt.build_spans(words))
        self.assertEqual([round(s["from"], 2) for s in spans], [214.7])
        self.assertEqual([round(s["to"], 2) for s in spans], [217.3])


class TerminationTests(unittest.TestCase):
    def test_back_extended_proposal_does_not_loop(self):
        # wav2vec2 words of Aula extra 1 (59.9-77.7 s): a back-extended restart? used to send the scan backwards for ever
        fx = ("privados 59.86 60.42|eles 60.82 61.06|eles 61.82 62.02|buscam 62.14 62.46|acompanhar 62.52 63.0|a 63.02 63.06|"
              "inflação 63.1 63.54|e 64.06 64.08|os 64.14 64.2|juos 64.26 64.66|nós 65.2 65.32|temos 65.36 65.56|"
              "também 65.58 65.84|os 66.1 66.26|multi-mercados 66.44 67.38|eles 67.6 67.74|misturam 67.78 68.16|"
              "renda 68.3 68.48|fixa 68.58 68.92|câmbio 69.2 69.58|ações 69.82 70.32|e 70.46 70.48|outras 70.6 70.86|"
              "estratégias 70.92 71.52|com 71.58 71.66|maior 71.74 72.04|potencial 72.1 72.6|de 72.66 72.7|"
              "retorno 72.76 73.16|mas 73.56 73.92|quando 74.08 74.24|tem 74.3 74.38|mais 74.44 74.58|retorno 74.62 74.96|"
              "têm 75.44 75.58|mmas 75.62 76.74|quando 76.88 77.02|tenho 77.08 77.2|mais 77.22 77.34|retorno 77.36 77.68")
        words = mk([(w, float(a), float(b)) for w, a, b in (x.split() for x in fx.split("|"))])
        fs.set_language("pt")
        import signal
        if not hasattr(signal, "SIGALRM"):
            self.skipTest("needs SIGALRM (not on Windows)")
        signal.signal(signal.SIGALRM, lambda *a: self.fail("find_stumbles_pt did not terminate"))
        signal.alarm(10)
        try:
            spans = pt.build_spans(words)
        finally:
            signal.alarm(0)
        self.assertLess(len(spans), 20)


if __name__ == "__main__":
    unittest.main()
