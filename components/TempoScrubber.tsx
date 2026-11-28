"use client";

import { useRef } from "react";

const MIN = 60;
const MAX = 180;
/** Pixels of ruler per BPM: a 30px swipe moves 10 BPM. */
const PX = 3;

/**
 * Tempo as a tape measure: the number sits over a ruler of ticks that slides under a fixed
 * marker. Drag sideways (or scroll, or use the arrow keys; Shift moves by 10) to change it.
 */
export function TempoScrubber({ bpm, onBpm }: { bpm: number; onBpm: (bpm: number) => void }) {
  const drag = useRef<{ x: number; bpm: number } | null>(null);
  const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n)));
  const set = (n: number) => {
    const next = clamp(n);
    if (next !== bpm) onBpm(next);
  };
  const end = () => {
    drag.current = null;
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Tempo"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={bpm}
      aria-valuetext={`${bpm} beats per minute`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, bpm };
      }}
      onPointerMove={(e) => {
        // Drag right to slow down, like pulling the tape: the ruler follows the finger.
        if (drag.current) set(drag.current.bpm - (e.clientX - drag.current.x) / PX);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onWheel={(e) => set(bpm + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY) / 25)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 1;
        const by: Record<string, number> = {
          ArrowRight: step,
          ArrowUp: step,
          ArrowLeft: -step,
          ArrowDown: -step,
          PageUp: 10,
          PageDown: -10,
        };
        if (e.key === "Home") set(MIN);
        else if (e.key === "End") set(MAX);
        else if (by[e.key] !== undefined) set(bpm + by[e.key]);
        else return;
        e.preventDefault();
      }}
      className="relative flex h-8 w-32 cursor-ew-resize touch-none flex-col items-center justify-start overflow-hidden border-2 border-press-black select-none sm:h-[37px] sm:w-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-press-black"
    >
      <span className="relative z-10 flex items-baseline gap-1 pt-px leading-none">
        <span className="text-base tabular-nums sm:text-xl">{bpm}</span>
        <span className="font-times text-[10px]">BPM</span>
      </span>
      {/* The ruler: a tick per BPM, taller every 5 and 10, sliding under the centre marker. */}
      <span
        aria-hidden="true"
        className="tempo-ruler absolute bottom-0 left-1/2 flex h-2.5 items-end"
        style={{ transform: `translateX(${-(bpm - MIN) * PX - PX / 2}px)` }}
      >
        {Array.from({ length: MAX - MIN + 1 }, (_, i) => {
          const v = MIN + i;
          return (
            <span
              key={v}
              className="shrink-0 border-l border-press-black"
              style={{ width: PX, height: v % 10 === 0 ? 10 : v % 5 === 0 ? 6 : 3, opacity: v % 10 === 0 ? 1 : 0.45 }}
            />
          );
        })}
      </span>
      <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-3 w-0.5 -translate-x-1/2 bg-tomo-red" />
    </div>
  );
}
