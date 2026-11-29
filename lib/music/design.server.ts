import "server-only";
import { askJson } from "@/lib/gemini/server";
import { DIRECTIONS, MATERIALS, MOTIONS, TIMBRES, type Material, type PartCount, type Tap, type Voice } from "@/lib/music/types";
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
- sound: a prompt for a sound-effect generator, describing ONE single short dry isolated sound this part makes when it is struck, tapped, flicked, plucked or squeezed by hand. Never the noise the object makes when it is working: no steam, hissing, motors, whirring, water, pouring, beeps or buzzing. No music, no melody, no background, no reverb tail. Under 20 words. Say what the part is made of (metal, glass, plastic, wood, rubber, ceramic): the material decides the sound more than anything else.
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

const DRUM_TIMBRES = new Set(["kick", "snare", "hat", "cymbal", "tom"]);
// Words for a sound with a clear note in it, against a short noise.
const TONAL = /\b(ring|rings|ringing|chime|bell|ding|ping|tone|tonal|note|hum|humming|whistl\w*|sing\w*|twang|pluck\w*|resonan\w*|boing|squeak\w*|honk|toot|beep|buzz\w*)\b/i;

/**
 * What an object suits best in a band: "melody" when it can carry a tune, "rhythm" when it is
 * better keeping the beat. A real instrument is known by its sound: drums and cymbals keep the
 * beat, everything else plays the tune. For an everyday object Gemini judges from how its
 * parts sound (does it ring, hum or whistle, or does it click, thud and hiss) and how many
 * separate pieces the tune would have to be played on. Kept, so an object is always the same.
 */
export async function roleFor(object: string, design: Designed, parts: PartCount[]): Promise<"melody" | "rhythm"> {
  const melody = design.voices.find((v) => v.kind === "pitched");
  // A real instrument: no need to ask.
  if (melody?.timbre) return DRUM_TIMBRES.has(melody.timbre) ? "rhythm" : "melody";
  const keys = melody ? (parts.find((p) => p.name === melody.part)?.count ?? 1) : 0;
  const guess = (): "melody" | "rhythm" => (melody && TONAL.test(melody.sound) ? "melody" : "rhythm");
  if (!melody) return "rhythm";
  if (!process.env.GEMINI_API_KEY) return guess();

  const name = `${hashOf(["v2", object, design.voices.map((v) => v.part), keys])}.txt`;
  const kept = (await cacheRead("role", name))?.toString();
  if (kept === "melody" || kept === "rhythm") return kept;
  // Judged from the object itself. The sounds written for its parts are no guide: one part of
  // every object is always given a ringing sound, so that it can play notes at all.
  const answer = await askJson<{ role?: string }>(
    `A toy turns any everyday object into an instrument in a small band. Each object either carries the tune or keeps the beat. Decide which this object suits best, from the sound the REAL object makes when people tap, squeeze, blow or use it.

The object is: "${object}". The parts that can be played: ${design.voices.map((v) => v.part).join(", ")}.

"melody": the real object makes a sound with a clear musical note in it, one that rings, sings, squeaks, whistles, hums or twangs. Examples: glass bottles, wine glasses, a bicycle bell, a kettle, a rubber duck, a squeaky toy, a ruler twanged on a desk, a rubber band, a comb, a metal bowl, keys on a ring, a spoon on a glass, a whistle, a horn.
"rhythm": the real object makes short noises with no clear note: clicks, thuds, taps, knocks, hisses, rattles, scrapes, clunks, slams. Examples: a toaster, a coffee machine, a washing machine, a fridge, a stapler, a typewriter, a door, a table, a box, a bucket, a book, a shoe, a suitcase, a chair, a keyboard, a car.
When in doubt choose "rhythm": a noise repeated as a beat sounds fine, a noise forced into a tune does not.

Reply as JSON: {"role": "melody" or "rhythm"}`,
  );
  const role = answer?.role === "melody" || answer?.role === "rhythm" ? answer.role : null;
  // Only a real answer is kept, as with the design itself.
  if (role) await cacheWrite("role", name, role);
  return role ?? guess();
}

// A material named in the part itself, for when Gemini cannot be asked.
const MATERIAL_WORDS: [RegExp, Material][] = [
  [/glass|window|lens|screen|bottle|jar|mirror/i, "glass"],
  [/rubber|tyre|tire|gasket|seal|grip/i, "rubber"],
  [/wood|timber|plank|board/i, "wood"],
  [/ceramic|porcelain|china|mug|tile/i, "ceramic"],
  [/fabric|cloth|cushion|strap|cord|cable|rope/i, "fabric"],
  [/paper|card|label|book|page/i, "paper"],
  [/stone|concrete|brick|marble/i, "stone"],
  [/plastic|button|knob|handle|cap|lid|dial|switch/i, "plastic"],
];

// Sounds an object makes when it is working, as against when something strikes it.
const WORKING = /steam|hiss|whir|motor|engine|pour|drip|water|boil|bubbl|grind|spray|vacuum|\bfan\b|beep|buzz|\bhum|running|sizzl|gurgl|whoosh|drone|rumbl|brew|flush|ignit/i;
const STRUCK: Record<Material, string> = {
  metal: "metallic clank",
  glass: "clear clink",
  plastic: "dull tock",
  wood: "warm knock",
  rubber: "dull thud",
  ceramic: "bright clink",
  fabric: "soft thump",
  paper: "hollow thump",
  stone: "hard click",
};

/**
 * What the object is made of, part by part, and what follows from it.
 *  - `taps`: the parts that are not played as notes, each with its material, so that striking
 *    any of them sounds like what it is made of.
 *  - `voices`: the playing parts, with any sound of the object at work (a steam wand hissing,
 *    a motor whirring) replaced by the sound of that part being struck. The toy is played by
 *    hitting things; a machine noise is not a note or a drum.
 * A real musical instrument is left alone: nobody plays a guitar by knocking on it.
 */
export async function materialsFor(object: string, design: Designed, parts: PartCount[]): Promise<{ taps: Tap[]; voices: Voice[] }> {
  if (design.voices.some((v) => v.timbre)) return { taps: [], voices: design.voices };
  const names = parts.map((p) => p.name).slice(0, 70);
  if (names.length === 0) return { taps: [], voices: design.voices };
  const guess = (name: string): Body => ({
    material: MATERIAL_WORDS.find(([words]) => words.test(name))?.[1] ?? "metal",
    shape: "panel",
    cm: 15,
    hollow: true,
  });

  const file = `${hashOf(["body", object, names])}.json`;
  const kept = await cacheRead("material", file);
  let made: Record<string, Body> | null = kept ? JSON.parse(kept.toString()) : null;
  if (!made) {
    const answer = process.env.GEMINI_API_KEY
      ? await askJson<{ parts?: { part?: string; material?: string; shape?: string; cm?: number; hollow?: boolean }[] }>(
          `These are the drawn parts of "${object}": ${names.join(", ")}.
A sound designer needs to know what each part sounds like when someone knocks on it. That depends on what it is made of, its shape, how big it is, and whether it is hollow. Describe each part of the REAL object:
- material: one of ${MATERIALS.join(", ")}.
- shape: one of ${SHAPES.join(", ")}. A toaster's body is a box, its lever a rod, its knob a knob, its slot a slot; a kettle's lid is a dome; a fan's guard is a grille.
- cm: its longest side on the real object, in centimetres, as a number.
- hollow: true if it is thin-walled with air behind it (a casing, a tank, a drum, a tube), false if it is solid through (a knob, a foot, a block).
Use the exact part names. Reply as JSON: {"parts": [{"part": string, "material": string, "shape": string, "cm": number, "hollow": boolean}]}`,
        )
      : null;
    const said: Record<string, Body> = {};
    for (const p of answer?.parts ?? []) {
      const material = MATERIALS.find((m) => m === p?.material);
      if (!p?.part || !material) continue;
      said[p.part] = {
        material,
        shape: SHAPES.find((sh) => sh === p.shape) ?? "panel",
        cm: Math.min(300, Math.max(0.5, Number(p.cm) || 15)),
        hollow: p.hollow !== false,
      };
    }
    made = Object.fromEntries(names.map((name) => [name, said[name] ?? guess(name)]));
    // Only a real answer is kept, as with the design itself.
    if (Object.keys(said).length) await cacheWrite("material", file, JSON.stringify(made));
  }
  const of = made;
  const played = new Set(design.voices.map((v) => v.part));
  // The sound generator is told what each playing part physically is, as well as what it should
  // sound like: a small solid plastic knob and a large hollow metal box make very different
  // sounds from the same words ("a short click").
  const voices = design.voices.map((v) => {
    const body = of[v.part] ?? guess(v.part);
    const what = `It is the ${v.part} of ${object}: ${describe(body)}, about ${Math.round(body.cm)} cm.`;
    if (WORKING.test(v.sound)) {
      const ring = v.kind === "pitched" && RINGS.includes(body.material) ? " that rings briefly with one clear note" : "";
      return {
        ...v,
        sound: `A wooden stick hitting it once. One single short dry ${STRUCK[body.material]}${ring}. ${what} Close microphone, no reverb, no echo.`,
        seconds: Math.min(v.seconds, 1),
      };
    }
    return { ...v, sound: `${v.sound.replace(/[.\s]+$/, "")}. ${what} One single short dry sound, close microphone, no reverb.` };
  });
  // The rest of the object knocks. Parts alike in material, shape, size and hollowness share one
  // sound, and an object keeps to a handful of them: the commonest kinds each get their own, the
  // odd ones out borrow the nearest of the same material.
  const kinds = new Map<string, { body: Body; count: number }>();
  const rest = names.filter((name) => !played.has(name));
  for (const name of rest) {
    const key = knock(of[name]);
    kinds.set(key, { body: of[name], count: (kinds.get(key)?.count ?? 0) + 1 });
  }
  const kept2 = new Set([...kinds].sort((a, b) => b[1].count - a[1].count).slice(0, 6).map(([key]) => key));
  const taps = rest.map((part) => {
    const body = of[part];
    let sound = knock(body);
    if (!kept2.has(sound)) sound = [...kept2].find((key) => kinds.get(key)?.body.material === body.material) ?? sound;
    return { part, material: body.material, sound };
  });
  return { taps, voices };
}

/** What a part physically is, as far as its sound goes. */
interface Body {
  material: Material;
  shape: (typeof SHAPES)[number];
  /** Longest side of the real part, in centimetres. */
  cm: number;
  hollow: boolean;
}
const SHAPES = ["panel", "box", "tube", "rod", "knob", "dome", "slot", "grille", "wire", "block", "sheet", "ball"] as const;
const RINGS: Material[] = ["metal", "glass", "ceramic"];
const sizeOf = (cm: number) => (cm < 4 ? "tiny" : cm < 12 ? "small" : cm < 35 ? "medium-sized" : "large");
const describe = (body: Body) => `a ${sizeOf(body.cm)} ${body.hollow ? "hollow" : "solid"} ${body.material} ${body.shape}`;
/** The sound of knocking on a part like this, for the sound generator. */
const knock = (body: Body) =>
  `One single knuckle knock on ${describe(body)}. Short dry ${STRUCK[body.material]}${body.hollow && body.cm >= 12 ? ", a little hollow" : ""}. Close microphone, no reverb, no echo.`;
