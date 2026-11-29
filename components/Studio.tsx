"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BEATS, LOOP_BARS, LOOP_BEATS, SONGS, type Pick, type Role, type Track, guessRole, resolvePick } from "@/lib/music/library";
import { type Key, chordify, findKey, keyFromName } from "@/lib/music/harmony";
import { ftom, noteName } from "@/lib/music/notes";
import { detectPitch } from "@/lib/music/pitch";
import { beatboxToTrack, humToTrack } from "@/lib/music/take";
import { buildInstrument } from "@/lib/music/build";
import type { Instrument as Playable } from "@/lib/music/instrument";
import { Engine } from "@/lib/music/engine";
import { Player } from "@/lib/music/player";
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
  // Takes recorded by voice, newest last, per band track, instrument and role. They replace
  // that instrument's part of the song; undoing one brings back what was there before.
  const [takes, setTakes] = useState<Record<string, Track[]>>({});
  const [take, setTake] = useState<TakeState>({ phase: "idle", seconds: 0, hearing: "" });
  const [takeProblem, setTakeProblem] = useState("");
  const stopTake = useRef<(() => void) | null>(null);
  // The instrument being recorded once its four bars have begun: its old part is silent and the
  // click is on, so the voice is recorded against the rest of the band.
  const [recordingId, setRecordingId] = useState<string | null>(null);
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
    const role = roles[item.id] ?? guessRole(item.name);
    return role === "bass" ? "melody" : role;
  };
  // The one melody instrument playing the harmony instead of the tune, if any.
  const [harmonyId, setHarmonyId] = useState<string | null>(null);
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
  const takeKey = (id: string, role: Role) => `${activeTrack?.id}:${id}:${role}`;
  const ownTake = (id: string, role: Role) => takes[takeKey(id, role)]?.at(-1);
  // A hummed melody gets a harmony written for it, so the harmony instruments have something to play.
  const hummed = items.map((item) => (roleOf(item) === "melody" ? ownTake(item.id, "melody") : undefined)).find((t) => t?.notes.length);
  // The tune the band is built around: a hummed one, or the one a song search found.
  const tune = hummed ?? activeTrack?.melody;
  // The key the track is in: the song's own, or the one its tune is in. Every harmony uses it.
  const trackKey = activeTrack?.key ?? (tune?.notes.length ? findKey(tune.notes) : null);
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
    return { track: resolvePick(pickForRole(role), role), source: "song" };
  };
  const parts = items.map((item) => {
    const role = roleOf(item);
    return {
      id: item.id,
      role,
      track: partFor(item.id, role).track,
      muted: !!muted[item.id] || recordingId === item.id,
      // The object's own sound, once it has loaded; the player's synth stands in until then.
      sound: (r: Role, pitch: number, when: number, vel: number, length: number) =>
        playables.current.get(item.id)?.playAt(r, pitch, when, vel, length) ?? false,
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
  const showNote = useCallback((id: string, role: Role, pitch: number) => {
    const made = playables.current.get(id);
    if (!made) return;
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
      if (built.design.samples) for (const v of built.design.voices) void built.instrument.loadSound(v.part);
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
      const key = hero()?.byLetter.get(e.key.toLowerCase());
      if (!key) return;
      getEngine().wake();
      hero()?.press(key);
    };
    const up = (e: KeyboardEvent) => {
      const key = hero()?.byLetter.get(e.key.toLowerCase());
      if (key) hero()?.release(key);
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
   * Record the voice for the instrument in the middle. Pressing stops the band and listens.
   * At the first sound the band starts from the top with the click on (this instrument's old
   * part silent), and the voice is recorded for exactly one loop of four bars. Then the band
   * starts again at once with the new part in it. Humming becomes a melody or harmony part;
   * beatboxing becomes drums, split into as many bands as the object has sounds.
   * The take starts on beat one, which is where the first sound came.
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
    setPlaying(false);
    setTakeProblem("");
    const sound = getEngine();
    sound.wake();
    if (!navigator.mediaDevices?.getUserMedia) {
      setTakeProblem("This page cannot use the microphone. Open it on localhost or an https address.");
      return;
    }
    let stream: MediaStream;
    try {
      // Noise suppression would treat a steady hum as noise and remove it. Echo cancellation
      // stays on: the band plays while the voice is recorded, and it keeps the band out of the take.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      });
    } catch {
      setTakeProblem("The microphone is blocked. Allow it in the browser and try again.");
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    // A live ear, only to show that something is being heard and to notice when it stops.
    const source = sound.ctx.createMediaStreamSource(stream);
    const ear = sound.ctx.createAnalyser();
    ear.fftSize = 2048;
    source.connect(ear);
    const scratch = new Float32Array(ear.fftSize);

    // One loop is all a track holds: the take is exactly that long, counted from the first sound.
    const loop = (LOOP_BEATS * 60) / tempo;
    let startedAt = 0;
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
      const loud = level > Math.max(0.03, roomReadings ? room * 2.5 : 0);
      let hearing = "";
      if (loud) {
        heardAt = now;
        const hz = role === "rhythm" ? null : detectPitch(scratch, sound.ctx.sampleRate, 80, 1000, 0.22);
        hearing = hz ? noteName(Math.round(ftom(hz))) : "sound";
        if (!startedAt) {
          // The first sound is beat one: bring the band in with the click.
          startedAt = now;
          player.current ??= new Player(sound);
          player.current.onNote = showNote;
          setRecordingId(item.id);
          setPlaying(true);
        }
      }
      const bar = startedAt ? Math.min(LOOP_BARS, Math.floor(((now - startedAt) / loop) * LOOP_BARS) + 1) : 0;
      setTake({ phase: "recording", seconds: Math.floor(now - began), hearing, bar });
      // Done when the four bars are over, or when nothing at all was heard.
      if ((startedAt && now - startedAt >= loop) || (!startedAt && now - began > 7)) finish();
    }, 80);
    stopTake.current = () => finish(false);
    recorder.start();
    setTake({ phase: "recording", seconds: 0, hearing: "" });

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
        track =
          role === "rhythm"
            ? beatboxToTrack(samples, audio.sampleRate, tempo, bands, true)
            : humToTrack(samples, audio.sampleRate, tempo, role, true);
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
                  onUndo={ownTake(heroItem.id, role) ? undoTake : undefined}
                  onClear={part.track.notes.length ? clearTrack : undefined}
                  position={position}
                  onRole={(next) => setRoles((all) => ({ ...all, [heroItem.id]: next }))}
                  rhythmPreset={activeTrack?.rhythmPreset ?? ""}
                  onRhythmPreset={setTrackRhythm}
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
