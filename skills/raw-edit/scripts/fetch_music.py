#!/usr/bin/env python3
"""Fetch an instrumental music bed from Pixabay and merge it into edit.json.

Pixabay over Jamendo: Pixabay's Content License is free for commercial use
with no attribution required. Jamendo's free tier is non-commercial only,
which is the wrong licence for commercial content. Music cached by an editing
app is that app's licensed catalogue and is not redistributable, so it is never
used as a source here.

VERIFIED when this was written: Pixabay's public docs (pixabay.com/api/docs/) document
only the image and video search endpoints. There is NO documented audio/music
endpoint. `https://pixabay.com/api/audio/` is nonetheless a real, live
endpoint -- hit with a bad key it returns the exact same "[ERROR 400] Invalid
or missing API key" shape as the documented `/api/videos/` endpoint, which a
plain 404 (no such route) would not do. So this script uses it. What is NOT
verified: the actual JSON shape of a successful response, because verifying
that needs a real API key and none was available while building this. The
download-URL field name below is a best guess by analogy with Pixabay's
documented image/video shapes, checked against several plausible candidates
in order. If Pixabay's real shape doesn't match any of them, this script
prints the raw hit JSON and exits without writing music rather than guessing
wrong into edit.json. First real run: watch stdout and adjust
FIELD_CANDIDATES below if needed, it will be obvious from the printed JSON.

DELIBERATE BIAS: the house preference is music that sounds like real
instruments, not electronic. Every query gets ORGANIC_BIAS appended
regardless of the mood keywords passed in -- this is intentional, not a
default to remove.

Caches by query under <project>/assets/: the target filename is derived from
the mood string, so a repeat run with the same mood reuses the file already
on disk and skips both the download AND the API call.

Needs the PIXABAY_API_KEY environment variable. Missing key, no results, or any request failure exits cleanly with a
clear message and writes no music -- a bed is optional, never worth crashing
the pipeline over. Respects style.music the same way: false means skip,
no network call at all.

Usage:
    python3 fetch_music.py <project-dir> --mood "calm confident" [--volume 0.08]
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from edvid_io import read_json, merge_write_json  # noqa: E402

ORGANIC_BIAS = "acoustic piano strings guitar ambient organic instrumental"
PIXABAY_AUDIO_URL = "https://pixabay.com/api/audio/"

# Tried in order against each hit dict; first one that resolves to a non-empty
# string wins. Unverified -- see module docstring.
FIELD_CANDIDATES = (("audio_url",), ("url",), ("download_url",), ("audio", "url"))

# Bed sits under speech at one constant low level: the house range is 0.06-0.10. Default sits in the
# middle of it rather than at either edge.
DEFAULT_VOLUME = 0.08


def load_api_key():
    key = os.environ.get("PIXABAY_API_KEY")
    if key:
        return key
    return None


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "bed"


def resolve_url(hit):
    for path in FIELD_CANDIDATES:
        v = hit
        for k in path:
            v = v.get(k) if isinstance(v, dict) else None
            if v is None:
                break
        if isinstance(v, str) and v:
            return v
    return None


def search_and_download(mood, api_key, out_path):
    query = f"{mood} {ORGANIC_BIAS}".strip()
    params = urllib.parse.urlencode({"key": api_key, "q": query})
    req = urllib.request.Request(f"{PIXABAY_AUDIO_URL}?{params}", headers={"User-Agent": "raw-edit/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"error: Pixabay request failed ({e.code}): {e.read()[:300]!r} -- writing no music")
    except (urllib.error.URLError, TimeoutError) as e:
        sys.exit(f"error: could not reach Pixabay: {e} -- writing no music")

    try:
        data = json.loads(body)
    except json.JSONDecodeError:
        sys.exit(f"error: Pixabay did not return JSON: {body[:300]!r} -- writing no music")

    hits = data.get("hits") or []
    if not hits:
        sys.exit(f"no Pixabay results for query {query!r} -- writing no music")

    hit = hits[0]
    url = resolve_url(hit)
    if not url:
        sys.exit("error: could not find a download URL in Pixabay's response (field-name guess "
                  f"was wrong, see module docstring) -- raw hit: {json.dumps(hit)[:500]} -- writing no music")

    dl_req = urllib.request.Request(url, headers={"User-Agent": "raw-edit/1.0"})
    try:
        with urllib.request.urlopen(dl_req, timeout=60) as r:
            out_path.write_bytes(r.read())
    except (urllib.error.URLError, TimeoutError) as e:
        sys.exit(f"error: could not download track: {e} -- writing no music")
    return hit


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("project_dir")
    parser.add_argument("--mood", required=True, help='mood/genre keywords, e.g. "calm confident"')
    parser.add_argument("--volume", type=float, default=DEFAULT_VOLUME)
    args = parser.parse_args()

    project_dir = Path(args.project_dir)
    edit_path = project_dir / "edit.json"
    edit = read_json(edit_path)
    if edit is None:
        sys.exit(f"error: {edit_path} does not exist yet")

    if not edit.get("style", {}).get("music"):
        print("style.music is false -- writing no music")
        return

    assets_dir = project_dir / "assets"
    out_file = assets_dir / f"bed-{slug(args.mood)}.mp3"
    rel_path = f"assets/{out_file.name}"

    if out_file.exists():
        # cached from a prior run with this same mood -- no key needed, nothing to fetch
        print(f"cache hit: {out_file} already exists for mood {args.mood!r}, skipping fetch")
    else:
        api_key = load_api_key()
        if not api_key:
            print("PIXABAY_API_KEY not set (set the environment variable) -- writing no music")
            return
        assets_dir.mkdir(exist_ok=True)
        hit = search_and_download(args.mood, api_key, out_file)
        print(f"downloaded {out_file} (pixabay id {hit.get('id')})")

    visual = edit.get("visual") or {"captions": [], "headlines": [], "inserts": [], "zooms": [], "music": None}
    visual["music"] = {"file": rel_path, "volume": args.volume}
    merge_write_json(edit_path, {"visual": visual})
    print(f"merged visual.music into {edit_path}: {rel_path} @ volume {args.volume}")


if __name__ == "__main__":
    main()
