import { LOOP_BEATS, type Track, type TrackNote } from "./library";

/**
 * Ready-made tracks to start a band from. Every one is a well-known piece that is out of
 * copyright, and its notes are copied from a written-out score, not recalled or guessed:
 * the opening theme as engraved on the piece's Wikipedia page (`source`), bar for bar, in the
 * key it is printed in. A few are moved by whole octaves to sit where instruments sound best.
 * Each fills the four-bar loop exactly.
 */
export interface Piece {
  id: string;
  name: string;
  by: string;
  bpm: number;
  /** The key the theme is printed in. */
  key: string;
  /** A groove from the library that sits well under it. */
  beat: string;
  melody: Track;
  source: string;
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "E5:1.5 G#4:.5 r:1": note name with octave (or r for a rest), a colon, and its length in beats. */
function notes(written: string): Track {
  const out: TrackNote[] = [];
  let at = 0;
  for (const word of written.trim().split(/\s+/)) {
    if (word === "|") continue;
    const [name, length] = word.split(":");
    const len = Number(length);
    const m = /^([A-G])([#b]?)(\d)$/.exec(name);
    if (m) out.push({ beat: at, len, pitch: 12 * (Number(m[3]) + 1) + STEPS[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) });
    at += len;
  }
  if (Math.abs(at - LOOP_BEATS) > 1e-6) throw new Error(`A piece must fill ${LOOP_BEATS} beats, not ${at}.`);
  return { kind: "melody", notes: out };
}

const wiki = (page: string) => `https://en.wikipedia.org/wiki/${page}`;

export const PIECES: Piece[] = [
  {
    id: "mountain-king",
    name: "In the Hall of the Mountain King",
    by: "Grieg",
    bpm: 126,
    key: "B minor",
    beat: "rock",
    // The cellos' theme, two octaves up.
    melody: notes(`
      B4:.5 C#5:.5 D5:.5 E5:.5 F#5:.5 D5:.5 F#5:1 |
      F5:.5 C#5:.5 F5:1 E5:.5 C5:.5 E5:1 |
      B4:.5 C#5:.5 D5:.5 E5:.5 F#5:.5 D5:.5 F#5:.5 B5:.5 |
      A5:.5 F#5:.5 D5:.5 F#5:.5 A5:1 r:1`),
    source: wiki("In_the_Hall_of_the_Mountain_King"),
  },
  {
    id: "canon",
    name: "Canon in D",
    by: "Pachelbel",
    bpm: 84,
    key: "D major",
    beat: "hiphop",
    // The first two entries of the canon.
    melody: notes(`
      F#5:1 E5:1 D5:1 C#5:1 | B4:1 A4:1 B4:1 C#5:1 |
      D5:1 C#5:1 B4:1 A4:1 | G4:1 F#4:1 G4:1 E4:1`),
    source: wiki("Pachelbel%27s_Canon"),
  },
  {
    id: "nachtmusik",
    name: "Eine kleine Nachtmusik",
    by: "Mozart",
    bpm: 132,
    key: "G major",
    beat: "bossa",
    // The first theme, an octave down.
    melody: notes(`
      G4:1 r:.5 D4:.5 G4:1 r:.5 D4:.5 |
      G4:.5 D4:.5 G4:.5 B4:.5 D5:1 r:1 |
      C5:1 r:.5 A4:.5 C5:1 r:.5 A4:.5 |
      C5:.5 A4:.5 F#4:.5 A4:.5 D4:1 r:1`),
    source: wiki("Eine_kleine_Nachtmusik"),
  },
  {
    id: "symphony-40",
    name: "Symphony No. 40",
    by: "Mozart",
    bpm: 168,
    key: "G minor",
    beat: "house",
    // The opening theme, starting on its two-note upbeat.
    melody: notes(`
      Eb5:.5 D5:.5 |
      D5:1 Eb5:.5 D5:.5 D5:1 Eb5:.5 D5:.5 |
      D5:1 Bb5:1 r:1 Bb5:.5 A5:.5 |
      G5:1 G5:.5 F5:.5 Eb5:1 Eb5:.5 D5:.5 |
      C5:1 C5:1 r:1`),
    source: wiki("Symphony_No._40_(Mozart)"),
  },
  {
    id: "turkish-march",
    name: "Rondo alla Turca",
    by: "Mozart",
    bpm: 120,
    key: "A minor",
    beat: "rock",
    // The first strain of the right hand, top notes only.
    melody: notes(`
      B4:.25 A4:.25 G#4:.25 A4:.25 | C5:.5 r:.5 D5:.25 C5:.25 B4:.25 C5:.25 |
      E5:.5 r:.5 F5:.25 E5:.25 D#5:.25 E5:.25 |
      B5:.25 A5:.25 G#5:.25 A5:.25 B5:.25 A5:.25 G#5:.25 A5:.25 |
      C6:1 A5:.5 C6:.5 | B5:.5 A5:.5 G5:.5 A5:.5 | B5:.5 A5:.5 G5:.5 A5:.5 |
      B5:.5 A5:.5 G5:.5 F#5:.5 | E5:1`),
    source: wiki("Piano_Sonata_No._11_(Mozart)"),
  },
  {
    id: "fifth",
    name: "Symphony No. 5",
    by: "Beethoven",
    bpm: 160,
    key: "C minor",
    beat: "rock",
    // The opening motif and its answer, twice; the held notes are given two beats each.
    melody: notes(`
      r:.5 G4:.5 G4:.5 G4:.5 Eb4:2 | r:.5 F4:.5 F4:.5 F4:.5 D4:2 |
      r:.5 G4:.5 G4:.5 G4:.5 Eb4:2 | r:.5 F4:.5 F4:.5 F4:.5 D4:2`),
    source: wiki("Symphony_No._5_(Beethoven)"),
  },
  {
    id: "korobeiniki",
    name: "Korobeiniki",
    by: "Russian folk song",
    bpm: 132,
    key: "A minor",
    beat: "house",
    melody: notes(`
      E4:1.5 G#4:.5 B4:1 G#4:.5 E4:.5 |
      A4:1.5 C5:.5 E5:1 D5:.5 C5:.5 |
      B4:1.5 C5:.5 D5:1 E5:1 |
      C5:1 A4:1 A4:2`),
    source: wiki("Korobeiniki"),
  },
  {
    id: "bella-ciao",
    name: "Bella ciao",
    by: "Italian folk song",
    bpm: 126,
    key: "D minor",
    beat: "reggaeton",
    // From its three-note upbeat, an octave up.
    melody: notes(`
      A4:.5 D5:.5 E5:.5 |
      F5:.5 D5:2 A4:.5 D5:.5 E5:.5 |
      F5:.5 D5:2 A4:.5 D5:.5 E5:.5 |
      F5:1 E5:.5 D5:.5 F5:1 E5:.5 D5:.5 |
      A5:1 A5:1 A5:.5`),
    source: wiki("Bella_ciao"),
  },
];
