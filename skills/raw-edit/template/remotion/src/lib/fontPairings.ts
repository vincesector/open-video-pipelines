// Caption typography. Ported from dynamic-edit's fontPairings.ts (same file,
// same ids) plus one addition: poppins-montserrat, a geometric sans with an italic accent.
//
// Two separate font sources (verified correction 1), do not conflate:
// every family here loads via @remotion/google-fonts (npm packages, no local
// file path). A locally installed copy of the same font is irrelevant to
// Remotion -- referencing a local file path breaks the moment the project moves
// or renders on another machine, and diverges from what the edvid web app
// previews. Google-fonts only, always.
import {loadFont as loadInstrumentSerif} from '@remotion/google-fonts/InstrumentSerif';
import {loadFont as loadInter} from '@remotion/google-fonts/Inter';
import {loadFont as loadMontserrat} from '@remotion/google-fonts/Montserrat';
import {loadFont as loadPoppins} from '@remotion/google-fonts/Poppins';

const inter = loadInter('normal', {weights: ['400', '900'], subsets: ['latin']});
const instrumentSerif = loadInstrumentSerif('italic', {weights: ['400'], subsets: ['latin']});
const poppins = loadPoppins('normal', {weights: ['600', '900'], subsets: ['latin']});
const montserrat = loadMontserrat('italic', {weights: ['800'], subsets: ['latin']});

export type FontPairingId =
  | 'inter-apple-garamond'
  | 'helvetica-instrument'
  | 'scholar-helvetica'
  | 'poppins-montserrat';

export type FontPairing = {
  baseFamily: string;
  baseWeight: number;
  emphasisFamily: string;
  emphasisWeight: number;
  emphasisStyle: 'normal' | 'italic';
};

export const fontPairings: Record<FontPairingId, FontPairing> = {
  'inter-apple-garamond': {
    baseFamily: inter.fontFamily,
    baseWeight: 900,
    emphasisFamily: '"Apple Garamond", "Cormorant Garamond", Georgia, serif',
    emphasisWeight: 300,
    emphasisStyle: 'italic',
  },
  'helvetica-instrument': {
    baseFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    baseWeight: 700,
    emphasisFamily: instrumentSerif.fontFamily,
    emphasisWeight: 400,
    emphasisStyle: 'italic',
  },
  'scholar-helvetica': {
    baseFamily: '"Scholar", "Iowan Old Style", Georgia, serif',
    baseWeight: 400,
    emphasisFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    emphasisWeight: 400,
    emphasisStyle: 'normal',
  },
  // Geometric pair: Poppins for the running line, Montserrat italic for the
  // active/emphasis word.
  'poppins-montserrat': {
    baseFamily: poppins.fontFamily,
    baseWeight: 600,
    emphasisFamily: montserrat.fontFamily,
    emphasisWeight: 800,
    emphasisStyle: 'italic',
  },
};
