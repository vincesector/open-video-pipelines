// Headline (big-word) typography. `anton` is ported straight from
// dynamic-edit's displayFaces.ts (BigWordBehind's default treatment: heaviest,
// tallest condensed caps). `poppins` is new: a geometric sans at its heaviest
// weight, wide rather than condensed, for when the headline should read as
// a branded line rather than as a generic poster face.
//
// Both load via @remotion/google-fonts (see fontPairings.ts for why: no local
// file paths, ever, even if the same font is installed on the machine).
import {loadFont as loadAnton} from '@remotion/google-fonts/Anton';
import {loadFont as loadPoppins} from '@remotion/google-fonts/Poppins';
import {continueRender, delayRender} from 'remotion';

export type DisplayFaceId = 'anton' | 'poppins';

export type DisplayFace = {
  fontFamily: string;
  fontWeight: number;
  letterSpacing: string;
};

const anton = loadAnton('normal', {weights: ['400'], subsets: ['latin']});
const poppinsBlack = loadPoppins('normal', {weights: ['900'], subsets: ['latin']});

// fitText() measures with whatever font the browser has resolved at the
// moment it's called. If the display face hasn't finished loading yet, it
// measures a fallback and the returned size is wrong -- see BigWordBehind.tsx
// in dynamic-edit, same gotcha, same fix: block the render until fonts land.
const fontsReady = delayRender('headline display faces');
Promise.all([anton, poppinsBlack].map((f) => f.waitUntilDone()))
  .then(() => continueRender(fontsReady))
  .catch(() => continueRender(fontsReady));

export const displayFaces: Record<DisplayFaceId, DisplayFace> = {
  anton: {
    fontFamily: anton.fontFamily,
    fontWeight: 400,
    letterSpacing: '-0.02em',
  },
  poppins: {
    fontFamily: poppinsBlack.fontFamily,
    fontWeight: 900,
    letterSpacing: '-0.01em',
  },
};

// headlineStyle values from edit.json's `style.headlineStyle`. The "-block"
// suffix is the preset name the user sees (huge block caps); it maps to a display
// face here, not a font id 1:1, so a future third preset can reuse a face
// under a different name without renaming the face itself.
export type HeadlineStyleId = 'anton-block' | 'poppins-block';

export const headlineStyles: Record<HeadlineStyleId, {face: DisplayFaceId}> = {
  'anton-block': {face: 'anton'},
  'poppins-block': {face: 'poppins'},
};

export const DEFAULT_HEADLINE_STYLE: HeadlineStyleId = 'anton-block';
