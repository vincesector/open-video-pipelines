---
name: frame-by-frame-animation
description: Plan, generate, assemble and verify illustrated frame-by-frame animation from a brief, storyboard, image or motion-reference video. Use for hand-drawn, painted, cutout or AI-assisted 2D animation where individual drawings or PNG frames are part of the deliverable. Use /video-editor or /dynamic-edit instead when the job is cutting or captioning existing footage.
---

# Frame-by-Frame Animation

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.

Build the motion before polishing the pictures. Animation design, image generation,
compositing and encoding are separate passes with approval gates between them.

Everything below the line marked CLAUDE SPECIFICS is what a Claude Code environment needs
on top of the host-neutral method above it.

## Route the task

1. Inspect every supplied reference before planning. Probe duration, resolution and frame
   rate, extract native frames, build contact sheets. `scripts/analyze_reference.py` does all
   of it in one call.
2. Choose the production method by **what changes shape**:
   - **Rigid or cutout:** generate stable assets once, animate transforms in code.
   - **Articulated or deforming:** author distinct keys and breakdowns. Transform
     interpolation will not solve anatomy.
   - **Organic or metamorphic:** straight-ahead pass, but hold the planned silhouette,
     path and duration.
   - **Hybrid:** split the independently moving parts and use a different method per layer.
     **Most real jobs are hybrid, and saying so early is what keeps the frame budget sane.**
3. Read `references/ai-assisted-rendering.md` before writing a single prompt.
4. Read `references/production-workflow.md` for x-sheets, layout and QA.
5. Read `references/research-synthesis.md` only to explain or revise the principles.

## Non-negotiable controls

- Define the action as beats, not as a pile of frames.
- Approve readable key poses and at least one high-information breakdown before inbetweening.
- Timing says when events happen. Spacing says where successive drawings sit. They are
  separate decisions.
- Plan the path of action and the component arcs. Track grounded contacts to stop sliding.
- Anchor construction volumes, proportions, palette, line weight and lighting across frames.
- Holds are intentional exposures. More drawings do not automatically improve motion.
- Choose ones, twos or threes per action or per layer, never as a global style rule.
- Separate intentional line boil from model drift. Contours may wobble; mass, landmarks and
  contacts may not.
- Author a breakdown by hand whenever adjacent keys change topology, occlusion or orientation
  enough that the transition is ambiguous.
- Reproduce a motion language, never an artist's signature or their characters.

## Production gates

Do not advance because files exist.

1. **Brief:** action, subject, style, dimensions, fps, duration, loop and delivery known.
2. **Blocking:** keys plus breakdowns read the whole action stepped, with no cleanup.
3. **Timing:** the x-sheet and animatic make weight, anticipation, impact and settle read.
4. **Consistency:** approved anchors exist before any inbetween is generated.
5. **Sequence:** `scripts/validate_sequence.py` passes. Contiguous, same size, coherent.
6. **Delivery:** encode with `scripts/encode_sequence.py`, then inspect the actual MP4 and
   representative full-resolution PNGs. Never claim frame QA from watching the encode alone.
   Also run the freeze gate from this repo:
   `python3 scripts/qa/dead_frames.py <final.mp4> --json <out>/dead_frames.json`.
   This animation has intentional held exposures (ones/twos/threes), so a flagged hold can be
   a deliberate hold, not a defect -- check each one against the x-sheet before calling it a
   problem.

---

# CLAUDE SPECIFICS

## Generating images from Claude Code

Claude Code has no built-in image generator. One option is the Codex CLI's image tool; any
other image generator works the same way as long as it accepts reference images. The
invocation below and its silent-failure modes are for the Codex CLI.

```bash
codex exec --skip-git-repo-check -c 'model_reasoning_effort="low"' \
  -i anchor.png -i motion-ref.png \
  -- "$PROMPT" < /dev/null > log.txt 2>&1
src=$(ls -t <your image generator's output folder>/*/*.png 2>/dev/null | head -1)
```

- **`-i, --image <FILE>...` attaches reference images.** Repeatable. This is the single most
  important flag in the whole workflow and it is the one that is easiest to miss.
- **The prompt MUST open by ordering the tool call.** Begin with *"Call the built-in image_gen
  tool exactly once to generate a single image, then stop. Do not use the shell, do not read
  files, do not write markdown, do not explain. Image: ..."* A prompt that opens with the
  description exits 0 and generates nothing.
- **Serialise generations.** Parallel calls make "newest directory" ambiguous.
- **`codex exec` is limited by the generator account's usage cap.** When it is exhausted the log says
  `You've hit your usage limit ... try again at HH:MM` and the run fails. Check for that string
  before assuming a prompt problem.

## THE METHOD: multi-pose sheets, chained by reference

**This is the difference between a coherent animation and a pile of unrelated drawings.** It is
not optional and it is not a nicety.

Do NOT generate one image per pose. Generate **one sheet containing many poses**, then extract
the cells. Poses drawn together in a single canvas share identity, line weight, proportion,
palette and lighting automatically, because they were literally drawn together. Poses generated
separately do not, no matter how carefully the prompt is repeated.

Then **chain the sheets**: the first sheet becomes the identity anchor for every later one, via
`-i`.

```
call 1:  -i reference-overview.png            -> 8 pose launch sheet     (motion reference only)
call 2:  -i launch-sheet.png -i overview.png  -> 8 pose catch sheet      (identity + motion)
call 3:  -i launch-sheet.png                  -> 12 pose prop turnaround (material anchor)
```

Three calls, twenty eight usable drawings, one consistent subject. Verified: this is exactly
how a hand-drawn coin-flip animation was produced.

Label every attached reference by its job in the prompt text: *"match the hand identity, cuff
and line treatment in the first attached image; use the second only for motion and camera
orientation, not for style."* An unlabelled motion reference will silently overwrite the
approved character.

### Failure mode this replaces

**Independent text-to-image, one call per pose, no anchor.** It is the pattern the research
section already names, and it produces four different hands that happen to share a prompt.
Directly observed: a five-call independent run beside a three-call chained-sheet run of the
same brief, and the independent one was visibly worse in identity, line quality and finish.

## Writing the style brief

**Quality gate before building animated scenes.** Ask honestly: is the animation
I've planned enough to make this video great, not just fine? If yes (it already has a clear idea,
depth, 3D, real motion craft), build it and don't search anything. If no, first think how to improve
it or what new animation would lift it. Only if you still need ideas, look on the web for public
showcases of AI-built videos and product launch films.

Search once per piece, pull two or three references, then go build. Don't go back online on every
iteration. Borrow the technique, not the whole look, and skip anything made with AI video
generators. If you did search, name the references in the plan.

The style brief is the highest-leverage text in the job. Two rules learned the hard way:

- **Never write "rough", "sketch", "quick", "animator rough", "no shading" or "hollow
  interiors" unless a genuinely unfinished look is the deliverable.** Ask for the finished
  thing: *"a finished ink and graphite illustration, confident varied line weight, cross
  hatching and stippling modelling the form, soft grey wash giving real volume, a neat folded
  shirt cuff."* Asking for a rough returns a rough, and no amount of compositing rescues it.
- **Specify the ground.** A warm ivory or recycled-paper field reads as drawn. Flat neutral
  grey reads as a placeholder.

## Staging is animation too

Generating good drawings and then pinning them to one spot wastes them. Move the subject
between beats: enter low left, rise, catch centre, settle right. Give a travelling prop a
motion trail on its fastest segment, and a rim or edge detail so it reads as an object rather
than a filled shape.

## Getting transparency

Image generators here do not emit reliable alpha. Ask for the subject on a flat pure green
field and key it:

```bash
magick raw.png -fuzz 28% -transparent 'srgb(0,177,64)' \
  -channel A -morphology Erode Octagon:1 +channel keyed.png
```

The 1px erode is what kills green fringing on antialiased edges. Raising fuzz alone does not,
because the fringe is a real white-to-green blend on fully opaque pixels.

**On a light-line-art style, keying is often the wrong tool.** If the drawing is dark ink on a
light field and the target is a dark video, a `negate` plus a 180 degree hue rotation inverts
the line art while leaving a single coloured prop its original colour, because greyscale is
hue-neutral. Verified on a coin-flip animation.

## Frame budget, and the hybrid split that makes it possible

A 4 second action at 30fps is 120 display frames. You cannot generate 120 coherent drawings.
Split by what actually deforms:

| Layer | Method | Generations |
|---|---|---|
| Rigid prop that only rotates or travels | one turnaround sheet, cycled and transformed in code | 1 |
| Hand or body at distinct states | one drawing per state | 3 to 6 |
| Background | one plate | 0 to 1 |

Six to eight generations covering a hundred-plus display frames is the normal shape of a
successful job here. If a plan needs more than about twelve, the layer split is wrong.

## House rules that apply to every animation

- **This skill is how the no-code-drawn-assets rule gets satisfied.** Objects, icons, characters and props are
  generated images. Code does motion, text, UI, containers and charts. A code-drawn object is
  the fastest route to rejection.
- **Source before you generate.** The user's own asset library first (`brand.icons_dir` in the
  config; search file names in the user's language too), then Wikimedia for any real brand mark,
  and only then generate. A generated approximation of a real logo reads as recognisably wrong.
- **Concept frames are the target look, never final art.** When generating concept or storyboard
  frames, put the build pipeline's limits in the prompt (simple stylized geometry, few hero props,
  no realistic simulations, no dense clutter) and audit every frame as buildable, needs simplifying,
  or not buildable before showing it.
- **No em dashes** in any on-screen text.
- **Nothing sits on the speaker's face** if the animation composites over them. Prefer shrinking or moving the graphic over rotoscoping around the face.
- **Clean up intermediates when the job ships.** Nobody wants folders of working PNGs that
  will never be opened. Work inside `$CLAUDE_JOB_DIR/tmp` so cleanup is one `rm -rf`, and keep only
  the final render plus anything explicitly asked for. Confirm before deleting anything that
  took real generation time and might be reused.

## Handing off into a video

A finished sequence usually becomes a `cutaway` in `/dynamic-edit`, or a composition in
your own Remotion project. Match the host timeline's fps, render opaque unless the host
needs alpha (this machine cannot write VP9 alpha; use a PNG sequence instead), and put the
file where the plan's `clip` name expects it.

## Default deliverables

Motion analysis and beat map · style anchors and key-pose sheets · exposure sheet ·
contiguous numbered PNGs · silent MP4 unless audio was asked for · contact sheets and a
validation report · a short production note recording prompts and known limitations.
