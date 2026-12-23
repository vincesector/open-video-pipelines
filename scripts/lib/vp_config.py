#!/usr/bin/env python3
"""Shared config loader: style/house.json deep-merged with the user config.

User config lookup order:
  1. $VIDEO_PIPELINES_CONFIG
  2. ./video-pipelines.config.json
  3. ~/.config/video-pipelines/config.json
Empty values ("", null, {}, []) in the user config mean "use the house default".

CLI:
  python3 scripts/lib/vp_config.py --json        print the merged dict
  python3 scripts/lib/vp_config.py --get a.b     print one value (dicts as JSON)
  python3 scripts/lib/vp_config.py --kit-status  print unasked | none | configured
  python3 scripts/lib/vp_config.py --set a.b=v [c.d=w ...]   write the user config file (created if missing)
  python3 scripts/lib/vp_config.py --validate-kit DIR        check a brand kit folder, exit 1 on failure

Brand kit: when brand.kit_status is "configured", <brand.kit_dir>/brand.json is deep-merged between
style/house.json and the user config. A relative kit_dir is resolved against the config file's folder.
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vp_platform  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
HOUSE = REPO / "style" / "house.json"

DEFAULTS = {
    "brand": {"name": "", "wordmark": "", "logo": "", "icons_dir": "",
              "kit_dir": "~/.config/video-pipelines/brand", "kit_status": "unasked", "kit_asked_at": ""},
    "paths": {"projects_dir": "~/Videos/video-pipelines",
              "venvs": str(vp_platform.windows_data_dir()) if vp_platform.IS_WINDOWS else "~/.local/share/video-pipelines"},
    "voice": {"ref": ""},
    "language": "auto",
    "rules_overlay": "",
}


def _empty(v):
    return v is None or v == "" or v == {} or v == []


def deep_merge(base, over):
    out = dict(base)
    for k, v in over.items():
        if _empty(v):
            continue
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def user_config_path(strict=True):
    env = os.environ.get("VIDEO_PIPELINES_CONFIG")
    if env and strict and not Path(env).expanduser().is_file():
        raise SystemExit(f"VIDEO_PIPELINES_CONFIG points at {env}, which does not exist")
    candidates = [Path(env).expanduser()] if env else []
    candidates += [Path.cwd() / "video-pipelines.config.json",
                   Path("~/.config/video-pipelines/config.json").expanduser()]
    for c in candidates:
        if c.is_file():
            return c
    return None


def _expand_paths(cfg):
    for key in ("projects_dir", "venvs"):
        v = cfg.get("paths", {}).get(key)
        if isinstance(v, str) and v:
            cfg["paths"][key] = str(Path(v).expanduser())
    ro = cfg.get("rules_overlay")
    if isinstance(ro, str) and ro:
        cfg["rules_overlay"] = str(Path(ro).expanduser())
    return cfg


KIT_STATUSES = ("unasked", "none", "configured")


def _resolve_kit_dir(v, base):
    p = Path(v).expanduser()
    if not p.is_absolute() and base is not None:
        p = base / p
    return p.resolve()


def _kit_assets(kit, kit_dir):
    """Point brand.wordmark / logo / icons_dir at files inside the kit when they are relative."""
    b = kit.get("brand")
    if not isinstance(b, dict):
        return kit
    for key in ("wordmark", "logo", "icons_dir"):
        v = b.get(key)
        if isinstance(v, str) and v and not os.path.isabs(v) and "://" not in v:
            for cand in (kit_dir / "assets" / v, kit_dir / v):
                if cand.exists():
                    b[key] = str(cand)
                    break
    return kit


def load():
    house = json.loads(HOUSE.read_text()) if HOUSE.is_file() else {}
    cfg = deep_merge(DEFAULTS, house)
    path = user_config_path()
    user = json.loads(path.read_text()) if path else {}
    ubrand = user.get("brand") if isinstance(user.get("brand"), dict) else {}
    status = ubrand.get("kit_status") or DEFAULTS["brand"]["kit_status"]
    kit_dir = _resolve_kit_dir(ubrand.get("kit_dir") or DEFAULTS["brand"]["kit_dir"], path.parent if path else None)
    if status == "configured" and (kit_dir / "brand.json").is_file():
        kit = json.loads((kit_dir / "brand.json").read_text())
        cfg = deep_merge(cfg, _kit_assets(kit, kit_dir))
    cfg = deep_merge(cfg, user)
    cfg["brand"]["kit_dir"] = str(kit_dir)
    cfg["brand"]["kit_status"] = status
    return _expand_paths(cfg)


def get(dotted, cfg=None):
    cur = cfg if cfg is not None else load()
    for part in dotted.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return None
        cur = cur[part]
    return cur


def venvs_dir():
    return Path(get("paths.venvs"))


def crisper_enabled():
    """CrisperWhisper is optional (its licence is unchecked). On only when install.sh was run with
    --with-crisper (it creates <venvs>/.with-crisper) or VP_WITH_CRISPER=1; VP_WITH_CRISPER=0 forces it off."""
    env = os.environ.get("VP_WITH_CRISPER")
    if env is not None:
        return env.strip().lower() in ("1", "true", "yes")
    return (venvs_dir() / ".with-crisper").exists()


def kit_status(cfg=None):
    return (cfg or load())["brand"]["kit_status"]


def set_values(pairs):
    """Write dotted key=value pairs into the user config file (created if missing). Values parse as JSON, else string."""
    path = user_config_path(strict=False)
    if path is None:
        env = os.environ.get("VIDEO_PIPELINES_CONFIG")
        path = Path(env).expanduser() if env else Path("~/.config/video-pipelines/config.json").expanduser()
    data = json.loads(path.read_text()) if path.is_file() else {}
    for pair in pairs:
        if "=" not in pair:
            raise SystemExit(f"--set expects key=value, got {pair!r}")
        key, raw = pair.split("=", 1)
        try:
            val = json.loads(raw)
        except json.JSONDecodeError:
            val = raw
        cur = data
        parts = key.split(".")
        for part in parts[:-1]:
            if not isinstance(cur.get(part), dict):
                cur[part] = {}
            cur = cur[part]
        cur[parts[-1]] = val
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")
    return path


HEX = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
FONT_FILE = re.compile(r"\.(ttf|otf|woff2?)$", re.I)
FONT_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 \-]*$")
SVG_TEXT = re.compile(r"<(?:\w+:)?text\b")


def _lum(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    chans = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        chans.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * chans[0] + 0.7152 * chans[1] + 0.0722 * chans[2]


def contrast(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def validate_kit(kit_dir):
    """Return (ok, lines). Lines start with OK, WARN or FAIL."""
    kit = Path(kit_dir).expanduser()
    lines, fails = [], 0

    def ok(m): lines.append("OK   " + m)
    def warn(m): lines.append("WARN " + m)
    def fail(m):
        nonlocal fails
        fails += 1
        lines.append("FAIL " + m)

    bj = kit / "brand.json"
    if not bj.is_file():
        return False, [f"FAIL {bj} not found"]
    try:
        data = json.loads(bj.read_text())
    except json.JSONDecodeError as e:
        return False, [f"FAIL brand.json is not valid JSON: {e}"]
    (ok if (kit / "BRAND.md").is_file() else warn)("BRAND.md " + ("present" if (kit / "BRAND.md").is_file() else "missing (agents read it before every plan)"))

    colors = data.get("colors", {})
    bad = [k for k, v in colors.items() if not (isinstance(v, str) and HEX.match(v))]
    for k in bad:
        fail(f"colors.{k} = {colors[k]!r} is not a hex colour (#RGB or #RRGGBB)")
    if not bad and colors:
        ok(f"{len(colors)} colours are valid hex")
    hc = data.get("captions", {}).get("highlight_color")
    if hc and not HEX.match(str(hc)):
        fail(f"captions.highlight_color = {hc!r} is not a hex colour")
    cc = data.get("captions", {}).get("case")
    if cc and cc not in ("sentence", "lower", "upper", "title"):
        fail(f"captions.case = {cc!r} is not one of sentence, lower, upper, title")
    mw = data.get("captions", {}).get("max_words_per_line")
    if mw not in (None, "") and not (isinstance(mw, int) and not isinstance(mw, bool) and mw > 0):
        fail(f"captions.max_words_per_line = {mw!r} is not a whole number above 0")

    text = colors.get("text")
    for other in ("base", "panel"):
        bg = colors.get(other)
        if not (isinstance(text, str) and isinstance(bg, str) and HEX.match(text) and HEX.match(bg)):
            warn(f"text on {other}: skipped (colors.text or colors.{other} missing or invalid)")
            continue
        r = contrast(text, bg)
        (ok if r >= 4.5 else fail)(f"text on {other} contrast {r:.2f}:1" + ("" if r >= 4.5 else " (needs 4.5:1)"))

    assets = kit / "assets"
    for k, v in data.get("fonts", {}).items():
        if not isinstance(v, str) or not v:
            fail(f"fonts.{k} is empty")
        elif FONT_FILE.search(v):
            (ok if (assets / v).is_file() else fail)(f"fonts.{k} file assets/{v}" + ("" if (assets / v).is_file() else " not found"))
        elif FONT_NAME.match(v):
            ok(f"fonts.{k} = {v} (Google Fonts name, not checked offline)")
        else:
            fail(f"fonts.{k} = {v!r} is neither a Google Fonts name nor a font file in assets/")

    b = data.get("brand", {})
    for k in ("wordmark", "logo"):
        v = b.get(k)
        if v:
            (ok if (assets / v).is_file() else fail)(f"brand.{k} file assets/{v}" + ("" if (assets / v).is_file() else " not found"))
            # An SVG drawn as an image cannot see web fonts, so live text renders in a fallback face.
            if (assets / v).is_file() and v.lower().endswith(".svg") and SVG_TEXT.search((assets / v).read_text(errors="replace")):
                fail(f"brand.{k} assets/{v} contains live <text>, which renders in a fallback font: "
                     "convert the text to outlines (paths) and save again (see brand/SCHEMA.md)")
    if b.get("icons_dir"):
        (ok if (assets / b["icons_dir"]).is_dir() else fail)(f"brand.icons_dir assets/{b['icons_dir']}" + ("" if (assets / b["icons_dir"]).is_dir() else " not found"))
    if not b.get("name"):
        warn("brand.name is empty")
    if "never" in data and not (isinstance(data["never"], list) and all(isinstance(x, str) for x in data["never"])):
        fail("never must be a list of strings")
    lines.append("PASS" if not fails else f"{fails} problem(s)")
    return fails == 0, lines


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json", action="store_true", help="print the merged config")
    ap.add_argument("--get", metavar="a.b", help="print one value")
    ap.add_argument("--kit-status", action="store_true", help="print unasked | none | configured")
    ap.add_argument("--set", nargs="+", metavar="key=value", help="write dotted keys to the user config file")
    ap.add_argument("--validate-kit", metavar="DIR", help="check a brand kit folder")
    args = ap.parse_args(argv)
    if args.validate_kit:
        good, lines = validate_kit(args.validate_kit)
        print("\n".join(lines))
        return 0 if good else 1
    if args.set:
        print(f"wrote {set_values(args.set)}")
        return 0
    cfg = load()
    if args.kit_status:
        print(kit_status(cfg))
        return 0
    if args.get:
        v = get(args.get, cfg)
        if v is None:
            return 1
        print(json.dumps(v) if isinstance(v, (dict, list)) else v)
        return 0
    print(json.dumps(cfg, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
