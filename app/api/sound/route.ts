import { makeSound } from "@/lib/sound/server";

export const maxDuration = 120;

/** GET /api/sound?t=<what it sounds like>&s=<seconds>[&n=<another attempt at the same sound>] -> MP3 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const text = (url.searchParams.get("t") ?? "").trim().slice(0, 440);
  const seconds = Math.min(2, Math.max(0.5, Number(url.searchParams.get("s")) || 1));
  if (!text) return new Response("Say what it should sound like.", { status: 400 });

  const take = Math.min(5, Math.max(0, Math.round(Number(url.searchParams.get("n")) || 0)));
  const bytes = await makeSound(text, seconds, take);
  if (!bytes) return new Response("That sound could not be made.", { status: 502 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" },
  });
}
