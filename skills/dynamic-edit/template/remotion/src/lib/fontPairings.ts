import {loadFont as loadAnton} from '@remotion/google-fonts/Anton';
import {loadFont as loadArchivoBlack} from '@remotion/google-fonts/ArchivoBlack';
import {loadFont as loadInstrumentSerif} from '@remotion/google-fonts/InstrumentSerif';
import {loadFont as loadInter} from '@remotion/google-fonts/Inter';
import {captionFamily, emphasisFamily} from './brand';

loadAnton('normal', {weights: ['400'], subsets: ['latin']});
loadArchivoBlack('normal', {weights: ['400'], subsets: ['latin']});

const inter = loadInter('normal', {
  weights: ['400', '900'],
  subsets: ['latin'],
});

const instrumentSerif = loadInstrumentSerif('italic', {
  weights: ['400'],
  subsets: ['latin'],
});

export type FontPairingId =
  | 'inter-apple-garamond'
  | 'helvetica-instrument'
  | 'display-helvetica'
  | 'brand'
  | 'scholar-helvetica';

export type FontPairing = {
  baseFamily: string;
  baseWeight: number;
  emphasisFamily: string;
  emphasisWeight: number;
  emphasisStyle: 'normal' | 'italic';
  exactAssetsAvailable: boolean;
};

export const fontPairings: Record<FontPairingId, FontPairing> = {
  'inter-apple-garamond': {
    baseFamily: inter.fontFamily,
    baseWeight: 900,
    emphasisFamily: '"Apple Garamond", "Cormorant Garamond", Georgia, serif',
    emphasisWeight: 300,
    emphasisStyle: 'italic',
    exactAssetsAvailable: false,
  },
  'helvetica-instrument': {
    baseFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    baseWeight: 700,
    emphasisFamily: instrumentSerif.fontFamily,
    emphasisWeight: 400,
    emphasisStyle: 'italic',
    exactAssetsAvailable: true,
  },
  'display-helvetica': {
    baseFamily: '"Anton", "Archivo Black", Impact, sans-serif',
    baseWeight: 900,
    emphasisFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    emphasisWeight: 700,
    emphasisStyle: 'normal',
    exactAssetsAvailable: false,
  },
  // The user's own caption and emphasis faces from brand.json (house default: Poppins + Instrument Serif).
  // Getters: brand.ts swaps in the family name the font module registers once it loads.
  brand: {
    get baseFamily() {
      return captionFamily;
    },
    baseWeight: 700,
    get emphasisFamily() {
      return emphasisFamily;
    },
    emphasisWeight: 400,
    emphasisStyle: 'italic',
    exactAssetsAvailable: true,
  },
  'scholar-helvetica': {
    baseFamily: '"Scholar", "Iowan Old Style", Georgia, serif',
    baseWeight: 400,
    emphasisFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    emphasisWeight: 400,
    emphasisStyle: 'normal',
    exactAssetsAvailable: false,
  },
};
