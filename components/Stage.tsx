"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { arrangement } from "./arrangements";
import { SvgView } from "./SvgView";

export interface Instrument {
  id: string;
  /** What it is, once known ("a red espresso machine"). Empty while a picture is being read. */
  name: string;
  status: "looking" | "drawing" | "ready" | "failed";
  /** The picture the person took, shown until the drawing arrives. */
  snapshot?: string;
  /** Espresso's drawing (SVG source): what the instrument looks like on stage. */
  svg?: string;
  /** Espresso's photo that lies exactly over the drawing (data: URL). Kept hidden for now. */
  photo?: string;
  problem?: string;
}

const STATUS_TEXT: Record<Instrument["status"], string> = {
  looking: "Looking",
  drawing: "Drawing",
  ready: "",
  failed: "Could not draw this",
};

/**
 * The drawing as live SVG, like the main branch: its parts stay real elements that can be styled
 * and struck. The photo sits exactly over it, hidden, ready to fade in as the instrument plays.
 */
function Drawing({ svg, photo, isHero, onPlayable }: { svg: string; photo?: string; isHero: boolean; onPlayable?: (el: SVGSVGElement) => void }) {
  const [view, setView] = useState("0 0 1 1");
  const playable = useRef(onPlayable);
  useEffect(() => {
    playable.current = onPlayable;
  });
  const onReady = useCallback((el: SVGSVGElement) => {
    setView(el.getAttribute("viewBox") ?? "0 0 1 1");
    playable.current?.(el);
  }, []);
  return (
    <div className="relative size-full">
      <SvgView
        svg={svg}
        className={`stage absolute inset-0 p-[5%] mix-blend-multiply transition-opacity ${photo && !isHero ? "opacity-0" : ""}`}
        onReady={onReady}
      />
      {photo && (
        <svg viewBox={view} aria-hidden className="photo-reference pointer-events-none absolute inset-0 size-full p-[5%] transition-opacity">
          <image href={photo} width="100%" height="100%" preserveAspectRatio="none" style={{ opacity: isHero ? 0 : 1 }} />
        </svg>
      )}
    </div>
  );
}

/** What fills an instrument's square: the drawing, or a stand-in while it is made. */
function Face({ item, isHero, onPlayable }: { item: Instrument; isHero: boolean; onPlayable?: (el: SVGSVGElement) => void }) {
  if (item.svg) return <Drawing svg={item.svg} photo={item.photo} isHero={isHero} onPlayable={onPlayable} />;
  return (
    <div className="relative flex size-full items-center justify-center border border-press-black">
      {item.snapshot && (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview
        <img src={item.snapshot} alt="" draggable={false} className="absolute inset-0 size-full object-cover opacity-60 grayscale" />
      )}
      <span className="relative px-[6%] text-center text-[min(2rem,12cqi)] leading-tight">{item.name}</span>
      <span
        className={`absolute bottom-[4%] left-[5%] font-times text-caption ${item.status === "failed" ? "text-tomo-red" : "animate-pulse"}`}
      >
        {STATUS_TEXT[item.status]}
      </span>
    </div>
  );
}

/**
 * The instruments as a collage. Each count has its own hand-placed composition; the hero leads,
 * the rest drift to the edges. Pieces glide between compositions as instruments come and go.
 */
export function Stage({
  items,
  order,
  onHero,
  onAdd,
  onDrawing,
  muted,
  onMute,
  onSubstitute,
  canRestore,
  onRestore,
}: {
  /** In the order they were added. DOM order stays stable so moves animate. */
  items: Instrument[];
  /** Ids by slot: the first one is the hero. */
  order: string[];
  onHero: (id: string) => void;
  /** Opens the add bar. Missing when the band is full, so the add spot disappears. */
  onAdd?: () => void;
  /** A drawing is in the page as live SVG: make its parts playable. */
  onDrawing?: (id: string, el: SVGSVGElement) => void;
  muted?: Record<string, boolean>;
  onMute?: (id: string) => void;
  onSubstitute?: (id: string) => void;
  canRestore?: Record<string, boolean>;
  onRestore?: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBox({ w: width, h: height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The add spot takes the next free place in the composition, after every instrument.
  const slots = box ? arrangement(items.length + (onAdd ? 1 : 0), box.w, box.h) : [];
  const addSlot = onAdd ? slots[items.length] : undefined;
  // Every piece is laid out at hero size and scaled down, so moves stay on the compositor.
  const base = slots[0]?.side ?? 0;

  return (
    <div ref={ref} className="relative min-h-0 flex-1">
      {box &&
        items.map((item) => {
          const rank = Math.max(0, order.indexOf(item.id));
          const slot = slots[rank];
          const scale = slot.side / base;
          const isHero = rank === 0;
          return (
            <div
              key={item.id}
              data-hero={isHero || undefined}
              data-muted={muted?.[item.id] || undefined}
              className="instrument absolute top-0 left-0 [container-type:inline-size]"
              style={{
                width: base,
                height: base,
                zIndex: isHero ? 10 : 5 - rank,
                transform: `translate(${slot.x - base / 2}px, ${slot.y - base / 2}px) rotate(${slot.turn}deg) scale(${scale})`,
              }}
            >
              <div className="instrument-enter size-full">
                <button
                  type="button"
                  onClick={() => onHero(item.id)}
                  aria-pressed={isHero}
                  aria-label={item.name || "Instrument"}
                  className="block size-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-press-black"
                >
                  <Face item={item} isHero={isHero} onPlayable={onDrawing && ((el) => onDrawing(item.id, el))} />
                </button>
              </div>
            </div>
          );
        })}
      {box && order[0] && onMute && onSubstitute && (() => {
        const heroId = order[0];
        const heroSlot = slots[Math.max(0, order.indexOf(heroId))];
        if (!heroSlot) return null;
        return (
          <div
            role="group"
            aria-label="Instrument controls"
            className="absolute z-30 flex -translate-x-1/2 gap-2"
            style={{ left: heroSlot.x, top: Math.max(0, heroSlot.y - heroSlot.side / 2 - 42) }}
          >
            <button type="button" aria-pressed={!!muted?.[heroId]} onClick={() => onMute(heroId)} className="border-2 border-press-black bg-paper-white px-3 py-1 text-sm hover:bg-press-black hover:text-paper-white">
              {muted?.[heroId] ? "Muted" : "Mute"}
            </button>
            <button type="button" onClick={() => onSubstitute(heroId)} className="border-2 border-press-black bg-paper-white px-3 py-1 text-sm hover:bg-press-black hover:text-paper-white">
              Substitute
            </button>
            {canRestore?.[heroId] && onRestore && (
              <button type="button" onClick={() => onRestore(heroId)} className="border-2 border-press-black bg-paper-white px-3 py-1 text-sm hover:bg-press-black hover:text-paper-white">
                Switch back
              </button>
            )}
          </div>
        );
      })()}
      {box && addSlot && (
        <button
          type="button"
          aria-label="Add an instrument"
          aria-haspopup="dialog"
          onClick={onAdd}
          className="instrument absolute top-0 left-0 flex items-center justify-center border-2 border-press-black hover:bg-press-black hover:text-paper-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-press-black"
          style={{
            width: addSlot.side,
            height: addSlot.side,
            transform: `translate(${addSlot.x - addSlot.side / 2}px, ${addSlot.y - addSlot.side / 2}px) rotate(${addSlot.turn}deg)`,
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-8 stroke-current" strokeWidth={1.5}>
            <path d="M12 4v16M4 12h16" />
          </svg>
        </button>
      )}
    </div>
  );
}
