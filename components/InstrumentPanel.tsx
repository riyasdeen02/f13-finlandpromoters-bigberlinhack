"use client";

import { useState } from "react";
import { BEATS, ROLES, type Role, type Track } from "@/lib/music/library";
import { TrackLane } from "./TrackLane";

const PROMPT: Record<Role, string> = {
  rhythm: "Beatbox the beat over one loop.",
  melody: "Hum the tune over one loop.",
  bass: "Hum the harmony over one loop.",
};

/** A 2px-bordered label button; reverse type when on. */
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
      className={`border-2 border-press-black px-13 py-1 text-xl leading-tight whitespace-nowrap ${
        on ? "bg-press-black text-paper-white" : "hover:bg-press-black hover:text-paper-white"
      } ${className}`}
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
    <div className="flex flex-wrap items-center gap-13">
      <button
        type="button"
        aria-pressed={recording}
        onClick={() => setRecording((r) => !r)}
        className={`flex items-center gap-6 border-2 border-press-black px-13 py-1 text-xl leading-tight ${
          recording ? "bg-press-black text-paper-white" : "hover:bg-press-black hover:text-paper-white"
        }`}
      >
        <span aria-hidden="true" className={`size-3 bg-tomo-red ${recording ? "animate-pulse" : ""}`} />
        {recording ? "Stop" : "Record"}
      </button>
      <span className="font-times text-caption">{PROMPT[role]}</span>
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
}: {
  name: string;
  role: Role;
  track: Track;
  onRole: (role: Role) => void;
  rhythmPreset: string;
  onRhythmPreset: (preset: string) => void;
}) {
  return (
    <section aria-label={`${name || "Instrument"} track`} className="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-13 pt-13 pb-[max(13px,env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center justify-between gap-13">
        <h2 className="min-w-0 truncate text-subheading leading-none">{name || "…"}</h2>
        <div className="flex flex-wrap items-center gap-6">
          <div role="group" aria-label="Role in the band" className="flex gap-6">
            {ROLES.map((r) => (
              <Chip key={r.id} on={role === r.id} onClick={() => onRole(r.id)}>
                {r.label}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      {/* The track, with what writes into it right above: this instrument's own take, or the band's song. */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-x-13 gap-y-6">
          <Take key={role} role={role} />
          {role === "rhythm" && (
            <label className="flex items-center gap-2 text-caption">
              Rhythm preset
              <select
                aria-label="Rhythm preset"
                value={rhythmPreset}
                onChange={(event) => onRhythmPreset(event.target.value)}
                className="max-w-40 border-2 border-press-black bg-paper-white px-2 py-1 text-sm"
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
