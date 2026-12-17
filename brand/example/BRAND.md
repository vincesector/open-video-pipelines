# Brand kit: Brindlewick

Brindlewick is a fictional studio that explains dense topics in short, calm, high-contrast videos. This kit is
the repo's house style written up as a kit, so you can see what a finished one looks like.

## Profile picture
A mint square with rounded corners (the same shape as the mark in the wordmark) on the dark base colour, no
letters inside it. It is read at 48 px in a feed, so the shape must survive at that size.
- File: none yet (see Still to make)
- Shape and crop: circle crop by the platform, mark centred with 25% padding
- Background: base `#0B0E12`
- Minimum size: 48 px

## Colour
One signature colour, mint, used for emphasis only. Everything else is quiet.
- Base `#0B0E12`: every full-frame background.
- Panel `#161B22`: cards, lower thirds, containers.
- Text `#F3F5F8`: all primary text.
- Muted `#8B95A3`: labels, units, secondary lines.
- Accent `#3FD9B5`: the one thing the viewer should look at; never body text.
- Alert `#FF6B6E`: losses, warnings, errors only.
- Secondary `#8C7BFF`: the second series in a chart or comparison.
- Highlight `#FFD23F`: a marker behind one word or number, at most once per scene.
- Rules: at most one accent and one other colour per scene. Gradients only in two places: the soft
  background plate (base to panel, with blurred colour orbs) and the caption scrim, which fades from the
  caption's side. Never on text, the wordmark or cards.

## Type
- Display: Anton, tall and condensed, uppercase, tight tracking, for headlines of 8 words or fewer.
- Body: Inter, regular and medium, for sentences and labels.
- Caption: Poppins, bold, for spoken-word captions.
- Emphasis: Instrument Serif italic, one word per headline at most, scaled 1.22x.
- Sizes: headline 96 px and up, card value 52 px, card label 22 px at 1080p.

## Wordmark
- File: `assets/wordmark.svg` (text set in Anton beside a mint rounded square)
- Appears: first two seconds as a lower-left bug, and the closing card. Never over the speaker's face.
- Clear space: one square-height on every side. Minimum width 160 px.
- Colours: text colour on dark. On a light surface use base `#0B0E12`.
- Never: stretch, recolour the square, add effects, or set it in another face.

## Containers
- Cards: radius 10 px, 2 px stroke in a low-alpha text colour, panel fill at 86% opacity, padding 20 by 26 px.
- Gap between cards 22 px; cards enter with a 26 px rise and a soft spring, never a bounce above 0.2.
- Shadows are dark and diffuse; no coloured glows. Glass blur only behind captions on busy footage.

## Graphics
- Icons: simple line icons, 2 px weight, one colour per icon, from the user's own set or an open one.
- Charts: accent for the subject, secondary for the comparison, muted for gridlines; labels in Inter.
- Footage: neutral grade, slight vignette (55% inner), no filters that change skin tone.
- Screen recordings sit in a card with the standard radius, never full bleed.

## Captions
- Style: word pop, the active word lands with a small scale-up and the accent colour.
- Case: sentence case, never all caps.
- Highlight colour: accent.
- Four words per line at most, lower third, inside the safe margin (120 px by 80 px at 1080p).

## Sound
- Feel: quiet, tactile and dry; short clicks and soft chimes, never a whoosh or a riser.
- Families: card-in, card-out, chime-soft, hit-low (from the shared sound kit).
- Music: none. If a bed is ever added it sits at one constant low level with no ducking.

## Never
- Zigzag or shutter transitions.
- Em dashes or en dashes in on-screen text.
- More than one accent colour in a scene.
- Text over the speaker's face.
- Music louder than the voice.
- Stretching or recolouring the wordmark.

## Tools
- Editor: any; the repo renders through Remotion.
- Fonts: Google Fonts (Anton, Inter, Poppins, Instrument Serif).
- Design: any vector tool that exports SVG.

## Still to make
- A profile picture file.
- An icon set in `assets/icons/`.
- A closing card with the wordmark centred.
