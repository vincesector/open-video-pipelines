export type TWord = {text: string; start: number; end: number};

/** One sentence of the script, with everything the planner needs to score it. */
export type Beat = {
  index: number;
  start: number;
  end: number;
  text: string;
  words: TWord[];
  tags: BeatTag[];
  /** Words per second across the beat. Fast delivery wants fewer graphics. */
  pace: number;
};

export type BeatTag =
  | 'hook'        // opening claim, first 3 seconds
  | 'stat'        // contains a number worth showing
  | 'brand'       // names a product or company
  | 'list'        // enumerates 2+ items
  | 'claim'       // an assertion with no visual proof available
  | 'demo'        // describes a UI action or process
  | 'connective'  // linking language, no concrete noun
  | 'emphasis'    // the punchline of a section
  | 'cta';

export type AssetKind = 'screenRecording' | 'screenshot' | 'logo' | 'chartData' | 'none';

export type Asset = {
  id: string;
  kind: AssetKind;
  /** Lowercase keywords this asset answers to. */
  matches: string[];
  src?: string;
};

export type Device =
  | 'neonPill'
  | 'satelliteChips'
  | 'neonPanel'
  | 'perspectiveCard'
  | 'screenTakeover'
  | 'punchIn'
  | 'clean';

export type PlannedBeat = {
  beat: number;
  start: number;
  end: number;
  device: Device;
  score: number;
  why: string;
  assetId?: string;
  /**
   * Copy for the device, when something smarter than the regex fallback has
   * written it. The planner picks WHICH device fires; deciding what three words
   * belong in the pill is a language job — hand it to a model and write the
   * result here. AutoScene prefers these over its own keyword extraction.
   */
  labels?: string[];
  /** Focus treatment to apply while this device is alive. */
  focus: {bgBlur: number; bgDim: number; fgBlur: number};
  camera?: {scale: number; y: number};
};
