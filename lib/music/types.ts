/** Shared between server and browser. */

export interface PartCount {
  name: string;
  count: number;
}

export interface Voice {
  /** Exact part name from the drawing. */
  part: string;
  /** "pitched" plays melodies; "hit" is percussion. */
  kind: "pitched" | "hit";
  /** What it should sound like, for the sound generator. */
  sound: string;
  seconds: number;
  /** How the part moves when it sounds, the way the real thing would. Missing: a short shake. */
  motion?: Motion;
  /** Which way it moves first. */
  direction?: Direction;
  /** For a slide: the drawn part it travels along (a toaster lever's track), so it moves the real distance. */
  along?: string;
  /**
   * For the sounding part of a real musical instrument: what kind of sound it is, played by a
   * built-in model of that instrument. Missing: the part gets a generated sound effect.
   */
  timbre?: Timbre;
  /** For a real instrument's pitched part: the MIDI notes its pieces really play, lowest first. */
  tuning?: number[];
}

export const TIMBRES = ["plucked", "piano", "mallet", "bell", "wind", "brass", "bowed", "kick", "snare", "hat", "cymbal", "tom"] as const;
export type Timbre = (typeof TIMBRES)[number];

export const MOTIONS = ["lift", "press", "slide", "spin", "flip", "swing", "shake"] as const;
export type Motion = (typeof MOTIONS)[number];
export const DIRECTIONS = ["up", "down", "left", "right"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface Design {
  tagline: string;
  voices: Voice[];
  /** False when no sound key is set and the browser synth is used. */
  samples: boolean;
  /** What the object suits best in a band: carrying the tune, or keeping the beat. */
  role?: "melody" | "rhythm";
  /**
   * The rest of an everyday object: parts that are not played as notes but still sound when
   * struck, each with what it is made of. A knock on a toaster's body is a knock on metal.
   */
  taps?: Tap[];
}

export const MATERIALS = ["metal", "glass", "plastic", "wood", "rubber", "ceramic", "fabric", "paper", "stone"] as const;
export type Material = (typeof MATERIALS)[number];

export interface Tap {
  /** Exact part name from the drawing. */
  part: string;
  material: Material;
  /**
   * What knocking on this part sounds like, for the sound generator: its material, shape, size
   * and whether it is hollow. Missing: the plain knock of its material.
   */
  sound?: string;
}

/**
 * What a knock on each material sounds like, for the sound generator. One sound per material,
 * shared by every object: the size of the part struck then sets how high or low it rings.
 */
export const KNOCK: Record<Material, string> = {
  metal: "One single knuckle knock on a hollow thin sheet metal casing. Short dry metallic clank. Close microphone, no reverb, no echo.",
  glass: "One single fingernail tap on a thick drinking glass. Short clear dry clink. Close microphone, no reverb, no echo.",
  plastic: "One single knuckle knock on a hollow hard plastic casing. Short dull dry tock. Close microphone, no reverb, no echo.",
  wood: "One single knuckle knock on a solid wooden board. Short warm dry knock. Close microphone, no reverb, no echo.",
  rubber: "One single finger flick on a thick soft rubber surface. Short dull dry thud. Close microphone, no reverb, no echo.",
  ceramic: "One single tap of a teaspoon on a ceramic mug. Short bright dry clink. Close microphone, no reverb, no echo.",
  fabric: "One single pat of a hand on a firm cushion. Short soft dry thump. Close microphone, no reverb, no echo.",
  paper: "One single finger tap on an empty cardboard box. Short hollow dry thump. Close microphone, no reverb, no echo.",
  stone: "One single knock of a pebble on a stone slab. Short hard dry click. Close microphone, no reverb, no echo.",
};

/** [midi note or null for a rest, length in beats] */
export type Note = [number | null, number];

export interface Tune {
  bpm: number;
  notes: Note[];
}
