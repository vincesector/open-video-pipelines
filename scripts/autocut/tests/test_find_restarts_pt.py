#!/usr/bin/env python3
"""Tests for find_restarts_pt.py. Word lists are hand-typed from the bench takes (times in seconds of the take)."""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import find_restarts as en  # noqa: E402
import find_restarts_pt as pt  # noqa: E402


def words(spec):
    """spec: [(text, start, end)] -> words in find_restarts' shape."""
    return [{"t": t, "n": pt.norm(t), "s": s, "e": e, "frag": t.rstrip(".,?!").endswith("-")} for t, s, e in spec]


def run(text, t0=0.0, step=0.3, gaps=None):
    gaps = gaps or {}
    t, out = t0, []
    for i, w in enumerate(text.split()):
        t += gaps.get(i, 0.0)
        out.append((w, round(t, 3), round(t + step * 0.9, 3)))
        t += step
    return words(out)


class NormTests(unittest.TestCase):
    def test_accents_survive(self):
        self.assertEqual(pt.norm("não"), "não")
        self.assertEqual(pt.norm("é"), "é")
        self.assertEqual(pt.norm("Sucessão,"), "sucessão")
        self.assertEqual(en.norm("não"), "no")  # the English rule (unchanged) deletes them

    def test_e_and_a_grave_are_different_words(self):
        self.assertNotEqual(pt.norm("é"), pt.norm("à"))


class GuardTests(unittest.TestCase):
    def test_deliberate_contrast_across_a_sentence_end_is_not_proposed(self):
        # a1-k03: "Quando nós pensamos em sucessão, a prioridade não é ... patrimônio. Na sucessão, a prioridade é ..."
        w = run("Quando nós pensamos em sucessão, a prioridade não é assumir grandes riscos para tentar dobrar o "
                "patrimônio. Na sucessão, a prioridade é preservar o capital")
        self.assertEqual([s for s in pt.find(w, 12.0, 3) if not s.get("cue")], [])
        # the English rule proposes it (and would delete the contrast if accepted)
        w_en = [{**x, "n": en.norm(x["t"])} for x in w]
        self.assertTrue(en.find(w_en, 12.0, 3))

    def test_number_list_is_not_a_restart(self):
        w = run("seus vinte e cinco, trinta, trinta e cinco anos")
        self.assertEqual(pt.find(w, 12.0, 3), [])

    def test_abandoned_take_with_a_fragment_is_applied(self):
        # a1-e05
        w = words([("mas", 73.56, 73.8), ("quando", 74.06, 74.2), ("tem", 74.25, 74.4), ("mais", 74.4, 74.55),
                   ("retorno", 74.58, 75.0), ("tem", 75.44, 75.55), ("me-", 75.58, 75.7), ("mas", 76.4, 76.55),
                   ("quando", 76.86, 77.0), ("tem", 77.04, 77.15), ("mais", 77.18, 77.3), ("retorno,", 77.34, 77.8)])
        spans = pt.find(w, 12.0, 3)
        self.assertEqual(len(spans), 1)
        self.assertTrue(spans[0]["auto"])

    def test_finished_comma_anaphora_is_never_automatic(self):
        # a1-k05: "no decorrer dos anos, no decorrer da tua carreira,"
        w = run("no decorrer dos anos, no decorrer da tua carreira, você muda")
        self.assertFalse([s for s in pt.find(w, 12.0, 3) if s["auto"]])


class BackExtensionTests(unittest.TestCase):
    def test_closing_line_cut_starts_at_the_first_takes_first_word(self):
        # a1-e19/e20: "e escolha essa combinação que ofereça segurança [5 s] e escolha a combinação que ofereça a div- a"
        # "e escolha a combinação ..." keeps its own "e escolha a"
        w = words([("fundos", 316.0, 316.3), ("previdência,", 317.72, 318.3), ("e", 318.62, 318.7), ("escolha", 318.7, 319.0),
                   ("essa", 319.04, 319.2), ("combinação", 319.46, 320.0), ("que", 320.06, 320.1), ("ofereça", 320.14, 320.5),
                   ("segurança", 320.59, 321.0), ("e", 321.58, 321.6), ("a", 321.66, 321.7), ("diversificação", 321.84, 322.5),
                   ("e", 322.66, 322.7), ("escolha", 327.86, 328.3), ("a", 328.46, 328.55), ("combinação", 328.6, 329.0),
                   ("que", 329.2, 329.22), ("ofereça", 329.23, 329.6), ("a", 329.82, 329.9), ("div-", 330.04, 330.2),
                   ("a", 330.28, 330.4), ("e", 330.96, 331.0), ("escolha", 330.98, 331.3), ("a", 331.38, 331.45),
                   ("combinação", 331.48, 331.9), ("que", 331.95, 332.0), ("ofereça", 332.04, 332.4),
                   ("segurança,", 332.5, 333.0)])
        spans = [s for s in pt.find(w, 12.0, 3)]
        self.assertEqual(len(spans), 1)
        self.assertAlmostEqual(spans[0]["from"], 318.62, places=2)
        self.assertLess(spans[0]["to"], 331.0)  # the retake keeps its own "e escolha a"


class CueTests(unittest.TestCase):
    # the start of Aula extra 2: an abandoned intro, meta speech, a second intro, "cancela essa parte", the real intro
    A2 = words([("Seja", 5.2, 5.5), ("bem-vindo", 5.6, 6.1), ("mais", 6.2, 6.5), ("uma", 6.6, 6.7), ("vez.", 6.8, 7.0),
                ("Uai,", 8.1, 8.4), ("tá", 8.7, 8.8), ("du-", 8.8, 9.0), ("tá", 9.3, 9.4), ("duplicado?", 9.9, 10.3),
                ("Deixa", 10.5, 10.6), ("eu", 10.5, 10.6), ("ver", 10.6, 10.7), ("aqui.", 10.7, 11.0),
                ("Ah,", 15.7, 15.8), ("ok,", 15.9, 16.0), ("tá", 16.1, 16.2), ("no.", 16.2, 16.4),
                ("Seja", 19.3, 19.5), ("bem-vindo", 19.5, 20.1), ("mais", 20.2, 20.5), ("uma", 20.6, 20.7),
                ("vez", 20.8, 21.0), ("a", 21.1, 21.2), ("essa", 21.2, 21.3), ("aula", 21.4, 21.7), ("extra,", 21.8, 22.2),
                ("então", 34.8, 35.0), ("não,", 35.2, 35.4), ("cancela", 35.6, 35.8), ("essa", 35.9, 36.0), ("parte,", 36.0, 36.4),
                ("vamos", 36.5, 36.6), ("começar", 36.7, 36.9), ("do", 37.0, 37.05), ("zero.", 37.1, 37.5),
                ("Sejam", 38.6, 38.9), ("bem-vindos", 38.9, 39.5), ("a", 39.6, 39.7), ("essa", 39.7, 39.9),
                ("última", 40.1, 40.4), ("aula", 40.5, 40.7)])

    def test_cues_propose_both_abandoned_intros(self):
        cues = [c for c in pt.find(self.A2, 12.0, 3) if c.get("cue")]
        self.assertEqual([(round(c["from"], 1), round(c["to"], 1)) for c in cues], [(5.2, 19.3), (19.3, 38.6)])
        self.assertTrue(all(not c["auto"] for c in cues))

    def test_no_cue_no_proposal(self):
        self.assertEqual([c for c in pt.find(run("a gente cancela a assinatura quando quiser e segue"), 12.0, 3) if c.get("cue")], [])


if __name__ == "__main__":
    unittest.main()
