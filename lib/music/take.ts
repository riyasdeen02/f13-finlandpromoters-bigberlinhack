import { hearNotes } from "./hum";
import { LOOP_BEATS, type DrumVoice, type Role, type Track, type TrackNote, voiceIndex } from "./library";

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

/**
 * A hummed recording as a melody or harmony part. Null when no tune was heard.
 * With `fromFirst`, the tune starts on beat one wherever in the recording it began: for a
 * recording made freely, without a count-in.
 */
export function humToTrack(samples: Float32Array, rate: number, bpm: number, role: Role, fromFirst = false): Track | null {
  const all = hearNotes(samples, rate);
  if (all.length === 0) return null;
  const lead = fromFirst ? all[0].start - LATENCY : 0;
  const heard = all.map((n) => ({ ...n, start: n.start - lead, end: n.end - lead }));
  // Whatever octave it was sung in, the part sits where its role belongs.
  const shift = 12 * Math.round(((role === "bass" ? 45 : 66) - middle(heard.map((n) => n.midi))) / 12);
  const notes: TrackNote[] = [];
  for (const n of heard) {
    const beat = Math.max(0, snap(((n.start - LATENCY) * bpm) / 60));
    if (beat >= LOOP_BEATS) continue;
    const len = Math.min(LOOP_BEATS - beat, Math.max(GRID, snap(((n.end - n.start) * bpm) / 60)));
    const last = notes[notes.length - 1];
    if (last && last.beat + last.len > beat) last.len = Math.max(GRID, beat - last.beat);
    if (last && last.beat === beat) continue;
    notes.push({ beat, len, pitch: n.midi + shift });
  }
  return notes.length ? { kind: "melody", notes } : null;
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

/** Where a sound's energy sits, in Hz: low for a "boom", high for a "tss". */
function brightness(samples: Float32Array, at: number, rate: number): number {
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

/** The drum sounds a beatbox maps to, by how many separate sounds the object has. */
const KITS: DrumVoice[][] = [["kick"], ["kick", "hat"], ["kick", "snare", "hat"]];

/**
 * A beatboxed loop as a drum part. Each hit is found by its sudden loudness, then sorted by
 * brightness into as many bands as the object has sounds: the darkest hits go to its low
 * part, the brightest to its high part. Null when no hits were heard.
 */
export function beatboxToTrack(samples: Float32Array, rate: number, bpm: number, bands: number, fromFirst = false): Track | null {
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
  const gate = Math.max(top * 0.14, floor * 4);

  // A hit: loudness jumps well above what it was 15 ms earlier, at least 90 ms after the last one.
  const hits: { time: number; peak: number; bright: number }[] = [];
  let lastHit = -100;
  for (let f = 3; f < count; f++) {
    if (loud[f] < gate || loud[f] < loud[f - 3] * 1.8 || f - lastHit < 18) continue;
    let peak = loud[f];
    for (let k = f; k < Math.min(count, f + 8); k++) peak = Math.max(peak, loud[k]);
    hits.push({ time: (f * hop) / rate, peak, bright: Math.log2(Math.max(60, brightness(samples, f * hop, rate))) });
    lastHit = f;
  }
  if (hits.length === 0) return null;
  if (fromFirst) {
    const lead = hits[0].time - LATENCY;
    for (const h of hits) h.time -= lead;
  }

  // Sort the hits into bands of brightness (k-means in one dimension).
  const values = hits.map((h) => h.bright).sort((a, b) => a - b);
  const spread = values[values.length - 1] - values[0];
  const k = Math.max(1, Math.min(3, bands, hits.length, spread < 0.7 ? 1 : spread < 2.2 ? 2 : 3));
  let centres = Array.from({ length: k }, (_, i) => values[Math.floor(((i + 0.5) * values.length) / k)]);
  const nearest = (v: number) => centres.reduce((best, c, i) => (Math.abs(c - v) < Math.abs(centres[best] - v) ? i : best), 0);
  for (let round = 0; round < 12; round++) {
    const sums = new Array(k).fill(0);
    const sizes = new Array(k).fill(0);
    for (const h of hits) {
      const c = nearest(h.bright);
      sums[c] += h.bright;
      sizes[c]++;
    }
    centres = centres.map((c, i) => (sizes[i] ? sums[i] / sizes[i] : c));
  }
  const order = centres.map((c, i) => [c, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  // One band only: name it by how bright it actually is.
  const single: DrumVoice = centres[0] < Math.log2(900) ? "kick" : centres[0] < Math.log2(3500) ? "snare" : "hat";
  const kit = k === 1 ? [single] : KITS[k - 1];

  const loudest = Math.max(...hits.map((h) => h.peak));
  const notes: TrackNote[] = [];
  const taken = new Set<string>();
  for (const h of hits) {
    const beat = Math.max(0, snap(((h.time - LATENCY) * bpm) / 60));
    if (beat >= LOOP_BEATS) continue;
    const pitch = voiceIndex(kit[order.indexOf(nearest(h.bright))]);
    if (taken.has(`${beat}:${pitch}`)) continue;
    taken.add(`${beat}:${pitch}`);
    notes.push({ beat, len: GRID, pitch, vel: Math.min(1, Math.max(0.35, h.peak / loudest)) });
  }
  return notes.length ? { kind: "drums", notes } : null;
}
