# Research Synthesis

Read this when explaining why the workflow works or revising its principles.

## Findings that change production decisions

1. **Frame-by-frame does not mean beginning at frame one and drawing forward.** Disney describes strong poses first, rough animation next, then model-preserving cleanup and missing inbetweens. Krita documents the same key-pose-to-inbetween workflow.
2. **A breakdown carries mechanics, not just position.** It explains weight shift, order of movement, arc, occlusion, distortion, and how one key becomes the next.
3. **Timing and spacing are separate controls.** Timeline placement determines when the action happens; the spatial distances between successive drawings determine acceleration, impact, floatiness, and texture.
4. **Exposure is local.** Ones, twos, threes, and holds can mix within a shot and even across layers. Faster display cadence is not inherently better animation.
5. **Arcs are plural.** The main body, head, hands, hips, prop, and secondary parts may each travel on related but distinct arcs.
6. **Consistency comes from construction and comparison.** Simple volumes, model sheets, landmarks, flipping, onion skinning, and planted-contact guides outperform intuition alone.
7. **Cleanup is interpretive.** It must preserve the rough's energy while stabilizing the model; making every contour mechanically perfect can sterilize the motion.
8. **Line boil and inconsistency are different.** Boil is bounded surface variation over a stable object; drift changes the object itself.
9. **AI generation needs temporal scaffolding.** Reference identity, pose, and cross-frame continuity are distinct problems in the research literature. Independent full-frame generation leaves all three underconstrained.
10. **QA needs multiple views.** Normal-speed playback judges feel; stepped playback and contact sheets reveal spacing, model drift, broken contacts, and single-frame defects.

## High-signal sources

- [Disney Animation — Hand-Drawn Animation](https://www.disneyanimation.com/process/hand-drawn-animation/): official studio overview of poses, roughs, cleanup, on-model drawing, and inbetweens.
- [Krita Manual — Animation with Krita](https://docs.krita.org/en/user_manual/animation.html): keys, inbetweens, storyboards, animatics, onion skins, held frames, and contact guides.
- [Adobe Animate — Frame-by-frame animation](https://helpx.adobe.com/in/animate/desktop/animation/frame-by-frame-animation.html): each changed image is a keyframe; onion skinning supports neighboring-frame comparison.
- [D'Source / IDC IIT Bombay — Exposure Sheet Conventions](https://www.dsource.in/course/exposure-sheet/conventions): 24 fps conventions, ones, twos, mixed exposure, and holds.
- [John Lasseter — Principles of Traditional Animation Applied to 3D](https://www.cs.utexas.edu/~fussell/courses/cs384g-fall2011/projects/animator/lasseter.pdf): medium-independent application of classic animation principles.
- [Richard Williams — The Animator's Survival Kit excerpt](https://d1b10bmlvqabco.cloudfront.net/attach/hzacuh48ewd5wy/grqphq0hpmb/hzimwnw6jr63/willams01basics.pdf): timing and spacing as foundational controls.
- [Toniko Pantoja — The Art of Inbetweening: Timing Charts](https://www.youtube.com/watch?v=86tqKH3zxuM): how charts change spacing, favors, slow-ins, slow-outs, and the feel between identical keys.
- [Toniko Pantoja — Keep Your 2D Animation Consistent and Solid](https://www.youtube.com/watch?v=vsZCr0xcke0): construction volumes, arcs, place-and-trace comparison, tie-downs, and model sheets.
- [Aaron Blaise — How to Flip Paper + Inbetween](https://www.youtube.com/watch?v=sEVpPYD306k): inbetweening by flipping before/current/after drawings, not transparency tracing alone.
- [Aaron Blaise — Animating with Arcs](https://www.youtube.com/watch?v=GHf8ie4Nq9Y): component arcs and their role in fluid, dynamic motion.
- [Alex Grigg — How to Keyframe Like a Pro](https://www.youtube.com/watch?v=E-sF_1FgpJw): posing, timing, spacing, stepped blocking, high-information breakdowns, and recursive gap filling.
- [Alex Grigg — Animate Better without Working Harder](https://www.youtube.com/watch?v=zzc3oYtkN48): volume overlays, model sheets, flipping without onion skin, contact guides, and rough timing critique.
- [Animation Mentor — Five Steps for Effective Blocking](https://www.animationmentor.com/blog/5-key-steps-for-effective-blocking/page/5/?et_blog=): reference, thumbnails, frame-number planning, exaggeration, and timing refinement.
- [Animation Mentor — Body Mechanics](https://www.animationmentor.com/blog/animation-tips-tricks-what-makes-or-breaks-a-good-body-mechanics-shot/): breakdowns explain why and how an action moves between keys.
- [Animation Mentor — Slow In and Slow Out](https://www.animationmentor.com/blog/slow-in-and-slow-out-the-12-basic-principles-of-animation/): timing versus spacing and alternatives to overly smooth motion.
- [Eric Goldberg interview, Animated Views](https://animatedviews.com/2008/eric-goldberg-animation-book-interview/): authored character behavior, timing, and nuance.
- [Animate Anyone, CVPR 2024](https://openaccess.thecvf.com/content/CVPR2024/html/Hu_Animate_Anyone_Consistent_and_Controllable_Image-to-Video_Synthesis_for_Character_Animation_CVPR_2024_paper.html): appearance reference, pose control, and temporal continuity as separate model components.
- [LATENTMAN, CVPR Workshops 2024](https://openaccess.thecvf.com/content/CVPR2024W/GCV/html/Eldesokey_LATENTMAN_Generating_Consistent_Animated_Characters_using_Image_Diffusion_Models_CVPRW_2024_paper.html): broad style can remain while fine details drift; correspondence and cross-frame alignment improve consistency.
- [BetweenIT, Disney Research](https://media.disneyanimation.com/uploads/production/publication_asset/120/asset/Whi10.pdf): artist-created breakdowns are needed for difficult topology changes.

## Practitioner corroboration

Forum discussions consistently distinguish timing from spacing, recommend rough passes before cleanup, and warn that line boil is acceptable only when volume remains stable. These are useful practice signals, not the basis for hard rules:

- [11 Second Club — Timing and Spacing](https://11secondclub.com/forum/d/4319-animation-principles-timing-spacing)
- [11 Second Club — Key Placement and Timing Charts](https://11secondclub.com/forum/d/33364-i-got-some-newbie-questions-about-key-placement-and-timing-charts-)
- [Reddit / r/animation — Production process](https://www.reddit.com/r/animation/comments/188ty88)
- [Reddit / r/animation — Consistency discussion](https://www.reddit.com/r/animation/comments/1gut8wx)
- [Reddit / r/animation — Line-boil critique](https://www.reddit.com/r/animation/comments/utxx40)

## Boundaries and uncertainty

- There is no universally correct drawing rate. Choose cadence from motion readability and desired texture, then test it.
- Physics references help with arcs, force, and weight, but stylization may intentionally break physical accuracy.
- AI-video papers establish failure modes and useful control categories; they do not prove that a generic still-image generator can reproduce their specialized temporal architectures.
- Fully independent AI frames may be appropriate for unstable, dreamlike, or metamorphic effects. They are a poor default for stable character acting or precise prop interaction.
