# House rules for any agent editing the user's videos (Codex or Claude)

Read this before planning or building anything. Every line here cost a rejected draft or a
re-render. The skill (`skills/dynamic-edit/SKILL.md`) is the full reference; this is
the distilled list of what is enforced. If the user config (`python3 scripts/lib/vp_config.py
--get rules_overlay`) names a rules overlay file, read it too; its rules win.

## The edit is driven by the transcript, never by a timer
- **Punch-ins and punch-outs come from the words.** Read the whole transcript first and find
  every moment with narrative weight: a number, a name, a claim, a reveal, a punchline, a turn.
  Each punch names its LANDING word (the move arrives on it) and its RELEASE word (end of that
  clause or sentence, the next real pause, or the word before a softener like "but", "so",
  "anyway"). Never "punch in, hold N seconds, punch out". A punch-out that is just a countdown
  reads as a timer and gets rejected on sight.
- Spacing is checked AFTER placing punches on the beats, never used to place them. Never two
  inside 2 s; about one per 6 s over a long take is normal when the transcript earns it. Sparse
  is not safer: missing the obvious moments was rejected as "missing the good opportunities".
- One push per beat: never nest an accent bump inside a sustained push; keep landings about 3 s
  apart; punch-in about 8 frames, punch-out about 12 (30 fps).
- When two phrases are linked, punch the half that carries the story (the reveal, not the setup).
- A word the captions mark as emphasis is a punch candidate; the two must not disagree.
- **Every event (punch, hero word, overlay, full-screen scene, SFX) has a purpose, an entry
  word and an exit word.** "It was quiet for a while" is not a purpose. A full-screen animation
  starts where its line starts and leaves when the speaker moves to the next idea, not when the
  animation runs out.

## Captions
- Fixed lower third. Head-tracked captions are OFF (`trackedUntil: 0`).
- Emphasis = accent typeface AND 1.22x larger, never one without the other, applied to whole
  PHRASES ("cash settled", "copy trading vaults"), never split across two caption cards.
- No captions, punch-ins, cards or overlays over SCREENSHARE stretches (browser full frame,
  with or without a picture-in-picture face). The screen is the interest.
- Nothing on the speaker's face, ever: captions, cards, logos, panels. Move it or put it behind them (roto).
- Grep the transcript for brand, venue, ticker and person names before building captions, and fix
  mistranscriptions (and lowercase "i" -> "I") in the transcript, not the render.

## Hero words and roto
- A hero word behind the speaker only on a line that truly earns it (hook, hard turn, the named idea).
  Many videos have none. Above the head, every glyph readable; check a still at landing+25.
- Roto costs ~2 min per minute (RVM on the GPU). Budget a few seconds per hero moment; warn above 30 s.

## Overlays and full-screen animations
- Everything delivered 16:9 1920x1080 unless the job is a vertical reel.
- Overlays sit beside the speaker: the shot reframed to one side (within zoom headroom 2560/1920 =
  1.333x), the panel on the empty side over a directional dark scrim that fades out before the
  shoulder, background lightly blurred/darkened. Shrink the panel so it clears the face box
  across the WHOLE window (check the head track, keep margin for movement). If it still
  collides: shrink more, or put it behind the speaker with roto.
- Cuts under an overlay may stay plain jump cuts. Other jump cuts get a punch on the cut frame or
  sit under a scene fade.
- Transitions: fade+blur (default), plain fade, or a liquid stinger. The zigzag / teeth shutter
  is BANNED forever.
- UI recreations are rebuilt in code from real screenshots and the site's own colours/fonts, with
  numbers that are real (what the speaker says, or a sourced fetch saved with source_name,
  source_url, fetched_at). Never invent a number: show only the factual summary instead of per-cell
  filler, prefer fewer real numbers, and get a real quote instead of a mark.
- Camera pushes on a recreated web page: use CSS `zoom` in a positioned wrapper, never
  `transform: scale` on the whole page (Chrome reuses a cached layer and single frames render
  at the wrong layout).
- Objects/icons are generated images or real logos, not code-drawn shapes, unless a code-drawn
  animation build was explicitly approved.

## Sound
- Every animation ships with SFX from the sound kit (`scripts/audio/soundkit/`), one per VISIBLE
  event, fired at event minus the file's measured peak time. Never synthesized by ffmpeg.
- Level: the kit default (`sfx_gain_db` -22 dB at a -14 LUFS voice). Every sound sits well under
  the voice. Music, if any, is one constant low level with no ducking.

## Renders and QA
- Remotion: `--gl=angle --concurrency=4-6`, `nice -n 15`, take the shared lock if the project
  has one. Without `--gl=angle` one Chrome tab does all the work (40+ min for 23 s).
- Deliver yuv420p, bt709, limited range. Remotion often writes yuvj420p, which plays BLANK in
  QuickTime: re-encode and ffprobe before showing anything. Read the render's `color_range` with ffprobe
  first: some Remotion versions tag full range (scale it to tv), others already write tv range (only tag
  it; scaling it again washes out blacks and whites and costs text contrast). On every final export convert
  with `scale=in_range=<full|tv as read>:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,format=yuv420p`,
  tag tv range with bt709 primaries and matrix, verify with ffprobe, and compare a face-patch mean
  against the cut (within about 2 points). Never use a bt601 matrix.
- Render with `--color-space=bt709` (the template's `remotion.config.ts` sets it too). Remotion 4's default
  encodes BT.601 pixels with no matrix tag, and the bt709 export above then shifts every colour (the house
  accent lands 6 dE00 off). Before exporting, ffprobe the render: `color_space` must read `bt709`. After it,
  `python3 scripts/qa/accent_drift.py <final.mp4> --accent <colors.accent> --frame <a frame with a flat
  accent area>` must PASS (under 2 dE00). Never fix a colour by re-tagging alone: a tag change without a
  matrix conversion is the same shift.
- QA before the user sees it: 5 fps sweep around every cut and every scene/overlay entry and exit;
  nothing on the speaker's face; no black frames; SFX audible but low; and an A-B-A flicker detector over
  the whole render (grayscale 320 px; frame i flagged if diff(i,i-1) > 0.6 and diff(i+1,i) > 0.6
  and diff(i+1,i-1) < half of both). Zero flickers.
- Cuts: no silent slivers or <0.8 s one-word pieces between jump cuts; audio and video
  frame-exact (frames/fps == audio duration); lip sync checked at the start AND end.

## Content
- No invented numbers anywhere. No em dashes. No "comment below" / "DM me" calls to action.
- Describe instruments exactly as they work (for example, cash-settled options never imply
  assignment, delivery, or holding/selling the underlying).
- Kill every background process you start (dev servers, browsers, renders) before finishing.
