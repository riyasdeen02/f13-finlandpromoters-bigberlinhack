import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { draw } from "@/lib/espresso/server";
import { countParts, designFor, type Designed } from "@/lib/music/design.server";
import type { Design } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
import { soundsAvailable } from "@/lib/sound/server";

export interface Made {
  svg: string;
  photo?: string;
  design: Design;
}

/** Instruments played on their strings. Their drawings must have the strings as separate parts. */
const STRINGED =
  /\b(guitar|violin|viola|cello|double bass|bass guitar|ukulele|banjo|mandolin|harp|lute|sitar|zither|lyre|koto|balalaika|bouzouki|dulcimer|fiddle)\b/i;
const PINS = path.join(process.cwd(), "data", "instruments");
const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Turn a name (or a photo) into an instrument: the drawing, its photo, and which parts play.
 *
 * A known-good version saved in `data/instruments/` is used when there is one. Otherwise the
 * object is drawn several times and the most playable drawing is kept, then remembered, so the
 * same object is the same instrument from then on.
 */
/**
 * What to ask Espresso for. A string instrument is asked to draw every string as its own part,
 * since the strings are what people play and Espresso often leaves them out or merges them.
 */
function drawRequest(name: string, image?: string): string {
  if (!name || !STRINGED.test(name)) return name;
  const words = image ? name : `${name}, front view`;
  return `${words}, with each of its strings drawn as its own separate part`;
}

export async function makeInstrument(name: string, image?: string): Promise<Made> {
  const samples = soundsAvailable();
  const key = `${hashOf(["v4-single", name.toLowerCase(), image ?? ""])}.json`;

  if (!image) {
    const pinned = await readFile(path.join(PINS, `${slug(name)}.json`), "utf8").catch(() => null);
    if (pinned) {
      const made = JSON.parse(pinned) as { svg: string; design: Designed };
      const photo = (await cacheRead("instrument-photo", `${slug(name)}.txt`))?.toString();
      return { svg: made.svg, photo, design: { ...made.design, samples } };
    }
  }
  const kept = await cacheRead("instrument", key);
  if (kept) {
    const made = JSON.parse(kept.toString()) as Made;
    return { ...made, design: { ...made.design, samples } };
  }

  // One drawing, with its photo, then Gemini's design of its parts.
  const drawing = await draw({ request: drawRequest(name, image), image, photo: true });
  const parts = countParts(drawing.svg);
  // No named parts: hand the drawing back anyway, and the page will say it cannot be played.
  const design = parts.length
    ? await designFor(name || "the object in the photo", parts)
    : { tagline: "", voices: [] };
  const made: Made = { svg: drawing.svg, photo: drawing.photo?.dataUrl, design: { ...design, samples } };

  await cacheWrite("instrument", key, JSON.stringify(made));
  if (!image && made.photo) await cacheWrite("instrument-photo", `${slug(name)}.txt`, made.photo);
  return made;
}
