"use client";
import type { Engine } from "./engine";
import { DRUM_VOICES, LOOP_BEATS, type Role, type Track } from "./library";
import { mtof } from "./notes";

/** One instrument's part, as the player needs it. */
export interface Part {
  /** Which instrument this part belongs to, so notes can be shown on its drawing. */
  id?: string;
  role: Role;
  track: Track;
  muted?: boolean;
  /**
   * Plays a note with the object's own sound at an exact time. Returns false when that sound
   * is not ready, and the synth below stands in.
   */
  sound?: (role: Role, pitch: number, when: number, vel: number, length: number, spot?: number) => boolean;
}

const TICK_MS = 25;
const LOOKAHEAD = 0.12;

/**
 * Plays the band: every part loops over the same four bars, scheduled slightly ahead on the
 * audio clock so timing stays tight. Each part plays through its object's own sounds; the
 * synth here is the fallback while a sound loads or when there is no sound key.
 */
export class Player {
  readonly ctx: AudioContext;
  private out: GainNode;
  private noise: AudioBuffer;
  private parts: Part[] = [];
  private bpm = 100;
  private metronome = true;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Called at the moment each note is heard (not when it is scheduled). */
  onNote?: (id: string, role: Role, pitch: number, spot?: number) => void;
  /** Audio time of beat 0. */
  private zero = 0;
  /** Everything before this beat is scheduled. */
  private cursor = 0;

  private shared: boolean;

  /** With an engine, the band shares its clock and output, so the objects' sounds stay in time. */
  constructor(engine?: Engine) {
    this.shared = !!engine;
    this.ctx = engine?.ctx ?? new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.8;
    if (engine) this.out.connect(engine.input);
    else this.out.connect(this.ctx.createDynamicsCompressor()).connect(this.ctx.destination);
    // One second of white noise, shared by the snare and the hat.
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  get playing() {
    return this.timer !== null;
  }

  /** When beat one of the loop was, on the audio clock. */
  get beatOne() {
    return this.zero;
  }

  private get spb() {
    return 60 / this.bpm;
  }

  /** Beats since the start, or -1 when stopped. */
  position(): number {
    if (!this.playing) return -1;
    return Math.max(0, (this.ctx.currentTime - this.zero) / this.spb);
  }

  set(parts: Part[], bpm: number, metronome: boolean) {
    this.parts = parts;
    this.metronome = metronome;
    if (bpm !== this.bpm) {
      // Keep the loop where it is when the tempo moves.
      const at = this.position();
      this.bpm = bpm;
      if (this.playing) this.zero = this.ctx.currentTime - at * this.spb;
    }
  }

  start() {
    if (this.playing) return;
    void this.ctx.resume();
    this.zero = this.ctx.currentTime + 0.05;
    this.cursor = 0;
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  close() {
    this.stop();
    if (!this.shared) void this.ctx.close();
  }

  private tick() {
    const until = (this.ctx.currentTime + LOOKAHEAD - this.zero) / this.spb;
    if (until <= this.cursor) return;
    const from = this.cursor;
    this.cursor = until;
    const at = (beat: number) => this.zero + beat * this.spb;

    if (this.metronome) {
      for (let b = Math.ceil(from); b < until; b++) this.click(at(b), b % 4 === 0);
    }

    for (const { id, role, track, muted, sound } of this.parts) {
      if (muted) continue;
      for (let rep = Math.floor(from / LOOP_BEATS); rep * LOOP_BEATS < until; rep++) {
        for (const note of track.notes) {
          const beat = rep * LOOP_BEATS + note.beat;
          if (beat < from || beat >= until) continue;
          const when = at(beat);
          const length = note.len * this.spb;
          if (id && this.onNote) {
            const report = this.onNote;
            setTimeout(() => report(id, role, note.pitch, note.spot), Math.max(0, (when - this.ctx.currentTime) * 1000));
          }
          if (sound?.(role, note.pitch, when, note.vel ?? 1, length, note.spot)) continue;
          if (role === "rhythm") this.drum(note.pitch, when, note.vel ?? 1);
          else if (role === "bass") this.bass(note.pitch, when, length);
          else this.pluck(note.pitch, when, length);
        }
      }
    }
  }

  /** Melody: a plucked triangle tone. */
  private pluck(midi: number, when: number, length: number) {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = mtof(midi);
    const end = when + Math.max(0.15, Math.min(length, 1.2));
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(0.28, when + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.001, end);
    osc.connect(amp).connect(this.out);
    osc.start(when);
    osc.stop(end + 0.02);
  }

  /** Bass: a low sawtooth through a closing filter. */
  private bass(midi: number, when: number, length: number) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = mtof(midi);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, when);
    filter.frequency.exponentialRampToValueAtTime(220, when + 0.25);
    const end = when + Math.max(0.15, length * 0.9);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(0.35, when + 0.01);
    amp.gain.setValueAtTime(0.35, end - 0.05);
    amp.gain.linearRampToValueAtTime(0, end);
    osc.connect(filter).connect(amp).connect(this.out);
    osc.start(when);
    osc.stop(end + 0.02);
  }

  /** A sine that drops in pitch: kicks, toms and congas. */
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

  /** A burst of filtered noise: snares, hats, shakers, cymbals. */
  private hiss(when: number, type: BiquadFilterType, freq: number, decay: number, gain: number, q = 1) {
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + decay);
    src.connect(filter).connect(amp).connect(this.out);
    src.start(when, Math.random() * 0.5);
    src.stop(when + decay + 0.02);
  }

  /** A short pitched click: rims and cowbells. */
  private ping(when: number, freqs: number[], decay: number, gain: number) {
    const amp = this.ctx.createGain();
    const band = this.ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = freqs[0] * 1.5;
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + decay);
    band.connect(amp).connect(this.out);
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = f;
      osc.connect(band);
      osc.start(when);
      osc.stop(when + decay + 0.02);
    }
  }

  /** Drums: one synthesized stand-in per voice in DRUM_VOICES, scaled by how hard it is hit. */
  private drum(voice: number, when: number, vel: number) {
    switch (DRUM_VOICES[voice]?.id) {
      case "kick":
        return this.thud(when, 150, 45, 0.3, 0.9 * vel);
      case "snare":
        this.thud(when, 220, 160, 0.08, 0.25 * vel);
        return this.hiss(when, "bandpass", 1800, 0.18, 0.5 * vel);
      case "clap":
        // Three quick bursts, like several hands.
        for (const d of [0, 0.012, 0.024]) this.hiss(when + d, "bandpass", 1200, 0.03, 0.35 * vel, 2);
        return this.hiss(when + 0.03, "bandpass", 1200, 0.16, 0.3 * vel, 2);
      case "rim":
        return this.ping(when, [1700], 0.04, 0.25 * vel);
      case "hat":
        return this.hiss(when, "highpass", 7000, 0.05, 0.18 * vel);
      case "open":
        return this.hiss(when, "highpass", 6500, 0.3, 0.14 * vel);
      case "shaker":
        return this.hiss(when, "bandpass", 5500, 0.07, 0.16 * vel, 1.5);
      case "tomLow":
        return this.thud(when, 130, 85, 0.35, 0.6 * vel);
      case "tomHigh":
        return this.thud(when, 210, 140, 0.28, 0.55 * vel);
      case "conga":
        return this.thud(when, 380, 300, 0.18, 0.45 * vel);
      case "cowbell":
        return this.ping(when, [540, 800], 0.25, 0.18 * vel);
      case "crash":
        return this.hiss(when, "highpass", 4000, 1.2, 0.2 * vel);
      case "ride":
        this.ping(when, [3200], 0.15, 0.04 * vel);
        return this.hiss(when, "bandpass", 8000, 0.4, 0.08 * vel, 0.8);
    }
  }

  /** Metronome: a short tick, higher on the first beat of the bar. */
  private click(when: number, accent: boolean) {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1600 : 1000;
    amp.gain.setValueAtTime(0.12, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + 0.03);
    osc.connect(amp).connect(this.out);
    osc.start(when);
    osc.stop(when + 0.04);
  }
}
