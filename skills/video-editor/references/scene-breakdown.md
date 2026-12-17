# Scene breakdown: the scene funnel

Phase 3 of the pipeline. Input: the audited transcript, `transcript.repaired.json` when it exists, else `transcript.json` (word-level timestamps) and the content summary from intake. Output: `edit/scene-plan.json` (machine schema, shared by every style) and `edit/scene-plan.md` (human-readable, the user reviews this if asked).

## Step 1: divide into scenes

Walk the transcript and mark scene boundaries at natural beat changes: topic shifts, new claims, new visual subjects, punchlines, transitions. Every scene anchors to real word timestamps. Never invent a boundary that doesn't land on a transcript word.

**Cap at 10-12 scenes.** If the natural breakdown produces more, consolidate adjacent beats that share a visual idea rather than force extra scenes. If consolidation would lose something real, stop and ask the user before proceeding. Don't quietly balloon past the cap.

## Step 2: the funnel, per scene, IN ORDER

Do not skip steps or reorder them. Motion is the last thing you plan, not the first.

**(a) Visual idea.** What single idea illustrates this script beat? State it in one sentence tied to the anchor words. If you can't state what the visual is for, the scene doesn't need one. It needs captions and nothing else.

**(b) Split into multiple assets.** Never plan one flat image for a scene. A flat image is a single plane: it cannot push, cannot occlude, cannot parallax. Break the idea into separate subjects/objects/backgrounds that will each be their own generated asset. Example: "a phone showing a fake email" becomes `phone` (mid), `email-content` (its own layer if it needs to occlude), `desk-background` (bg), maybe a `warning-icon` (fore accent), not one composed illustration.

**(c) Assign depth layers, plan occlusion.** Each asset gets a `role`: `fore` | `mid` | `bg` and a numeric `depth` (see `depth-compositing.md` for the parallax math). Then plan at least one occlusion pair per scene: which layer passes in front of which. Text/numbers CAN and should render behind a subject when it reads better; that reads as depth, not as a mistake. Write the occlusion as `occludes: [layer_id, ...]` on the occluding layer.

**(d) Plan the set as ONE cohesive whole.** Before any prompt gets written, lock a `treatment` block once per project (palette, texture, line/illustration style, lighting) and reuse it verbatim in every asset in every scene. Assets generated with drifting wording will not match; this is the single biggest cause of a set that looks like stock art glued together. The treatment block lives once in `scene-plan.json` at the top level and gets quoted into every asset prompt in phase 5 (see `asset-generation.md`).

**(d2) Depth and motion ship in the first render.** Never patch them in after feedback. Every element must mean something in the script or be cut. A cursor graphic clicks with the tip of the arrow: place the tip inside the target and check it on a zoomed still.

**(e) Only now plan motion.** Entrances (which layer enters when, tied to which anchor word), idle wiggle (which layers get it, amplitude by depth tier), annotations (arrows/underlines/circles, only if they point at something specific), camera push or zoom-pulse beats. Motion decisions reference the layer stack already built in (b)-(c); they don't create new layers.

## Hard rules

- **Every visual element must mean something in the script, or it gets cut.** An arrow, icon, or accent with no corresponding claim in the transcript is noise. Remove it. This includes decorative flourishes added "because the frame looked empty."
- **No empty frame regions.** If a region of the frame is dead after the layer stack is placed, fill it with a caption, a ticker, or make an existing asset larger. Don't add a meaningless filler graphic to solve empty space.
- **Backgrounds are always static.** No traveling motion in the bg layer, ever. Texture-level boil (grain, breathing light) is fine, drifting/scrolling motion is not. See `depth-compositing.md`.
- Style-specific fields (motion-graphics `camera` keyframes, animated-overlays `overlays[]`) are NOT part of this file. They're added on top of the shared schema below, per `styles/_registry.md`. This file only covers the parts common to every style.

## Shared `edit/scene-plan.json` schema

```json
{
  "treatment": "one paragraph, reused verbatim in every asset prompt: palette, texture, illustration style, lighting",
  "style_id": "motion-graphics",
  "scenes": [
    {
      "scene_id": "scene-01",
      "t_start": 0.0,
      "t_end": 4.2,
      "anchor_words": ["fake", "email"],
      "intent": "one sentence: what this scene proves or shows, tied to the script beat",
      "layers": [
        {
          "layer_id": "phone-mid",
          "role": "mid",
          "depth": 400,
          "asset_prompt_direction": "a smartphone screen showing a suspicious email, three-quarter angle",
          "occludes": ["desk-bg"],
          "motion_notes": "enters on anchor word 'email', settles, idle wiggle amp 1.0"
        }
      ]
    }
  ]
}
```

`layer_id` naming: `<subject>-<role>` (e.g. `phone-mid`, `warning-fore`). `depth` is a positive number in the same units as `depth-compositing.md`'s `FOCAL=1000` (0 = camera plane, larger = further away). Style-specific top-level fields (`camera`, `overlays`, `base_plate`) attach alongside `scenes` per the style file; see `styles/_registry.md`.

## `edit/scene-plan.md`

Human-readable mirror of the same plan, one section per scene:

```markdown
## scene-01 (0.0s to 4.2s), anchor: "fake email"
Intent: show the fake-email vector before the video names the scam.

Layers (fore -> mid -> bg):
- warning-fore (depth 150): red exclamation icon, occludes phone-mid, enters on "fake"
- phone-mid (depth 400): phone showing suspicious email, occludes desk-bg, enters on "email"
- desk-bg (depth 900): blurred desk surface, static

Motion: phone pops in on "email", warning icon pops in 4 frames later, both idle-wiggle at low amplitude, camera push 0.03 across the scene.
```

Write both files together. The JSON drives every downstream phase; the Markdown is the review artifact.
