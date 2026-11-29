import { designFor } from "@/lib/music/design.server";
import type { Design, PartCount } from "@/lib/music/types";
import { soundsAvailable } from "@/lib/sound/server";

/** POST { object, parts } -> which parts of the drawing can be played, and how they sound. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const object = typeof body?.object === "string" ? body.object.trim().slice(0, 300) : "";
  const parts: PartCount[] = Array.isArray(body?.parts)
    ? body.parts
        .filter((p: PartCount) => typeof p?.name === "string" && Number.isFinite(p?.count))
        .slice(0, 60)
        .map((p: PartCount) => ({ name: p.name.slice(0, 60), count: p.count }))
    : [];
  if (!object || parts.length === 0) {
    return Response.json({ error: { message: "Nothing to design." } }, { status: 400 });
  }
  const design = await designFor(object, parts);
  return Response.json({ ...design, samples: soundsAvailable() } satisfies Design);
}
