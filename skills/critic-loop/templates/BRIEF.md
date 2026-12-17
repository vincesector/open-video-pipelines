# Brief: <piece name>

Copy into the project folder as `BRIEF.md` and fill every field before the first render.
Structure adapted from a public three.js build prompt by everestchris6 (x.com/everestchris6/status/2121268001521762411). Loop and quality bar: `../SKILL.md`.

## Role

You lead this piece. You build it and you run the critics. You never grade your own work.
The owner is away: make the calls, log them in DECISIONS.md, keep going.

## What it is

- **What:** <one sentence>
- **Length / scope:** <e.g. 12 s, 1080x1350 and 1080x1920 / one scene / one insert at 0:42>
- **For whom, where it's shown:** <e.g. the brand's social feed, first-time viewers scrolling>
- **The bar:** <the real thing ours gets compared to, with paths or links>
- **References:** <paths>. For measuring only, never shipped.
- **Facts file:** <path, e.g. NOTES.md>. The only source for any number or claim on screen.
- **Brand / style preset:** <the user config (`python3 scripts/lib/vp_config.py --json`) or a preset file>
- **Budget:** <time or render budget>

## First reply (three lines, before any work)

1. At the end this will hold: <...>
2. The one thing it must do: <...>
3. Leaving out: <...>

## Setup

- `STATUS.md`: what is done, what is next, percent done. Update after every step.
- `DECISIONS.md`: every call made without the owner, one line each with the reason.
  A new chat must be able to resume from these two files alone.
- Helpers (subagents) get a written contract and the files they own. Lighting, tone mapping and post
  each have one owner.
- Every feature is a switch in one config file. Switch off, never delete. Keys in environment variables.

## Study (before the storyboard)

- Turn the bar into numbers: cut rhythm (shots per second), camera speed, type size, hold lengths,
  sun or key-light angle. The numbers are the bar the critic gets.
- For a real product, key its signature motion from real footage at its own frame rate. Add nothing on top.
- One-page plan (beats, what is cut) before the first render, then build without waiting.

## Build order

1. **Five-second first run:** a 5 s test through the whole chain (render, encode, colour tags, audio
   mux, open). Fix the chain before building the real thing.
2. **Grey boxes end to end:** the whole piece with placeholder shapes, real timing and the real
   soundtrack slot.
3. **Hero first:** take the one shot that will be shown (the poster frame, the hook) to final.
4. Then the rest, one scene at a time, each proven with a render and a critic.
5. A subsystem that can't reach the bar after two rounds gets designed around: hide it, cut the beat.

3D specifics (three.js, R3F, Blender): the fault critics name most is "reads as CG" (painted materials,
toy shapes, dead glass). Subject fills 60 to 85% of the frame. Camera between 35 and 55 degrees, no
top-down slab angles. Start bright; "it looks dim" usually means dark surfaces, so lighten the blacks
before raising exposure. Prove the hero asset alone against macro crops of the real thing before scenes
depend on it. If a critic names the same fault after a shader fix, change the geometry.

## Quality bar

See `../SKILL.md` Quality bar: frozen time at most 0.3 s, frame zero finished, text contrast 4.5:1,
cuts on the beat, readable with the sound off.

## Critic loop

Rounds cap: <2 small / 5 hero>. Do-not-fault list for the critic:
- <things the owner approved or chose deliberately>

## Honesty

- Numbers on screen come from the facts file or carry an "example" tag.
- Report what was measured, what was not, and what nobody checked.
- A concept piece says so on screen.
- If the critics never said YES, say so plainly.
- Check every claim on the delivered file, not the log.

## Deliverables

- The piece itself, opened on the owner's screen, with its full path.
- Film: final mp4 at every size, a music-only twin when there is music, a contact sheet, one rebuild command.
- Interactive: the live page on a fixed port, the list of switches, tests that pass on the shipped flow.
- Short report: what was built, what was cut, every measured number, what failed its critic, what nobody checked.
