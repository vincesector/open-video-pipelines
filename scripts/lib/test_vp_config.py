import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vp_config  # noqa: E402


def _isolate(monkeypatch, tmp_path):
    monkeypatch.delenv("VIDEO_PIPELINES_CONFIG", raising=False)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.setenv("USERPROFILE", str(tmp_path / "home"))  # what ~ means on Windows


def test_default_load(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    cfg = vp_config.load()
    assert cfg["colors"]["accent"].startswith("#")
    if os.name == "nt":
        assert Path(cfg["paths"]["venvs"]) == vp_config.vp_platform.windows_data_dir()
    else:
        assert cfg["paths"]["venvs"].endswith(".local/share/video-pipelines")
    assert "~" not in cfg["paths"]["venvs"]
    assert cfg["language"] == "auto"


def test_user_override_deep_merge_and_empty(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    (tmp_path / "video-pipelines.config.json").write_text(
        json.dumps({"colors": {"accent": "#123456", "base": ""}, "brand": {"name": "Acme"}}))
    cfg = vp_config.load()
    assert cfg["colors"]["accent"] == "#123456"
    assert cfg["colors"]["base"] == "#0B0E12"  # empty means house default
    assert cfg["colors"]["text"] == "#F3F5F8"  # untouched keys survive the merge
    assert cfg["brand"]["name"] == "Acme"


def test_env_var_path_wins(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    (tmp_path / "video-pipelines.config.json").write_text(json.dumps({"language": "pt"}))
    other = tmp_path / "other.json"
    other.write_text(json.dumps({"language": "es", "paths": {"venvs": "~/v"}}))
    monkeypatch.setenv("VIDEO_PIPELINES_CONFIG", str(other))
    cfg = vp_config.load()
    assert cfg["language"] == "es"
    assert cfg["paths"]["venvs"] == str(Path("~/v").expanduser())
    assert vp_config.get("colors.accent", cfg) == "#3FD9B5"


def _kit(tmp_path, colors=None, fonts=None, wordmark="wm.svg", make_wordmark=True):
    kit = tmp_path / "kit"
    (kit / "assets").mkdir(parents=True)
    if make_wordmark:
        (kit / "assets" / "wm.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
    (kit / "BRAND.md").write_text("# kit")
    data = {"colors": colors or {"base": "#F6EEDD", "panel": "#EADFC8", "text": "#2A1A14", "accent": "#A3201F"},
            "fonts": fonts or {"display": "Playfair Display"},
            "brand": {"name": "Kit", "wordmark": wordmark},
            "never": ["neon"]}
    (kit / "brand.json").write_text(json.dumps(data))
    return kit


def test_kit_status_default_and_set(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    assert vp_config.kit_status() == "unasked"
    path = vp_config.set_values(["brand.kit_status=none", "brand.kit_asked_at=2026-01-02", "paths.projects_dir=~/x"])
    assert path == tmp_path / "home" / ".config" / "video-pipelines" / "config.json"
    assert vp_config.kit_status() == "none"
    cfg = vp_config.load()
    assert cfg["brand"]["kit_asked_at"] == "2026-01-02"
    assert cfg["colors"]["base"] == "#0B0E12"  # status none: house style


def test_kit_merges_between_house_and_user(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    kit = _kit(tmp_path)
    cfg_file = tmp_path / "c.json"
    cfg_file.write_text(json.dumps({"brand": {"kit_dir": str(kit), "kit_status": "configured"},
                                    "colors": {"accent": "#112233"}}))
    monkeypatch.setenv("VIDEO_PIPELINES_CONFIG", str(cfg_file))
    cfg = vp_config.load()
    assert cfg["colors"]["base"] == "#F6EEDD"      # kit beats house
    assert cfg["colors"]["accent"] == "#112233"    # user config beats kit
    assert cfg["colors"]["muted"] == "#8B95A3"     # house fills gaps
    assert cfg["never"] == ["neon"]
    assert cfg["brand"]["wordmark"] == str(kit / "assets" / "wm.svg")


def test_kit_ignored_unless_configured(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    kit = _kit(tmp_path)
    cfg_file = tmp_path / "c.json"
    cfg_file.write_text(json.dumps({"brand": {"kit_dir": str(kit)}}))
    monkeypatch.setenv("VIDEO_PIPELINES_CONFIG", str(cfg_file))
    assert vp_config.load()["colors"]["base"] == "#0B0E12"


def test_relative_kit_dir_resolves_against_config_file(monkeypatch, tmp_path):
    _isolate(monkeypatch, tmp_path)
    folder = tmp_path / "proj"
    folder.mkdir()
    kit = _kit(folder)
    (folder / "config.json").write_text(json.dumps({"brand": {"kit_dir": "kit", "kit_status": "configured"}}))
    monkeypatch.setenv("VIDEO_PIPELINES_CONFIG", str(folder / "config.json"))
    other = tmp_path / "elsewhere"
    other.mkdir()
    monkeypatch.chdir(other)
    cfg = vp_config.load()
    assert cfg["brand"]["kit_dir"] == str(kit)
    assert cfg["colors"]["base"] == "#F6EEDD"


def test_validate_kit_passes(tmp_path):
    ok, lines = vp_config.validate_kit(_kit(tmp_path))
    assert ok, lines


def test_validate_kit_failures(tmp_path):
    bad = {"base": "#F6EEDD", "panel": "#EADFC8", "text": "#EEEEEE", "accent": "red"}
    ok, lines = vp_config.validate_kit(_kit(tmp_path, colors=bad, make_wordmark=False,
                                            fonts={"display": "missing.ttf"}))
    text = "\n".join(lines)
    assert not ok
    assert "colors.accent" in text and "not a hex colour" in text
    assert "text on base contrast" in text and "FAIL" in text
    assert "assets/missing.ttf" in text
    assert "brand.wordmark" in text and "not found" in text


def test_shipped_kits_validate():
    repo = Path(__file__).resolve().parents[2]
    for d in ("brand/example", "demo/fixtures/kit-test"):
        ok, lines = vp_config.validate_kit(repo / d)
        assert ok, (d, lines)


def test_contrast_known_values():
    assert round(vp_config.contrast("#000000", "#FFFFFF"), 1) == 21.0


def test_validate_kit_fails_on_svg_text(tmp_path):
    kit = _kit(tmp_path)
    (kit / "assets" / "wm.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'><text x='0' y='20'>Kit</text></svg>")
    ok, lines = vp_config.validate_kit(kit)
    assert not ok
    assert any(l.startswith("FAIL brand.wordmark") and "<text>" in l and "outlines" in l for l in lines), lines
    (kit / "assets" / "wm.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'><path d='M0 0h10v10z'/></svg>")
    ok, lines = vp_config.validate_kit(kit)
    assert ok, lines
