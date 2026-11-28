"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Nav } from "@/components/Nav";
import { Recorder } from "@/components/Recorder";
import { VoiceButton } from "@/components/VoiceButton";
import { SvgView } from "@/components/SvgView";
import { draw } from "@/lib/espresso/client";
import { buildInstrument } from "@/lib/music/build";
import { Engine } from "@/lib/music/engine";
import type { Instrument, Key } from "@/lib/music/instrument";
import { parseNotes } from "@/lib/music/notes";
import type { Tune } from "@/lib/music/types";
import { useVoice } from "@/lib/voice/client";

const BEATS = 16;
const GRID = 0.5; // recorded hits snap to half beats
const MAX_PLAYERS = 4;
const STARTERS = ["a harp", "a drum kit", "a red bicycle", "a row of eight glass bottles", "a dragon breathing fire"];

/**
 * A typed drum pattern: the key letters shown on the player, played in order.
 * "Z" is one beat, "Z/" half a beat, "ZC/" two parts at once, "-" a rest.
 */
function beatHits(text: string, made: Instrument): Hit[] | null {
  const hits: Hit[] = [];
  let t = 0;
  for (const token of text.trim().split(/[\s,|]+/).filter(Boolean)) {
    const rest = /^(-+)(\/?)$/.exec(token);
    const m = /^([a-z;']+)(_*|\/)(\.?)$/i.exec(token);
    if (!rest && !m) return null;
    if (t < BEATS && m) {
      for (const letter of m[1].toLowerCase()) {
        const key = made.byLetter.get(letter);
        if (!key) return null;
        hits.push(key.kind === "pitched" ? { t, midi: key.midi } : { t, part: key.part });
      }
    }
    t += rest ? (rest[2] ? 0.5 : rest[1].length) : (m![2] === "/" ? 0.5 : 2 ** m![2].length) * (m![3] ? 1.5 : 1);
  }
  return hits.length ? hits : null;
}

/** One recorded hit: when in the loop, and either a melody note or a percussion part. */
interface Hit {
  t: number;
  midi?: number;
  part?: string;
  /** Just recorded slightly ahead of the playhead: do not play it twice. */
  fresh?: boolean;
}

interface Track {
  id: number;
  object: string;
  hits: Hit[];
  muted: boolean;
}

export function Band() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [active, setActive] = useState(0);
  const [text, setText] = useState("");
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [tuneText, setTuneText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [real, setReal] = useState(false);
  const [bpm, setBpm] = useState(110);

  const engine = useRef<Engine | null>(null);
  const instruments = useRef(new Map<number, Instrument>());
  const live = useRef({ tracks, active, recording, playing });
  const startedAt = useRef(0);
  const beatMs = useRef(60_000 / 110);
  const nextId = useRef(1);

  const getEngine = useCallback(() => (engine.current ??= new Engine()), []);

  useEffect(() => {
    live.current = { tracks, active, recording, playing };
  });

  const position = () => (((performance.now() - startedAt.current) / beatMs.current) % BEATS + BEATS) % BEATS;

  // The loop: every few milliseconds, play whatever falls between the last look and now.
  useEffect(() => {
    if (!playing) return;
    let last = position();
    const tick = setInterval(() => {
      const now = position();
      const due = (t: number) => (now >= last ? t > last && t <= now : t > last || t <= now);
      for (const track of live.current.tracks) {
        const made = instruments.current.get(track.id);
        if (!made || track.muted) continue;
        for (const hit of track.hits) {
          if (!due(hit.t)) continue;
          if (hit.fresh) {
            hit.fresh = false;
            continue;
          }
          if (hit.midi !== undefined) made.playNote(hit.midi);
          else if (hit.part) {
            const key = made.firstKey(hit.part);
            if (key) made.strike(key);
          }
        }
      }
      last = now;
      setBeat(Math.floor(now));
    }, 20);
    return () => clearInterval(tick);
  }, [playing]);

  /** Change the speed, keeping the loop at the same place. */
  const speed = (next: number) => {
    const value = Math.min(180, Math.max(60, next));
    const at = position();
    beatMs.current = 60_000 / value;
    startedAt.current = performance.now() - at * beatMs.current;
    setBpm(value);
  };

  const start = () => {
    getEngine().wake();
    startedAt.current = performance.now();
    setPlaying(true);
  };
  const stop = () => {
    setPlaying(false);
    setRecording(false);
    setBeat(-1);
  };

  const add = (words: string) => {
    const object = words.trim();
    if (!object || tracks.length >= MAX_PLAYERS) return;
    getEngine().wake();
    (document.activeElement as HTMLElement | null)?.blur?.();
    const id = nextId.current++;
    setTracks((list) => [...list, { id, object, hits: [], muted: false }]);
    setActive(id);
    setText("");
  };

  const change = (id: number, patch: Partial<Track>) =>
    setTracks((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const remove = (id: number) => {
    instruments.current.delete(id);
    setTracks((list) => list.filter((t) => t.id !== id));
    if (active === id) setActive(tracks.find((t) => t.id !== id)?.id ?? 0);
  };

  /** Someone played a part by hand. While recording, it goes into that player's loop. */
  const onUser = useCallback((id: number, key: Key) => {
    const state = live.current;
    if (!state.recording || !state.playing || state.active !== id) return;
    const now = position();
    const t = (Math.round(now / GRID) * GRID) % BEATS;
    const ahead = (t - now + BEATS) % BEATS < GRID;
    const hit: Hit = key.kind === "pitched" ? { t, midi: key.midi, fresh: ahead } : { t, part: key.part, fresh: ahead };
    setTracks((list) => list.map((tr) => (tr.id === id ? { ...tr, hits: [...tr.hits, hit] } : tr)));
  }, []);

  // The computer keyboard plays the selected player.
  useEffect(() => {
    const made = () => instruments.current.get(live.current.active);
    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea");
      if (typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = made()?.byLetter.get(e.key.toLowerCase());
      if (!key) return;
      made()?.press(key);
      onUser(live.current.active, key);
    };
    const up = (e: KeyboardEvent) => {
      const key = made()?.byLetter.get(e.key.toLowerCase());
      if (key) made()?.release(key);
    };
    const blur = () => made()?.releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [onUser]);

  /** Lay a tune across the selected player's loop. */
  const fill = async (spoken?: string) => {
    const made = instruments.current.get(active);
    const words = (spoken ?? tuneText).trim();
    if (!made || !words) return;
    setNote("");
    if (/^beat:/i.test(words)) {
      const hits = beatHits(words.replace(/^beat:/i, ""), made);
      if (hits) {
        change(active, { hits });
        if (!playing) start();
      } else setNote("That beat could not be read. Use the key letters shown on the player, like: beat: Z/ C/ X/ C/");
      return;
    }
    let tune: Tune | null = parseNotes(words);
    if (!tune) {
      setBusy(true);
      try {
        const response = await fetch("/api/tune", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mood: words }),
        });
        if (!response.ok) throw new Error();
        tune = await response.json();
      } catch {
        setNote("That tune could not be written. Try other words, or type notes like C E G.");
      }
      setBusy(false);
    }
    if (!tune) return;
    const shift = made.fit(tune);
    const hits: Hit[] = [];
    let t = 0;
    for (const [midi, beats] of tune.notes) {
      if (t >= BEATS) break;
      if (midi !== null) hits.push({ t, midi: midi + shift });
      t += beats;
    }
    change(active, { hits });
    if (!playing) start();
  };

  const current = tracks.find((t) => t.id === active);

  // Speaking: name a player to add, give the selected one a tune, or say play or stop.
  const voice = useVoice("create", (heard) => {
    if (heard.action === "draw") add(heard.text);
    else if (heard.action === "tune") {
      setTuneText(heard.text);
      fill(heard.text);
    } else if (heard.action === "play") start();
    else if (heard.action === "stop") stop();
  });

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-10 md:px-10">
      <Nav />

      <form
        className="mt-6 flex items-end gap-3 md:mt-9"
        onSubmit={(e) => {
          e.preventDefault();
          add(text);
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="player" className="text-sm text-mute">
            Build a band. Who is in it?
          </label>
          <input
            id="player"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tracks.length >= MAX_PLAYERS ? "The band is full" : "a drum kit"}
            disabled={tracks.length >= MAX_PLAYERS}
            autoComplete="off"
            spellCheck={false}
            className="mt-1 w-full border-b border-ink bg-transparent pb-2 text-3xl font-medium tracking-[-0.03em] placeholder:text-ash focus:outline-none md:text-5xl"
          />
        </div>
        <VoiceButton state={voice.state} onClick={voice.toggle} className="size-12 md:size-14" />
        <button
          type="submit"
          disabled={!text.trim() || tracks.length >= MAX_PLAYERS}
          className="h-12 shrink-0 bg-accent px-5 font-medium transition-colors hover:bg-accent-hi active:translate-y-px disabled:bg-fog disabled:text-mute md:h-14 md:px-7"
        >
          Add
        </button>
      </form>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">
        {STARTERS.filter((s) => !tracks.some((t) => t.object === s)).map((idea) => (
          <li key={idea}>
            <button
              type="button"
              onClick={() => add(idea)}
              disabled={tracks.length >= MAX_PLAYERS}
              className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink disabled:no-underline"
            >
              {idea}
            </button>
          </li>
        ))}
      </ul>

      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-mute">
        {voice.state === "listening" ? "Listening. Name a player, ask for a tune, or say play or stop." : voice.state === "thinking" ? "Working out what you said." : voice.note}
      </p>

      <section aria-label="Loop" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3 border-y border-line py-3">
        <button
          type="button"
          onClick={playing ? stop : start}
          disabled={tracks.length === 0}
          className="h-11 w-24 bg-ink font-medium text-paper hover:bg-coal active:translate-y-px disabled:bg-fog disabled:text-mute"
        >
          {playing ? "Stop" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!playing) start();
            setRecording((r) => !r);
          }}
          disabled={!current}
          aria-pressed={recording}
          className="flex h-11 items-center gap-2 border border-ink px-4 font-medium hover:bg-fog active:translate-y-px disabled:border-line disabled:text-mute aria-pressed:bg-accent"
        >
          <span aria-hidden className={`size-2.5 rounded-full ${recording ? "bg-bad" : "bg-ink"}`} />
          {recording ? "Recording loop" : "Record loop"}
        </button>
        <button
          type="button"
          onClick={() => setReal((r) => !r)}
          disabled={tracks.length === 0}
          aria-pressed={real}
          title="Show each player as a photo"
          className="h-11 border border-ink px-4 font-medium hover:bg-fog active:translate-y-px disabled:border-line disabled:text-mute aria-pressed:bg-accent"
        >
          Real
        </button>
        <div className="flex h-11 items-center border border-line" role="group" aria-label="Speed">
          <button type="button" onClick={() => speed(bpm - 10)} aria-label="Slower" className="h-full w-9 hover:bg-fog">
            −
          </button>
          <span className="w-20 text-center text-sm tabular-nums">{bpm} bpm</span>
          <button type="button" onClick={() => speed(bpm + 10)} aria-label="Faster" className="h-full w-9 hover:bg-fog">
            +
          </button>
        </div>
        <ol aria-label="Beat" className="flex gap-1">
          {Array.from({ length: BEATS }, (_, i) => (
            <li
              key={i}
              className={`h-6 w-2.5 ${i === beat ? "bg-accent" : i % 4 === 0 ? "bg-ash" : "bg-fog"}`}
            />
          ))}
        </ol>
        <p className="text-sm text-mute" aria-live="polite">
          {tracks.length === 0
            ? "Add a player to start."
            : recording
              ? `Play ${current?.object ?? ""} now. Everything you hit is added to its loop.`
              : "Pick a player, press Record loop, and play it. Then add the next one on top."}
        </p>
      </section>

      {tracks.length > 0 && (
        <div className="mt-4">
          <Recorder getEngine={getEngine} name={tracks.map((t) => t.object).join(" and ")} />
        </div>
      )}

      {tracks.length > 0 && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {tracks.map((track) => (
            <Tile
              key={track.id}
              track={track}
              active={track.id === active}
              real={real}
              getEngine={getEngine}
              onSelect={() => setActive(track.id)}
              onInstrument={(made) => {
                if (made) instruments.current.set(track.id, made);
              }}
              onUser={(key) => onUser(track.id, key)}
              onClear={() => change(track.id, { hits: [] })}
              onMute={() => change(track.id, { muted: !track.muted })}
              onRemove={() => remove(track.id)}
            />
          ))}
        </div>
      )}

      {current && (
        <form
          className="mt-8 max-w-2xl"
          onSubmit={(e) => {
            e.preventDefault();
            fill();
          }}
        >
          <label htmlFor="band-tune" className="text-sm font-medium">
            Or give {current.object} a tune
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="band-tune"
              value={tuneText}
              onChange={(e) => setTuneText(e.target.value)}
              placeholder="C E G E, or: a slow bass line, or: beat: Z/ C/ X/ C/"
              autoComplete="off"
              spellCheck={false}
              className="h-11 min-w-0 flex-1 border border-line px-3 text-base placeholder:text-mute focus:border-ink focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !tuneText.trim()}
              className="h-11 shrink-0 border border-ink px-5 font-medium hover:bg-fog active:translate-y-px disabled:border-line disabled:text-mute"
            >
              {busy ? "Writing it" : "Use it"}
            </button>
          </div>
          <p className="mt-2 min-h-5 text-sm text-bad" aria-live="polite">
            {note}
          </p>
        </form>
      )}
    </main>
  );
}

function Tile({
  track,
  active,
  real,
  getEngine,
  onSelect,
  onInstrument,
  onUser,
  onClear,
  onMute,
  onRemove,
}: {
  track: Track;
  active: boolean;
  real: boolean;
  getEngine: () => Engine;
  onSelect: () => void;
  onInstrument: (made: Instrument | null) => void;
  onUser: (key: Key) => void;
  onClear: () => void;
  onMute: () => void;
  onRemove: () => void;
}) {
  const [svg, setSvg] = useState("");
  const [state, setState] = useState<"drawing" | "tuning" | "ready" | "failed">("drawing");
  const [problem, setProblem] = useState("");
  const calls = useRef({ onInstrument, onUser });
  const made = useRef<Instrument | null>(null);
  const photo = useRef("");
  const realRef = useRef(real);

  useEffect(() => {
    realRef.current = real;
    made.current?.glow(real ? 1 : 0);
  }, [real]);

  useEffect(() => {
    calls.current = { onInstrument, onUser };
  });

  useEffect(() => {
    let gone = false;
    // The photo comes with the drawing, so "Real" can show it.
    draw({ request: track.object, photo: true })
      .then((out) => {
        if (gone) return;
        photo.current = out.photo?.dataUrl ?? "";
        setSvg(out.svg);
      })
      .catch((e) => {
        if (gone) return;
        setProblem(e instanceof Error ? e.message : "The drawing could not be made.");
        setState("failed");
      });
    return () => {
      gone = true;
    };
  }, [track.object]);

  const onReady = useCallback(
    async (el: SVGSVGElement) => {
      setState("tuning");
      const built = await buildInstrument(getEngine(), el, track.object);
      if ("problem" in built) {
        setProblem(built.problem);
        setState("failed");
        return;
      }
      const { instrument, design } = built;
      made.current = instrument;
      if (photo.current) {
        instrument.setPhoto(photo.current, el);
        instrument.glow(realRef.current ? 1 : 0);
      }
      calls.current.onInstrument(instrument);
      instrument.listen(el, (key) => calls.current.onUser(key));
      if (design.samples) for (const v of design.voices) void instrument.loadSound(v.part);
      setState("ready");
    },
    [getEngine, track.object],
  );

  return (
    <article
      className={`border ${active ? "border-ink" : "border-line"} ${track.muted ? "opacity-60" : ""}`}
      onPointerDown={onSelect}
    >
      <div className="relative aspect-[16/10] w-full touch-none select-none">
        {svg && (
          <div className="stage absolute inset-0" data-hints={active ? "" : undefined}>
            <SvgView svg={svg} className="absolute inset-0 p-[6%]" onReady={onReady} motion="fade" />
          </div>
        )}
        {state === "drawing" && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-mute motion-safe:animate-pulse">
            Drawing {track.object}
          </p>
        )}
        {state === "failed" && (
          <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-sm">
            {problem}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-2 text-sm">
        <button type="button" onClick={onSelect} aria-pressed={active} className="font-medium aria-pressed:underline aria-pressed:decoration-accent aria-pressed:decoration-2 aria-pressed:underline-offset-4">
          {track.object}
        </button>
        <span className="tabular-nums text-mute">
          {state === "tuning" ? "tuning" : `${track.hits.length} ${track.hits.length === 1 ? "note" : "notes"}`}
        </span>
        <span className="ml-auto flex gap-3 text-mute">
          <button type="button" onClick={onMute} aria-pressed={track.muted} className="hover:text-ink aria-pressed:text-ink aria-pressed:underline">
            {track.muted ? "Unmute" : "Mute"}
          </button>
          <button type="button" onClick={onClear} disabled={track.hits.length === 0} className="hover:text-ink disabled:opacity-40">
            Clear
          </button>
          <button type="button" onClick={onRemove} className="hover:text-ink">
            Remove
          </button>
        </span>
      </div>
    </article>
  );
}
