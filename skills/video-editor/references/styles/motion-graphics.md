# Style: motion-graphics

Full Vox-style generated scenes. No live footage: every frame is a composited stack of generated assets, native Remotion text, and a moving camera. Fullscreen is normal; it IS the frame.

## Scene-plan additions

On top of the shared `scene-plan.json` schema (`scene-breakdown.md`), each scene adds:

```json
{
  "camera": {
    "keyframes": [
      {"t": 0.0, "x": 0, "y": 0, "zoom": 1.0},
      {"t": 4.2, "x": 60, "y": -20, "zoom": 1.035}
    ],
    "zoom_pulses": [
      {"anchor_word": "million", "scale": 1.12, "hold_s": 0.4}
    ]
  },
  "layers": [
    {
      "layer_id": "headline-text",
      "role": "fore",
      "depth": 50,
      "is_display_text": true,
      "text_content": "ONE FAKE EMAIL",
      "occludes": ["phone-mid"],
      "motion_notes": "fast spring entrance on scene start"
    }
  ]
}
```

- `camera` is either a slow push (keyframes, feeds `useCameraRig`, push amount 0.03-0.045 over the scene) OR discrete `zoom_pulses` on anchor words (feeds `ZoomPulse`, beat-synced). Pick one per scene, don't stack both on the same axis.
- **Every scene MUST have at least one occlusion pair.** If step (c) of the scene-breakdown funnel didn't produce one, go back and add a layer that occludes rather than skipping this. Occlusion is what sells depth in a static-camera glance.
- **Layer stack: 3-6 assets per scene.** Fewer than 3 rarely gives you an occlusion pair or a cohesive set; more than 6 usually means the scene should split.
- **On-screen display text is its own layer, rendered natively in Remotion** (fonts from `engine.tsx`: Anton for display, HankenGrotesk for body, SpaceMono for kicker/ticker), never baked into an image_gen asset. Text gets a `depth` like any other layer, so it can sit in front of or behind cutouts.

## Brief format (phase 4), Gate 1

ONE composed concept image per scene, generated via image_gen. This is a cheap static mock of the full scene as it will look mid-motion: every layer in position, all display text visible (even though text renders natively later, the mock proves the composition before you spend on real assets), correct depth ordering, correct treatment.

Prompt shape:

> "A single static frame of a motion graphics scene: [layout description naming every layer, its position in frame, its size, and what occludes what, in the locked treatment/palette]."

Approve or reject the whole composition here (layout, occlusion read, text placement) before decomposing into per-asset prompts in phase 5. One revision max per scene (per `qa-gates.md`).

## Composition

Renders through a `SceneStage` component, one per scene, assembled per `depth-compositing.md`:

- Camera rig (`useCameraRig` + `Layer`) wraps every layer except the background.
- **Background renders OUTSIDE the camera transform, always.** This is the single load-bearing rule. Get it backwards and the whole scene looks like it's zooming into a hole instead of moving through space.
- Cutout layers (`Cutout` from `engine.tsx`) get `useWiggle` idle life, quantized to 12fps steps (`Math.floor(frame/2.5)*2.5`, matching the stop-motion feel of the source pipeline), amplitude scaled by depth tier.
- Display text uses fast springs (stiffness ~150, damping ~11 per `useStutterPop`) for entrance pops, never `damping:200`. That setting is reserved for the camera, which must stay the smooth mover.
- Annotations (arrows, underlines, circles) draw on with `strokeDasharray`/`strokeDashoffset` (`DrawPath` pattern), eased `inOut(cubic)`, timed to the anchor word they explain.
- Scenes hard-cut on the anchor-word times from `scene-plan.json`. No crossfades between scenes in this style.
- Fullscreen assets are allowed and expected. A bg or mid layer can fill the frame; that's normal here, unlike animated-overlays.

## QA deltas for Gate 3

On top of the universal Gate 3 checklist in `qa-gates.md`, check:

- Parallax reads at a glance on the 1fps sweep: near layers visibly move/scale more than far ones during any camera push.
- Camera push is eased, never linear-feeling on playback (spring/interpolate curve, not a raw frame-to-scale ramp).
- Occlusion is visually correct: the layer marked as occluding truly overlaps and truly reads as in front, not just z-index-correct with a gap.
- No dead frame regions. Every quadrant of the 1080x1920 (or 1920x1080) frame has either an asset, text, or intentional negative space that reads as breathing room, not an accidental hole.
- Every accent (arrow, icon, annotation) still traces to a script beat. If QA can't name what it's pointing at, cut it.
