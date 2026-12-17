# raw-edit project

Scaffolded by the `raw-edit` skill. Everything is driven by `<project>/edit.json`
at the project root, so the approved cut and the render are the same artifact.

```
edit.json               the edit. beats are SOURCE frames, visual is CUT frames
session.json            baton state for the edvid panel (phase/status)
source.mp4              raw footage (clone/copy, not the original)
cut.mp4                 assembled Fase 1 cut, re-encoded, never -c copy
transcript.cut.json     re-transcription of cut.mp4; all of `visual` is timed against this
remotion/
  edit.json -> ../edit.json    (imported by Root.tsx, NOT duplicated -- see below)
  public/source.mp4 -> ../source.mp4
  src/                 comp code, do not hand-edit generated feel out of it
renders/                draft.mp4, final.mp4
```

`remotion/edit.json` and `remotion/public/source.mp4` are hardlinks (or clone
copies) of the project-root files, not separate data. Never edit them
independently of the root copies -- the skill (and the edvid panel) only ever
writes the root `edit.json`.

## Setup

```bash
cd remotion && npm install
```

## Run

```bash
cd remotion
npm run studio    # live preview, hot-reloads on edit.json edits
npm run draft      # half scale, crf 28, for checking beats/timing feel right
npm run render     # full quality
```

## Notes

- `editType` only supports `"limpa"`. Anything else renders a gray placeholder,
  on purpose -- there is no split-screen component in this codebase.
- Caption/headline typography load via `@remotion/google-fonts`, never from
  local `.otf`/`.ttf` files, even when the same family is installed on the
  machine. Google-fonts only, so the project renders identically anywhere.
- Colours come from `remotion/brand.json` (the scaffold step overwrites the
  default copy with the merged user config), read through `src/lib/brand.ts`.
- `visual.music` renders nothing if the file is empty/missing. There is no
  bundled music-bed library; supply a bed file (or fetch one with
  `fetch_music.py`). The bed plays at one constant low level, no ducking.
