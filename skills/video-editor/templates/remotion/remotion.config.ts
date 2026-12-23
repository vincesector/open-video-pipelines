import {Config} from '@remotion/cli/config';

// Encode BT.709 (matrix, primaries, transfer, tv range) and tag it so. The v4 default encodes
// BT.601 pixels with no matrix tag, which players and the bt709 export read as BT.709: every
// colour shifts (accent #3FD9B5 lands at dE00 6.2). Keep it in step with the export's in_color_matrix.
Config.setColorSpace('bt709');

// One shared headless browser instead of a 140 MB download per project (set on Windows by scripts/lib/vp_platform.py).
if (process.env.VP_BROWSER) Config.setBrowserExecutable(process.env.VP_BROWSER);

Config.setEntryPoint('./src/index.ts');
Config.setVideoImageFormat('jpeg');
Config.setPixelFormat('yuv420p');
Config.setConcurrency(4);
