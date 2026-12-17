// Reads brand.json (written by the scaffold step from `scripts/lib/vp_config.py --json`,
// falling back to style/house.json). The house defaults below are the last resort
// when a key is missing, so a partial brand.json never breaks a render.
import brandJson from '../../brand.json';

type Colors = {
  base: string;
  panel: string;
  text: string;
  muted: string;
  accent: string;
  alert: string;
  secondary: string;
  highlight: string;
};

type Fonts = {display: string; body: string; caption: string; emphasis: string};

const defaults: {colors: Colors; fonts: Fonts} = {
  colors: {
    base: '#0B0E12',
    panel: '#161B22',
    text: '#F3F5F8',
    muted: '#8B95A3',
    accent: '#3FD9B5',
    alert: '#FF6B6E',
    secondary: '#8C7BFF',
    highlight: '#FFD23F',
  },
  fonts: {display: 'Anton', body: 'Inter', caption: 'Poppins', emphasis: 'Instrument Serif'},
};

const user = brandJson as {colors?: Partial<Colors>; fonts?: Partial<Fonts>};

export const brand = {
  colors: {...defaults.colors, ...(user.colors ?? {})},
  fonts: {...defaults.fonts, ...(user.fonts ?? {})},
};
