/**
 * Gemini's one job on a drawing: describe every drawn part, so the whole object can be played.
 * Each part gets the sound it makes; a real instrument's note-making parts also get the note of
 * every piece (C4, C#4, D4…). Shared by the server and the script that refreshes pinned instruments.
 */
import type { PartCount, Voice } from "./types";

export interface Described {
  tagline: string;
  voices: Voice[];
}

export function describePrompt(object: string, parts: PartCount[]): string {
  const list = parts.map((p) => `${p.name} x${p.count}`).join(", ");
  return `You are the sound designer for a toy where any drawn object becomes a playable instrument, and every drawn part of it can be played.
The object is: "${object}". Its drawn parts (name x count) are: ${list}.

Describe EVERY part in the list, one entry per part name:
- part: the exact name from the list
- kind: "pitched" if this part makes the notes on the real object (keys, strings, bars, tines, pipes, a set of bells); otherwise "hit"
- notes: ONLY for a "pitched" part of a real musical instrument: the note each of its pieces really plays, lowest first, one per piece (exactly as many as the part's count), written as note name and octave like "C4", "C#4", "Eb4". A six-string guitar's strings: ["E2","A2","D3","G3","B3","E4"]. A piano's white keys from middle C: ["C4","D4","E4","F4","G4","A4","B4",…], its black keys: ["C#4","D#4","F#4","G#4","A#4",…]. Leave notes out for everything else.
- sound: a prompt for a sound-effect generator: ONE single short dry isolated sound this part makes when struck or used. No music, no melody, no background, no reverb tail. Under 20 words.
- seconds: 0.5 to 2

On a string instrument the strings are "pitched"; frets, pegs, tuning keys, the neck and the body are "hit".
If the object is not a musical instrument, mark exactly one part "pitched" without notes: the one with the clearest ringing or singing tone, which will carry tunes.
Also give "tagline": a dry, playful line of at most 7 words about playing this object, with no exclamation mark.

Reply as JSON: {"tagline": string, "voices": [{"part": string, "kind": string, "notes": string[] (optional), "sound": string, "seconds": number}]}`;
}

const PITCH_CLASS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "C#4" (or "c#4", "Eb3") as a MIDI note number; null when it is not a note. */
export function noteToMidi(name: string): number | null {
  const m = /^\s*([A-Ga-g])([#♯b♭]?)(-?\d)\s*$/.exec(name);
  if (!m) return null;
  const shift = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  const midi = (Number(m[3]) + 1) * 12 + PITCH_CLASS[m[1].toLowerCase()] + shift;
  return midi >= 21 && midi <= 108 ? midi : null;
}

/** Check Gemini's answer against the drawn parts; every drawn part ends up described. */
export function describedFrom(
  object: string,
  parts: PartCount[],
  answer: { tagline?: string; voices?: { part?: string; kind?: string; notes?: unknown; sound?: string; seconds?: number }[] } | null,
): Described {
  const byPart = new Map((answer?.voices ?? []).filter((v) => v?.part).map((v) => [v.part as string, v]));
  const voices: Voice[] = parts.map((p) => {
    const v = byPart.get(p.name);
    const notes = Array.isArray(v?.notes)
      ? (v.notes as unknown[]).map((n) => (typeof n === "string" ? noteToMidi(n) : null)).filter((n): n is number => n !== null)
      : [];
    const pitched = v?.kind === "pitched";
    return {
      part: p.name,
      kind: pitched ? "pitched" : "hit",
      sound:
        typeof v?.sound === "string" && v.sound.trim()
          ? v.sound.slice(0, 220)
          : `${p.name} of ${object}, one single short dry isolated tap`,
      seconds: Math.min(2, Math.max(0.5, Number(v?.seconds) || 0.8)),
      // Only a note per piece is trusted: a list that does not match the pieces (73 notes for a
      // 17-tine kalimba) is dropped, and the part falls back to a simple scale.
      tuning: pitched && notes.length && Math.abs(notes.length - p.count) <= 1 ? notes.sort((a, b) => a - b) : undefined,
    };
  });
  // Something must carry tunes: without a pitched part, the most repeated part does.
  if (voices.length && !voices.some((v) => v.kind === "pitched")) {
    const most = [...parts].sort((a, b) => b.count - a.count)[0];
    const lead = voices.find((v) => v.part === most.name);
    if (lead) lead.kind = "pitched";
  }
  return { tagline: String(answer?.tagline ?? "").slice(0, 80), voices };
}
