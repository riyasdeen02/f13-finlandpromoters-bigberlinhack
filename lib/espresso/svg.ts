"use client";
import DOMPurify from "dompurify";

/**
 * Drawings arrive as one <g data-component-id> per part, with the part's
 * name in a comment ("basket", "wheel rim"). Copy that name to a
 * `data-part` attribute so it survives cleaning and CSS/JS can use it.
 */
function nameParts(svg: string): string {
  return svg.replace(
    /(<g\b[^>]*\bdata-component-id="[^"]*")([^>]*>\s*(?:<g\b[^>]*>\s*)?<!--\s*([^<>]*?)\s*-->)/g,
    (_, open, rest, name) => `${open} data-part="${name.replace(/"/g, "&quot;")}"${rest}`,
  );
}

/** The named parts of a drawing that is already in the page. */
export function getParts(el: SVGSVGElement): { name: string; el: SVGGElement }[] {
  return [...el.querySelectorAll<SVGGElement>("g[data-part]")].map((g) => ({
    name: g.dataset.part ?? "",
    el: g,
  }));
}

/** Clean an SVG string so it is safe to put straight into the page. */
export function sanitizeSvg(svg: string): string {
  return DOMPurify.sanitize(nameParts(svg), {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
}

/** Use an SVG as an image source: <img src={svgToDataUrl(svg)} />. */
export function svgToDataUrl(svg: string): string {
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

export function downloadSvg(svg: string, name = "drawing") {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.svg` });
  a.click();
  URL.revokeObjectURL(url);
}
