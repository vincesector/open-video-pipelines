# dynamic-edit

The pipeline for making a talking-head video, with the speaker on camera, feel alive instead of static.
It adds camera pushes, moments where the frame slides over to make room for a graphic,
captions that follow the speaker's head, a moment where a graphic passes behind them, a hero word that
appears behind them like a title card, and, optionally, a full-screen animated scene that
takes over from the speaker entirely for a few seconds.

**Use this one only when the speaker is on camera.** If the footage doesn't have the speaker in it, or the
job is just captions and simple overlays, that's `skills/video-editor` instead. If the
footage is raw and uncut (multiple takes, false starts), that's `skills/raw-edit` first.

## The workflow, plainly

**1. Footage must already be cut.** This pipeline does not remove silence, cut mistakes, or
retime anything. If the user hands over an unedited take, the pipeline stops and says so.

**2. Detect camera cuts first.** If the source footage switches between multiple camera
angles, everything downstream (tracking the speaker's head, matching a caption to a moving face) needs
to know exactly where those switches happen, or it gets confused across the cut. Single-angle
footage just returns "no cuts" and nothing changes.

**3. Transcribe and track.** Whisper produces a word-by-word transcript (not just
sentence-by-sentence), and a face-tracking pass records exactly where the speaker's head is in every
frame. Both are cheap to run, so both always run, even if the final plan ends up not needing
head-tracked captions.

**4. Write the plan, then stop. This is the approval gate, and it exists for a real reason.**
Before touching anything expensive, the pipeline writes out every planned effect (timestamp,
effect, and the one-line reason it earns its place, tied to something actually said in the
video) into `plan.json`, and shows the user a readable table of it in
`tools/edvid` (`localhost:4820`). Then it waits.

The reason this gate exists: cutting the speaker out of the frame so a graphic can pass behind him
("rotoscoping", covered below) costs roughly **2 minutes of GPU time for every 1
minute of footage** (Robust Video Matting; the previous engine was about 30). A bad guess about where that effect should go costs nothing to catch
while it's still a line of text in a plan the user can veto. The same bad guess caught only after
rendering costs an entire afternoon of re-processing. Nothing past this point runs until the user
approves.

**5. Scaffold and build.** Once approved, the plan is re-read fresh from disk, never trusted
from memory, since the user may have nudged a timing or swapped a word in the browser after
clicking approve. A Remotion project template is copied in, the source video dropped in, and
only the preprocessing the approved plan actually calls for gets run.

**6. Render, then QA.** A render is not considered finished until it passes a set of
frame-by-frame checks (see `references/qa.md`): the rotoscope cut-out has no dropped frames,
nothing pasted "behind" the speaker is ever fully visible in front of the speaker by mistake, no graphic
drifts outside the safe edge of the frame, and every caption stays glued to the speaker's head through
every camera move.

**7. Ask before cleaning up.** The image sequence produced by cutting the speaker out of frame
("matting") is huge, roughly 350MB for an 8-second clip, so once the user confirms a video is
finished, the pipeline asks whether to delete all the intermediate files. It never deletes
them without being asked, since regenerating that cut-out sequence costs the same
2 minutes-per-minute again.

## The effects, in plain language

None of these are a fixed running order. Every effect earns its place by something specific
the speaker actually says in the video; a plan that skips an effect entirely because nothing in the
script called for it is a normal, good plan.

| Effect | What it actually is | When it's used |
|---|---|---|
| **Punch-in** | A quick, motivated camera zoom toward the speaker's face. | The workhorse, used the most. Lands on a number, a name, a reveal, or a punchline, picked from reading the transcript, never spaced out mechanically on a timer. |
| **Offset reframe** | The video slides the speaker over to one side of the screen, opening space on the other side for text or numbers to appear. | When a point needs supporting numbers or text held on screen for more than about 2 seconds. Only works if there's enough spare zoom room ("headroom") in the source footage to slide without leaving the frame empty at the edge. |
| **Head-tracked caption** | Captions that move around the screen following the speaker's head, instead of sitting fixed at the bottom. | Reserved for moments meant to feel special. Everywhere else, captions stay in one fixed, calmer spot. |
| **Kinetic caption** | An opening-style caption where words pile up one at a time on one side of the frame while the speaker is pushed to the other side, building a phrase word by word rather than swapping cards. | A cold-open treatment, used sparingly. |
| **Rotoscope segment** | Cutting the speaker out of the video frame by frame (like a green-screen effect, but computed from ordinary footage with no green screen needed) so a graphic can be placed so it looks like it's passing behind the speaker rather than pasted on top. | Openers and hero moments only, rationed hard: 15 seconds is the normal budget for a whole video, because of the 2-minutes-per-minute processing cost. |
| **Big word behind the subject** | One word, rendered huge, placed behind the speaker using the same cut-out technique as the rotoscope segment above, so it looks like the speaker is standing in front of their own headline. | Needs an active rotoscope segment running underneath it. Earned by a hook line, a hard turn, or a named thing the whole video hangs on. At most once per video. |
| **Full-screen 3D depth scene** *(new, opt-in)* | The speaker disappears from the frame entirely and the screen is taken over by a small animated scene: 2 to 4 generated images placed at different depths (far, mid, near) with a camera that glides through them, giving a fake sense of real 3D space. This uses the code library react-three-fiber ("R3F"), which builds actual 3D scenes inside a video. | **Off by default.** Only proposed when the user has specifically asked for a "show, don't tell" moment on this video. At most one or two per video, each with its own stated reason. |

## Where to look things up

- `references/plan-format.md`: the exact schema for `plan.json`, every field each effect
  type needs, and the validation checks (spacing rules, budget limits) run against a plan
  before it's shown to the user.
- `references/effects.md`: the measured, tested numbers behind every effect above, exact
  zoom scales, timing in frames, easing curves, and why certain earlier choices (like a
  different zoom curve) were tried and rejected.
- `references/qa.md`: the full checklist a render has to pass before the user sees it.
