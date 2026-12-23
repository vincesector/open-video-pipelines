#!/usr/bin/env python3
"""The one place that knows how macOS and Windows differ. Standard library only.

Every script that starts another program, links a file, takes a lock or looks inside a venv asks this module.
On macOS each helper returns exactly what the scripts used before it existed.

On Windows, importing this module also
  * restarts the current command in Python's UTF-8 mode when it is not on (the ANSI code page breaks accents), and
  * points uv, Hugging Face and torch at the toolbox's own data folder, and puts its private tools on PATH.

    python vp_platform.py --data-dir     print the Windows data folder
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
IS_WINDOWS = os.name == "nt"
PNPM_VERSION = "11.24.0"   # Windows runs this exact pnpm through corepack

# `python3` is the Microsoft Store stub, or nothing, on Windows
PYTHON = sys.executable if IS_WINDOWS else "python3"
UV_PYTHON = "python" if IS_WINDOWS else "python3"   # inside `uv run`: Windows environments have no python3.exe


def is_apple_silicon():
    import platform
    return sys.platform == "darwin" and platform.machine() == "arm64"


# ---------------------------------------------------------------- Windows data folder

def windows_data_dir(env=os.environ, repo=REPO):
    r"""Tools, environments and models: $VP_DATA_DIR, else the folder the installer recorded in .vp-local, else
    %LOCALAPPDATA%\video-pipelines. Native model loaders open files through the ANSI code page, so a profile such
    as C:\Users\João cannot hold them: those go to %ProgramData%\video-pipelines instead."""
    if env.get("VP_DATA_DIR"):
        return Path(env["VP_DATA_DIR"])
    mark = Path(repo) / ".vp-local"
    if mark.is_file():
        return Path(mark.read_text(encoding="utf-8").strip())
    local = env.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    base = local if local.isascii() else env.get("ProgramData", "C:\\ProgramData")
    return Path(base) / "video-pipelines"


def windows_env(data, path=""):
    """Environment the toolbox needs on Windows. Nothing here is written to the user's settings."""
    data = Path(data)
    tools = [data / "tools" / "uv", data / "tools" / "node", data / "tools" / "ffmpeg" / "bin"]
    have = [str(t) for t in tools if t.is_dir() and str(t) not in path.split(os.pathsep)]
    browser = next((data / "tools" / "chrome-headless-shell").glob("*/*/*headless-shell.exe"), None)
    return {
        **({"VP_BROWSER": str(browser)} if browser else {}),
        "PYTHONUTF8": "1", "UV_HTTP_TIMEOUT": "300",   # uv gives up after 30 s by default: too short for slow home internet
        "HF_HOME": str(data / "hf"), "HF_HUB_DISABLE_SYMLINKS_WARNING": "1", "HF_HUB_DISABLE_TELEMETRY": "1",
        "TORCH_HOME": str(data / "torch"), "NLTK_DATA": str(data / "nltk"), "RVM_CACHE": str(data / "models" / "rvm"),
        "UV_CACHE_DIR": str(data / "uv-cache"), "UV_PYTHON_INSTALL_DIR": str(data / "python"),
        "COREPACK_HOME": str(data / "corepack"), "COREPACK_ENABLE_DOWNLOAD_PROMPT": "0",
        "PATH": os.pathsep.join([*have, path]),
    }


def install_info():
    """What the Windows installer chose: {"mode": "light"|"full", "whisper_model", "device"}. {} elsewhere."""
    if not IS_WINDOWS:
        return {}
    f = windows_data_dir() / "install.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}


# ---------------------------------------------------------------- processes and environments

def venv_python(venv, name="python"):
    return Path(venv) / "Scripts" / "python.exe" if IS_WINDOWS else Path(venv) / "bin" / name


def project_python(project):
    """Python for a scaffolded project: its own .venv, else (Windows) the environment the installer built."""
    own = venv_python(Path(project) / ".venv")
    if not IS_WINDOWS or own.exists():
        return str(own)
    return sys.executable


def rerun_under(python, argv):
    """Continue this script under another interpreter. os.execv on Windows returns to the caller at once with
    exit code 0, so there the parent waits and passes the real exit code on."""
    if IS_WINDOWS:
        sys.exit(subprocess.run([str(python), *argv]).returncode)
    os.execv(str(python), [str(python), *argv])


def remotion_cmd(remotion_dir):
    """`remotion` for a project folder. On Windows npx is a .cmd file, and cmd.exe re-parses its arguments (spaces,
    accents, & and %), so node runs the CLI file directly."""
    if not IS_WINDOWS:
        return [os.environ.get("NPX", "npx"), "remotion"]
    cli = Path(remotion_dir) / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    if not cli.is_file():
        sys.exit(f"error: Remotion is not installed in {remotion_dir}. Run: vp pnpm install (in that folder)")
    return [shutil.which("node") or "node", str(cli)]


def pnpm_cmd():
    """pnpm as an argument list, or None. Windows runs a pinned pnpm through node's own corepack, no .cmd shim."""
    if IS_WINDOWS:
        node = shutil.which("node")
        js = Path(node).parent / "node_modules" / "corepack" / "dist" / "corepack.js" if node else None
        return [node, str(js), f"pnpm@{PNPM_VERSION}"] if js and js.is_file() else None
    if shutil.which("pnpm"):
        return ["pnpm"]
    return ["corepack", "pnpm"] if shutil.which("corepack") else None


def pnpm_exec(remotion_dir):
    """The project's own remotion through pnpm (macOS) or node (Windows)."""
    return remotion_cmd(remotion_dir) if IS_WINDOWS else [*pnpm_cmd(), "exec", "remotion"]


def pid_alive(pid):
    """os.kill(pid, 0) is a harmless probe on macOS and a Ctrl+C event on Windows."""
    if IS_WINDOWS:
        import ctypes
        k = ctypes.windll.kernel32
        k.OpenProcess.restype = ctypes.c_void_p
        h = k.OpenProcess(0x1000, False, int(pid))   # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return False
        code = ctypes.c_ulong()
        k.GetExitCodeProcess(ctypes.c_void_p(h), ctypes.byref(code))
        k.CloseHandle(ctypes.c_void_p(h))
        return code.value == 259   # STILL_ACTIVE
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


# ---------------------------------------------------------------- files

def link_or_copy(src, dst):
    """A cheap second name for a file: symlink on macOS. Windows symlinks need Developer Mode or admin rights, so
    a hard link there, and a real copy when the two paths are on different disks (or the disk is exFAT)."""
    src, dst = Path(src).resolve(), Path(dst)
    if not IS_WINDOWS:
        dst.symlink_to(src)
        return
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def concat_line(path):
    """One `file` line for ffmpeg's concat list. A quote in a folder name (D'Avila) has to be escaped."""
    return "file '" + str(path).replace("'", "'\\''") + "'\n"


def try_lock(f):
    """Exclusive lock on an open file without waiting. True when this process now holds it."""
    if IS_WINDOWS:
        import msvcrt
        try:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            return True
        except OSError:
            return False
    import fcntl
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except BlockingIOError:
        return False


# ---------------------------------------------------------------- machine

def _memory_status():
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong)] + [
            (n, ctypes.c_ulonglong) for n in ("total", "avail", "page_total", "page_avail", "virt", "virt_avail", "ext")]
    s = Status()
    s.dwLength = ctypes.sizeof(s)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
    return s


def ram_gb():
    if IS_WINDOWS:
        return _memory_status().total / 2**30
    return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30


def mem_free_pct():
    """macOS resizes the swap file, so "free swap" can stay small while RAM is mostly free: gate on
    memory_pressure's system-wide free percentage instead."""
    if IS_WINDOWS:
        return 100 - _memory_status().dwMemoryLoad
    import re
    out = subprocess.run(["memory_pressure"], capture_output=True, text=True).stdout
    m = re.search(r"free percentage: (\d+)%", out)
    return int(m.group(1)) if m else 100


def render_concurrency():
    """Browser tabs Remotion renders with. macOS: 8 is ~1.2x faster than 4, and a matte job running anywhere on the
    machine means memory is tight, so back to 4. Windows: half the logical cores, at least 1, at most 8, and no
    more than one per 2 GB of RAM."""
    if os.environ.get("REMOTION_CONCURRENCY"):
        return os.environ["REMOTION_CONCURRENCY"]
    if IS_WINDOWS:
        return str(max(1, min(8, (os.cpu_count() or 2) // 2, int(ram_gb() // 2))))
    matte = subprocess.run(["pgrep", "-f", "matte_frames.py"], stdout=subprocess.DEVNULL).returncode == 0
    return "4" if matte else "8"


# ---------------------------------------------------------------- Windows bootstrap

def apply_env():
    for k, v in windows_env(windows_data_dir(), os.environ.get("PATH", "")).items():
        if k == "PATH":
            os.environ[k] = v
        else:
            os.environ.setdefault(k, v)


def _bootstrap():
    apply_env()
    if sys.flags.utf8_mode or os.environ.get("VP_UTF8_RESTART") or sys.argv[:1] in (["-"], ["-c"]):
        return
    sys.exit(subprocess.run([sys.executable, *sys.orig_argv[1:]],
                            env={**os.environ, "PYTHONUTF8": "1", "VP_UTF8_RESTART": "1"}).returncode)


if IS_WINDOWS:
    _bootstrap()

if __name__ == "__main__":
    print(windows_data_dir() if "--data-dir" in sys.argv else __doc__)
