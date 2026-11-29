import { findKey } from "./harmony";
import { hearNotes } from "./hum";
import { LOOP_BARS, LOOP_BEATS, type DrumVoice, type Role, type Track, type TrackNote, voiceIndex } from "./library";

/**
 * Turning a recorded loop into a track. The recording runs against a count-in at a known
 * tempo, so note times map straight onto beats.
 */

/** Notes land on sixteenths. */
const GRID = 0.25;
/** Microphones and browsers deliver sound a little late; pull notes back by this much. */
const LATENCY = 0.06;

const snap = (beats: number) => Math.round(beats / GRID) * GRID;
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Hummed notes land on eighths: a voice is not precise enough for anything finer. */
const HUM_GRID = 0.5;

/**
 * Tidy a hummed part after it is written down:
 *  - notes sung slightly out of key move to the nearest note of the key the tune is in;
 *  - each note runs up to the next when the gap between them is small, so the line is not choppy;
 *  - the same note twice in a row with no gap is one longer note.
 */
function tidyMelody(notes: TrackNote[]): TrackNote[] {
  if (notes.length < 3) return notes;
  const { tonic, minor } = findKey(notes);
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const inKey = (pitch: number) => scale.includes((((pitch - tonic) % 12) + 12) % 12);
  const out: TrackNote[] = [];
  for (const n of notes) {
    // A semitone off the key is far more likely a wobble than an intended accidental.
    const pitch = inKey(n.pitch) ? n.pitch : inKey(n.pitch - 1) ? n.pitch - 1 : n.pitch + 1;
    const last = out[out.length - 1];
    if (last && last.pitch === pitch && last.beat + last.len >= n.beat && n.len <= HUM_GRID) last.len = n.beat + n.len - last.beat;
    else out.push({ ...n, pitch });
  }
  for (let i = 0; i < out.length - 1; i++) {
    const gap = out[i + 1].beat - (out[i].beat + out[i].len);
    if (gap > 0 && gap <= HUM_GRID) out[i].len += gap;
  }
  return out;
}

/**
 * Where beat one is in a recording: `true` puts it at the first sound (a recording made freely,
 * with nothing to keep time to); a number is the second it falls on, known when the band was
 * playing along. Singers follow the click they hear, so with a band the band's clock is the
 * one to trust: timing everything from the first note puts the rest of the tune late.
 */
export type BeatOne = boolean | number;

/**
 * A hummed recording as a melody or harmony part. Null when no tune was heard.
 */
export function humToTrack(samples: Float32Array, rate: number, bpm: number, role: Role, fromFirst: BeatOne = false): Track | null {
  const all = hearNotes(samples, rate);
  if (all.length === 0) return null;
  const lead = typeof fromFirst === "number" ? fromFirst : fromFirst ? all[0].start - LATENCY : 0;
  const heard = all.map((n) => ({ ...n, start: n.start - lead, end: n.end - lead }));
  // Whatever octave it was sung in, the part sits where its role belongs.
  const shift = 12 * Math.round(((role === "bass" ? 45 : 66) - middle(heard.map((n) => n.midi))) / 12);
  const grid = (beats: number) => Math.round(beats / HUM_GRID) * HUM_GRID;
  const notes: TrackNote[] = [];
  for (const n of heard) {
    const beat = Math.max(0, grid(((n.start - LATENCY) * bpm) / 60));
    if (beat >= LOOP_BEATS) continue;
    const len = Math.min(LOOP_BEATS - beat, Math.max(HUM_GRID, grid(((n.end - n.start) * bpm) / 60)));
    const last = notes[notes.length - 1];
    // Two notes on the same eighth: the longer one is the note that was meant.
    if (last && last.beat === beat) {
      if (len > last.len) notes[notes.length - 1] = { beat, len, pitch: n.midi + shift };
      continue;
    }
    if (last && last.beat + last.len > beat) last.len = Math.max(HUM_GRID, beat - last.beat);
    notes.push({ beat, len, pitch: n.midi + shift });
  }
  return notes.length ? { kind: "melody", notes: tidyMelody(notes) } : null;
}

/** In-place radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const cos = Math.cos(step * k);
        const sin = Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * cos - im[b] * sin;
        const ti = re[b] * sin + im[b] * cos;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/**
 * How loud a sound is to the ear, as against how tall its waveform is. Two sounds with the same
 * peak are not equally loud: the ear is far more sensitive around 2 to 5 kHz than at 100 Hz, so
 * a cymbal at the same peak as a bass drum drowns it, all the more on a laptop or a phone,
 * whose speakers barely reproduce anything below 200 Hz. Each frequency's energy is weighted by
 * how well it is heard (the standard A-weighting curve), over the loudest fifth of a second.
 */
export function loudness(samples: Float32Array, rate: number): number {
  const size = 2048;
  let peak = 0;
  let at = 0;
  for (let i = 0; i < samples.length; i += 4) {
    const v = Math.abs(samples[i]);
    if (v > peak) {
      peak = v;
      at = i;
    }
  }
  const heard = (hz: number) => {
    const f2 = hz * hz;
    const a = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    // a is the A-weighting as an amplitude ratio (about 1 at 1 kHz); squared, it weights power.
    return (a * 1.2589) ** 2;
  };
  let loudest = 0;
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let frame = 0; frame < 4; frame++) {
    const from = Math.max(0, at - size / 4) + frame * size;
    if (from + size > samples.length && frame > 0) break;
    for (let i = 0; i < size; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
      re[i] = (samples[from + i] ?? 0) * hann;
      im[i] = 0;
    }
    fft(re, im);
    let total = 0;
    for (let k = 1; k < size / 2; k++) {
      const hz = (k * rate) / size;
      if (hz < 30 || hz > 16000) continue;
      total += (re[k] * re[k] + im[k] * im[k]) * heard(hz);
    }
    loudest = Math.max(loudest, total);
  }
  return Math.sqrt(loudest) / size;
}

/** Where a sound's energy sits, in Hz: low for a "boom", high for a "tss". */
export function brightness(samples: Float32Array, at: number, rate: number): number {
  const size = 2048;
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    re[i] = (samples[at + i] ?? 0) * hann;
  }
  fft(re, im);
  let total = 0;
  let weighted = 0;
  for (let k = 2; k < size / 2; k++) {
    const hz = (k * rate) / size;
    if (hz < 50 || hz > 12000) continue;
    const power = re[k] * re[k] + im[k] * im[k];
    total += power;
    weighted += power * hz;
  }
  return total ? weighted / total : 0;
}

/**
 * A beatboxed loop as a drum part. Each hit is found by its sudden loudness, then sorted by
 * brightness into as many bands as the object has sounds: the darkest hits go to its low
 * part, the brightest to its high part. Null when no hits were heard.
 */
export function beatboxToTrack(samples: Float32Array, rate: number, bpm: number, bands: number, fromFirst: BeatOne = false): Track | null {
  // Loudness every 5 ms.
  const hop = Math.round(rate * 0.005);
  const win = hop * 2;
  const count = Math.floor((samples.length - win) / hop);
  if (count < 20) return null;
  const loud = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    for (let i = 0; i < win; i++) sum += samples[f * hop + i] ** 2;
    loud[f] = Math.sqrt(sum / win);
  }
  const sorted = [...loud].sort((a, b) => a - b);
  const floor = sorted[Math.floor(count * 0.2)];
  const top = sorted[Math.floor(count * 0.995)];
  if (top < 0.01) return null;
  // A hit has to stand well clear of the room: breaths and lip noise stay below this.
  const gate = Math.max(top * 0.13, floor * 5);

  // A hit: loudness doubles within 15 ms, at least 100 ms after the last one.
  const hits: { time: number; peak: number; bright: number }[] = [];
  let lastHit = -100;
  for (let f = 3; f < count; f++) {
    if (loud[f] < gate || loud[f] < loud[f - 3] * 2 || f - lastHit < 20) continue;
    let peak = loud[f];
    for (let k = f; k < Math.min(count, f + 8); k++) peak = Math.max(peak, loud[k]);
    hits.push({ time: (f * hop) / rate, peak, bright: Math.log2(Math.max(60, brightness(samples, f * hop, rate))) });
    lastHit = f;
  }
  // Anything much quieter than the loudest hit is an echo or a breath between hits.
  const strongest = Math.max(0, ...hits.map((h) => h.peak));
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i].peak < strongest * 0.14) hits.splice(i, 1);
  if (hits.length === 0) return null;
  if (fromFirst !== false) {
    const lead = typeof fromFirst === "number" ? fromFirst : hits[0].time - LATENCY;
    for (const h of hits) h.time -= lead;
  }

  // Name each hit by where its energy sits: a "boom" is dark, a "ka" or "psh" is in the middle,
  // a "ts" is bright. Fixed boundaries are steadier than comparing the hits with each other,
  // which goes wrong whenever one kind of sound is missing from the take.
  const kindOf = (bright: number): DrumVoice => (bright < Math.log2(750) ? "kick" : bright < Math.log2(3800) ? "snare" : "hat");
  // An object with fewer sounds than that folds the middle band into its neighbours.
  const fold = (voice: DrumVoice, bright: number): DrumVoice =>
    bands >= 3 ? voice : bands === 2 ? (voice === "snare" ? (bright < Math.log2(1700) ? "kick" : "hat") : voice) : "kick";

  const loudest = Math.max(...hits.map((h) => h.peak));
  const notes: TrackNote[] = [];
  const taken = new Set<string>();
  for (const h of hits) {
    const beat = Math.max(0, snap(((h.time - LATENCY) * bpm) / 60));
    if (beat >= LOOP_BEATS) continue;
    const pitch = voiceIndex(fold(kindOf(h.bright), h.bright));
    if (taken.has(`${beat}:${pitch}`)) continue;
    taken.add(`${beat}:${pitch}`);
    notes.push({ beat, len: GRID, pitch, vel: Math.min(1, Math.max(0.35, h.peak / loudest)) });
  }
  return notes.length ? { kind: "drums", notes: tidyBeat(notes) } : null;
}

/**
 * Tidy a beatboxed part after it is written down. People beatbox one bar and repeat it, never
 * quite the same way twice. So the bar that was meant is worked out by vote: a hit stays if it
 * appears in at least half of the bars that were recorded, and that one bar then fills the
 * whole loop. A single recorded bar is simply repeated.
 */
function tidyBeat(notes: TrackNote[]): TrackNote[] {
  const bars = new Set(notes.map((n) => Math.floor(n.beat / 4)));
  if (bars.size === 0) return notes;
  const votes = new Map<string, { at: number; pitch: number; count: number; vel: number }>();
  for (const n of notes) {
    const at = n.beat % 4;
    const key = `${at}:${n.pitch}`;
    const v = votes.get(key) ?? { at, pitch: n.pitch, count: 0, vel: 0 };
    v.count++;
    v.vel += n.vel ?? 1;
    votes.set(key, v);
  }
  const needed = Math.max(1, Math.ceil(bars.size / 2));
  const bar = [...votes.values()].filter((v) => v.count >= needed);
  if (bar.length === 0) return notes;
  const out: TrackNote[] = [];
  for (let b = 0; b < LOOP_BARS; b++) {
    for (const v of bar) out.push({ beat: b * 4 + v.at, len: GRID, pitch: v.pitch, vel: Math.min(1, v.vel / v.count) });
  }
  return out.sort((a, b) => a.beat - b.beat);
}
