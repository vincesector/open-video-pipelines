#!/usr/bin/env python3
"""Generate one image via `codex exec` image_gen and copy the result locally.

Drives codex: run codex exec with
the prompt as the trailing argument, parse the session id out of the log, then
glob the newest generated PNG for that session and copy it to --out.
"""
import argparse
import glob
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

MANDATORY_PREFIX = (
    "Call the built-in image_gen tool exactly once to generate this image, then stop. "
    "Do not use the shell, do not read or write files, do not output markdown or commentary.\n\n"
    "Image: "
)

CHROMA_SUFFIX = (
    " Place the subject on a SOLID FLAT PURE CHROMA-KEY GREEN background (bright green screen, like #00B140). "
    "The green is ONLY the background, never on the subject."
)

CODEX_IMG_DIR = os.path.join(str(Path.home() / ".codex"), "generated_images")


def die(code, msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(code)


def build_prompt(text, append_chroma):
    if not text.lstrip().startswith("Call the built-in image_gen tool"):
        text = MANDATORY_PREFIX + text
    if append_chroma:
        text = text + CHROMA_SUFFIX
    return text


def main():
    parser = argparse.ArgumentParser(
        description="Generate one image via codex exec image_gen and copy it to --out."
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--prompt", help="inline image prompt text")
    group.add_argument("--prompt-file", help="path to a file containing the image prompt text")
    parser.add_argument("--out", required=True, help="path to write the resulting PNG")
    parser.add_argument("--timeout", type=int, default=600, help="codex exec timeout in seconds (default 600)")
    parser.add_argument("--log", help="path to write codex exec's raw output (default: <out> with .log suffix)")
    parser.add_argument(
        "--append-chroma", action="store_true",
        help="append an instruction to place the subject on a solid chroma-key green background",
    )
    args = parser.parse_args()

    if args.prompt is not None:
        text = args.prompt
    else:
        try:
            with open(args.prompt_file) as f:
                text = f.read()
        except OSError as e:
            die(1, f"could not read prompt file: {e}")

    prompt = build_prompt(text, args.append_chroma)

    out_path = os.path.abspath(args.out)
    log_path = os.path.abspath(args.log) if args.log else str(Path(out_path).with_suffix(".log"))
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    os.makedirs(os.path.dirname(log_path) or ".", exist_ok=True)

    cmd = ["codex", "exec", "--skip-git-repo-check", "-c", 'model_reasoning_effort="low"', "--", prompt]
    try:
        with open(log_path, "w") as lf:
            subprocess.run(cmd, stdout=lf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=args.timeout)
    except FileNotFoundError:
        die(2, "codex not found on PATH")
    except subprocess.TimeoutExpired:
        die(3, "codex timed out")

    try:
        with open(log_path) as lf:
            log_text = lf.read()
    except OSError as e:
        die(1, f"could not read codex log: {e}")

    m = re.search(r"session id: ([0-9a-f-]+)", log_text)
    if not m:
        die(4, f"no session id found in codex output, check the log: {log_path}")

    session_id = m.group(1)
    hits = glob.glob(os.path.join(CODEX_IMG_DIR, session_id, "*.png"))
    if not hits:
        die(5, f"codex produced no image for session {session_id}, check the log: {log_path}")

    newest = max(hits, key=os.path.getmtime)
    try:
        shutil.copy(newest, out_path)
    except OSError as e:
        die(1, f"could not copy generated image: {e}")

    print(out_path)


if __name__ == "__main__":
    main()
