import { askJson } from "@/lib/gemini/server";

const MIMES = ["image/jpeg", "image/png", "image/webp"];

/** POST { image: base64, mime } -> { name: "a coffee machine" }. Names the main object in a photo. Needs Gemini. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const image = typeof body?.image === "string" ? body.image : "";
  const mime = MIMES.includes(body?.mime) ? (body.mime as string) : "image/jpeg";
  if (!image || image.length > 4_000_000) {
    return Response.json({ error: { message: "No picture arrived." } }, { status: 400 });
  }
  if (!process.env.GEMINI_API_KEY) {
    return Response.json({ error: { message: "Pictures need GEMINI_API_KEY." } }, { status: 501 });
  }

  const answer = await askJson<{ name?: string }>(
    `This photo shows an object someone wants to turn into a musical instrument.
Name the main object as a short noun phrase a person would use to ask for a drawing of it: lower case, starting with "a" or "an", with one or two telling details if they matter ("a red espresso machine", "a rubber duck", "an acoustic guitar").
If there is no clear object, answer with an empty string.
Reply as JSON: {"name": string}`,
    { mime, data: image },
  );
  const name = String(answer?.name ?? "").trim().slice(0, 120);
  if (!name) {
    return Response.json({ error: { message: "No object found in the picture." } }, { status: 422 });
  }
  return Response.json({ name });
}
