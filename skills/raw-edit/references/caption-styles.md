# Caption style catalogue

Font availability verified against the `@remotion/google-fonts` package (all 8 families present). Every number here is
buildable as written. "Fast" would be useless; these are frame-accurate.

## Global doctrine (read before implementing any style)

- **Frame** 1080x1920, 30fps. All ms values round to the nearest frame (33.33ms).
  Minimum visible transition: 2 frames.
- **Anti-twitch layout contract.** Lay out the full phrase once (both lines) into a
  fixed box, then animate ONLY `opacity`, `transform` and `filter` on word spans.
  Never animate font-size, letter-spacing or width. Never append words into a
  centred container: the re-centre IS the twitch. `fontVariantNumeric: 'tabular-nums'`
  on every text node.
- **No open-ended springs.** Every entrance is a duration-bound `interpolate` with a
  named easing, because springs asymptote and every settle here must land on an exact
  value and freeze.
- **Whisper hygiene.** Clamp word starts so each begins >= 30ms after the previous
  ends when timestamps overlap. Phrase chunking: break at a silence gap >= 500ms, at
  `. ? !`, or at the style's char budget, whichever comes first.
- **Safe zone.** Horizontal margin 97px each side (0.09W). Caption block bottom edge
  never below y=0.82 (1574px), which also clears the 1080x1350 grid crop. Top edge
  never above y=0.155. All defaults are lower-third. The one centred variant
  (Impacto) is gated behind `faceSafe: false`, for faceless footage only.
- **One push per beat.** Captions are an emphasis channel. When a punch-in fires on a
  beat, the caption on that beat must be in its HOLD state, not entering. Treat push
  beats as caption-entrance blackout windows; shift the entrance to the nearest
  non-push frame.
- **Accent contrast.** Relative luminance L = 0.2126R + 0.7152G + 0.0722B on
  linearised sRGB. Each style names its threshold and fallback.
- **Dual shadow** means `0 4px 24px rgba(0,0,0,0.55)` plus `0 2px 4px rgba(0,0,0,0.40)`.

## The styles, ranked by expected use

| # | id | name | mechanic | accent use |
|---|---|---|---|---|
| 1 | `batida` | Batida | per-word karaoke pop | active word |
| 2 | `impacto` | Impacto | word-group slam | one power word |
| 3 | `marcador` | Marcador | highlighter pill | aggressive |
| 4 | `recorte` | Recorte | paper cutout pills | underline bar |
| 5 | `pilha` | Pilha | accumulating stack | mild |
| 6 | `sussurro` | sussurro | lowercase soft reveal | **ignores accent** |
| 7 | `maquina` | Máquina | per-character typewriter | caret + prompt |
| 8 | `narrador` | Narrador | documentary fade | **ignores accent** |
| 9 | `contorno` | Contorno | outline fills and drains | medium |

**Ship first three if forced:** `batida`, `impacto`, `recorte`. Daily default, every
hook, and a paper-collage identity.

---

## 1. batida "Batida"
Workhorse karaoke pop. ~60% of output. Talking head, tutorials, medium energy.

- **Type** Poppins 800, 0.038H (73px), tracking 0.01em, line-height 1.15,
  16 chars/line, 2 lines, phrase budget 28, UPPERCASE
- **Colour** fill #FFFFFF, no stroke, dual shadow, no pill. Active word enters in
  accent; when the next word starts it crossfades accent to #FFFFFF over 120ms in
  linear RGB. If accent L < 0.30, active word stays white and gets accent as a
  `0 0 18px` glow at 55%.
- **Motion** per-word, phrase pre-laid, unspoken at opacity 0. At word start:
  opacity 0>1 over 80ms linear; scale 0.85>1.0 over 150ms
  `Easing.out(Easing.back(1.7))`, origin centre. Back returns exactly 1 at t=1,
  which is why it beats a spring here. Phrase swap is a 1-frame hard cut.
- **Place** centre y=0.70 (1344px), max width 886px
- **Fails when** accent strobes on fast speech. Words < 160ms enter already white
  (scale pop only, no accent).

## 2. impacto "Impacto"
Hook slam. One to three huge words. First 3s of every reel, plus payoff lines.

- **Type** Anton 400, 0.075H (144px), tracking 0.01em, line-height 1.02,
  10 chars/line, 2 lines, UPPERCASE. Auto-fit floor 0.058H, computed once per group,
  never animated.
- **Colour** #FFFFFF, shadow `0 6px 32px rgba(0,0,0,0.60)`. Exactly one power word per
  group in accent, chosen deterministically as the longest whisper duration in the
  group. Accent L < 0.25 renders the group all white.
- **Motion** per word-group. Group = consecutive words merged until the group spans
  >= 900ms (this is what enforces one push per beat). At group start: scale 1.14>1.00
  over 160ms `Easing.out(Easing.quint)`, opacity 0>1 over the first 70ms linear.
  Then dead still for the hold. Hard cut between groups.
- **Place** centre y=0.72 (1382px); y=0.45 only when `faceSafe: false`. Max width 929px
- **Fails when** groups flip fast (strobe) or the entrance drags (template).
  900ms minimum group span, entrance capped 160ms, zero motion during hold. A 1-word
  group longer than 2.5s splits the HOLD, never re-animates.

## 3. marcador "Marcador"
Solid accent pill jumps word to word. Loud and salesy. Numbers, promises, warnings.

- **Type** Montserrat 800 (pinned, never animate wght), 0.036H (69px), tracking 0,
  line-height 1.3, 16 chars/line, 2 lines, budget 30, UPPERCASE
- **Colour** words #FFFFFF + dual shadow. Active word flips to #0A0A0A on an accent
  pill, radius 12px, x-padding 0.28em, **fixed pill height 1.18em** regardless of
  glyphs. Pill shadow `0 3px 12px rgba(0,0,0,0.35)`. Accent L < 0.40 keeps text white.
- **Motion** phrase enters as a block: opacity 0>1 over 120ms + translateY 12px>0,
  `Easing.out(Easing.cubic)`. Per word: pill opacity 0>1 and scale 0.90>1.0 over 100ms
  `Easing.out(Easing.cubic)`, text crossfades white>black over the same 100ms. The
  pill NEVER slides between words: old pill removed in 1 frame, new one animates in.
  Words < 180ms merge into one shared pill.
- **Place** centre y=0.70, max width 886px
- **Fails when** pills strobe or jitter in height between ascenders and descenders.
  The 180ms merge and the fixed 1.18em height are the guards. Do not build the
  sliding pill; it is always janky across line breaks.

## 4. recorte "Recorte"
Paper-cutout label pills with a fixed slight tilt. His paper-collage brand language,
so the default for @before.yousign explainers and VO over b-roll.

- **Type** Poppins 600, 0.032H (61px), tracking 0, one line per pill, 27px gap,
  18 chars/line, max 2 pills at once, sentence case as spoken
- **Colour** text #111111 on pill #FAFAF7 (paper white, not pure white), radius 10px,
  padding 0.50em x / 0.28em y, border 1px rgba(0,0,0,0.08), hard offset shadow
  `0 3px 0 rgba(0,0,0,0.18)` (paper, not glow). Accent = a 6px underline bar under the
  phrase's power word, scaleX 0>1 from left over 120ms `Easing.out(Easing.cubic)`.
  One bar per phrase max.
- **Motion** pills scale 0.94>1.0 and opacity 0>1 over 110ms
  `Easing.out(Easing.cubic)`, second pill staggered 70ms. **Rotation is fixed for the
  pill's whole life**: degrees = ((phraseIndex * 2654435761) mod 5) - 2, giving -2..+2,
  seeded and deterministic, NEVER animated. Exit hard cut; fade 120ms if silence > 800ms.
- **Place** centre y=0.71 (0.62 allowed faceless), max width 842px
- **Fails when** the tilt re-randomises per render or wiggles. Use the seeded formula,
  computed once. Paper pills vanish on bright footage without the 1px border plus hard
  offset shadow, so both stay on always.

## 5. pilha "Pilha"
Lines accumulate, older lines dim and rise. Step-by-step arguments, lists.

- **Type** Inter 600, 0.028H (54px), tracking -0.01em, **line-height fixed at 68px
  absolute** (not a ratio, so the grid stays integer), 24 chars/line, up to 3 visible,
  sentence case
- **Colour** newest 100%, n-1 at 55%, n-2 at 30%, older removed. Dual shadow.
  Accent on the newest line's longest word only. L < 0.30 falls back to white.
- **Motion** on push, existing lines translateY up exactly 68px (or 136px for a
  two-line push) over 180ms `Easing.out(Easing.cubic)` while opacity steps crossfade.
  New line enters translateY +20px>0, opacity 0>1 over 160ms same easing. Every line
  rests on the 68px integer grid. **Minimum 700ms between pushes**; faster phrases merge.
- **Place** bottom-anchored, bottom line centre y=0.74, max width 886px
- **Fails when** it becomes a scrolling ticker with no hold (700ms minimum + merge),
  or lines rest on fractional positions and shimmer (integer 68px grid).

## 6. sussurro "sussurro" (display name lowercase on purpose)
Forced lowercase, gentle per-word soft-focus reveal. Confessional register.

- **Type** Poppins 500, 0.030H (58px), tracking 0.02em, line-height 1.3,
  20 chars/line, 2 lines, budget 34. Force lowercase, strip commas and terminal
  periods, keep `?` and `!`, keep pt-BR diacritics.
- **Colour** #FFFFFF at 88%, shadow `0 2px 16px rgba(0,0,0,0.45)`.
  **Ignores accent entirely by design.** The flatness is the style.
- **Motion** per-word, pre-laid. At word start: opacity 0>0.88 over 140ms linear,
  blur 6px>0 over 180ms `Easing.out(Easing.quad)`, translateY 6px>0 over 180ms same.
  Spoken words hold at 0.88 and never dim; there is no "current word". Hard cut when
  speech is continuous, 120ms fade when the gap >= 500ms.
- **Place** centre y=0.68, max width 842px
- **Fails when** the blur goes bigger or longer (reads as AI slop) or 88% white dies on
  bright footage. Blur hard-capped 6px/180ms; a `highContrast` flag lifts fill to 100%
  and shadow to 0.60. Preview this style on dark footage in the picker.

## 7. maquina "Máquina"
Monospace typewriter on a terminal plate, per-character. Automation and software content.

- **Type** JetBrains Mono 700, 0.028H (54px), tracking 0, line-height 1.3,
  22 chars/line, 2 lines, budget 40, forced lowercase
- **Colour** #E8E8E8 on a plate rgba(12,12,12,0.78), radius 10px, padding 32px 40px,
  no text shadow (the plate does the work). Accent = a `> ` prompt prefix and the block
  caret (0.55ch wide, 1.05em tall). Accent L < 0.20 falls back to #3DDC84.
- **Motion** per-character, stepped, no fades. **Plate is pre-measured to the phrase's
  final size** and appears complete at phrase start (opacity 0>1 over 100ms); a briefly
  empty plate is intentional. Characters appear instantly, evenly spaced across
  min(word duration, 260ms), quantised to frames, so typing always finishes with or
  before the voice. Caret moves in whole-character steps. Blinks only during silences
  > 400ms: 530ms period, 50% duty. No blink while typing.
- **Place** plate centre y=0.70, max width 907px
- **Fails when** typing lags the voice, or the plate resizes mid-phrase. The 260ms cap
  and the pre-measured plate are the guards. Never substitute a proportional font.

## 8. narrador "Narrador"
Quiet documentary lower-third. Pure fades, zero pyrotechnics. **Ignores accent.**

- **Type** Lora 500, 0.026H (50px), tracking 0.005em, line-height 1.35,
  34 chars/line, 2 lines, budget 64, as spoken with punctuation
- **Colour** #F2F2F2 at 96%, shadow `0 2px 14px rgba(0,0,0,0.50)`. Optional static
  scrim (off by default): fixed gradient rgba(0,0,0,0) at y0.66 to rgba(0,0,0,0.35) at
  y0.82, never animated, which is why it survives the static-background rule.
- **Motion** per-phrase, **fades only, no translation at all**; any movement kills the
  documentary read. Enter opacity 0>1 over 240ms `Easing.out(Easing.quad)`. Between
  continuous phrases, 1-frame hard cut like broadcast subtitles. At a gap >= 500ms,
  fade out 180ms starting 150ms after the last word.
- **Place** centre y=0.76, max width 799px
- **Fails when** it reads as lazy default subtitles, and every transcription error is
  glaring because nothing distracts. Never below 0.024H, 34-char cap, and this style
  specifically wants a human proofread of the transcript before render.

## 9. contorno "Contorno"
Hollow outlined text; the spoken word fills solid then drains back. Editorial flex.

- **Type** Archivo Black 400, 0.048H (92px), tracking 0.015em, line-height 1.1,
  12 chars/line, 2 lines, budget 22, UPPERCASE. **Serif forbidden** (stroke spikes).
- **Colour** two exactly stacked layers with identical metrics. Under: fill
  transparent, `WebkitTextStroke` 3px #FFFFFF, dual shadow. Over: fill accent, no
  stroke, opacity animated. Accent L < 0.25 falls back to white fill.
- **Motion** phrase enters opacity 0>1 over 140ms + translateY 10px>0
  `Easing.out(Easing.cubic)`. Active word: fill opacity 0>1 over 90ms
  `Easing.out(Easing.quad)`; then 80ms after the word ends, fill 1>0 over 200ms linear,
  so the colour travels through the sentence. **No scale anywhere**: scaling stroked
  text shimmers.
- **Place** centre y=0.68, max width 886px
- **Fails when** `-webkit-text-stroke` spikes on sharp joints or mushes at small sizes.
  Stroke capped 3px, size floor 0.04H, Archivo Black only (round joints), two-layer
  construction so the fill is never eaten by a centred stroke.

---

## Font shortlist (all 8 verified present in the installed @remotion/google-fonts)

| family | source | used by |
|---|---|---|
| Poppins | local + gfonts | batida (800), recorte (600), sussurro (500) |
| Montserrat | local + gfonts | marcador (800); alternate for batida |
| Anton | gfonts | impacto only |
| Archivo Black | gfonts | contorno; alternate for impacto |
| Inter | gfonts | pilha |
| Lora | gfonts | narrador |
| JetBrains Mono | gfonts | maquina only |
| Instrument Serif | gfonts | italic pull-quote alternate for narrador |

**Picker rule:** each style pins its default family and weight. Alternates are only the
ones named above. Free font-swapping across styles is how catalogues rot.

## Rejected, deliberately

- Animated variable-font weight ramps: reflows glyph widths, guaranteed twitch
- Per-glyph 3D flips: renders fine, looks like a 2019 template
- Text-on-path karaoke: buildable, unreadable at reel size
- "Salto" (batida with a spring bounce) and "Eco" (batida with a dim trail): both are
  batida parameters wearing a hat, not styles

## Distinctness, honestly

batida / marcador / contorno are one family (track the spoken word) wearing a colour
flip, a pill and a fill-drain. Karaoke is the genre default so three seats is earned; a
fourth would be padding. sussurro and narrador are both quiet but diverge on mechanic
and register; do not add a third quiet style. Impacto, recorte, pilha and maquina are
genuinely distinct mechanics with no overlap.
