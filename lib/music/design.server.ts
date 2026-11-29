import "server-only";
import { askJson } from "@/lib/gemini/server";
import type { PartCount, Voice } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
import { describePrompt, describedFrom } from "./describe";
import { motionPrompt, withMotions } from "./motion";

export interface Designed {
  tagline: string;
  voices: Voice[];
  /** 1 to 5: how well these parts let the object be played like the real thing. */
  quality?: number;
}

/** The named parts of a drawing, counted, exactly as the browser will tag them. */
export function countParts(svg: string): PartCount[] {
  const counts = new Map<string, number>();
  for (const m of svg.matchAll(/<g\b[^>]*\bdata-component-id="[^"]*"[^>]*>\s*(?:<g\b[^>]*>\s*)?<!--\s*([^<>]*?)\s*-->/g)) {
    if (m[1]) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

/** Which parts of an object can be played, how they sound, move and are tuned. Cached. */
export async function designFor(object: string, parts: PartCount[]): Promise<Designed> {
  const name = `${hashOf(["described-all", object, parts])}.json`;
  const hit = await cacheRead("design", name);
  if (hit) return JSON.parse(hit.toString());
  const chosen = (await fromGemini(object, parts)) ?? fallback(object, parts);
  // A second, focused look decides how each playing part moves, seeing every drawn part
  // (the track a lever runs in, the hinge of a lid), rather than guessing from its name alone.
  const moved = process.env.GEMINI_API_KEY
    ? await askJson<Parameters<typeof withMotions>[2]>(motionPrompt(object, parts, chosen.voices))
    : null;
  const design = { ...chosen, voices: withMotions(chosen.voices, parts, moved) };
  if (process.env.GEMINI_API_KEY) await cacheWrite("design", name, JSON.stringify(design));
  return design;
}

/** Gemini describes every drawn part (sound, and each piece's note on a real instrument). */
async function fromGemini(object: string, parts: PartCount[]): Promise<Designed | null> {
  const answer = await askJson<Parameters<typeof describedFrom>[2]>(describePrompt(object, parts));
  if (!answer?.voices) return null;
  return describedFrom(object, parts, answer);
}

/** No Gemini: every part plays, the most repeated one carries the tune. */
function fallback(object: string, parts: PartCount[]): Designed {
  return describedFrom(object, parts, null);
}
