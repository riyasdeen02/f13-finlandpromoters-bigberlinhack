"use client";

import { useEffect, useState } from "react";
import { LOOP_BARS } from "@/lib/music/library";

const MIN_BPM = 60;
const MAX_BPM = 180;

function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
      {playing ? <rect x="3" y="3" width="10" height="10" /> : <path d="M4 2.5v11l9-5.5z" />}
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

/**
 * Where the loop is: one thin cell per beat, grouped by bar. While playing, the current beat
 * steps along at the tempo (visual only until sound is wired in).
 */
function StepCounter({ playing, bpm }: { playing: boolean; bpm: number }) {
  const [step, setStep] = useState(0);
  const beats = LOOP_BARS * 4;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % beats), 60_000 / bpm);
    return () => {
      clearInterval(timer);
      setStep(0);
    };
  }, [playing, bpm, beats]);

  return (
    <div
      role="progressbar"
      aria-label="Position in the loop"
      aria-valuemin={1}
      aria-valuemax={beats}
      aria-valuenow={step + 1}
      aria-valuetext={`Bar ${Math.floor(step / 4) + 1}, beat ${(step % 4) + 1}`}
      className="flex min-w-0 basis-full items-center gap-6 sm:basis-auto sm:flex-1"
    >
      {Array.from({ length: LOOP_BARS }, (_, bar) => (
        <div key={bar} className="flex flex-1 gap-0.5">
          {Array.from({ length: 4 }, (_, beat) => {
            const i = bar * 4 + beat;
            const now = playing && i === step;
            return (
              <span
                key={beat}
                className={`h-1 flex-1 ${now ? "bg-tomo-red" : beat === 0 ? "bg-press-black/50" : "bg-press-black/20"}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The song's own controls: play everything, tempo, click. Layout only for now. */
export function Transport({
  playing,
  bpm,
  metronome,
  onPlay,
  onBpm,
  onMetronome,
}: {
  playing: boolean;
  bpm: number;
  metronome: boolean;
  onPlay: () => void;
  onBpm: (bpm: number) => void;
  onMetronome: () => void;
}) {
  const clamp = (n: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n)));
  return (
    <header className="mx-auto flex w-full max-w-3xl shrink-0 flex-wrap items-center justify-center gap-6 sm:flex-nowrap sm:gap-13 pt-[max(13px,env(safe-area-inset-top))] pb-13">
      <button
        type="button"
        aria-pressed={playing}
        onClick={onPlay}
        className={`flex items-center justify-center gap-6 border-2 border-press-black px-13 py-1 text-base leading-tight sm:min-w-28 sm:text-xl ${
          playing ? "bg-press-black text-paper-white" : "hover:bg-press-black hover:text-paper-white"
        }`}
      >
        <PlayIcon playing={playing} />
        {playing ? "Stop" : "Play"}
      </button>

      <div className="flex items-center border-2 border-press-black text-base leading-tight sm:text-xl">
        <button type="button" aria-label="Slower" onClick={() => onBpm(clamp(bpm - 1))} className="px-6 py-1 hover:bg-press-black hover:text-paper-white sm:px-13">
          −
        </button>
        <input
          type="number"
          aria-label="Tempo in BPM"
          min={MIN_BPM}
          max={MAX_BPM}
          value={bpm}
          onChange={(e) => onBpm(clamp(Number(e.target.value) || bpm))}
          className="w-12 bg-transparent text-center tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="pr-1 font-times text-caption">BPM</span>
        <button type="button" aria-label="Faster" onClick={() => onBpm(clamp(bpm + 1))} className="px-6 py-1 hover:bg-press-black hover:text-paper-white sm:px-13">
          +
        </button>
      </div>

      <button
        type="button"
        aria-pressed={metronome}
        onClick={onMetronome}
        aria-label="Metronome"
        title="Metronome"
        className={`flex size-8 items-center justify-center border-2 border-press-black sm:size-[37px] ${
          metronome ? "bg-press-black text-paper-white" : "hover:bg-press-black hover:text-paper-white"
        }`}
      >
        <MetronomeIcon />
      </button>

      <StepCounter playing={playing} bpm={bpm} />
    </header>
  );
}
