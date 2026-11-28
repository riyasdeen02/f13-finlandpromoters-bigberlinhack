import type { Note, Tune } from "./types";

export const mtof = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const ftom = (hz: number) => 69 + 12 * Math.log2(hz / 440);

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12];

/**
 * Read typed notes: "C E G", "C4 D#4 Bb3", "-" for a rest.
 * A trailing "_" doubles the length ("G_"). Returns null if the text is not notes.
 */
export function parseNotes(text: string): Tune | null {
  const tokens = text.trim().split(/[\s,|]+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const notes: Note[] = [];
  for (const token of tokens) {
    if (/^[-.]+$/.test(token)) {
      notes.push([null, token.length]);
      continue;
    }
    const m = /^([A-Ga-g])([#b♯♭]?)(\d)?(_*)$/.exec(token);
    if (!m) return null;
    const accidental = m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0;
    const octave = m[3] ? Number(m[3]) : 4;
    notes.push([12 * (octave + 1) + STEP[m[1].toLowerCase()] + accidental, 2 ** m[4].length]);
  }
  return { bpm: 120, notes };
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

/** Turn pitch readings taken every `frameMs` into notes. */
export function framesToTune(frames: (number | null)[], frameMs: number): Tune | null {
  const bpm = 120;
  const beatMs = 60_000 / bpm;
  const notes: Note[] = [];
  let i = 0;
  while (i < frames.length) {
    const value = frames[i] === null ? null : Math.round(frames[i]!);
    let j = i + 1;
    while (j < frames.length && (frames[j] === null ? null : Math.round(frames[j]!)) === value) j++;
    const ms = (j - i) * frameMs;
    if (ms >= 110) {
      const beats = Math.max(0.5, Math.round((ms / beatMs) * 2) / 2);
      const last = notes[notes.length - 1];
      if (value === null && last?.[0] === null) last[1] += beats;
      else notes.push([value, Math.min(beats, 4)]);
    }
    i = j;
  }
  while (notes[0]?.[0] === null) notes.shift();
  while (notes[notes.length - 1]?.[0] === null) notes.pop();
  return notes.filter((n) => n[0] !== null).length >= 2 ? { bpm, notes } : null;
}
