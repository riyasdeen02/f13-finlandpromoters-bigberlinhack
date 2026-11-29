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

/** A key: its home note as a pitch class (0 = C) and whether it is minor. */
export interface Key {
  tonic: number;
  minor: boolean;
}

const NAMES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "D minor", "F# major", "Bb", "Am" as a key; null when it cannot be read. */
export function keyFromName(name: string | undefined): Key | null {
  const m = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(m(?:in(?:or)?)?|maj(?:or)?)?\b/i.exec(name ?? "");
  if (!m) return null;
  const shift = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  const minor = !!m[3] && /^m(in|$)/i.test(m[3]) && !/^maj/i.test(m[3]);
  return { tonic: (((NAMES[m[1].toLowerCase()] + shift) % 12) + 12) % 12, minor };
}

/** The key a melody is in, from its notes (Krumhansl's key profiles). */
export function findKey(notes: TrackNote[]): Key {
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

/** The notes of a key, as steps above its home note. A minor key may raise its seventh. */
const scaleOf = (key: Key) => (key.minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]);

/**
 * Lock a melody to a key: every note outside the key's scale moves to the scale note next to
 * it, so a hummed tune cannot be out of tune with the band. A note that sits exactly between
 * two scale notes goes to the one nearer the note before it, which keeps the line smooth.
 */
export function lockToKey(track: Track, key: Key): Track {
  if (track.kind !== "melody") return track;
  const scale = scaleOf(key);
  const inKey = (n: number) => scale.includes(pc(n - key.tonic));
  let previous: number | null = null;
  const notes = track.notes.map((n) => {
    let pitch = n.pitch;
    if (!inKey(pitch)) {
      // Scale notes are never more than two semitones apart, so a neighbour is always in key.
      const [down, up] = [pitch - 1, pitch + 1];
      if (inKey(down) && inKey(up)) pitch = previous !== null && Math.abs(up - previous) < Math.abs(down - previous) ? up : down;
      else pitch = inKey(down) ? down : up;
    }
    previous = pitch;
    return { ...n, pitch };
  });
  return { ...track, notes };
}

/**
 * Bring a tune into a key that something else already set. First the whole tune is moved, up
 * or down by as little as possible, to where most of it lies on the key's scale: sung a tone
 * too high, it comes down a tone and keeps its shape. Only what is still off the scale after
 * that is nudged onto it.
 */
export function fitToKey(track: Track, key: Key): Track {
  if (track.kind !== "melody" || track.notes.length === 0) return track;
  const scale = scaleOf(key);
  const off = (shift: number) =>
    track.notes.reduce((sum, n) => sum + (scale.includes(pc(n.pitch + shift - key.tonic)) ? 0 : n.len), 0);
  let best = 0;
  for (const shift of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]) {
    // A move has to earn its place: it must clearly beat staying put, and beat a smaller move.
    if (off(shift) < off(best) - 0.26) best = shift;
  }
  const moved = best ? { ...track, notes: track.notes.map((n) => ({ ...n, pitch: n.pitch + best })) } : track;
  return lockToKey(moved, key);
}

/** Chords change every two beats, as they do in most simple songs. */
const SPAN = 2;

/**
 * A triad voiced around middle C. With a previous chord, the inversion that moves the voices
 * least is chosen, so the harmony glides instead of jumping; the first chord is in root position.
 */
function voice(root: number, minor: boolean, previous: number[] | null): number[] {
  const tones = [root, pc(root + (minor ? 3 : 4)), pc(root + 7)];
  const stack = (order: number[], base: number) => {
    const out = [base];
    for (const t of order.slice(1)) {
      let n = out[out.length - 1] + 1;
      while (pc(n) !== t) n++;
      out.push(n);
    }
    return out;
  };
  const options: number[][] = [];
  for (let inversion = 0; inversion < 3; inversion++) {
    const order = [...tones.slice(inversion), ...tones.slice(0, inversion)];
    for (let base = 52; base <= 64; base++) if (pc(base) === order[0]) options.push(stack(order, base));
  }
  if (!previous) {
    return options.filter((o) => pc(o[0]) === root).sort((a, b) => Math.abs(a[0] - 57) - Math.abs(b[0] - 57))[0];
  }
  const moves = (o: number[]) => o.reduce((sum, n, k) => sum + Math.abs(n - previous[k]), 0);
  return options.sort((a, b) => moves(a) - moves(b))[0];
}

/**
 * Write a harmony for a melody: in the given key (the track's), or the key the melody is in;
 * the chord of the key that fits each two beats best, played as a full triad.
 */
export function harmonise(melody: Track, known?: Key | null): Track {
  const notes = melody.notes.filter((n) => melody.kind === "melody" && n.len > 0);
  if (notes.length === 0) return { kind: "melody", notes: [] };
  const { tonic, minor } = known ?? findKey(notes);
  const chords = minor ? MINOR_CHORDS : MAJOR_CHORDS;
  const spans = (LOOP_BARS * 4) / SPAN;
  const lastSung = Math.max(...notes.map((n) => n.beat));

  const out: TrackNote[] = [];
  let previous = 0;
  let voicing: number[] | null = null;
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
    const [step, isMinor] = chords[choice];
    voicing = voice(pc(tonic + step), isMinor, voicing);
    for (const pitch of voicing) out.push({ beat: from, len: SPAN - 0.1, pitch });
  }
  return { kind: "melody", notes: out };
}

/**
 * Harmonise a melody note by note: every note becomes a chord of the key that contains it, with
 * the melody note on top and the other two chord notes just below, so the tune stays on top
 * and keeps its exact rhythm. I, IV and V are preferred, then vi, ii and iii; a note outside
 * the key gets the major chord it tops.
 */
export function chordify(melody: Track, known?: Key | null): Track {
  const notes = melody.notes.filter((n) => n.len > 0);
  if (melody.kind !== "melody" || notes.length === 0) return melody;
  const { tonic, minor } = known ?? findKey(notes);
  // Chords of the key in order of preference: [steps above the tonic, minor?].
  const order: [number, boolean][] = minor
    ? [[0, true], [5, true], [7, false], [8, false], [3, false], [10, false]]
    : [[0, false], [5, false], [7, false], [9, true], [2, true], [4, true]];

  const out: TrackNote[] = [];
  for (const n of notes) {
    const p = pc(n.pitch);
    let tones: number[] | null = null;
    for (const [step, isMinor] of order) {
      const root = pc(tonic + step);
      const chord = [root, pc(root + (isMinor ? 3 : 4)), pc(root + 7)];
      if (chord.includes(p)) {
        tones = chord;
        break;
      }
    }
    tones ??= [pc(p - 7), pc(p - 3), p]; // outside the key: the major chord this note tops
    // The other two chord notes, each the nearest one below the melody note.
    const below = tones
      .filter((t) => t !== p)
      .map((t) => {
        let m = n.pitch - 1;
        while (pc(m) !== t) m--;
        return m;
      });
    // The added notes are new notes at their own pitch. A note played in by hand remembers the
    // key that was struck (`spot`); copied onto the chord notes, that would send all three to
    // the same key and the chord would sound as one note.
    out.push({ ...n }, ...below.map((pitch) => ({ ...n, pitch, vel: (n.vel ?? 1) * 0.8, spot: undefined })));
  }
  return { kind: "melody", notes: out };
}
