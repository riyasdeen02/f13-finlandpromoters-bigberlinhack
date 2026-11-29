import "server-only";
import { askJson } from "@/lib/gemini/server";
import { cacheRead, cacheWrite, hashOf } from "@/lib/server-cache";
import type { PartCount } from "./types";
import type { Edits } from "./edit";

/**
 * Ask Gemini whether the wish differs from the real, complete object Espresso drew (fewer keys,
 * one string, no lid...) and, if so, which parts to keep fewer of and which to remove.
 * Null when nothing needs changing, or when Gemini is not available.
 */
export async function planEdits(wish: string, parts: PartCount[]): Promise<Edits | null> {
  if (!wish.trim() || parts.length === 0 || !process.env.GEMINI_API_KEY) return null;
  const name = `${hashOf(["edits", wish.toLowerCase(), parts])}.json`;
  const hit = await cacheRead("edits", name);
  if (hit) return JSON.parse(hit.toString()) as Edits | null;

  const list = parts.map((p) => `${p.name} x${p.count}`).join(", ");
  const answer = await askJson<{ needed?: boolean; keep?: { part?: string; count?: number }[]; remove?: string[] }>(
    `A person asked a drawing tool for: "${wish}".
The tool only draws real, complete objects, so it drew a normal one. Its drawn parts (name x count) are: ${list}.

Does the wish ask for something different from that normal object: fewer of some part (for example "a piano with 3 keys", "a guitar with one string", "a xylophone with 4 bars") or some part left out ("a drum kit with no cymbals")? Only count what the words clearly ask for. Colours, styles and sizes do not count.

If nothing needs changing, reply {"needed": false}.
Otherwise reply {"needed": true, "keep": [...], "remove": [...]}:
- keep: parts to keep fewer of, each {"part": exact name from the list, "count": how many to keep, less than drawn}. Put the main part the wish is about first. Then any parts that belong with it and must shrink to match (the black keys between three white keys: count them as a real keyboard would have).
- remove: exact names of parts to take out entirely.`,
  );

  let edits: Edits | null = null;
  if (answer?.needed) {
    const drawn = new Map(parts.map((p) => [p.name, p.count]));
    const keep = (answer.keep ?? [])
      .filter((k) => typeof k?.part === "string" && drawn.has(k.part) && Number.isFinite(k.count))
      .map((k) => ({ part: k.part as string, count: Math.max(0, Math.round(k.count as number)) }))
      .filter((k) => k.count < (drawn.get(k.part) ?? 0));
    const remove = (answer.remove ?? []).filter((p) => typeof p === "string" && drawn.has(p));
    if (keep.length || remove.length) edits = { keep, remove };
  }
  await cacheWrite("edits", name, JSON.stringify(edits));
  return edits;
}
