"use client";
import { useEffect, useRef } from "react";
import { sanitizeSvg } from "@/lib/espresso/svg";

/**
 * Puts a drawing into the page as real DOM, so its shapes can be styled,
 * animated or clicked. `onReady` hands you the live <svg> element.
 */
export function SvgView({
  svg,
  className,
  onReady,
}: {
  svg: string;
  className?: string;
  onReady?: (el: SVGSVGElement) => void;
}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    node.innerHTML = sanitizeSvg(svg);
    const el = node.querySelector("svg");
    if (!el) return;
    // Let CSS size it; the viewBox keeps the proportions.
    el.removeAttribute("width");
    el.removeAttribute("height");
    el.style.width = "100%";
    el.style.height = "100%";
    el.style.display = "block";
    onReady?.(el);
  }, [svg, onReady]);

  return <div ref={host} className={className} role="img" />;
}
