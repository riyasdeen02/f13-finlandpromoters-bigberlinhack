"use client";

import { useEffect, useRef } from "react";
import { DRUM_VOICES, LOOP_BARS, LOOP_BEATS, type Track } from "@/lib/music/library";

/** The drum voices a track uses, in vocabulary order: one row each. */
export const usedVoices = (track: Track) => [...new Set(track.notes.map((n) => n.pitch))].sort((a, b) => a - b);

const pct = (n: number) => `${n * 100}%`;

/** Beat lines (stronger on the bar) and note blocks, filling their parent. */
export function LoopNotes({ track, minHeight = 4 }: { track: Track; minHeight?: number }) {
  const beats = LOOP_BEATS;
  const drums = track.kind === "drums";
  const pitches = track.notes.map((n) => n.pitch);
  const voices = drums ? usedVoices(track) : [];
  const high = Math.max(...pitches, 72) + 1;
  const low = Math.min(...pitches, 60) - 1;
  const rows = drums ? Math.max(1, voices.length) : high - low + 1;
  // Melodies: higher notes sit higher, like a piano roll. Drums: one row per voice in use.
  const rowOf = (pitch: number) => (drums ? voices.indexOf(pitch) : high - pitch);
  return (
    <>
      {Array.from({ length: beats - 1 }, (_, i) => (
        <span
          key={i}
          className={`absolute inset-y-0 w-px ${(i + 1) % 4 === 0 ? "bg-carbon/45" : "bg-carbon/10"}`}
          style={{ left: pct((i + 1) / beats) }}
        />
      ))}
      {track.notes.map((n, i) => (
        <span
          key={i}
          className="absolute rounded-[2px] bg-voltage-violet"
          style={{
            // Ghost notes are drawn faint, accents solid.
            opacity: n.vel === undefined ? 1 : 0.25 + 0.75 * n.vel,
            left: pct(n.beat / beats),
            width: `max(2px, calc(${pct(n.len / beats)} - 2px))`,
            top: pct(rowOf(n.pitch) / rows),
            height: `max(${minHeight}px, calc(${pct(1 / rows)} - 1px))`,
          }}
        />
      ))}
    </>
  );
}

/** A line that travels across the track with the music, showing which note is sounding. */
function Playhead({ position }: { position: () => number }) {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const at = position();
      const el = line.current;
      if (el) {
        el.style.opacity = at < 0 ? "0" : "1";
        if (at >= 0) el.style.left = `${((at % LOOP_BEATS) / LOOP_BEATS) * 100}%`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [position]);
  return (
    <span ref={line} aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 -ml-px w-0.5 bg-ember opacity-0">
      <span className="absolute -top-px left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-ember" />
    </span>
  );
}

/**
 * One instrument's own track, drawn like a MIDI roll: bars and beats across, pitch (or drum) up.
 * Melodies use the notes' own range; drums get one row each.
 */
export function TrackLane({ track, position }: { track: Track; position?: () => number }) {
  return (
    <div className="flex overflow-hidden rounded-[20px] border border-carbon bg-paper-white">
      {track.kind === "drums" && track.notes.length > 0 && (
        <div className="flex flex-col border-r border-carbon bg-lavender px-2 py-1 text-[11px] font-bold leading-none">
          {usedVoices(track).map((v) => (
            <span key={v} className="flex flex-1 items-center whitespace-nowrap">
              {DRUM_VOICES[v].label}
            </span>
          ))}
        </div>
      )}
      <div
        className="relative flex-1 overflow-hidden"
        style={{ height: track.kind === "drums" ? Math.max(96, usedVoices(track).length * 16) : 96 }}
        role="img"
        aria-label={`${track.notes.length} notes over ${LOOP_BARS} bars`}
      >
        <LoopNotes track={track} />
        {position && <Playhead position={position} />}
        {track.notes.length === 0 && (
          <span className="absolute inset-0 flex items-center justify-center text-caption font-bold text-carbon/70">
            Record, or pick a song
          </span>
        )}
      </div>
    </div>
  );
}
