import type { Note, Tune } from "./types";

export const mtof = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const ftom = (hz: number) => 69 + 12 * Math.log2(hz / 440);

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12];

/**
 * Read typed notes: "C E G", "C4 D#4 Bb3", "-" for a rest.
 * A trailing "_" doubles the length ("G_"), "/" halves it ("G/"). Returns null if the text is not notes.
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
    const m = /^([A-Ga-g])([#b♯♭]?)(\d)?(_*|\/)$/.exec(token);
    if (!m) return null;
    const accidental = m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0;
    const octave = m[3] ? Number(m[3]) : 4;
    notes.push([12 * (octave + 1) + STEP[m[1].toLowerCase()] + accidental, m[4] === "/" ? 0.5 : 2 ** m[4].length]);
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

/** Write a tune back as typed notes, so a hummed tune can be read and edited. */
export function tuneToText(tune: Tune): string {
  return tune.notes
    .map(([midi, beats]) => {
      if (midi === null) return "-";
      const length = beats <= 0.5 ? "/" : beats >= 4 ? "__" : beats >= 2 ? "_" : "";
      return `${noteName(midi)}${Math.floor(midi / 12) - 1}${length}`;
    })
    .join(" ");
}

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/**
 * Turn pitch readings taken every `frameMs` into notes.
 * A voice wobbles, so readings within most of a semitone of each other count as one note,
 * and its pitch is the middle reading. Very short blips are dropped.
 */
export function framesToTune(frames: (number | null)[], frameMs: number): Tune | null {
  const bpm = 120;
  const beatMs = 60_000 / bpm;
  // Remove single-frame glitches (a lone octave jump or dropout).
  const clean = frames.map((f, i) => {
    const near = [frames[i - 1], f, frames[i + 1]].filter((v): v is number => v != null);
    return f === null ? (near.length === 2 ? (near[0] + near[1]) / 2 : null) : middle(near);
  });

  const notes: Note[] = [];
  let run: number[] = [];
  let quiet = 0;
  const close = () => {
    if (run.length * frameMs >= 120) {
      if (quiet * frameMs >= 300 && notes.length) {
        notes.push([null, Math.min(2, Math.max(0.5, Math.round((quiet * frameMs) / beatMs)))]);
      }
      const beats = Math.max(0.5, Math.round((run.length * frameMs * 2) / beatMs) / 2);
      notes.push([Math.round(middle(run)), Math.min(4, beats)]);
      quiet = 0;
    } else quiet += run.length;
    run = [];
  };
  for (const f of clean) {
    if (f === null) {
      if (run.length) close();
      quiet++;
    } else if (run.length && Math.abs(f - middle(run)) > 0.8) {
      close();
      run = [f];
    } else run.push(f);
  }
  if (run.length) close();
  return notes.filter((n) => n[0] !== null).length >= 2 ? { bpm, notes } : null;
}
