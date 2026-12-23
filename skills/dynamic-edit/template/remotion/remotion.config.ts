import {Config} from '@remotion/cli/config';

// Encode BT.709 (matrix, primaries, transfer, tv range) and tag it so. The v4 default encodes
// BT.601 pixels with no matrix tag, which players and the bt709 export read as BT.709: every
// colour shifts (accent #3FD9B5 lands at dE00 6.2). Keep it in step with the export's in_color_matrix.
Config.setColorSpace('bt709');

// One shared headless browser instead of a 140 MB download per project (set on Windows by scripts/lib/vp_platform.py).
if (process.env.VP_BROWSER) Config.setBrowserExecutable(process.env.VP_BROWSER);

// JPEG frames, not PNG: the final video is opaque and PNG encoding in Chrome
// was the render bottleneck (15 fps -> 25 fps on the same frames, measured). Switch to 'png' only for a transparent (alpha) output.
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(90);
Config.overrideWebpackConfig((config) => config);
// Headless Chromium's default GL backend cannot create a WebGL context, which
// @remotion/three needs. Required whenever a plan uses a scene event.
Config.setChromiumOpenGlRenderer('angle');
