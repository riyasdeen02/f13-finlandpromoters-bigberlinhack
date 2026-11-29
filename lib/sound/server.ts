import "server-only";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";

const URL = "https://api.elevenlabs.io/v1/sound-generation";
const MAX_AT_ONCE = 2;

let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

export const soundsAvailable = () => Boolean(process.env.ELEVENLABS_API_KEY);

/** One short sound effect as MP3 bytes, made by ElevenLabs and cached on disk. */
export async function makeSound(text: string, seconds: number, take = 0): Promise<Buffer | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  // The generator answers the same words differently each time, and sometimes wrongly. A later
  // `take` is another attempt at the same sound, asked for when the first was not what was wanted.
  const name = `${hashOf(take ? ["v2", text, seconds, take] : ["v2", text, seconds])}.mp3`;
  const hit = await cacheRead("sounds", name);
  if (hit) return hit;

  return slot(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(URL, {
          method: "POST",
          headers: { "xi-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ text, duration_seconds: seconds, prompt_influence: 0.75 }),
          signal: AbortSignal.timeout(60_000),
          cache: "no-store",
        });
        if (response.ok) {
          const bytes = Buffer.from(await response.arrayBuffer());
          await cacheWrite("sounds", name, bytes);
          return bytes;
        }
        if (response.status !== 429 && response.status < 500) return null;
      } catch {
        // try once more
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
    return null;
  });
}
