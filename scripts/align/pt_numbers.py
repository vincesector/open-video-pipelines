"""Portuguese cardinal numbers for the PT cut rules (find_stumbles_pt, find_restarts_pt): which words are
numbers and what value a run of them has, so "vinte e cinco, trinta, trinta e cinco" is read as 25, 30, 35."""
from find_stumbles import normalize

_UNITS = {w: i for i, w in enumerate(
    "zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete "
    "dezoito dezenove".split())}
_UNITS.update({"uma": 1, "duas": 2, "tres": 3, "quatorze": 14, "dezasseis": 16, "dezassete": 17})
_TENS = {w: 10 * (i + 2) for i, w in enumerate("vinte trinta quarenta cinquenta sessenta setenta oitenta noventa".split())}
_HUNDREDS = {"cem": 100, "cento": 100, "duzentos": 200, "duzentas": 200, "trezentos": 300, "trezentas": 300,
             "quatrocentos": 400, "quatrocentas": 400, "quinhentos": 500, "quinhentas": 500, "seiscentos": 600,
             "seiscentas": 600, "setecentos": 700, "setecentas": 700, "oitocentos": 800, "oitocentas": 800,
             "novecentos": 900, "novecentas": 900}
_SCALES = {"mil": 1000, "milhão": 10**6, "milhao": 10**6, "milhões": 10**6, "milhoes": 10**6,
           "bilhão": 10**9, "bilhao": 10**9, "bilhões": 10**9, "bilhoes": 10**9}

# "um"/"uma" are articles far more often than numbers, so they never mark a number on their own
NUMBER_WORDS = (set(_UNITS) | set(_TENS) | set(_HUNDREDS) | set(_SCALES)) - {"um", "uma"}


def is_number_word(raw_word):
    """A digit, or a Portuguese cardinal other than the article um/uma."""
    if any(c.isdigit() for c in raw_word):
        return True
    return normalize(raw_word) in NUMBER_WORDS


def parse_number(tokens, i):
    """Greedy cardinal starting at tokens[i]: (value, length) or None. "vinte e cinco" -> (25, 3);
    "trinta" followed by "trinta" -> (30, 1) (a tens word cannot follow a tens word). A digit token is itself a
    number. "e" joins components only when a smaller component follows it."""
    total, cur, last, j = 0, 0, None, i
    n = len(tokens)
    while j < n:
        t = tokens[j]
        k = j
        if t == "e" and last is not None and j + 1 < n:
            k = j + 1
            t = tokens[k]
        if t.isdigit() and last is None:
            return int(t), 1
        if t in _UNITS and last in (None, "scale", "hundred", "tens") and not (last == "tens" and _UNITS[t] >= 10):
            if last is None and t in ("um", "uma"):
                return None
            cur += _UNITS[t]
            last = "unit"
        elif t in _TENS and last in (None, "scale", "hundred"):
            cur += _TENS[t]
            last = "tens"
        elif t in _HUNDREDS and last in (None, "scale"):
            cur += _HUNDREDS[t]
            last = "hundred"
        elif t in _SCALES and (cur or last in (None,)) and last != "scale":
            total += max(cur, 1) * _SCALES[t]
            cur = 0
            last = "scale"
        else:
            break
        j = k + 1
    if last is None:
        return None
    return total + cur, j - i


def number_values(tokens):
    """Values of the numbers in a token list, in order."""
    out, k = [], 0
    while k < len(tokens):
        r = parse_number(tokens, k)
        if r:
            out.append(r[0])
            k += r[1]
        else:
            k += 1
    return out
