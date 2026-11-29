import "server-only";
import { askJson } from "@/lib/gemini/server";
import { DIRECTIONS, MOTIONS, TIMBRES, type PartCount, type Voice } from "@/lib/music/types";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
import { motionPrompt, withMotions } from "./motion";

export interface Designed {
  tagline: string;
  voices: Voice[];
  /** 1 to 5: how well these parts let the object be played like the real thing. */
  quality?: number;
}

/** The named parts of a drawing, counted, exactly as the browser will tag them. */
export function countParts(svg: string): PartCount[] {
  const counts = new Map<string, number>();
  for (const m of svg.matchAll(/<g\b[^>]*\bdata-component-id="[^"]*"[^>]*>\s*(?:<g\b[^>]*>\s*)?<!--\s*([^<>]*?)\s*-->/g)) {
    if (m[1]) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

/** Which parts of an object can be played, how they sound, move and are tuned. Cached. */
export async function designFor(object: string, parts: PartCount[]): Promise<Designed> {
  const name = `${hashOf(["timbre", object, parts])}.json`;
  const hit = await cacheRead("design", name);
  if (hit) return JSON.parse(hit.toString());
  // Gemini sometimes fails to answer; a second and third try nearly always gets through.
  let answered = await fromGemini(object, parts);
  for (let again = 0; again < 2 && !answered && process.env.GEMINI_API_KEY; again++) answered = await fromGemini(object, parts);
  const chosen = answered ?? fallback(object, parts);
  // A second, focused look decides how each playing part moves, seeing every drawn part
  // (the track a lever runs in, the hinge of a lid), rather than guessing from its name alone.
  const moved = process.env.GEMINI_API_KEY
    ? await askJson<Parameters<typeof withMotions>[2]>(motionPrompt(object, parts, chosen.voices))
    : null;
  const design = { ...chosen, voices: withMotions(chosen.voices, parts, moved) };
  // Only a real answer is kept: a stand-in made while Gemini was unreachable must not stick.
  if (answered) await cacheWrite("design", name, JSON.stringify(design));
  return design;
}

async function fromGemini(object: string, parts: PartCount[]) {
  const list = parts.map((p) => `${p.name} x${p.count}`).join(", ");
  const answer = await askJson<{ tagline?: string; quality?: number; voices?: Partial<Voice>[] }>(
    `You are the sound designer for a toy where any drawn object becomes a playable instrument.
The object is: "${object}". Its drawn parts (name x count) are: ${list}.

Choose the 2 to 5 parts that would be the most fun to play. Skip stands, frames, screws and other parts nobody would strike.
If the object is a real musical instrument, choose ONLY the parts that really make its sound when it is played: strings, keys, bars, tines, pipes, drum heads, cymbals. Never its body, soundboard, sound hole, neck, bridge, headstock, pegs, case, lid, legs, stand or pedals: nobody plays a guitar by knocking on it. One part is enough if only one makes the sound.
For each chosen part give:
- part: the exact name from the list
- kind: "pitched" if it should play melodies, "hit" for percussion
- sound: a prompt for a sound-effect generator, describing ONE single short dry isolated sound this part makes when played. No music, no melody, no background, no reverb tail. Under 20 words.
- seconds: 0.5 to 2
- motion: how the real part moves when it is played or used. One of: "lift" (comes off and drops back: a cap, a lid lifted straight up), "press" (pushed in a little: a button, a key, a pad), "slide" (travels along and returns: a drawer, a slider, a tray), "spin" (turns right round: a wheel, a knob, a dial), "flip" (hinges open and shut: a lid, a flap, a lever), "swing" (hangs and sways: a bell, a handle, a pendulum), "shake" (just trembles: a string, a drum skin, a solid body).
- direction: the way it moves first, as seen in a normal front view: "up", "down", "left" or "right".
- timbre: ONLY when the object is a real musical instrument and this part is what actually makes its sound. One of: "plucked" (guitar, harp, ukulele, banjo and other plucked strings), "bowed" (violin, cello), "piano" (piano and keyboard keys), "mallet" (xylophone, marimba, glockenspiel bars), "bell" (bells, chimes, kalimba tines, tuning forks, glass bottles), "wind" (flute, pan pipes, recorder, whistle, organ pipes), "brass" (trumpet, trombone, horn, saxophone), "kick" (bass drum), "snare", "tom", "hat" (hi-hat), "cymbal" (crash, ride). Leave timbre out for every part of an object that is not a musical instrument: those get a generated sound effect from "sound".
- tuning: ONLY for note-making parts of a real musical instrument whose notes you know (the pitched part, and also a second note-making part such as a piano's black keys: [61,63,66,68,70] for one octave): the MIDI notes its pieces really play, lowest first, one per piece (count = the part's count). A six-string guitar: [40,45,50,55,59,64]. A violin: [55,62,69,76]. A ukulele: [55,60,64,69]. Piano keys, xylophone bars, harp strings, kalimba tines and pan pipes: a rising scale from a sensible low note. Leave tuning out for everything else.

Exactly one part must be "pitched". Pick the one with the clearest ringing or singing tone; if the object is a real instrument, pick its note-making part (keys, strings, bars, pipes) and prefer a part that appears many times.
On a string instrument (guitar, violin, harp, ukulele and the like) the strings are always the pitched part. Frets, pegs, tuning keys, the neck and the body are never the note-making part; if the strings are not in the list, quality is 1.
Also give "quality", 1 to 5: how well this list of parts lets the object be played the way it really is. 5: the pitched part is the real note-making part and there are several of it (the strings of a guitar, the keys of a piano, the bars of a xylophone). 3: a reasonable stand-in. 1: the real note-making part is missing or drawn as a single piece, so a tune cannot be played on it.
Also give "tagline": a dry, playful line of at most 7 words about playing this object, with no exclamation mark.

Reply as JSON: {"tagline": string, "quality": number, "voices": [{"part": string, "kind": string, "sound": string, "seconds": number, "motion": string, "direction": string, "timbre": string (optional), "tuning": number[] (optional)}]}`,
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
      timbre: TIMBRES.find((t) => t === v.timbre),
      tuning:
        Array.isArray(v.tuning) && v.tuning.length > 0 && v.tuning.every((n) => Number.isFinite(n) && n >= 24 && n <= 108)
          ? v.tuning.map((n) => Math.round(n)).sort((a, b) => a - b).slice(0, 96)
          : undefined,
    });
  }
  if (voices.length === 0) return null;
  // On a real instrument, only the parts that make its sound play. A body or a bridge that
  // slipped through would get a sound effect that has nothing to do with the instrument.
  if (voices.some((v) => v.timbre)) {
    const sounding = voices.filter((v) => v.timbre);
    voices.length = 0;
    voices.push(...sounding);
  }
  onePitched(voices);
  // Tuning belongs to note-making parts: the melody part, and any other part of a real
  // instrument that has notes of its own (a piano's black keys).
  for (const v of voices) if (v.kind !== "pitched" && !v.timbre) delete v.tuning;
  return {
    tagline: String(answer.tagline ?? "").slice(0, 80),
    voices: voices.slice(0, 5),
    quality: Math.min(5, Math.max(1, Math.round(Number(answer.quality) || 3))),
  };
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
