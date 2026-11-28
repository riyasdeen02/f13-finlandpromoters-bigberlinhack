import type { Note, Tune } from "./types";

export const mtof = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const ftom = (hz: number) => 69 + 12 * Math.log2(hz / 440);

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12];

/**
 * Read typed notes: "C E G", "C4 D#4 Bb3".
 * After a note: "_" doubles its length, "/" halves it, "." adds half again ("G_." is three beats).
 * "-" is a rest of one beat, "--" two, "-/" half. A first word like "96bpm" sets the speed.
 * Returns null if the text is not notes.
 */
export function parseNotes(text: string): Tune | null {
  const tokens = text.trim().split(/[\s,|]+/).filter(Boolean);
  let bpm = 120;
  const tempo = /^(\d{2,3})bpm$/i.exec(tokens[0] ?? "");
  if (tempo) {
    bpm = Math.min(200, Math.max(40, Number(tempo[1])));
    tokens.shift();
  }
  if (tokens.length < 2) return null;
  const notes: Note[] = [];
  for (const token of tokens) {
    const rest = /^(-+)(\/?)$/.exec(token);
    if (rest) {
      notes.push([null, rest[2] ? 0.5 : rest[1].length]);
      continue;
    }
    const m = /^([A-Ga-g])([#b♯♭]?)(\d)?(_*|\/)(\.?)$/.exec(token);
    if (!m) return null;
    const accidental = m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0;
    const octave = m[3] ? Number(m[3]) : 4;
    const length = (m[4] === "/" ? 0.5 : 2 ** m[4].length) * (m[5] ? 1.5 : 1);
    notes.push([12 * (octave + 1) + STEP[m[1].toLowerCase()] + accidental, length]);
  }
  return { bpm, notes };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const PENTATONIC = [0, 2, 4, 7, 9];

/** `count` rising notes from middle C. Few keys get the scale that always sounds good. */
export function scaleNotes(count: number): number[] {
  const scale = count <= 10 ? PENTATONIC : MAJOR;
  const reach = Math.min(count, scale.length * 2 + 1); // at most two octaves
  return Array.from({ length: count }, (_, i) => {
    const step = count === 1 ? 0 : Math.round((i * (reach - 1)) / (count - 1));
    return 60 + 12 * Math.floor(step / scale.length) + scale[step % scale.length];
  });
}

/** Write a tune back as typed notes, so a hummed tune can be read and edited. */
export function tuneToText(tune: Tune): string {
  const length = (beats: number) =>
    beats <= 0.5 ? "/" : beats < 1.5 ? "" : beats < 2 ? "." : beats < 3 ? "_" : beats < 4 ? "_." : "__";
  const notes = tune.notes.map(([midi, beats]) => {
    if (midi === null) return beats <= 0.5 ? "-/" : "-".repeat(Math.round(beats));
    return `${noteName(midi)}${Math.floor(midi / 12) - 1}${length(beats)}`;
  });
  return `${tune.bpm}bpm ${notes.join(" ")}`;
}
