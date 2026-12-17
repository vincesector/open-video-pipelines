/**
 * Field editors per known event type, read straight off the Remotion
 * components that actually render them (plan.ts, punchIn.ts, reframe.ts,
 * displayFaces.ts). This is data, not logic: adding a new event type or
 * field is one entry here, not a new form.
 *
 * Suggested option lists come from what genuinely has a render path today.
 * "sustain" and "accent" are undocumented in references/plan-format.md but
 * real in punchIn.ts's PRESETS, they're listed anyway, because a datalist
 * of only the documented four would make a real working plan (which
 * uses "sustain" repeatedly) look unsupported. Free entry still accepts
 * anything not listed.
 */

export const KNOWN_TYPES = [
  "punch",
  "reframe",
  "roto",
  "bigWord",
  "scatter",
  "logo",
  "scene",
] as const;

export type KnownType = (typeof KNOWN_TYPES)[number];

export const isKnownType = (type: string): type is KnownType =>
  (KNOWN_TYPES as readonly string[]).includes(type);

const TYPE_COLOR: Record<KnownType, string> = {
  punch: "var(--color-clip-punch)",
  reframe: "var(--color-clip-reframe)",
  roto: "var(--color-clip-roto)",
  bigWord: "var(--color-clip-bigword)",
  scatter: "var(--color-clip-scatter)",
  logo: "var(--color-clip-logo)",
  scene: "var(--color-clip-scene)",
};

export const colorForType = (type: string): string =>
  TYPE_COLOR[type as KnownType] ?? "var(--color-clip-unknown)";

export const PUNCH_PRESETS = ["micro", "standard", "hard", "cut", "sustain", "accent"];
export const DISPLAY_FACES = ["anton", "bebas", "oswald", "teko", "staatliches", "archivo-black"];
export const SIDES = ["left", "right"];

export type FieldDescriptor =
  | { kind: "number"; key: string; label: string; step?: number }
  | { kind: "text"; key: string; label: string }
  | { kind: "select"; key: string; label: string; options: string[] }
  | { kind: "textarea"; key: string; label: string };

export const FIELDS_BY_TYPE: Record<KnownType, FieldDescriptor[]> = {
  punch: [
    { kind: "number", key: "at", label: "Frame de chegada" },
    { kind: "number", key: "hold", label: "Hold (frames)" },
    { kind: "select", key: "preset", label: "Preset", options: PUNCH_PRESETS },
    { kind: "number", key: "scale", label: "Escala (opcional, sobrescreve o preset)", step: 0.01 },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  reframe: [
    { kind: "number", key: "at", label: "Frame de chegada" },
    { kind: "number", key: "hold", label: "Hold (frames)" },
    { kind: "select", key: "subjectSide", label: "Lado do sujeito", options: SIDES },
    { kind: "number", key: "targetX", label: "targetX (opcional)", step: 0.01 },
    { kind: "number", key: "scale", label: "Escala (opcional)", step: 0.01 },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  roto: [
    { kind: "number", key: "from", label: "Frame inicial" },
    { kind: "number", key: "to", label: "Frame final" },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  bigWord: [
    { kind: "number", key: "at", label: "Frame de chegada" },
    { kind: "number", key: "hold", label: "Hold (frames)" },
    { kind: "text", key: "text", label: "Texto" },
    { kind: "select", key: "face", label: "Fonte", options: DISPLAY_FACES },
    { kind: "number", key: "size", label: "Tamanho (opcional, fração da altura)", step: 0.01 },
    { kind: "number", key: "y", label: "Deslocamento Y (opcional)", step: 0.01 },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  scatter: [
    { kind: "number", key: "at", label: "Frame de chegada" },
    { kind: "number", key: "hold", label: "Hold (frames)" },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  logo: [
    { kind: "number", key: "from", label: "Frame inicial" },
    { kind: "number", key: "to", label: "Frame final" },
    { kind: "select", key: "side", label: "Lado", options: SIDES },
    { kind: "number", key: "x", label: "X (opcional)", step: 0.01 },
    { kind: "number", key: "y", label: "Y (opcional)", step: 0.01 },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
  scene: [
    { kind: "number", key: "from", label: "Frame inicial" },
    { kind: "number", key: "to", label: "Frame final" },
    { kind: "text", key: "comp", label: "Composição" },
    { kind: "textarea", key: "reason", label: "Motivo" },
  ],
};
