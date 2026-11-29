/**
 * Espresso only draws real, complete things: ask for "a piano with 3 keys" and it draws a whole
 * keyboard. Gemini compares the wish with the parts that were drawn and plans edits; this file
 * applies them to the live drawing, using its named part groups. Shared by server and browser.
 */

export interface Edits {
  /** Parts to keep fewer of. The first is the main part the wish is about; it sets the region the others are kept in. */
  keep: { part: string; count: number }[];
  /** Parts to take out entirely. */
  remove: string[];
}

/** Part counts after the edits, for designing the instrument the person will actually see. */
export function editedCounts(parts: { name: string; count: number }[], edits: Edits) {
  const keep = new Map(edits.keep.map((k) => [k.part, k.count]));
  return parts
    .filter((p) => !edits.remove.includes(p.name))
    .map((p) => ({ name: p.name, count: Math.min(p.count, keep.get(p.name) ?? p.count) }));
}

/** A group's box in the drawing's own coordinates, whatever transforms sit between them. */
function boxIn(svg: SVGSVGElement, g: SVGGraphicsElement) {
  const b = g.getBBox();
  const to = svg.getScreenCTM()?.inverse().multiply(g.getScreenCTM() ?? new DOMMatrix());
  const corners = [
    [b.x, b.y],
    [b.x + b.width, b.y],
    [b.x, b.y + b.height],
    [b.x + b.width, b.y + b.height],
  ].map(([x, y]) => (to ? new DOMPoint(x, y).matrixTransform(to) : new DOMPoint(x, y)));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/**
 * Apply the edits in the browser, before the drawing is wired up to play.
 * The main part keeps its middle run of pieces (neighbours, like three adjacent keys); related
 * parts keep only pieces inside that run; then the picture is cropped to what is left.
 */
export function applyEdits(svg: SVGSVGElement, edits: Edits) {
  const groups = (part: string) =>
    [...svg.querySelectorAll<SVGGElement>("g[data-part]")].filter((g) => g.dataset.part === part);

  for (const part of edits.remove) for (const g of groups(part)) g.remove();

  let region: { x: number; y: number; w: number; h: number } | null = null;
  let horizontal = true;
  edits.keep.forEach(({ part, count }, i) => {
    const pieces = groups(part).map((g) => ({ g, b: boxIn(svg, g) }));
    if (pieces.length === 0) return;
    const centre = (o: (typeof pieces)[number]) => (horizontal ? o.b.x + o.b.w / 2 : o.b.y + o.b.h / 2);
    if (i === 0) {
      const xs = pieces.map((o) => o.b.x + o.b.w / 2);
      const ys = pieces.map((o) => o.b.y + o.b.h / 2);
      horizontal = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
    }
    let candidates = pieces;
    if (i > 0 && region) {
      const r = region;
      const lo = horizontal ? r.x : r.y;
      const hi = horizontal ? r.x + r.w : r.y + r.h;
      candidates = pieces.filter((o) => centre(o) >= lo && centre(o) <= hi);
    }
    candidates.sort((a, b) => centre(a) - centre(b));
    const start = Math.max(0, Math.floor((candidates.length - count) / 2));
    const kept = new Set(candidates.slice(start, start + count).map((o) => o.g));
    for (const o of pieces) if (!kept.has(o.g)) o.g.remove();
    if (i === 0) {
      const boxes = pieces.filter((o) => kept.has(o.g)).map((o) => o.b);
      if (boxes.length) {
        const x = Math.min(...boxes.map((b) => b.x));
        const y = Math.min(...boxes.map((b) => b.y));
        region = {
          x,
          y,
          w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
          h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
        };
      }
    }
  });

  // Crop to the kept part (plus a margin), so it fills the frame; everything around it is cut.
  if (region) {
    const r = region as { x: number; y: number; w: number; h: number };
    const pad = Math.max(r.w, r.h) * 0.12;
    svg.setAttribute("viewBox", `${r.x - pad} ${r.y - pad} ${r.w + pad * 2} ${r.h + pad * 2}`);
    svg.style.overflow = "hidden";
  }
}
