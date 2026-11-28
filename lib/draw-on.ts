"use client";
import { animate, stagger } from "animejs";
import { createDrawable } from "animejs/svg";

const NS = "http://www.w3.org/2000/svg";

/**
 * Make a drawing sketch itself in: each part's outline is traced, then its colour arrives.
 * The largest parts go first, so the object is recognisable early and the details land last.
 *
 * The motion runs on a temporary copy laid over the drawing. The real parts are only hidden
 * meanwhile, so they can be wired up and played from the first moment.
 * `style: "fade"` is the calmer version, for when several drawings appear at once.
 */
export function drawOn(svg: SVGSVGElement, style: "trace" | "fade" = "trace") {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const parts = [...svg.querySelectorAll<SVGGElement>(":scope > g[data-component-id]")];

  // Diagrams, charts and maps have no separate parts: they simply fade in.
  if (parts.length === 0) {
    animate(svg, { opacity: [0, 1], duration: 500, ease: "outQuad" });
    return;
  }

  const sized = parts
    .map((el) => {
      const box = el.getBBox();
      return { el, area: box.width * box.height };
    })
    .sort((a, b) => b.area - a.area);

  const sketch = document.createElementNS(NS, "g");
  sketch.setAttribute("class", "sketch");
  const copies = sized.map(({ el }) => {
    const copy = el.cloneNode(true) as SVGGElement;
    copy.removeAttribute("id");
    copy.removeAttribute("data-component-id");
    copy.removeAttribute("data-part");
    sketch.append(copy);
    return copy;
  });
  svg.append(sketch);
  svg.setAttribute("data-sketching", "");

  const done = () => {
    sketch.remove();
    svg.removeAttribute("data-sketching");
  };
  const gap = Math.min(12, 400 / copies.length); // the whole motion stays near one second

  if (style === "fade") {
    animate(copies, { opacity: [0, 1], duration: 420, delay: stagger(gap), ease: "outQuad", onComplete: done });
    return;
  }

  const width = (svg.viewBox.baseVal.width || 1000) / 500;
  const lines: SVGPathElement[] = [];
  for (const copy of copies) {
    for (const path of copy.querySelectorAll("path")) {
      path.setAttribute("stroke", path.getAttribute("fill") || "#000");
      path.setAttribute("stroke-width", String(width));
      path.setAttribute("fill-opacity", "0");
      lines.push(path);
    }
  }
  const each = Math.min(12, 400 / lines.length);
  animate(createDrawable(lines), { draw: ["0 0", "0 1"], duration: 460, delay: stagger(each), ease: "inOutQuad" });
  animate(lines, {
    "fill-opacity": [0, 1],
    duration: 320,
    delay: stagger(each, { start: 240 }),
    ease: "outQuad",
    onComplete: done,
  });
}
