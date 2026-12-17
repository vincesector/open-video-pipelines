# Style: animated-overlays

Generated assets animate in and out over the real, reframed talking-head/screenshare footage. The footage is the frame; overlays are guests in it, never the whole show.

## Scene-plan additions

On top of the shared `scene-plan.json` schema (`scene-breakdown.md`), each scene adds:

```json
{
  "base_plate": {
    "source": "reframed footage per layout-and-reframe.md, passthrough, no camera rig applied to this layer"
  },
  "overlays": [
    {
      "overlay_id": "stat-badge-01",
      "t_in": 12.4,
      "t_out": 15.8,
      "anchor_word": "million",
      "position": {"zone": "upper-right", "rect": [720, 260, 300, 220]},
      "max_area_pct": 0.18,
      "depth": 300,
      "asset_prompt_direction": "a red rectangular data-banner graphic, matches project treatment",
      "entrance": "spring, 0.35s",
      "exit": "ease-out fade + slight scale down, 0.3s"
    }
  ]
}
```

`rect` is `[x, y, w, h]` in output-canvas pixels; `zone` is a human-readable fallback name (`upper-right`, `lower-third`, `seam-above-cam-card`, etc.) for when an exact rect isn't pinned yet.

## Hard caps: never violate these

- An overlay **never exceeds ~40% of frame area** (`max_area_pct` field enforces this per-overlay; sum across simultaneous overlays should stay well under that too).
- **NEVER fullscreen.** This is the opposite of motion-graphics: the footage is always visible under/around every overlay.
- **NEVER over `face_zone`** from `layout.json` (produced in phase 0's layout sweep). Check the overlay's `rect` against `face_zone` before approving the brief; any overlap is a rejection, not a nudge.
- **Never over screenshare content that is currently being discussed.** If the transcript's anchor word is talking about what's on the shared screen, don't cover that screen with an overlay; put the overlay in dead space around it instead.

## Brief format (phase 4), Gate 1

**Text-only brief per scene. No image generation at this stage.** This brainstorm IS the Gate 1 artifact, cheaper than motion-graphics because there's no concept image to render.

Per scene, write out:

- Which overlays appear (list, referencing `overlay_id`).
- What each one shows (one sentence, concrete, not "a graphic," but "a red rectangular banner reading $275 MILLION STOLEN A YEAR").
- When (`anchor_word`, `t_in`/`t_out`).
- Where on screen (explicit rect or named zone, checked against `face_zone` and any active screenshare region).
- Why it earns its place: the transcript beat it illustrates. No transcript tie, no overlay.
- Entrance/exit animation (spring vs ease-out, rough duration).

Approve this text brief before any asset generation. One revision max per scene.

## Composition

- The footage plate renders at the bottom of the stack, full frame, reframed per `layout-and-reframe.md`. This layer is NOT wrapped in the camera rig from `depth-compositing.md`; it's a passthrough.
- `OverlayLayer` mounts each approved asset via Remotion `<Sequence from={t_in*fps} durationInFrames={(t_out-t_in)*fps}>`.
- Entrances are eased: spring (stiffness ~150, damping ~11-15, matching `useStutterPop`) or ease-out cubic, 0.3-0.5s. No linear pops.
- Settled overlays get a subtle `useWiggle` idle (lower amplitude than motion-graphics fore layers; these are guests in someone else's shot, not the whole scene).
- Shadows on overlays must be an **opaque offset flat duplicate shape**, never a blurred CSS `drop-shadow`/`box-shadow`. Those ghost as visible halos in an alpha-channel render (see `depth-compositing.md` gotchas and `remotion-gotchas.md`).
- Give overlays a slight parallax offset versus the base camera/zoom (if the footage has an active zoom from `zooms.md`) so they read as sitting IN the shot rather than pasted flat on top, using the same `depth`-driven parallax math as `depth-compositing.md`, just with a shallower depth range than a full motion-graphics scene.

## QA deltas for Gate 3

On top of the universal Gate 3 checklist in `qa-gates.md`, check:

- Bounding-box check per overlay: still under the area cap, still clear of `face_zone`, on the actual rendered frame (not just the plan). Layout can drift once real assets go in at their generated aspect ratio.
- Timing does not collide with captions. If `captions.md` is also running, an overlay and a caption line must not fight for the same screen region at the same timestamp.
- Overlays only appear during the exact runs they were planned for. No overlay bleeding into an adjacent scene from a rounding error in `t_in`/`t_out`.
