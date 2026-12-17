/**
 * Loose mirror of `skills/dynamic-edit/template/remotion/src/lib/plan.ts`.
 * Deliberately NOT a strict schema: rule 1 (mutate in place) means the panel
 * must render and preserve fields it doesn't know about (cutDir, lens,
 * defocus, _motion, _sfx, and whatever the next edit adds), so every plan
 * field beyond the ones the timeline needs is untyped `unknown`.
 */
export type PlanEvent = { type: string } & Record<string, unknown>;

export type Plan = {
  source: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  events: PlanEvent[];
} & Record<string, unknown>;

/** Parses without throwing; returns null for invalid JSON so the panel can
 * show an error instead of crashing (never "validation that refuses a
 * file", this is a syntax check, not a schema check). */
export const parsePlan = (text: string): Plan | null => {
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && Array.isArray(value.events)) {
      return value as Plan;
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Frame range for any event, known type or not. Covers both authoring
 * conventions in the schema: from/to for ranged events (roto, logo, scene),
 * at/hold for landing-point events (punch, reframe, bigWord, scatter).
 */
export const eventRange = (event: PlanEvent): [number, number] => {
  const from = typeof event.from === "number" ? event.from : undefined;
  const to = typeof event.to === "number" ? event.to : undefined;
  if (from !== undefined && to !== undefined) return [from, to];

  const at = typeof event.at === "number" ? event.at : undefined;
  const hold = typeof event.hold === "number" ? event.hold : 0;
  if (at !== undefined) return [at, at + hold];

  return [0, 0];
};
