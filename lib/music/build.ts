"use client";
import type { Engine } from "./engine";
import { Instrument } from "./instrument";
import type { Design } from "./types";

/**
 * Wire a drawing up as an instrument. With a design already chosen (as `/api/instrument`
 * returns), that is used; otherwise the server is asked which parts are playable.
 */
export async function buildInstrument(
  engine: Engine,
  svg: SVGSVGElement,
  object: string,
  ready?: Design,
): Promise<{ instrument: Instrument; design: Design } | { problem: string }> {
  if (ready?.voices.length) return { instrument: new Instrument(engine, svg, ready, object), design: ready };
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
    return { instrument: new Instrument(engine, svg, design, object), design };
  } catch {
    return { problem: "We could not work out how to play this." };
  }
}
