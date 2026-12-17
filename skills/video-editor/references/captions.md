# Captions: the production captions track

This describes the shipped captions track (`templates/remotion/src/CaptionsTrack.tsx`).
Read the quoted patterns below before writing the comp. Don't reinvent the page-grouping
or placement logic, it's already solved and shipped.

## Convert transcript to pages

Use `@remotion/captions`. Convert transcript words to `Caption[]`:

```ts
type Caption = { text: string; startMs: number; endMs: number; timestampMs: number };
```

Then group into word-grouped pages with active-word highlight:

```ts
const pages = createTikTokStyleCaptions({
  captions,
  combineTokensWithinMilliseconds: 1100,
}).pages;
```

1100ms is the production value (`SWITCH_CAPTIONS_EVERY_MS` in Captions.tsx). It's how long
a caption "page" stays on screen before the next group of words takes over. Don't tune
this per-project without a reason; it's already calibrated against a normal speaking pace.

## Page loop in a `<Sequence>`

Each page gets its own `<Sequence>`, clipped to whichever comes first: the next page's
start, or this page's own 1100ms budget:

```tsx
{pages.map((page, index) => {
  const nextPage = pages[index + 1] ?? null;
  const startFrame = Math.round((page.startMs / 1000) * fps);
  const endFrame = Math.round(
    Math.min(
      nextPage ? (nextPage.startMs / 1000) * fps : Infinity,
      startFrame + (SWITCH_CAPTIONS_EVERY_MS / 1000) * fps,
    ),
  );
  const durationInFrames = endFrame - startFrame;
  if (durationInFrames <= 0) {
    return null;
  }
  return (
    <Sequence key={index} from={startFrame} durationInFrames={durationInFrames}>
      <CaptionPage page={page} bottom={bottom} pill={pill} />
    </Sequence>
  );
})}
```

The `durationInFrames <= 0` guard matters. `createTikTokStyleCaptions` can emit
zero-length pages at speech-rate edge cases; skip them rather than rendering a
zero-duration Sequence.

## Active-word highlight

Inside each page, compute per-token active state from absolute time, not frame-relative
time. The token's `fromMs`/`toMs` are absolute video milliseconds, so you need the page's
own absolute clock:

```tsx
const frame = useCurrentFrame();
const { fps } = useVideoConfig();
const absoluteTimeMs = page.startMs + (frame / fps) * 1000;

{page.tokens.map((token) => {
  const isActive = token.fromMs <= absoluteTimeMs && token.toMs > absoluteTimeMs;
  return (
    <span key={token.fromMs} style={{ color: isActive ? ACCENT : "white" }}>
      {token.text}
    </span>
  );
})}
```

`ACCENT` is `#FFD23F` (yellow), defined once in `font.ts`. Inactive words render plain
white. Don't build a chip-background variant unless a project specifically asks for it.
The shipped pipeline uses color-swap only, it reads clearly at 58px without extra
machinery.

## Typography

Production values, exact:

```ts
fontFamily: montserrat,      // @remotion/google-fonts/Montserrat, weights ["700","800","900"]
fontWeight: 800,
fontSize: 58,
lineHeight: 1.3,
textAlign: "center",
maxWidth: "84%",
whiteSpace: "pre-wrap",
color: "white",
textShadow: "0 0 14px rgba(0,0,0,0.85), 0 3px 6px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,1)",
WebkitTextStroke: "1.5px rgba(0,0,0,0.55)",
paintOrder: "stroke fill",
```

That's the contrast treatment: a soft triple text-shadow for glow and depth, plus a hard
1.5px stroke painted behind the fill (`paintOrder: "stroke fill"`: paint the stroke first,
then the fill on top, so the stroke doesn't eat into the letterforms). 58px is the shipped
value; treat 54-58 as the acceptable range only if a page's `maxWidth: 84%` forces an
awkward wrap on an unusually long word or phrase. Don't invent a separate shrink rule
beyond that.

On screenshare/both pages, add a dark pill background for legibility over bright screen
content:

```ts
...(pill ? {
  backgroundColor: "rgba(8,8,10,0.72)",
  padding: "10px 26px",
  borderRadius: 16,
} : {}),
```

## Placement: layout-aware, from `layout.json`

This is the load-bearing logic. Quote it exactly:

```ts
const seg = activeSegment(startFrame, segments);
const bottom = seg.layout === "facecam" ? 600 : 1920 - cardCamTop(seg.crop) + 16;
```

`cardCamTop` is the same function from Stage.tsx used to position the webcam card
(`references/layout-and-reframe.md`). Two cases:

- **`talking_head` runs go to chest height, not bottom-anchored.** `paddingBottom: 600` on
  a 1920-tall canvas puts the caption baseline at `1920 - 600 = 1320px`, roughly 69% down
  the frame: chest height, inside the 60-72% range, never crammed against the bottom edge
  where a phone UI or platform overlay would clip it.
- **`screenshare`/`both` runs go in the seam above the cam card, with the dark pill.**
  `bottom = 1920 - cardCamTop(seg.crop) + 16` computes the gap between the content card's
  bottom edge and the cam card's top edge, then sits the caption baseline 16px into that
  gap. For a typical crop this lands around 1920 - 777 + 16, about 1159px of bottom
  padding, right in the seam between the two cards, never over either.

**Never place captions over `face_zone`.** On `talking_head` and `both` runs, check the
caption's placement rectangle against `layout.json`'s `face_zone` before finalizing bottom
offset. Chest height already clears it for a standard headshot crop, but if the sweep
reports an unusually tall or low `face_zone`, adjust `bottom` rather than trusting the
600px constant blindly.

## Text stability (Chrome sub-pixel fix)

Every caption page container gets:

```ts
transform: `perspective(100px) scale(${scale})`,
willChange: "transform",
```

`perspective(100px)` forces the browser onto a GPU compositing path that doesn't
sub-pixel-jitter text the way a plain 2D transform can in headless Chrome during render.
This is not a depth technique here, it's purely the sub-pixel fix, the same one used in the
depth-compositing camera rig for animated text layers.

The pop-in itself lands at exactly 1, no residual wobble:

```ts
const scale = interpolate(frame, [0, 5], [0.96, 1], { extrapolateRight: "clamp" });
```

Rules, non-negotiable:
- Fixed-width containers (`maxWidth: "84%"`, not a width that recalculates per page).
- No springs with `damping: 200` on caption text. That damping value is fine for camera
  moves (deliberate no-bounce push, sub-pixel noise invisible at that scale) but reads as
  visible letter-jitter at 58px text size. Use `interpolate` landing exactly at a clamped
  endpoint instead.
- Interpolations must land exactly at 0 (or 1) at their extrapolated end, never asymptote
  toward it. An unresolved fractional scale is what causes the "twitch" this fix exists
  for.

## Timing integrity

Captions read from the **audited** transcript (`references/transcription.md`), never the
raw Whisper output. If VO or cut audio changed after the audit, re-transcribe and re-audit
before recaptioning. A stale transcript against new audio puts captions on the wrong
words, silently.

**QA before accepting a caption pass:** dump every page's concatenated token text to a
scratch file, one line per page, then check for:
- **Duplicated words at page joins.** `combineTokensWithinMilliseconds` grouping can
  occasionally split a phrase such that the same word appears as the last token of one page
  and the first token of the next. Grep for a word repeated across two consecutive lines'
  edges.
- **Orphan leading/trailing words.** A single word stranded alone on its own page because a
  gap in the transcript broke the grouping early. Flag any page with exactly one token and
  manually confirm it's an intentional beat (e.g. a one-word punchline) and not a grouping
  artifact.
