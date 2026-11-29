"use client";

import { BEATS, ROLES, type Role, type Track } from "@/lib/music/library";
import { TrackLane } from "./TrackLane";

const PROMPT: Record<Role, string> = {
  rhythm: "Press, beatbox, and it plays back.",
  melody: "Press, hum the tune, and it plays back.",
  bass: "Press, hum the harmony, and it plays back.",
};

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

/** Where a voice recording is: listening, or being worked out. */
export interface TakeState {
  phase: "idle" | "recording" | "working";
  /** Seconds recorded so far. */
  seconds: number;
  /** What is being picked up right now: a note name while humming, or "sound" while beatboxing. */
  hearing: string;
}

/**
 * Record a take by voice to replace this instrument's part. Press, hum or beatbox, and it
 * stops by itself when you go quiet (or press again), then plays straight back.
 */
function Take({
  role,
  take,
  problem,
  onRecord,
  onUndo,
}: {
  role: Role;
  take: TakeState;
  problem: string;
  onRecord: () => void;
  onUndo?: () => void;
}) {
  const busy = take.phase !== "idle";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={busy}
        disabled={take.phase === "working"}
        onClick={onRecord}
        className="pill"
      >
        <span aria-hidden="true" className={`size-2.5 rounded-full bg-ember ${busy ? "animate-pulse" : ""}`} />
        {take.phase === "working" ? "Working" : busy ? "Stop" : role === "rhythm" ? "Beatbox" : "Hum"}
      </button>
      {onUndo && !busy && (
        <button type="button" onClick={onUndo} className="min-h-6 px-1 text-caption font-bold underline decoration-1 underline-offset-4 hover:decoration-2">
          Undo take
        </button>
      )}
      <span className="text-caption" aria-live="polite">
        {take.phase === "recording" ? (
          <span className="font-bold tabular-nums">
            Listening, {take.seconds}s. {take.hearing ? `Hearing ${take.hearing}.` : "Nothing heard yet."}
          </span>
        ) : take.phase === "working" ? (
          "Writing down what it heard."
        ) : (
          problem || PROMPT[role]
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
  onUndo,
  harmony,
  onHarmony,
  position,
}: {
  name: string;
  role: Role;
  track: Track;
  /** Where the part shown comes from: this instrument's own take, a harmony written for the melody, or the song. */
  source: "take" | "harmony" | "song";
  take: TakeState;
  takeProblem: string;
  onRecord: () => void;
  /** Present when there is a take to go back from. */
  onUndo?: () => void;
  /** Where the loop is, in beats, or -1 when stopped: drives the line across the track. */
  position?: () => number;
  onRole: (role: Role) => void;
  rhythmPreset: string;
  onRhythmPreset: (preset: string) => void;
  /** This melody instrument plays the harmony instead of the tune (only one instrument does). */
  harmony: boolean;
  onHarmony: () => void;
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
          <Take key={role} role={role} take={take} problem={takeProblem} onRecord={onRecord} onUndo={onUndo} />
          {role === "melody" && (
            <button
              type="button"
              aria-pressed={harmony}
              onClick={onHarmony}
              title="Turn each note of this melody into a chord"
              className="pill aria-pressed:bg-mint-pop aria-pressed:text-carbon"
            >
              Harmony
            </button>
          )}
          {role === "rhythm" && (
            <label className="flex items-center gap-2 text-caption font-bold">
              Rhythm preset
              <select
                aria-label="Rhythm preset"
                value={rhythmPreset}
                onChange={(event) => onRhythmPreset(event.target.value)}
                className="field min-h-9 max-w-44 cursor-pointer px-3 py-1.5 text-sm font-bold"
              >
                <option value="">Song rhythm</option>
                {BEATS.map((beat) => <option key={beat.id} value={beat.id}>{beat.name} · {beat.bpm} BPM</option>)}
              </select>
            </label>
          )}
        </div>
        <TrackLane track={track} position={position} />
        {source === "harmony" && <p className="text-caption">Each note of the melody played as a chord, in the track&apos;s key.</p>}
      </div>
    </section>
  );
}
