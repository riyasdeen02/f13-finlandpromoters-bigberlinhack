/**
 * Find the pitch of a sound, in Hz (the YIN method). Null when there is no clear pitch.
 */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
  minHz = 70,
  maxHz = 1600,
  /** Lower is stricter. A hummed voice is breathier than an instrument and needs more slack. */
  strict = 0.15,
): number | null {
  const size = Math.min(samples.length, 2048);
  if (size < 512) return null;
  let energy = 0;
  for (let i = 0; i < size; i++) energy += samples[i] * samples[i];
  if (Math.sqrt(energy / size) < 0.006) return null;

  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(Math.floor(size / 2) - 1, Math.floor(sampleRate / minHz));
  const half = Math.floor(size / 2);
  const diff = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const d = samples[i] - samples[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }
  // Cumulative mean normalised difference.
  let running = 0;
  const norm = new Float32Array(tauMax + 2);
  norm[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    running += diff[tau];
    norm[tau] = running ? (diff[tau] * tau) / running : 1;
  }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (norm[t] < strict) {
      while (t + 1 <= tauMax && norm[t + 1] < norm[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic refinement.
  const a = norm[tau - 1];
  const b = norm[tau];
  const c = norm[tau + 1];
  const shift = a + c - 2 * b ? (a - c) / (2 * (a + c - 2 * b)) : 0;
  return sampleRate / (tau + shift);
}

/** The pitch of a recorded sample, read just after its loudest moment. */
export function samplePitch(buffer: AudioBuffer): number | null {
  const data = buffer.getChannelData(0);
  let peak = 0;
  let at = 0;
  for (let i = 0; i < data.length; i += 16) {
    const v = Math.abs(data[i]);
    if (v > peak) {
      peak = v;
      at = i;
    }
  }
  const start = Math.min(at + Math.floor(buffer.sampleRate * 0.03), Math.max(0, data.length - 2048));
  return detectPitch(data.subarray(start, start + 2048), buffer.sampleRate, 80, 3000);
}
