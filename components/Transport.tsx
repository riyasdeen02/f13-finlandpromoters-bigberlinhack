"use client";

import { useEffect, useState } from "react";
import { LOOP_BARS } from "@/lib/music/library";
import { TempoScrubber } from "./TempoScrubber";

function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
      {playing ? <rect x="3" y="3" width="10" height="10" rx="2" /> : <path d="M4.5 2.8v10.4c0 .6.6.9 1.1.6l8-5.2c.4-.3.4-.9 0-1.2l-8-5.2c-.5-.3-1.1 0-1.1.6z" />}
    </svg>
  );
}

function MetronomeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[22px] fill-none stroke-current" strokeWidth={1.75} strokeLinejoin="round">
      <path d="M9 3h6l4 18H5z" />
      <path d="M8 16h8" />
      <path d="M12 16l5-10" strokeLinecap="round" />
    </svg>
  );
}

/** Where the loop is: one thin cell per beat, grouped by bar; the beat being played is lit. */
function StepCounter({ playing, position }: { playing: boolean; position: () => number }) {
  const [step, setStep] = useState(0);
  const beats = LOOP_BARS * 4;

  // Follow the audio clock, so the lit beat is the one you hear.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const follow = () => {
      const at = position();
      if (at >= 0) setStep(Math.floor(at) % beats);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      setStep(0);
    };
  }, [playing, position, beats]);

  return (
    <div
      role="progressbar"
      aria-label="Position in the loop"
      aria-valuemin={1}
      aria-valuemax={beats}
      aria-valuenow={step + 1}
      aria-valuetext={`Bar ${Math.floor(step / 4) + 1}, beat ${(step % 4) + 1}`}
      className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto sm:flex-1"
    >
      {Array.from({ length: LOOP_BARS }, (_, bar) => (
        <div key={bar} className="flex flex-1 gap-[3px]">
          {Array.from({ length: 4 }, (_, beat) => {
            const i = bar * 4 + beat;
            const now = playing && i === step;
            return (
              <span
                key={beat}
                className={`h-1.5 flex-1 rounded-full ${now ? "bg-ember" : beat === 0 ? "bg-carbon/60" : "bg-carbon/25"}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The song's own controls: play everything, tempo, click. */
export function Transport({
  playing,
  bpm,
  metronome,
  onPlay,
  onBpm,
  onMetronome,
  position,
}: {
  playing: boolean;
  bpm: number;
  metronome: boolean;
  onPlay: () => void;
  onBpm: (bpm: number) => void;
  onMetronome: () => void;
  /** Beats since the loop started, or -1 when stopped. */
  position: () => number;
}) {
  return (
    <header className="mx-auto flex w-full max-w-3xl shrink-0 flex-wrap items-center justify-center gap-2 pt-[max(12px,env(safe-area-inset-top))] pb-3 sm:flex-nowrap sm:gap-3">
      <button
        type="button"
        aria-pressed={playing}
        onClick={onPlay}
        className="pill pill-cta min-h-10 px-4 sm:min-w-28 aria-pressed:bg-ember aria-pressed:text-carbon"
      >
        <PlayIcon playing={playing} />
        {playing ? "Stop" : "Play"}
      </button>

      <TempoScrubber bpm={bpm} onBpm={onBpm} />

      <button
        type="button"
        aria-pressed={metronome}
        onClick={onMetronome}
        aria-label="Metronome"
        title="Metronome"
        className="pill size-10 min-h-0 p-0 aria-pressed:bg-sunburst aria-pressed:text-carbon"
      >
        <MetronomeIcon />
      </button>

      <StepCounter playing={playing} position={position} />
    </header>
  );
}
