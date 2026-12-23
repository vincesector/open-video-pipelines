#!/usr/bin/env python3
"""Re-render only a range of frames and splice it into an existing render
WITHOUT re-encoding the untouched part.

A full render of a 17-minute talking head is ~25 minutes and a software
re-encode of the splice is ~3 minutes; a fix inside the first minute needs
seconds of new frames. So: render the patch range widened to the nearest
keyframes of the base render, then join it to the base's head and tail by
stream copy. Only the audio is re-encoded (seconds for a 17-minute file).

  scripts/patch_render.py --base renders/prev.mp4 --replace 0-1049 \\
      --render 0-887 --out renders/next.mp4 [extra remotion flags]

  --replace A-B  frames of BASE to throw away (inclusive, base timeline)
  --render  C-D  frames of the CURRENT plan to render in their place
                 (inclusive, new timeline). Lengths may differ: that is how a
                 source re-cut (frames removed) is absorbed.

The patch and the base must come from the same Remotion setup (same codec
settings), which is always the case inside one project.
Run from the project root (the folder that holds remotion/ and renders/).

Junction details, measured (B-frames make naive cuts wrong):
  head  = base packets 0..K0-1 by packet COUNT (-frames:v); a time-based cut
          drags in two packets of the next GOP;
  tail  = the base itself with `inpoint K1/fps` in the concat list, which
          shifts timestamps exactly; an extracted tail file starts two frames
          late and leaves a 67 ms hole at the join;
  each part carries an explicit `duration`, otherwise the AAC padding in the
          mp4 header pushes the next part 50 ms late;
  audio is rebuilt from the base and the patch with exact trims.
"""
import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _vp import vp_platform  # noqa: E402


def ffprobe(path, entries):
    return subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", entries, "-of", "csv=p=0",
                           str(path)], stdout=subprocess.PIPE, text=True, check=True).stdout


def count_frames(path):
    # nb_frames comes from the mp4 index: exact for files written by Remotion or ffmpeg,
    # and instant. -count_frames would decode the whole file (a minute per 17-minute video).
    return int(re.sub(r"\D", "", ffprobe(path, "stream=nb_frames")))


def keyframes(path, fps):
    """Keyframes as frame indices (packets only, no decode)."""
    rows = [r.split(",") for r in ffprobe(path, "packet=pts_time,flags").split()]
    return sorted(int(float(r[0]) * fps + 0.5) for r in rows if "K" in r[1])


def signature(path):
    """Stream copy only works between files with identical encoder parameters. A base
    that came out of an ffmpeg splice (limited-range yuv420p, 1/15360 timebase) breaks
    the junction timestamps against a Remotion patch (full-range yuvj420p, 1/90000).
    The colour tags are in the signature too: a base rendered with Remotion's old default (BT.601, untagged)
    spliced to a BT.709 patch would shift every colour at the junction."""
    return ffprobe(path, "stream=codec_name,profile,pix_fmt,has_b_frames,time_base,r_frame_rate,width,height,"
                         "color_space,color_range").strip()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for flag in ("--base", "--replace", "--render", "--out"):
        ap.add_argument(flag, required=True)
    a, extra = ap.parse_known_args()
    base = Path(a.base).resolve()
    ra, rb = map(int, a.replace.split("-"))
    rc, rd = map(int, a.render.split("-"))
    fps = json.loads(Path("remotion/plan.json").read_text())["fps"]
    n_base = count_frames(base)
    keys = keyframes(base, fps)
    # k0: last keyframe <= A (head is copied up to it); k1: first keyframe > B (tail copied from it).
    k0 = max((k for k in keys if k <= ra), default=0)
    k1 = next((k for k in keys if k > rb), n_base)
    # Widen the render range by the same amounts so the patch meets the copies exactly.
    c, d = rc - (ra - k0), rd + (k1 - 1 - rb)
    n_patch = d - c + 1
    print(f"base keyframes: head copy {f'0-{k0 - 1}' if k0 else 'none'}, tail copy "
          f"{f'{k1}-{n_base - 1}' if k1 < n_base else 'none'}; rendering {c}-{d} (asked {rc}-{rd})", flush=True)

    with tempfile.TemporaryDirectory(prefix="patch") as tmp:
        tmp = Path(tmp)
        patch, head = tmp / "patch.mp4", tmp / "head.mp4"
        r = subprocess.run([*vp_platform.remotion_cmd(Path("remotion").resolve()), "render", "src/index.ts", "Edit", str(patch),
                            f"--frames={c}-{d}", "--codec=h264", "--color-space=bt709",
                            f"--concurrency={vp_platform.render_concurrency()}", *extra],
                           cwd="remotion", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        print(*[line for line in r.stdout.splitlines() if re.search("Encoded|Error", line)][-1:], flush=True)
        if r.returncode != 0:
            sys.exit("render failed:\n" + "\n".join(r.stdout.splitlines()[-30:]))
        if count_frames(patch) != n_patch:
            sys.exit(f"patch has {count_frames(patch)} frames, expected {n_patch}")
        if signature(base) != signature(patch):
            print(f"base and patch have different encoder parameters:\n  base:  {signature(base)}\n  patch: {signature(patch)}\n"
                  "The base must be a Remotion render of this project (or an earlier patch_render output). "
                  "Do one full render, then patch that.")
            sys.exit(3)

        concat, audio = "", []
        if k0:
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(base), "-frames:v", str(k0), "-c", "copy",
                            "-avoid_negative_ts", "disabled", str(head)], check=True)
            if count_frames(head) != k0:
                sys.exit(f"head copy is {count_frames(head)} frames, expected {k0}")
            concat += vp_platform.concat_line(head) + f"duration {k0 / fps:.6f}\n"
            audio.append(f"[1:a]atrim=0:{k0 / fps:.6f}")
        concat += vp_platform.concat_line(patch) + f"duration {n_patch / fps:.6f}\n"
        audio.append(f"[2:a]atrim=0:{n_patch / fps:.6f}")
        if k1 < n_base:
            concat += vp_platform.concat_line(base) + f"inpoint {k1 / fps:.6f}\n"
            audio.append(f"[1:a]atrim=start={k1 / fps:.6f}")
        (tmp / "list.txt").write_text(concat, encoding="utf-8")
        graph = "".join(f"{x},asetpts=PTS-STARTPTS[a{i}];" for i, x in enumerate(audio))
        graph += "".join(f"[a{i}]" for i in range(len(audio))) + f"concat=n={len(audio)}:v=0:a=1[a]"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(tmp / "list.txt"), "-i", str(base),
                        "-i", str(patch), "-filter_complex", graph, "-map", "0:v", "-c:v", "copy", "-map", "[a]",
                        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", a.out], check=True)

    expect = ra + (rd - rc + 1) + (n_base - rb - 1)
    got = count_frames(a.out)
    pts = sorted(float(x.strip(",")) for x in ffprobe(a.out, "packet=pts_time").split())
    gaps = sum(1 for p, q in zip(pts, pts[1:]) if not 0.95 / fps <= q - p <= 1.05 / fps)
    print(f"{a.out}: {got} frames (expected {expect}), timestamp gaps: {gaps}")
    if got != expect or gaps:
        print("SPLICE CHECK FAILED")
        sys.exit(2)


if __name__ == "__main__":
    main()
