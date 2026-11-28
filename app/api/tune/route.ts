import { askJson } from "@/lib/gemini/server";
import type { Note, Tune } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";

/** POST { mood } -> a short melody that fits the words. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const mood = typeof body?.mood === "string" ? body.mood.trim().slice(0, 200) : "";
  if (!mood) return Response.json({ error: { message: "Describe the tune." } }, { status: 400 });

  const name = `${hashOf(mood.toLowerCase())}.json`;
  const hit = await cacheRead("tunes", name);
  if (hit) return Response.json(JSON.parse(hit.toString()));

  const answer = await askJson<{ bpm?: number; notes?: unknown[] }>(
    `Write a short, memorable single-line melody for: "${mood}".
If the words name a well-known traditional or public-domain tune, write that tune. Otherwise compose one that fits the mood.
12 to 32 notes. Use MIDI note numbers between 55 and 84, or null for a rest. Lengths are in beats: 0.5, 1, 1.5 or 2.
Reply as JSON: {"bpm": number between 60 and 180, "notes": [[midi or null, beats], ...]}`,
  );

  const notes: Note[] = (answer?.notes ?? [])
    .filter((n): n is [number | null, number] => Array.isArray(n) && n.length === 2)
    .map(([midi, beats]): Note => [
      typeof midi === "number" ? Math.min(96, Math.max(36, Math.round(midi))) : null,
      Math.min(4, Math.max(0.25, Number(beats) || 1)),
    ])
    .slice(0, 48);

  if (notes.length < 4) return Response.json(fallback(mood));
  const tune: Tune = { bpm: Math.min(180, Math.max(60, Number(answer?.bpm) || 110)), notes };
  await cacheWrite("tunes", name, JSON.stringify(tune));
  return Response.json(tune);
}

/** No Gemini: a pentatonic line that is the same for the same words. */
function fallback(mood: string): Tune {
  const scale = [60, 62, 64, 67, 69, 72, 74, 76];
  let seed = [...mood].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  let at = 3;
  const notes: Note[] = Array.from({ length: 16 }, (_, i) => {
    at = Math.min(scale.length - 1, Math.max(0, at + Math.round(next() * 4 - 2)));
    return [scale[at], i % 4 === 3 ? 2 : 1];
  });
  return { bpm: 110, notes };
}
