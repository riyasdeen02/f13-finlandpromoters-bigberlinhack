"use client";

import { useState } from "react";
import { BEATS, ROLES, type Role, type Track } from "@/lib/music/library";
import { TrackLane } from "./TrackLane";

const PROMPT: Record<Role, string> = {
  rhythm: "Beatbox the beat over one loop.",
  melody: "Hum the tune over one loop.",
  bass: "Hum the harmony over one loop.",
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

/** Record a take by voice to replace this instrument's part. Layout only: nothing is captured yet. */
function Take({ role }: { role: Role }) {
  const [recording, setRecording] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={recording}
        onClick={() => setRecording((r) => !r)}
        className="pill"
      >
        <span aria-hidden="true" className={`size-2.5 rounded-full bg-ember ${recording ? "animate-pulse" : ""}`} />
        {recording ? "Stop" : "Record"}
      </button>
      <span className="text-caption">{PROMPT[role]}</span>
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
  muted,
  onMute,
  onSubstitute,
  onRestore,
}: {
  name: string;
  role: Role;
  track: Track;
  onRole: (role: Role) => void;
  rhythmPreset: string;
  onRhythmPreset: (preset: string) => void;
  muted: boolean;
  onMute: () => void;
  /** Swap this instrument for another object, keeping its place and track. */
  onSubstitute: () => void;
  /** Go back to the instrument it replaced; missing when there is none. */
  onRestore?: () => void;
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
          <div role="group" aria-label="Instrument controls" className="flex gap-1.5">
            <button type="button" aria-pressed={muted} onClick={onMute} className="pill aria-pressed:bg-sunburst aria-pressed:text-carbon">
              {muted ? "Muted" : "Mute"}
            </button>
            <button type="button" onClick={onSubstitute} className="pill">
              Substitute
            </button>
            {onRestore && (
              <button type="button" onClick={onRestore} className="pill hover:bg-mint-pop">
                Switch back
              </button>
            )}
          </div>
        </div>
      </div>
      {/* The track, with what writes into it right above: this instrument's own take, or the band's song. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Take key={role} role={role} />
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
        <TrackLane track={track} />
      </div>
    </section>
  );
}
