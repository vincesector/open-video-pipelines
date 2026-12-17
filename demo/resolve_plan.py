#!/usr/bin/env python3
"""Resolve demo/plan.json (word anchors) into the project's remotion/plan.json (frames).

    resolve_plan.py <demo plan.json> <project dir>

The committed plan names words, never frames, so it survives a cut that lands a few frames
differently on another machine. "word@hint" (or "word|other spelling@hint") resolves to the occurrence of that phrase in
remotion/public/words.json nearest the hint (seconds in the cut): "at"/"from" take the word's
START, "until"/"to" its END. Every event must carry a reason and word anchors for entry and exit.

Event types: punch, headroom (the picture slides down and the band above the head is filled with the
picture's own backdrop; "at": 0 opens the clip that way, "from" names the word the move starts on), bigWord
(gets its own roto window; one that lands with a headroom move rides in and out on that move's frames), fx (an in-scene graphic: "words" maps a prop key to a
word START frame, "pad" widens the window, "behind" fx get a roto window), scene (a full-screen graphic, same
"words" and "sfx" keys) and endcard (a closing scene placed after a word). "sfx" maps the same keys, plus
"_in" and "_out", to sound-kit events; add_sfx.py places them.

Writes remotion/plan.json, sfx_map.json and anims/ for add_sfx.py, and prints the plan table plus
the plan-format checks (roto budget, bigWord and behind fx inside roto, punch spacing, nothing behind a scene,
dead air). Exits non-zero when a check fails.
"""
import json
import subprocess
import sys
from pathlib import Path

FPS = 30
MIN_HOLD, MAX_HOLD = 18, 150
MIN_LANDING_GAP = 90          # house rule: landings at least 3 s apart
RELEASE = {"micro": 12, "standard": 12, "hard": 10, "sustain": 18}   # mirrors lib/punchIn.ts out frames
ROTO_PAD = 2                  # frames of matte before the hero enters and after it leaves
HERO_IN, HERO_OUT = 9, 12     # frames the template's hero word takes to arrive and to leave (BigWordBehind)
ROOM_IN, ROOM_OUT = 14, 18    # the same for a headroom move (lib/plan.ts)
FX_ROTO_PAD = 2               # the same margin around a behind fx
FRONT_FX_INTO_SCENE = 30      # a front fx may run this far into a scene (the scene fade covers it)


def main():
    src, proj = Path(sys.argv[1]), Path(sys.argv[2])
    sys.path.insert(0, str(proj / "scripts"))
    import plan_common   # same word lookup the vertical plans use

    def anchor(a):
        # "a|b@hint": the first spelling the transcript has. Speech models differ on numbers
        # ("a thousand" from one, "1,000" from another), and the plan must resolve on either.
        text, _, hint = a.partition("@")
        have = {plan_common.norm(w["text"]) for w in ws}
        alts = [t for t in text.split("|") if all(plan_common.norm(x) in have for x in t.split())]
        return f"{(alts or text.split('|'))[0]}@{hint}"
    start_frame = lambda ws, a: plan_common.start_frame(ws, anchor(a))
    end_frame = lambda ws, a: plan_common.end_frame(ws, anchor(a))

    demo = json.loads(src.read_text())
    ws = json.loads((proj / "remotion/public/words.json").read_text())
    n = int(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries",
                            "stream=nb_read_frames", "-of", "csv=p=0", str(proj / "remotion/public/raw.mp4")],
                           capture_output=True, text=True, check=True).stdout.strip().rstrip(","))
    raw_n = n   # frames of the source; the end card extends the timeline past it, the matte and the source do not
    word = lambda a: a.split("@")[0]
    fails, rows, events, hero_evs = [], [], [], []

    for e in demo["events"]:
        e = dict(e)
        if e["type"] == "endcard":
            continue
        if e["type"] == "headroom":
            # "at": 0 opens the clip with the headroom already there; otherwise the move lands on a word
            if not e.get("reason") or not isinstance(e.get("until"), str) or not (e.get("at") == 0 or isinstance(e.get("at"), str)):
                fails.append("headroom: needs a reason, 'at' (a word anchor, or 0 for the first frame) and an 'until' word anchor")
                continue
            s = 0 if e["at"] == 0 else start_frame(ws, e["at"])
            t = end_frame(ws, e["until"]) + e.get("pad", 0)
            ev = {"type": "headroom", "at": s, "hold": t - s, "shift": e["shift"],
                  **{k: e[k] for k in ("trim", "band", "blur", "outFrames") if k in e}, "reason": e["reason"]}
            if isinstance(e.get("from"), str):   # the move starts on this word and completes on "at"
                ev["inFrames"] = max(1, s - start_frame(ws, e["from"]))
            events.append(ev)
            rows.append((s - (0 if s == 0 else ev.get("inFrames", ROOM_IN)), t + ev.get("outFrames", ROOM_OUT), f"HEADROOM {e['shift']}",
                         f"{'open from frame 0' if s == 0 else 'starts on ' + repr(word(e.get('from', e['at']))) + ', lands on ' + repr(word(e['at']))}, releases after {word(e['until'])!r}, because {e['reason']}"))
            continue
        ins = [k for k in ("at", "from") if k in e]
        outs = [k for k in ("until", "to") if k in e]
        if not e.get("reason") or not ins or not outs or any(not isinstance(e[k], str) for k in ins + outs):
            fails.append(f"{e['type']}: needs a reason and word anchors for entry and exit")
            continue
        a, b = e[ins[0]], e[outs[0]]
        s, t = start_frame(ws, a), end_frame(ws, b)
        reason = e["reason"]
        if e["type"] == "punch":
            preset = e.get("preset", "standard")
            hold = min(MAX_HOLD, max(MIN_HOLD, t - s))
            events.append({"type": "punch", "at": s, "hold": hold, "preset": preset, "reason": reason})
            rows.append((s, s + hold + RELEASE[preset], f"PUNCH {preset}", f"lands on {word(a)!r}, releases after {word(b)!r}, because {reason}"))
        elif e["type"] == "bigWord":
            lines = e["lines"]
            ev = {"type": "bigWord", "at": s, "hold": max(MIN_HOLD, t - s), "lines": lines, "text": " ".join(lines),
                  "face": e.get("face", "anton"), "size": e["size"], "y": e["y"],
                  **{k: e[k] for k in ("width", "outline", "vignette") if k in e}, "reason": reason}
            events.append(ev)
            hero_evs.append(ev)
            rows.append((s, t + 12, f"BIGWORD {ev['text']}", f"lands on {word(a)!r}, leaves after {word(b)!r}, because {reason}"))
        elif e["type"] in ("fx", "scene"):
            pad = e.get("pad", [0, 0] if e["type"] == "fx" else [6, 6])
            pad = pad if isinstance(pad, list) else [pad, pad]
            ev = {"type": e["type"], "from": max(0, s - pad[0]), "to": min(raw_n - 1, t + pad[1]), "comp": e["comp"]}
            if e["type"] == "fx":
                if e.get("layer") not in ("behind", "front"):
                    fails.append(f"fx {e['comp']}: layer must be 'behind' or 'front'")
                ev["layer"] = e.get("layer", "front")
            else:
                ev.update(transition=e.get("transition", "fadeblur"), transitionFrames=e.get("transitionFrames", 10))
            ev["props"] = {**e.get("props", {}), **{k: start_frame(ws, w) for k, w in e.get("words", {}).items()}}
            if e.get("sfx"):
                ev["sfx"] = e["sfx"]
            ev["reason"] = reason
            events.append(ev)
            if e["type"] == "fx" and ev["layer"] == "behind":
                events.append({"type": "roto", "from": max(0, ev["from"] - FX_ROTO_PAD), "to": min(raw_n - 1, ev["to"] + FX_ROTO_PAD),
                               "reason": f"matte for the behind graphic {ev['comp']}"})
            rows.append((ev["from"], ev["to"], f"{ev['type'].upper()} {ev['comp']} {ev.get('layer', ev.get('transition'))}",
                         f"from {word(a)!r} to {word(b)!r}, because {reason}"))
        else:
            fails.append(f"{e['type']}: not used by this demo resolver")

    for e in demo["events"]:
        if e["type"] != "endcard":
            continue
        if not e.get("reason") or not isinstance(e.get("after"), str):
            fails.append("endcard: needs a reason and an 'after' word anchor")
            continue
        s0 = end_frame(ws, e["after"]) + e.get("gap", 6)
        ev = {"type": "scene", "from": s0, "to": s0 + e["frames"] - 1, "comp": "endcard", "transition": "fadeblur",
              "transitionFrames": e.get("transitionFrames", 10), "props": {}, "reason": e["reason"]}
        if e.get("sfx"):
            ev["sfx"] = e["sfx"]
        events.append(ev)
        n = max(n, ev["to"] + 1)
        rows.append((ev["from"], ev["to"], "ENDCARD fadeblur", f"after {word(e['after'])!r}, because {e['reason']}"))

    # A hero word that lands with a headroom move rides that move: it arrives and leaves on the move's frames,
    # so the opened band is never empty. Either way it is gone (its exit finished) before the next front graphic
    # starts, so "waste" is never on screen twice. Then each hero gets its roto window.
    for h in hero_evs:
        room = next((x for x in events if x["type"] == "headroom" and x["at"] == h["at"]), None)
        fin, fout = (room.get("inFrames", ROOM_IN), room.get("outFrames", ROOM_OUT)) if room else (HERO_IN, HERO_OUT)
        if room:
            h.update(hold=room["hold"], inFrames=fin, outFrames=fout)
        nxt = [x["from"] for x in events if x["type"] == "fx" and x["layer"] == "front" and x["from"] > h["at"]]
        if nxt:
            h["hold"] = max(MIN_HOLD, min(h["hold"], min(nxt) - fout - h["at"]))
            if room:
                room["hold"] = h["hold"]
        h["_span"] = (h["at"] - fin, h["at"] + h["hold"] + fout)
        events.append({"type": "roto", "from": max(0, h["_span"][0] - ROTO_PAD), "to": min(raw_n - 1, h["_span"][1] + ROTO_PAD),
                       "reason": f"matte for the hero word {h['text']!r}"})
        rows = [(h["_span"] + (what, why)) if (a == h["at"] and what.startswith("BIGWORD")) else (a, b, what, why)
                for a, b, what, why in rows]

    # one roto window per overlapping group, so the matte is cut once
    rot = sorted((e for e in events if e["type"] == "roto"), key=lambda e: e["from"])
    merged = []
    for r in rot:
        if merged and r["from"] <= merged[-1]["to"]:
            merged[-1]["to"] = max(merged[-1]["to"], r["to"])
            merged[-1]["reason"] += "; " + r["reason"]
        else:
            merged.append(dict(r))
    events = [e for e in events if e["type"] != "roto"] + merged

    punches = sorted((e for e in events if e["type"] == "punch"), key=lambda e: e["at"])
    scenes = [e for e in events if e["type"] == "scene"]
    content = [e for e in scenes if e["comp"] != "endcard"]
    fxs = [e for e in events if e["type"] == "fx"]
    rotos = [e for e in events if e["type"] == "roto"]
    heroes = [e for e in events if e["type"] == "bigWord"]
    rooms = [e for e in events if e["type"] == "headroom"]
    for p, q in zip(punches, punches[1:]):
        if q["at"] - p["at"] < MIN_LANDING_GAP:
            fails.append(f"punch landings {p['at']} and {q['at']} are {(q['at'] - p['at']) / FPS:.1f} s apart (min 3 s)")
    span = lambda e: (e.get("at", e.get("from")), e.get("to", e.get("at", 0) + e.get("hold", 0)))
    for sc in content:
        for e in punches + heroes + rotos + rooms + [x for x in fxs if x["layer"] == "behind"]:
            x0, x1 = span(e)
            if x0 <= sc["to"] and x1 >= sc["from"]:
                fails.append(f"{e['type']} at {x0} overlaps the scene {sc['comp']} {sc['from']}-{sc['to']}")
    for sc in scenes:
        for x in (x for x in fxs if x["layer"] == "front"):
            over = min(x["to"], sc["to"]) - max(x["from"], sc["from"]) + 1
            if over > FRONT_FX_INTO_SCENE:
                fails.append(f"front fx {x['comp']} {x['from']}-{x['to']} runs {over} frames into the scene {sc['comp']} (max {FRONT_FX_INTO_SCENE})")
    for h in heroes:
        if not any(r["from"] <= h["_span"][0] and h["_span"][1] <= r["to"] for r in rotos):
            fails.append(f"bigWord at {h['at']} is not inside a roto window")
    for x in (x for x in fxs if x["layer"] == "behind"):
        if not any(r["from"] <= x["from"] and x["to"] <= r["to"] for r in rotos):
            fails.append(f"behind fx {x['comp']} {x['from']}-{x['to']} is not inside a roto window")
    roto_s = sum(r["to"] - r["from"] for r in rotos) / FPS
    if roto_s > 15:
        fails.append(f"roto budget {roto_s:.1f} s is over 15 s")
    if len(heroes) > 1 or len(content) > 2:
        fails.append("at most one hero word and two content scenes in this demo")
    marks = sorted([0, n] + [x for r in rows for x in r[:2]])
    longest = max(b - a for a, b in zip(marks, marks[1:])) / FPS

    plan = {"source": "raw.mp4", "fps": FPS, "width": demo["width"], "height": demo["height"], "durationInFrames": n,
            "zoomHeadroom": demo.get("zoomHeadroom", 1.0), "cuts": [], "cutDir": "cut",
            "captions": {"pairing": "brand", "trackedUntil": 0, "position": demo.get("captions", {}).get("position"),
                         "silence": [{"from": s["from"], "to": s["to"]} for s in content] if demo.get("silenceCaptionsInScenes") else []},
            "events": sorted(({k: v for k, v in e.items() if not k.startswith("_")} for e in events), key=lambda e: e.get("at", e.get("from")))}
    if plan["captions"]["position"] is None:
        del plan["captions"]["position"]
    if "defocus" in demo:
        plan["defocus"] = demo["defocus"]
    if "finish" in demo:
        plan["finish"] = demo["finish"]
    (proj / "remotion/plan.json").write_text(json.dumps(plan, indent=2))
    (proj / "sfx_map.json").write_text(json.dumps(demo["sfx"], indent=2))
    for aid, cues in demo.get("sfx_cues", {}).items():
        (proj / "anims" / aid).mkdir(parents=True, exist_ok=True)
        (proj / "anims" / aid / "anim.json").write_text(json.dumps({"cues": cues}))

    print(f"  {'time':>13}  {'effect':<30} why")
    for a, b, what, why in sorted(rows):
        print(f"  {a / FPS:5.1f}-{b / FPS:5.1f} s  {what:<30} {why}")
    counts = {k: sum(1 for e in events if e["type"] == k) for k in ("punch", "headroom", "bigWord", "fx", "scene", "roto")}
    behind = sum(1 for x in fxs if x["layer"] == "behind")
    per30 = lambda c: c / (n / FPS) * 30
    roto_lens = ", ".join("%.1f s" % ((r["to"] - r["from"]) / FPS) for r in rotos)
    print(f"  counts: punch {counts['punch']}, headroom {counts['headroom']}, bigWord {counts['bigWord']}, fx {counts['fx']} ({behind} behind, {len(fxs) - behind} front), "
          f"roto {counts['roto']} ({roto_lens}), "
          f"scene {len(content)} + {len(scenes) - len(content)} end card")
    print(f"  density per 30 s: punch {per30(counts['punch']):.1f}, fx {per30(counts['fx']):.1f}, scene {per30(len(content)):.1f}, roto {per30(roto_s):.1f} s")
    print(f"  roto {roto_s:.1f} s of {n / FPS:.1f} s | longest stretch without an event {longest:.1f} s | frames {n}")
    if longest > 12:
        print(f"  note: a {longest:.1f} s stretch has no event (dead-air guide is 12 s)")
    if fails:
        sys.exit("plan check FAILED:\n  " + "\n  ".join(fails))
    print("  plan checks PASS")


if __name__ == "__main__":
    main()
