#!/usr/bin/env python3
"""Stdlib-only lookup for the sound kit: event -> tag -> library file + peak_time, and the default SFX level.

Every pipeline script imports this (or calls `kit.py resolve`), so the level and the event map live in one place:
event_map.json. No numpy, no models: it only reads library/index.json. A tag missing from the library is built by
`soundkit.py build` when catalog.py has a procedural recipe for it, otherwise it is an error.

    kit.py level [--voice-lufs L]            default SFX gain (dB and linear), scaled to the voice bed when given
    kit.py resolve <event|tag> [--n N] [--profile P]   {tag, file, path, peak_time, duration}
"""
import argparse
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from catalog import TAGS  # noqa: E402

LIB = f"{HERE}/library"
MAP = json.load(open(f"{HERE}/event_map.json"))
SFX_GAIN_DB = MAP["sfx_gain_db"]
REF_VOICE_LUFS = MAP["sfx_ref_voice_lufs"]


def gain_db(voice_lufs=None):
    """default SFX gain in dB; with the voice bed's integrated LUFS it keeps the same distance under the voice"""
    return SFX_GAIN_DB + (0.0 if voice_lufs is None else voice_lufs - REF_VOICE_LUFS)


def gain(voice_lufs=None):
    return 10 ** (gain_db(voice_lufs) / 20)


def profile(name):
    """profile name -> {event: tag}; a string value points at another profile"""
    p = MAP.get("profiles", {}).get(name)
    while isinstance(p, str):
        p = MAP["profiles"].get(p)
    if p is None:
        raise SystemExit(f"no sound profile '{name}' in event_map.json")
    return p


def profile_gain_db(name, prof=None):
    """level trim (dB) for an event the profile answers, else 0"""
    return profile(prof).get("_gain_db", 0.0) if prof and name in profile(prof) else 0.0


def tag_for(name, prof=None):
    """an event name from event_map.json (the profile's tag first when one is given), or a kit tag passed through unchanged"""
    if prof and name in profile(prof) and not name.startswith("_"):
        return profile(prof)[name]
    return MAP["events"].get(name, name)


def event_for_mixkit(path):
    """a Mixkit file path like 'whoosh/whoosh-quick-air-04.wav' -> event name"""
    stem = os.path.splitext(os.path.basename(path))[0]
    for k, ev in MAP["mixkit"]["by_name"].items():
        if k in stem:
            return ev
    cat = os.path.basename(os.path.dirname(path)) or stem.split("-")[0]
    return MAP["mixkit"]["by_category"].get(cat, MAP["mixkit"]["by_category"].get(stem.split("-")[0]))


def entries(tag):
    p = f"{LIB}/index.json"
    return json.load(open(p))["tags"].get(tag, []) if os.path.exists(p) else []


def resolve(name, n=1, prof=None):
    """name = event or tag; n = variant 1..3 (wraps). Builds a procedural tag first if the library lacks it."""
    tag = tag_for(name, prof)
    if not entries(tag):
        if TAGS.get(tag, {}).get("engine") != "procedural":
            raise SystemExit(f"no library sounds for '{tag}' (from '{name}') and no procedural recipe in catalog.py; "
                             f"pick an existing tag (soundkit.py list) or map the event in event_map.json")
        subprocess.run([sys.executable, f"{HERE}/soundkit.py", "build", "--tags", tag], check=True, capture_output=True)
    es = entries(tag)
    if not es:
        raise SystemExit(f"no sounds for '{name}' (tag '{tag}')")
    e = es[(int(n) - 1) % len(es)]
    return dict(tag=tag, file=e["file"], path=f"{LIB}/{e['file']}", peak_time=e["peak_time"], duration=e["duration"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("level")
    p.add_argument("--voice-lufs", type=float)
    p = sub.add_parser("resolve")
    p.add_argument("name")
    p.add_argument("--n", type=int, default=1)
    p.add_argument("--profile", help="sound family from event_map.json profiles, e.g. musical")
    a = ap.parse_args()
    if a.cmd == "level":
        print(json.dumps(dict(gain_db=round(gain_db(a.voice_lufs), 2), gain=round(gain(a.voice_lufs), 4), ref_voice_lufs=REF_VOICE_LUFS,
                              voice_lufs=a.voice_lufs)))
    else:
        print(json.dumps(resolve(a.name, a.n, a.profile)))


if __name__ == "__main__":
    main()
