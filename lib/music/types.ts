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
}

/** [midi note or null for a rest, length in beats] */
export type Note = [number | null, number];

export interface Tune {
  bpm: number;
  notes: Note[];
}
