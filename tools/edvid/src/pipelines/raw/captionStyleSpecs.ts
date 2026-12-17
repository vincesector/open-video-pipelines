/**
 * The 9 real caption styles implemented in
 * `skills/raw-edit/template/remotion/src/lib/captionStyles/*.tsx`,
 * specced in `references/caption-styles.md`. Font families, weights and
 * colour treatments here are read straight off those component files (not
 * approximated) so a card in the browser looks like what Remotion actually
 * renders, same rule fontPairings.ts already follows for dynamic-edit.
 * Loaded via the same `@remotion/google-fonts` npm route as the render
 * template, never a local file, so the browser resolves the identical woff2
 * the render does (verified correction 1).
 */
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadArchivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadLora } from "@remotion/google-fonts/Lora";
import { loadFont as loadMontserrat } from "@remotion/google-fonts/Montserrat";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";

const poppins800 = loadPoppins("normal", { weights: ["800"], subsets: ["latin"] });
const poppins600 = loadPoppins("normal", { weights: ["600"], subsets: ["latin"] });
const poppins500 = loadPoppins("normal", { weights: ["500"], subsets: ["latin"] });
const anton = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });
const montserrat800 = loadMontserrat("normal", { weights: ["800"], subsets: ["latin"] });
const inter600 = loadInter("normal", { weights: ["600"], subsets: ["latin"] });
const jetBrainsMono = loadJetBrainsMono("normal", { weights: ["700"], subsets: ["latin"] });
const lora = loadLora("normal", { weights: ["500"], subsets: ["latin"] });
const archivoBlack = loadArchivoBlack("normal", { weights: ["400"], subsets: ["latin"] });

export type CaptionStyleId =
  | "batida"
  | "impacto"
  | "marcador"
  | "recorte"
  | "pilha"
  | "sussurro"
  | "maquina"
  | "narrador"
  | "contorno";

/** Ranked by expected use, per caption-styles.md's own table. */
export const CAPTION_STYLE_IDS: CaptionStyleId[] = [
  "batida",
  "impacto",
  "marcador",
  "recorte",
  "pilha",
  "sussurro",
  "maquina",
  "narrador",
  "contorno",
];

export const captionStyleNames: Record<CaptionStyleId, string> = {
  batida: "Batida",
  impacto: "Impacto",
  marcador: "Marcador",
  recorte: "Recorte",
  pilha: "Pilha",
  sussurro: "sussurro",
  maquina: "Máquina",
  narrador: "Narrador",
  contorno: "Contorno",
};

export const captionStyleMechanic: Record<CaptionStyleId, string> = {
  batida: "karaokê palavra a palavra",
  impacto: "estouro em grupo de palavras",
  marcador: "pílula sólida acompanha a fala",
  recorte: "etiquetas de papel recortado",
  pilha: "linhas empilhadas, mais antigas apagam",
  sussurro: "revelação suave, minúsculas, ignora a cor",
  maquina: "máquina de escrever, monoespaçada",
  narrador: "fade documental, ignora a cor",
  contorno: "contorno vazado que preenche e drena",
};

export const captionFontFamily: Record<CaptionStyleId, string> = {
  batida: poppins800.fontFamily,
  impacto: anton.fontFamily,
  marcador: montserrat800.fontFamily,
  recorte: poppins600.fontFamily,
  pilha: inter600.fontFamily,
  sussurro: poppins500.fontFamily,
  maquina: jetBrainsMono.fontFamily,
  narrador: lora.fontFamily,
  contorno: archivoBlack.fontFamily,
};

export const isCaptionStyleId = (value: string): value is CaptionStyleId =>
  (CAPTION_STYLE_IDS as string[]).includes(value);
