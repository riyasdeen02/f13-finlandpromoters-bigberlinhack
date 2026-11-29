import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { draw } from "@/lib/espresso/server";
import { countParts, designFor, materialsFor, roleFor, type Designed } from "@/lib/music/design.server";
import type { Design } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
import { soundsAvailable } from "@/lib/sound/server";

export interface Made {
  svg: string;
  photo?: string;
  design: Design;
}

/** How many drawings to ask for. The same words can come back rich or poor in parts. */
const TRIES = 5;

/** Instruments played on their strings. Their drawings must have the strings as separate parts. */
const STRINGED =
  /\b(guitar|violin|viola|cello|double bass|bass guitar|ukulele|banjo|mandolin|harp|lute|sitar|zither|lyre|koto|balalaika|bouzouki|dulcimer|fiddle)\b/i;
const STRING_PART = /\bstrings?\b/i;
const FRET_PART = /\bfrets?\b/i;
const PINS = path.join(process.cwd(), "data", "instruments");
const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * How good a drawing is as an instrument. Gemini's own rating counts most: it knows a guitar is
 * played on its strings, not its frets. After that, how many separate pieces the melody part
 * has (a harp drawn as one "strings" shape cannot play a tune) and how many other parts play.
 */
export function score(design: Designed, counts: Map<string, number>, object = ""): number {
  const melody = design.voices.find((v) => v.kind === "pitched");
  const keys = melody ? (counts.get(melody.part) ?? 0) : 0;
  const hits = design.voices.filter((v) => v.kind === "hit").length;
  let points = (design.quality ?? 3) * 10 + Math.min(keys, 16) * 2 + hits * 2 - (keys <= 1 ? 12 : 0);
  // Gemini's rating is not enough on its own: it has rated a guitar played on its frets 5 of 5.
  // Frets are never what you play, and when the strings are drawn they must be the melody.
  const hasStrings = [...counts.keys()].some((name) => STRING_PART.test(name));
  if (melody && FRET_PART.test(melody.part)) points -= 40;
  if (hasStrings && !(melody && STRING_PART.test(melody.part))) points -= 40;
  // A string instrument drawn without its strings loses to any drawing of it that has them.
  if (STRINGED.test(object) && !hasStrings) points -= 30;
  return points;
}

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

/** A drawing's shapes, whatever its parts are called. Two drawings with the same shapes share a photo. */
const shapes = (svg: string) => hashOf([...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));

/**
 * A photo for a saved drawing that has none of its own. Espresso's photo lies exactly over the
 * drawing it came back with and over no other, and the same words can come back as a different
 * picture. So the photo is kept only when its drawing has the very shapes of this one; a photo
 * of some other drawing would not line up, and none is shown instead.
 */
async function photoFor(name: string, svg: string): Promise<string | undefined> {
  const file = `${shapes(svg)}.txt`;
  const kept = (await cacheRead("photo-by-shape", file))?.toString();
  if (kept) return kept;
  const drawn = await draw({ request: name, photo: true }).catch(() => null);
  if (!drawn?.photo || shapes(drawn.svg) !== shapes(svg)) return undefined;
  await cacheWrite("photo-by-shape", file, drawn.photo.dataUrl);
  return drawn.photo.dataUrl;
}

/**
 * An instrument, with what it suits best in the band (carrying the tune, or keeping the beat)
 * and what the rest of it is made of, so every part of it sounds when struck.
 */
export async function makeInstrument(name: string, image?: string): Promise<Made> {
  const made = await build(name, image);
  if (made.design.voices.length === 0) return made;
  const object = name || "the object in the photo";
  const parts = countParts(made.svg);
  const [role, { taps, voices }] = await Promise.all([
    roleFor(object, made.design, parts),
    materialsFor(object, made.design, parts),
  ]);
  return { ...made, design: { ...made.design, voices, role, taps } };
}

async function build(name: string, image?: string): Promise<Made> {
  const samples = soundsAvailable();
  const key = `${hashOf(["v4", name.toLowerCase(), image ?? ""])}.json`;

  if (!image) {
    const pinned = await readFile(path.join(PINS, `${slug(name)}.json`), "utf8").catch(() => null);
    if (pinned) {
      const made = JSON.parse(pinned) as { svg: string; design: Designed };
      // Side instruments show their photo in place of the drawing, so it has to be a photo of
      // this drawing. (The JPEGs saved inside some of these files are damaged and are not used.)
      const photo = await photoFor(name, made.svg);
      return { svg: made.svg, photo, design: { ...made.design, samples } };
    }
  }
  const kept = await cacheRead("instrument", key);
  if (kept) {
    const made = JSON.parse(kept.toString()) as Made;
    return { ...made, design: { ...made.design, samples } };
  }

  // The shapes of a drawing come back the same each time; what varies is how its parts are
  // named and split, and that decides how well it plays. So one request also asks for the photo
  // (the slow part) and the others, side by side, only for the drawing. A photo of a real
  // object is drawn once: it is that exact thing.
  const tries = image ? 1 : TRIES;
  const drawings = await Promise.allSettled(
    Array.from({ length: tries }, (_, i) => draw({ request: drawRequest(name, image), image, photo: i === 0, fresh: i > 0 })),
  );
  const good = drawings.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
  if (good.length === 0) throw (drawings[0] as PromiseRejectedResult).reason;
  const withPhoto = good.find((d) => d.photo);

  let best: { made: Made; points: number } | null = null;
  for (const drawing of good) {
    const parts = countParts(drawing.svg);
    if (parts.length === 0) continue;
    const design = await designFor(name || "the object in the photo", parts);
    const points = score(design, new Map(parts.map((p) => [p.name, p.count])), name);
    if (!best || points > best.points) {
      // The photo lies over any drawing with the same shapes, whichever request it came with,
      // and over no other: a drawing with different shapes goes without.
      const photo = withPhoto && shapes(withPhoto.svg) === shapes(drawing.svg) ? withPhoto.photo?.dataUrl : drawing.photo?.dataUrl;
      best = { made: { svg: drawing.svg, photo, design: { ...design, samples } }, points };
    }
  }
  // No named parts in any drawing: hand back the first, and the page will say it cannot be played.
  const made = best?.made ?? { svg: good[0].svg, photo: good[0].photo?.dataUrl, design: { tagline: "", voices: [], samples } };

  await cacheWrite("instrument", key, JSON.stringify(made));
  return made;
}
