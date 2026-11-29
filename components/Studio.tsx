"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BEATS, LOOP_BARS, LOOP_BEATS, SONGS, type Pick, type Role, type Track, guessRole, resolvePick } from "@/lib/music/library";
import { type Key, chordify, findKey, fitToKey, keyFromName } from "@/lib/music/harmony";
import { ftom, noteName } from "@/lib/music/notes";
import { detectPitch } from "@/lib/music/pitch";
import { beatboxToTrack, humToTrack } from "@/lib/music/take";
import { buildInstrument } from "@/lib/music/build";
import type { Instrument as Playable } from "@/lib/music/instrument";
import { Engine } from "@/lib/music/engine";
import { Player } from "@/lib/music/player";
import { PIECES, type Piece } from "@/lib/music/pieces";
import { MAX_INSTRUMENTS } from "./arrangements";
import { InstrumentPanel, type TakeState } from "./InstrumentPanel";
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
  /** A melody found by song search, played by the melody instruments (harmony is written from it). */
  melody?: Track;
  /** The key the track is in, from song search; otherwise worked out from its melody. */
  key?: Key;
  /** Where the notes came from. */
  sources?: { title: string; url: string }[];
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
  // How loud each instrument is, and each of its playing parts: 1 is as made.
  const [volumes, setVolumes] = useState<Record<string, { all: number; parts: Record<string, number> }>>({});
  const volumesRef = useRef(volumes);
  // Takes recorded by voice, newest last, per band track, instrument and role. They replace
  // that instrument's part of the song; undoing one brings back what was there before.
  const [takes, setTakes] = useState<Record<string, Track[]>>({});
  const [take, setTake] = useState<TakeState>({ phase: "idle", seconds: 0, hearing: "" });
  const [takeProblem, setTakeProblem] = useState("");
  const stopTake = useRef<(() => void) | null>(null);
  // The instrument being recorded once its four bars have begun: its old part is silent and the
  // click is on, so the voice is recorded against the rest of the band.
  const [recordingId, setRecordingId] = useState<string | null>(null);
  // What is being recorded. The microphone hears the speakers, so while a voice is recorded
  // the whole band is silent and only the click plays. Tapping a part in uses no microphone,
  // and the band plays along.
  const [recordingKind, setRecordingKind] = useState<"hum" | "beatbox" | "tap">("hum");
  // Bumped to start the loop again from the top, as when a new take joins the band.
  const [round, setRound] = useState(0);
  // The transport. Each part plays through its object's own sounds, with a synth as the fallback.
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

  /**
   * Ask for the instrument: the drawing, its photo, and which parts play. A name is drawn a few
   * times and the most playable drawing kept; a picture is drawn once, as that exact object.
   */
  const drawInto = async (id: string, thing: string, picture?: string) => {
    update(id, { status: "drawing", ...(thing ? { name: thing } : {}) });
    try {
      const response = await fetch("/api/instrument", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: thing, image: picture }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message ?? "");
      update(id, { status: "ready", svg: body.svg, photo: body.photo, design: body.design });
    } catch (e) {
      update(id, { status: "failed", problem: e instanceof Error && e.message ? e.message : undefined });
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
  // Instruments are Rhythm or Melody; a melody instrument can be switched to play the harmony.
  const roleOf = (item: Instrument): Role => {
    // What the person chose; else what the object was judged to suit when it was made; else a guess from its name.
    const role = roles[item.id] ?? item.design?.role ?? guessRole(item.name);
    return role === "bass" ? "melody" : role;
  };
  // The one melody instrument playing the harmony instead of the tune, if any.
  const [harmonyId, setHarmonyId] = useState<string | null>(null);
  const activeTrack = tracks.find((track) => track.id === activeTrackId) ?? tracks[0];
  // A rhythm preset picked in the panel belongs to one instrument on one track, not to the band:
  // two rhythm instruments can play different grooves. Without one, an instrument plays the
  // track's rhythm (the beat a searched song came with, or the song's own).
  const [presets, setPresets] = useState<Record<string, string>>({});
  const presetOf = (id: string) => presets[`${activeTrack?.id}:${id}`] ?? "";
  const pickForRole = (role: Role, id?: string) =>
    role === "rhythm" && id && presetOf(id)
      ? `beat:${presetOf(id)}` as Pick
      : role === "rhythm" && activeTrack?.rhythmPreset
      ? `beat:${activeTrack.rhythmPreset}` as Pick
      : activeTrack?.pick;
  const setTrackBpm = (next: number) => {
    setBpm(next);
    setTracks((all) => all.map((track) => track.id === activeTrackId ? { ...track, bpm: next } : track));
  };
  /** Give the instrument in the middle a groove of its own. The band's tempo follows the groove, as before. */
  const setHeroRhythm = (preset: string) => {
    const id = heroIdRef.current;
    if (!id) return;
    const beat = BEATS.find((item) => item.id === preset);
    setPresets((all) => ({ ...all, [`${activeTrackId}:${id}`]: preset }));
    if (beat) {
      setTracks((all) => all.map((track) => (track.id === activeTrackId ? { ...track, bpm: beat.bpm } : track)));
      setBpm(beat.bpm);
    }
  };

  // Playback. Audio may only start after a tap, so the player is made on the first Play.
  const player = useRef<Player | null>(null);
  const position = useCallback(() => player.current?.position() ?? -1, []);
  const takeKey = (id: string, role: Role) => `${activeTrack?.id}:${id}:${role}`;
  const ownTake = (id: string, role: Role) => takes[takeKey(id, role)]?.at(-1);
  // A hummed melody gets a harmony written for it, so the harmony instruments have something to play.
  const hummed = items.map((item) => (roleOf(item) === "melody" ? ownTake(item.id, "melody") : undefined)).find((t) => t?.notes.length);
  // The tune the band is built around: a hummed one, or the one a song search found.
  const tune = hummed ?? activeTrack?.melody;
  // The key the track is in: the song's own, or the one its tune is in. Every harmony uses it.
  const trackKey = activeTrack?.key ?? (tune?.notes.length ? findKey(tune.notes) : null);
  /**
   * The key a new take on this instrument must be in. A melody already in the track decides it
   * for every other instrument: the song's own key, another instrument's hummed tune, or the
   * song's melody. Null when this take is the first melody, and so free to set the key itself.
   */
  const keyForTake = (id: string): Key | null => {
    if (activeTrack?.key) return activeTrack.key;
    const others = items
      .filter((item) => item.id !== id && roleOf(item) === "melody")
      .map((item) => ownTake(item.id, "melody"))
      .find((t) => t?.notes.length);
    const melody = others ?? activeTrack?.melody ?? resolvePick(pickForRole("melody"), "melody");
    return melody.notes.length ? findKey(melody.notes) : null;
  };
  const partFor = (id: string, role: Role): { track: Track; source: "take" | "harmony" | "song" } => {
    // Harmony on: this instrument's own melody, note for note, each note turned into a chord in the
    // track's key (or the key of this melody when the track has none).
    if (role === "melody" && harmonyId === id) {
      const melody = ownTake(id, "melody") ?? activeTrack?.melody ?? resolvePick(pickForRole("melody"), "melody");
      if (melody.notes.length) return { track: chordify(melody, trackKey), source: "harmony" };
    }
    const own = ownTake(id, role);
    if (own) return { track: own, source: "take" };
    if (role === "melody" && activeTrack?.melody) return { track: activeTrack.melody, source: "song" };
    return { track: resolvePick(pickForRole(role, id), role), source: "song" };
  };
  const parts = items.map((item) => {
    const role = roleOf(item);
    return {
      id: item.id,
      role,
      track: partFor(item.id, role).track,
      muted:
        !!muted[item.id] ||
        recordingId === item.id ||
        (recordingId !== null && recordingKind !== "tap"),
      // The object's own sound, once it has loaded; the player's synth stands in until then.
      sound: (r: Role, pitch: number, when: number, vel: number, length: number, spot?: number) =>
        playables.current.get(item.id)?.playAt(r, pitch, when, vel, length, spot) ?? false,
    };
  });
  // The click is always on while a take is being recorded, so there is a beat to sing to.
  const click = metronome || recordingId !== null;
  useEffect(() => {
    player.current?.set(parts, bpm, click);
  });
  useEffect(() => {
    if (playing && player.current) {
      // Always from the top: a new round starts the loop again with the parts as they are now.
      player.current.stop();
      player.current.set(parts, bpm, click);
      player.current.start();
    } else player.current?.stop();
    // Only start or stop here; the effect above keeps parts, tempo and click up to date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, round]);

  useEffect(() => () => player.current?.close(), []);

  // Playing the drawings by hand, as on main: Gemini picks the playable parts and how they
  // sound; ElevenLabs makes the sounds when a key is set, otherwise a synth stands in.
  const engine = useRef<Engine | null>(null);
  const getEngine = useCallback(() => (engine.current ??= new Engine()), []);
  const wired = useRef(new WeakSet<SVGSVGElement>());
  // Each drawing's playable parts, so the band's playback can show its notes on them.
  const playables = useRef(new Map<string, Playable>());

  /** A note just sounded in playback: light the matching part of that instrument's drawing. */
  const showNote = useCallback((id: string, role: Role, pitch: number, spot?: number) => {
    const made = playables.current.get(id);
    if (!made) return;
    if (spot !== undefined) return made.showSpot(spot);
    if (role === "rhythm") return made.showDrum(pitch);
    const key = made.keyFor(role, pitch);
    if (key) made.show(key);
  }, []);

  const onDrawing = useCallback(
    async (id: string, el: SVGSVGElement) => {
      if (wired.current.has(el)) return;
      wired.current.add(el);
      const item = itemsRef.current.find((i) => i.id === id);
      const name = item?.name || "the object in the photo";
      const sound = getEngine();
      el.addEventListener("pointerdown", () => sound.wake());
      const built = await buildInstrument(sound, el, name, item?.design);
      if ("problem" in built || !el.isConnected) return;
      built.instrument.listen(el, undefined, () => heroIdRef.current === id);
      playables.current.set(id, built.instrument);
      // Levels set before the drawing was ready (or before it was drawn again) still hold.
      const level = volumesRef.current[id];
      if (level) {
        built.instrument.setLevel(level.all);
        for (const [part, n] of Object.entries(level.parts)) built.instrument.setPartLevel(part, n);
      }
      if (built.design.samples) {
        for (const v of built.design.voices) void built.instrument.loadSound(v.part);
        // And a knock for each material the rest of the object is made of.
        void built.instrument.loadTaps();
      }
    },
    [getEngine],
  );

  /** Play or stop the band. Audio may only be made and woken inside a click or a key press. */
  const togglePlay = () => {
    if (items.length === 0 || stopTake.current) return;
    // The band shares the engine's clock and output, so the objects' sounds stay in time.
    player.current ??= new Player(getEngine());
    player.current.onNote = showNote;
    getEngine().wake();
    setPlaying((p) => !p);
  };
  const togglePlayRef = useRef(togglePlay);
  useEffect(() => {
    togglePlayRef.current = togglePlay;
  });
  // Levels go straight to the instruments: they apply to the very next note.
  useEffect(() => {
    volumesRef.current = volumes;
    for (const [id, level] of Object.entries(volumes)) {
      const made = playables.current.get(id);
      if (!made) continue;
      made.setLevel(level.all);
      for (const [part, n] of Object.entries(level.parts)) made.setPartLevel(part, n);
    }
  }, [volumes]);
  /** Set the level of the middle instrument (`part` null) or of one of its parts. */
  const setVolume = (id: string, part: string | null, value: number) =>
    setVolumes((all) => {
      const now = all[id] ?? { all: 1, parts: {} };
      return { ...all, [id]: part === null ? { ...now, all: value } : { ...now, parts: { ...now.parts, [part]: value } } };
    });

  // Spotlight-style add bar, opened from the add spot in the collage or Cmd/Ctrl+K.
  const spotlight = useRef<HTMLDialogElement>(null);
  const trackPicker = useRef<HTMLDialogElement>(null);

  // The computer keyboard plays the instrument in the middle: the home row its melody part,
  // the bottom row its percussion parts. Holding a key keeps a melody note sounding.
  useEffect(() => {
    const hero = () => (heroIdRef.current ? playables.current.get(heroIdRef.current) : undefined);
    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (spotlight.current?.open || trackPicker.current?.open) return;
      // The space bar plays and stops the band, wherever the focus is. A focused button would
      // also be pressed by it, so the focus is let go first.
      if (e.code === "Space") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        togglePlayRef.current();
        return;
      }
      const letter = e.key.toLowerCase();
      if (!hero()?.hasLetter(letter)) return;
      getEngine().wake();
      hero()?.pressLetter(letter);
    };
    const up = (e: KeyboardEvent) => {
      hero()?.releaseLetter(e.key.toLowerCase());
    };
    const blur = () => hero()?.releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [getEngine]);

  /**
   * Record the voice for the instrument in the middle. Pressing silences the band and starts
   * the click alone. After a count-in of at least four seconds the voice is recorded for
   * exactly one loop of four bars, against the click. Then the band starts again at once with
   * the new part in it. Humming becomes a melody or harmony part; beatboxing becomes drums,
   * split into as many bands as the object has sounds.
   */
  const recordTake = async () => {
    if (stopTake.current) {
      stopTake.current();
      return;
    }
    const item = heroItem;
    if (!item) return;
    const role = roleOf(item);
    const key = takeKey(item.id, role);
    const tempo = bpm;
    const bands = playables.current.get(item.id)?.sounds ?? 3;
    // The key a hummed tune is locked to: the one a melody already in this track sets, or else
    // the key the hum itself turns out to be in.
    const lock = role === "rhythm" ? null : keyForTake(item.id);
    setPlaying(false);
    setTakeProblem("");
    const sound = getEngine();
    sound.wake();
    // (The click starts once the microphone is ready, below.)
    if (!navigator.mediaDevices?.getUserMedia) {
      setTakeProblem("This page cannot use the microphone. Open it on localhost or an https address.");
      return;
    }
    let stream: MediaStream;
    try {
      // Noise suppression would treat a steady hum as noise and remove it, and echo cancellation
      // cuts holes in a voice that sounds at the same time as the speakers. The band keeps
      // itself out of the take another way: see `recordingKind`.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
    } catch {
      setTakeProblem("The microphone is blocked. Allow it in the browser and try again.");
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    // When the recording began, on the audio clock: where the band's beat one falls in it follows from this.
    let recordedFrom = 0;
    recorder.onstart = () => {
      recordedFrom = sound.ctx.currentTime;
    };
    // A live ear, only to show that something is being heard and to notice when it stops.
    const source = sound.ctx.createMediaStreamSource(stream);
    const ear = sound.ctx.createAnalyser();
    ear.fftSize = 2048;
    source.connect(ear);
    const scratch = new Float32Array(ear.fftSize);

    // One loop is all a track holds: the take is exactly that long.
    const beat = 60 / tempo;
    const loop = LOOP_BEATS * beat;
    // A count-in on the click before the take: whole bars, at least four seconds of them, so
    // there is time to take a breath and feel the tempo. Then four bars are recorded.
    const lead = 4 * Math.ceil(4 / (4 * beat));
    // Timed on the audio clock, in seconds.
    const began = sound.ctx.currentTime;
    let heardAt = 0;
    let cancelled = false;
    // The room's own level, measured in the first moments, so a noisy room is not taken for a voice.
    let room = 0;
    let roomReadings = 0;
    const finish = (cancel = false) => {
      cancelled = cancel;
      clearInterval(watch);
      stopTake.current = null;
      source.disconnect();
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
    };
    // Only the click plays while a voice is recorded: the whole band is silent (see `recordingKind`),
    // so nothing but the singer reaches the microphone.
    player.current ??= new Player(sound);
    player.current.onNote = showNote;
    setRecordingKind(role === "rhythm" ? "beatbox" : "hum");
    setRecordingId(item.id);
    setRound((n) => n + 1);
    setPlaying(true);
    const watch = setInterval(() => {
      const now = sound.ctx.currentTime;
      ear.getFloatTimeDomainData(scratch);
      let sum = 0;
      for (const v of scratch) sum += v * v;
      const level = Math.sqrt(sum / scratch.length);
      if (now - began < 0.35) {
        room = Math.max(room, level);
        roomReadings++;
      }
      // The click starts a moment after the button, once the page has caught up.
      const zero = player.current?.playing ? player.current.beatOne : 0;
      const at = zero ? now - zero : -1;
      const taking = at >= lead * beat;
      const loud = level > Math.max(0.03, roomReadings ? room * 2.5 : 0);
      let hearing = "";
      if (loud && taking) {
        heardAt = now;
        const hz = role === "rhythm" ? null : detectPitch(scratch, sound.ctx.sampleRate, 80, 1000, 0.22);
        hearing = hz ? noteName(Math.round(ftom(hz))) : "sound";
      }
      const bar = taking ? Math.min(LOOP_BARS, Math.floor(((at - lead * beat) / loop) * LOOP_BARS) + 1) : 0;
      const countdown = taking ? 0 : Math.max(1, Math.ceil(lead * beat - Math.max(0, at)));
      setTake({ phase: "recording", seconds: Math.floor(now - began), hearing, bar, countdown });
      // Done when the four bars are over (and a little more, for a last note that runs long).
      if (zero && at >= lead * beat + loop + 0.2) finish();
      else if (!zero && now - began > 5) finish(true);
    }, 80);
    stopTake.current = () => finish(false);
    recorder.start();
    setTake({ phase: "recording", seconds: 0, hearing: "", countdown: Math.ceil(lead * beat) });

    recorder.onstop = async () => {
      if (cancelled) {
        setRecordingId(null);
        setTake({ phase: "idle", seconds: 0, hearing: "" });
        return;
      }
      setTake({ phase: "working", seconds: 0, hearing: "" });
      let track: Track | null = null;
      try {
        const audio = await sound.ctx.decodeAudioData(await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer());
        const samples = audio.getChannelData(0);
        // The singer keeps time with the click. Beat one of the take is where the count-in
        // ended on the click's own clock, heard a moment later through the speakers.
        const band = player.current?.beatOne ?? 0;
        const beatOne = recordedFrom && band ? band + lead * beat - recordedFrom + (sound.ctx.outputLatency || 0) : true;
        track =
          role === "rhythm"
            ? beatboxToTrack(samples, audio.sampleRate, tempo, bands, beatOne)
            : humToTrack(samples, audio.sampleRate, tempo, role, beatOne);
        // A melody already in the track set its key: the hum is brought into it. The first
        // melody is left as it was heard (already tidied to its own key when written down).
        if (track && lock) track = fitToKey(track, lock);
      } catch {
        track = null;
      }
      setTake({ phase: "idle", seconds: 0, hearing: "" });
      // The old part comes back and the click goes back to how it was set.
      setRecordingId(null);
      if (!track) {
        setTakeProblem(
          !heardAt
            ? "Nothing was heard. Check the microphone, then try again."
            : role === "rhythm"
              ? "No beat was found. Beatbox louder, close to the microphone."
              : "No tune was found. Sing \"la la la\", holding each note a little.",
        );
        return;
      }
      const made = track;
      setTakes((all) => ({ ...all, [key]: [...(all[key] ?? []), made] }));
      // The band starts again from the top straight away, with the new part in it.
      player.current ??= new Player(sound);
      player.current.onNote = showNote;
      setRound((n) => n + 1);
      setPlaying(true);
    };
  };
  useEffect(() => () => stopTake.current?.(), []);

  /**
   * Record a part by playing the instrument in the middle itself: clicking its parts, or the
   * keys shown on them. Pressing stops the band and waits. The first hit is beat one: the band
   * comes in with the click, and everything played over the next four bars is written down,
   * each hit on the spot that was struck. Then the band starts again with the new part in it.
   */
  const playIn = () => {
    if (stopTake.current) {
      stopTake.current();
      return;
    }
    const item = heroItem;
    const made = item && playables.current.get(item.id);
    if (!item || !made) {
      setTakeProblem("This instrument is still being made. Try again in a moment.");
      return;
    }
    const role = roleOf(item);
    const key = takeKey(item.id, role);
    const tempo = bpm;
    const sound = getEngine();
    sound.wake();
    setPlaying(false);
    setTakeProblem("");
    const loop = (LOOP_BEATS * 60) / tempo;
    const began = sound.ctx.currentTime;
    let startedAt = 0;
    const hits: { at: number; spot: number }[] = [];
    made.onPlayed = (spot) => {
      if (spot < 0) return;
      const now = sound.ctx.currentTime;
      if (!startedAt) {
        startedAt = now;
        player.current ??= new Player(sound);
        player.current.onNote = showNote;
        setRecordingKind("tap");
        setRecordingId(item.id);
        setPlaying(true);
      }
      hits.push({ at: now, spot });
    };
    const finish = (cancel = false) => {
      clearInterval(watch);
      stopTake.current = null;
      made.onPlayed = undefined;
      setRecordingId(null);
      setTake({ phase: "idle", seconds: 0, hearing: "" });
      if (cancel) return;
      if (hits.length === 0) {
        setTakeProblem("Nothing was played. Click the parts of the drawing, or use the keys shown on them.");
        return;
      }
      // Hits are timed against the band's beat one. The first hit, which set the band off, came
      // just before it and lands on beat one. Unlike a voice, nothing is added for the time
      // sound takes to leave the speakers: the click and the sound of each hit are both late by
      // the same amount, and a player lines the two up by ear.
      const band = player.current?.beatOne ?? 0;
      const beatOne = Math.abs(band - startedAt) < 0.6 ? band : startedAt;
      // Quantised: every hit is moved onto the nearest eighth note, so a part played a little
      // unevenly comes back tight. Nobody taps exactly on the click, and sound takes a moment
      // to get out of the speakers and back from the keys: if the hits as a whole run early or
      // late, that lean is measured and taken out first, so they snap to the beats that were meant.
      const grid = 0.5;
      const raw = hits.map((hit) => ((hit.at - beatOne) * tempo) / 60);
      let x = 0;
      let y = 0;
      for (const b of raw.slice(1)) {
        const turn = ((b / grid) % 1) * 2 * Math.PI;
        x += Math.cos(turn);
        y += Math.sin(turn);
      }
      const lean = raw.length > 3 ? Math.max(-0.4, Math.min(0.4, Math.atan2(y, x) / (2 * Math.PI))) * grid : 0;
      const notes: Track["notes"] = [];
      const taken = new Set<string>();
      for (const [i, hit] of hits.entries()) {
        const beat = Math.max(0, Math.round((raw[i] - lean) / grid) * grid);
        const info = made.spotInfo(hit.spot);
        if (beat >= LOOP_BEATS || !info || taken.has(`${beat}:${hit.spot}`)) continue;
        taken.add(`${beat}:${hit.spot}`);
        // In the track a rhythm hit shows as a low, middle or high drum; a tune note as its note.
        const pitch = role === "rhythm" ? ({ low: 0, mid: 1, high: 2 } as const)[info.register] : info.midi;
        notes.push({ beat, len: 0.25, pitch, spot: hit.spot });
      }
      notes.sort((a, b) => a.beat - b.beat);
      if (role !== "rhythm") {
        // A tune note lasts until the next one, within reason.
        notes.forEach((n, i) => {
          const next = notes.find((m, j) => j > i && m.beat > n.beat);
          n.len = Math.max(grid, Math.min(2, (next?.beat ?? LOOP_BEATS) - n.beat));
        });
      }
      const track: Track = { kind: role === "rhythm" ? "drums" : "melody", notes };
      setTakes((all) => ({ ...all, [key]: [...(all[key] ?? []), track] }));
      // The band starts again from the top straight away, with the new part in it.
      setRound((n) => n + 1);
      setPlaying(true);
    };
    const watch = setInterval(() => {
      const now = sound.ctx.currentTime;
      const bar = startedAt ? Math.min(LOOP_BARS, Math.floor(((now - startedAt) / loop) * LOOP_BARS) + 1) : 0;
      setTake({ phase: "recording", seconds: Math.floor(now - began), hearing: "", bar, by: "hand" });
      // Done when the four bars are over, or when nothing has been played for a good while.
      if (startedAt && now - startedAt >= loop) finish();
      else if (!startedAt && now - began > 20) finish(true);
    }, 80);
    stopTake.current = () => finish(false);
    setTake({ phase: "recording", seconds: 0, hearing: "", by: "hand" });
  };

  const undoTake = () => {
    if (!heroItem) return;
    const key = takeKey(heroItem.id, roleOf(heroItem));
    setTakes((all) => ({ ...all, [key]: (all[key] ?? []).slice(0, -1) }));
  };

  /** Empty the middle instrument's track, so it plays nothing. Kept as a take, so Undo brings the notes back. */
  const clearTrack = () => {
    if (!heroItem) return;
    const role = roleOf(heroItem);
    const key = takeKey(heroItem.id, role);
    const blank: Track = { kind: role === "rhythm" ? "drums" : "melody", notes: [] };
    setTakes((all) => ({ ...all, [key]: [...(all[key] ?? []), blank] }));
  };

  /** A new empty track at the current tempo: notes come later from recording or a beat. */
  const addBlankTrack = () => {
    const id = newId();
    setTracks((all) => [...all, { id, name: `Track ${all.length + 1}`, pick: null, bpm, rhythmPreset: "" }]);
    setActiveTrackId(id);
    trackPicker.current?.close();
  };
  /** A ready-made track: a well-known piece whose notes come from its written score. */
  const addPiece = (piece: Piece) => {
    const id = newId();
    setTracks((all) => [
      ...all,
      {
        id,
        name: piece.name,
        pick: null,
        bpm: piece.bpm,
        rhythmPreset: piece.beat,
        melody: piece.melody,
        key: keyFromName(piece.key) ?? undefined,
        sources: [{ title: `${piece.name}, score on Wikipedia`, url: piece.source }],
      },
    ]);
    setActiveTrackId(id);
    setBpm(piece.bpm);
    trackPicker.current?.close();
  };
  /** Look a song up on the web and make a band track of it: its melody, a beat that suits it, its tempo. */
  const [songQuery, setSongQuery] = useState("");
  const [songState, setSongState] = useState<{ busy: boolean; problem: string }>({ busy: false, problem: "" });
  const findSong = async () => {
    const query = songQuery.trim();
    if (!query || songState.busy) return;
    setSongState({ busy: true, problem: "" });
    try {
      const response = await fetch("/api/song", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const found = await response.json().catch(() => null);
      if (!response.ok) throw new Error(found?.error?.message ?? "");
      const id = newId();
      setTracks((all) => [
        ...all,
        { id, name: found.name, pick: null, bpm: found.bpm, rhythmPreset: found.beat ?? "", melody: found.melody, key: keyFromName(found.key) ?? undefined, sources: found.sources },
      ]);
      setActiveTrackId(id);
      setBpm(found.bpm);
      setSongQuery("");
      setSongState({ busy: false, problem: "" });
      trackPicker.current?.close();
    } catch (e) {
      setSongState({ busy: false, problem: e instanceof Error && e.message ? e.message : "That song could not be found. Try the title and the artist." });
    }
  };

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
    <div data-add className={`flex w-full flex-col gap-4 ${inDialog ? "" : "max-w-xl"}`}>
      <label
        htmlFor={inDialog ? "thing-more" : "thing"}
        className={`font-display uppercase leading-[0.8] tracking-normal ${inDialog ? "text-heading-sm" : "text-[clamp(44px,12vw,92px)]"}`}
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
          className="flex w-full items-center gap-1 rounded-full border border-carbon bg-paper-white p-1.5 focus-within:outline-2 focus-within:outline-offset-[3px] focus-within:outline-carbon"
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
            className="min-w-0 flex-1 bg-transparent py-1.5 pl-4 text-subheading leading-tight font-medium outline-none"
          />
          <button
            type="button"
            aria-label="Take a picture"
            onClick={() => {
              spotlight.current?.close();
              file.current?.click();
            }}
            className="pill size-12 shrink-0 p-0 hover:bg-sunburst"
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
            onPlay={togglePlay}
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
          <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-1.5 overflow-x-auto px-1 py-2" role="tablist" aria-label="Band tracks">
            {tracks.map((track) => (
              <button
                key={track.id}
                type="button"
                role="tab"
                aria-selected={activeTrackId === track.id}
                onClick={() => { setActiveTrackId(track.id); setBpm(track.bpm); }}
                className="pill shrink-0"
              >
                {track.name}
              </button>
            ))}
            <button type="button" onClick={() => trackPicker.current?.showModal()} className="pill shrink-0 border-dashed bg-transparent hover:bg-mint-pop">
              + Track
            </button>
          </div>
          {heroItem &&
            (() => {
              const role = roleOf(heroItem);
              const part = partFor(heroItem.id, role);
              return (
                <InstrumentPanel
                  key={heroItem.id}
                  name={heroItem.name}
                  role={role}
                  track={part.track}
                  source={part.source}
                  take={take}
                  takeProblem={takeProblem}
                  onRecord={recordTake}
                  onPlayIn={playIn}
                  volume={volumes[heroItem.id]}
                  parts={(heroItem.design?.voices ?? []).map((v) => v.part)}
                  onVolume={(part, value) => setVolume(heroItem.id, part, value)}
                  onUndo={ownTake(heroItem.id, role) ? undoTake : undefined}
                  onClear={part.track.notes.length ? clearTrack : undefined}
                  position={position}
                  onRole={(next) => setRoles((all) => ({ ...all, [heroItem.id]: next }))}
                  rhythmPreset={presetOf(heroItem.id)}
                  onRhythmPreset={setHeroRhythm}
                  harmony={harmonyId === heroItem.id}
                  onHarmony={() => setHarmonyId((on) => (on === heroItem.id ? null : heroItem.id))}
                />
              );
            })()}
        </>
      )}

      <dialog ref={trackPicker} aria-label="Find a song" className="spotlight fixed top-1/2 left-1/2 m-0 w-[min(36rem,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-[30px] border border-carbon bg-paper-white p-6 text-carbon">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void findSong();
          }}
        >
          <h2 className="font-display text-heading-sm uppercase leading-[0.8]">What song do you want?</h2>
          <label htmlFor="song-search" className="sr-only">Search for a song</label>
          <input
            id="song-search"
            type="search"
            placeholder="Song title or artist"
            value={songQuery}
            onChange={(event) => setSongQuery(event.target.value)}
            autoComplete="off"
            className="field w-full px-4 py-2.5 text-body-lg"
          />
          <p className="text-caption" aria-live="polite">
            {songState.busy
              ? "Looking up the notes. This takes a few seconds."
              : songState.problem || "It finds the tune on the web and gives it to your band."}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={songState.busy || !songQuery.trim()} className="pill hover:bg-sunburst">{songState.busy ? "Searching" : "Search"}</button>
            <button type="button" onClick={addBlankTrack} className="pill hover:bg-mint-pop">Blank track</button>
            <button type="button" onClick={() => trackPicker.current?.close()} className="min-h-6 px-1 text-caption font-bold underline decoration-1 underline-offset-4 hover:decoration-2">Cancel</button>
          </div>
          <div className="flex flex-col gap-2 border-t border-carbon pt-4">
            <h3 className="text-caption font-bold">Or start from one of these, note for note from the score</h3>
            <ul className="flex flex-wrap gap-1.5">
              {PIECES.map((piece) => (
                <li key={piece.id}>
                  <button type="button" onClick={() => addPiece(piece)} title={`${piece.by} · ${piece.key} · ${piece.bpm} BPM`} className="pill hover:bg-lavender">
                    {piece.name}
                  </button>
                </li>
              ))}
            </ul>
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
        className="spotlight fixed top-[22dvh] left-1/2 m-0 w-[min(36rem,calc(100vw-32px))] -translate-x-1/2 overflow-visible bg-transparent p-0 text-carbon"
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
