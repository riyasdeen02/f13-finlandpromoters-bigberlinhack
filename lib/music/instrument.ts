"use client";
import type { Engine } from "./engine";
import { DRUM_VOICES, type Role } from "./library";
import { mtof, noteName, scaleNotes } from "./notes";
import { samplePitch } from "./pitch";
import { Synth } from "./synth";
import { brightness } from "./take";
import { KNOCK, type Design, type Material, type Timbre, type Tune, type Voice } from "./types";

/** One playable piece of the drawing. */
export interface Key {
  /** The largest piece; `els` holds every piece that belongs to this key. */
  el: SVGGElement;
  els: SVGGElement[];
  part: string;
  kind: Voice["kind"];
  /** Note for pitched keys. */
  midi: number;
  /** Speed for percussion: big parts sound lower. */
  rate: number;
  /** Centre and top of the piece, in drawing units. */
  cx: number;
  cy: number;
  top: number;
  /** The space the whole key takes up, in drawing units. */
  box: { x: number; y: number; w: number; h: number };
}

export const MELODY_KEYS = "asdfghjkl;'";
export const BEAT_KEYS = "zxcvbnm";
/** For the parts that knock, after whatever the bottom row has left. */
export const KNOCK_KEYS = "qwertyuiop";
const NS = "http://www.w3.org/2000/svg";

interface Running {
  voice: Voice;
  keys: Key[];
  buffer?: AudioBuffer;
  /** A seamless stretch of the recording, for held keys. */
  loop?: AudioBuffer | null;
  /** Pitch of the recorded sound, when it has a clear one. */
  base: number;
  /** Octaves to move so the keys sit near the recording's own pitch. */
  shift: number;
  /**
   * For a real instrument: recordings of single notes, low, middle and high, each with the
   * pitch it turned out to have. A note is played from the nearest one, so no recording is
   * stretched far from how the instrument really sounds there.
   */
  zones?: { buffer: AudioBuffer; hz: number; loop: AudioBuffer | null }[];
}

/** What to ask the sound generator for, for each drum of a real kit. */
const DRUM_SOUND: Partial<Record<Timbre, [string, number]>> = {
  kick: ["One single hit on an acoustic bass drum, deep and round. Studio recording, dry, close microphone, no reverb, no echo.", 0.8],
  snare: ["One single hit on an acoustic snare drum, crisp. Studio recording, dry, close microphone, no reverb, no echo.", 0.6],
  hat: ["One single tick on a closed hi-hat cymbal, short and tight. Studio recording, dry, close microphone, no reverb, no echo.", 0.5],
  cymbal: ["One single hit on a crash cymbal, left to ring out. Studio recording, close microphone, no reverb, no echo.", 2],
  tom: ["One single hit on an acoustic tom drum, warm and round. Studio recording, dry, close microphone, no reverb, no echo.", 0.8],
};
/**
 * Where the energy of each kind of sound has to sit, in Hz, lowest and highest. The sound
 * generator does not always make what it is asked for: asked for a closed hi-hat it has
 * returned a low thud, which then played as a second tom. So every sound that has a known
 * character is measured when it arrives, and one outside its range is not used.
 */
const DRUM_RANGE: Partial<Record<Timbre, [number, number]>> = {
  kick: [30, 600],
  tom: [50, 900],
  snare: [450, 7000],
  hat: [2500, 20000],
  cymbal: [2000, 20000],
};
/** The same for a knock on each material: hard, stiff things are bright, soft ones dull. */
const KNOCK_RANGE: Record<Material, [number, number]> = {
  metal: [700, 20000],
  glass: [1200, 20000],
  ceramic: [1000, 20000],
  stone: [700, 20000],
  wood: [250, 6000],
  plastic: [250, 8000],
  paper: [100, 4000],
  rubber: [40, 2500],
  fabric: [40, 2000],
};

/** Where a recording's energy sits, in Hz, measured at its loudest moment. */
function centre(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  let peak = 0;
  let at = 0;
  for (let i = 0; i < data.length; i += 8) {
    const v = Math.abs(data[i]);
    if (v > peak) {
      peak = v;
      at = i;
    }
  }
  return brightness(data, Math.max(0, Math.min(at, data.length - 2048)), buffer.sampleRate);
}

/**
 * How hard each drum of a beat strikes a real kit, and for how long a cymbal is left to ring.
 * A beat's ride, shaker and hat all land on the kit's cymbals: played like crashes, eight to
 * the bar, they bury everything else.
 */
const KIT: Record<string, { gain: number; ring?: number }> = {
  kick: { gain: 1 },
  snare: { gain: 0.9 },
  clap: { gain: 0.75 },
  rim: { gain: 0.55 },
  tomLow: { gain: 0.95 },
  tomHigh: { gain: 0.9 },
  conga: { gain: 0.8 },
  hat: { gain: 0.5 },
  open: { gain: 0.5 },
  shaker: { gain: 0.3 },
  cowbell: { gain: 0.4, ring: 0.25 },
  ride: { gain: 0.3, ring: 0.3 },
  crash: { gain: 0.6 },
};

/**
 * Where each drum of a beat sits, in Hz: what an everyday object's sounds are tuned towards
 * to stand in for it. A beat has up to thirteen drums and an object a handful of sounds, so
 * each drum takes the object's sound nearest to it and plays it faster or slower to get closer:
 * a metal panel knocked low is the kick, the same panel higher a tom, a small knob pitched up
 * the rim. Every drum of the beat is then its own sound, not three sounds shared by all.
 */
const DRUM_HZ: Record<string, number> = {
  kick: 140,
  tomLow: 230,
  tomHigh: 380,
  conga: 560,
  cowbell: 1100,
  snare: 1600,
  clap: 2100,
  rim: 2800,
  crash: 4200,
  ride: 5200,
  shaker: 6200,
  open: 6600,
  hat: 7600,
};

/** One drum of a beat, as an everyday object plays it. */
interface Drum {
  buffer: AudioBuffer;
  rate: number;
  /** The part whose level applies, when the sound is a playing part's. */
  part?: string;
  /** What to light or flinch when it sounds. */
  key?: Key;
  el?: SVGGElement;
}

/** How each kind of real instrument is played, said plainly for the sound generator. */
const PLAYED: Partial<Record<Timbre, string>> = {
  plucked: "plucked string",
  piano: "piano",
  mallet: "struck with a mallet",
  bell: "struck, ringing",
  wind: "blown",
  brass: "brass",
  bowed: "bowed string",
};
/** The three notes recorded for a real instrument, and where each has to fall, in Hz, to be used. */
const REGISTER = { low: [55, 340], middle: [170, 850], high: [380, 2300] } as const;

/** Instruments whose note lasts as long as it is held. */
const HELD: Timbre[] = ["wind", "brass", "bowed"];

const DRUMS: Timbre[] = ["kick", "snare", "hat", "cymbal", "tom"];

/** Which built-in drum each drum of a beat lands on, when the object has that drum. */
const DRUM_TIMBRE: Record<string, Timbre> = {
  kick: "kick",
  snare: "snare",
  clap: "snare",
  rim: "snare",
  hat: "hat",
  open: "hat",
  shaker: "hat",
  tomLow: "tom",
  tomHigh: "tom",
  conga: "tom",
  cowbell: "cymbal",
  crash: "cymbal",
  ride: "cymbal",
};

interface Piece {
  el: SVGGElement;
  els: SVGGElement[];
  box: DOMRect;
}

/**
 * One real part is often drawn as several pieces laid end to end (a kalimba tine in three bits).
 * Join pieces that continue each other along their length, but never neighbours side by side.
 */
function joinPieces(els: SVGGElement[], gap: number): Piece[] {
  const boxes = els.map((el) => el.getBBox());
  const group = els.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  const overlap = (a0: number, a1: number, b0: number, b1: number) =>
    (Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1e-6, Math.min(a1 - a0, b1 - b0));
  for (let i = 0; i < els.length; i++) {
    for (let j = i + 1; j < els.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const tall = a.height >= a.width && b.height >= b.width;
      const flat = a.width > a.height && b.width > b.height;
      const stacked =
        tall &&
        overlap(a.x, a.x + a.width, b.x, b.x + b.width) > 0.6 &&
        Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height) < gap;
      const inLine =
        flat &&
        overlap(a.y, a.y + a.height, b.y, b.y + b.height) > 0.6 &&
        Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width) < gap;
      if (stacked || inLine) group[find(i)] = find(j);
    }
  }
  const out = new Map<number, Piece>();
  els.forEach((el, i) => {
    const root = find(i);
    const box = boxes[i];
    const have = out.get(root);
    if (!have) {
      out.set(root, { el, els: [el], box: new DOMRect(box.x, box.y, box.width, box.height) });
      return;
    }
    if (box.width * box.height > have.el.getBBox().width * have.el.getBBox().height) have.el = el;
    have.els.push(el);
    const x = Math.min(have.box.x, box.x);
    const y = Math.min(have.box.y, box.y);
    have.box = new DOMRect(
      x,
      y,
      Math.max(have.box.x + have.box.width, box.x + box.width) - x,
      Math.max(have.box.y + have.box.height, box.y + box.height) - y,
    );
  });
  return [...out.values()];
}

/**
 * A real instrument's own notes, spread over however many pieces were drawn. A guitar drawn
 * with six strings gets its six open notes; drawn with more or fewer, the nearest ones.
 */
function tuned(tuning: number[] | undefined, count: number): number[] | null {
  if (!tuning?.length || count === 0) return null;
  if (tuning.length === count) return tuning;
  return Array.from({ length: count }, (_, i) =>
    tuning[count === 1 ? 0 : Math.round((i * (tuning.length - 1)) / (count - 1))],
  );
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** A drawing wired up as an instrument. */
export class Instrument {
  private voices = new Map<string, Running>();
  private off = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  private byEl = new Map<Element, Key>();
  melody: Key[] = [];
  /** The white keys of a piano keyboard, left to right, when the object is one. */
  private whites: Key[] = [];
  beats: Key[] = [];
  /** Which computer key plays which piece. */
  byLetter = new Map<string, Key>();
  /** Letters that knock on a part that is not a key. */
  private tapByLetter = new Map<string, SVGGElement>();

  /** Whether a letter of the keyboard plays anything on this instrument. */
  hasLetter(letter: string): boolean {
    return this.byLetter.has(letter) || this.tapByLetter.has(letter);
  }

  /** A letter pressed on the keyboard: a key goes down, or a part is knocked on. */
  pressLetter(letter: string) {
    const key = this.byLetter.get(letter);
    if (key) return this.press(key);
    const el = this.tapByLetter.get(letter);
    if (el) this.tap(el);
  }

  releaseLetter(letter: string) {
    const key = this.byLetter.get(letter);
    if (key) this.release(key);
  }
  private overlay: SVGGElement;
  private lights: SVGGElement;
  private synth: Synth;
  private photo: SVGImageElement | null = null;
  /** Parts that are not played as notes but still sound when struck: what each is made of, and how big it is. */
  private tapEls = new Map<SVGGElement, { knock: string; material: Material; rate: number }>();
  /** One knock per material. */
  private knocks = new Map<string, AudioBuffer>();
  /** Counts the sounds that have arrived, so the drum kit below is rebuilt when there are more to choose from. */
  private loaded = 0;
  private kit = new Map<string, Drum>();
  private kitFrom = -1;

  /**
   * The object's sound for one drum of a beat, or null for a real instrument (which has its own
   * drums) and while no sound has arrived. See `DRUM_HZ`.
   */
  private drumFor(pitch: number): Drum | null {
    const id = DRUM_VOICES[pitch]?.id;
    if (!id) return null;
    if (this.kitFrom !== this.loaded) this.buildKit();
    return this.kit.get(id) ?? null;
  }

  private buildKit() {
    this.kitFrom = this.loaded;
    this.kit.clear();
    if ([...this.voices.values()].some((running) => running.voice.timbre)) return;
    const sources: (Omit<Drum, "rate"> & { hz: number })[] = [];
    for (const running of this.voices.values()) {
      if (running.buffer) sources.push({ buffer: running.buffer, hz: centre(running.buffer), part: running.voice.part, key: running.keys[Math.floor(running.keys.length / 2)] });
    }
    for (const [knock, buffer] of this.knocks) {
      const el = [...this.tapEls].find(([, tap]) => tap.knock === knock)?.[0];
      sources.push({ buffer, hz: centre(buffer), el });
    }
    if (sources.length === 0) return;
    // Each drum takes the nearest sound, then is pitched towards where the drum sits. A sound
    // moved more than about an octave stops sounding like the thing it came from.
    const taken = new Map<(typeof sources)[number], { id: string; rate: number }[]>();
    for (const [id, hz] of Object.entries(DRUM_HZ)) {
      let best = sources[0];
      for (const source of sources) if (Math.abs(Math.log2(hz / source.hz)) < Math.abs(Math.log2(hz / best.hz))) best = source;
      const rate = Math.min(1.9, Math.max(0.5, hz / best.hz));
      taken.set(best, [...(taken.get(best) ?? []), { id, rate }]);
    }
    // Drums that share a sound must still differ: keep them at least a tone and a half apart.
    for (const [source, drums] of taken) {
      drums.sort((a, b) => a.rate - b.rate);
      for (let i = 1; i < drums.length; i++) drums[i].rate = Math.max(drums[i].rate, drums[i - 1].rate * 1.19);
      const over = drums[drums.length - 1].rate / 2.2;
      for (const drum of drums) this.kit.set(drum.id, { buffer: source.buffer, rate: over > 1 ? drum.rate / over : drum.rate, part: source.part, key: source.key, el: source.el });
    }
  }

  /** Show which part plays a drum of the beat, without sounding it. */
  showDrum(pitch: number) {
    const drum = this.drumFor(pitch);
    if (drum?.key) return this.show(drum.key, DRUM_VOICES[pitch]?.label);
    if (drum?.el) return this.flinch(drum.el);
    const key = this.keyFor("rhythm", pitch);
    if (key) this.show(key);
  }

  /** How loud the whole instrument is, and each of its parts: 1 is as made, 0 is silent. */
  private level = 1;
  private partLevels = new Map<string, number>();
  /** Everything the built-in models play goes through here, so the instrument's level reaches them too. */
  private bus: GainNode;

  setLevel(level: number) {
    this.level = level;
    this.bus.gain.value = level;
  }

  setPartLevel(part: string, level: number) {
    this.partLevels.set(part, level);
  }

  /** The level a sound from a part plays at: the instrument's, times the part's own. */
  private vol(part?: string): number {
    return this.level * (part ? (this.partLevels.get(part) ?? 1) : 1);
  }

  /** Called when a spot is played by hand (a key pressed, a part knocked on): how a part is played in. */
  onPlayed?: (spot: number) => void;
  /** When each part was last struck by the band's rhythm, on the audio clock. */
  private struckAt = new Map<string, number>();
  private lit = new Map<Key, SVGGElement>();
  private next: SVGGElement[] = [];
  private held = new Map<Key, { timer: ReturnType<typeof setTimeout>; stop?: () => void; at: number }>();
  private unit: number;
  private calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private engine: Engine,
    svg: SVGSVGElement,
    design: Design,
    /** What the instrument is ("a piano"), for asking the sound generator for its notes. */
    private object = "",
  ) {
    this.unit = (svg.viewBox.baseVal.width || 1000) / 100;
    this.bus = engine.ctx.createGain();
    this.bus.connect(engine.input);
    this.synth = new Synth(engine.ctx, this.bus);
    this.overlay = document.createElementNS(NS, "g");
    this.overlay.setAttribute("class", "overlay");
    this.lights = document.createElementNS(NS, "g");
    this.overlay.append(this.lights);
    const laidOut = this.keyboard(svg, design);
    for (const voice of design.voices) {
      if (laidOut.has(voice.part)) continue;
      const els = [...svg.querySelectorAll<SVGGElement>("g[data-part]")].filter(
        (el) => el.dataset.part === voice.part,
      );
      if (els.length === 0) continue;
      const boxes = joinPieces(els, this.unit * 0.6);
      const keys =
        voice.kind === "pitched" ? this.pitchedKeys(voice, boxes) : this.hitKeys(voice, boxes);
      for (const key of keys) {
        for (const el of key.els) {
          el.dataset.key = key.kind;
          this.byEl.set(el, key);
        }
      }
      const centre = median(keys.map((k) => k.midi));
      this.voices.set(voice.part, { voice, keys, base: mtof(centre), shift: 0 });
      if (voice.kind === "pitched") this.melody = keys;
      else this.beats.push(keys[0]);
    }

    // The rest of an everyday object sounds too: a knock on it is a knock on what it is made of.
    // A big part rings lower than a small one.
    const whole = (svg.viewBox.baseVal.width || 1000) * (svg.viewBox.baseVal.height || 1000);
    for (const tap of design.taps ?? []) {
      for (const el of svg.querySelectorAll<SVGGElement>("g[data-part]")) {
        if (el.dataset.part !== tap.part || this.byEl.has(el)) continue;
        const box = el.getBBox();
        const share = Math.min(1, (box.width * box.height) / whole);
        // From 1.5 for a tiny part down to 0.7 for one that fills the drawing.
        const rate = 1.5 - 0.8 * Math.min(1, Math.sqrt(share) * 1.6);
        el.dataset.tap = tap.material;
        this.tapEls.set(el, { knock: tap.sound ?? KNOCK[tap.material], material: tap.material, rate });
      }
    }

    this.adopt(svg);
    this.labelNotes();

    if (this.whites.length) {
      // A piano on a computer keyboard, the usual way: the home row is the white keys from a C,
      // and the row above holds the black keys, sitting between them as on the real thing.
      const firstC = this.whites.findIndex((k) => k.midi % 12 === 0);
      const from = Math.max(0, firstC);
      const above = ["w", "e", "", "t", "y", "u", "", "o", "p", "", ""];
      for (let i = 0; i < MELODY_KEYS.length && from + i < this.whites.length; i++) {
        const white = this.whites[from + i];
        this.byLetter.set(MELODY_KEYS[i], white);
        const sharp = this.melody.find((k) => k.midi === white.midi + 1 && k !== white && !this.whites.includes(k));
        if (sharp && above[i]) this.byLetter.set(above[i], sharp);
      }
    } else {
      // Home row plays the melody (spread evenly if there are more pieces than letters).
      const span = Math.min(MELODY_KEYS.length, this.melody.length);
      for (let i = 0; i < span; i++) {
        const index = span === 1 ? 0 : Math.round((i * (this.melody.length - 1)) / (span - 1));
        this.byLetter.set(MELODY_KEYS[i], this.melody[index]);
      }
    }
    // The bottom row plays the beats.
    this.beats.slice(0, BEAT_KEYS.length).forEach((key, i) => this.byLetter.set(BEAT_KEYS[i], key));

    // The parts that knock get letters too, so the whole object can be played from the keyboard:
    // one letter for each different knock, on the biggest part that makes it. They take what is
    // left of the bottom row, then the top row.
    const free = [...BEAT_KEYS, ...KNOCK_KEYS].filter((letter) => !this.byLetter.has(letter));
    const lettered = new Set<string>();
    const bySize = [...this.tapEls].sort((a, b) => a[1].rate - b[1].rate);
    for (const [el, tap] of bySize) {
      if (lettered.has(tap.knock) || free.length === 0) continue;
      lettered.add(tap.knock);
      this.tapByLetter.set(free.shift()!, el);
    }

    // Small letter badges on the drawing show which key plays what.
    const spots: [string, { cx: number; cy: number; top: number; pitched: boolean; el: SVGGElement }][] = [
      ...[...this.byLetter].map(([letter, key]): (typeof spots)[number] => [letter, { cx: key.cx, cy: key.cy, top: key.top, pitched: key.kind === "pitched", el: key.el }]),
      ...[...this.tapByLetter].map(([letter, el]): (typeof spots)[number] => {
        const box = el.getBBox();
        return [letter, { cx: box.x + box.width / 2, cy: box.y + box.height / 2, top: box.y, pitched: false, el }];
      }),
    ];
    for (const [letter, key] of spots) {
      const badge = document.createElementNS(NS, "g");
      badge.setAttribute("class", "badge");
      badge.setAttribute("transform", `translate(${key.cx} ${key.pitched ? key.top - this.unit * 1.9 : key.cy})`);
      const dot = document.createElementNS(NS, "rect");
      const r = this.unit * 1.3;
      dot.setAttribute("x", String(-r));
      dot.setAttribute("y", String(-r));
      dot.setAttribute("width", String(r * 2));
      dot.setAttribute("height", String(r * 2));
      const label = document.createElementNS(NS, "text");
      label.textContent = letter.toUpperCase();
      label.setAttribute("font-size", String(this.unit * 1.6));
      label.setAttribute("dy", "0.36em");
      badge.append(dot, label);
      this.overlay.append(badge);
      key.el.dataset.letter = letter;
    }
    svg.append(this.overlay);
  }

  /**
   * A piano keyboard, laid out as a real one. The white and black keys are found in the drawing
   * and read left to right; the pattern of black keys (in twos and threes) says which white key
   * is C, so every key gets its true note, whichever note the drawing happens to start on.
   * Returns the part names it took care of.
   */
  private keyboard(svg: SVGSVGElement, design: Design): Set<string> {
    const done = new Set<string>();
    const all = [...svg.querySelectorAll<SVGGElement>("g[data-part]")];
    const names = [...new Set(all.map((el) => el.dataset.part ?? ""))];
    const whiteName = names.find((n) => /white.*key|natural key|ivory key/i.test(n));
    const blackName = names.find((n) => /black.*key|sharp key|ebony key/i.test(n));
    const voice = design.voices.find((v) => v.part === whiteName) ?? design.voices.find((v) => v.part === blackName);
    if (!whiteName || !blackName || !voice) return done;

    const whites = joinPieces(all.filter((el) => el.dataset.part === whiteName), this.unit * 0.6).sort(
      (a, b) => a.box.x + a.box.width / 2 - (b.box.x + b.box.width / 2),
    );
    if (whites.length < 5) return done;
    const width = median(whites.map((w) => w.box.width));

    // A black key is often drawn in two or three pieces (its top, its front face): pieces whose
    // centres are closer than half a white key belong to the same key.
    const bits = all
      .filter((el) => el.dataset.part === blackName)
      .map((el) => ({ el, box: el.getBBox() }))
      .sort((a, b) => a.box.x + a.box.width / 2 - (b.box.x + b.box.width / 2));
    const blacks: Piece[] = [];
    for (const bit of bits) {
      const cx = bit.box.x + bit.box.width / 2;
      const last = blacks[blacks.length - 1];
      if (last && Math.abs(last.box.x + last.box.width / 2 - cx) < width * 0.5) {
        const x = Math.min(last.box.x, bit.box.x);
        const y = Math.min(last.box.y, bit.box.y);
        const right = Math.max(last.box.x + last.box.width, bit.box.x + bit.box.width);
        const bottom = Math.max(last.box.y + last.box.height, bit.box.y + bit.box.height);
        if (bit.box.width * bit.box.height > last.el.getBBox().width * last.el.getBBox().height) last.el = bit.el;
        last.els.push(bit.el);
        last.box = new DOMRect(x, y, right - x, bottom - y);
      } else blacks.push({ el: bit.el, els: [bit.el], box: bit.box });
    }

    // Which white keys have a black key to their right.
    const sharpAfter = whites.map(() => false);
    const leftOf = blacks.map((b) => {
      const cx = b.box.x + b.box.width / 2;
      let at = -1;
      whites.forEach((w, i) => {
        if (w.box.x + w.box.width / 2 < cx) at = i;
      });
      if (at >= 0) sharpAfter[at] = true;
      return at;
    });
    // C D E F G A B: black keys follow all but E and B. Find the starting note that fits.
    const pattern = [true, true, false, true, true, true, false];
    let start = 0;
    let bestFit = -1;
    for (let k = 0; k < 7; k++) {
      let fit = 0;
      for (let i = 0; i < whites.length - 1; i++) if (sharpAfter[i] === pattern[(i + k) % 7]) fit++;
      if (fit > bestFit) {
        bestFit = fit;
        start = k;
      }
    }
    const steps = [0, 2, 4, 5, 7, 9, 11];
    const relative = whites.map((_, i) => 12 * Math.floor((i + start) / 7) + steps[(i + start) % 7]);
    // Middle C sits near the middle of the keyboard.
    const base = 12 * Math.round((62 - relative[Math.floor(relative.length / 2)]) / 12);

    const asKey = (piece: Piece, part: string, midi: number): Key => ({
      el: piece.el,
      els: piece.els,
      part,
      kind: "pitched",
      midi,
      rate: 1,
      cx: piece.box.x + piece.box.width / 2,
      cy: piece.box.y + piece.box.height / 2,
      top: piece.box.y,
      box: { x: piece.box.x, y: piece.box.y, w: piece.box.width, h: piece.box.height },
    });
    const whiteKeys = whites.map((w, i) => asKey(w, whiteName, base + relative[i]));
    const blackKeys = blacks.flatMap((b, i) => (leftOf[i] >= 0 ? [asKey(b, blackName, whiteKeys[leftOf[i]].midi + 1)] : []));
    for (const key of [...whiteKeys, ...blackKeys]) {
      for (const el of key.els) {
        el.dataset.key = "pitched";
        this.byEl.set(el, key);
      }
    }
    const sound: Voice = { ...voice, kind: "pitched", timbre: voice.timbre ?? "piano", motion: "press", direction: "down" };
    const centre = mtof(median(whiteKeys.map((k) => k.midi)));
    this.voices.set(whiteName, { voice: { ...sound, part: whiteName }, keys: whiteKeys, base: centre, shift: 0 });
    this.voices.set(blackName, { voice: { ...sound, part: blackName }, keys: blackKeys, base: centre, shift: 0 });
    this.melody = [...whiteKeys, ...blackKeys].sort((a, b) => a.midi - b.midi);
    this.whites = whiteKeys;
    done.add(whiteName).add(blackName);
    return done;
  }

  /**
   * Write each melody piece's note name on it (C, D, E… or E A D G B E on a guitar), from the
   * tuning Gemini gave for real instruments. Sized to the spacing between pieces, and staggered
   * when they sit close together (strings), so neighbours never collide. The page decides when
   * they show (the instrument in the middle only).
   */
  private labelNotes() {
    // On a keyboard only the white keys carry a name, as on a beginner's piano.
    const named = this.whites.length ? this.whites : this.melody;
    if (named.length < 2) return;
    const u = this.unit;
    const tall = named.filter((k) => k.box.h >= k.box.w).length >= named.length / 2;
    const along = [...named].sort((a, b) => (tall ? a.cx - b.cx : a.cy - b.cy));
    const gaps = along.slice(1).map((k, i) => Math.abs(tall ? k.cx - along[i].cx : k.cy - along[i].cy));
    const gap = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : u * 4;
    // Readable even when the instrument is drawn small: never below about 3% of the drawing.
    const size = Math.min(u * 4, Math.max(u * 3, gap * 0.8));
    // Pieces packed tighter than a label (guitar strings) get their names in a row just past their
    // far end, spread apart and centred on them; roomier pieces (keys, bars) carry their own name.
    const dense = gap < size * 1.15;
    const spread = Math.max(gap, size * 1.2);
    const mid = (along.length - 1) / 2;
    const centre =
      along.reduce((sum, k) => sum + (tall ? k.cx : k.cy), 0) / along.length;
    const end = tall
      ? Math.max(...along.map((k) => k.box.y + k.box.h)) + size * 0.9
      : Math.max(...along.map((k) => k.box.x + k.box.w)) + size * 0.9;
    const group = document.createElementNS(NS, "g");
    group.setAttribute("class", "note-names");
    along.forEach((key, i) => {
      const text = document.createElementNS(NS, "text");
      text.setAttribute("class", "note-name");
      text.setAttribute("font-size", String(size));
      text.setAttribute("dy", "0.36em");
      let x: number;
      let y: number;
      if (dense) {
        x = tall ? centre + (i - mid) * spread : end;
        y = tall ? end : centre + (i - mid) * spread;
      } else {
        // Near the free end of a key, clear of black keys; the middle of a bar.
        x = tall ? key.cx : key.box.x + key.box.w * 0.5;
        y = tall ? key.box.y + key.box.h * 0.84 : key.cy;
      }
      text.setAttribute("x", String(x));
      text.setAttribute("y", String(y));
      text.textContent = noteName(key.midi);
      group.append(text);
    });
    this.overlay.prepend(group);
  }

  /**
   * A drum is drawn as a head, a shell and a rim, but only the head was chosen as playable.
   * Parts that share the first word of a playable part's name ("tom rim" with "tom drumhead")
   * join its nearest key, so hitting any of them sounds. Stands and fittings are left out.
   */
  private adopt(svg: SVGSVGElement) {
    const fittings = /\b(stand|leg|rod|clamp|foot|mount|post|bracket|pedal|screw|bolt|nut|strap)\b/;
    const owners = [...this.voices.values()].map((running) => ({
      running,
      word: running.voice.part.toLowerCase().split(" ")[0],
    }));
    for (const el of svg.querySelectorAll<SVGGElement>("g[data-part]")) {
      if (this.byEl.has(el)) continue;
      const name = (el.dataset.part ?? "").toLowerCase();
      if (fittings.test(name)) continue;
      const owner = owners.find((o) => o.word.length > 2 && name.split(" ")[0] === o.word);
      if (!owner) continue;
      const box = el.getBBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      let best = owner.running.keys[0];
      for (const key of owner.running.keys) {
        if (Math.hypot(key.cx - cx, key.cy - cy) < Math.hypot(best.cx - cx, best.cy - cy)) best = key;
      }
      best.els.push(el);
      el.dataset.key = best.kind;
      this.byEl.set(el, best);
    }
  }

  /**
   * The whole object shudders when it sounds, as if it had been struck: a tiny decaying shake.
   * It moves the drawing's frame (marked `data-vibrate` by the page), so a side instrument
   * that shows its photo shakes too.
   */
  private vibrate(key: Key) {
    const svg = key.el.ownerSVGElement;
    const target = (svg?.closest("[data-vibrate]") as HTMLElement | null) ?? svg;
    if (!target) return;
    const a = 1.6 + Math.random() * 0.8;
    target.animate(
      [
        { transform: "none" },
        { transform: `translate(${a}px, ${-a * 0.4}px) rotate(0.7deg)`, offset: 0.15 },
        { transform: `translate(${-a * 0.8}px, ${a * 0.3}px) rotate(-0.55deg)`, offset: 0.35 },
        { transform: `translate(${a * 0.45}px, 0) rotate(0.3deg)`, offset: 0.58 },
        { transform: `translate(${-a * 0.2}px, 0) rotate(-0.1deg)`, offset: 0.8 },
        { transform: "none" },
      ],
      { duration: 260, easing: "ease-out" },
    );
  }

  private mark(key: Key, text: string) {
    if (this.calm) return;
    this.vibrate(key);
    const ring = document.createElementNS(NS, "circle");
    ring.setAttribute("class", "ring");
    ring.setAttribute("cx", String(key.cx));
    ring.setAttribute("cy", String(key.cy));
    ring.setAttribute("r", String(this.unit * 3.2));
    const note = document.createElementNS(NS, "text");
    note.setAttribute("class", "note");
    note.setAttribute("x", String(key.cx));
    note.setAttribute("y", String(key.cy));
    note.setAttribute("font-size", String(this.unit * 2.6));
    note.textContent = text;
    this.overlay.append(ring, note);
    setTimeout(() => {
      ring.remove();
      note.remove();
    }, 800);
    // The part moves once its lit copy exists, so both travel together.
    queueMicrotask(() => this.move(key));
  }

  /**
   * The part moves the way the real thing does when it sounds: a cap lifts off, a button is
   * pressed in, a drawer slides, a wheel spins, a lid hinges open, a bell swings.
   * Gemini chose the motion along with the sound; without one, the part just trembles.
   */
  private move(key: Key) {
    const voice = this.voices.get(key.part)?.voice;
    const motion = voice?.motion ?? "shake";
    const dir = voice?.direction ?? "up";
    const u = this.unit;
    const { x, y, w, h } = key.box;
    const size = Math.max(w, h);
    const dx = dir === "left" ? -1 : dir === "right" ? 1 : 0;
    const dy = dir === "up" ? -1 : dir === "down" ? 1 : 0;
    const reach = (share: number, least: number, most: number) => Math.min(u * most, Math.max(u * least, size * share));
    let origin = `${key.cx}px ${key.cy}px`;
    let frames: Keyframe[];
    let duration = 440;

    if (motion === "lift") {
      const d = reach(0.4, 1.6, 9);
      const tilt = dx || 1;
      frames = [
        { transform: "none" },
        { transform: `translate(${dx * d}px, ${dy * d}px) rotate(${tilt * 7}deg)`, offset: 0.3 },
        { transform: `translate(${dx * d * 0.85}px, ${dy * d * 0.85}px) rotate(${tilt * -4}deg)`, offset: 0.5 },
        { transform: "none" },
      ];
      duration = 520;
    } else if (motion === "press") {
      const d = reach(0.12, 0.5, 2.4);
      // A button goes in, whichever way it faces: down by default.
      const px = dx * d;
      const py = (dy || 1) * d;
      frames = [{ transform: "none" }, { transform: `translate(${px}px, ${dx ? 0 : py}px) scale(0.96)`, offset: 0.22 }, { transform: "none" }];
      duration = 260;
    } else if (motion === "slide") {
      // Along a drawn track (a toaster lever in its slot): travel to the track's far end.
      const d = this.travel(key, voice?.along, dx, dy) ?? reach(0.32, 1.4, 8);
      frames = [
        { transform: "none" },
        { transform: `translate(${dx * d}px, ${dy * d}px)`, offset: 0.35 },
        { transform: `translate(${dx * d * 0.92}px, ${dy * d * 0.92}px)`, offset: 0.5 },
        { transform: "none" },
      ];
      duration = 520;
    } else if (motion === "spin") {
      const turn = dir === "left" ? -360 : 360;
      frames = [{ transform: "rotate(0deg)" }, { transform: `rotate(${turn}deg)` }];
      duration = 560;
    } else if (motion === "flip") {
      // Hinged on the edge it moves away from.
      const hingeX = dir === "left" ? x + w : dir === "right" ? x : x;
      const hingeY = dir === "up" ? y + h : dir === "down" ? y : y + h;
      origin = `${hingeX}px ${hingeY}px`;
      const angle = dir === "up" || dir === "left" ? -30 : 30;
      frames = [
        { transform: "rotate(0deg)" },
        { transform: `rotate(${angle}deg)`, offset: 0.3 },
        { transform: `rotate(${angle * 0.8}deg)`, offset: 0.5 },
        { transform: "rotate(0deg)" },
      ];
      duration = 540;
    } else if (motion === "swing") {
      origin = `${key.cx}px ${y}px`;
      const first = dir === "left" ? 11 : -11;
      frames = [
        { transform: "rotate(0deg)" },
        { transform: `rotate(${first}deg)`, offset: 0.22 },
        { transform: `rotate(${-first * 0.65}deg)`, offset: 0.5 },
        { transform: `rotate(${first * 0.3}deg)`, offset: 0.75 },
        { transform: "rotate(0deg)" },
      ];
      duration = 640;
    } else {
      frames = [
        { transform: "scale(1.05)" },
        { transform: `translateX(${u * 0.22}px)`, offset: 0.25 },
        { transform: `translateX(${-u * 0.16}px)`, offset: 0.5 },
        { transform: `translateX(${u * 0.08}px)`, offset: 0.75 },
        { transform: "none" },
      ];
      duration = 460;
    }

    const copy = this.lit.get(key);
    for (const el of [...key.els, ...(copy ? [copy] : [])]) {
      // Measured against the whole drawing, so every piece of the part turns about the same point.
      el.style.transformBox = "view-box";
      el.style.transformOrigin = origin;
      el.animate(frames, { duration, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }
  }

  /**
   * How far a part can slide along the drawn part it runs in, in the direction it moves:
   * from where it sits to the end of the track. Null when there is no such track to measure.
   */
  private travel(key: Key, along: string | undefined, dx: number, dy: number): number | null {
    const svg = key.el.ownerSVGElement;
    if (!along || !svg || (!dx && !dy)) return null;
    const guides = [...svg.querySelectorAll<SVGGElement>("g[data-part]")].filter((g) => g.dataset.part === along);
    if (!guides.length) return null;
    const boxes = guides.map((g) => g.getBBox());
    const x0 = Math.min(...boxes.map((b) => b.x));
    const y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.width));
    const y1 = Math.max(...boxes.map((b) => b.y + b.height));
    const { x, y, w, h } = key.box;
    const room = dy > 0 ? y1 - (y + h) : dy < 0 ? y - y0 : dx > 0 ? x1 - (x + w) : x - x0;
    // Too little room means the track was mis-measured (or the part already sits at the end).
    return room > this.unit * 0.6 ? room : null;
  }

  /** Long or large parts sound low, like real strings, bars and pipes. Equal parts go left to right. */
  private pitchedKeys(voice: Voice, boxes: Piece[]): Key[] {
    const length = (b: DOMRect) => Math.max(b.width, b.height);
    const lengths = boxes.map((b) => length(b.box));
    const longest = Math.max(...lengths);
    const varied = longest > 0 && (longest - Math.min(...lengths)) / longest > 0.25;
    const xs = boxes.map((b) => b.box.x + b.box.width / 2);
    const ys = boxes.map((b) => b.box.y + b.box.height / 2);
    const wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
    // Strings of one length but different weight: the thick ones are the low ones. Only a guess for
    // made-up instruments; a real one (Gemini gave its tuning) follows its layout instead, since a
    // drawing's string widths are too noisy (a guitar facing you runs low E to high E, left to right).
    const girth = (b: DOMRect) => Math.min(b.width, b.height);
    const girths = boxes.map((b) => girth(b.box));
    const thickest = Math.max(...girths);
    const weighted =
      !varied && !voice.tuning?.length && thickest > 0 && (thickest - Math.min(...girths)) / thickest > 0.3;
    const sorted = [...boxes].sort((a, b) =>
      varied
        ? length(b.box) - length(a.box)
        : weighted
          ? girth(b.box) - girth(a.box)
          : wide
            ? a.box.x + a.box.width / 2 - (b.box.x + b.box.width / 2)
            : b.box.y + b.box.height / 2 - (a.box.y + a.box.height / 2),
    );
    const notes = tuned(voice.tuning, sorted.length) ?? scaleNotes(sorted.length);
    return sorted.map(({ el, els, box }, i) => ({
      el,
      els,
      part: voice.part,
      kind: "pitched",
      midi: notes[i],
      rate: 1,
      cx: box.x + box.width / 2,
      cy: box.y + box.height / 2,
      top: box.y,
      box: { x: box.x, y: box.y, w: box.width, h: box.height },
    }));
  }

  private hitKeys(voice: Voice, boxes: Piece[]): Key[] {
    const area = (b: DOMRect) => Math.max(1, b.width * b.height);
    const mid = median(boxes.map((b) => area(b.box)));
    // A second note-making part of a real instrument (a piano's black keys) keeps its own notes,
    // left to right, even though the tune is carried by another part.
    const notes = voice.timbre && !DRUMS.includes(voice.timbre) ? tuned(voice.tuning, boxes.length) : null;
    if (notes) boxes.sort((a, b) => a.box.x + a.box.width / 2 - (b.box.x + b.box.width / 2));
    else boxes.sort((a, b) => area(b.box) - area(a.box));
    return boxes
      .map(({ el, els, box }, i) => ({
        el,
        els,
        part: voice.part,
        kind: "hit",
        midi: notes ? notes[i] : 60,
        rate: Math.min(1.3, Math.max(0.78, (mid / area(box)) ** 0.15)),
        cx: box.x + box.width / 2,
        cy: box.y + box.height / 2,
        top: box.y,
        box: { x: box.x, y: box.y, w: box.width, h: box.height },
      }));
  }

  keyOf(target: Element | null): Key | undefined {
    const g = target?.closest?.("g[data-key]");
    return g ? this.byEl.get(g) : undefined;
  }

  firstKey(part: string): Key | undefined {
    const keys = this.voices.get(part)?.keys;
    return keys?.[Math.floor(keys.length / 2)];
  }

  /** Fetch the knock of every material the object is made of. A material whose sound fails gets the stand-in. */
  async loadTaps(): Promise<void> {
    const materials = new Map([...this.tapEls.values()].map((t) => [t.knock, t.material]));
    await Promise.all(
      [...materials].map(async ([knock, material]) => {
        // A knock that comes out wrong for its material (a dull thud for glass) is asked for
        // again; if none is right the nearest is used, which still beats the stand-in.
        const buffer = await this.checked(knock, 0.5, KNOCK_RANGE[material], true);
        if (!buffer) return;
        this.knocks.set(knock, buffer);
        this.loaded++;
      }),
    );
  }

  /** The names of the parts that play, in the order they were chosen: what a level can be set for. */
  get parts(): string[] {
    return [...this.voices.keys()];
  }

  /**
   * Everything on the object that can be struck, in a fixed order: its keys, then the parts
   * that only knock. A note played in by hand remembers its spot by its place in this list.
   */
  get spots(): (Key | SVGGElement)[] {
    const keys = new Set<Key>();
    for (const running of this.voices.values()) for (const key of running.keys) keys.add(key);
    return [...keys, ...this.tapEls.keys()];
  }

  /** What a spot is, for writing a played-in note down: its note, and how low or high it sounds among the others. */
  spotInfo(spot: number): { midi: number; register: "low" | "mid" | "high" } | undefined {
    const at = this.spots[spot];
    if (!at) return undefined;
    const third = (rank: number, of: number): "low" | "mid" | "high" => (of <= 1 ? "mid" : rank / (of - 1) < 0.34 ? "low" : rank / (of - 1) > 0.66 ? "high" : "mid");
    if (at instanceof SVGGElement) {
      const rate = this.tapEls.get(at)?.rate ?? 1;
      return { midi: 60, register: rate < 0.95 ? "low" : rate > 1.25 ? "high" : "mid" };
    }
    if (at.kind === "pitched") {
      const order = [...this.melody].sort((a, b) => a.midi - b.midi);
      return { midi: at.midi, register: third(order.indexOf(at), order.length) };
    }
    const order = [...this.beats].sort((a, b) => a.rate - b.rate);
    return { midi: at.midi, register: third(Math.max(0, order.indexOf(at)), order.length) };
  }

  /** Show a spot being played by the band: a key lights, a knocked part flinches. */
  showSpot(spot: number) {
    const at = this.spots[spot];
    if (!at) return;
    if (at instanceof SVGGElement) this.flinch(at);
    else this.show(at);
  }

  private flinch(el: SVGGElement) {
    el.animate([{ transform: "scale(1)" }, { transform: "scale(0.97)", offset: 0.25 }, { transform: "scale(1)" }], {
      duration: 180,
      easing: "ease-out",
    });
  }

  /** The struck part under the pointer that is not a key, if any. */
  private tapOf(target: Element | null): SVGGElement | undefined {
    const g = target?.closest?.("g[data-tap]") as SVGGElement | null;
    return g && this.tapEls.has(g) ? g : undefined;
  }

  /** Strike a part that is not a key: the knock of its material, and a small flinch. */
  private tap(el: SVGGElement) {
    const made = this.tapEls.get(el);
    if (!made) return;
    const knock = this.knocks.get(made.knock);
    if (knock) this.engine.sample(knock, made.rate * (0.97 + Math.random() * 0.06), 0.8 * this.vol());
    else this.engine.thump(1 / made.rate, 0.5 * this.vol());
    this.flinch(el);
    this.onPlayed?.(this.spots.indexOf(el));
  }

  /** Fetch the real sound for a part. Resolves false if it could not be made. */
  async loadSound(part: string): Promise<boolean> {
    const running = this.voices.get(part);
    if (!running) return false;
    const { voice } = running;
    if (voice.timbre) return this.loadReal(running);
    try {
      const buffer = this.engine.tidy(
        await this.engine.load(`/api/sound?t=${encodeURIComponent(voice.sound)}&s=${voice.seconds}`),
      );
      running.buffer = buffer;
      this.loaded++;
      if (voice.kind === "pitched") {
        running.loop = this.engine.makeLoop(buffer);
        const centre = mtof(median(running.keys.map((k) => k.midi)));
        const heard = samplePitch(buffer);
        running.base = heard ?? centre;
        running.shift = heard ? Math.round(Math.log2(heard / centre)) : 0;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * A real instrument is played from recordings of the real thing, not from a built-in model:
   * a model of a piano or a guitar is recognisable but sounds synthetic. A drum gets one
   * recording of its hit. A note-making part gets three single notes, low, middle and high;
   * each is measured for the pitch it came out at, since the generator cannot be told a note.
   * Until they arrive, or if they cannot be made, the built-in model plays instead.
   */
  private async loadReal(running: Running): Promise<boolean> {
    const { voice } = running;
    const timbre = voice.timbre;
    if (!timbre) return false;
    try {
      const drum = DRUM_SOUND[timbre];
      if (drum) {
        // A drum that does not come out sounding like itself keeps its built-in model.
        const buffer = await this.checked(drum[0], drum[1], DRUM_RANGE[timbre]);
        if (!buffer) return false;
        running.buffer = buffer;
        return true;
      }
      const held = HELD.includes(timbre);
      // The instrument is named outright and a musical note asked for. Describing only the
      // action ("a piano hammer strike") has come back as the noise of a hammer, not a note.
      const on = this.object && !/object in the photo/.test(this.object) ? `${this.object} (${PLAYED[timbre] ?? timbre})` : `an instrument: ${voice.sound.replace(/[.\s]+$/, "")}`;
      const made = await Promise.all(
        (Object.keys(REGISTER) as (keyof typeof REGISTER)[]).map(async (register) => {
          const text = `A single ${register}-pitched musical note played on ${on}, one note only, ${held ? "held steady" : "left to ring"}. Clean studio recording of the instrument, dry, no reverb, no other sounds.`;
          const [low, high] = REGISTER[register];
          // A note has to be a note, and roughly where it was asked for: up to three attempts.
          for (let take = 0; take < 3; take++) {
            try {
              const buffer = this.engine.tidy(
                await this.engine.load(`/api/sound?t=${encodeURIComponent(text.slice(0, 440))}&s=2${take ? `&n=${take}` : ""}`),
              );
              const hz = samplePitch(buffer);
              if (hz && hz >= low && hz <= high) return { buffer, hz, loop: held ? this.engine.makeLoop(buffer) : null };
            } catch {
              // try again
            }
          }
          return null;
        }),
      );
      const zones = made.filter((z): z is NonNullable<typeof z> => z !== null);
      if (zones.length === 0) return false;
      running.zones = zones;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Fetch a sound and check it is the kind of sound that was asked for. A wrong one is asked
   * for again, up to three attempts. Returns null if none was right, unless `settle` is set,
   * in which case the attempt that came closest is used.
   */
  private async checked(text: string, seconds: number, range: [number, number] | undefined, settle = false): Promise<AudioBuffer | null> {
    let nearest: { buffer: AudioBuffer; off: number } | null = null;
    for (let take = 0; take < 3; take++) {
      let buffer: AudioBuffer;
      try {
        buffer = this.engine.tidy(
          await this.engine.load(`/api/sound?t=${encodeURIComponent(text.slice(0, 440))}&s=${seconds}${take ? `&n=${take}` : ""}`),
        );
      } catch {
        continue;
      }
      if (!range) return buffer;
      const hz = centre(buffer);
      if (hz >= range[0] && hz <= range[1]) return buffer;
      // How far outside, in octaves.
      const off = Math.abs(Math.log2(hz / (hz < range[0] ? range[0] : range[1])));
      if (!nearest || off < nearest.off) nearest = { buffer, off };
    }
    return settle ? (nearest?.buffer ?? null) : null;
  }

  /** Whether a real instrument's part has its recordings yet. Without them its built-in model plays. */
  private recorded(running: Running): boolean {
    return !!(running.zones?.length || (running.buffer && running.voice.timbre));
  }

  /** The recording to play a note from, and how much faster or slower, for a real instrument's note-making part. */
  private zoneFor(running: Running, note: number) {
    const hz = mtof(note);
    const zones = running.zones;
    if (!zones?.length) return null;
    let best = zones[0];
    for (const zone of zones) if (Math.abs(Math.log2(hz / zone.hz)) < Math.abs(Math.log2(hz / best.hz))) best = zone;
    // Always the true pitch, however far that is from the recording. A real instrument's notes
    // must come out in order: folding a far note back by an octave (as is done for an everyday
    // object's one sound) made a keyboard climb, drop an octave, and climb again.
    return { buffer: best.buffer, rate: hz / best.hz, loop: best.loop };
  }

  /**
   * The photo of the object goes inside the drawing, under the highlights,
   * so a lit part always shows on top of it.
   */
  setPhoto(href: string, svg: SVGSVGElement) {
    const view = svg.viewBox.baseVal;
    const image = document.createElementNS(NS, "image");
    image.setAttribute("href", href);
    image.setAttribute("x", String(view.x));
    image.setAttribute("y", String(view.y));
    image.setAttribute("width", String(view.width));
    image.setAttribute("height", String(view.height));
    image.setAttribute("preserveAspectRatio", "none");
    image.setAttribute("class", "photo");
    image.style.opacity = "0";
    svg.insertBefore(image, this.overlay);
    this.photo = image;
  }

  /** How much of the photo shows, 0 to 1. */
  glow(amount: number) {
    if (this.photo) this.photo.style.opacity = String(amount);
  }

  /** A yellow copy of the key's shapes, drawn above everything else. */
  private copyOf(key: Key, cls: string): SVGGElement {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", cls);
    for (const el of key.els) {
      for (const path of el.querySelectorAll("path")) g.append(path.cloneNode() as SVGPathElement);
    }
    return g;
  }

  private light(key: Key) {
    if (this.lit.has(key)) return;
    const copy = this.copyOf(key, "lit");
    this.lights.append(copy);
    this.lit.set(key, copy);
    for (const el of key.els) el.setAttribute("data-on", "");
  }

  private unlight(key: Key) {
    this.lit.get(key)?.remove();
    this.lit.delete(key);
    for (const el of key.els) el.removeAttribute("data-on");
  }

  /** The note a percussion part of a real instrument plays: big drums low, small ones high. */
  private drumNote(key: Key) {
    return Math.round(47 + 12 * Math.log2(key.rate));
  }

  /** The note a part of a real instrument plays when it is struck by itself. */
  private ownNote(key: Key, timbre: Timbre) {
    return key.kind === "pitched" || !DRUMS.includes(timbre) ? key.midi : this.drumNote(key);
  }

  /**
   * How much faster or slower to play a generated sound for a note. Stretching a sound effect
   * over octaves makes it unrecognisable, so the note is folded to within a fifth or so of the
   * sound's own pitch: the tune keeps its notes and the object keeps its voice.
   */
  private rateFor(running: Running, note: number) {
    let rate = mtof(note + 12 * running.shift) / running.base;
    while (rate < 0.7) rate *= 2;
    while (rate > 1.42) rate /= 2;
    return rate;
  }

  private sound(key: Key, midi?: number, held = false): { running: Running; note: number } | null {
    const running = this.voices.get(key.part);
    if (!running) return null;
    this.engine.wake();
    const note = midi ?? key.midi;
    const timbre = running.voice.timbre;
    const now = this.engine.ctx.currentTime;
    if (timbre && this.recorded(running)) {
      // A real instrument, from its recordings: a drum's own hit, or the note nearest in pitch.
      const zone = this.zoneFor(running, note);
      if (zone) this.engine.sample(zone.buffer, zone.rate, 0.9 * this.vol(key.part));
      else if (running.buffer) this.engine.sample(running.buffer, key.kind === "hit" ? key.rate : 1, 0.9 * this.vol(key.part));
    } else if (timbre) {
      // A held wind or bowed note is one long note, started by `press`, not a short one first.
      if (!(held && this.synth.sustains(timbre))) {
        this.synth.play(timbre, midi ?? this.ownNote(key, timbre), now);
      }
    } else if (key.kind === "pitched") {
      if (running.buffer) this.engine.sample(running.buffer, this.rateFor(running, note), 0.9 * this.vol(key.part));
      else this.engine.pluck(note, 0.5 * this.vol(key.part));
    } else if (running.buffer) {
      this.engine.sample(running.buffer, key.rate * (0.97 + Math.random() * 0.06), 0.9 * this.vol(key.part));
    } else this.engine.thump(1 / key.rate, 0.6 * this.vol(key.part));
    this.mark(key, key.kind === "pitched" || (timbre && !DRUMS.includes(timbre) && key.midi !== 60) ? noteName(midi ?? key.midi) : key.part);
    return { running, note };
  }

  /**
   * Show a part being played without sounding it: light, shake, ring and label.
   * The band's playback uses this, since its own synth already makes the sound.
   */
  show(key: Key, label?: string, ms = 200) {
    this.mark(key, label ?? (key.kind === "pitched" ? noteName(key.midi) : key.part));
    this.light(key);
    clearTimeout(this.off.get(key.el));
    this.off.set(
      key.el,
      setTimeout(() => {
        if (!this.held.has(key)) this.unlight(key);
      }, ms),
    );
  }

  /** A short hit: sound, light up, and go dark again after `ms`. */
  strike(key: Key, midi?: number, ms = 240) {
    if (!this.sound(key, midi)) return;
    this.light(key);
    clearTimeout(this.off.get(key.el));
    this.off.set(
      key.el,
      setTimeout(() => {
        if (!this.held.has(key)) this.unlight(key);
      }, ms),
    );
  }

  /** Key down. Stays lit, and a melody key keeps sounding if it is held. */
  press(key: Key) {
    if (this.held.has(key)) return;
    const made = this.sound(key, undefined, true);
    if (!made) return;
    clearTimeout(this.off.get(key.el));
    this.light(key);
    const entry: { timer: ReturnType<typeof setTimeout>; stop?: () => void; at: number } = {
      at: performance.now(),
      timer: setTimeout(() => {
        if (key.kind !== "pitched") return;
        const { running, note } = made;
        // Strings, keys and bars ring out by themselves; there is nothing to hold.
        if (running.voice.timbre) {
          // A recorded wind or bowed note carries on for as long as the key is down.
          const zone = this.zoneFor(running, note);
          if (zone?.loop) entry.stop = this.engine.hold(zone.loop, zone.rate, 0.5 * this.vol(key.part));
          return;
        }
        entry.stop = running.loop
          ? this.engine.hold(running.loop, this.rateFor(running, note), 0.5 * this.vol(key.part))
          : this.engine.drone(note, 0.25 * this.vol(key.part));
      }, 180),
    };
    const timbre = made.running.voice.timbre;
    if (timbre && !this.recorded(made.running) && key.kind === "pitched" && this.synth.sustains(timbre)) entry.stop = this.synth.hold(timbre, made.note);
    this.held.set(key, entry);
    this.onPlayed?.(this.spots.indexOf(key));
  }

  /** Key up. */
  release(key: Key) {
    const entry = this.held.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.stop?.();
    this.held.delete(key);
    // A quick tap still shows: the light stays on for a moment after a very short press.
    const shown = performance.now() - entry.at;
    if (shown >= 200) this.unlight(key);
    else {
      clearTimeout(this.off.get(key.el));
      this.off.set(
        key.el,
        setTimeout(() => {
          if (!this.held.has(key)) this.unlight(key);
        }, 200 - shown),
      );
    }
  }

  releaseAll() {
    for (const key of [...this.held.keys()]) this.release(key);
  }

  /**
   * Play by pointer: press a part, hold it, or sweep across several.
   * `onUser` hears about every part the person plays.
   */
  listen(svg: SVGSVGElement, onUser?: (key: Key) => void, canPlay: () => boolean = () => true) {
    let active = false;
    let down: Key | null = null;
    // Every piece that makes the same sound lights together (a drum's head, shell and rim).
    let hovered: Key | null = null;
    const mark = (key: Key | null, on: boolean) => {
      for (const el of key?.els ?? []) el.classList.toggle("hovered", on);
    };
    const highlight = (event: PointerEvent) => {
      const next = this.keyOf(event.target as Element) ?? null;
      if (next === hovered) return;
      mark(hovered, false);
      hovered = next;
      mark(hovered, true);
    };
    const clearHighlight = () => {
      mark(hovered, false);
      hovered = null;
    };
    svg.addEventListener("pointermove", highlight);
    svg.addEventListener("pointerleave", clearHighlight);
    // The part last knocked on, so dragging across one part knocks it once.
    let knocked: SVGGElement | null = null;
    const go = (target: Element | null) => {
      const key = this.keyOf(target) ?? null;
      const struck = key ? null : (this.tapOf(target) ?? null);
      if (struck !== knocked) {
        knocked = struck;
        if (struck) this.tap(struck);
      }
      if (key === down) return;
      if (down) this.release(down);
      down = key;
      if (key) {
        this.press(key);
        onUser?.(key);
      }
    };
    const end = () => {
      active = false;
      knocked = null;
      if (down) this.release(down);
      down = null;
    };
    svg.addEventListener("pointerdown", (e) => {
      if (!canPlay()) return;
      active = true;
      go(e.target as Element);
    });
    svg.addEventListener("pointermove", (e) => {
      if (active && canPlay()) go(document.elementFromPoint(e.clientX, e.clientY));
    });
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointerleave", end);
    svg.addEventListener("pointercancel", end);
  }

  /**
   * Which part of the object plays a note of the band's song.
   * Drums go by register: low voices to the biggest (lowest) parts, high ones to the smallest.
   * Melody and harmony go to the nearest pitched part.
   */
  keyFor(role: Role, pitch: number): Key | undefined {
    if (role === "rhythm") {
      // A drum kit plays a kick on its kick and a hat on its hat.
      const wanted = DRUM_TIMBRE[DRUM_VOICES[pitch]?.id ?? ""];
      if (wanted) {
        for (const running of this.voices.values()) {
          if (running.voice.timbre === wanted) return running.keys[Math.floor(running.keys.length / 2)];
        }
      }
      const pool = this.beats.length
        ? [...this.beats].sort((a, b) => a.rate - b.rate)
        : [...this.melody].sort((a, b) => a.midi - b.midi);
      if (!pool.length) return undefined;
      const register = DRUM_VOICES[pitch]?.register ?? "mid";
      return pool[register === "low" ? 0 : register === "high" ? pool.length - 1 : Math.floor(pool.length / 2)];
    }
    return this.melody.length ? this.nearest(pitch) : this.beats[pitch % Math.max(1, this.beats.length)];
  }

  /**
   * Play a note of the band's song with this object's own sound, at an exact time.
   * Returns false when that sound has not arrived yet, so the caller can fall back to a synth.
   */
  playAt(role: Role, pitch: number, when: number, vel = 1, length?: number, spot?: number): boolean {
    // A note that was played in by hand goes back to the very spot that was struck.
    const struck = spot === undefined ? undefined : this.spots[spot];
    if (struck instanceof SVGGElement) {
      const made = this.tapEls.get(struck);
      const knock = made && this.knocks.get(made.knock);
      if (!made || !knock) return false;
      this.engine.sampleAt(knock, made.rate, 0.8 * this.vol() * Math.min(1, Math.max(0.2, vel)), when);
      return true;
    }
    if (role === "rhythm" && !struck) {
      // An everyday object plays a beat on a drum kit made of its own sounds.
      const drum = this.drumFor(pitch);
      if (drum) {
        const kit = KIT[DRUM_VOICES[pitch]?.id ?? ""];
        const gain = 0.9 * this.vol(drum.part) * (kit?.gain ?? 1) * Math.min(1, Math.max(0.2, vel));
        this.engine.sampleAt(drum.buffer, drum.rate, gain, when, kit?.ring ?? (DRUM_VOICES[pitch]?.register === "high" ? 0.25 : undefined));
        return true;
      }
    }
    const key = struck ?? this.keyFor(role, pitch);
    const running = key && this.voices.get(key.part);
    if (!key || !running) return false;
    if (role === "rhythm" && !struck) {
      // An object has fewer sounds than a beat has drums, so several drums share a part. When
      // they fall on the same moment the part is struck once, not stacked into one loud hit.
      const last = this.struckAt.get(key.part);
      if (last !== undefined && Math.abs(when - last) < 0.03) return true;
      this.struckAt.set(key.part, when);
    }
    const timbre = running.voice.timbre;
    if (timbre && !this.recorded(running)) {
      // A real instrument whose recordings have not arrived: its built-in model, at the true pitch.
      const note = role !== "rhythm" && key.kind === "pitched" ? pitch : this.ownNote(key, timbre);
      this.synth.play(timbre, note, when, vel, length);
      return true;
    }
    const level = 0.9 * this.vol(key.part) * Math.min(1, Math.max(0.2, vel));
    if (timbre && running.zones?.length) {
      // A real instrument's note, from the recording nearest in pitch.
      const zone = this.zoneFor(running, role !== "rhythm" && key.kind === "pitched" && !struck ? pitch : key.midi);
      if (!zone) return false;
      this.engine.sampleAt(zone.buffer, zone.rate, level, when);
      return true;
    }
    if (!running.buffer) return false;
    if (timbre) {
      // A real drum: its own recorded hit, struck as hard as that drum of the beat calls for.
      const kit = role === "rhythm" && !struck ? KIT[DRUM_VOICES[pitch]?.id ?? ""] : undefined;
      this.engine.sampleAt(running.buffer, key.kind === "hit" ? key.rate : 1, level * (kit?.gain ?? 1), when, kit?.ring);
      return true;
    }
    let rate: number;
    if (struck && key.kind === "pitched") rate = this.rateFor(running, key.midi);
    else if (role === "rhythm") {
      const register = DRUM_VOICES[pitch]?.register ?? "mid";
      // A pitched part standing in for a drum: low, middle and high versions of its one sound.
      rate = key.kind === "hit" ? key.rate : register === "low" ? 0.7 : register === "high" ? 1.4 : 1;
    } else if (key.kind === "pitched") rate = this.rateFor(running, pitch);
    else rate = key.rate;
    // Hats, shakers and cymbals come thick and fast and all land on the object's brightest
    // part: played at full strength that is a metallic rattle, so they sit well under the rest.
    const under = role === "rhythm" && DRUM_VOICES[pitch]?.register === "high" ? 0.45 : 1;
    this.engine.sampleAt(running.buffer, rate, 0.9 * under * this.vol(key.part) * Math.min(1, Math.max(0.2, vel)), when);
    return true;
  }

  /** How many separate sounds the object has: its percussion parts, plus one for its melody part. */
  get sounds(): number {
    return this.beats.length + (this.melody.length ? 1 : 0);
  }

  /** Move a tune by whole octaves so it sits on this instrument's keys. */
  fit(tune: Tune): number {
    const pitches = tune.notes.map((n) => n[0]).filter((n): n is number => n !== null);
    if (pitches.length === 0 || this.melody.length === 0) return 0;
    return 12 * Math.round((median(this.melody.map((k) => k.midi)) - median(pitches)) / 12);
  }

  /** The melody key closest to a note. */
  nearest(midi: number): Key | undefined {
    let best = this.melody[0];
    for (const key of this.melody) {
      if (Math.abs(key.midi - midi) < Math.abs(best.midi - midi)) best = key;
    }
    return best;
  }

  /** Play one note of a tune on the nearest key, at its exact pitch. */
  playNote(midi: number, ms?: number) {
    const key = this.nearest(midi);
    if (key) this.strike(key, midi, ms);
  }

  /** Mark the note to press next, for follow-along. Every piece that plays it lights. Pass nothing to clear. */
  point(key?: Key) {
    for (const g of this.next) g.remove();
    this.next = [];
    if (!key) return;
    for (const k of this.melody) {
      if (k.midi !== key.midi) continue;
      const copy = this.copyOf(k, "next");
      this.lights.append(copy);
      this.next.push(copy);
      for (const el of k.els) el.setAttribute("data-next", "");
    }
    for (const k of this.melody) {
      if (k.midi !== key.midi) for (const el of k.els) el.removeAttribute("data-next");
    }
  }
}
