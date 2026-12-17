# HUD Overlay Kit

A Remotion component library that reproduces the floating-glass-HUD talking-head
style, plus a planner that decides which device fires on which line.

Everything is brand-agnostic. One accent colour drives the whole look.

```
transcript (whisper word timings)
        │
        ▼
  buildBeats()      split into sentence beats, tag each one
        │
        ▼
  planBeats()       score every device against every beat, pick winners,
        │           enforce cooldown / density / clean-frame floor
        ▼
  AutoScene         render the plan
```

## Run it

```bash
pnpm start                                                # Remotion studio
pnpm exec remotion render src/index.ts AutoDemo out/auto.mp4 --color-space=bt709
```

Compositions: `AutoDemo` (planner end-to-end), `Demo` (hand-authored beats),
`GlassTest` (proves `backdrop-filter` survives the headless render).

## The devices

| Component | What it is | Fires on |
|---|---|---|
| `NeonPill` | Capsule that grows out of a vertical light bar and widens word by word | a brand name, a hook, a short claim |
| `SatelliteChip` | Frosted chips that fly out of a pill and park around it | a list of 2-4 items |
| `NeonPanel` | Glowing container that unfurls from a seed, title riding the border | a stat with data behind it |
| `PerspectiveCard` | Screen recording floated in 3D with idle drift | a UI action or process |
| `WordCaption` | Two-line captions, each word ghosting in | always |
| `HudCam` | One continuous virtual camera over the whole comp | punch-ins and re-frames |
| `DepthStack` | Three-plane compositor: plate / HUD / cut-out subject | the blur and dim system |
| `DirectionalBlur` | Velocity-driven motion blur | wraps anything that travels |

## The two things that matter most

**Motion blur.** `DirectionalBlur` is what separates this look from a slideshow.
Every element that moves more than a few px per frame gets smeared along its
travel axis. Remove it and the same keyframes read as amateur. It is an SVG
`feGaussianBlur` with an asymmetric `stdDeviation` — one filter pass, versus
`@remotion/motion-blur`'s `<Trail>` which re-renders the subtree N times.

**Restraint.** The planner enforces a clean-frame floor (default 40% of runtime
with no graphic at all). Constant motion is what makes cheap edits look cheap:
if nothing ever rests, nothing ever lands.

## Re-skinning

```ts
import {ACCENTS, makeTheme} from './kit';
const theme = makeTheme(ACCENTS.accent);   // or any brand hex
```

`ACCENTS` holds the house palette tokens (accent, secondary, highlight, alert).
The accent should come from whatever brand the video is about: that is what the
reference style does, and it is why each video looks bespoke while sharing one
system.

## Where the seams are

- `tag.ts` is a regex tagger. It is deliberately dumb and inspectable. Swap in a
  model call if you want nuance.
- Device *copy* is the weak part of the regex path — "first three words of the
  sentence" makes a poor panel title. Fill `PlannedBeat.labels` from a model and
  `AutoScene` uses those instead. The planner picks the device; a language model
  should write the words.
- `NeonPanel` and `PerspectiveCard` render empty without an asset `src`. Point
  `Asset.src` at a real screenshot or recording.
