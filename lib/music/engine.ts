"use client";
import { mtof } from "./notes";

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
    this.out.gain.value = 0.9;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.scratch = new Float32Array(this.analyser.fftSize);
    this.out.connect(squash).connect(this.analyser).connect(this.ctx.destination);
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

  /** How loud it is right now, 0 to about 1. */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.scratch);
    let sum = 0;
    for (const v of this.scratch) sum += v * v;
    return Math.sqrt(sum / this.scratch.length);
  }
}
