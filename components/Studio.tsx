"use client";

import { useEffect, useRef, useState } from "react";
import { DrawError, draw } from "@/lib/espresso/client";
import { type Role, SONGS, emptyTrack, guessRole } from "@/lib/music/library";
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

/** Shrink a camera photo to a small JPEG, as base64 without the data: prefix. */
async function shrinkPhoto(file: File, max = 1024): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

/** Ask Gemini what object a photo shows. */
async function identify(file: File): Promise<string> {
  const response = await fetch("/api/identify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: await shrinkPhoto(file), mime: "image/jpeg" }),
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

export default function Studio() {
  const [name, setName] = useState("");
  const [items, setItems] = useState<Instrument[]>([]);
  // Slot order: the first id is the hero in the middle.
  const [order, setOrder] = useState<string[]>([]);
  // Each instrument's role in the band, when the person changed it from the guess.
  const [roles, setRoles] = useState<Record<string, Role>>({});
  // Each instrument's song; it plays its role's part of it. One song can be given to the whole band.
  const [songOf, setSongOf] = useState<Record<string, string | null>>({});
  // The song: layout only for now, nothing plays yet.
  const [playing, setPlaying] = useState(false);
  const [bpm, setBpm] = useState(100);
  const [metronome, setMetronome] = useState(true);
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
    if (song) setSongOf(Object.fromEntries(seeded.map((i) => [i.id, song])));
  }, []);

  const update = (id: string, patch: Partial<Instrument>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  /** Put a new instrument on stage straight away; it becomes the hero while it is made. */
  const place = (item: Omit<Instrument, "id">) => {
    const id = newId();
    setItems((list) => [...list, { id, ...item }]);
    setOrder((ids) => [id, ...ids]);
    return id;
  };

  const drawInto = async (id: string, thing: string) => {
    update(id, { name: thing, status: "drawing" });
    try {
      const drawing = await draw({ request: thing, photo: true });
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

  const addByPicture = async (picked: File | undefined) => {
    if (!picked || full) return;
    const id = place({ name: "", status: "looking", snapshot: URL.createObjectURL(picked) });
    try {
      await drawInto(id, await identify(picked));
    } catch (e) {
      update(id, { status: "failed", problem: e instanceof Error ? e.message : undefined });
    }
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

  // Spotlight-style add bar, opened from the add spot in the collage or Cmd/Ctrl+K.
  const spotlight = useRef<HTMLDialogElement>(null);
  const openAdd = () => {
    if (!full) spotlight.current?.showModal();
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
        Add an instrument
      </label>
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const thing = name.trim();
            if (!thing) return;
            addByName(thing);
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
            addByName(thing);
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
            onPlay={() => setPlaying((p) => !p)}
            onBpm={setBpm}
            onMetronome={() => setMetronome((m) => !m)}
          />
          <Stage items={items} order={order} onHero={toHero} onAdd={full ? undefined : openAdd} />
          {heroItem &&
            (() => {
              const role = roles[heroItem.id] ?? guessRole(heroItem.name);
              const songId = songOf[heroItem.id] ?? null;
              const song = SONGS.find((x) => x.id === songId);
              return (
                <InstrumentPanel
                  key={heroItem.id}
                  name={heroItem.name}
                  role={role}
                  track={song ? song.parts[role] : emptyTrack(role)}
                  onRole={(next) => setRoles((all) => ({ ...all, [heroItem.id]: next }))}
                  songs={SONGS}
                  song={songId}
                  onSong={(id) => setSongOf((all) => ({ ...all, [heroItem.id]: id }))}
                  onSongForAll={
                    items.length > 1
                      ? () => setSongOf(Object.fromEntries(items.map((i) => [i.id, songId])))
                      : undefined
                  }
                  sharedWithAll={!!songId && items.every((i) => (songOf[i.id] ?? null) === songId)}
                />
              );
            })()}
        </>
      )}

      <dialog
        ref={spotlight}
        aria-label="Add an instrument"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close(); // a click outside the bar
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
          void addByPicture(e.target.files?.[0]);
          e.target.value = ""; // the same picture can be picked again
        }}
      />
    </main>
  );
}
