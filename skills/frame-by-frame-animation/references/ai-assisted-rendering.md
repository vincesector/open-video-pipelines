# AI-Assisted Frame Rendering

Read this when generated raster art will be used for frames or movable layers.

## The operating model

An image generator is the drawing department, not the animation director. Give it approved visual and pose constraints; do not ask it to invent motion continuity independently across dozens of prompts.

Primary research on character animation adds dedicated reference, pose, temporal, or cross-frame mechanisms specifically because independent image diffusion does not reliably preserve identity, fine detail, or geometry over time. In an ordinary image-generation workflow, reproduce those controls operationally with anchors, grouped pose sheets, adjacent-frame references, separate layers, and explicit QA.

## Anchor pack before frames

Create and approve:

- subject/model sheet: front, three-quarter, profile, back when needed
- stable proportions and simple construction volumes
- face/hands/prop detail sheet when they matter
- palette/material/line-weight reference
- environment plate and lighting direction
- motion key poses in one coherent sheet when practical

Label every reference by purpose. A composition reference controls pose/camera/staging; a character reference controls identity/design; a style reference controls medium/palette/mark-making. Do not let a motion reference silently replace the approved character.

## Generation hierarchy

Prefer this order:

1. Generate a consistent anchor/model sheet.
2. Generate keys and high-information breakdowns as a grouped sequence or as edits grounded in the anchor sheet.
3. Approve anatomy, silhouette, volume, and action.
4. Generate inbetweens from the closest approved neighbors, including both sides when the tool supports multiple references.
5. Generate rigid props, texture cycles, shadows, and backgrounds separately when they move on different exposures.
6. Composite deterministically into the final canvas.

Avoid generating every complete frame from text alone. Use that only when deliberate instability or metamorphosis is part of the concept.

## Prompt contract

Every generation prompt should define:

- output type: single drawing, transparent cutout, pose sheet, turnaround, background, or texture cycle
- canvas and layout, including safe margins
- approved subject description and invariant details
- exact pose/action and camera/viewpoint
- medium, line, fill, palette, and background treatment
- what must match attached references
- what is allowed to change
- forbidden defects: extra parts, cropped extremities, changed costume/prop, text, grid labels, inconsistent light

Use one generation call per requested asset or coherent sheet. Save every accepted result in the project immediately and record the prompt/source references.

## Choosing sheet versus individual generations

Use a grouped sheet when shared context is more important than maximum per-pose detail: turnarounds, simple prop rotations, hand poses, mouth shapes, or a compact run of keys. Crop cells only after confirming none are clipped and the style/model is consistent.

Use individual referenced edits when the pose is complex, a sheet cell lacks resolution, or adjacent frames need precise continuity. Reattach the approved anchors and nearest temporal neighbors for each edit.

## Topology and occlusion

When a hand closes, limbs cross, an object changes sides, or a shape turns from face to edge, the correspondence between contours can become ambiguous. Author a breakdown that explicitly resolves the change. Do not rely on midpoint blending, morphing, or a generic inbetween prompt.

## Consistency audit

For each important subject, compare across frames:

- bounding box and center of mass
- construction landmarks and proportions
- silhouette at key poses
- feature count and placement
- prop dimensions and attachment/contact
- palette and line-value range
- cast-shadow and light direction

Correct the earliest drifting drawing, then regenerate descendants from the corrected anchor. Repeatedly correcting later frames without fixing the first divergence compounds drift.

## Evidence behind the method

- [Animate Anyone, CVPR 2024](https://openaccess.thecvf.com/content/CVPR2024/html/Hu_Animate_Anyone_Consistent_and_Controllable_Image-to-Video_Synthesis_for_Character_Animation_CVPR_2024_paper.html) separates appearance reference, pose guidance, and temporal modeling.
- [LATENTMAN, CVPR Workshops 2024](https://openaccess.thecvf.com/content/CVPR2024W/GCV/html/Eldesokey_LATENTMAN_Generating_Consistent_Animated_Characters_using_Image_Diffusion_Models_CVPRW_2024_paper.html) reports that cross-frame attention can preserve broad style while fine details still change, motivating explicit alignment and pixel-wise guidance.
- [BetweenIT, Disney Research](https://media.disneyanimation.com/uploads/production/publication_asset/120/asset/Whi10.pdf) notes that substantially different key topology needs an artist-authored breakdown before automated inbetweening can work reliably.

These papers use specialized models, so their implementations are not direct instructions for a general image tool. The anchor-and-neighbor workflow above is a production inference from the failure modes they document.
