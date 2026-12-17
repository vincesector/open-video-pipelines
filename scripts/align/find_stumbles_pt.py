#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Portuguese (PT-BR) stumble finder. Same CLI and JSON as find_stumbles.py, which it imports for the shared
helpers and does not change: autocut calls this file instead of find_stumbles.py only for takes whose language
is Portuguese. English never reaches this file.

What differs from the English rules (each is a measured failure on Portuguese takes):
  A6  Portuguese number words and a value-based number guard (a list "vinte e cinco, trinta, trinta e
      cinco" is never an immediate repeat).
  A2  A fragment ("com-", "su-", "idé-") is transparent when matching, like a filler, and the restart point
      is the second take's first word when a fragment sits between the takes. Applied spans one short word
      apart merge, so no kept island ("na") is left between two cuts.
  A3  The pause limit between two takes is measured on the longest single silence between them (not from the
      end of the first take, whose abandoned tail counted as silence) and is 2.5 s, not 1.2 s, when no
      clause punctuation sits between the takes and the first take does not end a sentence.
"""
import difflib
import functools

import find_stumbles as fs
from find_stumbles import (INTENSIFIERS, MAX_GAP_WORDS, MAX_N, MAX_RESTART_GAP_S, MIN_SINGLE_WORD_GAP_S,
                           RESTART_TIE_EPSILON, ends_sentence, ends_with_clause_punct, is_filler_transparent,
                           is_fragment, normalize)

from pt_numbers import NUMBER_WORDS, is_number_word, parse_number  # noqa: E402

PT_MAX_RESTART_GAP_S = 2.5   # longest silence between two takes of a mid-clause restart
PT_PAUSE_S = 0.5             # a pause this long before a 2-word restart marks the first take as abandoned
PT_TRIPLE_PAUSE_S = 0.3
MAX_EXTEND = 4
NEAR_RATIO = 0.8
PT_NEAR_PAUSE_S = 0.25      # a variant restart is applied only after a pause this long
ISLAND_WORD_S = 0.4          # a single kept word shorter than this between two applied spans is merged into them

def _number_span(content_tokens, p):
    """(value, length) of the number starting at content token p, or None."""
    return parse_number(content_tokens, p)


def find_repeat_spans(words, tokens):
    n_words = len(words)
    content_idx = [i for i in range(n_words)
                   if not is_filler_transparent(words[i]["word"]) and not is_fragment(words[i]["word"])]
    content_tokens = [tokens[i] for i in content_idx]
    pos_of = {orig: p for p, orig in enumerate(content_idx)}

    spans = []
    i = 0
    while i < n_words:
        if i not in pos_of:
            i += 1
            continue
        match = _find_repeat_at(words, content_tokens, content_idx, pos_of[i])
        if match is None:
            i += 1
            continue
        from_idx, to_idx, n, kind, apply = match[:5]
        spans.append({"kind": kind, "apply": apply, "from_idx": from_idx, "to_idx": to_idx, "n": n})
        if apply:
            i = max(i + 1, to_idx)
        elif len(match) == 6:
            i += 1   # a variant proposal must not hide an exact match that starts a word later
        else:
            i += n   # (not from_idx + n: a back-extended match starts before i and must not send the scan backwards)
    return spans


def _find_repeat_at(words, content_tokens, content_idx, p):
    n_content = len(content_tokens)
    exact = None
    for n in range(min(MAX_N, n_content - p), 0, -1):
        gram = content_tokens[p:p + n]
        if any(t == "" for t in gram):
            continue
        exact = _try_n(words, content_tokens, content_idx, p, n, gram)
        if exact is not None:
            break
    if exact is not None and exact[4]:
        return exact
    near = None
    for n in range(min(MAX_N, n_content - p), 1, -1):
        gram = content_tokens[p:p + n]
        if any(t == "" for t in gram):
            continue
        near = _try_near(words, content_tokens, content_idx, p, n, gram)
        if near is not None:
            break
    if near is not None and near[4]:
        return near    # a variant retake that applies beats an exact proposal ("ou seja, aqueles de / ou seja, principalmente aqueles de")
    return exact if exact is not None else near


@functools.lru_cache(maxsize=None)
def _tok_sim(a, b):
    """Same word or a close spelling variant of 3+ letters: eles/ele, podem/pode, nesse/esse, deles/dele.
    Only words of 3 to 20 letters are compared by spelling (a longer "word" is a transcriber glitch)."""
    return a == b or (3 <= len(a) <= 20 and 3 <= len(b) <= 20 and abs(len(a) - len(b)) <= 2
                      and difflib.SequenceMatcher(None, a, b).ratio() >= NEAR_RATIO)


def _near(gram, win):
    """win is gram with spelling variants, or with one extra word inside it (never first or last)."""
    if len(win) == len(gram):
        return all(_tok_sim(a, b) for a, b in zip(gram, win))
    if len(win) == len(gram) + 1:
        return any(all(_tok_sim(a, b) for a, b in zip(gram, win[:k] + win[k + 1:])) for k in range(1, len(win) - 1))
    return False


def _try_near(words, content_tokens, content_idx, p, n, gram):
    """A5: the same start said again with a variant word or one inserted word ("eles podem / ele pode aceitar",
    "aproveitando essa dedução / aproveitando toda essa dedução"). Applied only when the retake follows
    immediately after a real pause; everything else is a restart? proposal."""
    n_content = len(content_tokens)
    first_last = content_idx[p + n - 1]
    for gap_words in range(0, 3):
        q = p + n + gap_words
        for m in (n, n + 1):
            if q + m > n_content:
                continue
            win = content_tokens[q:q + m]
            if win == gram or not _near(gram, win):
                continue
            second_first = content_idx[q]
            has_punct = any(ends_with_clause_punct(words[k]["word"]) for k in range(content_idx[p], second_first))
            silence = _longest_silence(words, first_last, second_first)
            if silence > MAX_RESTART_GAP_S:
                continue
            if any(is_number_word(words[k]["word"]) for k in range(content_idx[p], second_first)):
                continue
            if ends_sentence(words[first_last]["word"]) and not fs._starts_sentence(words, content_idx, p):
                continue
            if fs.script_says_twice(content_tokens, p, q, n):
                continue
            apply = gap_words == 0 and silence >= PT_NEAR_PAUSE_S
            return (content_idx[p], _restart_point(words, first_last, second_first), n,
                    "repeat" if apply else "restart?", apply, True)
    return None


def has_punct_before_end(words, content_idx, p, n):
    """Clause punctuation inside the first take, before its last word (a comma inside it means a longer unit)."""
    return any(ends_with_clause_punct(words[content_idx[k]]["word"]) for k in range(p, p + n - 1))

def _restart_point(words, first_last, second_first):
    """The second take's first word when a fragment sits between the takes ("apenas pra com- | apenas pra":
    the fragment belongs to the abandoned take); else the largest-silence rule of find_stumbles."""
    if any(is_fragment(words[k]["word"]) for k in range(first_last + 1, second_first)):
        return second_first
    return fs._restart_point(words, first_last, second_first)


def _longest_silence(words, first_last, second_first):
    return max(words[k + 1]["start"] - words[k]["end"] for k in range(first_last, second_first))


def _extend_back(words, content_tokens, content_idx, p, q, n):
    """(ea, eb): how many content tokens before the first take (p) and before the retake (q) agree walking back,
    allowing one extra or substituted word, never across a sentence end. "Por isso, é uma estratégia" /
    "por isso uma estratégia" -> (3, 2): the cut starts at the first take's real start and the retake keeps its
    own opening."""
    ea = eb = 0
    slack = 1
    end = lambda k: ends_sentence(words[content_idx[k]]["word"])
    while ea < MAX_EXTEND:
        a, b = p - ea - 1, q - eb - 1
        if a < 0 or b < p + n:
            break
        if end(a) or end(b):
            break
        ta, tb = content_tokens[a], content_tokens[b]
        if ta == tb and ta:
            ea, eb = ea + 1, eb + 1
        elif slack and a >= 1 and not end(a - 1) and content_tokens[a - 1] == tb:
            ea, eb, slack = ea + 2, eb + 1, 0          # one extra word in the first take
        elif slack and b - 1 >= p + n and not end(b - 1) and ta == content_tokens[b - 1]:
            ea, eb, slack = ea + 1, eb + 2, 0          # one extra word in the retake
        elif slack and a >= 1 and b - 1 >= p + n and not end(a - 1) and not end(b - 1) \
                and content_tokens[a - 1] == content_tokens[b - 1] and content_tokens[a - 1]:
            ea, eb, slack = ea + 2, eb + 2, 0          # one substituted word ("essa" / "a")
        else:
            break
    return ea, eb


def _sentence_end_between(words, lo, hi):
    return any(ends_sentence(words[k]["word"]) for k in range(lo, hi))


def _chain(content_tokens, q, n, gram):
    """The same n-gram once more within two content words after the second take: three takes, not a list."""
    return any(content_tokens[q + n + g:q + 2 * n + g] == gram for g in range(0, 3))


def _third_take(words, content_tokens, content_idx, p, q, gram):
    """Index q3 (content position) of a third occurrence of the single word gram[0] right after the second one
    (<= 1 word in between), when the last two takes are split by a fragment or a pause of PT_TRIPLE_PAUSE_S and no
    sentence ends before it; else None."""
    for q3 in (q + 1, q + 2):
        if q3 >= len(content_tokens) or content_tokens[q3] != gram[0]:
            continue
        a, b = content_idx[q], content_idx[q3]
        if any(ends_sentence(words[k]["word"]) for k in range(content_idx[p], b)):
            return None
        pause = _longest_silence(words, a, b)
        if pause >= PT_TRIPLE_PAUSE_S or any(is_fragment(words[k]["word"]) for k in range(a + 1, b)):
            return q3
    return None


def _is_number_list(content_tokens, p, q, n, gram):
    """Immediate repeat of number words where the second copy is the head of a bigger number ("trinta, trinta e
    cinco") or a different value: a list, never a stammer. Equal values ("vinte e cinco, vinte e cinco") are a
    repeat."""
    if not all(t.isdigit() or t in NUMBER_WORDS for t in gram):
        return False
    a, b = _number_span(content_tokens, p), _number_span(content_tokens, q)
    return not (a and b and a == b)


def _try_n(words, content_tokens, content_idx, p, n, gram):
    n_content = len(content_tokens)
    first_last = content_idx[p + n - 1]

    def found(q, second_first, kind, apply):
        in_script = fs.script_says_twice(content_tokens, p, q, n)
        if in_script:
            kept = {"at": words[content_idx[p]]["start"], "text": fs._text(words, content_idx[p], first_last + 1),
                    "script": in_script}
            if kept not in fs.SCRIPT_PROTECTED:
                fs.SCRIPT_PROTECTED.append(kept)
            return None
        from_idx, to_idx = content_idx[p], _restart_point(words, first_last, second_first)
        if gap_words >= 1:
            ea, eb = _extend_back(words, content_tokens, content_idx, p, q, n)
            if eb:
                from_idx, to_idx = content_idx[p - ea], content_idx[q - eb]
            elif ea:
                from_idx = content_idx[p - ea]
        return from_idx, to_idx, n, kind, apply

    for gap_words in range(0, MAX_GAP_WORDS + 1):
        q = p + n + gap_words
        if q + n > n_content or content_tokens[q:q + n] != gram:
            continue
        if gap_words == 0 and n >= 2 and fs._is_rhetorical_list(content_tokens, gram, q, n):
            continue
        second_first = content_idx[q]
        time_gap = words[second_first]["start"] - words[first_last]["end"]
        has_punct = any(ends_with_clause_punct(words[k]["word"]) for k in range(content_idx[p], second_first))
        silence = _longest_silence(words, first_last, second_first)
        limit = PT_MAX_RESTART_GAP_S if not has_punct and not ends_sentence(words[first_last]["word"]) else MAX_RESTART_GAP_S
        if silence > limit:
            continue

        if gap_words == 0:
            if (ends_sentence(words[first_last]["word"]) and not fs._starts_sentence(words, content_idx, p)
                    and not words[second_first]["word"].lstrip()[:1].islower()):
                continue
            if _is_number_list(content_tokens, p, q, n, gram):
                continue
            if n == 1:
                if normalize(words[content_idx[p]]["word"]) in INTENSIFIERS:
                    continue
                frag_between = any(is_fragment(words[k]["word"]) for k in range(first_last + 1, second_first))
                if not (time_gap >= MIN_SINGLE_WORD_GAP_S or time_gap <= 1e-6 or frag_between):
                    continue
            hit = found(q, second_first, "repeat", True)
            if hit:
                return hit
            continue
        frag_between = any(is_fragment(words[k]["word"]) for k in range(first_last + 1, second_first))
        if any(is_number_word(words[k]["word"]) for k in range(first_last + 1, second_first)):
            continue

        if n == 1:
            if gap_words > 2:
                continue
            if not frag_between:
                # "como está como [pause] como": the same word a third time right after a pause or a fragment
                third = _third_take(words, content_tokens, content_idx, p, q, gram)
                if third is not None and len(gram[0]) >= 3:
                    hit = found(third, content_idx[third], "repeat", True)
                    if hit:
                        return hit
                continue
            kind, apply = ("restart?", False) if has_punct else ("repeat", True)
            hit = found(q, second_first, kind, apply)
            if hit:
                return hit
            continue
        if gap_words in (1, 2):
            if n == 2 and (not has_punct and (frag_between or silence >= PT_PAUSE_S or _chain(content_tokens, q, n, gram))
                           or silence >= PT_PAUSE_S and not _sentence_end_between(words, content_idx[p], second_first)):
                # a 2-word start said again after a fragment, a real pause, or a third time: abandoned
                hit = found(q, second_first, "repeat", True)
                if hit:
                    return hit
                continue
            if n == 2 or has_punct:
                hit = found(q, second_first, "restart?", False)
                if hit:
                    return hit
                continue
            hit = found(q, second_first, "repeat", True)
            if hit:
                return hit
            continue
        if has_punct:
            continue
        hit = found(q, second_first, "restart?", False)
        if hit:
            return hit
        continue
    return None


def merge_spans(spans, words):
    """find_stumbles' merge (same apply group, index adjacency), plus: two applied spans with a single short
    word between them merge, so that word is not left as a kept island."""
    merged = fs.merge_spans(spans)
    out = []
    for s in merged:
        if (out and s["apply"] and out[-1]["apply"] and s["from_idx"] - out[-1]["to_idx"] == 1
                and words[out[-1]["to_idx"]]["end"] - words[out[-1]["to_idx"]]["start"] < ISLAND_WORD_S):
            prev = out[-1]
            prev["to_idx"] = max(prev["to_idx"], s["to_idx"])
            prev["kinds"] |= s["kinds"]
            prev["n"] = max(prev["n"], s["n"])
        else:
            out.append(s)
    return out


def build_spans(words):
    tokens = [normalize(w["word"]) for w in words]
    raw = fs.find_fragment_spans(words) + find_repeat_spans(words, tokens) + fs.find_filler_spans(words)
    merged = merge_spans(raw, words)

    out = []
    for s in merged:
        from_idx, to_idx = s["from_idx"], s["to_idx"]
        kind = fs._kind_label(s["kinds"])
        out.append({
            "from": words[from_idx]["start"],
            "to": words[to_idx]["start"] if to_idx < len(words) else words[-1]["end"],
            "kind": kind,
            "drop_text": fs._text(words, from_idx, to_idx),
            "keep_text": fs._keep_text(words, to_idx) if kind != "filler" else "",
            "n": s["n"],
            "apply": s["apply"],
        })
    out.sort(key=lambda e: e["from"])
    return out


if __name__ == "__main__":
    fs.build_spans = build_spans
    fs.main()
