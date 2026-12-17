#!/usr/bin/env python3
"""Place sound effects into plan.json from a sound-design map. Run AFTER build_plan.py (which rewrites plan.json).

    add_sfx.py <project> <sfx_map.json> <anims_dir> [--voice-lufs L]

Every edit ships with SFX, and generic cues on a piece to camera read as cheap, so every sound here
is tied to something that visibly happens: the transition into and out of each full-screen animation, the hero word landing, hard
punches, and the named beats inside each animation (its anim.json cues, which are word-synced).

Sounds come from the house sound kit (scripts/audio/soundkit): the map names EVENTS (hero_word, card_in, click, ...)
and event_map.json decides the tag. Each file fires at beat - peak_time (from the kit index) so its transient is on
the beat; files are copied into remotion/public/sfx/kit/. Level is the kit default (event_map.json sfx_gain_db,
-22 dB at a -14 LUFS voice), scaled to the loudness of the project's own voice track so SFX sit the same distance
under any voice; an entry may be [event, dB offset]. Loose .wav files remain a fallback only (--mixkit-library DIR): an entry
["whoosh/x.wav", volume] still works. Mix onto an existing render with mix_sfx.py.

sfx_map.json: {"transition_in": "scene_in", "transition_out": "scene_out", "hero": "hero_word", "hard_punch": "hard_punch",
               "anims": {"<anim id>": {"<cue>": "card_in", "_local": true, "_local_taps": [s, ...], "_tap": "click"}}}
(all but "anims" optional; the values shown are the defaults)
"""
import argparse, json, os, re, shutil, subprocess, sys, wave
import numpy as np

def _repo_root():
    """Repo root from $VIDEO_PIPELINES, a .vp_root file next to the project, or this file's own repo."""
    cands = [os.environ.get("VIDEO_PIPELINES")]
    here = os.path.dirname(os.path.abspath(__file__))
    for marker in (os.path.join(os.getcwd(), ".vp_root"), os.path.join(here, "..", ".vp_root")):
        if os.path.isfile(marker):
            cands.append(open(marker).read().strip())
    cands += [os.path.join(here, *[".."] * n) for n in range(1, 5)]
    for c in cands:
        if c and os.path.isfile(os.path.join(c, "scripts", "audio", "soundkit", "kit.py")):
            return os.path.abspath(c)
    sys.exit("add_sfx: cannot find the repo (set VIDEO_PIPELINES to its root)")


KIT_DIR = os.path.join(_repo_root(), "scripts", "audio", "soundkit")
sys.path.insert(0, KIT_DIR)
import kit  # noqa: E402

FPS = 30
LEAD = 3  # animation visuals land 2-4 frames before their word


def peak_s(path):
    w = wave.open(path)
    sr, ch = w.getframerate(), w.getnchannels()
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)
    if ch > 1:
        x = x.reshape(-1, ch).mean(1)
    hop = sr // 100
    n = len(x) // hop
    return int(np.argmax(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1)))) / 100


def voice_lufs(path):
    r = subprocess.run(["ffmpeg", "-nostats", "-i", path, "-vn", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.search(r"I:\s+(-?[\d.]+) LUFS", r[r.rfind("Summary"):])
    return float(m.group(1)) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project"); ap.add_argument("sfx_map"); ap.add_argument("anims_dir")
    ap.add_argument("--voice-lufs", type=float, help="integrated LUFS of the voice bed; measured from the plan's source when omitted")
    ap.add_argument("--mixkit-library", default=None, help="folder of loose .wav files, fallback only")
    a = ap.parse_args()
    m = json.load(open(a.sfx_map))
    plans = [p for p in (f"{a.project}/remotion/plan.json", f"{a.project}/remotion/plan_vertical.json") if os.path.exists(p)]
    plan = json.load(open(plans[0]))
    events = [e for e in plan["events"] if e["type"] != "sfx"]
    lufs = a.voice_lufs if a.voice_lufs is not None else voice_lufs(f"{a.project}/remotion/public/{plan['source']}")
    base = kit.gain(lufs)
    print(f"voice bed {lufs} LUFS -> SFX gain {kit.gain_db(lufs):.1f} dB ({base:.4f} linear)")
    peaks, used, out = {}, {}, []

    def add(frame_on_beat, spec, reason):
        if isinstance(spec, list) and spec[0].endswith(".wav"):   # loose-wav fallback: [file, linear volume]
            rel, vol = spec
            if not a.mixkit_library:
                sys.exit("add_sfx: a loose .wav entry needs --mixkit-library DIR")
            if rel not in peaks:
                peaks[rel] = peak_s(f"{a.mixkit_library}/{rel}")
                os.makedirs(os.path.dirname(f"{a.project}/remotion/public/sfx/{rel}"), exist_ok=True)
                shutil.copy(f"{a.mixkit_library}/{rel}", f"{a.project}/remotion/public/sfx/{rel}")
            src, pk = f"sfx/{rel}", peaks[rel]
        else:
            name, off = (spec, 0.0) if isinstance(spec, str) else spec
            tag = kit.tag_for(name)
            used[tag] = used.get(tag, 0) + 1   # round-robin the three variants so repeats do not machine-gun
            r = kit.resolve(name, used[tag])
            dst = f"{a.project}/remotion/public/sfx/kit/{r['file']}"
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy(r["path"], dst)
            src, pk, vol = f"sfx/kit/{r['file']}", r["peak_time"], round(base * 10 ** (off / 20), 5)
        at = max(0, frame_on_beat - round(pk * FPS))
        out.append({"type": "sfx", "at": at, "src": src, "volume": vol, "reason": reason, "_beat": frame_on_beat})

    def per_event(e, defaults):
        # An event's own "sfx": {key: sound} fires `sound` at props[key] - LEAD. "_in" / "_out" replace the
        # edge sounds (at from + 4 and to - 4); null silences that edge. `defaults` are the sounds used
        # when the event does not name one.
        own = e.get("sfx") or {}
        label = e.get("comp") or e["type"]
        for key, frame in (("_in", e["from"] + 4), ("_out", e["to"] - 4)):
            sound = own[key] if key in own else defaults.get(key)
            if sound:
                add(frame, sound, f"{label} {key[1:]}")
        for key, sound in own.items():
            if key.startswith("_") or not sound:
                continue
            if key not in (e.get("props") or {}):
                sys.exit(f"add_sfx: {label} names sfx key {key!r} but has no such prop")
            add(e["props"][key] - LEAD, sound, f"{label} {key}")

    for e in events:
        if e["type"] == "fx":
            per_event(e, {})
        elif e["type"] == "scene":
            per_event(e, {"_in": m.get("transition_in", "scene_in"), "_out": m.get("transition_out", "scene_out")})
            aid = os.path.splitext(os.path.basename((e.get("props") or {}).get("src") or ""))[0]
            spec = m["anims"].get(aid, {})
            local = spec.get("_local", False)
            cues = json.load(open(f"{a.anims_dir}/{aid}/anim.json")).get("cues", {}) if spec else {}
            for name, s in spec.items():
                if name.startswith("_") or name not in cues:
                    continue
                t = cues[name] + (e["from"] / FPS if local else 0)
                add(round(t * FPS) - LEAD, s, f"{aid} {name}")
            for t in spec.get("_local_taps", []):
                add(e["from"] + round(t * FPS), spec["_tap"], f"{aid} tap")
        elif e["type"] == "bigWord":
            add(e["at"], m.get("hero", "hero_word"), f"hero lands: {e.get('text')}")
        elif e["type"] == "punch" and e.get("preset") == "hard":
            add(e["at"], m.get("hard_punch", "hard_punch"), "hard punch")

    out.sort(key=lambda s: s["_beat"])
    kept = []
    for s in out:  # two sounds on the same beat read as one mistake
        if kept and s["_beat"] - kept[-1]["_beat"] < 3 and not s["reason"].endswith("tap"):
            continue
        kept.append(s)
    for s in kept:
        s.pop("_beat")
    for p in plans:
        d = json.load(open(p))
        d["events"] = [e for e in d["events"] if e["type"] != "sfx"] + kept
        json.dump(d, open(p, "w"), indent=2, ensure_ascii=False)
    print(f"{len(kept)} sfx placed ({len(out) - len(kept)} dropped as same-beat duplicates)")


if __name__ == "__main__":
    main()
