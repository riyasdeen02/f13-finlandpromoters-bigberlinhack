"use client";
import { mtof } from "./notes";
import type { Timbre } from "./types";

/** Timbres that keep sounding while a key is held, rather than ringing out by themselves. */
const SUSTAINED: Timbre[] = ["wind", "brass", "bowed"];

/**
 * The real sound of real instruments, made in the browser: a plucked string is a plucked
 * string at exactly the right pitch, a drum is a drum. Used whenever a part is the sounding
 * part of a real instrument, so a guitar never has to make do with a pitch-shifted sound effect.
 */
export class Synth {
  private strings = new Map<string, { buffer: AudioBuffer; rate: number }>();
  private noise: AudioBuffer;

  constructor(
    private ctx: AudioContext,
    private out: AudioNode,
  ) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  sustains(timbre: Timbre) {
    return SUSTAINED.includes(timbre);
  }

  /**
   * A vibrating string, simulated (Karplus-Strong): a burst of noise goes round a loop as long
   * as one period of the note, losing its brightness each time, exactly as a real string does.
   */
  private string(midi: number, kind: "plucked" | "piano") {
    const key = `${kind}:${midi}`;
    const made = this.strings.get(key);
    if (made) return made;
    const sr = this.ctx.sampleRate;
    const hz = mtof(midi);
    const period = Math.max(2, Math.round(sr / hz));
    const seconds = Math.min(kind === "piano" ? 3.2 : 2.6, Math.max(0.9, 260 / hz));
    const length = Math.floor(sr * seconds);
    const buffer = this.ctx.createBuffer(1, length, sr);
    const out = buffer.getChannelData(0);
    const line = new Float32Array(period);
    // A pick is bright; a felt hammer is soft.
    const bright = kind === "piano" ? 0.28 : 0.62;
    let soft = 0;
    let mean = 0;
    for (let i = 0; i < period; i++) {
      soft += bright * (Math.random() * 2 - 1 - soft);
      line[i] = soft;
      mean += soft;
    }
    mean /= period;
    let peak = 0;
    for (let i = 0; i < period; i++) {
      line[i] -= mean;
      peak = Math.max(peak, Math.abs(line[i]));
    }
    const loss = kind === "piano" ? 0.9992 : 0.9972;
    let at = 0;
    for (let i = 0; i < length; i++) {
      const next = (at + 1) % period;
      out[i] = line[at] / (peak || 1);
      line[at] = 0.5 * (line[at] + line[next]) * loss;
      at = next;
    }
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
    // The loop holds a whole number of samples, and its smoothing adds half a sample more;
    // the last few cents come from playback speed.
    const result = { buffer, rate: (hz * (period + 0.5)) / sr };
    this.strings.set(key, result);
    return result;
  }

  /**
   * A piano note, built the way the real one sounds: a stack of overtones that are each a
   * little sharp of where simple arithmetic puts them (stiff steel strings), the high ones
   * dying away first; two strings a hair apart under the one key, so the note shimmers and
   * swells instead of sitting still; a loud first moment that drops quickly into a long quiet
   * ring; and the knock of the felt hammer at the start. Low notes are rich and long, high
   * notes are pure and short. Made once per note and kept.
   */
  private piano(midi: number) {
    const key = `grand:${midi}`;
    const made = this.strings.get(key);
    if (made) return made;
    const sr = this.ctx.sampleRate;
    const hz = mtof(midi);
    // How long the note rings: about nine seconds low down, little more than one at the top.
    const ring = Math.min(9, Math.max(1.3, 9 * 2 ** (-(midi - 36) / 20)));
    const seconds = Math.min(4, ring * 0.75 + 0.6);
    const length = Math.floor(sr * seconds);
    const buffer = this.ctx.createBuffer(1, length, sr);
    const out = buffer.getChannelData(0);
    const stiff = 0.00016 * 2 ** ((midi - 48) / 14);
    const count = Math.max(2, Math.min(20, Math.floor((0.45 * sr) / hz)));
    // Fewer strong overtones the higher the note.
    const slope = Math.min(1.9, Math.max(0.85, 0.85 + (midi - 40) / 55));
    for (let n = 1; n <= count; n++) {
      const partial = hz * n * Math.sqrt(1 + stiff * n * n);
      if (partial > 0.47 * sr) break;
      // The hammer strikes an eighth of the way along the string, which weakens every eighth overtone.
      const level = (Math.max(0.18, Math.abs(Math.sin((n * Math.PI) / 8))) / n ** slope) * (n === 1 ? 1.15 : 1);
      const slow = ring / 6.9 / (1 + 0.1 * n ** 1.25);
      const fast = slow / 3.6;
      for (const [cents, share] of [[-0.8, 0.55], [1.1, 0.45]] as const) {
        // A sine made by a two-step recurrence: far quicker than calling sin for every sample.
        const w = (2 * Math.PI * partial * 2 ** (cents / 1200)) / sr;
        const turn = 2 * Math.cos(w);
        let y1 = Math.sin(-w + n * 0.9);
        let y2 = Math.sin(-2 * w + n * 0.9);
        const a = Math.exp(-1 / (fast * sr));
        const b = Math.exp(-1 / (slow * sr));
        let quick = 0.65 * level * share;
        let long = 0.35 * level * share;
        for (let i = 0; i < length; i++) {
          const y = turn * y1 - y2;
          y2 = y1;
          y1 = y;
          out[i] += y * (quick + long);
          quick *= a;
          long *= b;
        }
      }
    }
    // The hammer: a short soft knock, darker for low notes.
    let felt = 0;
    const knock = Math.floor(sr * 0.02);
    const dark = Math.min(0.5, 0.08 + hz / 4000);
    for (let i = 0; i < knock; i++) {
      felt += dark * (Math.random() * 2 - 1 - felt);
      out[i] += felt * 0.5 * (1 - i / knock) ** 2;
    }
    // A two millisecond rise, so the start is a strike and not a click; a fade at the far end.
    const rise = Math.floor(sr * 0.002);
    for (let i = 0; i < rise; i++) out[i] *= i / rise;
    const fade = Math.floor(sr * 0.25);
    for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
    let peak = 0;
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(out[i]));
    for (let i = 0; i < length; i++) out[i] *= 0.9 / (peak || 1);
    const result = { buffer, rate: 1 };
    this.strings.set(key, result);
    return result;
  }

  private buffered(buffer: AudioBuffer, rate: number, gain: number, when: number) {
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    amp.gain.value = gain;
    src.connect(amp).connect(this.out);
    src.start(when);
  }

  /** Ringing partials that die away: bars, tines, bells and bottles. */
  private struck(hz: number, when: number, gain: number, partials: [number, number, number][]) {
    for (const [ratio, level, decay] of partials) {
      if (hz * ratio > 16000) continue;
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();
      osc.frequency.value = hz * ratio;
      amp.gain.setValueAtTime(0, when);
      amp.gain.linearRampToValueAtTime(gain * level, when + 0.003);
      amp.gain.exponentialRampToValueAtTime(0.0008, when + decay);
      osc.connect(amp).connect(this.out);
      osc.start(when);
      osc.stop(when + decay + 0.03);
    }
  }

  /** A blown or bowed note. Returns how to end it; `length` ends it by itself. */
  private blown(timbre: Timbre, hz: number, when: number, gain: number, length?: number): () => void {
    const amp = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const osc = this.ctx.createOscillator();
    const parts: AudioScheduledSourceNode[] = [osc];
    osc.frequency.value = hz;
    filter.type = "lowpass";
    let attack = 0.05;
    if (timbre === "wind") {
      osc.type = "sine";
      filter.frequency.value = hz * 6;
      // The breath across the pipe.
      const air = this.ctx.createBufferSource();
      const band = this.ctx.createBiquadFilter();
      const airAmp = this.ctx.createGain();
      air.buffer = this.noise;
      air.loop = true;
      band.type = "bandpass";
      band.frequency.value = hz * 2;
      band.Q.value = 6;
      airAmp.gain.value = 0.18;
      air.connect(band).connect(airAmp).connect(amp);
      parts.push(air);
      const over = this.ctx.createOscillator();
      const overAmp = this.ctx.createGain();
      over.frequency.value = hz * 2;
      overAmp.gain.value = 0.22;
      over.connect(overAmp).connect(filter);
      parts.push(over);
    } else if (timbre === "brass") {
      osc.type = "sawtooth";
      attack = 0.06;
      // A brass note opens up as it speaks.
      filter.frequency.setValueAtTime(hz * 1.5, when);
      filter.frequency.linearRampToValueAtTime(Math.min(9000, hz * 7), when + 0.09);
      filter.Q.value = 1.2;
    } else {
      osc.type = "sawtooth";
      attack = 0.09;
      filter.frequency.value = Math.min(7000, hz * 5);
      const wobble = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      wobble.frequency.value = 5.6;
      depth.gain.setValueAtTime(0, when);
      depth.gain.linearRampToValueAtTime(hz * 0.006, when + 0.35);
      wobble.connect(depth).connect(osc.frequency);
      parts.push(wobble);
    }
    const level = gain * (timbre === "wind" ? 0.5 : 0.32);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(level, when + attack);
    osc.connect(filter).connect(amp).connect(this.out);
    for (const p of parts) p.start(when);
    let ended = false;
    const end = (at: number) => {
      if (ended) return;
      ended = true;
      amp.gain.cancelScheduledValues(at);
      amp.gain.setValueAtTime(level, at);
      amp.gain.linearRampToValueAtTime(0, at + 0.12);
      for (const p of parts) p.stop(at + 0.15);
    };
    if (length !== undefined) end(when + Math.max(attack + 0.02, length));
    return () => end(Math.max(this.ctx.currentTime, when + attack));
  }

  private thud(when: number, from: number, to: number, decay: number, gain: number) {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.frequency.setValueAtTime(from, when);
    osc.frequency.exponentialRampToValueAtTime(to, when + decay * 0.4);
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + decay);
    osc.connect(amp).connect(this.out);
    osc.start(when);
    osc.stop(when + decay + 0.02);
  }

  private hiss(when: number, type: BiquadFilterType, freq: number, decay: number, gain: number) {
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = freq;
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + decay);
    src.connect(filter).connect(amp).connect(this.out);
    src.start(when, Math.random() * 0.5);
    src.stop(when + decay + 0.02);
  }

  /** One note or hit, at an exact time on the audio clock. */
  play(timbre: Timbre, midi: number, when: number, vel = 1, length = 0.45) {
    const hz = mtof(midi);
    const gain = Math.min(1, Math.max(0.2, vel));
    switch (timbre) {
      case "plucked": {
        const s = this.string(midi, "plucked");
        return this.buffered(s.buffer, s.rate, 0.75 * gain, when);
      }
      case "piano": {
        const s = this.piano(midi);
        // The note rings on after the key, as with the pedal half down, then the damper closes.
        const src = this.ctx.createBufferSource();
        const amp = this.ctx.createGain();
        src.buffer = s.buffer;
        const level = 0.8 * gain;
        amp.gain.setValueAtTime(level, when);
        amp.gain.setTargetAtTime(0, when + Math.max(1.1, length + 0.7), 0.3);
        src.connect(amp).connect(this.out);
        src.start(when);
        return;
      }
      case "mallet":
        return this.struck(hz, when, 0.5 * gain, [[1, 1, Math.min(0.9, 180 / hz + 0.25)], [3.93, 0.3, 0.14], [9.5, 0.1, 0.06]]);
      case "bell":
        return this.struck(hz, when, 0.4 * gain, [[1, 1, 1.8], [2.76, 0.45, 1.1], [5.4, 0.22, 0.6], [8.93, 0.1, 0.3]]);
      case "wind":
      case "brass":
      case "bowed":
        this.blown(timbre, hz, when, gain, length);
        return;
      case "kick":
        return this.thud(when, 150, 45, 0.3, 0.9 * gain);
      case "snare":
        this.thud(when, 220, 160, 0.08, 0.25 * gain);
        return this.hiss(when, "bandpass", 1800, 0.18, 0.5 * gain);
      case "hat":
        return this.hiss(when, "highpass", 7000, 0.05, 0.2 * gain);
      case "cymbal":
        return this.hiss(when, "highpass", 4000, 1.1, 0.2 * gain);
      case "tom":
        return this.thud(when, hz * 1.5, hz, 0.32, 0.6 * gain);
    }
  }

  /** A held note for timbres that sustain. Returns how to release it. */
  hold(timbre: Timbre, midi: number, vel = 1): () => void {
    return this.blown(timbre, mtof(midi), this.ctx.currentTime, Math.min(1, Math.max(0.2, vel)));
  }
}
