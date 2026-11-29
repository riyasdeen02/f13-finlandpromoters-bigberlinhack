/**
 * Songs the whole band can play. Each song has one part per role; every instrument plays the
 * part for its role. Stand-in data: real songs will be scraped later.
 */

export interface TrackNote {
  /** Start, in beats from the start of the loop. */
  beat: number;
  /** Length in beats. */
  len: number;
  /** MIDI note for melody and bass; drum voice (index into DRUM_VOICES) for rhythm. */
  pitch: number;
  /** How hard, 0 to 1. Missing means full: ghost notes are quiet, accents loud. */
  vel?: number;
  /**
   * For a part played in by hand: the very spot on the instrument that was struck (see
   * `Instrument.spots`), so playback strikes the same one, whatever its pitch says.
   */
  spot?: number;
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
];

export interface Song {
  id: string;
  name: string;
  parts: Record<Role, Track>;
}

/**
 * Every drum sound a beat can use. The register says where it sits (low, mid, high): when the
 * object's own sounds are wired in, low voices go to its big or low parts and high ones to its
 * small or bright parts, several voices sharing a part when it has fewer parts than the beat.
 */
export const DRUM_VOICES = [
  { id: "kick", label: "Kick", register: "low" },
  { id: "snare", label: "Snare", register: "mid" },
  { id: "hat", label: "Hat", register: "high" },
  { id: "open", label: "Open hat", register: "high" },
  { id: "clap", label: "Clap", register: "mid" },
  { id: "rim", label: "Rim", register: "mid" },
  { id: "shaker", label: "Shaker", register: "high" },
  { id: "tomLow", label: "Low tom", register: "low" },
  { id: "tomHigh", label: "High tom", register: "mid" },
  { id: "conga", label: "Conga", register: "mid" },
  { id: "cowbell", label: "Cowbell", register: "high" },
  { id: "crash", label: "Crash", register: "high" },
  { id: "ride", label: "Ride", register: "high" },
] as const;
export type DrumVoice = (typeof DRUM_VOICES)[number]["id"];
export const voiceIndex = (id: DrumVoice) => DRUM_VOICES.findIndex((v) => v.id === id);
const KICK = voiceIndex("kick");
const SNARE = voiceIndex("snare");
const HAT = voiceIndex("hat");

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

/** A genre groove for rhythm instruments, with the tempo it feels right at. */
export interface Beat {
  id: string;
  name: string;
  bpm: number;
  track: Track;
}

/**
 * One bar of drums: when each voice hits, in quarter-note beats (16ths and 32nds allowed).
 * A hit can be [beat, vel] for ghost notes and accents.
 */
type Bar = Partial<Record<DrumVoice, (number | [number, number])[]>>;

/** Four bars: the groove three times, then a variation so the loop does not feel stiff. */
function groove(main: Bar, last: Bar = main): Track {
  const notes: TrackNote[] = [];
  [main, main, main, last].forEach((bar, i) => {
    for (const [voice, hits] of Object.entries(bar) as [DrumVoice, Bar[DrumVoice]][]) {
      for (const hit of hits ?? []) {
        const [b, vel] = typeof hit === "number" ? [hit, undefined] : hit;
        notes.push({ beat: i * 4 + b, len: 0.25, pitch: voiceIndex(voice), vel });
      }
    }
  });
  return { kind: "drums", notes };
}

/** Quiet versions of some hits: ghost notes. */
const ghost = (beats: number[]): [number, number][] => beats.map((b) => [b, 0.35]);

const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const SIXTEENTHS = Array.from({ length: 16 }, (_, i) => i / 4);

const OFFBEATS = [0.5, 1.5, 2.5, 3.5];
const BETWEEN = [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75];

export const BEATS: Beat[] = [
  {
    id: "reggaeton",
    name: "Reggaeton",
    bpm: 95,
    // Dembow: kick on every beat, snare and rim on the "and-a", shaker 16ths, a conga answer.
    track: groove(
      {
        kick: [0, 1, 2, 3],
        snare: [0.75, 1.5, 2.75, 3.5],
        rim: ghost([0.25, 2.25]),
        hat: EIGHTHS,
        shaker: ghost(SIXTEENTHS),
        conga: [1.75, 3.75],
      },
      {
        kick: [0, 1, 2, 3],
        snare: [0.75, 1.5, 2.75, 3, 3.25, 3.5, 3.75],
        hat: [0, 0.5, 1, 1.5, 2, 2.5],
        shaker: ghost(SIXTEENTHS.slice(0, 12)),
        tomHigh: [3.5],
        tomLow: [3.75],
      },
    ),
  },
  {
    id: "house",
    name: "House",
    bpm: 124,
    // Four on the floor, clap on 2 and 4, open hats on the off-beats, a shaker and a ride.
    track: groove(
      { kick: [0, 1, 2, 3], clap: [1, 3], hat: BETWEEN, open: OFFBEATS, shaker: ghost(SIXTEENTHS), ride: [0, 2] },
      {
        kick: [0, 1, 2, 3],
        clap: [1, 3, 3.75],
        hat: BETWEEN.slice(0, 6),
        open: OFFBEATS,
        shaker: ghost(SIXTEENTHS),
        crash: [3.5],
      },
    ),
  },
  {
    id: "trap",
    name: "Trap",
    bpm: 140,
    // Half time: clap and snare together on beat 3, sparse kicks, rolling hats, a ghost rim.
    track: groove(
      {
        kick: [0, 1.75, 2.5],
        snare: [2],
        clap: [2],
        hat: [...EIGHTHS.slice(0, 6), 3, 3.25, 3.5, 3.625, 3.75, 3.875],
        open: [1.5],
        rim: ghost([3.25]),
      },
      { kick: [0, 0.75, 1.75], snare: [2, 3.5], clap: [2], hat: SIXTEENTHS, tomLow: [3.75], crash: [0] },
    ),
  },
  {
    id: "hiphop",
    name: "Hip hop",
    bpm: 90,
    // Boom bap: kick, snare on 2 and 4 with ghost notes, eighth hats.
    track: groove(
      { kick: [0, 1.75, 2.5], snare: [1, 3, ...ghost([1.75, 3.75])], hat: EIGHTHS, rim: ghost([0.75]) },
      { kick: [0, 1.75, 2.5, 3.5], snare: [1, 3], hat: EIGHTHS.slice(0, 7), open: [3.5], cowbell: [2.5] },
    ),
  },
  {
    id: "rock",
    name: "Rock",
    bpm: 110,
    // Kick, snare, eighth hats; a crash at the top and a tom fill to close the loop.
    track: groove(
      { kick: [0, 2, 2.5], snare: [1, 3], hat: EIGHTHS },
      { kick: [0, 2], snare: [1, 3], hat: EIGHTHS.slice(0, 5), tomHigh: [2.5, 2.75, 3], tomLow: [3.25, 3.5, 3.75] },
    ),
  },
  {
    id: "bossa",
    name: "Bossa",
    bpm: 120,
    // Bossa nova kick with a two-bar rim clave, shaker, and a ride for colour.
    track: groove(
      { kick: [0, 1.5, 2, 3.5], rim: [0, 1.5, 3], shaker: ghost(EIGHTHS), ride: EIGHTHS, conga: ghost([2.5]) },
      { kick: [0, 1.5, 2, 3.5], rim: [1, 2.5], shaker: ghost(EIGHTHS), ride: EIGHTHS, conga: [3, 3.5] },
    ),
  },
];

/**
 * What an instrument plays, as stored: "song:ode" (its role's part of a song) or "beat:trap"
 * (a genre groove, for rhythm instruments).
 */
export type Pick = `song:${string}` | `beat:${string}`;

export function resolvePick(pick: Pick | null | undefined, role: Role): Track {
  if (pick?.startsWith("beat:")) {
    const beat = BEATS.find((b) => `beat:${b.id}` === pick);
    if (beat && role === "rhythm") return beat.track;
  } else if (pick?.startsWith("song:")) {
    const song = SONGS.find((x) => `song:${x.id}` === pick);
    if (song) return song.parts[role];
  }
  return emptyTrack(role);
}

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
