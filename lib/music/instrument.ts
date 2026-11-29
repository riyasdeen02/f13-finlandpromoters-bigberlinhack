"use client";
import type { Engine } from "./engine";
import { mtof, noteName, scaleNotes } from "./notes";
import { samplePitch } from "./pitch";
import type { Design, Tune, Voice } from "./types";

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
}

export const MELODY_KEYS = "asdfghjkl;'";
export const BEAT_KEYS = "zxcvbnm";
const NS = "http://www.w3.org/2000/svg";
/** Squiggle colours: the page's palette tokens, with fallbacks for pages that lack them. */
const SQUIGGLE_COLOURS = [
  "var(--color-ember, #fb4903)",
  "var(--color-sunburst, #ffd731)",
  "var(--color-mint-pop, #55db9c)",
  "var(--color-electric-blue, #4da2ff)",
  "var(--color-voltage-violet, #5c4ade)",
];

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
}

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

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** A drawing wired up as an instrument. */
export class Instrument {
  private voices = new Map<string, Running>();
  private off = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  private byEl = new Map<Element, Key>();
  melody: Key[] = [];
  beats: Key[] = [];
  /** Which computer key plays which piece. */
  byLetter = new Map<string, Key>();
  private overlay: SVGGElement;
  private lights: SVGGElement;
  private photo: SVGImageElement | null = null;
  private lit = new Map<Key, SVGGElement>();
  private next: SVGGElement[] = [];
  private held = new Map<Key, { timer: ReturnType<typeof setTimeout>; stop?: () => void; at: number }>();
  private unit: number;
  private calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private engine: Engine,
    svg: SVGSVGElement,
    design: Design,
  ) {
    this.unit = (svg.viewBox.baseVal.width || 1000) / 100;
    this.overlay = document.createElementNS(NS, "g");
    this.overlay.setAttribute("class", "overlay");
    this.lights = document.createElementNS(NS, "g");
    this.overlay.append(this.lights);
    for (const voice of design.voices) {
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

    this.adopt(svg);

    // Home row plays the melody (spread evenly if there are more pieces than letters), bottom row the beats.
    const span = Math.min(MELODY_KEYS.length, this.melody.length);
    for (let i = 0; i < span; i++) {
      const index = span === 1 ? 0 : Math.round((i * (this.melody.length - 1)) / (span - 1));
      this.byLetter.set(MELODY_KEYS[i], this.melody[index]);
    }
    this.beats.slice(0, BEAT_KEYS.length).forEach((key, i) => this.byLetter.set(BEAT_KEYS[i], key));

    // Small letter badges on the drawing show which key plays what.
    for (const [letter, key] of this.byLetter) {
      const badge = document.createElementNS(NS, "g");
      badge.setAttribute("class", "badge");
      badge.setAttribute("transform", `translate(${key.cx} ${key.kind === "pitched" ? key.top - this.unit * 1.9 : key.cy})`);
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
   * Colourful wavy lines bursting out of a part as it sounds: each draws itself in, drifts
   * outward and fades. Capped so busy patterns (16th hats) never flood the drawing.
   */
  private squiggle(key: Key) {
    if (this.calm || this.overlay.querySelectorAll(".squiggle").length > 42) return;
    const u = this.unit;
    const count = 7;
    // Start just outside the played part, so the lines burst into the space around the object.
    let reach = u * 3;
    try {
      const box = key.el.getBBox();
      reach = Math.max(reach, Math.min(Math.max(box.width, box.height) / 2, u * 22) * 0.85);
    } catch {}
    const turn = Math.random() * 360;
    for (let i = 0; i < count; i++) {
      const angle = turn + (360 / count) * i + (Math.random() - 0.5) * 24;
      const length = u * (12 + Math.random() * 8);
      const amp = u * (1 + Math.random() * 0.7);
      const waves = 2 + Math.round(Math.random());
      // A sine wave along +x, rotated into place around the part's centre.
      let d = `M0 0`;
      for (let s = 1; s <= 24; s++) {
        const x = (length * s) / 24;
        d += ` L${x.toFixed(1)} ${(amp * Math.sin((Math.PI * 2 * waves * s) / 24)).toFixed(1)}`;
      }
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "squiggle");
      g.setAttribute("transform", `translate(${key.cx} ${key.cy}) rotate(${angle}) translate(${reach} 0)`);
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-width", String(u * 1.5));
      path.style.stroke = SQUIGGLE_COLOURS[(i + Math.floor(turn)) % SQUIGGLE_COLOURS.length];
      g.append(path);
      this.overlay.append(g);
      const total = path.getTotalLength();
      path.style.strokeDasharray = String(total);
      path.animate(
        [
          { strokeDashoffset: total, opacity: 1, transform: "translateX(0)" },
          { strokeDashoffset: 0, opacity: 1, offset: 0.35 },
          { strokeDashoffset: -total * 0.3, opacity: 1, offset: 0.7 },
          { strokeDashoffset: -total * 0.9, opacity: 0, transform: `translateX(${u * 8}px)` },
        ],
        { duration: 760 + Math.random() * 160, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
      ).onfinish = () => g.remove();
    }
  }

  private mark(key: Key, text: string) {
    if (this.calm) return;
    this.squiggle(key);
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
    for (const el of key.els) el.animate(
      [
        { transform: "scale(1.05)" },
        { transform: `translateX(${this.unit * 0.22}px)`, offset: 0.25 },
        { transform: `translateX(${-this.unit * 0.16}px)`, offset: 0.5 },
        { transform: `translateX(${this.unit * 0.08}px)`, offset: 0.75 },
        { transform: "none" },
      ],
      { duration: 460, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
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
    const sorted = [...boxes].sort((a, b) =>
      varied
        ? length(b.box) - length(a.box)
        : wide
          ? a.box.x + a.box.width / 2 - (b.box.x + b.box.width / 2)
          : b.box.y + b.box.height / 2 - (a.box.y + a.box.height / 2),
    );
    const notes = scaleNotes(sorted.length);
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
    }));
  }

  private hitKeys(voice: Voice, boxes: Piece[]): Key[] {
    const area = (b: DOMRect) => Math.max(1, b.width * b.height);
    const mid = median(boxes.map((b) => area(b.box)));
    return boxes
      .sort((a, b) => area(b.box) - area(a.box))
      .map(({ el, els, box }) => ({
        el,
        els,
        part: voice.part,
        kind: "hit",
        midi: 60,
        rate: Math.min(1.3, Math.max(0.78, (mid / area(box)) ** 0.15)),
        cx: box.x + box.width / 2,
        cy: box.y + box.height / 2,
        top: box.y,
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

  /** Fetch the real sound for a part. Resolves false if it could not be made. */
  async loadSound(part: string): Promise<boolean> {
    const running = this.voices.get(part);
    if (!running) return false;
    const { voice } = running;
    try {
      const buffer = this.engine.tidy(
        await this.engine.load(`/api/sound?t=${encodeURIComponent(voice.sound)}&s=${voice.seconds}`),
      );
      running.buffer = buffer;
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

  private sound(key: Key, midi?: number): { running: Running; note: number } | null {
    const running = this.voices.get(key.part);
    if (!running) return null;
    this.engine.wake();
    const note = midi ?? key.midi;
    if (key.kind === "pitched") {
      if (running.buffer) {
        this.engine.sample(running.buffer, mtof(note + 12 * running.shift) / running.base, 0.9);
      } else this.engine.pluck(note);
    } else if (running.buffer) {
      this.engine.sample(running.buffer, key.rate * (0.97 + Math.random() * 0.06), 0.9);
    } else this.engine.thump(1 / key.rate);
    this.mark(key, key.kind === "pitched" ? noteName(note) : key.part);
    return { running, note };
  }

  /**
   * Show a part being played without sounding it: light, squiggles, ring and label.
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
    const made = this.sound(key);
    if (!made) return;
    clearTimeout(this.off.get(key.el));
    this.light(key);
    const entry: { timer: ReturnType<typeof setTimeout>; stop?: () => void; at: number } = {
      at: performance.now(),
      timer: setTimeout(() => {
        if (key.kind !== "pitched") return;
        const { running, note } = made;
        entry.stop = running.loop
          ? this.engine.hold(running.loop, mtof(note + 12 * running.shift) / running.base)
          : this.engine.drone(note);
      }, 180),
    };
    this.held.set(key, entry);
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
    let hovered: SVGGElement | null = null;
    const highlight = (event: PointerEvent) => {
      const next = (event.target as Element).closest<SVGGElement>("g[data-key]");
      if (next === hovered) return;
      hovered?.classList.remove("hovered");
      hovered = next;
      hovered?.classList.add("hovered");
    };
    const clearHighlight = () => {
      hovered?.classList.remove("hovered");
      hovered = null;
    };
    svg.addEventListener("pointermove", highlight);
    svg.addEventListener("pointerleave", clearHighlight);
    const go = (target: Element | null) => {
      const key = this.keyOf(target) ?? null;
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
