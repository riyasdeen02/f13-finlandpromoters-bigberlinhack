"use client";
import type { Engine } from "./engine";
import { Instrument } from "./instrument";
import type { Design } from "./types";

/** Ask which parts of a drawing are playable and wire it up as an instrument. */
export async function buildInstrument(
  engine: Engine,
  svg: SVGSVGElement,
  object: string,
): Promise<{ instrument: Instrument; design: Design } | { problem: string }> {
  const counts = new Map<string, number>();
  for (const g of svg.querySelectorAll<SVGGElement>("g[data-part]")) {
    const name = g.dataset.part ?? "";
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size === 0) return { problem: "No separate parts to play. Name one thing." };
  try {
    const response = await fetch("/api/design", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ object, parts: [...counts].map(([name, count]) => ({ name, count })) }),
    });
    if (!response.ok) throw new Error();
    const design: Design = await response.json();
    return { instrument: new Instrument(engine, svg, design), design };
  } catch {
    return { problem: "We could not work out how to play this." };
  }
}
