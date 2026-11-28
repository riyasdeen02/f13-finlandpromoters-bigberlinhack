import { askJson } from "@/lib/gemini/server";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";

export interface Explained {
  /** What Espresso is asked to draw. */
  request: string;
  title: string;
  /** Two or three plain sentences that go with the picture. */
  caption: string;
}

/**
 * POST { ask } -> a question about music, turned into a request Espresso draws well, plus a short explanation.
 * Without Gemini the question is passed to Espresso as it is.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const ask = typeof body?.ask === "string" ? body.ask.trim().slice(0, 300) : "";
  if (!ask) return Response.json({ error: { message: "Ask something." } }, { status: 400 });

  const name = `${hashOf(["v2", ask.toLowerCase()])}.json`;
  const hit = await cacheRead("explain", name);
  if (hit) return Response.json(JSON.parse(hit.toString()));

  const answer = await askJson<Partial<Explained>>(
    `A person asked a music question and wants it answered with ONE picture. The picture is made by a vector drawing model that takes a short request in words. Write that request, and a short explanation to show beside the picture.

The question: "${ask}"

How the drawing model behaves:
- The wording picks one of two useful kinds of picture.

  A. TEXTBOOK DIAGRAM. Use for how something physical works or what its parts are: how an instrument makes sound, sound waves, the ear, the voice.
     Write it the way a school textbook names the topic, and keep it VERY short: under 9 words, no "showing ..." clause, no list of what to include. Long requests break it and the labels come out as gibberish.
     Good: "how a guitar makes sound" / "how a trumpet valve works" / "the human ear, labelled" / "a sound wave with wavelength and amplitude labelled" / "standing waves on a string"

  B. CHART BUILT FROM ITEMS YOU LIST. Use for ideas, orders, comparisons and anything about notes, scales, chords, keys, rhythm or song form.
     Start with the chart type, then write out EVERY item, step, label and number yourself, in order, with correct music facts. The model only knows what is in the request.
     Types that work: cycle diagram, timeline, flowchart, mind map, Venn diagram, 2x2 matrix, org chart, sequence diagram, bar chart, line chart, pie chart.
     Use bar, line or pie charts only for real measured numbers (frequencies in Hz, beats per minute, lengths, percentages). Never invent a number scale just to draw bars.
     Good:
     "cycle diagram: C major, G major, D major, A major, E major, B major, F sharp major, D flat major, A flat major, E flat major, B flat major, F major"
     "timeline of the C major scale: C (1, in the chord), D (2), E (3, in the chord), F (4), G (5, in the chord), A (6), B (7), C (8)"
     "timeline of a pop song: intro, verse, chorus, verse, chorus, bridge, chorus, outro"
     "Venn diagram of violin and cello: violin is small, high, held under the chin; cello is large, low, played seated; both have four strings and a bow"
     "bar chart of note frequencies in Hz: C4 262, D4 294, E4 330, F4 349, G4 392, A4 440, B4 494"
     "flowchart of how a trumpet changes notes: press a valve, air takes a longer path, the pitch drops; tighten the lips, the pitch jumps up"

- It cannot draw staff notation, sheet music, chord fingering grids, tablature or a piano keyboard with correct note names. If the question is about those, answer it with a chart of kind B that carries the same facts.
- One picture, one idea. A chart request stays under 60 words. No style words, and no colours unless they carry meaning.

Reply as JSON:
{"request": the request for the drawing model, "title": a plain title of at most 6 words, "caption": two or three short plain sentences that answer the question and say what to look at in the picture; no exclamation marks}`,
  );

  const out: Explained =
    answer?.request && typeof answer.request === "string"
      ? {
          request: answer.request.slice(0, 700),
          title: String(answer.title ?? ask).slice(0, 80),
          caption: String(answer.caption ?? "").slice(0, 500),
        }
      : { request: ask, title: ask, caption: "" };
  if (answer?.request) await cacheWrite("explain", name, JSON.stringify(out));
  return Response.json(out);
}
