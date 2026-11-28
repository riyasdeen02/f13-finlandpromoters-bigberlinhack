"use client";
import DOMPurify from "dompurify";

/** Clean an SVG string so it is safe to put straight into the page. */
export function sanitizeSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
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
