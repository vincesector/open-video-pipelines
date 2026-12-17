# Style registry: the extensibility contract

`SKILL.md` and the phase-2 interview never hardcode a style name. Both resolve the chosen style through this table only. Adding a style means adding a row here plus a file, nothing else in the skill changes.

| style_id | file | one-line descriptor |
|---|---|---|
| `motion-graphics` | `styles/motion-graphics.md` | full Vox-style generated scenes, camera push + occlusion, fullscreen allowed |
| `animated-overlays` | `styles/animated-overlays.md` | generated overlay assets animate in/out over live footage, never fullscreen, never over the face |

## To add a new style

1. Write `styles/<id>.md` following the shared template below.
2. Add one row to the table above.
3. Nothing else changes. `SKILL.md`'s phase table and the interview question both read style_id from this registry, not from a hardcoded list.

## Shared template every style file must follow

Each `styles/<id>.md` covers exactly these four sections, in this order:

1. **Scene-plan additions**: which extra fields this style bolts onto the shared `scene-plan.json` schema from `scene-breakdown.md` (that file defines `scenes[]`, `layers[]`, `treatment`; a style only ever adds fields, never redefines the shared ones).
2. **Brief format (phase 4)**: exactly what gets produced per scene for Gate 1, an image, text, or both. This is the cheap look-before-you-build artifact the user or the agent reviews before any asset generation spends money.
3. **Composition**: the Remotion stage component this style renders through, how it consumes `depth-compositing.md`'s camera rig and layer primitives, and any style-specific composition rules.
4. **QA deltas for Gate 3**: what this style checks on top of the universal Gate 3 checklist in `qa-gates.md`.

Every style is a thin skin over the same shared spine: `scene-breakdown.md` (scenes+layers), `depth-compositing.md` (camera+parallax+depth cues), `asset-generation.md` (brief-to-prompt-to-PNG), `remotion-gotchas.md` (render hygiene). A style file should never duplicate content from those four; it references them and adds only what's genuinely different.
