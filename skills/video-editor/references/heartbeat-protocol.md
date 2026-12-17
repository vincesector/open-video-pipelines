# Heartbeat protocol: the liveness contract

This exists because of one specific incident: a render was started as a
background job from inside a subagent, the subagent's turn ended, the
background job died silently, and the orchestrator waited on it for an hour
before anyone noticed nothing was happening. Every rule below exists to make
that failure mode impossible, or at worst detectable within minutes instead of
hours.

## The beat contract

Every worker, subagent or background script, appends one JSON line to
`edit/status/<worker>.jsonl` after every meaningful step, using `scripts/beat.py`.
"Meaningful step" means: before and after every expensive operation (an
`image_gen`/`codex exec` call, a `magick` pass, a render frame-progress tick),
not just once at the start and once at the end.

Schema, one line per beat:

```json
{"ts":"2026-07-12T20:31:04Z","worker":"asset-scene03-mid","phase":"5_assets","step":"codex_exec_returned","detail":"session 3f9a1c2e...","pct":40}
```

Fields:

- `ts`: UTC ISO timestamp.
- `worker`: exact worker name (see naming convention below).
- `phase`: which pipeline phase this worker belongs to, e.g. `"5_assets"`.
- `step`: short machine-readable stage name for this beat. Free text but
  consistent within a worker type (e.g. every asset worker uses the same step
  vocabulary: `started`, `codex_exec_returned`, `keyed`, `trimmed`, `composited`, `done`).
- `detail`: whatever's useful for a human debugging a stall, such as a session
  id, a file path, or an error message.
- `pct`: rough percent-complete for that worker's own unit of work. Doesn't
  need to be precise. Needs to be monotonically increasing.

**Terminal lines**: every worker ends its life with exactly one of:

- Success: `step:"done"` plus `artifact:"<path to what it produced>"`.
- Failure: `step:"error"` plus `detail` explaining what broke. Treat this as an
  immediate, final failure for that worker, not a transient stall the
  watchdog should keep waiting on.

Use `scripts/beat.py` for every append: it writes atomically (single line,
no partial-write races if multiple workers ever share a directory). Don't
hand-roll your own JSONL append.

## Worker naming convention

Name workers so the roster and the watchdog can match them unambiguously:

- `brief-scene<NN>`: Phase 4 scene-brief worker for scene NN.
- `asset-scene<NN>-<layer>`: Phase 5 asset worker for scene NN, named layer
  (e.g. `asset-scene03-mid`, `asset-scene03-fg`).
- `comp-scene<NN>`: Phase 6 component-authoring worker for scene NN.
- `render-draft`: the single Phase 6 draft render.
- `render-final`: the single Phase 7 final render.

Zero-pad scene numbers to 2 digits. Never reuse a worker name for a different
unit within the same project run.

## The expected-roster + watchdog pattern

Before every fan-out (Phase 4, Phase 5, and the two render phases), the
orchestrator (main session, not a subagent):

1. Writes `edit/status/_expected.json`: the full roster of worker names about
   to be launched for this fan-out.
2. Launches:

```
scripts/watchdog.py \
  --status-dir edit/status \
  --expect-file edit/status/_expected.json \
  --stale-sec 180 \
  --poll-sec 15 \
  --timeout-min <phase budget + 5>
```

...as a **main-session background job**, then monitors it.

Exit codes:

- `0`: every expected worker reached `step:"done"`.
- `2`: prints the names of stalled or errored workers.
- `3`: the whole phase blew its timeout budget.

## Stale thresholds

- **180s** for brief workers, asset workers, and comp workers: no beat in that
  window means stalled.
- **120s** for render workers, WITH a live PID check in addition to the beat
  timestamp. `render_bg.sh` beats on every progress line it sees from Remotion,
  and the watchdog additionally confirms the render's PID (from its `.pid` file)
  is still alive. A dead PID is an instant failure regardless of the last beat
  time; a live PID with no recent beat is a stall.

## Restart policy

**Stalled subagent worker** (brief/asset/comp):

1. Stop it (`TaskStop` or equivalent).
2. Respawn a fresh agent for that exact unit. The respawned worker MUST be
   idempotent: first thing it does is check whether its expected output
   already exists and validates. If so, beat `done` immediately instead of
   redoing the work.
3. Max **2** respawns per unit. Past that: mark the unit failed in `PLAN.md`,
   keep going on every other unit in the fan-out, escalate to the user at the next
   checkpoint (per the global rule in `qa-gates.md`).

**Stalled render**:

- PID dead → relaunch the render.
- PID alive but silent past the stale window → kill it, then relaunch.
- Max **1** relaunch total. If the relaunch also stalls or fails: draft render
  falls back to `--scale 0.35` (smaller, faster, lower fidelity, but finishes);
  final render falls back to delivering the draft to the user with an escalation
  note. Never leave the user with nothing.

## The root-cause rule (read this twice)

Renders and the watchdog itself run **only** as `run_in_background` Bash from
the **main session**. Never from inside a subagent. A background job started
inside a subagent is torn down the instant that subagent's turn ends. It does
not keep running in the background the way a main-session background job does.
This exact failure cost an hour once. There are no exceptions to this rule,
not "just this once," not "it's a short render." If a phase needs a render or a
watchdog, the main session launches it directly.

## What every subagent worker prompt must include

Any time you spawn a worker (Phase 4 brief worker, Phase 5 asset worker, Phase
6 comp worker), its prompt must be self-contained (the worker cannot see this
session) and include:

1. **The beat.py contract**: the exact file path (`edit/status/<worker>.jsonl`),
   its own worker name, and when to beat (before/after every expensive step,
   plus the terminal `done`/`error` line).
2. **The instruction to beat before and after every expensive operation**: not
   just at the very start and very end of the whole task.
3. **The idempotency check**: check for its own expected output first; if
   valid, beat `done` and stop instead of redoing work. This is what makes
   restart-on-stall safe.

A worker prompt missing any of these three is not ready to launch. The
watchdog and the restart policy both depend on all three being present.
