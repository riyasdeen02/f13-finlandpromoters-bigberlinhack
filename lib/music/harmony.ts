import { LOOP_BARS, type Track, type TrackNote } from "./library";

/**
 * Write a harmony part for a melody: find its key, pick the chord that fits each bar, and
 * play that chord's root and fifth low down. Works for any melody in the loop, so a hummed
 * tune gets a bass line without anyone writing one.
 */

// How strongly each note of the scale belongs to a major or a minor key (Krumhansl's profiles).
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// Chords of the key as [steps above the tonic, minor?], with how commonly each is used.
const MAJOR_CHORDS: [number, boolean, number][] = [[0, false, 1], [5, false, 0.7], [7, false, 0.8], [9, true, 0.3], [2, true, 0.15], [4, true, 0.05]];
const MINOR_CHORDS: [number, boolean, number][] = [[0, true, 1], [5, true, 0.7], [7, false, 0.8], [8, false, 0.3], [3, false, 0.2], [10, false, 0.2]];

const pc = (n: number) => ((n % 12) + 12) % 12;

/** The key a set of notes is most likely in. */
export function findKey(notes: TrackNote[]): { tonic: number; minor: boolean } {
  const weight = new Array(12).fill(0);
  for (const n of notes) weight[pc(n.pitch)] += n.len;
  // Where the tune comes to rest says a lot about its home note.
  const last = notes.reduce((a, b) => (b.beat > a.beat ? b : a));
  let best = { tonic: 0, minor: false, score: -Infinity };
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const minor of [false, true]) {
      const profile = minor ? MINOR : MAJOR;
      let score = 0;
      for (let i = 0; i < 12; i++) score += weight[(tonic + i) % 12] * profile[i];
      if (pc(last.pitch) === tonic) score += 1; // a hint only: a phrase can stop away from home
      // Notes outside a key's scale count heavily against it (a minor key may raise its seventh).
      const scale = minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
      for (let i = 0; i < 12; i++) if (!scale.includes(i)) score -= weight[(tonic + i) % 12] * 6;
      if (weight[tonic] === 0) score -= 12; // a tune that never touches a note is not in its key
      if (!minor) score *= 1.12; // between a major key and its relative minor, major is the safer guess
      if (score > best.score) best = { tonic, minor, score };
    }
  }
  return best;
}

/** A bass note for a pitch class, kept in the octave and a half above low E. */
const low = (pitchClass: number) => (pitchClass >= 4 ? 36 + pitchClass : 48 + pitchClass);

/** Chords change every two beats, as they do in most simple songs. */
const SPAN = 2;

export function harmonise(melody: Track): Track {
  const notes = melody.notes.filter((n) => melody.kind === "melody" && n.len > 0);
  if (notes.length === 0) return { kind: "melody", notes: [] };
  const { tonic, minor } = findKey(notes);
  const chords = minor ? MINOR_CHORDS : MAJOR_CHORDS;
  const spans = (LOOP_BARS * 4) / SPAN;
  const lastSung = Math.max(...notes.map((n) => n.beat));

  const out: TrackNote[] = [];
  let previous = 0;
  for (let i = 0; i < spans; i++) {
    const from = i * SPAN;
    const here = notes.filter((n) => n.beat < from + SPAN && n.beat + n.len > from);
    let choice = previous;
    if (here.length) {
      let bestScore = -Infinity;
      chords.forEach(([step, isMinor, common], c) => {
        const root = pc(tonic + step);
        const third = pc(root + (isMinor ? 3 : 4));
        const fifth = pc(root + 7);
        const seventh = pc(root + 10);
        let score = common;
        for (const n of here) {
          const sounding = Math.min(n.beat + n.len, from + SPAN) - Math.max(n.beat, from);
          const strong = n.beat <= from ? 1.6 : 1;
          const p = pc(n.pitch);
          // Any note of the chord fits; the fifth chord of the key also takes its seventh.
          const fit = p === root || p === third || p === fifth ? 1 : p === seventh && step === 7 ? 0.6 : -0.7;
          score += sounding * strong * fit;
        }
        if (c === previous && i > 0) score -= 0.25; // a line that moves is a little better than one that sits
        if (c === 0 && (i === 0 || from >= lastSung)) score += 1.2; // start and finish at home
        if (score > bestScore) {
          bestScore = score;
          choice = c;
        }
      });
    }
    previous = choice;
    const root = pc(tonic + chords[choice][0]);
    // The root, then a quick fifth leading into the next chord.
    out.push({ beat: from, len: 1.5, pitch: low(root) }, { beat: from + 1.5, len: 0.5, pitch: low(pc(root + 7)) });
  }
  return { kind: "melody", notes: out };
}
