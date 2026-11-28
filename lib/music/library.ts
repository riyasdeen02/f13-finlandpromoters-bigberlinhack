/**
 * Songs the whole band can play. Each song has one part per role; every instrument plays the
 * part for its role. Stand-in data: real songs will be scraped later.
 */

export interface TrackNote {
  /** Start, in beats from the start of the loop. */
  beat: number;
  /** Length in beats. */
  len: number;
  /** MIDI note for melody and bass; drum row (see DRUM_ROWS) for rhythm. */
  pitch: number;
}

/** Every track loops over four bars of 4/4. */
export const LOOP_BARS = 4;
export const LOOP_BEATS = LOOP_BARS * 4;

export interface Track {
  kind: "melody" | "drums";
  notes: TrackNote[];
}

export type Role = "rhythm" | "melody" | "bass";
export const ROLES: { id: Role; label: string }[] = [
  { id: "rhythm", label: "Rhythm" },
  { id: "melody", label: "Melody" },
  { id: "bass", label: "Bass" },
];

export interface Song {
  id: string;
  name: string;
  parts: Record<Role, Track>;
}

export const DRUM_ROWS = ["Kick", "Snare", "Hat"] as const;
const KICK = 0;
const SNARE = 1;
const HAT = 2;

const hits = (pitch: number, beats: number[]) => beats.map((beat) => ({ beat, len: 0.25, pitch }));
/** A pattern of `length` beats, repeated to fill the loop. */
const repeat = (beats: number[], length = 4) =>
  Array.from({ length: LOOP_BEATS / length }, (_, i) => beats.map((b) => b + i * length)).flat();
const eighths = () => repeat([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);

/** Notes from [midi, beats] pairs, played back to back. */
function line(pairs: [number, number][]): TrackNote[] {
  let at = 0;
  return pairs.map(([pitch, len]) => {
    const note = { beat: at, len, pitch };
    at += len;
    return note;
  });
}

const drums = (notes: TrackNote[]): Track => ({ kind: "drums", notes });
const tune = (pairs: [number, number][]): Track => ({ kind: "melody", notes: line(pairs) });
/** A short figure repeated `times` times. */
const again = (pairs: [number, number][], times: number) => Array.from({ length: times }, () => pairs).flat();

// Melody notes around middle C; bass an octave or two below.
const C = 60, D = 62, E = 64, F = 65, G = 67, A = 69;
const bC = 48, bF = 41, bG = 43, bA = 45, bE = 40;

export const SONGS: Song[] = [
  {
    id: "ode",
    name: "Ode to Joy",
    parts: {
      melody: tune([
        [E, 1], [E, 1], [F, 1], [G, 1], [G, 1], [F, 1], [E, 1], [D, 1],
        [C, 1], [C, 1], [D, 1], [E, 1], [E, 1.5], [D, 0.5], [D, 2],
      ]),
      bass: tune(again([[bC, 2], [bC, 2], [bG, 2], [bG, 2]], 2)),
      rhythm: drums([...hits(KICK, repeat([0, 2, 2.5])), ...hits(SNARE, repeat([1, 3])), ...hits(HAT, eighths())]),
    },
  },
  {
    id: "twinkle",
    name: "Twinkle Twinkle",
    parts: {
      melody: tune([
        [C, 1], [C, 1], [G, 1], [G, 1], [A, 1], [A, 1], [G, 2],
        [F, 1], [F, 1], [E, 1], [E, 1], [D, 1], [D, 1], [C, 2],
      ]),
      bass: tune([[bC, 2], [bC, 2], [bF, 2], [bC, 2], [bF, 2], [bC, 2], [bG, 2], [bC, 2]]),
      rhythm: drums([...hits(KICK, repeat([0, 2])), ...hits(SNARE, repeat([1, 3])), ...hits(HAT, repeat([0, 1, 2, 3]))]),
    },
  },
  {
    id: "jacques",
    name: "Frère Jacques",
    parts: {
      melody: tune([
        [C, 1], [D, 1], [E, 1], [C, 1], [C, 1], [D, 1], [E, 1], [C, 1],
        [E, 1], [F, 1], [G, 2], [E, 1], [F, 1], [G, 2],
      ]),
      bass: tune(again([[bC, 1], [bG, 1]], 8)),
      // A march: kick on every beat, snare on the off-beats.
      rhythm: drums([...hits(KICK, repeat([0, 1, 2, 3])), ...hits(SNARE, repeat([0.5, 1.5, 2.5, 3.5]))]),
    },
  },
  {
    id: "elise",
    name: "Für Elise",
    parts: {
      // The opening phrase, played twice.
      melody: tune(
        again(
          [
            [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
            [69, 1.5], [60, 0.5], [64, 0.5], [69, 0.5], [71, 1],
          ],
          2,
        ),
      ),
      bass: tune([[bE, 4], [bA, 4], [bE, 4], [bA, 4]]),
      rhythm: drums([...hits(KICK, repeat([0, 2.5])), ...hits(HAT, eighths())]),
    },
  },
];

export const emptyTrack = (role: Role): Track => ({ kind: role === "rhythm" ? "drums" : "melody", notes: [] });

/**
 * A first guess at what an object does in the band, from its name. The person can change it.
 * Stand-in until Gemini decides this along with how the object sounds.
 */
export function guessRole(name: string): Role {
  const n = name.toLowerCase();
  if (/(bass|tuba|cello|bassoon|didgeridoo|washing machine|fridge|barrel)/.test(n)) return "bass";
  if (/(drum|kit|cajon|bongo|conga|tambourine|cymbal|snare|bucket|pan\b|pot\b|box|toaster|cone|table|door|stapler)/.test(n))
    return "rhythm";
  return "melody";
}
