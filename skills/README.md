# skills/

A Claude Code "skill" is a folder with one file in it that matters, `SKILL.md`. Claude reads
that file before starting a task and follows it like a playbook: what questions to ask, what
commands to run, what order to do things in, and what rules it must never break along the
way. A skill either triggers automatically, because Claude recognizes the request matches it,
or explicitly, when you type `/skill-name` yourself.

`install.sh` at the repo root links every skill here into `~/.claude/skills`. Each skill reads
your own rules first: if your config (`python3 scripts/lib/vp_config.py --get rules_overlay`)
names a rules overlay file, its rules win over the defaults in the skill.

| Skill | Purpose | How you trigger it |
|---|---|---|
| `autocut` | Turns a raw talking-head recording into a clean pre-cut file: measures and fixes audio/video sync, removes silences, flags likely retakes. English and Portuguese. Feeds `dynamic-edit`. The sync check defaults to a MediaPipe mouth-movement detector; SyncNet is an opt-in extra. | Auto-triggers on "cut this", "clean this recording", "remove the silences and mistakes", "autocut", "prep this for dynamic-edit", or a raw recording handed over asking to get it ready, or `/autocut`. |
| `dynamic-edit` | Speaker-on-camera dynamic edit: punch-ins, offset reframes, head-tracked captions, rotoscoped depth, hero words behind the speaker, plus an opt-in full-screen 3D scene. | Auto-triggers on a request to make talking-head footage dynamic, or `/dynamic-edit`. |
| `video-editor` | Captions, overlays, reframing, and full Vox-style motion-graphics scenes for footage that is not a talking head. | Auto-triggers on most video-editing requests, or `/video-editor`. This is the one auto-triggering general video-editing skill. |
| `raw-edit` | Takes genuinely raw, uncut footage (retakes, false starts) plus a `script.md`, and turns it into a reviewable cut, then a styled edit. | Auto-triggers when raw footage plus a script is handed over, or `/raw-edit`. |
| `frame-by-frame-animation` | Plans, generates, assembles, and QAs illustrated frame-by-frame animation (hand-drawn, painted, or AI-assisted) from a brief, storyboard, or reference video. | Auto-triggers on a request for drawn/illustrated animation, distinct from cutting or captioning existing footage. |
| `critic-loop` | A fresh-critic review loop and build brief for any visual build: a new critic with no access to the builder's reasoning judges rendered stills against a fixed form before you see them, and 3D or physical-world animation starts from a real-world reference pack. The other skills call it as their last gate. | Auto-triggers when starting a build you will show someone, or on "critic loop", "get it critiqued", "blind A/B this", or `/critic-loop`. |

A typical chain is `autocut` (clean the raw take) then `dynamic-edit` (make it dynamic), with
`critic-loop` judging the result before delivery. `raw-edit` is the alternative entry when you
have a script to cut against, and `video-editor` covers everything that is not a talking head.
