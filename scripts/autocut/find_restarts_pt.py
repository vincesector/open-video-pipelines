#!/usr/bin/env python3
"""Portuguese (PT-BR) restart finder. Same API and span shape as find_restarts.py (which it leaves unchanged);
autocut and qa_checks use it only for takes whose language is Portuguese.

    find_restarts_pt.py <workdir | verbatim.json> [--window 12] [--min-ngram 3] [--json out.json]

Differences from the English rules, each a measured failure on Portuguese takes:
  A8  Unicode-safe tokens: find_restarts.norm() deletes every non-ASCII letter ("é", "não", "sucessão").
  A4  Guard: a match whose dropped span contains a sentence end followed by more words is a finished sentence,
      not an abandoned take, and is not proposed ("Quando nós pensamos em sucessão, a prioridade não é ...
      patrimônio. Na sucessão, a prioridade é ..."), unless the n-gram opens the first take's sentence (a whole-
      sentence retake). A dropped span whose numbers differ from the retake's is not a restart ("e cinco,
      trinta, trinta").
      Auto tier: n >= 3, no sentence end in the dropped span, and the first take is abandoned (a fragment or
      0.4 s of silence right before a retake, or inside the dropped span): applied without review.
  A5  Back-extension: the match start is moved back while the words before the two takes agree (allowing one
      different word), so the cut starts at the first take's real start and the retake keeps its own opening
      ("e escolha essa combinação" / "e escolha a combinação").
"""
import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path


sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "align"))
from pt_numbers import number_values  # noqa: E402

ABANDON_SILENCE_S = 0.4
MAX_EXTEND = 4
CUES = [("cancela",), ("cancelar", "essa", "parte"), ("vamos", "começar", "de", "novo"), ("vamos", "começar", "do", "zero"),
        ("começar", "do", "zero"), ("deixa", "eu", "ver")]   # spoken "this take is dead" cues
CUE_LOOKAHEAD_S = 40.0    # how far after a cue the fresh take is looked for
CUE_FRESH_GAP_S = 0.8     # a fresh take starts after a sentence end and at least this much silence


def norm(t):
    return re.sub(r"[^\w'-]", "", unicodedata.normalize("NFC", t.lower())).strip("'")


def load_path(path):
    v = json.load(open(path))
    w = v["words"] if isinstance(v, dict) else v
    out = []
    for x in w:
        t = x.get("word", x.get("text", ""))
        if t.startswith("["):
            continue
        out.append({"t": t, "n": norm(t), "s": x["start"], "e": x["end"], "frag": t.rstrip(".,?!").endswith("-")})
    return out


def load(workdir):
    return load_path(f"{workdir}/verbatim.json")


def ends_sentence(t):
    return t.rstrip()[-1:] in (".", "?", "!")


def extend_back(toks, i, j, n):
    """How many tokens before the two takes (toks[i..] and toks[j..]) agree, walking backwards, allowing a single
    token to differ (a substitution, or one extra word in either take). Never crosses a sentence end."""
    ext_a = ext_b = 0
    slack = 1
    while ext_a < MAX_EXTEND:
        a, b = i - ext_a - 1, j - ext_b - 1
        if a < 0 or b < i + n:
            break
        if ends_sentence(toks[a]["t"]) or ends_sentence(toks[b]["t"]):
            break
        if toks[a]["n"] == toks[b]["n"] and toks[a]["n"]:
            ext_a += 1; ext_b += 1
            continue
        if slack and a - 1 >= 0 and b - 1 >= 0 and toks[a - 1]["n"] == toks[b]["n"] and not ends_sentence(toks[a - 1]["t"]):
            ext_a += 2; ext_b += 1; slack = 0   # one extra word in the first take
            continue
        if slack and b - 1 >= i + n and toks[a]["n"] == toks[b - 1]["n"] and not ends_sentence(toks[b - 1]["t"]):
            ext_a += 1; ext_b += 2; slack = 0   # one extra word in the retake
            continue
        if slack and a - 1 >= 0 and b - 1 >= 0 and toks[a - 1]["n"] == toks[b - 1]["n"] and toks[a - 1]["n"] \
                and not ends_sentence(toks[a - 1]["t"]) and not ends_sentence(toks[b - 1]["t"]):
            ext_a += 2; ext_b += 2; slack = 0   # one substituted word ("essa" / "a")
            continue
        break
    return ext_a, ext_b


def _glued_opening(toks, a0, n, k0):
    """The one or two words right before the retake that run into it (< 0.12 s apart) after a pause of 0.4 s or more
    are its opening, not the abandoned take's tail: "restituição [1.9 s] ou um aumento" keeps its "ou"."""
    best = k0
    for t in (1, 2):
        m = k0 - t
        if m <= a0 + n:
            break
        glued = all(toks[x + 1]["s"] - toks[x]["e"] < 0.12 for x in range(m, k0))
        if glued and toks[m]["s"] - toks[m - 1]["e"] >= ABANDON_SILENCE_S:
            best = m
    return best


def _abandoned_before(words, t):
    """The word right before time t is a fragment, or 0.4 s of silence sits between it and t."""
    prev = [w for w in words if w["s"] < t - 1e-6]
    if not prev:
        return False
    w = prev[-1]
    return w["frag"] or t - w["e"] >= ABANDON_SILENCE_S


def _close(a, b):
    import difflib
    return a == b or (len(a) >= 4 and len(b) >= 4 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.8)


def find_cues(words):
    """A7: proposals for takes abandoned out loud ("cancela essa parte, vamos começar do zero", "deixa eu ver aqui").
    After a cue, the next fresh take (after a sentence end and a pause) whose first two words were already said
    earlier is the retake; the span from that earlier start to the retake's start is the abandoned take.
    Proposals only (auto is False): they hold meta speech and a whole abandoned intro, read before accepting."""
    toks = [w for w in words if not w["frag"]]
    out, used = [], 0.0
    for c in range(len(toks)):
        cue = next((cu for cu in CUES if [t["n"] for t in toks[c:c + len(cu)]] == list(cu)), None)
        if not cue or toks[c]["s"] < used:
            continue
        end = c + len(cue)
        for f in range(end, len(toks) - 2):
            if toks[f]["s"] - toks[end - 1]["e"] > CUE_LOOKAHEAD_S:
                break
            fresh = f > 0 and ends_sentence(toks[f - 1]["t"]) and toks[f]["s"] - toks[f - 1]["e"] >= CUE_FRESH_GAP_S
            if not fresh:
                continue
            head = [toks[f]["n"], toks[f + 1]["n"]]
            prev = [m for m in range(0, c) if m + 1 < c and _close(toks[m]["n"], head[0]) and _close(toks[m + 1]["n"], head[1])
                    and toks[f]["s"] - toks[m]["s"] <= 60.0]
            if not prev:
                continue
            m = prev[-1]
            dropped = " ".join(w["t"] for w in words if toks[m]["s"] <= w["s"] < toks[f]["s"])
            out.append({"from": toks[m]["s"], "to": toks[f]["s"], "ngram": 2, "auto": False, "cue": True,
                        "phrase": " ".join(t["t"] for t in toks[m:m + 2]), "dropped": dropped})
            used = toks[f]["s"]
            break
    return out


def find(words, window, nmin):
    return find_cues(words) + _find_ngrams(words, window, nmin)


def _find_ngrams(words, window, nmin):
    toks = [w for w in words if not w["frag"]]
    spans = []
    i = 0
    while i < len(toks):
        best = None
        for n in range(8, nmin - 1, -1):
            if i + n > len(toks):
                continue
            g = [t["n"] for t in toks[i:i + n]]
            for j in range(i + n, len(toks) - n + 1):
                if toks[j]["s"] - toks[i]["s"] > window:
                    break
                if [t["n"] for t in toks[j:j + n]] == g:
                    best = (i, j, n)
                    break
            if best:
                break
        if not best and i + 1 < len(toks) and toks[i]["n"] == toks[i + 1]["n"] and len(toks[i]["n"]) > 2:
            between = [w for w in words if toks[i]["e"] <= w["s"] < toks[i + 1]["s"]]
            if between and all(w["frag"] for w in between):
                best = (i, i + 1, 1)
        if not best:
            i += 1
            continue
        a, j, n = best
        g = [t["n"] for t in toks[a:a + n]]
        k = j
        links = [j]
        while True:
            nxt = next((m for m in range(k + n, len(toks) - n + 1)
                        if toks[m]["s"] - toks[k]["s"] <= window and [t["n"] for t in toks[m:m + n]] == g), None)
            if nxt is None:
                break
            k = nxt
            links.append(k)
        ext_a, ext_b = (0, 0) if n == 1 else extend_back(toks, a, k, n)
        a0, k0 = a - ext_a, k - ext_b
        if ext_b == 0 and n > 1:
            k0 = _glued_opening(toks, a0, n, k0)
        t_from, t_to = toks[a0]["s"], toks[k0]["s"]
        dropped_w = [w for w in words if t_from <= w["s"] < t_to]
        dropped_t = [w for w in toks if t_from <= w["s"] < t_to]
        # guard 1: a finished sentence inside the dropped span, unless the n-gram opens the first take's sentence
        sent_idx = [m for m, w in enumerate(dropped_t) if ends_sentence(w["t"])]
        opens_sentence = a0 == 0 or ends_sentence(toks[a0 - 1]["t"])
        # a chain's takes after the first: the retake must also start where a take starts
        crossing = bool(sent_idx)
        # guard 2: numbers of the dropped span vs the retake's
        retake_t = toks[k0:k0 + len(dropped_t)]
        numbers_differ = number_values([w["n"] for w in dropped_t]) != number_values([w["n"] for w in retake_t])
        if n >= nmin and ((crossing and not opens_sentence) or numbers_differ):
            i = max(a + 1, i + 1)
            continue
        abandoned = any(_abandoned_before(words, toks[max(m - ext_b, 0)]["s"]) for m in links) or any(
            w["frag"] or (nxt_w["s"] - w["e"] >= ABANDON_SILENCE_S)
            for w, nxt_w in zip(dropped_w, dropped_w[1:]))
        auto = (n == 1) or (n >= 3 and not crossing and abandoned and not numbers_differ)
        spans.append({"from": t_from, "to": t_to, "ngram": n, "auto": auto,
                      "phrase": " ".join(t["t"] for t in toks[a:a + n]),
                      "dropped": " ".join(w["t"] for w in dropped_w)})
        i = k
    return spans


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("workdir", help="workdir holding verbatim.json, or a verbatim json file")
    ap.add_argument("--window", type=float, default=12.0)
    ap.add_argument("--min-ngram", type=int, default=3)
    ap.add_argument("--json")
    a = ap.parse_args()
    words = load_path(a.workdir) if a.workdir.endswith(".json") else load(a.workdir)
    spans = find(words, a.window, a.min_ngram)
    for s in spans:
        print(f"[{s['from']:.2f}-{s['to']:.2f}] restart on '{s['phrase']}' {'AUTO ' if s['auto'] else ''} drops: {s['dropped']!r}")
    if a.json:
        json.dump(spans, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()
