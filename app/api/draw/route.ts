import { draw, EspressoError } from "@/lib/espresso/server";
import type { DrawErrorBody } from "@/lib/espresso/types";

export const maxDuration = 300;

/** POST /api/draw  { request, labels?, language?, photo?, fresh? } -> DrawResult */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    return Response.json(await draw(body));
  } catch (error) {
    const e =
      error instanceof EspressoError
        ? error
        : new EspressoError(500, "internal_error", "Something went wrong on our side.");
    if (!(error instanceof EspressoError)) console.error(error);
    const out: DrawErrorBody = {
      error: { code: e.code, message: e.message, status: e.status },
    };
    return Response.json(out, { status: e.status });
  }
}
