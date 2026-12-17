import {Config} from '@remotion/cli/config';

// Encode BT.709 (matrix, primaries, transfer, tv range) and tag it so. The v4 default encodes
// BT.601 pixels with no matrix tag, which players and the bt709 export read as BT.709: every
// colour shifts (accent #3FD9B5 lands at dE00 6.2). Keep it in step with the export's in_color_matrix.
Config.setColorSpace('bt709');

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setConcurrency(4);
