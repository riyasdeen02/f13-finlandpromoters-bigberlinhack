import type { Note, Tune } from "./types";

/**
 * Turn a recording of someone humming into notes.
 *
 * The whole recording is analysed after it ends, which allows far more care than listening live:
 *  1. Pitch and loudness are read every 10 ms.
 *  2. Octave slips and single-frame glitches are repaired.
 *  3. Notes are split where the voice stops, where the pitch moves and stays moved,
 *     or where the loudness dips and returns (the same note sung twice: "la la").
 *  4. Nobody hums exactly in tune with a piano, so the singer's own tuning is measured
 *     and removed before pitches are rounded to notes.
 *  5. The beat is estimated from the gaps between note starts, and lengths snap to it.
 */

const FRAME_MS = 10;
const WINDOW = 2048;
const MIN_HZ = 70;
const MAX_HZ = 2400; // high enough for whistling

const median = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const percentile = (list: number[], p: number) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
};
const half = (beats: number) => Math.round(beats * 2) / 2;

/** Voices and whistles sit below 2.5 kHz, so half the usual sample rate is enough and faster to analyse. */
function shrink(samples: Float32Array, rate: number) {
  const by = Math.max(1, Math.floor(rate / 24000));
  if (by === 1) return { data: samples, rate };
  const data = new Float32Array(Math.floor(samples.length / by));
  for (let i = 0; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < by; j++) sum += samples[i * by + j];
    data[i] = sum / by;
  }
  return { data, rate: rate / by };
}

/** Pitch of one window in Hz (YIN). Null when there is no clear pitch. */
function pitchAt(data: Float32Array, at: number, rate: number): number | null {
  const tauMin = Math.floor(rate / MAX_HZ);
  const tauMax = Math.floor(rate / MIN_HZ);
  const span = WINDOW - tauMax;
  const norm = new Float32Array(tauMax + 2);
  let running = 0;
  norm[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let sum = 0;
    for (let i = 0; i < span; i += 2) {
      const d = data[at + i] - data[at + i + tau];
      sum += d * d;
    }
    running += sum;
    norm[tau] = running ? (sum * tau) / running : 1;
  }
  let best = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (norm[t] < 0.2) {
      while (t + 1 <= tauMax && norm[t + 1] < norm[t]) t++;
      best = t;
      break;
    }
  }
  if (best < 0) {
    // Breathy voices never get a clean dip: take the deepest one if it is still convincing.
    let low = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (norm[t] < norm[low]) low = t;
    if (norm[low] > 0.32) return null;
    best = low;
  }
  const a = norm[best - 1];
  const b = norm[best];
  const c = norm[best + 1];
  const bend = a + c - 2 * b;
  return rate / (best + (bend ? (a - c) / (2 * bend) : 0));
}

interface Heard {
  start: number;
  end: number;
  pitch: number;
  /** How loud the note was at its loudest. */
  level: number;
  /** Why the note ended: the voice stopped, it was sung again, or the pitch moved on. */
  cut?: "silence" | "again" | "pitch";
}

/** One sung note: when it starts and ends, in seconds from the start of the recording, and its pitch. */
export interface SungNote {
  start: number;
  end: number;
  midi: number;
}

/**
 * The notes in a recording with their real timing (steps 1 to 4 above), for when the beat is
 * already known, as in a loop recorded against a count-in.
 */
export function hearNotes(samples: Float32Array, sampleRate: number): SungNote[] {
  return listen(samples, sampleRate).map((n) => ({
    start: (n.start * FRAME_MS) / 1000,
    end: (n.end * FRAME_MS) / 1000,
    midi: n.midi,
  }));
}

export function analyseHum(samples: Float32Array, sampleRate: number): Tune | null {
  const notes = listen(samples, sampleRate);
  if (notes.length < 2) return null;
  return toTune(notes);
}

/** Steps 1 to 4: notes with start and end counted in 10 ms frames. */
function listen(samples: Float32Array, sampleRate: number): (Heard & { midi: number })[] {
  const { data, rate } = shrink(samples, sampleRate);
  const hop = Math.round((rate * FRAME_MS) / 1000);
  const count = Math.floor((data.length - WINDOW - Math.floor(rate / MIN_HZ) - 2) / hop);
  if (count < 20) return [];

  // 1. Loudness and pitch, every 10 ms.
  const loud = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    for (let i = 0; i < WINDOW; i += 2) sum += data[f * hop + i] ** 2;
    loud[f] = Math.sqrt(sum / (WINDOW / 2));
  }
  const all = [...loud];
  const floor = percentile(all, 0.1);
  const top = percentile(all, 0.95);
  if (top < 0.003) return [];
  // Without pauses there is no quiet stretch to measure, so the gate never rises past a third of the loud level.
  const gate = Math.min(Math.max(floor * 3, top * 0.14), top * 0.35);

  const pitch: (number | null)[] = new Array(count).fill(null);
  for (let f = 0; f < count; f++) {
    if (loud[f] < gate) continue;
    const hz = pitchAt(data, f * hop, rate);
    if (hz) pitch[f] = 69 + 12 * Math.log2(hz / 440);
  }

  // 2. Repair octave slips, then smooth single-frame glitches.
  const voiced = pitch.filter((p): p is number => p !== null);
  if (voiced.length < 12) return [];
  const centre = median(voiced);
  for (let f = 0; f < count; f++) {
    let p = pitch[f];
    if (p === null) continue;
    while (p - centre > 9.5) p -= 12;
    while (centre - p > 9.5) p += 12;
    pitch[f] = p;
  }
  const smooth = pitch.map((p, f) => {
    if (p === null) return null;
    const near: number[] = [];
    for (let k = -2; k <= 2; k++) {
      const v = pitch[f + k];
      if (v != null) near.push(v);
    }
    return median(near);
  });

  // 3. Split into notes.
  const heard: Heard[] = [];
  let start = -1;
  let run: number[] = [];
  let peak = 0;
  let dipAt = -1;
  let silent = 0;
  let moved: number[] = [];
  const close = (end: number, cut: Heard["cut"] = "silence") => {
    // A real sung note lasts at least an eighth of a second; anything shorter is a click or a breath.
    if (start >= 0 && end - start >= 13 && run.length >= 9) {
      const core = run.slice(Math.floor(run.length * 0.25), Math.ceil(run.length * 0.85));
      heard.push({ start, end, pitch: median(core.length ? core : run), level: peak, cut });
    }
    start = -1;
    run = [];
    peak = 0;
    dipAt = -1;
    moved = [];
  };
  for (let f = 0; f < count; f++) {
    const p = smooth[f];
    if (p === null) {
      silent++;
      if (start >= 0 && silent >= 3) close(f - silent + 1);
      continue;
    }
    silent = 0;
    if (start < 0) {
      start = f;
      run = [p];
      peak = loud[f];
      continue;
    }
    // The same note sung again: loudness drops, then comes back.
    peak = Math.max(peak, loud[f]);
    if (loud[f] < peak * 0.4) dipAt = f;
    else if (dipAt > 0 && loud[f] > peak * 0.7 && dipAt - start >= 8) {
      const from = dipAt;
      close(from, "again");
      start = from;
      run = [p];
      peak = loud[f];
      continue;
    }
    // A new pitch that stays: a new note.
    const here = median(run);
    if (Math.abs(p - here) > 0.6) {
      moved.push(p);
      // A new note is a pitch that has settled somewhere else. A voice sliding between notes,
      // or wavering around one (vibrato), has moved but not settled: wait until it holds still
      // for a moment, or has plainly been away too long to be a waver.
      const recent = moved.slice(-6);
      const settled = moved.length >= 6 && Math.max(...recent) - Math.min(...recent) < 0.9;
      if (settled || moved.length >= 24) {
        const keep = settled ? recent : moved;
        const from = f - keep.length + 1;
        close(from, "pitch");
        start = from;
        run = [...keep];
        peak = loud[f];
      }
    } else {
      moved = [];
      run.push(p);
    }
  }
  close(count);
  if (heard.length < 1) return [];

  // Faint notes are the room, not the singer; a note far from all the others is a mis-reading.
  if (heard.length >= 3) {
    const usual = median(heard.map((n) => n.level));
    const middlePitch = median(heard.map((n) => n.pitch));
    for (let i = heard.length - 1; i >= 0; i--) {
      if (heard[i].level < usual * 0.3 || Math.abs(heard[i].pitch - middlePitch) > 14) heard.splice(i, 1);
    }
  }
  if (heard.length < 1) return [];

  // 4. Remove the singer's own tuning (how far from piano pitch they sit, on average).
  let x = 0;
  let y = 0;
  for (const n of heard) {
    const off = (n.pitch - Math.round(n.pitch)) * 2 * Math.PI;
    const weight = n.end - n.start;
    x += Math.cos(off) * weight;
    y += Math.sin(off) * weight;
  }
  const tuning = Math.atan2(y, x) / (2 * Math.PI);
  const notes = heard.map((n) => ({ ...n, midi: Math.round(n.pitch - tuning) }));

  // A waver in the voice can still cut one held note in two or three. Where the pitch was the
  // only reason for a cut and the pieces come out as the same note (or as the note, a brief
  // neighbour, and the note again), they were one note all along.
  const out: typeof notes = [];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const last = out[out.length - 1];
    const next = notes[i + 1];
    if (last && last.cut === "pitch" && n.start - last.end <= 2) {
      if (n.midi === last.midi) {
        last.end = n.end;
        last.cut = n.cut;
        continue;
      }
      const brief = n.end - n.start < 16 && Math.abs(n.midi - last.midi) <= 2;
      if (brief && n.cut === "pitch" && next && next.midi === last.midi && next.start - n.end <= 2) {
        last.end = n.end;
        continue;
      }
    }
    out.push({ ...n });
  }
  return out;
}

/** Step 5: estimate the beat from the gaps between note starts and snap lengths to it. */
function toTune(notes: (Heard & { midi: number })[]): Tune {
  // 5. Find the beat that the gaps between note starts fit best.
  const gaps = notes.slice(1).map((n, i) => (n.start - notes[i].start) * FRAME_MS);
  let beat = 500;
  if (gaps.length >= 2) {
    let least = Infinity;
    for (let b = 340; b <= 900; b += 5) {
      let err = 0;
      for (const gap of gaps) {
        const beats = gap / b;
        err += (beats - Math.max(0.5, half(beats))) ** 2;
      }
      err = err / gaps.length + 0.015 * Math.abs(Math.log2(b / 500));
      if (err < least) {
        least = err;
        beat = b;
      }
    }
  }

  const out: Note[] = [];
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    const sung = ((n.end - n.start) * FRAME_MS) / beat;
    if (!next) {
      out.push([n.midi, Math.min(4, Math.max(0.5, half(sung)))]);
      return;
    }
    const toNext = ((next.start - n.start) * FRAME_MS) / beat;
    const pause = ((next.start - n.end) * FRAME_MS) / beat;
    if (pause >= 1) {
      const length = Math.max(0.5, half(sung));
      out.push([n.midi, Math.min(4, length)]);
      const rest = half(toNext) - length;
      if (rest >= 0.5) out.push([null, Math.min(4, rest)]);
    } else out.push([n.midi, Math.min(4, Math.max(0.5, half(toNext)))]);
  });
  return { bpm: Math.round(60_000 / beat), notes: out };
}
