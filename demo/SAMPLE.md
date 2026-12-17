# Demo sample

`demo/fetch_sample.sh` downloads one public-domain clip and trims it; `demo/run.sh` runs the whole pipeline on it.

## Source

- Title: NASA FARMFLUX Earth Venture Suborbital-4, studio interview with the principal investigator (NASA Scientific
  Visualization Studio), 4096x2160 container, 3840x2160 picture, 29.97 fps, 335.6 s, WebM (AV1 and Opus).
- File page: https://commons.wikimedia.org/wiki/File:NASA_FARMFLUX_EARTH_VENTURE_SUBORBITAL-4_(SVS20260920_SVS15106_EVS4_FARMFLUX_GSFC_GLENN_WOLFE_STUDIO_INTERVIEW_4096x2160_29_97fps).webm
- File: the upload URL in `fetch_sample.sh` (69.0 MB).
- SHA-256: `5bf1059a758b694c4b926a8fb3abcc335168e97ef91b9c087efcaedd6cdf3535` (the script stops if the file changes).

## Licence

Public domain in the United States: a work of the US government (NASA), made by a federal employee in the course
of official duties, so not subject to copyright (17 U.S.C. 105). It may be copied, edited and redistributed.

Two limits still apply, and this repo respects both:

- **NASA insignia.** NASA's logo, insignia and seals are protected by separate rules (14 CFR 1221) and are not
  in the public domain the way the footage is. The set has a small agency emblem on a shelf at about 0.88 of the
  16:9 frame's width, which falls outside the 9:16 crop the demo uses, and no insignia card is inside the trim. The
  demo adds no agency mark anywhere.
- **No endorsement.** NASA and the speaker do not endorse this project, its demo or any output of it. Nothing here
  may suggest that they do.

The fetch script sends a descriptive User-Agent, as Wikimedia asks of automated clients.

## What the trim keeps

The file is a question-and-answer reel: black question cards between answers, with a hard cut from card to speaker
(for example at 62.80 s). Points picked from the transcript and the audio:

- **In at 65.05 s**, in the pause after "In the case of livestock," and before "Most animals" (onset about 65.16 s).
  The speaker blinks at 64.95 s, so the cut starts three frames later and frame 0 has open eyes.
- **Out at 112.80 s**, after "nitrogen oxides." (ends about 112.46 s) and before "In addition to that" (113.06 s).

Nothing fades, so no brightness fix is applied.

Result: `demo/work/sample.mp4`, 47.8 s, the speaker on camera for every frame, kept at 3840x2160 (the 9:16 crop needs
the width) and conformed to 30 fps because the templates run at 30 fps.

## What to expect from it

- It is a clean studio recording, so autocut finds no silences over its 1 s floor and no flubs; it measures and
  fixes the audio sync from the lips (a few hundredths of a second) and shows one "restart" proposal, a deliberate
  repeat of "waste" in the script, which is not applied.
- One pause is cut by hand at the approval gate, the way the skill has you edit the autocut plan: the 2.1 s between
  "fertilizer." and "That". A breath in the middle splits it into two silences shorter than the floor, so autocut
  leaves it. `run.sh` removes about 1.2 s of it (both edges checked to be in silence) and a gate checks that the
  join sits under the full-screen scene that follows, so no jump in the picture is seen.
- The 9:16 crop of the 4K frame is downscaled to 1080x1920, never upscaled, so the picture stays sharp through the
  punch-ins.
- The voice is quiet (about -26.6 LUFS), so the export raises it by about 12 dB. SFX levels follow the voice.
