# engines/

An "engine" here means a Remotion project (Remotion is the React-based code library this
whole repo renders video through) that is a reusable system, not a one-off video. A skill
reaches into an engine when a job calls for a specific look or a specific piece of camera
math, instead of rebuilding that effect from scratch inside one video's own project folder.

## hud-overlay-kit

**What it's for.** Reproduces a "glass HUD" talking-head style: frosted-glass panels, glowing
pills, and floating chips that appear around the speaker as they talk, rebuilt from a reference
style. The distinctive part is not just the components, it's a **planner**
that reads a transcript and automatically decides which graphic fires on which sentence, so a
video doesn't need every graphic hand-placed.

**What's inside.**

| Path | What it holds |
|---|---|
| `src/kit/` | The visual components: `NeonPill`, `SatelliteChip`, `NeonPanel`, `PerspectiveCard`, `WordCaption`, `HudCam` (the virtual camera), `DepthStack` (the blur/dim compositor), `DirectionalBlur` (motion blur). |
| `src/pipeline/` | The planner: `tag.ts` (a deliberately simple, inspectable regex tagger for what each sentence is about), `plan.ts` (scores every device against every sentence and picks winners), `AutoScene.tsx` (renders the resulting plan). |
| `src/demo/` | Example compositions, including `AutoDemo` (the planner running end to end). |

**How to run it.**

```bash
pnpm start                                    # opens Remotion Studio
pnpm exec remotion render src/index.ts AutoDemo out/auto.mp4 --color-space=bt709
```

**Key doc file.** `PIPELINE.md` walks the whole flow from shooting the footage through
transcribing, tagging, planning, and rendering. `DECISION-RULES.md` explains the reasoning
behind exactly when each device is allowed to fire. `README.md` in that folder has the full
component reference table.

## yt-automation

**What it's for.** The reusable "2.5D parallax" camera engine: a fake sense of 3D depth built
from flat, ordinary 2D image layers, each moving at its own speed as one single camera value
changes. Used for full-screen explainer scenes where the speaker is off camera entirely. This is also
where `dynamic-edit`'s optional full-screen depth scene borrows its camera *feel* from
(though not its actual 3D code, that lives in a different project, see the top-level README's
"what is NOT in here" section).

**What's inside.**

| Path | What it holds |
|---|---|
| `src/engine/` | The actual motion machinery: `Camera.tsx`, `Layer.tsx`, `theme.ts`. |
| `src/components/` | Building blocks placed on layers: `Plate` (a generated image placed in the scene), `TextIn`, `Callout`, `Counter`, `DrawOn`. |
| `src/scenes/` | Built example scenes from past productions, including `FactoryRun.tsx`, the reference scene the blueprint below was proven on. |

**How to run it,** from `package.json`:

```bash
npm start           # opens Remotion Studio
npm run render       # renders "EngineDemo" to out/engine-demo.mp4
```

**Key doc file.** `MOTION-BLUEPRINT.md` is THE reference for how this camera work feels: the
layer stack and speed ratios, the coordinate math, the different camera moves (push, pull,
travel, crane, drift), the "motion floor" rule that nothing is ever allowed to sit
perfectly still, and a QA checklist. It contains no actual 3D code (no three.js), the depth
is an illusion built entirely from 2D layers moving at different rates.
