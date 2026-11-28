import { askJson } from "@/lib/gemini/server";

export interface Heard {
  /** What the person said. */
  heard: string;
  action: "draw" | "tune" | "ask" | "play" | "stop" | "none";
  /** The thing to draw, the tune to play, or the question. */
  text: string;
}

const TABS: Record<string, string> = {
  play: "They can name any object to draw and play, or ask it to play a tune.",
  instruments: "They can name an instrument to draw and play, or ask it to play a tune.",
  create: "They are building a band. They can name an object to add as a player, give the selected player a tune, or say play or stop.",
  learn: "They can name an instrument to learn on, or ask a question about how music works.",
};

/** POST { audio: base64 WAV, tab } -> what was said and what to do about it. Needs Gemini. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const audio = typeof body?.audio === "string" ? body.audio : "";
  const tab = typeof body?.tab === "string" && TABS[body.tab] ? body.tab : "play";
  if (!audio || audio.length > 3_000_000) {
    return Response.json({ error: { message: "No recording arrived." } }, { status: 400 });
  }
  if (!process.env.GEMINI_API_KEY) {
    return Response.json({ error: { message: "Voice input needs GEMINI_API_KEY." } }, { status: 501 });
  }

  const answer = await askJson<Partial<Heard>>(
    `Listen to this short recording of one person talking to a music app. ${TABS[tab]}

Write down what they said, then choose the one action they mean:
- "draw": they named a thing to draw, add or play ("a harp", "draw me a red bicycle", "I want to play a dragon", "add a drum kit"). text = the thing as a short noun phrase, lower case, starting with "a" or "an" when natural ("a red bicycle").
- "tune": they want a tune played ("play twinkle twinkle little star", "something slow and sad", "play C E G E"). text = the tune's name or description, or, if they spoke note names, those letters in capitals separated by spaces.
${tab === "learn" ? '- "ask": a question about music ("why do minor keys sound sad"). text = the question.\n' : ""}${tab === "create" ? '- "play" or "stop": they want the loop started or stopped. text = "".\n' : ""}- "none": silence, noise, or nothing that fits. text = "".

Reply as JSON: {"heard": what they said, "action": one of the above, "text": string}`,
    { mime: "audio/wav", data: audio },
  );
  if (!answer) return Response.json({ error: { message: "That could not be understood. Try again." } }, { status: 502 });

  const allowed = ["draw", "tune", "ask", "play", "stop", "none"];
  const action = allowed.includes(String(answer.action)) ? (answer.action as Heard["action"]) : "none";
  const out: Heard = {
    heard: String(answer.heard ?? "").slice(0, 300),
    action,
    text: String(answer.text ?? "").trim().slice(0, 300),
  };
  return Response.json(out);
}
