import { BEATS, type Pick, type Role, SONGS } from "@/lib/music/library";

/**
 * What this instrument plays. Rhythm instruments get genre beats first, then songs (a song's
 * drum part); melody and bass get songs. "Use for all" shares the pick with every instrument
 * it suits: a beat with the other rhythm instruments, a song with the rest of the band.
 */
export function SongPicker({
  role,
  pick,
  onPick,
  onForAll,
  shared,
}: {
  role: Role;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
  /** Missing when no other instrument could take this pick. */
  onForAll?: () => void;
  /** Every instrument it suits already has it. */
  shared: boolean;
}) {
  const drums = role === "rhythm";
  // A beat picked while this was a rhythm instrument does not apply to melody or bass.
  const value = pick?.startsWith("beat:") && !drums ? "" : (pick ?? "");
  const songs = SONGS.map((s) => (
    <option key={s.id} value={`song:${s.id}`}>
      {s.name}
    </option>
  ));

  return (
    <div className="flex items-center gap-6">
      <label className="relative flex border-2 border-press-black">
        <span className="sr-only">{drums ? "Beat or song" : "Song"}</span>
        <select
          value={value}
          onChange={(e) => onPick((e.target.value || null) as Pick | null)}
          className="cursor-pointer appearance-none bg-transparent py-1 pr-9 pl-13 text-xl leading-tight outline-none"
        >
          <option value="">{drums ? "Pick a beat" : "Pick a song"}</option>
          {drums ? (
            <>
              <optgroup label="Beats">
                {BEATS.map((b) => (
                  <option key={b.id} value={`beat:${b.id}`}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Songs">{songs}</optgroup>
            </>
          ) : (
            songs
          )}
        </select>
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-13 size-3 -translate-y-1/2 fill-none stroke-current"
          strokeWidth={1.5}
        >
          <path d="M2 4l4 4 4-4" />
        </svg>
      </label>
      {onForAll && shared && <span className="font-times text-caption">On every instrument</span>}
      {onForAll && !shared && (
        <button
          type="button"
          disabled={!value}
          onClick={onForAll}
          className="font-times text-caption underline underline-offset-4 disabled:no-underline disabled:opacity-40"
        >
          Use for all
        </button>
      )}
    </div>
  );
}
