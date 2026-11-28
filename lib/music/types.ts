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
}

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
