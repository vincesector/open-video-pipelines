#!/usr/bin/env python3
"""Download the public-domain demo clip, verify it, and trim it to the talking stretch.

  out: demo/work/sample.mp4 (3840x2160, 30 fps constant, AAC; the 9:16 crop needs the width).
  Source and licence: demo/SAMPLE.md
"""
import hashlib
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

DEMO = Path(__file__).resolve().parent
sys.path.insert(0, str(DEMO.parent / "scripts" / "lib"))
import vp_platform  # noqa: E402,F401

DOWNLOADS = DEMO / "work" / "download"   # downloaded bytes live in their own folder and are never executed
RAW = DOWNLOADS / "farmflux.webm"
OUT = DEMO / "work" / "sample.mp4"

URL = ("https://upload.wikimedia.org/wikipedia/commons/8/87/NASA_FARMFLUX_EARTH_VENTURE_SUBORBITAL-4_%28SVS20260920_"
       "SVS15106_EVS4_FARMFLUX_GSFC_GLENN_WOLFE_STUDIO_INTERVIEW_4096x2160_29_97fps%29.webm")
SHA256 = "5bf1059a758b694c4b926a8fb3abcc335168e97ef91b9c087efcaedd6cdf3535"
UA = ("open-video-pipelines-demo/1.0 (sample fetch for a local video-editing demo; "
      "https://github.com/vincesector/open-video-pipelines)")

# Trim, picked frame by frame (see SAMPLE.md). The file is a question-and-answer reel with black
# question cards between answers. IN sits in the pause after "In the case of livestock," and before
# "Most animals" (onset about 65.16 s), three frames after a blink so frame 0 has open eyes; OUT sits after
# "nitrogen oxides." (ends 112.46 s) and before "In addition to that" (113.06 s). Nothing fades, so no
# brightness fix is needed.
IN, OUT_T = "65.05", "112.80"


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(part):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": UA}), timeout=60) as r, open(part, "wb") as f:
                shutil.copyfileobj(r, f)
            return
        except OSError as e:
            if attempt == 3:
                sys.exit(f"fetch_sample: download failed: {e}")
            time.sleep(2)


def main():
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"fetch_sample: {tool} not found")
    DOWNLOADS.mkdir(parents=True, exist_ok=True)
    if RAW.is_file() and sha(RAW) == SHA256:
        print(f"sample: cached download verified ({RAW})")
    else:
        print("sample: downloading from Wikimedia Commons (69 MB)", flush=True)
        part = RAW.with_suffix(".webm.part")
        download(part)
        got = sha(part)
        if got != SHA256:
            part.unlink()
            sys.exit(f"fetch_sample: sha256 mismatch (got {got}, want {SHA256}); the file on Commons changed, stopping")
        part.replace(RAW)
        print("sample: sha256 verified")
    if OUT.is_file() and OUT.stat().st_mtime > max(RAW.stat().st_mtime, Path(__file__).stat().st_mtime):
        print(f"sample: {OUT} is up to date")
        return
    print(f"sample: trimming {IN}-{OUT_T} s to {OUT}", flush=True)
    part = OUT.with_name("sample.mp4.part.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", IN, "-to", OUT_T, "-i", str(RAW), "-vf", "fps=30,format=yuv420p",
                    "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                    "-movflags", "+faststart", str(part)], check=True)
    part.replace(OUT)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                        "-show_entries", "format=duration", "-of", "default=nw=1", str(OUT)], stdout=subprocess.PIPE, text=True)
    print(" ".join(r.stdout.split()))


if __name__ == "__main__":
    main()
