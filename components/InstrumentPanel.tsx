"use client";

import { BEATS, LOOP_BARS, ROLES, type Role, type Track } from "@/lib/music/library";
import { TrackLane } from "./TrackLane";

/** Each role, when picked, wears its own sticker colour. */
const TONE: Record<Role, string> = {
  rhythm: "aria-pressed:bg-ember",
  melody: "aria-pressed:bg-lavender",
  bass: "aria-pressed:bg-mint-pop",
};

/** An outlined pill label button; filled when on. */
function Chip({
  on,
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`pill ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/** One level slider: the whole instrument, or one of its parts. */
function Level({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="flex items-center gap-3 text-caption font-bold">
      <span className="w-40 min-w-0 shrink-0 truncate first-letter:uppercase">{label}</span>
      <input
        type="range"
        min={0}
        max={1.5}
        step={0.05}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 min-w-0 flex-1 cursor-pointer"
      />
      <span className="w-10 shrink-0 text-right tabular-nums">{Math.round(value * 100)}%</span>
    </label>
  );
}

/** Where a voice recording is: listening, or being worked out. */
export interface TakeState {
  phase: "idle" | "recording" | "working";
  /** Seconds recorded so far. */
  seconds: number;
  /** What is being picked up right now: a note name while humming, or "sound" while beatboxing. */
  hearing: string;
  /** Which of the four bars is being recorded, from 1; 0 or absent while waiting for the first sound. */
  bar?: number;
  /** Seconds left of the count-in before a voice take starts; 0 or absent once it has. */
  countdown?: number;
  /** How the take is being made: by voice, or by playing the drawing (clicks and keys). */
  by?: "voice" | "hand";
}

/**
 * Record a take by voice to replace this instrument's part. Press, and at the first sound the
 * band comes in with the click; four bars later it stops by itself (or press again) and the
 * band plays on with the new part. Clear empties the track; Undo steps back.
 */
function Take({
  role,
  take,
  problem,
  onRecord,
  onPlayIn,
  onUndo,
  onClear,
}: {
  role: Role;
  take: TakeState;
  problem: string;
  /** Record by voice: a hummed tune. */
  onRecord: () => void;
  /** Record by playing the drawing itself: clicking its parts, or the keys shown on them. */
  onPlayIn: () => void;
  onUndo?: () => void;
  onClear?: () => void;
}) {
  const busy = take.phase !== "idle";
  // A rhythm is played in by hand, on the object's own parts. A tune can be hummed or played in.
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={busy}
        disabled={take.phase === "working"}
        onClick={busy && take.by === "hand" ? onPlayIn : role === "rhythm" ? onPlayIn : onRecord}
        className="pill"
      >
        <span aria-hidden="true" className={`size-2.5 rounded-full bg-ember ${busy ? "animate-pulse" : ""}`} />
        {take.phase === "working" ? "Working" : busy ? "Stop" : role === "rhythm" ? "Record" : "Hum"}
      </button>
      {role !== "rhythm" && !busy && (
        <button type="button" onClick={onPlayIn} className="pill">
          Play it in
        </button>
      )}
      {onUndo && !busy && (
        <button type="button" onClick={onUndo} className="min-h-6 px-1 text-caption font-bold underline decoration-1 underline-offset-4 hover:decoration-2">
          Undo
        </button>
      )}
      {onClear && !busy && (
        <button type="button" onClick={onClear} className="min-h-6 px-1 text-caption font-bold underline decoration-1 underline-offset-4 hover:decoration-2">
          Clear track
        </button>
      )}
      <span className="text-caption" aria-live="polite">
        {take.phase === "recording" ? (
          <span className="font-bold tabular-nums">
            {take.countdown
              ? `Get ready. Starts in ${take.countdown}.`
              : take.bar
              ? `Recording bar ${take.bar} of ${LOOP_BARS}.${take.hearing ? ` Hearing ${take.hearing}.` : ""}`
              : take.by === "hand"
                ? "Click the parts of the drawing or use the keys. It starts with your first hit."
                : "Listening. Start when you are ready."}
          </span>
        ) : take.phase === "working" ? (
          "Writing down what it heard."
        ) : (
          problem
        )}
      </span>
    </div>
  );
}

/**
 * The instrument in the middle: what it does in the band, a way to record its part by voice,
 * and its track (its part of the band's song until it records its own).
 */
export function InstrumentPanel({
  name,
  role,
  track,
  onRole,
  rhythmPreset,
  onRhythmPreset,
  source,
  take,
  takeProblem,
  onRecord,
  onPlayIn,
  onUndo,
  onClear,
  harmony,
  onHarmony,
  position,
  volume,
  parts,
  onVolume,
}: {
  name: string;
  role: Role;
  track: Track;
  /** Where the part shown comes from: this instrument's own take, a harmony written for the melody, or the song. */
  source: "take" | "harmony" | "song";
  take: TakeState;
  takeProblem: string;
  onRecord: () => void;
  onPlayIn: () => void;
  /** Present when there is a take to go back from. */
  onUndo?: () => void;
  /** Present when the track has notes to clear. */
  onClear?: () => void;
  /** Where the loop is, in beats, or -1 when stopped: drives the line across the track. */
  position?: () => number;
  onRole: (role: Role) => void;
  rhythmPreset: string;
  onRhythmPreset: (preset: string) => void;
  /** This melody instrument plays the harmony instead of the tune (only one instrument does). */
  harmony: boolean;
  onHarmony: () => void;
  /** How loud the instrument is and each of its parts; missing means as made. */
  volume?: { all: number; parts: Record<string, number> };
  /** The names of its playing parts. */
  parts: string[];
  onVolume: (part: string | null, value: number) => void;
}) {
  return (
    <section aria-label={`${name || "Instrument"} track`} className="mx-auto mb-[max(12px,env(safe-area-inset-bottom))] flex w-full max-w-3xl shrink-0 flex-col gap-3 rounded-[30px] border border-carbon bg-paper-white p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 truncate py-1 font-display text-subheading uppercase leading-[0.8] sm:text-heading-sm sm:leading-[0.8]">{name || "…"}</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Role in the band" className="flex gap-1.5">
            {ROLES.map((r) => (
              <Chip key={r.id} on={role === r.id} onClick={() => onRole(r.id)} className={`${TONE[r.id]} aria-pressed:text-carbon`}>
                {r.label}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      {/* The track, with what writes into it right above: this instrument's own take, or the band's song. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Take key={role} role={role} take={take} problem={takeProblem} onRecord={onRecord} onPlayIn={onPlayIn} onUndo={onUndo} onClear={onClear} />
          {role === "melody" && (
            <button
              type="button"
              role="switch"
              aria-label="Play chords instead of single notes"
              aria-checked={harmony}
              onClick={onHarmony}
              title="Play several notes together for every note you sang, so it sounds fuller"
              className="group ml-auto flex min-h-9 shrink-0 cursor-pointer items-center gap-2 text-caption font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-carbon"
            >
              {/* One note on the left (off), a tight stack of notes on the right (on): the lit one is what plays. */}
              <svg viewBox="0 0 12 16" aria-hidden className={`h-4 w-3 overflow-visible transition-opacity ${harmony ? "opacity-30" : ""}`}>
                <ellipse cx="4" cy="12.5" rx="3.2" ry="2.5" fill="currentColor" />
                <path d="M7 12.5V1" stroke="currentColor" strokeWidth="1.4" fill="none" />
              </svg>
              <span className="relative h-6 w-11 rounded-full border border-carbon bg-paper-white transition-colors group-aria-checked:bg-mint-pop">
                <span className="absolute top-0.5 left-0.5 size-4.5 rounded-full border border-carbon bg-carbon transition-transform group-aria-checked:translate-x-5" />
              </span>
              <svg viewBox="0 0 12 16" aria-hidden className={`h-4 w-3 overflow-visible transition-opacity ${harmony ? "" : "opacity-30"}`}>
                <ellipse cx="4" cy="12.5" rx="3.2" ry="2.5" fill="currentColor" />
                <ellipse cx="4" cy="7.5" rx="3.2" ry="2.5" fill="currentColor" />
                <ellipse cx="4" cy="2.5" rx="3.2" ry="2.5" fill="currentColor" />
                <path d="M7 12.5V1" stroke="currentColor" strokeWidth="1.4" fill="none" />
              </svg>
            </button>
          )}
          {role === "rhythm" && (
            <select
              aria-label="Rhythm preset"
              value={rhythmPreset}
              onChange={(event) => onRhythmPreset(event.target.value)}
              className="field ml-auto min-h-9 max-w-44 shrink-0 cursor-pointer px-3 py-1.5 text-sm font-bold"
            >
              <option value="">Song rhythm</option>
              {BEATS.map((beat) => <option key={beat.id} value={beat.id}>{beat.name} · {beat.bpm} BPM</option>)}
            </select>
          )}
        </div>
        <TrackLane track={track} position={position} />
        {source === "harmony" && <p className="text-caption">Every note you sang now plays with matching notes, so it sounds fuller.</p>}
        {/* Levels: the whole instrument, then each part that plays, so a loud cymbal can come down on its own. */}
        <details className="group">
          <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 text-caption font-bold underline decoration-1 underline-offset-4 hover:decoration-2 [&::-webkit-details-marker]:hidden">
            Volume
            <span aria-hidden="true" className="transition-transform group-open:rotate-90">›</span>
          </summary>
          <div className="mt-1 flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
            <Level label="Whole instrument" value={volume?.all ?? 1} onChange={(value) => onVolume(null, value)} />
            {parts.length > 1 && parts.map((part) => <Level key={part} label={part} value={volume?.parts[part] ?? 1} onChange={(value) => onVolume(part, value)} />)}
          </div>
        </details>
      </div>
    </section>
  );
}
