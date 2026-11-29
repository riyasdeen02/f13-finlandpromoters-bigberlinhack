import { askJson } from "@/lib/gemini/server";
import { DIRECTIONS, MOTIONS, type Design, type PartCount, type Voice } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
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

  const name = `${hashOf(["motion", object, parts])}.json`;
  const hit = await cacheRead("design", name);
  if (hit) return Response.json({ ...JSON.parse(hit.toString()), samples: soundsAvailable() });

  const design = (await fromGemini(object, parts)) ?? fallback(object, parts);
  if (process.env.GEMINI_API_KEY) await cacheWrite("design", name, JSON.stringify(design));
  return Response.json({ ...design, samples: soundsAvailable() } satisfies Design);
}

async function fromGemini(object: string, parts: PartCount[]) {
  const list = parts.map((p) => `${p.name} x${p.count}`).join(", ");
  const answer = await askJson<{ tagline?: string; voices?: Partial<Voice>[] }>(
    `You are the sound designer for a toy where any drawn object becomes a playable instrument.
The object is: "${object}". Its drawn parts (name x count) are: ${list}.

Choose the 2 to 5 parts that would be the most fun to play. Skip stands, frames, screws and other parts nobody would strike.
For each chosen part give:
- part: the exact name from the list
- kind: "pitched" if it should play melodies, "hit" for percussion
- sound: a prompt for a sound-effect generator, describing ONE single short dry isolated sound this part makes when played. No music, no melody, no background, no reverb tail. Under 20 words.
- seconds: 0.5 to 2
- motion: how the real part moves when it is played or used. One of: "lift" (comes off and drops back: a cap, a lid lifted straight up), "press" (pushed in a little: a button, a key, a pad), "slide" (travels along and returns: a drawer, a slider, a tray), "spin" (turns right round: a wheel, a knob, a dial), "flip" (hinges open and shut: a lid, a flap, a lever), "swing" (hangs and sways: a bell, a handle, a pendulum), "shake" (just trembles: a string, a drum skin, a solid body).
- direction: the way it moves first, as seen in a normal front view: "up", "down", "left" or "right".

Exactly one part must be "pitched". Pick the one with the clearest ringing or singing tone; if the object is a real instrument, pick its note-making part (keys, strings, bars, pipes) and prefer a part that appears many times.
Also give "tagline": a dry, playful line of at most 7 words about playing this object, with no exclamation mark.

Reply as JSON: {"tagline": string, "voices": [{"part": string, "kind": string, "sound": string, "seconds": number, "motion": string, "direction": string}]}`,
  );
  if (!answer?.voices) return null;

  const known = new Set(parts.map((p) => p.name));
  const seen = new Set<string>();
  const voices: Voice[] = [];
  for (const v of answer.voices) {
    if (!v?.part || !known.has(v.part) || seen.has(v.part) || typeof v.sound !== "string") continue;
    seen.add(v.part);
    voices.push({
      part: v.part,
      kind: v.kind === "pitched" ? "pitched" : "hit",
      sound: v.sound.slice(0, 220),
      seconds: Math.min(2, Math.max(0.5, Number(v.seconds) || 1)),
      motion: MOTIONS.find((m) => m === v.motion),
      direction: DIRECTIONS.find((d) => d === v.direction),
    });
  }
  if (voices.length === 0) return null;
  onePitched(voices);
  return { tagline: String(answer.tagline ?? "").slice(0, 80), voices: voices.slice(0, 5) };
}

/** No Gemini: the most repeated part carries the tune, the next two are percussion. */
function fallback(object: string, parts: PartCount[]) {
  const top = [...parts].sort((a, b) => b.count - a.count).slice(0, 3);
  const voices: Voice[] = top.map((p, i) => ({
    part: p.name,
    kind: i === 0 ? "pitched" : "hit",
    sound: `${p.name} of ${object}, one single short dry isolated ${i === 0 ? "ringing note" : "tap"}`,
    seconds: i === 0 ? 1.5 : 0.6,
  }));
  return { tagline: "", voices };
}

function onePitched(voices: Voice[]) {
  const first = voices.find((v) => v.kind === "pitched") ?? voices[0];
  for (const v of voices) v.kind = v === first ? "pitched" : "hit";
}
