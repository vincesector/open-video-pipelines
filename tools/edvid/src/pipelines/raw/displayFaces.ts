/**
 * Mirrors `skills/raw-edit/template/remotion/src/lib/displayFaces.ts`.
 * Two headline faces, both real @remotion/google-fonts loads (never a local
 * .otf/.ttf path, even if the same faces are also installed on the machine).
 */
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";

export type DisplayFaceId = "anton" | "poppins";

const anton = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });
const poppinsBlack = loadPoppins("normal", { weights: ["900"], subsets: ["latin"] });

export const displayFaces: Record<DisplayFaceId, { fontFamily: string; fontWeight: number; letterSpacing: string }> = {
  anton: { fontFamily: anton.fontFamily, fontWeight: 400, letterSpacing: "-0.02em" },
  poppins: { fontFamily: poppinsBlack.fontFamily, fontWeight: 900, letterSpacing: "-0.01em" },
};

export type HeadlineStyleId = "anton-block" | "poppins-block";

export const HEADLINE_STYLE_IDS: HeadlineStyleId[] = ["anton-block", "poppins-block"];

export const headlineStyles: Record<HeadlineStyleId, { face: DisplayFaceId }> = {
  "anton-block": { face: "anton" },
  "poppins-block": { face: "poppins" },
};
