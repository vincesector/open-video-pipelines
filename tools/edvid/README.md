# edvid

A local website, running only on the user's own machine at `localhost:4820`, for reviewing and
editing the plan a video-editing skill has written, before that plan gets rendered.
**It is not a video renderer.** It edits a plan file sitting on disk and opens the matching
Remotion Studio preview; the actual rendering still happens through Remotion, driven by the
skill's own template.

## Why this exists

Every editing skill in this repo stops at an approval gate and writes its plan out as a JSON
file (`plan.json` for `dynamic-edit`, `edit.json` for `raw-edit` and `video-editor`). Reading
and editing raw JSON by hand is slow and error-prone. `edvid` gives the user a normal-looking web
page instead: a timeline he can drag, fields he can type into, a video preview, and an
"Aprovar" (approve) button.

## How it works

- Built with Vite (the web page itself) and Express (a small local server), served together
  on port 4820.
- A skill registers a project with `edvid` by running a script
  (`node tools/edvid/scripts/session.mjs register ...`) and writing a `session.json`
  file that records which pipeline it is and its current status: `agent-working`,
  `awaiting-review`, `approved`, `rendering`, or `render-ready`.
- `edvid` watches the plan file on disk in the background. When the user edits something in the
  browser, the change is written back to disk immediately (not just held in the browser tab),
  so the skill can pick it back up the moment it resumes. When the skill itself writes a
  change (for example, moving from "agent-working" to "awaiting-review"), `edvid` notices and
  updates the browser live, without the user needing to refresh the page.
- Because both sides, the user in the browser and the skill on disk, can write to the same file,
  every skill's own instructions require it to re-read the plan fresh from disk right after
  the user approves it, rather than trusting whatever copy it was holding in memory. This is what
  stops an edit the user just made in the browser from getting silently overwritten.

## What's wired in

Three pipelines have a panel in `edvid` today: `raw` (for `raw-edit`, opens at the first
review step), `dynamic-edit` (opens at plan review), and `video-editor` (a stage view plus a
transcript editor). Batch clip builders are deliberately not wired in here: they have
no single plan file to review, just a set of finished clips.

## Running it

```bash
cd tools/edvid
npm run dev
```

This starts the server and the web client together. Then open **http://localhost:4820**.

Other scripts, from `package.json`: `npm run build` (production build) and
`npm run typecheck`.

## Per-user state

`edvid` keeps its own small, generic per-user state in `~/.edvid/` (set `EDVID_HOME` to
move it): `sessions.json` is the registry of registered projects, and `backups/<project>/`
holds the last 20 snapshots of each plan file, taken before and after every write.
