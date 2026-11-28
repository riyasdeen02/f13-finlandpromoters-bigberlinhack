"use client";
import type { Engine } from "./engine";
import { mtof, scaleNotes } from "./notes";
import { samplePitch } from "./pitch";
import type { Design, Tune, Voice } from "./types";

/** One playable piece of the drawing. */
export interface Key {
  el: SVGGElement;
  part: string;
  kind: Voice["kind"];
  /** Note for pitched keys. */
  midi: number;
  /** Speed for percussion: big parts sound lower. */
  rate: number;
}

interface Running {
  voice: Voice;
  keys: Key[];
  buffer?: AudioBuffer;
  /** Pitch of the recorded sound, when it has a clear one. */
  base: number;
  /** Octaves to move so the keys sit near the recording's own pitch. */
  shift: number;
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** A drawing wired up as an instrument. */
export class Instrument {
  private voices = new Map<string, Running>();
  private off = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  private byEl = new Map<Element, Key>();
  melody: Key[] = [];
  beats: Key[] = [];

  constructor(
    private engine: Engine,
    svg: SVGSVGElement,
    design: Design,
  ) {
    for (const voice of design.voices) {
      const els = [...svg.querySelectorAll<SVGGElement>("g[data-part]")].filter(
        (el) => el.dataset.part === voice.part,
      );
      if (els.length === 0) continue;
      const boxes = els.map((el) => ({ el, box: el.getBBox() }));
      const keys =
        voice.kind === "pitched" ? this.pitchedKeys(voice, boxes) : this.hitKeys(voice, boxes);
      for (const key of keys) {
        key.el.dataset.key = key.kind;
        this.byEl.set(key.el, key);
      }
      const centre = median(keys.map((k) => k.midi));
      this.voices.set(voice.part, { voice, keys, base: mtof(centre), shift: 0 });
      if (voice.kind === "pitched") this.melody = keys;
      else this.beats.push(keys[0]);
    }
  }

  /** Long or large parts sound low, like real strings, bars and pipes. Equal parts go left to right. */
  private pitchedKeys(voice: Voice, boxes: { el: SVGGElement; box: DOMRect }[]): Key[] {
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
    return sorted.map(({ el }, i) => ({ el, part: voice.part, kind: "pitched", midi: notes[i], rate: 1 }));
  }

  private hitKeys(voice: Voice, boxes: { el: SVGGElement; box: DOMRect }[]): Key[] {
    const area = (b: DOMRect) => Math.max(1, b.width * b.height);
    const mid = median(boxes.map((b) => area(b.box)));
    return boxes
      .sort((a, b) => area(b.box) - area(a.box))
      .map(({ el, box }) => ({
        el,
        part: voice.part,
        kind: "hit",
        midi: 60,
        rate: Math.min(1.3, Math.max(0.78, (mid / area(box)) ** 0.15)),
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
      const buffer = await this.engine.load(
        `/api/sound?t=${encodeURIComponent(voice.sound)}&s=${voice.seconds}`,
      );
      running.buffer = buffer;
      if (voice.kind === "pitched") {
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

  /** Make a key sound and light up. `midi` overrides the key's own note. */
  strike(key: Key, midi?: number) {
    const running = this.voices.get(key.part);
    if (!running) return;
    this.engine.wake();
    if (key.kind === "pitched") {
      const note = midi ?? key.midi;
      if (running.buffer) {
        this.engine.sample(running.buffer, mtof(note + 12 * running.shift) / running.base, 0.9);
      } else this.engine.pluck(note);
    } else if (running.buffer) {
      this.engine.sample(running.buffer, key.rate * (0.97 + Math.random() * 0.06), 0.9);
    } else this.engine.thump(1 / key.rate);

    key.el.setAttribute("data-on", "");
    clearTimeout(this.off.get(key.el));
    this.off.set(
      key.el,
      setTimeout(() => key.el.removeAttribute("data-on"), 130),
    );
  }

  /** Move a tune by whole octaves so it sits on this instrument's keys. */
  fit(tune: Tune): number {
    const pitches = tune.notes.map((n) => n[0]).filter((n): n is number => n !== null);
    if (pitches.length === 0 || this.melody.length === 0) return 0;
    return 12 * Math.round((median(this.melody.map((k) => k.midi)) - median(pitches)) / 12);
  }

  /** Play one note of a tune on the nearest key, at its exact pitch. */
  playNote(midi: number) {
    let best = this.melody[0];
    for (const key of this.melody) {
      if (Math.abs(key.midi - midi) < Math.abs(best.midi - midi)) best = key;
    }
    if (best) this.strike(best, midi);
  }
}
