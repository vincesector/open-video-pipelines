# brand.json schema

A brand kit is a folder: `brand.json` (machine-readable), `BRAND.md` (the written rules, see
`brand/TEMPLATE.md`) and `assets/` (logo, wordmark, icons, reference images, font files). It lives outside
the repo, by default in `~/.config/video-pipelines/brand/` (config key `brand.kit_dir`), so updates to the repo
never overwrite it. `brand.json` uses the same keys as `style/house.json`; any key you leave out falls back to
the house value. Merge order: house.json, then the kit's brand.json, then your config file.
Check a kit with `python3 scripts/lib/vp_config.py --validate-kit <dir>`.

## Keys

| Key | Meaning |
| --- | --- |
| `name` | Short id of the kit (free text, not used for rendering). |
| `colors.base` | Background colour, hex (`#RGB` or `#RRGGBB`). |
| `colors.panel` | Card and container fill, hex. |
| `colors.text` | Main text colour. Must reach 4.5:1 contrast on both `base` and `panel`. |
| `colors.muted` | Secondary text and labels, hex. |
| `colors.accent` | The one signature colour: emphasis, highlights, key numbers. |
| `colors.alert` | Warnings and negative values. |
| `colors.secondary` | Second data colour for charts and comparisons. |
| `colors.highlight` | Marker-style highlight for a word or a number. |
| `fonts.display` | Headline face: a Google Fonts name, or a font file in `assets/`. |
| `fonts.body` | Body and label face, same rule. |
| `fonts.caption` | Caption face, same rule. |
| `fonts.emphasis` | Single-word emphasis face (often a serif or italic), same rule. |
| `layout.safe_margin_16x9` | `{x, y}` safe margins in px at 1920x1080. |
| `layout.headline_max_words` | Hard cap on words in one headline. |
| `motion.punch_in_frames`, `motion.punch_out_frames` | Length of a punch-in and its return, in frames. |
| `motion.min_seconds_between_landings` | Minimum gap between big visual events. |
| `motion.transition` | Default transition name (for example `fade-blur`). |
| `motion.spring_bounce` | `[min, max]` spring bounce for entrances. |
| `audio.voice_lufs` | Target voice loudness. |
| `audio.sfx_gain_db` | SFX level relative to the voice. |
| `audio.music` | `true` or `false`: music on by default. |
| `audio.music_ducking` | Keep `false`: music sits at one constant low level. |
| `shape.card` | Card radius, stroke, fill alpha, padding, gap, enter offset, label and value size. |
| `shape.shadow` | CSS shadows for captions, kinetic text, marks and labels. |
| `shape.scrim` | Gradient stops `[percent, alpha]` behind lower-third text. |
| `shape.transition` | Transition frames, blur and settle scale. |
| `shape.vignette` | `inner_pct`: where the vignette starts. |
| `shape.text` | Emphasis scale, newest-word alpha, label alpha. |
| `brand.name` | Display name, used as the wordmark text when no wordmark file is set. |
| `brand.wordmark` | File name in `assets/` (SVG or PNG with transparency). Must exist. An SVG must have its text converted to outlines (see below). |
| `brand.logo` | File name in `assets/` for the profile picture or mark. Must exist if set. |
| `brand.icons_dir` | Folder name inside `assets/` holding the icon set. Must exist if set. |
| `captions.style` | `word-pop`, `karaoke`, `block` or free text describing the look (read by the agent, not the renderer). |
| `captions.case` | `sentence` (words as transcribed), `lower`, `upper` or `title`. Left out: the house look (kinetic captions in capitals, running captions as transcribed). |
| `captions.highlight_color` | Hex colour of the emphasised word. Left out: `colors.accent`. |
| `captions.max_words_per_line` | Whole number, the most words on one caption line. Left out: lines wrap by width only. |
| `sound.feel` | One sentence on how the sound should feel. |
| `sound.sfx_family` | Names of sound-kit families to prefer. |
| `sound.music` | `none`, or a description or path of the music bed. |
| `never` | List of strings: things this brand never does. Agents obey them and the critic faults a breach as blocking. |

## Rules the validator enforces

- Every colour is valid hex.
- `colors.text` has at least 4.5:1 contrast on `colors.base` and on `colors.panel`.
- A font value is either a Google Fonts family name (letters, digits, spaces, hyphens) or a `.ttf`, `.otf`,
  `.woff` or `.woff2` file that exists in `assets/`.
- `brand.wordmark`, `brand.logo` and `brand.icons_dir`, when set, exist under `assets/`.
- An SVG `brand.wordmark` or `brand.logo` has no live `<text>` element. The renderer draws the mark as an
  image, and an SVG drawn as an image cannot use web fonts, so live text silently renders in a fallback face
  (Georgia, Times, Helvetica). The validator fails the kit until the text is outlined. To fix it, open the SVG
  in your design tool, convert the text to outlines and save again: Inkscape **Path > Object to Path**,
  Illustrator **Type > Create Outlines**, Figma **Flatten** (Cmd/Ctrl+E) before exporting. Check the result
  has no `<text` left: `grep -c '<text' assets/wordmark.svg` prints 0. A PNG with transparency also works.
- `captions.case` is one of the four values above and `captions.max_words_per_line` is a whole number above 0.
- `never` is a list of strings.

## Fonts at render time

The template loads each font by its Google Fonts name and uses the family name the font package registers,
which is not always the same text (`Source Sans 3` registers as `Source Sans Three`). The display face loads
upright and the emphasis face italic. `./selftest.sh` fails, naming the font, when a face did not load. A
font file in `assets/` passes the validator but is not loaded by the template yet, so the selftest fails on
it: use a Google Fonts name.

## Config keys (in your config file, not in brand.json)

- `brand.kit_dir`: folder of the kit. A relative path is resolved against the config file's folder.
- `brand.kit_status`: `unasked` (default, the agent asks once), `none` (house style) or `configured`.
- `brand.kit_asked_at`: ISO date of the answer.
