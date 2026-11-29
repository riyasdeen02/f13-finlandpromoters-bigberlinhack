/**
 * How each playing part of a drawn object moves when it sounds, decided by Gemini from the full
 * list of drawn parts, so it can see the track a lever runs in or the hinge a lid turns on.
 * Shared by the server (new instruments) and the script that refreshes pinned ones.
 */
import { DIRECTIONS, MOTIONS, type PartCount, type Voice } from "./types";

export function motionPrompt(object: string, parts: PartCount[], voices: Voice[]): string {
  const list = parts.map((p) => `${p.name} x${p.count}`).join(", ");
  const playing = voices.map((v) => `"${v.part}"`).join(", ");
  return `You animate a drawing of "${object}" for a toy where parts move when they are played.
All its drawn parts (name x count): ${list}.

For each playing part (${playing}), say how the REAL part physically moves when someone uses it:
- "slide": travels along a track and comes back. A toaster's lever slides down its track, a drawer slides out, a slider or zip pull runs along its rail. If the part it travels in or along is drawn (a track, rail, groove, channel, slot), give its exact name as "along".
- "press": is pushed in a little and springs back. Buttons, keys, pads, pedals, triggers.
- "lift": comes off and drops back. A bottle cap, a cork, a lid lifted straight off.
- "flip": turns on a hinge and back. A flap, a hinged lid, a door. "direction" is the way its free edge moves first.
- "spin": turns round its own centre. Knobs, dials, wheels, fans.
- "swing": hangs and sways. A bell, a pendant, a dangling handle.
- "shake": does not move by itself and only trembles when struck. Strings, drum skins, bodies, surfaces, and openings, slots and holes (an opening never moves).
"direction": the way it moves first, as seen in the drawing's front view: "up", "down", "left" or "right".

Reply as JSON: {"motions": [{"part": string, "motion": string, "direction": string, "along": string (only for slide, optional)}]}`;
}

/** Fold Gemini's answer into the voices; anything missing or invalid falls back to a shake. */
export function withMotions(
  voices: Voice[],
  parts: PartCount[],
  answer: { motions?: { part?: string; motion?: string; direction?: string; along?: string }[] } | null,
): Voice[] {
  const names = new Set(parts.map((p) => p.name));
  const byPart = new Map((answer?.motions ?? []).filter((m) => m?.part).map((m) => [m.part as string, m]));
  return voices.map((v) => {
    const m = byPart.get(v.part);
    const motion = MOTIONS.find((x) => x === m?.motion) ?? v.motion;
    const direction = DIRECTIONS.find((x) => x === m?.direction) ?? v.direction;
    const along = motion === "slide" && m?.along && m.along !== v.part && names.has(m.along) ? m.along : undefined;
    return { ...v, motion, direction, along };
  });
}
