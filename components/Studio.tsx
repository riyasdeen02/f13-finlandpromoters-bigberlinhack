"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DrawError, draw } from "@/lib/espresso/client";
import { BEATS, SONGS, type Pick, type Role, guessRole, resolvePick } from "@/lib/music/library";
import { buildInstrument } from "@/lib/music/build";
import { Engine } from "@/lib/music/engine";
import { Player } from "@/lib/music/player";
import { MAX_INSTRUMENTS } from "./arrangements";
import { InstrumentPanel } from "./InstrumentPanel";
import { type Instrument, Stage } from "./Stage";
import { Suggestions } from "./Suggestions";
import { Transport } from "./Transport";

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 fill-none stroke-current" strokeWidth={1.75}>
      <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** Shrink a camera photo to a small JPEG data URL: quick to upload, well under Espresso's 5 MB. */
async function shrinkPhoto(file: File, max = 1024): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Ask Gemini what object a photo shows. */
async function identify(picture: string): Promise<string> {
  const response = await fetch("/api/identify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: picture.split(",")[1], mime: "image/jpeg" }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.name !== "string") {
    throw new Error(body?.error?.message ?? "The picture could not be read.");
  }
  return body.name;
}

/** Ids for instruments. crypto.randomUUID only exists on https and localhost, not on a LAN address. */
let lastId = 0;
const newId = () => `i${Date.now().toString(36)}${(lastId++).toString(36)}`;

interface BandTrack {
  id: string;
  name: string;
  pick: Pick | null;
  bpm: number;
  rhythmPreset: string;
}

export default function Studio() {
  const [name, setName] = useState("");
  const [items, setItems] = useState<Instrument[]>([]);
  // Slot order: the first id is the hero in the middle.
  const [order, setOrder] = useState<string[]>([]);
  const heroId = order[0];
  const heroIdRef = useRef<string | undefined>(heroId);
  useLayoutEffect(() => {
    heroIdRef.current = heroId;
  }, [heroId]);
  // Each instrument's role in the band, when the person changed it from the guess.
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [tracks, setTracks] = useState<BandTrack[]>([{ id: "track1", name: "Track 1", pick: null, bpm: 100, rhythmPreset: "" }]);
  const [activeTrackId, setActiveTrackId] = useState("track1");
  const [muted, setMuted] = useState<Record<string, boolean>>({});
  // The transport. Sound is synthesized until the objects' own sounds are wired in.
  const [playing, setPlaying] = useState(false);
  const [bpm, setBpm] = useState(100);
  const [metronome, setMetronome] = useState(false);
  const [substituteId, setSubstituteId] = useState<string | null>(null);
  const [previous, setPrevious] = useState<Record<string, { item: Instrument; role?: Role; muted: boolean }[]>>({});
  const file = useRef<HTMLInputElement>(null);
  const full = items.length >= MAX_INSTRUMENTS;
  const empty = items.length === 0;

  // Free snapshot previews when the studio goes away.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(
    () => () => {
      for (const i of itemsRef.current) if (i.snapshot) URL.revokeObjectURL(i.snapshot);
    },
    [],
  );

  // Development only: ?seed=N puts N stand-in instruments on stage (and ?song=id gives them a song), for checking layouts.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const n = Number(new URLSearchParams(location.search).get("seed"));
    if (!n) return;
    const names = ["a drum kit", "a rubber duck", "a washing machine", "a guitar", "a toaster", "a kalimba"];
    const seeded = names.slice(0, Math.min(n, MAX_INSTRUMENTS)).map((name) => ({
      id: newId(),
      name,
      status: "ready" as const,
    }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off dev seeding from the URL
    setItems(seeded);
    setOrder(seeded.map((i) => i.id).reverse());
    const song = new URLSearchParams(location.search).get("song");
    if (song) {
      const picked = SONGS.find((s) => s.id === song);
      setTracks([{ id: "track1", name: picked?.name ?? "Track 1", pick: `song:${song}` as Pick, bpm: 100, rhythmPreset: "" }]);
    }
  }, []);

  const update = (id: string, patch: Partial<Instrument>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const substituteByName = (id: string, thing: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    setPrevious((all) => ({
      ...all,
      [id]: [...(all[id] ?? []), { item, role: roles[id], muted: !!muted[id] }],
    }));
    void drawInto(id, thing);
  };

  const restorePrevious = (id: string) => {
    const stack = previous[id];
    const item = items.find((i) => i.id === id);
    const old = stack?.at(-1);
    if (!item || !old) return;
    setItems((all) => all.map((i) => (i.id === id ? old.item : i)));
    setPrevious((all) => ({ ...all, [id]: stack.slice(0, -1) }));
    setRoles((all) => {
      const next = { ...all };
      if (old.role) next[id] = old.role;
      else delete next[id];
      return next;
    });
    setMuted((all) => ({ ...all, [id]: old.muted }));
  };

  /** Put a new instrument on stage straight away; it becomes the hero while it is made. */
  const place = (item: Omit<Instrument, "id">) => {
    const id = newId();
    setItems((list) => [...list, { id, ...item }]);
    setOrder((ids) => [id, ...ids]);
    return id;
  };

  /** Ask Espresso for the drawing (and its photo). With a picture, it draws that exact object. */
  const drawInto = async (id: string, thing: string, picture?: string) => {
    update(id, { status: "drawing", ...(thing ? { name: thing } : {}) });
    try {
      const drawing = await draw({ request: thing, image: picture, photo: true });
      update(id, { status: "ready", svg: drawing.svg, photo: drawing.photo?.dataUrl });
    } catch (e) {
      update(id, { status: "failed", problem: e instanceof DrawError ? e.message : undefined });
    }
  };

  const addByName = (thing: string) => {
    if (full) return;
    const id = place({ name: thing, status: "drawing" });
    setName("");
    void drawInto(id, thing);
  };

  /**
   * A photo goes straight to Espresso as the reference image, so the drawing is of this very
   * object. Gemini names it at the same time, for the heading and the role guess; if that fails
   * the drawing still comes.
   */
  const addByPicture = async (picked: File | undefined, replaceId?: string | null) => {
    if (!picked || (!replaceId && full)) return;
    const old = replaceId ? items.find((item) => item.id === replaceId) : undefined;
    const id = replaceId ?? place({ name: "", status: "drawing", snapshot: URL.createObjectURL(picked) });
    if (replaceId) {
      if (old) setPrevious((all) => ({
        ...all,
        [id]: [...(all[id] ?? []), { item: old, role: roles[id], muted: !!muted[id] }],
      }));
      update(id, { name: "", status: "drawing", snapshot: URL.createObjectURL(picked) });
    }
    let picture: string;
    try {
      picture = await shrinkPhoto(picked);
    } catch {
      update(id, { status: "failed", problem: "That picture could not be read." });
      return;
    }
    const thing = await identify(picture).catch(() => "your object");
    await drawInto(id, thing, picture);
  };

  /** Bring an instrument to the middle: it swaps places with the current hero, nothing else moves. */
  const toHero = (id: string) =>
    setOrder((ids) => {
      const at = ids.indexOf(id);
      if (at <= 0) return ids;
      const next = [...ids];
      [next[0], next[at]] = [next[at], next[0]];
      return next;
    });

  const heroItem = items.find((i) => i.id === order[0]);
  const roleOf = (item: Instrument) => roles[item.id] ?? guessRole(item.name);
  const activeTrack = tracks.find((track) => track.id === activeTrackId) ?? tracks[0];
  const pickForRole = (role: Role) =>
    role === "rhythm" && activeTrack?.rhythmPreset
      ? `beat:${activeTrack.rhythmPreset}` as Pick
      : activeTrack?.pick;
  const setTrackBpm = (next: number) => {
    setBpm(next);
    setTracks((all) => all.map((track) => track.id === activeTrackId ? { ...track, bpm: next } : track));
  };
  const setTrackRhythm = (preset: string) => {
    const beat = BEATS.find((item) => item.id === preset);
    setTracks((all) => all.map((track) => track.id === activeTrackId
      ? { ...track, rhythmPreset: preset, ...(beat ? { bpm: beat.bpm } : {}) }
      : track));
    if (beat) setBpm(beat.bpm);
  };

  // Playback. Audio may only start after a tap, so the player is made on the first Play.
  const player = useRef<Player | null>(null);
  const position = useCallback(() => player.current?.position() ?? -1, []);
  const parts = items.map((item) => {
    const role = roleOf(item);
    return { role, track: resolvePick(pickForRole(role), role), muted: !!muted[item.id] };
  });
  useEffect(() => {
    player.current?.set(parts, bpm, metronome);
  });
  useEffect(() => {
    if (playing && player.current) {
      player.current.set(parts, bpm, metronome);
      player.current.start();
    } else player.current?.stop();
    // Only start or stop here; the effect above keeps parts, tempo and click up to date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  useEffect(() => () => player.current?.close(), []);

  // Playing the drawings by hand, as on main: Gemini picks the playable parts and how they
  // sound; ElevenLabs makes the sounds when a key is set, otherwise a synth stands in.
  const engine = useRef<Engine | null>(null);
  const wired = useRef(new WeakSet<SVGSVGElement>());
  const onDrawing = useCallback(
    async (id: string, el: SVGSVGElement) => {
      if (wired.current.has(el)) return;
      wired.current.add(el);
      const name = itemsRef.current.find((i) => i.id === id)?.name || "the object in the photo";
      const sound = (engine.current ??= new Engine());
      el.addEventListener("pointerdown", () => sound.wake());
      const built = await buildInstrument(sound, el, name);
      if ("problem" in built || !el.isConnected) return;
      built.instrument.listen(el, undefined, () => heroIdRef.current === id);
      if (built.design.samples) for (const v of built.design.voices) void built.instrument.loadSound(v.part);
    },
    [],
  );

  // Spotlight-style add bar, opened from the add spot in the collage or Cmd/Ctrl+K.
  const spotlight = useRef<HTMLDialogElement>(null);
  const trackPicker = useRef<HTMLDialogElement>(null);
  const openAdd = () => {
    if (!full) {
      setSubstituteId(null);
      setName("");
      spotlight.current?.showModal();
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !empty && !full) {
        e.preventDefault();
        spotlight.current?.showModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [empty, full]);

  /** The text field and camera button; big in the middle when empty, and inside the spotlight later. */
  const addForm = (inDialog: boolean) => (
    <div data-add className={`flex w-full flex-col gap-6 ${inDialog ? "" : "max-w-xl"}`}>
      <label
        htmlFor={inDialog ? "thing-more" : "thing"}
        className={inDialog ? "text-subheading leading-none" : "text-[clamp(40px,9vw,64px)] leading-none tracking-[-0.02em]"}
      >
        {inDialog && substituteId ? "Substitute instrument" : "Add an instrument"}
      </label>
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const thing = name.trim();
            if (!thing) return;
            if (inDialog && substituteId) {
              substituteByName(substituteId, thing);
              setSubstituteId(null);
            } else addByName(thing);
            spotlight.current?.close();
          }}
          className={`flex w-full border-2 border-press-black ${inDialog ? "paper" : ""}`}
        >
          <input
            id={inDialog ? "thing-more" : "thing"}
            autoComplete="off"
            autoFocus={inDialog}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                e.currentTarget
                  .closest("[data-add]")
                  ?.querySelector<HTMLElement>("[aria-label=Suggestions] button")
                  ?.focus();
              }
            }}
            className="min-w-0 flex-1 bg-transparent px-13 py-6 text-subheading leading-tight outline-none"
          />
          <button
            type="button"
            aria-label="Take a picture"
            onClick={() => {
              spotlight.current?.close();
              file.current?.click();
            }}
            className="flex w-16 shrink-0 items-center justify-center border-l-2 border-press-black hover:bg-press-black hover:text-paper-white"
          >
            <CameraIcon />
          </button>
        </form>
        <Suggestions
          typed={name}
          taken={items.map((i) => i.name)}
          onPick={(thing) => {
            if (inDialog && substituteId) {
              substituteByName(substituteId, thing);
              setSubstituteId(null);
            } else addByName(thing);
            spotlight.current?.close();
          }}
          onBack={() => document.getElementById(inDialog ? "thing-more" : "thing")?.focus()}
        />
      </div>
    </div>
  );

  return (
    <main className="flex h-dvh flex-col overflow-hidden px-4">
      <h1 className="sr-only">Oddchestra studio</h1>

      {empty ? (
        <div className="flex flex-1 items-center justify-center">{addForm(false)}</div>
      ) : (
        <>
          <Transport
            playing={playing}
            bpm={bpm}
            metronome={metronome}
            onPlay={() => {
              // Make and wake the audio inside the click, where browsers allow it.
              player.current ??= new Player();
              void player.current.ctx.resume();
              setPlaying((p) => !p);
            }}
            onBpm={setTrackBpm}
            onMetronome={() => setMetronome((m) => !m)}
            position={position}
          />
          <Stage
            items={items}
            order={order}
            onHero={toHero}
            onAdd={full ? undefined : openAdd}
            onDrawing={onDrawing}
            muted={muted}
            onMute={(id) => setMuted((all) => ({ ...all, [id]: !all[id] }))}
            onSubstitute={(id) => {
              setSubstituteId(id);
              setName("");
              spotlight.current?.showModal();
            }}
            canRestore={Object.fromEntries(Object.entries(previous).map(([id, stack]) => [id, stack.length > 0]))}
            onRestore={restorePrevious}
          />
          <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-2 overflow-x-auto py-2" role="tablist" aria-label="Band tracks">
            {tracks.map((track) => (
              <button
                key={track.id}
                type="button"
                role="tab"
                aria-selected={activeTrackId === track.id}
                onClick={() => { setActiveTrackId(track.id); setBpm(track.bpm); }}
                className={`shrink-0 border-2 border-press-black px-3 py-1 text-sm ${activeTrackId === track.id ? "bg-press-black text-paper-white" : "hover:bg-press-black hover:text-paper-white"}`}
              >
                {track.name}
              </button>
            ))}
            <button type="button" onClick={() => trackPicker.current?.showModal()} className="shrink-0 border-2 border-press-black px-3 py-1 text-sm hover:bg-press-black hover:text-paper-white">
              + Track
            </button>
          </div>
          {heroItem &&
            (() => {
              const role = roleOf(heroItem);
              return (
                <InstrumentPanel
                  key={heroItem.id}
                  name={heroItem.name}
                  role={role}
                  track={resolvePick(pickForRole(role), role)}
                  onRole={(next) => setRoles((all) => ({ ...all, [heroItem.id]: next }))}
                  rhythmPreset={activeTrack?.rhythmPreset ?? ""}
                  onRhythmPreset={setTrackRhythm}
                />
              );
            })()}
        </>
      )}

      <dialog ref={trackPicker} aria-label="Find a song" className="spotlight fixed top-1/2 left-1/2 m-0 w-[min(36rem,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 bg-paper-white p-4 text-press-black">
        <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()}>
          <h2 className="text-subheading leading-none">What song do you want?</h2>
          <label htmlFor="song-search" className="sr-only">Search for a song</label>
          <input
            id="song-search"
            type="search"
            placeholder="Song title or artist"
            className="w-full border-2 border-press-black bg-transparent px-3 py-2 text-xl outline-none placeholder:text-press-black/55 focus-visible:outline-2 focus-visible:outline-offset-2"
          />
          <p className="font-times text-caption">Song search is not connected yet.</p>
          <div className="flex items-center gap-4">
            <button type="submit" disabled className="border-2 border-press-black px-3 py-1 text-sm opacity-50">Search</button>
            <button type="button" onClick={() => trackPicker.current?.close()} className="text-caption underline underline-offset-2">Cancel</button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={spotlight}
        aria-label={substituteId ? "Substitute instrument" : "Add an instrument"}
        onCancel={() => setSubstituteId(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            e.currentTarget.close();
            setSubstituteId(null);
          }
        }}
        className="spotlight fixed top-[22dvh] left-1/2 m-0 w-[min(36rem,calc(100vw-32px))] -translate-x-1/2 bg-transparent p-0 text-press-black"
      >
        {addForm(true)}
      </dialog>

      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          void addByPicture(e.target.files?.[0], substituteId);
          setSubstituteId(null);
          e.target.value = ""; // the same picture can be picked again
        }}
      />
    </main>
  );
}
