"""The sound kit's tag catalog: which engine made each tag and, for code-built tags, the recipe. Stdlib only.

Engines (every shipped sound is made by code, no samples, no model output):
  earshot-bank  whooshes, chimes, taps and typing rendered once by the authors' own synthesis code; they ship as
                pre-rendered files (index.json `source` names the bank id and `seed`) and `build` does not remake them
  procedural    procedural_sfx.py: numpy synthesis, seeded and deterministic; `soundkit.py build` remakes them
  musical-*     musical.py (not listed here): the tonal family for animated graphics, C major pentatonic

Procedural spec keys
  desc      what the sound is for
  seeds     one seed per variant (index.json records it); the same seed always renders the same file
  max_dur   hard cap in seconds
  tail_db   the tail is trimmed where it falls this far under the peak
  anchor    what peak_time points at: "peak" (loudest 10 ms, default)
  lufs      loudest-block loudness target (soundkit.lufs_max), so event gains tuned on the kit stay valid
"""

TAGS = {
    # ---- earshot bank (pre-rendered) ----
    "whoosh-soft": dict(engine="earshot-bank", desc="a soft whoosh"),
    "whoosh-fast": dict(engine="earshot-bank", desc="a fast whoosh"),
    "transition-blur": dict(engine="earshot-bank", desc="a soft airy swell whoosh transition"),
    "punch-in": dict(engine="earshot-bank", desc="a short rising whoosh"),
    "punch-out": dict(engine="earshot-bank", desc="a short falling whoosh"),
    "card-in": dict(engine="earshot-bank", desc="a soft card landing"),
    "card-out": dict(engine="earshot-bank", desc="a soft swish out"),
    "number-land": dict(engine="earshot-bank", desc="a soft tap landing"),
    "chime-soft": dict(engine="earshot-bank", desc="a soft bell chime"),
    "sting-end": dict(engine="earshot-bank", desc="a soft logo sting"),
    "type-burst": dict(engine="earshot-bank", desc="keyboard typing", anchor="onset"),
    "swipe": dict(engine="earshot-bank", desc="a quick swipe"),
    # ---- procedural (procedural_sfx.py) ----
    "ui-tick": dict(engine="procedural", desc="short bright tick for counters", seeds=[101, 102, 103], max_dur=0.12, tail_db=48, lufs=-28.3),
    "ui-click": dict(engine="procedural", desc="soft UI click", seeds=[111, 112, 113], max_dur=0.08, tail_db=48, lufs=-28.8),
    "hit-low": dict(engine="procedural", desc="low punchy impact with a sub thump", seeds=[121, 122, 123], max_dur=2.0, tail_db=52, lufs=-31.8),
    "hero-word": dict(engine="procedural", desc="weighty whoosh into an impact, for a big word landing", seeds=[131, 132, 133], max_dur=0.9, tail_db=52, lufs=-32.4),
    "riser-long": dict(engine="procedural", desc="tension riser that ENDS on its beat, nothing after the peak", seeds=[141, 142, 143], max_dur=2.4, tail_db=60, lufs=-22.9),
    "cash": dict(engine="procedural", desc="register ka-ching: latch click, metallic bell partials, coin pings", seeds=[151, 152, 153], max_dur=1.3, tail_db=52, lufs=-22.8),
    "punch": dict(engine="procedural", desc="tight punch-in accent", seeds=[161, 162, 163], max_dur=1.5, tail_db=52, lufs=-23.5),
    "ui-pop": dict(engine="procedural", desc="soft bubbly pop", seeds=[171, 172, 173], max_dur=0.2, tail_db=48, lufs=-26.2),
}
