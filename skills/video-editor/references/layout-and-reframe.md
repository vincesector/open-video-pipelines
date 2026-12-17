# Layout sweep + reframe (Phase 0)

## Layout sweep

Run `scripts/layout_sweep.py`: extracts 1 frame every 15 seconds (minimum 4 frames total
for short videos, so a 45-second clip still gets classified) and produces
`edit/layout.candidate.json`.

The script's classification is a candidate, not a verdict. It works the same way the
production frame classifier (`scripts/layout_sweep.py` is the shipped version)
does: sample fixed diagnostic regions in each frame (a top strip for browser-tab
brightness, a center region for face/screen-content signature, a bottom-right region for
picture-in-picture), average brightness/color per region, threshold, then collapse
per-frame labels into runs and merge any run shorter than the noise floor into its
neighbor. `layout_sweep.py` generalizes this: region boxes are resolution-independent
fractions (e.g. `{x: 0.06, y: 0.04, w: 0.9, h: 0.05}`) instead of hardcoded pixels like
`classify_frames.py` used, because source resolution varies across recordings.

**You must visually confirm the candidate.** Read (the image-reading tool, not a script)
at least one extracted frame per detected run before trusting it. The heuristic is a
brightness/color threshold, and it will misfire on a screenshare with a dark background or
a talking-head shot with a bright wall behind the speaker. Confirm, then write the confirmed
`edit/layout.json`.

**Layout labels:**
- `talking_head`: subject fills the frame.
- `screenshare`: screen content dominates.
- `both`: screen content + webcam PIP simultaneously.

**Layout can switch mid-video.** Classify per time run, not once for the whole file.
Schema:

```json
{
  "runs": [
    {
      "start": 0,
      "end": 42.3,
      "layout": "talking_head",
      "face_zone": { "x": 640, "y": 180, "w": 620, "h": 780 },
      "cam_rect": null
    },
    {
      "start": 42.3,
      "end": 118.0,
      "layout": "both",
      "face_zone": null,
      "cam_rect": { "x": 1450, "y": 700, "w": 380, "h": 300 }
    }
  ]
}
```

`face_zone` (where the face is, source pixels) is required for `talking_head` and `both`
runs. Captions and overlays must never cover it. `cam_rect` (webcam PIP region, source
pixels) is required for `screenshare` and `both` runs.

## Reframe: talking_head runs (input aspect not equal to output aspect)

Crop-rect reframe: choose `{x, y, w, h}` in source pixels matching the target aspect,
centered on the subject. Verify against 3-4 sampled frames across the run: the subject
drifts, and a crop centered on frame 1 can clip the subject's face by frame 40.

**Known-good example:** 2560x1440 OBS source to 1080x1920 vertical output used crop
`{x: 880, y: 0, w: 810, h: 1440}`.

**Implementation: port Stage.tsx's `CropVideo` pattern exactly.** It renders the source
video absolutely positioned, scaled and offset so the crop rect fills the target box,
inside an `overflow: hidden` container:

```tsx
const CropVideo: React.FC<{
  file: string;
  crop: Crop;
  w: number;
  h: number;
  muted?: boolean;
  srcW?: number;
  srcH?: number;
}> = ({ file, crop, w, h, muted, srcW = DEFAULT_SRC_W, srcH = DEFAULT_SRC_H }) => {
  const s = w / crop.w;
  return (
    <div style={{ width: w, height: h, overflow: "hidden", position: "relative" }}>
      <OffthreadVideo
        src={staticFile(file)}
        muted={muted}
        style={{
          position: "absolute",
          width: srcW * s,
          height: srcH * s,
          left: -crop.x * s,
          top: -crop.y * s,
          maxWidth: "none",
          maxHeight: "none",
        }}
      />
    </div>
  );
};
```

The trick: scale the whole source frame by `s = w / crop.w` (the ratio that makes the crop
rect exactly `w` wide), then shift it left/up by `crop.x * s` / `crop.y * s` so the crop
rect's top-left corner lands at the container's origin. The container's `overflow: hidden`
clips everything outside the crop. This is cheaper and more precise than trying to crop the
source file itself: one component handles any crop rect against any source resolution.

## Reframe: screenshare / both runs going to vertical

**Never crop screen content.** A crop kills legibility on charts, text, and UI. The whole
reason the recording exists is to show that content readably. Composite instead: dark
canvas background, content card and webcam card stacked as two separate rounded, shadowed
boxes. This is Stage.tsx's dual-card layout, quote its structure:

```tsx
<AbsoluteFill style={{ backgroundColor: "#0B0E12" }}>
  <AbsoluteFill style={{ background: "radial-gradient(1000px 1400px at 50% 25%, #161B22 0%, #0B0E12 60%, #0B0E12 100%)" }} />
  <AbsoluteFill style={{ backgroundImage: GRAIN, opacity: 0.05, mixBlendMode: "overlay" }} />
  <div style={{ position: "absolute", left: (1080 - postW) / 2, top: 150, borderRadius: 28, overflow: "hidden", border: "1px solid rgba(255,255,255,0.14)", boxShadow: "0 30px 80px rgba(0,0,0,0.65)" }}>
    <CropVideo file={file} crop={seg.crop} w={postW} h={postH} srcW={srcW} srcH={srcH} />
  </div>
  <div style={{ position: "absolute", left: (1080 - camW) / 2, top: camTop, borderRadius: 28, overflow: "hidden", border: "1px solid rgba(255,255,255,0.16)", boxShadow: "0 30px 90px rgba(0,0,0,0.8)" }}>
    <CropVideo file={file} crop={camCrop} w={camW} h={camH} muted srcW={srcW} srcH={srcH} />
  </div>
</AbsoluteFill>
```

Real numbers from production: content card is a fixed `postW = 990` wide, height derived
from the crop's own aspect ratio (`postH = Math.round((postW / crop.w) * crop.h)`) so it
never distorts. Cam card width steps between two sizes depending on the source PIP's
aspect (`camW = camCrop.w >= 380 ? 760 : 600`), height derived the same way. Cam card's top
position is capped so it never runs off the bottom of a 1920-tall canvas:

```ts
export const cardCamTop = (crop: Crop): number => {
  const postH = Math.round((990 / crop.w) * crop.h);
  return Math.min(1050, 150 + postH + 70);
};
```

Both cards get `borderRadius: 28`, a 1px light border, and a soft drop shadow. That's what
sells them as physical cards sitting on the dark stage rather than a raw crop. Captions
read this same `cardCamTop` value to place themselves in the seam between the two cards
(`references/captions.md`).

Each card is still built from `CropVideo` internally: the content card crops the screen
region, the cam card crops the webcam region. Nothing here bypasses the crop-rect
technique above; it's the same primitive, just two instances side by side instead of one
filling the frame.

## Passthrough / edge cases

- **Horizontal output from horizontal source:** passthrough, no reframe needed.
- **Vertical source to horizontal output:** rare. Pillarbox with a blurred fill (scale the
  source up, blur heavily, use as background; composite the sharp source centered on top)
  or ask the user. Don't guess a crop that cuts off the subject on a format nobody asked for.
