import { EspressoError } from "@/lib/espresso/server";
import { MAX_IMAGE_CHARS, type DrawErrorBody } from "@/lib/espresso/types";
import { makeInstrument } from "@/lib/music/instrument.server";

export const maxDuration = 300;

/**
 * POST { name, image? } -> { svg, photo?, design }
 * The drawing, its photo and its playable parts in one go: the most playable of several drawings.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 200) : "";
  const image = typeof body?.image === "string" && body.image.length <= MAX_IMAGE_CHARS ? body.image : undefined;
  try {
    if (!name && !image) throw new EspressoError(400, "invalid_request", "Say what to draw, or send a picture of it.");
    return Response.json(await makeInstrument(name, image));
  } catch (error) {
    const e =
      error instanceof EspressoError
        ? error
        : new EspressoError(500, "internal_error", "Something went wrong on our side.");
    if (!(error instanceof EspressoError)) console.error(error);
    const out: DrawErrorBody = { error: { code: e.code, message: e.message, status: e.status } };
    return Response.json(out, { status: e.status });
  }
}
