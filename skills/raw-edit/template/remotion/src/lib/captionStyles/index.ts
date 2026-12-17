// Caption style catalogue registry. edit.json's `style.captionStyle` selects
// an id here. Unknown or missing id falls back to "batida" and logs which id
// it didn't recognise -- never a blank caption track, never a thrown render.
import type {CaptionStyleEntry} from './types';
import {Batida} from './batida';
import {Impacto} from './impacto';
import {Marcador} from './marcador';
import {Recorte} from './recorte';
import {Pilha} from './pilha';
import {Sussurro} from './sussurro';
import {Maquina} from './maquina';
import {Narrador} from './narrador';
import {Contorno} from './contorno';

export const DEFAULT_CAPTION_STYLE = 'batida';

// Ranked by expected use, same order as caption-styles.md's table.
export const captionStyles: Record<string, CaptionStyleEntry> = {
  batida: {id: 'batida', component: Batida, defaultFont: 'Poppins', meta: {name: 'Batida', charBudget: 28}},
  impacto: {id: 'impacto', component: Impacto, defaultFont: 'Anton', meta: {name: 'Impacto', charBudget: 20, faceSafe: true}},
  marcador: {id: 'marcador', component: Marcador, defaultFont: 'Montserrat', meta: {name: 'Marcador', charBudget: 30}},
  recorte: {id: 'recorte', component: Recorte, defaultFont: 'Poppins', meta: {name: 'Recorte', charBudget: 18}},
  pilha: {id: 'pilha', component: Pilha, defaultFont: 'Inter', meta: {name: 'Pilha', charBudget: 24}},
  sussurro: {id: 'sussurro', component: Sussurro, defaultFont: 'Poppins', meta: {name: 'sussurro', charBudget: 34}},
  maquina: {id: 'maquina', component: Maquina, defaultFont: 'JetBrains Mono', meta: {name: 'Máquina', charBudget: 40}},
  narrador: {id: 'narrador', component: Narrador, defaultFont: 'Lora', meta: {name: 'Narrador', charBudget: 64}},
  contorno: {id: 'contorno', component: Contorno, defaultFont: 'Archivo Black', meta: {name: 'Contorno', charBudget: 22}},
};

export const resolveCaptionStyle = (id: string | undefined): CaptionStyleEntry => {
  if (id && id in captionStyles) return captionStyles[id];
  // eslint-disable-next-line no-console
  console.warn(`[captionStyles] unrecognised captionStyle id "${id}", falling back to "${DEFAULT_CAPTION_STYLE}"`);
  return captionStyles[DEFAULT_CAPTION_STYLE];
};
