"""Plan writer: every timing in the plan is resolved from words.json BY TEXT, never typed frames.

    from plan_common import load, write
    ws, n = load(project)
    write(project, ws, n, beats, hero, rotos, events, accent, emphasis, motion_note)

beats: (land, preset, until, reason)
    land  = "word@hint seconds": the punch lands on the START of that word occurrence
    until = "word@hint": the hold runs to the END of that word (the end of the thought,
            the pause, or the word before a de-escalation), then the preset's release
            plays. House rule: a punch-out is a transcript decision, never
            a countdown. An int is accepted only for the hero micro (hold in frames).
    Every landing must be >= 91 frames after the previous release END or the script refuses.
hero:  {"land": "word@hint", "hold": frames, "lines": [...], "size", "y", "reason", "roto": (before, after) frames,
        "color": "auto" (default) | "#rrggbb"}
        "auto" picks the brand text or base colour with the higher WCAG contrast against the mean colour
        of the source frame behind the word's box at the landing; if neither reaches 4.5:1 the plan also
        gets "shadow": true (the template's soft text shadow). The renderer only reads the result.
rotos: extra roto windows [("word@hint", "word@hint", reason)] (from = start, to = end)
events: extra plan events (scatter, logo, scene) whose "at"/"from" ("word@hint") resolve to
        a word START and "until"/"to" ("word@hint") to a word END; scatter gets hold = to - at.
"""
import json, re, shutil, subprocess, sys
from _vp import vp_platform
FPS = 30
PRESET = {"micro": (8, 12), "standard": (8, 12), "hard": (6, 10), "sustain": (14, 18)}  # mirrors lib/punchIn.ts
MIN_HOLD, MAX_HOLD, MIN_GAP = 18, 150, 91

def norm(s): return re.sub(r"[^\w]", "", s.lower())

def load(project):
    ws = json.load(open(f"{project}/remotion/public/words.json"))
    n = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=nb_frames", "-of", "csv=p=0",
                            f"{project}/remotion/public/raw.mp4"], capture_output=True, text=True).stdout.strip().rstrip(","))
    return ws, n

def find(ws, anchor):
    text, _, hint = anchor.partition("@"); hint = float(hint) if hint else 0.0
    toks = [norm(t) for t in text.split()]
    c = [i for i in range(len(ws) - len(toks) + 1) if [norm(w["text"]) for w in ws[i:i + len(toks)]] == toks]
    if not c: sys.exit(f"plan: phrase not found in words.json: {text!r}")
    i = min(c, key=lambda i: abs(ws[i]["startMs"] / 1000 - hint))
    return ws[i], ws[i + len(toks) - 1]

def start_frame(ws, anchor): return round(find(ws, anchor)[0]["startMs"] / 1000 * FPS)
def end_frame(ws, anchor): return round(find(ws, anchor)[1]["endMs"] / 1000 * FPS)

def resolve(ws, ev):
    ev = dict(ev)
    for k in ("at", "from"):
        if isinstance(ev.get(k), str): ev[k] = start_frame(ws, ev[k])
    for k in ("to", "until"):
        if isinstance(ev.get(k), str): ev[k] = end_frame(ws, ev[k])
    if ev["type"] == "scatter" and "until" in ev:
        ev["hold"] = max(1, ev.pop("until") - ev["at"])
    return ev

HERO_MIN_CONTRAST = 4.5
HERO_DEFAULTS = {"text": "#F3F5F8", "base": "#0B0E12"}
# bigWord layout per frame shape, mirrors remotion/src/lib/layouts.ts: (size, widthLimit, y)
HERO_BOX = {"wide": (0.82, 0.94, 0.0), "tall": (0.55, 0.84, -0.26)}

def _lum(rgb):
    c = [v / 255 for v in rgb]
    c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

def contrast(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)

def _hex(h): h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def hero_color(project, hero, at, width, height):
    """Resolve the hero word colour. Returns (hex colour, needs_shadow, measured contrast or None)."""
    colors = dict(HERO_DEFAULTS)
    try: colors.update({k: v for k, v in json.load(open(f"{project}/remotion/brand.json")).get("colors", {}).items() if v})
    except (OSError, ValueError): pass
    want = hero.get("color", "auto")
    if want != "auto": return want, False, None
    size, limit, y = HERO_BOX["tall" if height > width else "wide"]
    size, y = hero.get("size", size), hero.get("y", y)
    # box = widest the word may be (widthLimit) by the stack height, centred, nudged by y: a conservative bound
    x0, w, h = (1 - limit) / 2, limit, size
    y0 = min(max(0.5 + y - h / 2, 0), 1 - h)
    vf = f"crop=iw*{w:.4f}:ih*{h:.4f}:iw*{x0:.4f}:ih*{y0:.4f},scale=1:1:flags=area"
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{at / FPS:.3f}", "-i", f"{project}/remotion/public/raw.mp4", "-frames:v", "1",
                          "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    if len(raw) < 3: return colors["text"], False, None
    bg = tuple(raw[:3])
    best = max(("text", "base"), key=lambda k: contrast(_hex(colors[k]), bg))
    cr = contrast(_hex(colors[best]), bg)
    return colors[best], cr < HERO_MIN_CONTRAST, cr

def write(project, ws, nframes, beats, hero, rotos, events, accent, emphasis, motion_note):
    punches, prev_release, ok = [], -10 ** 6, True
    for land, preset, until, reason in beats:
        at = start_frame(ws, land)
        if isinstance(until, int):
            hold, rel = until, f"held {until} frames (hero)"
        else:
            hold = min(MAX_HOLD, max(MIN_HOLD, end_frame(ws, until) - at)); rel = f"releases after {until.split('@')[0]!r}"
        gap = at - prev_release; ok &= gap >= MIN_GAP
        print(f"{at:5d} {at / FPS:6.2f}s {preset:8s} hold {hold:3d}  lands on {land.split('@')[0]!r}, {rel}{'' if gap >= MIN_GAP else '  <-- ' + str(gap) + ' after previous release'}")
        punches.append({"type": "punch", "at": at, "hold": hold, "preset": preset, "reason": f"{reason}; {rel}"})
        prev_release = at + hold + PRESET[preset][1]
    hero_at = start_frame(ws, hero["land"])
    roto_events = [{"type": "roto", "from": max(0, hero_at + hero["roto"][0]), "to": min(nframes, hero_at + hero["roto"][1]), "reason": hero["roto_reason"]}]
    for a, b, reason in rotos:
        roto_events.append({"type": "roto", "from": start_frame(ws, a) - 6, "to": end_frame(ws, b) + 6, "reason": reason})
    big = {"type": "bigWord", "at": hero_at, "hold": hero["hold"], "lines": hero["lines"], "text": " ".join(hero["lines"]), "face": "anton",
           "size": hero["size"], "y": hero["y"], "reason": hero["reason"]}
    big["color"], shadow, cr = hero_color(project, hero, hero_at, 1080, 1920)
    if shadow: big["shadow"] = True
    print(f"hero colour {big['color']}" + (f", contrast {cr:.1f}:1" if cr else "") + (", below 4.5:1 so the soft shadow is on" if shadow else ""))
    for e in events:  # every effect enters AND leaves on a spoken word, with a reason 
        ins, outs = [k for k in ("at", "from") if k in e], [k for k in ("to", "until") if k in e]
        bad = [k for k in ins + outs if not isinstance(e[k], str)]
        if not e.get("reason") or not ins or not outs or bad:
            ok = False; print(f"  <-- {e['type']} needs a reason and word anchors for entry and exit, got {ins + outs} typed {bad}")
    extra = [resolve(ws, e) for e in events]
    for e in extra:  # a scene window may not contain a punch landing
        if e["type"] == "scene":
            inside = [p["at"] for p in punches if e["from"] <= p["at"] <= e["to"]]
            if inside: ok = False; print(f"  <-- punch landings inside the scene window {e['from']}-{e['to']}: {inside}")
    plan = {"source": "raw.mp4", "fps": FPS, "width": 1080, "height": 1920, "durationInFrames": nframes, "zoomHeadroom": 1.0,
            "lens": "85mm", "cuts": [], "cutDir": "cut",
            "defocus": {"hero": 6, "scatter": [3, 11]},
            "captions": {"pairing": "brand", "trackedUntil": 0, "accent": accent},
            "_motion": motion_note,
            "events": roto_events + [big] + extra + punches}
    for p in ("plan.json", "plan_vertical.json"): json.dump(plan, open(f"{project}/remotion/{p}", "w"), indent=2)
    roto_s = sum(r["to"] - r["from"] for r in roto_events) / FPS
    print(f"hero at {hero_at} | roto {roto_s:.1f}s in {len(roto_events)} windows | punches {len(punches)} | extra events {[e['type'] for e in extra]} | spacing ok: {ok} | frames {nframes}")
    cmd = [vp_platform.PYTHON, f"{project}/scripts/build_cues.py", f"{project}/remotion/public/words.json", "--fps", "30", "-o", f"{project}/remotion/public/captions.json"]
    for e in emphasis: cmd += ["--emphasis", e]
    print(subprocess.run(cmd, capture_output=True, text=True).stdout.strip())
    shutil.copy(f"{project}/remotion/public/captions.json", f"{project}/remotion/public/vert_captions.json")
    shutil.copy(f"{project}/remotion/public/track.json", f"{project}/remotion/public/vert_track.json")
    if not ok: sys.exit("plan: spacing or scene violation, fix the beats")
