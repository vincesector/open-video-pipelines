#!/usr/bin/env bash
# demo/run.sh: the whole pipeline on a public-domain sample clip, one command, no questions.
#
#   fetch -> autocut (sync fix, silences, flubs) -> dynamic-edit scaffold -> 9:16 crop, head track ->
#   graphics (in-scene fx, two full-screen scenes, end card) -> plan -> captions -> SFX -> matte, render ->
#   QA gates -> sound audit -> export
#
# Output (1080x1920): demo/out/demo.mp4, demo/out/sheet.jpg (1 fps), demo/out/transitions/*.jpg (5 fps around
# every scene edge, fx entry and exit and headroom move), demo/out/stills/ (frame 0, every landing, last frame),
# demo/out/qa.txt (every gate, with its number). Working files: demo/work/. Both are gitignored.
#
# Needs ./install.sh to have run (models, the sync venv, the RVM checkout). Uses the HOUSE style on
# purpose: your own config is ignored here (VIDEO_PIPELINES_CONFIG points at a config that only names a
# neutral wordmark, so the scenes and the end card have one).
# The skills stop for approval before rendering; this demo approves autocut's plan and demo/plan.json
# as they are, because both were reviewed when the demo was made.
set -euo pipefail
DEMO=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$DEMO/.." && pwd)
WORK="$DEMO/work"
OUT="$DEMO/out"
AC="$WORK/autocut"
P="$WORK/project"
FPS=30
T0=$SECONDS
step() { printf '\n[%3ds] == %s\n' "$((SECONDS - T0))" "$*"; }
die() { echo "demo: FAIL: $*" >&2; exit 1; }
GATES=()
gate() { GATES+=("$1"); echo "  gate: $1"; }

mkdir -p "$WORK"
echo '{"brand":{"name":"open-video-pipelines"}}' > "$WORK/config.json"
export VIDEO_PIPELINES_CONFIG="$WORK/config.json"
export VIDEO_PIPELINES="$REPO"

step "0/9 tools"
for bin in python3 ffmpeg ffprobe uv node curl shasum; do command -v "$bin" >/dev/null || die "$bin not found (see README, Requirements)"; done
if command -v pnpm >/dev/null; then PNPM=(pnpm); elif command -v corepack >/dev/null; then PNPM=(corepack pnpm); else die "pnpm not found (corepack enable)"; fi
VENVS=$(python3 "$REPO/scripts/lib/vp_config.py" --get paths.venvs)
SYNC_PY="$VENVS/venvs/sync/bin/python"
[ -x "$SYNC_PY" ] || die "the sync venv is missing ($SYNC_PY); run ./install.sh"
[ -f "$VENVS/rvm/RobustVideoMatting/model/__init__.py" ] || die "Robust Video Matting is not installed; run ./install.sh"
echo "  venvs: $VENVS"

step "1/9 sample"
"$DEMO/fetch_sample.sh"

step "2/9 autocut: plan (sync from the lips, transcript, silences, stumbles)"
# autocut caches each stage in its workdir and keys none of them on the input, so a re-trimmed sample starts clean
if [ -f "$AC/info.json" ] && [ "$WORK/sample.mp4" -nt "$AC/info.json" ]; then rm -rf "$AC"; fi
python3 "$REPO/scripts/autocut/autocut.py" "$WORK/sample.mp4" --workdir "$AC" --lang en
# Approval gate, demo edition: the plan applies its default cuts. Restart proposals are accepted only
# for a real flub; this clip has none, so none is accepted.
# One cut is added by hand, the way the skill has you edit plan.json at this gate: the 2.1 s pause between
# "fertilizer." and "That". autocut leaves it in because a breath in the middle splits it into two silences
# shorter than its 1 s floor. The cut starts 0.30 s after "fertilizer." ends and stops 0.30 s before "That"
# starts (whose onset the transcript puts about 0.15 s late), both inside measured silence, so about 0.4 s of
# pause is left, one breath; it is recorded as a reviewed content cut, and autocut then snaps both edges to the
# waveform as it does for any cut.
python3 - "$AC" <<'PY' || die "the pause before 'That' could not be cut (see above)"
import json, sys
from pathlib import Path
import array, math, wave
wd = Path(sys.argv[1])
plan = json.loads((wd / "plan.json").read_text())
vb = json.loads((wd / "verbatim.json").read_text()); words = vb["words"] if isinstance(vb, dict) else vb
norm = lambda x: "".join(ch for ch in x.lower() if ch.isalnum())
i = next(i for i in range(len(words) - 1) if norm(words[i]["word"]) == "fertilizer" and norm(words[i + 1]["word"]) == "that")
a, b = round(words[i]["end"] + 0.30, 3), round(words[i + 1]["start"] - 0.30, 3)
if b - a < 0.4:
    sys.exit(f"  the pause is only {words[i + 1]['start'] - words[i]['end']:.2f} s here: nothing to cut")
# both edges must sit in silence: the 50 ms around each no louder than 12 dB over the quietest 50 ms of the pause
with wave.open(str(wd / "audio.wav")) as w:
    sr, ch = w.getframerate(), w.getnchannels()
    w.setpos(int(words[i]["end"] * sr)); n = int((words[i + 1]["start"] - words[i]["end"]) * sr)
    x = array.array("h", w.readframes(n))[::ch]
hop = int(0.05 * sr)
db = [20 * math.log10(math.sqrt(sum(v * v for v in x[k:k + hop]) / hop) / 32768 + 1e-9) for k in range(0, len(x) - hop + 1, hop)]
at = lambda t: db[min(len(db) - 1, int((t - words[i]["end"]) / 0.05))]
floor = min(db)
print(f"  pause {words[i]['end']:.2f}-{words[i + 1]['start']:.2f} s: floor {floor:.0f} dB, cut {a:.2f}-{b:.2f} s ({b - a:.2f} s), edges at {at(a):.0f} and {at(b):.0f} dB")
if max(at(a), at(b)) > floor + 12:
    sys.exit("  a cut edge is not in silence")
dur = plan["_meta"]["raw_duration"]
plan["keep"] = [[0.0, a], [b, dur]]
plan["_meta"]["content_cuts"] = [{"from": a, "to": b, "reason": "pause, reviewed"}]
(wd / "plan.json").write_text(json.dumps(plan, indent=2))
PY
step "2/9 autocut: render and QA"
python3 "$REPO/scripts/autocut/autocut.py" "$WORK/sample.mp4" --render --workdir "$AC"
if awk '/^## Removed-span audit/{f=1;next} /^## /{f=0} f' "$AC/qa.md" | grep -q '^|.*FLAGGED'; then
  die "autocut removed-span audit has a FLAGGED row ($AC/qa.md)"
fi
gate "autocut removed-span audit: 0 FLAGGED"
read -r CF CD <<< "$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames:format=duration -of csv=p=0 "$AC/clean.mp4" | tr ',\n' '  ')"
python3 -c "import sys; f,d=int('$CF'),float('$CD'); r=f/d; print(f'  clean.mp4: {f} frames, {d:.2f} s, {r:.3f} fps'); sys.exit(abs(r-$FPS)>0.01)" \
  || die "clean.mp4 is not constant $FPS fps"
gate "clean.mp4 constant frame rate: $CF frames / ${CD}s"
grep -E "^- (Output duration|Planned duration|Longest internal silence)" "$AC/qa.md" | sed 's/^/  /'
echo "  verbatim of the cut ($AC/qa/verbatim_cut.txt):"; sed 's/^/    /' "$AC/qa/verbatim_cut.txt"

step "3/9 dynamic-edit: scaffold and preprocess"
rm -rf "$P"
"$REPO/skills/dynamic-edit/scripts/scaffold.sh" "$P"
# Python for detect_cuts and the matte: the matte venv install.sh builds, else one built here.
if [ -x "$VENVS/venvs/matte/bin/python" ]; then MATTE_VENV="$VENVS/venvs/matte"
else
  MATTE_VENV="$WORK/venv"
  if [ ! -x "$MATTE_VENV/bin/python" ]; then
    echo "  building the matte venv in $MATTE_VENV (requirements/matte.txt)"
    uv venv -q --python 3.11 "$MATTE_VENV"
    uv pip install -q --python "$MATTE_VENV/bin/python" -r "$REPO/requirements/matte.txt"
  fi
fi
ln -s "$MATTE_VENV" "$P/.venv"
PY="$P/.venv/bin/python"
# Vertical path: track the 16:9 cut, crop 9:16 on the median head x (4K source, so the crop is downscaled to
# 1080x1920, not upscaled), detect cuts, track the vertical file, caption words from the verbatim pass.
"$P/scripts/prep_vertical.sh" "$AC" "$P"
# The anchors name these words; a mis-heard one would be corrected in the transcript here, never in the render.
for w in "U.S." CAFOs nitrous ammonia; do
  python3 -c "import json,sys; sys.exit(0 if any(x['text'].strip(',.') == sys.argv[2].strip(',.') for x in json.load(open(sys.argv[1]))) else 1)" \
    "$P/remotion/public/words.json" "$w" || die "words.json has no '$w' (a mis-hearing: fix the transcript, not the plan)"
done
RAWV="$P/remotion/public/raw.mp4"
VSPEC=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$RAWV")
[ "$VSPEC" = "1080,1920,30/1" ] || die "raw.mp4 is not 1080x1920 at 30 fps: $VSPEC"
gate "raw.mp4 1080x1920 at 30 fps"
python3 - "$P/remotion/public" <<'PY'
import json, sys
d = sys.argv[1]
cuts = json.load(open(f"{d}/cuts.json")); t = json.load(open(f"{d}/track.json"))
n = len(cuts.get("cuts", cuts) if isinstance(cuts, dict) else cuts)
rate = t.get("detectionRate", 0)
print(f"  shot cuts: {n}, head detection rate: {rate:.3f}")
sys.exit(0 if rate >= 0.9 else 1)
PY
gate "head track detection rate >= 0.9"

step "4/9 graphics: in-scene fx, full-screen scenes, end card"
SC="$P/remotion/src/scenes"
mkdir -p "$SC/demo" "$P/remotion/public/demo"
cp "$DEMO/scene/"*.ts* "$SC/demo/"
cp "$DEMO/scene/assets/"* "$P/remotion/public/demo/"
# Register them: the template's fx registry stays the source of the FxProps type, the scene registry gains the demo scenes.
python3 - "$SC" <<'PY'
import sys
sc = sys.argv[1]
f = f"{sc}/fx/registry.ts"; t = open(f).read()
t = t.replace("import type React from 'react';", "import type React from 'react';\nimport {DEMO_FX} from '../demo/fxRegistry';", 1)
t = t.replace("= {};", "= {...DEMO_FX};", 1)
assert "DEMO_FX}" in t and "...DEMO_FX" in t
open(f, "w").write(t)
f = f"{sc}/fullscreen/registry.ts"; t = open(f).read()
t = t.replace("import {ClipScene} from './ClipScene';", "import {ClipScene} from './ClipScene';\nimport {DEMO_SCENES} from '../demo/sceneRegistry';", 1)
t = t.replace("  clip: ClipScene,\n", "  clip: ClipScene,\n  ...DEMO_SCENES,\n", 1)
assert "...DEMO_SCENES" in t and "DEMO_SCENES}" in t
open(f, "w").write(t)
PY
[ -f "$P/remotion/pnpm-workspace.yaml" ] || printf 'allowBuilds:\n  esbuild: true\n' > "$P/remotion/pnpm-workspace.yaml"
( cd "$P/remotion" && "${PNPM[@]}" install --silent >"$WORK/pnpm-install.log" 2>&1 ) || { tail -20 "$WORK/pnpm-install.log"; die "pnpm install failed"; }

step "5/9 plan, captions, sound effects"
python3 "$DEMO/resolve_plan.py" "$DEMO/plan.json" "$P"
# The join left by the pause cut is a jump in the picture; it has to sit under a full-screen scene that is fully in.
python3 - "$AC/timemap.json" "$P/remotion/plan.json" <<'PY' || die "a cut join is not covered by a full-screen scene"
import json, sys
tm, plan = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
joins = [round(e["outOffset"] * plan["fps"]) for e in tm["entries"][1:]]
scenes = [e for e in plan["events"] if e["type"] == "scene"]
bad = [j for j in joins if not any(s["from"] + s.get("transitionFrames", 10) <= j - 1 and j <= s["to"] - s.get("transitionFrames", 10) for s in scenes)]
print(f"  cut joins at frames {joins}: {'all under a scene that is fully in' if not bad else 'NOT covered: ' + str(bad)}")
sys.exit(1 if bad or len(joins) != 1 else 0)
PY
gate "the pause cut's join sits under a full-screen scene (not a visible jump)"
EMPH=()
while IFS= read -r e; do EMPH+=(--emphasis "$e"); done < <(python3 -c "import json,sys; print('\n'.join(json.load(open(sys.argv[1]))['emphasis']))" "$DEMO/plan.json")
"$PY" "$P/scripts/build_cues.py" "$P/remotion/public/words.json" --fps "$FPS" -o "$P/remotion/public/captions.json" "${EMPH[@]}"
"$PY" "$P/scripts/add_sfx.py" "$P" "$P/sfx_map.json" "$P/anims"
# Root.tsx also imports the vertical composition's inputs; the project is already 9:16, so they mirror the main ones.
cp "$P/remotion/plan.json" "$P/remotion/plan_vertical.json"
cp "$P/remotion/public/captions.json" "$P/remotion/public/vert_captions.json"
( cd "$P/remotion" && "${PNPM[@]}" exec tsc --noEmit ) || die "type check failed"

step "6/9 matte, render, QA sheets (skills/dynamic-edit render_and_qa.sh)"
# render_and_qa.sh calls `python3` for the freeze check; the venv first on PATH gives it numpy.
PATH="$P/.venv/bin:$PATH" "$P/scripts/render_and_qa.sh" "$P" demo
RENDER="$P/renders/demo.mp4"

step "7/9 QA gates"
mkdir -p "$OUT"; rm -rf "$OUT/stills" "$OUT/transitions"; mkdir -p "$OUT/stills" "$OUT/transitions"
"$PY" - "$P" <<'PY' || die "a QA gate failed (see above)"
import glob, json, subprocess, sys
import numpy as np
from PIL import Image
P = sys.argv[1]
plan = json.load(open(f"{P}/remotion/plan.json"))
fails = []
# 1. matte integrity (references/qa.md section 1)
files = sorted(glob.glob(f"{P}/remotion/public/cut/frame_*.png"))
idx = np.array([int(f[-9:-4]) for f in files])
cov = np.array([(np.array(Image.open(f))[:, :, 3] > 128).mean() for f in files])
# jumps only between consecutive frames: the windows are separate stretches of the clip
step_ok = np.diff(idx) == 1
dead, mn = int((cov < 0.05).sum()), cov.min() / cov.mean()
jump = (np.abs(np.diff(cov))[step_ok].max() if step_ok.any() else 0) * 100
print(f"  matte: {len(files)} frames in {len(plan_roto := [e for e in plan['events'] if e['type'] == 'roto'])} windows, dead={dead}, min={mn * 100:.0f}% of mean, worst_jump={jump:.2f} pts")
if dead or mn < 0.25 or jump >= 8: fails.append("matte integrity")
# 4. base framing untouched: a frame with no camera move, scene or behind graphic against the same frame of
# the source. Front graphics and the caption band are drawn on purpose and sit lower, so only the rows above
# the chest cards are compared.
busy = set()
for e in plan["events"]:
    if e["type"] == "sfx" or (e["type"] == "fx" and e["layer"] == "front"):
        continue
    a = e.get("at", e.get("from")); b = e.get("to", a + e.get("hold", 0) + 20)
    busy.update(range(a - 15 - e.get("inFrames", 0), b + 15))
f = next(i for i in range(15, plan["durationInFrames"]) if i not in busy)
def grab(path, i):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"select=eq(n\\,{i})", "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(1920, 1080, 3).astype(float)
mad = np.abs(grab(f"{P}/renders/demo.mp4", f)[:950] - grab(f"{P}/remotion/public/raw.mp4", f)[:950]).mean()
print(f"  base framing at frame {f}: mean abs diff {mad:.2f} (pass < 4)")
if mad >= 4: fails.append("base framing")
# hero word (qa.md section 9 asks 4.5:1), measured on the render at landing + 25, letter by letter: the fill
# against the brightest pixels right next to it (its outline), and against its local surround past the outline
# (the vignetted backdrop and the head): the median and the brightest 5%. Also where it sits: its top edge
# against the platform UI band (12% of frame height), and how much of its height the head covers, from the
# matte's top row put through the same transform the render applies (punch scale about the face, plus the shift).
from PIL import ImageFilter
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
lum = lambda x: (lin(x / 255) * [0.2126, 0.7152, 0.0722]).sum(-1)
def grow(mask, r):
    return np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * r + 1))) > 0
PUNCH = {"micro": 1.07, "standard": 1.16, "hard": 1.28, "cut": 1.18, "sustain": 1.10, "accent": 1.08}   # lib/punchIn.ts
track = json.load(open(f"{P}/remotion/public/track.json"))["track"]
H = plan["height"]
with open(f"{P}/hero_contrast.txt", "w") as out:
    for h in (e for e in plan["events"] if e["type"] == "bigWord"):
        f = h["at"] + 25
        img = grab(f"{P}/renders/demo.mp4", f)[:int(H * 0.40)]
        fill = img.min(-1) > 205
        rows = np.where(fill.sum(1) > 30)[0]; cols = np.where(fill[rows.min():rows.max() + 1].sum(0) > 4)[0]
        runs = np.split(cols, np.where(np.diff(cols) > 3)[0] + 1)
        n = len(h["text"].replace(" ", ""))
        if len(runs) != n:   # letters touch or the head splits one: fall back to equal slices
            runs = np.array_split(np.arange(cols.min(), cols.max() + 1), n)
        L = lum(img); near = grow(fill, 7) & ~grow(fill, 2); far = grow(fill, 46) & ~grow(fill, 20)
        core = ~grow(~fill, 2)
        res = []
        for ch, r in zip(h["text"].replace(" ", ""), runs):
            sl = np.zeros_like(fill); sl[:, max(0, r.min() - 7):r.max() + 8] = True
            t = np.median(L[core & sl])
            res.append((ch, (t + 0.05) / (np.percentile(L[near & sl], 95) + 0.05), (t + 0.05) / (np.median(L[far & sl]) + 0.05),
                        (t + 0.05) / (np.percentile(L[far & sl], 95) + 0.05)))
        worst = min(r[1] for r in res); worst_local = min(r[2] for r in res)
        width = (cols.max() - cols.min() + 1) / plan["width"]
        top, bottom = int(rows.min()), int(rows.max())
        s = 1.0
        for p in (e for e in plan["events"] if e["type"] == "punch" and e["at"] <= f <= e["at"] + e["hold"]):
            s *= PUNCH[p.get("preset", "standard")]
        shift = max((e["shift"] for e in plan["events"] if e["type"] == "headroom" and e["at"] <= f <= e["at"] + e["hold"]), default=0)
        alpha = np.array(Image.open(f"{P}/remotion/public/cut/frame_{f:05d}.png"))[:, :, 3] > 128
        crown = (track[f]["cy"] + (np.where(alpha.sum(1) > 8)[0].min() / H - track[f]["cy"]) * s + shift) * H
        cover = (bottom - crown) / (bottom - top)
        line = (f"hero {h['text']!r} at landing+25 (frame {f}): {width * 100:.0f}% of frame width, rows {top} to {bottom}, top edge at {top / H * 100:.1f}% of frame height (UI band 12%), "
                f"head covers {cover * 100:.0f}% of its height (crown at row {crown:.0f}; target 25 to 40%); fill against its outline, per letter: "
                + ", ".join(f"{c} {a:.1f}:1" for c, a, _, _ in res) + " (gate 4.5:1); against the median of its local surround past the outline: "
                + ", ".join(f"{c} {b:.1f}:1" for c, _, b, _ in res) + " (gate 3:1, large text); against the brightest 5% of that surround: "
                + ", ".join(f"{c} {d:.1f}:1" for c, _, _, d in res))
        ok = worst >= 4.5 and worst_local >= 3 and top >= 0.12 * H and 0.25 <= cover <= 0.40
        print(f"  {line}"); out.write(("PASS  " if ok else "FAIL  ") + line + "\n")
        if worst < 4.5: fails.append("hero word contrast")
        if worst_local < 3: fails.append("hero word contrast against its local surround")
        if top < 0.12 * H: fails.append("hero word top edge inside the platform UI band")
        if not 0.25 <= cover <= 0.40: fails.append("hero word head cover outside 25 to 40%")
if fails: print("  FAILED: " + ", ".join(fails))
sys.exit(1 if fails else 0)
PY
gate "matte integrity over every roto window (dead=0, min > 25% of mean, worst jump < 8 pts)"
gate "base framing untouched (mean abs diff < 4)"
grep -q . "$P/hero_contrast.txt" && gate "hero word: fill at 4.5:1 or better against its outline and 3:1 against the median of its local surround on every letter, top edge below the 12% UI band, head covers 25 to 40% of its height"
# frozen time inside every full-screen scene and the end card, max hold 0.3 s (talking-head stretches are exempt)
while read -r S0 S1 SN; do
  "$PY" "$REPO/scripts/qa/dead_frames.py" "$RENDER" --start "$S0" --end "$S1" --max-hold 0.3 --max-still 100 </dev/null || die "frozen frames inside the scene $SN"
  gate "no frozen hold over 0.3 s inside $SN ($S0-$S1 s)"
done < <(python3 -c "import json,sys; [print('%.2f %.2f %s' % (e['from']/30, e['to']/30, e['comp'])) for e in json.load(open(sys.argv[1]))['events'] if e['type']=='scene']" "$P/remotion/plan.json")
python3 - "$P/qa_frames/dead_frames.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
holds = d.get("holds_over_max_hold", [])
print(f"  whole render (talking head, informational): {len(holds)} holds over {d.get('max_hold_s')} s, longest {d.get('longest_hold')}")
PY

step "8/9 export, sound audit"
# House delivery: yuv420p, tv range, bt709 tags; voice to -14 LUFS (two-pass loudnorm). TP target -2.5, not -1.5: this source is quiet (-26.6 LUFS, a 20 dB
# peak-to-loudness gap), loudnorm limits dynamically and the AAC encode overshoots by up to 2 dB; -2.5 keeps
# the file under the audit ceiling of -1.5 dBTP.
LN=$(ffmpeg -hide_banner -i "$RENDER" -vn -af loudnorm=I=-14:TP=-2.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
MI=$(python3 -c "import json,sys; d=json.loads(sys.argv[1]); print(f\"measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}\")" "$LN")
# The range conversion follows what the render carries: a full-range render is scaled to tv range, a render that is
# already tv range (what this Remotion version writes) is only tagged. Scaling a tv-range render again lifts the
# blacks and dims the whites, which costs every text contrast on screen.
# The export reads the render with the BT.709 matrix, so the render must be encoded BT.709 (the template's
# remotion.config.ts and render_and_qa.sh's --color-space=bt709); Remotion's v4 default is BT.601, untagged.
RCS=$(ffprobe -v error -select_streams v:0 -show_entries stream=color_space -of default=nw=1:nk=1 "$RENDER")
[ "$RCS" = bt709 ] || die "the render's matrix is ${RCS:-untagged}, not bt709; exporting it as bt709 would shift every colour"
RR=$(ffprobe -v error -select_streams v:0 -show_entries stream=color_range -of default=nw=1:nk=1 "$RENDER")
case "$RR" in pc|jpeg|full) IN_RANGE=full ;; *) IN_RANGE=tv ;; esac
echo "  render colour range: ${RR:-untagged} (read as $IN_RANGE)"
ffmpeg -v error -y -i "$RENDER" \
  -vf "scale=in_range=$IN_RANGE:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -c:v libx264 -crf 18 -preset medium -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -af "loudnorm=I=-14:TP=-2.5:LRA=11:$MI:linear=true,aresample=48000" -c:a aac -b:a 192k \
  -movflags +faststart "$OUT/demo.mp4"
probe() { ffprobe -v error -count_frames -select_streams v:0 -show_entries "stream=$1" -of default=nw=1:nk=1 "$OUT/demo.mp4"; }
TAGS="$(probe codec_name) $(probe pix_fmt) $(probe color_space) $(probe color_range) $(probe color_primaries) $(probe color_transfer) $(probe width)x$(probe height) $(probe nb_read_frames)"
echo "  demo.mp4: $TAGS"
NF=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['durationInFrames'])" "$P/remotion/plan.json")   # raw frames plus the end card
[ "$TAGS" = "h264 yuv420p bt709 tv bt709 bt709 1080x1920 $NF" ] || die "delivery tags or frame count wrong: $TAGS (want 1080x1920, $NF frames)"
gate "colour tags h264 yuv420p bt709 tv, 1080x1920, $NF frames"
# The end card's accent line, decoded as a player does, against colors.accent: every third frame of the last 25
# (the line is 6 px tall and floats, so one frame reads 0.3 to 1.7 when the chain is right; a matrix mismatch reads 6).
ACCENT=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['colors']['accent'])" "$P/remotion/brand.json")
DRIFT=$(python3 "$REPO/scripts/qa/accent_drift.py" "$OUT/demo.mp4" --accent "$ACCENT" --frames "$((NF - 25))-$((NF - 1)):3" --max 2) || { echo "  $DRIFT"; die "the delivered accent drifts more than dE00 2"; }
echo "  $DRIFT"
DE=${DRIFT##*dE00 }
gate "delivered accent ${DE%% *} dE00 from $ACCENT (gate 2)"
# The audit needs pyloudnorm, which no install.sh venv carries yet, so uv supplies its deps here.
uv run -q --no-project --python 3.11 --with numpy==2.2.6 --with scipy==1.17.1 --with soundfile==0.14.0 --with pyloudnorm==0.1.1 \
  python3 "$REPO/scripts/audio/soundkit/soundkit.py" audit "$OUT/demo.mp4" || die "sound audit failed"
gate "soundkit audit PASS"

step "9/9 contact sheet, transition sheets, stills"
N=$NF
ROWS=$(( (N / FPS + 8) / 8 ))
ffmpeg -v error -y -i "$OUT/demo.mp4" -vf "fps=1,scale=320:-1,tile=8x$ROWS:padding=4:color=black" -frames:v 1 -q:v 3 "$OUT/sheet.jpg"
ffmpeg -v error -y -t 6 -i "$OUT/demo.mp4" -vf "fps=5,scale=270:-1,tile=10x3:padding=4:color=black" -frames:v 1 -q:v 3 "$OUT/intro_5fps.jpg"
python3 - "$P/remotion/plan.json" "$OUT" <<'PY' > "$WORK/marks.txt"
import json, sys
plan = json.load(open(sys.argv[1])); n = plan["durationInFrames"]
stills = [(0, "frame0")]
trans, strips = [], []
for e in plan["events"]:
    if e["type"] == "punch":
        stills.append((e["at"], f"punch_{e['at']}")); stills.append((e["at"] + 8, f"punch_{e['at']}_plus8"))
    if e["type"] == "bigWord":
        stills.append((e["at"], f"hero_{e['at']}")); stills.append((e["at"] + 8, f"hero_{e['at']}_plus8"))
        stills.append((e["at"] + 25, f"hero_{e['at']}_plus25")); stills.append((e["at"] + 45, f"hero_{e['at']}_plus45"))
        stills.append((e["at"] + e["hold"] + e.get("outFrames", 12) // 2, f"hero_{e['at']}_exit"))
    if e["type"] == "headroom":   # the whole move, in and out: 16 frames at 10 fps from 3 frames before it starts
        if e["at"] > 0:
            strips.append((e["at"] - e.get("inFrames", 14) - 3, max(48, e.get("inFrames", 14) + 8), f"headroom_in_{e['at']}"))
        strips.append((e["at"] + e["hold"] - 3, 48, f"headroom_out_{e['at']}"))
    if e["type"] in ("fx", "scene"):
        tag = f"{e['comp']}_{e['from']}"
        for k, v in e.get("props", {}).items():
            if isinstance(v, int): stills.append((v + 8, f"{e['comp']}_{k}_plus8"))
        trans.append((e["from"] - 5, f"{tag}_in")); trans.append((e["to"] - 10, f"{tag}_out"))
    if e["type"] == "scene":
        stills.append(((e["from"] + e["to"]) // 2, f"{e['comp']}_mid")); stills.append((e["to"] - 12, f"{e['comp']}_end"))
stills += [(n - 3, "last_minus2"), (n - 2, "last_minus1"), (n - 1, "last")]
for f, name in stills: print("still", max(0, min(n - 1, f)), name)
for f, name in trans: print("trans", f, name)
for f, span, name in strips: print("strip", max(0, f), name, span)
PY
while read -r kind f name span; do
  if [ "$kind" = still ]; then
    ffmpeg -nostdin -v error -y -i "$OUT/demo.mp4" -vf "select=eq(n\\,$f)" -frames:v 1 -q:v 2 "$OUT/stills/$(printf %04d "$f")_$name.jpg"
  elif [ "$kind" = strip ]; then
    # every third frame of the move, 16 across two rows
    ffmpeg -nostdin -v error -y -i "$OUT/demo.mp4" -vf "select=between(n\\,$f\\,$((f + span - 1)))*not(mod(n-$f\\,$(( (span + 15) / 16 )))),scale=270:-1,tile=8x2:padding=4:color=black" -frames:v 1 -fps_mode passthrough -q:v 3 "$OUT/transitions/$name.jpg"
  else
    ffmpeg -nostdin -v error -y -ss "$(python3 -c "print(max(0, $f / $FPS - 0.5))")" -t 1.6 -i "$OUT/demo.mp4" \
      -vf "fps=5,scale=384:-1,tile=8x1:padding=4:color=black" -frames:v 1 -q:v 3 "$OUT/transitions/$name.jpg"
  fi
done < "$WORK/marks.txt"
cp "$P/remotion/plan.json" "$OUT/plan.resolved.json"

{ echo "demo QA, $(date -u +%Y-%m-%dT%H:%MZ), $((SECONDS - T0)) s"
  printf 'PASS  %s\n' "${GATES[@]}"
  cat "$P/hero_contrast.txt"
  echo "not automated here: the fresh-critic pass (skills/critic-loop) on sheet.jpg, transitions/ and stills/"; } > "$OUT/qa.txt"
step "done in $((SECONDS - T0)) s"
cat "$OUT/qa.txt"
echo "video: $OUT/demo.mp4 | sheet: $OUT/sheet.jpg | stills: $OUT/stills/ | 5 fps sheets: $OUT/transitions/"
