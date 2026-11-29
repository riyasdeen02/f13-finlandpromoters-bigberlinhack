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

/** How many drawings to ask for. The same words can come back rich or poor in parts. */
const TRIES = 5;
const PINS = path.join(process.cwd(), "data", "instruments");
const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * How good a drawing is as an instrument. Gemini's own rating counts most: it knows a guitar is
 * played on its strings, not its frets. After that, how many separate pieces the melody part
 * has (a harp drawn as one "strings" shape cannot play a tune) and how many other parts play.
 */
export function score(design: Designed, counts: Map<string, number>): number {
  const melody = design.voices.find((v) => v.kind === "pitched");
  const keys = melody ? (counts.get(melody.part) ?? 0) : 0;
  const hits = design.voices.filter((v) => v.kind === "hit").length;
  return (design.quality ?? 3) * 10 + Math.min(keys, 16) * 2 + hits * 2 - (keys <= 1 ? 12 : 0);
}

/**
 * Turn a name (or a photo) into an instrument: the drawing, its photo, and which parts play.
 *
 * A known-good version saved in `data/instruments/` is used when there is one. Otherwise the
 * object is drawn several times and the most playable drawing is kept, then remembered, so the
 * same object is the same instrument from then on.
 */
export async function makeInstrument(name: string, image?: string): Promise<Made> {
  const samples = soundsAvailable();
  const key = `${hashOf(["v2", name.toLowerCase(), image ?? ""])}.json`;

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

  // The shapes of a drawing come back the same each time; what varies is how its parts are
  // named and split, and that decides how well it plays. So one request also asks for the photo
  // (the slow part) and the others, side by side, only for the drawing. A photo of a real
  // object is drawn once: it is that exact thing.
  const tries = image ? 1 : TRIES;
  const drawings = await Promise.allSettled(
    Array.from({ length: tries }, (_, i) => draw({ request: name, image, photo: i === 0, fresh: i > 0 })),
  );
  const good = drawings.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
  if (good.length === 0) throw (drawings[0] as PromiseRejectedResult).reason;
  const pieces = (svg: string) => (svg.match(/data-component-id=/g) ?? []).length;
  const withPhoto = good.find((d) => d.photo);

  let best: { made: Made; points: number } | null = null;
  for (const drawing of good) {
    const parts = countParts(drawing.svg);
    if (parts.length === 0) continue;
    const design = await designFor(name || "the object in the photo", parts);
    const points = score(design, new Map(parts.map((p) => [p.name, p.count])));
    if (!best || points > best.points) {
      // The photo lies over any drawing with the same shapes, whichever request it came with.
      const photo = withPhoto && pieces(withPhoto.svg) === pieces(drawing.svg) ? withPhoto.photo?.dataUrl : drawing.photo?.dataUrl;
      best = { made: { svg: drawing.svg, photo, design: { ...design, samples } }, points };
    }
  }
  // No named parts in any drawing: hand back the first, and the page will say it cannot be played.
  const made = best?.made ?? { svg: good[0].svg, photo: good[0].photo?.dataUrl, design: { tagline: "", voices: [], samples } };

  await cacheWrite("instrument", key, JSON.stringify(made));
  if (!image && made.photo) await cacheWrite("instrument-photo", `${slug(name)}.txt`, made.photo);
  return made;
}
