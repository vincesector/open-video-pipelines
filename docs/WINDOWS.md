# Windows

The toolbox runs directly on Windows 10 (1809 or newer) and Windows 11, 64-bit Intel or AMD. No WSL, no Linux.

**State of testing.** On 23 December 2026 the light install and the pipeline, from raw recording to captioned video in
Portuguese and English, passed on GitHub's Windows Server runner with the small speech model on the CPU
(`.github/workflows/test.yml`). **Untested:** home PCs with Windows 10 or 11, the full install with the larger speech
model, and transcription on an NVIDIA card.

## Install

1. Get the toolbox: on the GitHub page, green **Code** button, **Download ZIP**. Right-click the file, **Extract
   All**, into your Videos folder. Not into OneDrive: it locks files while they are being made.
2. Open the folder and double-click **install-windows.cmd**. If Windows shows "Windows protected your PC", that is
   its normal warning for a downloaded script. Read the file first if you want to (it is plain text), then choose
   **More info**, **Run anyway**, or stop there.
3. It lists what it will download, with sizes and licences, and asks once. Type `s` or `y`.
4. Leave it running. Interrupted? Double-click it again, it continues.
5. Test it: open the folder in a terminal (right-click, **Open in Terminal**) and type `.\vp selftest`.

After that, open Claude Code in this folder and ask in your own words: "autocut C:\Users\me\Videos\take.mp4".

| | Light (`install-windows.cmd -Light`) | Full |
|---|---|---|
| Download | about 3 GB | about 4.5 GB |
| Free disk needed | about 13 GB | about 17 GB |
| Memory | 8 GB | 16 GB |
| Speech model | Whisper small: more words to correct | Whisper large-v3-turbo |
| Clean cut, captions, punch-ins, sound, final export, lip-sync check | yes | yes |
| Animation engines and the edvid review app | no | yes |

Sizes are estimates, with one language for word timing (`-Language pt`, `en` or `both`).

Other options: `-Check` (list what is missing, change nothing), `-Yes`, `-SkipModels`, `-DataDir D:\video-pipelines`,
`-WithMatting`, `-Gpu`, `-WithCrisper`. `install-windows.cmd -Help` explains each.

### What the installer does to the PC

- Programs, libraries and models go in one folder: `%LOCALAPPDATA%\video-pipelines`. If your Windows user name has an
  accent, `C:\ProgramData\video-pipelines`, readable by you and administrators only, because the speech libraries
  cannot open models through an accented path. Your videos and the toolbox folder may have accents and spaces.
- uv, FFmpeg and Node.js are fixed versions, each checked against a SHA-256 before it is used.
- No administrator rights, nothing in the registry, PATH unchanged, no security setting changed. `install-windows.cmd`
  starts PowerShell with `-ExecutionPolicy Bypass`, which allows this one script in this one window. A company policy
  that blocks scripts still blocks it.
- One exception: a PC without the Microsoft Visual C++ runtime needs it. The installer asks winget to install it and
  Windows asks for your permission.
- Skills appear in `%USERPROFILE%\.claude\skills` as folder links (junctions). A real folder with the same name is
  never touched.

To uninstall, delete the programs folder, those six links and the toolbox folder.

## What works, what does not

| Piece | Windows | Notes |
|---|---|---|
| Raw recording to clean cut (autocut) | supported | silences, stumbles, retakes, plan before render |
| Transcript | supported, CPU | faster-whisper in place of MLX; same JSON |
| Portuguese | supported | same language detection and the same Portuguese stumble rules as on macOS |
| Parakeet for English | not on Windows | needs MLX; English goes to Whisper |
| Lip-sync check, head tracking | supported | MediaPipe, CPU |
| Captions, punch-ins, scenes, sound effects | supported | Remotion |
| Final audio and export | supported | `.\vp export render.mp4 final.mp4` |
| 3D scenes (three.js) | expected, untested | drawn through Direct3D; slow without a graphics card |
| Graphics behind the person (matting) | optional, untested | `-WithMatting`; CPU only, slow; GPL-3.0 code. Without it, a plan that needs it stops with a message before rendering |
| CrisperWhisper | optional, untested | licence not verified, may forbid commercial use |
| Transcription on an NVIDIA card | optional, **untested** | `-Gpu`; any failure falls back to the CPU with a notice |
| SyncNet | not supported | `--sync-engine syncnet` says so and stops |
| `demo/run.sh` | not supported | use `.\vp fulltest --sample face`, which uses the same clip |
| Windows on ARM, 32-bit | not supported | the installer says so and stops |

Expect it to be slower than on a recent Mac. Transcription and rendering both use the processor.

## Something failed

Run `.\vp diagnostic`. It writes `vp-diagnostic.txt` in the toolbox folder and sends nothing. The file has the
Windows version, processor, memory, graphics card, installed versions, and error lines from the last runs. Folder and file
names, quoted text, user and computer names, e-mails and keys are removed, and any word that is not one of the toolbox's or
the system's own becomes "...". Open it and read it before you send it.

Common causes: not enough disk (`install-windows.cmd -Check`), a very long folder path (move the toolbox closer to
`C:\`), an antivirus holding files during install (run the installer again).

## For the agent

On Windows, `python3`, bash and the `.sh` files are not available. Every command in the skills has the same form with
the toolbox's launcher in front; call it by its full path when the current folder is another one.

| In the skills | On Windows |
|---|---|
| `python3 scripts/x.py ...` | `<repo>\vp.cmd python <repo>\scripts\x.py ...` |
| `scripts/x.sh ...`, `./selftest.sh` | the `.py` file of the same name: `<repo>\vp.cmd python ...\x.py ...` |
| `<project>/.venv/bin/python scripts/x.py` | `<repo>\vp.cmd python scripts\x.py` (do not create a `.venv`) |
| `pnpm install`, `npx remotion ...` | `<repo>\vp.cmd pnpm install`, `<repo>\vp.cmd pnpm exec remotion ...` |
| `ffmpeg`, `ffprobe`, `uv` | `<repo>\vp.cmd ffmpeg ...` |
| `./install.sh` | `install-windows.cmd` |

From Git Bash write `<repo>/vp.cmd`. Quote every path. Do not plan roto or hero words behind the person unless
`install.json` in the programs folder says `"matting": true`.

## Every macOS or Unix dependency, and what was decided

| Dependency | Where | Decision on Windows |
|---|---|---|
| MLX Whisper | autocut, raw-edit, video-editor, audits | `scripts/lib/whisper_backend.py`: faster-whisper, int8 on CPU, same flags and JSON |
| MLX Parakeet | autocut, English | skipped, Whisper instead |
| MPS (Apple GPU) | matting, demo | matting on CPU, optional |
| VideoToolbox encoder | SyncNet detector only | SyncNet unsupported; everything else already used libx264 |
| bash scripts | scaffold, vertical prep, render, patch, cleanup, self-test, sync shift | moved to Python; the `.sh` names remain on macOS and call the same Python file |
| `install.sh`, Homebrew | install | `install-windows.cmd`, pinned portable tools |
| `python3`, `.venv/bin` | everywhere | `sys.executable` and `Scripts\python.exe`, through `scripts/lib/vp_platform.py` |
| symlinks | synced file, skills | hard link or copy; junctions for skills (symlinks need Developer Mode) |
| `/tmp` | scripts | Python's `tempfile` |
| text encoding | every file and pipe | UTF-8 mode is forced (Windows default is cp1252) |
| accents in paths | model loaders, OpenCV, MediaPipe | models live in an ASCII folder; images and MediaPipe models are read in Python and passed as bytes |
| quotes in folder names | FFmpeg concat lists | escaped |
| `npx`, `pnpm` (`.cmd` files on Windows) | render, install | run through `node` directly: cmd.exe would re-read spaces, `&` and `%` in arguments |
| `os.execv` | tracker, sync detector | child process with its exit code passed on (execv returns at once on Windows) |
| `os.kill(pid, 0)` | render watchdog | process query (on Windows that call interrupts the process) |
| `fcntl`, `resource`, `memory_pressure`, `pgrep` | matting, render | `msvcrt` lock and Windows memory status; parallelism from cores and memory |
| Arial path | critic contact sheets | `arial.ttf` |
| ImageMagick | QA sheets | optional; FFmpeg draws the sheet without it |
| line endings | `.sh`, `.cmd` | fixed in `.gitattributes` |
