import { DRUM_ROWS, LOOP_BARS, LOOP_BEATS, type Track } from "@/lib/music/library";

const pct = (n: number) => `${n * 100}%`;

/** Beat lines (stronger on the bar) and note blocks, filling their parent. */
export function LoopNotes({ track, minHeight = 4 }: { track: Track; minHeight?: number }) {
  const beats = LOOP_BEATS;
  const drums = track.kind === "drums";
  const pitches = track.notes.map((n) => n.pitch);
  const high = drums ? DRUM_ROWS.length - 1 : Math.max(...pitches, 72) + 1;
  const low = drums ? 0 : Math.min(...pitches, 60) - 1;
  const rows = high - low + 1;
  // Melodies: higher notes sit higher, like a piano roll. Drums: one row each, in DRUM_ROWS order.
  const rowOf = (pitch: number) => (drums ? pitch : high - pitch);
  return (
    <>
      {Array.from({ length: beats - 1 }, (_, i) => (
        <span
          key={i}
          className={`absolute inset-y-0 w-px ${(i + 1) % 4 === 0 ? "bg-press-black/40" : "bg-press-black/10"}`}
          style={{ left: pct((i + 1) / beats) }}
        />
      ))}
      {track.notes.map((n, i) => (
        <span
          key={i}
          className="absolute bg-press-black"
          style={{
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

/**
 * One instrument's own track, drawn like a MIDI roll: bars and beats across, pitch (or drum) up.
 * Melodies use the notes' own range; drums get one row each.
 */
export function TrackLane({ track }: { track: Track }) {
  return (
    <div className="flex border-2 border-press-black">
      {track.kind === "drums" && (
        <div className="flex flex-col justify-around border-r-2 border-press-black px-6 font-times text-caption">
          {DRUM_ROWS.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      )}
      <div className="relative h-24 flex-1 overflow-hidden" role="img" aria-label={`${track.notes.length} notes over ${LOOP_BARS} bars`}>
        <LoopNotes track={track} />
        {track.notes.length === 0 && (
          <span className="absolute inset-0 flex items-center justify-center font-times text-caption text-press-black/60">
            Record, or pick a song
          </span>
        )}
      </div>
    </div>
  );
}
