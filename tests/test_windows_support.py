"""Portable checks of the Windows support: they run on macOS and Windows and need no model and no network."""
import json
import re
import subprocess
import sys
import types
import zipfile
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / "scripts" / "lib"), str(REPO / "scripts" / "windows")]
import diagnostic  # noqa: E402
import install  # noqa: E402
import vp_platform  # noqa: E402
import whisper_backend  # noqa: E402

PS1 = (REPO / "install-windows.ps1").read_text(encoding="utf-8")


# ---------------------------------------------------------------- platform helpers

def test_data_dir_order(tmp_path):
    env = {"LOCALAPPDATA": r"C:\Users\Joao\AppData\Local", "ProgramData": r"C:\ProgramData"}
    assert str(vp_platform.windows_data_dir(env, tmp_path)).startswith(env["LOCALAPPDATA"])
    env["LOCALAPPDATA"] = r"C:\Users\João\AppData\Local"   # an accented profile cannot hold the models
    assert str(vp_platform.windows_data_dir(env, tmp_path)).startswith(env["ProgramData"])
    (tmp_path / ".vp-local").write_text("D:\\vp\r\n", encoding="utf-8")
    assert str(vp_platform.windows_data_dir(env, tmp_path)) == "D:\\vp"
    assert str(vp_platform.windows_data_dir({**env, "VP_DATA_DIR": "E:\\x"}, tmp_path)) == "E:\\x"


def test_private_tools_come_first_on_path(tmp_path):
    (tmp_path / "tools" / "node").mkdir(parents=True)
    assert vp_platform.windows_env(tmp_path, "OLD")["PATH"].split(vp_platform.os.pathsep) == [str(tmp_path / "tools" / "node"), "OLD"]


def test_projects_share_one_browser(tmp_path):
    assert "VP_BROWSER" not in vp_platform.windows_env(tmp_path)
    exe = tmp_path / "tools" / "chrome-headless-shell" / "win64" / "chrome-headless-shell-win64" / "chrome-headless-shell.exe"
    exe.parent.mkdir(parents=True)
    exe.touch()
    assert vp_platform.windows_env(tmp_path)["VP_BROWSER"] == str(exe)
    for config in [*REPO.glob("skills/*/template*/remotion/remotion.config.ts"), *REPO.glob("engines/*/remotion.config.ts")]:
        assert "process.env.VP_BROWSER" in config.read_text(encoding="utf-8"), config


def test_link_or_copy_and_lock(tmp_path):
    src = tmp_path / "vídeo de João.mp4"
    src.write_bytes(b"x" * 10)
    vp_platform.link_or_copy(src, tmp_path / "synced.mp4")
    assert (tmp_path / "synced.mp4").read_bytes() == src.read_bytes()
    with open(tmp_path / "lock", "w") as f:
        assert vp_platform.try_lock(f)


def test_pid_alive():
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    assert vp_platform.pid_alive(p.pid)
    p.kill()
    p.wait()
    assert not vp_platform.pid_alive(p.pid)


def test_concat_list_reads_back(tmp_path):
    d = tmp_path / "Edição d'água"
    d.mkdir()
    wav = d / "a.wav"
    make = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=d=0.2", str(wav)])
    assert make.returncode == 0
    (tmp_path / "list.txt").write_text(vp_platform.concat_line(wav) * 2, encoding="utf-8")
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(tmp_path / "list.txt"), "-f", "null", "-"])
    assert r.returncode == 0


# ---------------------------------------------------------------- transcript

def test_transcript_has_the_mlx_whisper_shape(tmp_path, monkeypatch):
    word = types.SimpleNamespace(word=" água", start=0.123, end=0.456, probability=0.9)
    seg = types.SimpleNamespace(seek=0, start=0.1, end=0.5, text=" água", tokens=[1], temperature=0.0, avg_logprob=-0.1,
                                compression_ratio=1.0, no_speech_prob=0.0, words=[word])

    class Model:
        def transcribe(self, wav, **kw):
            assert kw == {"language": None, "word_timestamps": True, "condition_on_previous_text": False, "hallucination_silence_threshold": 2.0}
            return iter([seg]), types.SimpleNamespace(language="pt")

    monkeypatch.setattr(whisper_backend, "_load", lambda dev: Model())
    a = whisper_backend.parse(["áudio.wav", "--model", "x", "--word-timestamps", "True", "--condition-on-previous-text", "False",
                               "--hallucination-silence-threshold", "2", "--output-format", "json", "--output-dir", str(tmp_path)])
    whisper_backend._run(a, "cpu")
    d = json.loads((tmp_path / "áudio.json").read_text(encoding="utf-8"))
    assert list(d) == ["text", "segments", "language"] and d["language"] == "pt" and d["text"] == " água"
    assert list(d["segments"][0]) == ["id", "seek", "start", "end", "text", "tokens", "temperature", "avg_logprob",
                                      "compression_ratio", "no_speech_prob", "words"]
    assert d["segments"][0]["words"] == [{"word": " água", "start": 0.12, "end": 0.46, "probability": 0.9}]


def test_gpu_failure_falls_back_to_the_cpu(monkeypatch, capsys):
    ran = []
    monkeypatch.setenv("VP_WHISPER_DEVICE", "cuda")
    monkeypatch.setattr(sys, "argv", ["whisper_backend.py", "a.wav"])
    monkeypatch.setattr(whisper_backend.subprocess, "run", lambda cmd, **k: ran.append(cmd) or types.SimpleNamespace(returncode=3221225781))
    monkeypatch.setattr(whisper_backend, "_run", lambda a, dev: ran.append(dev))
    whisper_backend.main()
    assert ran[0][-2:] == ["--device", "cuda"] and ran[1] == "cpu"
    assert "repeating it on the CPU" in capsys.readouterr().err


def test_cpu_is_the_default(monkeypatch):
    monkeypatch.delenv("VP_WHISPER_DEVICE", raising=False)
    monkeypatch.setattr(vp_platform, "install_info", dict)
    assert whisper_backend.device() == "cpu"


# ---------------------------------------------------------------- installer

@pytest.mark.parametrize("args", [("light", "pt"), ("full", "both", False, True, "cuda", True), ("full", "en", True)])
def test_every_chosen_step_exists(args):
    chosen = install.chosen_steps(*args)
    assert set(chosen) <= set(install.STEPS) and set(chosen) <= {s["id"] for s in install.COMPONENTS["steps"]}


def test_powershell_lists_the_same_steps():
    named = set(re.findall(r"'([a-z]+(?:-[a-z]+)?)'", PS1[PS1.index("$steps = @("):PS1.index("foreach ($s in $all.steps)")]))
    models = {s for s in install.STEPS if s.startswith("whisper-")}
    assert set(install.STEPS) - models <= named


def test_components_are_pinned():
    for t in install.COMPONENTS["tools"]:
        assert t["url"].startswith("https://") and re.fullmatch(r"[0-9a-f]{64}", t["sha256"]) and t["licence"]
    for s in install.COMPONENTS["steps"]:
        assert s["licence"] and s["download"] > 0
        assert all((REPO / f).is_file() for f in s.get("files", []))


def test_wrong_download_is_deleted_and_refused(tmp_path):
    src = tmp_path / "x.zip"
    src.write_bytes(b"not what was expected")
    with pytest.raises(install.StepFailed, match="not the expected file"):
        install.download(src.as_uri(), tmp_path / "y.zip", "0" * 64)
    assert not list(tmp_path.glob("y*"))


def test_unzip_strips_and_refuses_escapes(tmp_path):
    good, bad = tmp_path / "good.zip", tmp_path / "bad.zip"
    with zipfile.ZipFile(good, "w") as z:
        z.writestr("node-v22/node.exe", "x")
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("top/../../evil.txt", "x")
    install.unzip(good, tmp_path / "out", 1)
    assert (tmp_path / "out" / "node.exe").is_file()
    with pytest.raises(install.StepFailed):
        install.unzip(bad, tmp_path / "out2", 1)
    assert not (tmp_path / "evil.txt").exists()


def test_skill_links_never_replace_a_real_folder(tmp_path):
    src, other = tmp_path / "src", tmp_path / "other"
    src.mkdir(), other.mkdir()
    (other / "mine.txt").write_text("keep")
    assert install.link_skill(src, tmp_path / "a") == "linked"
    assert install.link_skill(src, tmp_path / "a") == "ok"
    assert install.link_skill(other, tmp_path / "a") == "linked"
    assert (tmp_path / "a" / "mine.txt").is_file() and src.is_dir()
    assert install.link_skill(src, other) == "skip" and (other / "mine.txt").is_file()


def test_windows_scripts_are_ascii_and_change_no_policy():
    for name in ("install-windows.cmd", "install-windows.ps1", "vp.cmd"):
        assert (REPO / name).read_bytes().isascii(), f"{name}: Windows PowerShell and cmd read it in the local code page"
    assert not re.search(r"Set-ExecutionPolicy|Add-MpPreference|Set-MpPreference|RunAs|setx", PS1)


# ---------------------------------------------------------------- diagnostic file

LOG = r'''
Olá pessoal, hoje eu vou falar de um segredo
Traceback (most recent call last):
  File "C:\Users\Maria Souza\Vídeos\cliente secreto\projeto\scripts\track_head.py", line 12, in main
  File "C:\Users\Maria Souza\AppData\Local\video-pipelines\venvs\base\Lib\site-packages\numpy\core.py", line 5, in load
FileNotFoundError: [Errno 2] No such file or directory: 'C:\\Users\\Maria Souza\\Vídeos\\cliente secreto\\raw.mp4'
error: C:\Users\Maria Souza\Vídeos\cliente secreto\take 1.mp4 not found
error: could not open entrevista com Pedro.mp4 for maria@example.com
RuntimeError: token hf_abcdefghijklmnop1234567890 refused at 192.168.0.12 for Maria
ValueError: plan: phrase not found in words.json: "um segredo"
ValueError: cirurgia da Fernanda amanhã
ImportError: DLL load failed while importing _core: The specified module could not be found.
'''


def test_diagnostic_keeps_errors_and_drops_personal_data():
    got = "\n".join(diagnostic.errors(LOG, {"Maria Souza", "Maria", "Souza"}))
    for secret in ("Maria", "Souza", "segredo", "secreto", "Vídeos", "take 1", "example.com", "hf_abc", "192.168", "pessoal", "cirurgia", "Fernanda", "amanhã"):
        assert secret not in got, secret
    assert "scripts/track_head.py:12 in main" in got and "site-packages/numpy/core.py:5" in got
    assert "FileNotFoundError: [Errno 2]" in got and "RuntimeError" in got
    assert "ImportError: DLL load failed while importing" in got and "The specified module could not be found." in got
