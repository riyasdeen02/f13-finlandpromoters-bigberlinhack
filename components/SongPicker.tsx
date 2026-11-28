import type { Song } from "@/lib/music/library";

/**
 * This instrument's song: its track becomes its role's part of it. "Use for all" gives the same
 * song to every instrument, each playing its own part.
 */
export function SongPicker({
  songs,
  song,
  onSong,
  onForAll,
  shared,
}: {
  songs: Song[];
  /** Id of this instrument's song, or null. */
  song: string | null;
  onSong: (id: string | null) => void;
  /** Missing when there is no other instrument to share with. */
  onForAll?: () => void;
  /** Every instrument already has this song. */
  shared: boolean;
}) {
  return (
    <div className="flex items-center gap-6">
      <label className="relative flex border-2 border-press-black">
        <span className="sr-only">Song</span>
        <select
          value={song ?? ""}
          onChange={(e) => onSong(e.target.value || null)}
          className="cursor-pointer appearance-none bg-transparent py-1 pr-9 pl-13 text-xl leading-tight outline-none"
        >
          <option value="">Pick a song</option>
          {songs.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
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
          disabled={!song}
          onClick={onForAll}
          className="font-times text-caption underline underline-offset-4 disabled:no-underline disabled:opacity-40"
        >
          Use for all
        </button>
      )}
    </div>
  );
}
