"use client";
import { mtof } from "./notes";
import { loudness } from "./take";

/** How loud every recorded sound is made, to the ear (see `loudness`). */
const LOUD = 0.03;

/** Everything that makes sound in the browser. One per page. */
export class Engine {
  readonly ctx: AudioContext;
  private out: GainNode;
  private analyser: AnalyserNode;
  private scratch: Float32Array<ArrayBuffer>;
  private live = 0;

  constructor() {
    this.ctx = new AudioContext();
    const squash = this.ctx.createDynamicsCompressor();
    this.out = this.ctx.createGain();
    // Sounds are levelled by ear, which leaves the bright ones well below full scale: the
    // output makes up for it.
    this.out.gain.value = 1.3;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.scratch = new Float32Array(this.analyser.fftSize);
    this.out.connect(squash).connect(this.analyser).connect(this.ctx.destination);
  }

  /** Everything the app plays, as a stream that can be recorded. */
  tap(): MediaStream {
    const out = this.ctx.createMediaStreamDestination();
    this.analyser.connect(out);
    return out.stream;
  }

  /** Browsers only allow sound after a tap or key press. */
  wake() {
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  async load(url: string): Promise<AudioBuffer> {
    const response = await fetch(url);
    if (!response.ok) throw new Error("no sound");
    return this.ctx.decodeAudioData(await response.arrayBuffer());
  }

  /**
   * Generated sounds arrive at very different volumes, some with a pause before they start.
   * Cut the pause and bring every sound to the same loudness. Loudness as the ear hears it,
   * not the height of the waveform: at the same peak a cymbal is ten times as loud as a bass
   * drum. So bright sounds are turned down to a common level, and dull ones (which cannot
   * reach it without distorting) are taken as high as they will go.
   */
  tidy(buffer: AudioBuffer): AudioBuffer {
    const first = buffer.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < first.length; i++) peak = Math.max(peak, Math.abs(first[i]));
    if (peak < 1e-4) return buffer;
    let start = 0;
    while (start < first.length && Math.abs(first[start]) < peak * 0.03) start++;
    start = Math.max(0, start - Math.floor(buffer.sampleRate * 0.004));
    const heard = loudness(first, buffer.sampleRate);
    const gain = Math.min(60, 0.95 / peak, heard > 0 ? LOUD / heard : Infinity);
    const out = this.ctx.createBuffer(buffer.numberOfChannels, buffer.length - start, buffer.sampleRate);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const from = buffer.getChannelData(c);
      const to = out.getChannelData(c);
      for (let i = 0; i < to.length; i++) to[i] = from[start + i] * gain;
    }
    return out;
  }

  /** Where other players send their sound, so everything shares one clock and one output. */
  get input(): AudioNode {
    return this.out;
  }

  /** Play a recorded sound at an exact time on the audio clock, for the band's loop. */
  sampleAt(buffer: AudioBuffer, rate: number, gain: number, when: number, ring?: number) {
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    amp.gain.setValueAtTime(gain, when);
    // With `ring`, the sound is cut short after that many seconds: a cymbal tapped lightly
    // and often (a ride pattern) must not ring out in full every time.
    if (ring !== undefined) amp.gain.setTargetAtTime(0, when + ring, 0.08);
    src.connect(amp).connect(this.out);
    src.start(when);
    if (ring !== undefined) src.stop(when + ring + 0.6);
  }

  /** A count-in tick at an exact time, higher on the first beat. */
  click(when: number, accent = false) {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1600 : 1000;
    amp.gain.setValueAtTime(0.14, when);
    amp.gain.exponentialRampToValueAtTime(0.001, when + 0.03);
    osc.connect(amp).connect(this.out);
    osc.start(when);
    osc.stop(when + 0.04);
  }

  /** Play a recorded sound, faster or slower to change its pitch. */
  sample(buffer: AudioBuffer, rate = 1, gain = 1) {
    if (this.live > 24) return;
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    amp.gain.value = gain;
    src.connect(amp).connect(this.out);
    this.live++;
    src.onended = () => this.live--;
    src.start();
  }

  /** A plucked tone, used until the real sound has arrived. */
  pluck(midi: number, gain = 0.5) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = mtof(midi);
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(amp).connect(this.out);
    osc.start(now);
    osc.stop(now + 1);
  }

  /** A soft knock, the stand-in for percussion. */
  thump(size = 1, gain = 0.6) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.frequency.setValueAtTime(220 / size, now);
    osc.frequency.exponentialRampToValueAtTime(60 / size, now + 0.12);
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(amp).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /**
   * Cut a steady stretch out of a recorded sound and make it loop without a click,
   * so a held key can keep sounding. Null if the sound is too short or too quiet.
   */
  makeLoop(buffer: AudioBuffer): AudioBuffer | null {
    const sr = buffer.sampleRate;
    const data = buffer.getChannelData(0);
    let peak = 0;
    let peakAt = 0;
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) {
        peak = v;
        peakAt = i;
      }
    }
    const fade = Math.floor(sr * 0.04);
    const start = Math.max(peakAt + Math.floor(sr * 0.06), fade);
    const end = Math.min(data.length - Math.floor(sr * 0.03), start + Math.floor(sr * 0.5));
    const length = end - start;
    if (length < sr * 0.18) return null;

    // Level out the natural fade of the sound across the stretch.
    const win = Math.floor(sr * 0.02);
    const rms = (from: number) => {
      let sum = 0;
      for (let i = from; i < from + win && i < data.length; i++) sum += data[i] * data[i];
      return Math.sqrt(sum / win);
    };
    const target = rms(start);
    if (target < 0.004) return null;
    const flat = (i: number) => data[i] * Math.min(6, target / Math.max(1e-4, rms(i - (i % win))));

    const loop = this.ctx.createBuffer(1, length, sr);
    const out = loop.getChannelData(0);
    for (let i = 0; i < length; i++) out[i] = flat(start + i);
    // Blend the end into what came just before the start, so the join is smooth.
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[length - fade + i] = out[length - fade + i] * (1 - t) + flat(start - fade + i) * t;
    }
    return loop;
  }

  /** Keep a looped sound going until the returned function is called. */
  hold(loop: AudioBuffer, rate: number, gain = 0.5): () => void {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = loop;
    src.loop = true;
    src.playbackRate.value = rate;
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.15);
    src.connect(amp).connect(this.out);
    src.start();
    return () => {
      const t = this.ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setValueAtTime(amp.gain.value, t);
      amp.gain.linearRampToValueAtTime(0, t + 0.2);
      src.stop(t + 0.25);
    };
  }

  /** A held synth tone, the stand-in when there is no recorded sound to loop. */
  drone(midi: number, gain = 0.25): () => void {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = mtof(midi);
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.12);
    osc.connect(amp).connect(this.out);
    osc.start();
    return () => {
      const t = this.ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setValueAtTime(amp.gain.value, t);
      amp.gain.linearRampToValueAtTime(0, t + 0.2);
      osc.stop(t + 0.25);
    };
  }

  /** How loud it is right now, 0 to about 1. */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.scratch);
    let sum = 0;
    for (const v of this.scratch) sum += v * v;
    return Math.sqrt(sum / this.scratch.length);
  }
}
