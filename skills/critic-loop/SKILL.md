---
name: critic-loop
description: Fresh-critic review loop and build brief for any visual build (graphics, dynamic edits, video-editor scenes, code animations, three.js, Blender). For 3D or animation of anything that exists in the physical world (a product like a laptop or a phone, a hand or finger, a person, real motion like walking, eating or talking), it starts with a real-world reference pack (photos, stock footage frames, schematics, any license, reference only). The builder never grades its own work; a new critic with no access to the builder's reasoning answers a fixed form (yes or no, at most 5 ranked faults, blocking or minor), with blind A/B against real references and capped rounds (2 small, 5 hero). Also carries the brief template (first-reply three lines, STATUS.md and DECISIONS.md, facts file, grey boxes first, five-second first run, quality bar, honesty block). Use when starting a build that will be shown to the owner, when a pipeline says "run the critic loop", or when the user says "critic loop", "get it critiqued", "blind A/B this" or "use the brief template".
---

If the user config (`python3 scripts/lib/vp_config.py --get rules_overlay`) names a rules overlay file, read it before planning; its rules win over the defaults here.

## First run: brand kit

Check `python3 scripts/lib/vp_config.py --kit-status`. If it prints `unasked`, run the "Brand kit first run" procedure in `AGENTS.md` before planning. Always read the kit's `BRAND.md` (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`) and the merged config (`vp_config.py --json`) before planning and before rendering, and obey its Never list.

# Critic loop

On Windows, read "For the agent" in `docs/WINDOWS.md` of this repo first: commands go through `vp.cmd`.

Adapted from a public three.js build prompt by everestchris6 (x.com/everestchris6/status/2121268001521762411).

Why: the builder's own checks pass things a fresh critic rejects in minutes. The builder knows what it
meant, so it sees what it meant. A critic who only sees the pixels sees what the viewer sees.

Two parts:
1. **The brief** (`templates/BRIEF.md`): how a build starts and what it must hold. Copy it into the
   project folder and fill it before the first render.
2. **The loop** (below, plus `templates/CRITIC_PROMPT.md` and `scripts/blind_ab.py`): how every render
   gets judged before the owner sees it.

House rules this skill does NOT restate (read them, they still apply), all in `HOUSE_STYLE.md` at the repo root:
- Frame sweeps, 5 fps transitions, blank-frame scan, file size tell: "Delivery and QA".
- No invented numbers, product facts checked against live data: "Scripts" and "Delivery and QA".
- The opening frame of a talking head is the speaker's face: "Layout and text".
- Pipeline-specific gates: dynamic-edit `references/qa.md`, video-editor `references/qa-gates.md`.

The critic loop runs AFTER those objective gates pass. Scripts catch measurable faults; critics catch
the ones only a viewer notices.

## Step 0: real-world reference pack (3D or animation of anything real)

Why it exists: a film once shipped a laptop that was too thick, an invented key on the keyboard and a
fingertip that did not look human. Before modelling or animating anything that exists in the physical
world, collect what it really looks like and how it really moves.

**When:** a real product (laptop, phone, security key, card, coin), a body part (hand, finger, face), a
person, or real motion (walking, eating, typing, pressing a button, two people talking, a lid opening).
**Skip** for abstract or brand-only pieces (a logo coin, charts, invented characters): there is nothing
real to match.

**What, in `refs/real/` in the project (or the day folder):**
- 10-30 images: manufacturer photos, press kits, teardowns, image search, stock sites (Pexels, Unsplash,
  Shutterstock or Getty previews).
- Frames from real footage of the same action. Ads, product videos, YouTube and stock clips:
  `yt-dlp -f "bv[height<=1080]" -o clip.mp4 <url>`, then `ffmpeg -i clip.mp4 -vf fps=4 f_%03d.jpg`. Keep the
  frames that show the key poses: contact, peak, release.
- Measurements with a source: spec sheets and design drawings (manufacturers publish accessory design
  guidelines with exact device drawings), so proportions come from numbers, not memory.
- Download a ready 3D model of the object if a good one exists (Sketchfab, CGTrader free, BlenderKit). It
  beats scripting the object from scratch.

**License does not matter here.** These are references, never shipped in a frame, so non-commercial,
watermarked and all-rights-reserved sources are all fine. (Assets that DO appear in the render follow their
own license rules; log those in the LICENSES table.) Downloaded files go in their own folder, and you never
run a script that comes with them.

**`refs/real/REFS.md`:** source URL per file, what it shows, the measurements, and 3-6 plain rules read off
the refs (for example: "the pad touches the key, the nail ends behind the fingertip"; "the fingerprint key
is the square key at the top-right of the function row"; "a heel strike lands before the toes").

**How it is used:**
- the builder works from it, and renders side-by-sides (ours next to the matching ref) before any critic;
- the critic gets the refs as the "bar" and runs blind A/B with them (below);
- the critic is asked "what would someone who owns or does this notice is wrong?".

## The loop

1. **Build, then prove with a render.** Stills at frame 0, every landing and the last frame, plus a 5 fps
   sheet around each transition (see "Delivery and QA" in `HOUSE_STYLE.md`). Critics judge rendered
   pixels, never code, plans or descriptions.
2. **Spawn a fresh critic.** A brand-new subagent with no conversation history.
   - Claude Code: Agent tool, `subagent_type: "general-purpose"`, the strongest model available (visual
     judgment). **Never `fork`**: a fork inherits the builder's whole context, which defeats the point.
   - Other agents: a new worker with only the files listed below.
3. **The critic gets exactly these things** (fill `templates/CRITIC_PROMPT.md`):
   - the artifact: paths to stills, sheets or the mp4;
   - the bar: reference paths (real work we are measured against) and their numbers from the brief;
     for real-world objects or motion, the `refs/real/` pack and its REFS.md rules (step 0);
   - the rules: the quality bar below plus the house rules that apply to this piece;
   - the brand kit, as part of the bar: the kit's `BRAND.md` and its Never list (folder from `python3 scripts/lib/vp_config.py --get brand.kit_dir`; skip only when `--kit-status` is not `configured`). The critic faults off-brand colour, type, wordmark use and caption style as BLOCKING when they break the kit;
   - the last critic's report (round 2 onward), so it can check the fixes;
   - a "do not fault" list: things the owner approved or that are deliberate (their framing, the brand
     palette, a style choice they picked).

   **Never** the builder's reasoning, plan prose, chat history, "what I was going for", or excuses.
4. **Fixed form back** (enforced by the prompt):
   - Verdict: `YES` (ship-ready against the bar) or `NO`.
   - At most 5 faults, ranked worst first. Each: number, `BLOCKING` or `MINOR`, timestamp or still name,
     what the viewer sees, and the smallest change that fixes it.
   - Nothing else. No praise, no summary.
5. **Fix, then verify with a NEW critic.** Fix the blocking faults first. The next round goes to another
   fresh critic, never the same agent, with the previous report attached. Component first (one scene,
   the hero asset), then the whole piece.
6. **Caps.** 2 rounds for a small piece (one graphic, an insert, a caption pass). 5 rounds for a hero
   (a launch film, a long-form opener, a new style). A part still weak after two critics gets designed
   around: hide it, shorten it or cut the beat. Do not keep polishing it.
7. **Report honestly** (see Honesty). If no critic ever said YES, say so to the owner in the first line.

Put each report in the project as `critic/round_N.md`. They are the record of what was checked.

## Realism threshold for 3D

The bar for 3D is **premium CG**, a good product render or keynote animation, not "indistinguishable
from a photo". A critic that blocks a piece for being recognisably CG is too harsh: nobody can simulate
absolute realism, and the viewer does not ask for it.
- BLOCKING only for what a normal viewer notices at phone size, in motion: wrong shape or proportion against
  the step-0 rules (thickness, key layout, nail on the key), a body part that looks broken or creepy, broken
  transitions, frozen shots, unreadable text, house-rule breaks.
- Surface realism (pores, micro texture, CG skin, slightly clean materials) is MINOR at most. Only MINOR faults
  left means YES.
- Blind A/B still finds the biggest gap, but it is not a pass/fail gate unless the owner asks for photoreal.
- The critic prompt template carries this; put it in every critic brief for 3D.

## Blind A/B against real references

Use when the piece is measured against real work (a reference ad, a competitor graphic, real footage)
or when the question is "does ours read as real / premium".

```bash
python3 skills/critic-loop/scripts/blind_ab.py shuffle \
  --ours renders/stills/*.png --refs refs/*.jpg --out critic/blind_r1
# critic gets ONLY critic/blind_r1/ (numbered images + grid.jpg). The key is written next to it as
# critic/blind_r1.key.json; never pass that path to the critic.
python3 skills/critic-loop/scripts/blind_ab.py score \
  --key critic/blind_r1.key.json --guesses 3,7,12
```

- Ask the critic two things: which images it thinks are ours, and the **single biggest gap** between
  ours and the real ones. The builder fixes only that gap, then the next round.
- Realism bar (only when the owner asks for photoreal): a blind judge misses at least 2 of 20 of our stills (`score` prints the miss count). By default, blind A/B is used to find the biggest gap, not as a pass/fail gate.
- Use the same stills sizes and crops for both sets, and strip any watermark or logo that would give a
  reference away.
- Lighting and tone-map choices for a whole piece get settled by blind A/B once, before the critic rounds.

## Quality bar (films and animated graphics)

| Check | Bar | How to measure |
|---|---|---|
| Frozen time | no hold longer than 0.3 s unless it is a deliberate read-hold the owner approved | `python3 scripts/qa/dead_frames.py out.mp4 --max-hold 0.3` (animation only, not talking heads) |
| Smooth slow motion | a slow zoom or drift on text moves every frame, evenly: no stall-then-jump steps (text must not look like it is "coming out of a step"). Build rule: any layer that scales or moves by sub-pixel amounts gets `scale(...) translateZ(0)`, `willChange: "transform"`, `backfaceVisibility: "hidden"` | `python3 scripts/qa/smooth_motion.py out.mp4 --box x0 y0 x1 y1 --to <frame before the end card>` on the headline box; must print PASS (0 stalled frames, 0 uneven steps) |
| Frame zero | a finished picture, never a blank or half-built frame. Graphics: frame 0 = final state. Talking heads: the speaker's face | still at `--frame=0` |
| Text contrast | 4.5:1 or better against whatever sits behind it, on the brightest frame | WCAG ratio on the sampled text and background colours |
| Cuts on beat | cuts and landings on the music's beat grid, back-timed so the ending lands on the end card | `<venvs>/mlxaudio/bin/python3 scripts/qa/beat_grid.py track.wav --fps 30` (only when there is music; `<venvs>` is `python3 scripts/lib/vp_config.py --get paths.venvs`) |
| Sound off | a first-time viewer gets it with the sound off | critic question |
| Scope | one finished hero beats five started features; cut a weak beat, do not ship it | builder decision, logged in DECISIONS.md |

Interactive pieces (three.js scenes, games, demos): 60 fps, every frame under 12 ms, zero shader
compiles during play, download under 40 MB.

Critics cannot hear. A human picks music and signs off the mix; the sound gates are the scripts
(`soundkit.py audit`).

## Honesty block (paste into every report to the owner)

- Every number on screen comes from the facts file, or carries an "example" / "illustrative" tag.
- Say what was measured (with the number), what was not, and what nobody checked.
- A concept piece says so on screen.
- If the critics never said YES, say so plainly, with the open faults.
- Check every claim on the delivered file, not on the log or the plan.

## The brief, in short

Full template: `templates/BRIEF.md`. The parts that change how a build runs:
- **First reply is three lines:** what it will hold at the end, the one thing it must do, what it is
  leaving out.
- **STATUS.md and DECISIONS.md** in the project folder, current after every step, with percent done,
  so a new chat can resume from them alone.
- **Facts file is the only source of numbers.**
- **Five-second first run:** render a 5 s test through the whole chain (render, encode, colour tags,
  audio mux) before building the real thing.
- **Grey boxes end to end first:** a rough full piece with placeholder shapes and real timing, then take
  the one shot that will be shown to final, then the rest.
- **One paused timeline:** every state is a pure function of time (Remotion already enforces this).
- **Every feature is a switch** in one config, switched off rather than deleted.
