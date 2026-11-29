"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { arrangement } from "./arrangements";
import type { Design } from "@/lib/music/types";
import { SvgView } from "./SvgView";
import type { Edits } from "@/lib/music/edit";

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
  /** Which parts play and how, chosen along with the drawing. */
  design?: Design;
  /** Changes to the drawing for a wish that differs from the real object ("a piano with 3 keys"). */
  edits?: Edits;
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
    <div data-vibrate className="relative size-full">
      <SvgView
        svg={svg}
        className={`stage absolute inset-0 p-[5%] mix-blend-multiply ${photo && !isHero ? "under-photo" : ""}`}
        onReady={onReady}
      />
      {photo && (
        <svg viewBox={view} aria-hidden className="photo-reference pointer-events-none absolute inset-0 size-full p-[5%] mix-blend-multiply transition-opacity">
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
    <div className="relative flex size-full items-center justify-center overflow-hidden rounded-[32px] border border-carbon bg-paper-white">
      {item.snapshot && (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview
        <img src={item.snapshot} alt="" draggable={false} className="absolute inset-0 size-full object-cover opacity-50 grayscale" />
      )}
      <span className="relative px-[8%] text-center font-display text-[min(2rem,12cqi)] uppercase leading-[0.8]">{item.name}</span>
      {STATUS_TEXT[item.status] && (
        <span
          className={`sticker absolute bottom-[6%] left-1/2 -translate-x-1/2 ${item.status === "failed" ? "bg-ember" : "animate-pulse bg-sunburst"}`}
        >
          {STATUS_TEXT[item.status]}
        </span>
      )}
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
  /** Swap the hero for another object, keeping its place and track. */
  onSubstitute?: (id: string) => void;
  /** Which instruments replaced an earlier one and can switch back. */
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
                  className="block size-full cursor-pointer rounded-[32px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-carbon"
                >
                  <Face item={item} isHero={isHero} onPlayable={onDrawing && ((el) => onDrawing(item.id, el))} />
                </button>
              </div>
            </div>
          );
        })}
      {box && order[0] && onMute && onSubstitute && (() => {
        // The hero's own controls sit inside its top-right corner, so they can never cover a
        // neighbour in the collage.
        const heroId = order[0];
        const hero = slots[0];
        if (!hero) return null;
        const isMuted = !!muted?.[heroId];
        return (
          <div
            role="group"
            aria-label="Instrument controls"
            className="absolute z-30 flex gap-1.5"
            style={{ right: box.w - (hero.x + hero.side / 2) + 10, top: hero.y - hero.side / 2 + 10 }}
          >
            <button
              type="button"
              aria-pressed={isMuted}
              aria-label={isMuted ? "Unmute" : "Mute"}
              title={isMuted ? "Unmute" : "Mute"}
              onClick={() => onMute(heroId)}
              className="pill size-9 !p-0 aria-pressed:bg-sunburst aria-pressed:text-carbon"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
                {isMuted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
              </svg>
            </button>
            <button type="button" aria-label="Substitute" title="Substitute" onClick={() => onSubstitute(heroId)} className="pill size-9 !p-0">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 20h4L19 9l-4-4L4 16z" />
                <path d="M13.5 6.5l4 4" />
              </svg>
            </button>
            {canRestore?.[heroId] && onRestore && (
              <button type="button" aria-label="Switch back" title="Switch back" onClick={() => onRestore(heroId)} className="pill size-9 !p-0 hover:bg-mint-pop">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 7L4.5 11.5 9 16" />
                  <path d="M5 11.5h9a5 5 0 0 1 0 10h-3" />
                </svg>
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
          className="instrument absolute top-0 left-0 flex items-center justify-center rounded-[32px] border border-carbon bg-lavender text-carbon hover:bg-sunburst focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-carbon"
          style={{
            width: addSlot.side,
            height: addSlot.side,
            transform: `translate(${addSlot.x - addSlot.side / 2}px, ${addSlot.y - addSlot.side / 2}px) rotate(${addSlot.turn}deg)`,
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-10 stroke-current" strokeWidth={2} strokeLinecap="round">
            <path d="M12 4v16M4 12h16" />
          </svg>
        </button>
      )}
    </div>
  );
}
