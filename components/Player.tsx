"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { SvgView } from "@/components/SvgView";
import { draw } from "@/lib/espresso/client";
import { Engine } from "@/lib/music/engine";
import { Instrument } from "@/lib/music/instrument";
import { framesToTune, ftom, noteName, parseNotes } from "@/lib/music/notes";
import { detectPitch } from "@/lib/music/pitch";
import type { Design, Tune } from "@/lib/music/types";

const IDEAS = ["a harp", "a red bicycle", "a kalimba", "a row of eight glass bottles", "a dragon breathing fire", "a drum kit"];
const MELODY_KEYS = "asdfghjkl;'";
const BEAT_KEYS = "zxcvbnm";
const HUM_SECONDS = 8;

type Stage = "idle" | "drawing" | "tuning" | "ready" | "failed";
type SoundState = "waiting" | "ready" | "synth";

interface Row {
  part: string;
  kind: "pitched" | "hit";
  count: number;
  state: SoundState;
}

export function Player() {
  const [text, setText] = useState("");
  const [object, setObject] = useState("");
  const [stage, setStage] = useState<Stage>("idle");
  const [problem, setProblem] = useState("");
  const [svg, setSvg] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [tagline, setTagline] = useState("");
  const [photo, setPhoto] = useState("");
  const [real, setReal] = useState(true);
  const [view, setView] = useState("0 0 1 1");
  const [tuneText, setTuneText] = useState("C E G E C E G_ A G E C_");
  const [tune, setTune] = useState<Tune | null>(null);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState<"" | "fetching" | "playing" | "listening">("");
  const [tuneNote, setTuneNote] = useState("");

  const engine = useRef<Engine | null>(null);
  const instrument = useRef<Instrument | null>(null);
  const run = useRef(0);
  const objectRef = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopHum = useRef<(() => void) | null>(null);
  const photoEl = useRef<SVGImageElement>(null);
  const meterEl = useRef<HTMLSpanElement>(null);
  const realRef = useRef(true);

  const getEngine = () => (engine.current ??= new Engine());

  const stopTune = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setAt(-1);
    setBusy((b) => (b === "playing" ? "" : b));
  }, []);

  const make = async (words: string) => {
    const request = words.trim();
    if (!request) return;
    const id = ++run.current;
    stopTune();
    getEngine().wake();
    (document.activeElement as HTMLElement | null)?.blur?.(); // so the keyboard plays, not types
    instrument.current = null;
    objectRef.current = request;
    setText(request);
    setObject(request);
    setStage("drawing");
    setProblem("");
    setSvg("");
    setRows([]);
    setTagline("");
    setPhoto("");

    try {
      // One request gives the drawing and the photo that lies exactly over it.
      const out = await draw({ request, photo: true });
      if (run.current !== id) return;
      setSvg(out.svg);
      setPhoto(out.photo?.dataUrl ?? "");
    } catch (e) {
      if (run.current !== id) return;
      setProblem(e instanceof Error ? e.message : "The drawing could not be made.");
      setStage("failed");
    }
  };

  /** The drawing is in the page: decide what is playable and fetch its sounds. */
  const onReady = useCallback(async (el: SVGSVGElement) => {
    const id = run.current;
    setView(el.getAttribute("viewBox") ?? "0 0 1 1");
    const counts = new Map<string, number>();
    for (const g of el.querySelectorAll<SVGGElement>("g[data-part]")) {
      const name = g.dataset.part ?? "";
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    if (counts.size === 0) {
      setProblem("This drawing has no separate parts to play. Name one thing, like a harp or a bicycle.");
      setStage("failed");
      return;
    }
    setStage("tuning");
    let design: Design;
    try {
      const response = await fetch("/api/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          object: objectRef.current,
          parts: [...counts].map(([name, count]) => ({ name, count })),
        }),
      });
      if (!response.ok) throw new Error();
      design = await response.json();
    } catch {
      if (run.current !== id) return;
      setProblem("We could not work out how to play this. Draw it again.");
      setStage("failed");
      return;
    }
    if (run.current !== id) return;

    const made = new Instrument(engine.current ?? new Engine(), el, design);
    instrument.current = made;
    setTagline(design.tagline.charAt(0).toUpperCase() + design.tagline.slice(1));
    setRows(
      design.voices.map((v) => ({
        part: v.part,
        kind: v.kind,
        count: counts.get(v.part) ?? 0,
        state: design.samples ? "waiting" : "synth",
      })),
    );
    setStage("ready");

    if (design.samples) {
      for (const v of design.voices) {
        made.loadSound(v.part).then((ok) => {
          if (run.current !== id) return;
          setRows((list) => list.map((r) => (r.part === v.part ? { ...r, state: ok ? "ready" : "synth" } : r)));
        });
      }
    }

    // Press, or press and sweep across parts, to play.
    let down = false;
    let last: Element | null = null;
    const hit = (target: Element | null) => {
      const key = made.keyOf(target);
      if (!key || key.el === last) return;
      last = key.el;
      made.strike(key);
    };
    el.addEventListener("pointerdown", (e) => {
      down = true;
      last = null;
      hit(e.target as Element);
    });
    el.addEventListener("pointermove", (e) => {
      if (down) hit(document.elementFromPoint(e.clientX, e.clientY));
    });
    const up = () => {
      down = false;
      last = null;
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", up);
    el.addEventListener("pointercancel", up);
  }, []);

  // Computer keyboard: home row for the melody, bottom row for the beats.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const made = instrument.current;
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea");
      if (!made || typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const m = MELODY_KEYS.indexOf(k);
      if (m >= 0 && made.melody.length) {
        const span = Math.min(MELODY_KEYS.length, made.melody.length);
        if (m < span) {
          const index = span === 1 ? 0 : Math.round((m * (made.melody.length - 1)) / (span - 1));
          made.strike(made.melody[index]);
        }
        return;
      }
      const b = BEAT_KEYS.indexOf(k);
      if (b >= 0 && made.beats[b]) made.strike(made.beats[b]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The louder it gets, the more real it looks: sound fades the photo in over the drawing.
  useEffect(() => {
    realRef.current = real;
  }, [real]);
  useEffect(() => {
    if (stage !== "ready") return;
    let frame = 0;
    let glow = 0;
    const tick = () => {
      const level = engine.current?.level() ?? 0;
      glow = Math.min(1, glow * 0.985 + level * 0.35);
      if (meterEl.current) meterEl.current.style.transform = `scaleX(${Math.min(1, level * 4)})`;
      if (photoEl.current) photoEl.current.style.opacity = realRef.current ? String(glow) : "0";
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      stopHum.current?.();
    },
    [],
  );

  const perform = (song: Tune) => {
    const made = instrument.current;
    if (!made || made.melody.length === 0) return;
    stopTune();
    getEngine().wake();
    setTune(song);
    setBusy("playing");
    const shift = made.fit(song);
    const beat = 60_000 / song.bpm;
    const step = (i: number) => {
      if (i >= song.notes.length) {
        stopTune();
        return;
      }
      const [midi, beats] = song.notes[i];
      setAt(i);
      if (midi !== null) instrument.current?.playNote(midi + shift);
      timer.current = setTimeout(() => step(i + 1), beats * beat);
    };
    step(0);
  };

  const playTyped = async () => {
    const words = tuneText.trim();
    if (!words) return;
    setTuneNote("");
    const typed = parseNotes(words);
    if (typed) {
      perform(typed);
      return;
    }
    setBusy("fetching");
    try {
      const response = await fetch("/api/tune", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood: words }),
      });
      if (!response.ok) throw new Error();
      perform(await response.json());
    } catch {
      setBusy("");
      setTuneNote("That tune could not be written. Try other words, or type notes like C E G.");
    }
  };

  const hum = async () => {
    if (busy === "listening") {
      stopHum.current?.();
      return;
    }
    stopTune();
    setTuneNote("");
    const eng = getEngine();
    eng.wake();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setTuneNote("The microphone is blocked. Allow it in the browser, or type notes.");
      return;
    }
    const source = eng.ctx.createMediaStreamSource(stream);
    const ear = eng.ctx.createAnalyser();
    ear.fftSize = 2048;
    source.connect(ear);
    const scratch = new Float32Array(ear.fftSize);
    const frames: (number | null)[] = [];
    const frameMs = 50;
    const poll = setInterval(() => {
      ear.getFloatTimeDomainData(scratch);
      const hz = detectPitch(scratch, eng.ctx.sampleRate, 80, 1000);
      frames.push(hz ? ftom(hz) : null);
    }, frameMs);
    const finish = () => {
      clearInterval(poll);
      clearTimeout(limit);
      stream.getTracks().forEach((t) => t.stop());
      source.disconnect();
      stopHum.current = null;
      setBusy("");
      const heard = framesToTune(frames, frameMs);
      if (heard) perform(heard);
      else setTuneNote("No tune was heard. Hum a little louder and hold each note.");
    };
    const limit = setTimeout(finish, HUM_SECONDS * 1000);
    stopHum.current = finish;
    setBusy("listening");
  };

  const status =
    stage === "drawing"
      ? `Drawing ${object}. A new drawing takes about 20 seconds.`
      : stage === "tuning"
        ? "Working out which parts to play."
        : stage === "ready"
          ? rows.some((r) => r.state === "waiting")
            ? `Making its sounds, ${rows.filter((r) => r.state !== "waiting").length} of ${rows.length}. You can already play.`
            : tagline || "Ready. Tap it."
          : "";

  const beatIndex = (part: string) => rows.filter((r) => r.kind === "hit").findIndex((r) => r.part === part);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-10 md:px-10">
      <header className="flex items-baseline justify-between gap-4 border-b border-line py-4 text-sm">
        <span className="font-medium">Play Anything</span>
        <span className="text-mute">Drawn by F13 Espresso</span>
      </header>

      <form
        className="mt-6 flex items-end gap-3 md:mt-9"
        onSubmit={(e) => {
          e.preventDefault();
          make(text);
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="object" className="text-sm text-mute">
            What do you want to play?
          </label>
          <input
            id="object"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="a harp"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 w-full border-b border-ink bg-transparent pb-2 text-3xl font-medium tracking-[-0.03em] placeholder:text-ash focus:outline-none md:text-5xl"
          />
        </div>
        <button
          type="submit"
          disabled={stage === "drawing" || !text.trim()}
          className="h-12 shrink-0 bg-accent px-5 font-medium transition-colors hover:bg-accent-hi active:translate-y-px disabled:bg-fog disabled:text-mute md:h-14 md:px-7"
        >
          {stage === "drawing" ? "Drawing" : "Draw it"}
        </button>
      </form>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">
        {IDEAS.map((idea) => (
          <li key={idea}>
            <button
              type="button"
              onClick={() => make(idea)}
              className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
            >
              {idea}
            </button>
          </li>
        ))}
      </ul>

      <section className="relative mt-6 border border-line" aria-label="Instrument">
        <div className="relative aspect-[4/3] w-full touch-none select-none sm:aspect-auto sm:h-[min(54vh,34rem)]">
          {svg && <SvgView svg={svg} className="stage absolute inset-0 p-[5%]" onReady={onReady} />}
          {photo && (
            <svg
              viewBox={view}
              aria-hidden
              className="pointer-events-none absolute inset-0 size-full p-[5%]"
            >
              <image
                ref={photoEl}
                href={photo}
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                style={{ opacity: 0 }}
              />
            </svg>
          )}
          {stage === "idle" && (
            <p className="absolute inset-0 grid place-items-center p-8 text-center text-lg text-mute">
              Name anything. It gets drawn, then every part makes a sound.
            </p>
          )}
          {stage === "drawing" && (
            <div className="absolute inset-0 grid place-items-center p-8">
              <span className="h-px w-40 origin-left bg-ink motion-safe:animate-[draw-line_1.6s_var(--ease-out-expo)_infinite_alternate]" />
            </div>
          )}
          {stage === "failed" && (
            <div role="alert" className="absolute inset-0 grid place-items-center p-8 text-center">
              <div className="flex max-w-md flex-col items-center gap-4">
                <p>{problem}</p>
                <button type="button" onClick={() => make(object)} className="border border-ink px-4 py-2 text-sm font-medium hover:bg-fog">
                  Draw it again
                </button>
              </div>
            </div>
          )}
        </div>
        <span
          ref={meterEl}
          aria-hidden
          className="absolute inset-x-0 bottom-0 block h-1 origin-left scale-x-0 bg-accent"
        />
      </section>

      <div className="mt-3 flex min-h-6 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        <p aria-live="polite" className={stage === "ready" && !rows.some((r) => r.state === "waiting") ? "font-medium" : "text-mute"}>
          {status}
        </p>
        {photo && stage === "ready" && (
          <label className="flex cursor-pointer items-center gap-2 text-mute">
            <input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} className="size-4 accent-ink" />
            Turns real as you play
          </label>
        )}
      </div>

      {stage === "ready" && (
        <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-14">
          <section aria-labelledby="parts-h">
            <h2 id="parts-h" className="text-sm font-medium">
              Parts you can play
            </h2>
            <ul className="mt-2 border-t border-line">
              {rows.map((row) => {
                const hint =
                  row.kind === "pitched"
                    ? `keys ${MELODY_KEYS.slice(0, Math.min(MELODY_KEYS.length, row.count)).toUpperCase().split("").join(" ")}`
                    : beatIndex(row.part) < BEAT_KEYS.length
                      ? `key ${BEAT_KEYS[beatIndex(row.part)].toUpperCase()}`
                      : "";
                return (
                  <li key={row.part} className="border-b border-line">
                    <button
                      type="button"
                      onClick={() => {
                        const key = instrument.current?.firstKey(row.part);
                        if (key) instrument.current?.strike(key);
                      }}
                      className="flex w-full items-baseline gap-3 py-2.5 text-left hover:bg-mist"
                    >
                      <span className="font-medium">{row.part}</span>
                      <span className="text-sm text-mute">
                        {row.kind === "pitched" ? "melody" : "beat"}
                        {row.count > 1 ? ` · ${row.count}` : ""}
                      </span>
                      <span className="ml-auto hidden text-sm text-mute sm:inline">{hint}</span>
                      <span className="w-20 text-right text-sm text-mute">
                        {row.state === "waiting" ? "sound…" : row.state === "synth" ? "synth" : "ready"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm text-mute">Tap a part, or press and sweep across several.</p>
          </section>

          <section aria-labelledby="tune-h">
            <h2 id="tune-h" className="text-sm font-medium">
              Let it play a tune
            </h2>
            <form
              className="mt-2 flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (busy === "playing") stopTune();
                else playTyped();
              }}
            >
              <label htmlFor="tune" className="sr-only">
                Notes or a description of a tune
              </label>
              <textarea
                id="tune"
                rows={2}
                value={tuneText}
                onChange={(e) => setTuneText(e.target.value)}
                spellCheck={false}
                className="w-full resize-none border border-line bg-paper p-3 text-base focus:border-ink focus:outline-none"
              />
              <p className="-mt-1 text-sm text-mute">
                Type notes (C E G, a dash for a rest), or describe one: a sleepy lullaby.
              </p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy === "fetching" || busy === "listening"}
                  className="flex h-11 items-center gap-2 bg-ink px-5 font-medium text-paper hover:bg-coal active:translate-y-px disabled:bg-fog disabled:text-mute"
                >
                  <Icon name={busy === "playing" ? "stop" : "play"} />
                  {busy === "playing" ? "Stop" : busy === "fetching" ? "Writing it" : "Play"}
                </button>
                <button
                  type="button"
                  onClick={hum}
                  disabled={busy === "fetching"}
                  aria-pressed={busy === "listening"}
                  className="flex h-11 items-center gap-2 border border-ink px-5 font-medium hover:bg-fog active:translate-y-px aria-pressed:bg-accent"
                >
                  <Icon name="mic" />
                  {busy === "listening" ? "Stop listening" : "Hum a tune"}
                </button>
              </div>
            </form>
            <p aria-live="polite" className="mt-3 min-h-6 text-sm">
              {tuneNote && <span className="text-bad">{tuneNote}</span>}
              {busy === "listening" && <span className="text-mute">Listening for up to {HUM_SECONDS} seconds. Hold each note.</span>}
              {!tuneNote && busy !== "listening" && tune && (
                <span className="flex flex-wrap gap-x-1.5 gap-y-1 tabular-nums">
                  {tune.notes.map(([midi], i) => (
                    <span key={i} className={i === at ? "bg-accent px-1 font-medium" : "px-1 text-mute"}>
                      {midi === null ? "–" : noteName(midi)}
                    </span>
                  ))}
                </span>
              )}
            </p>
          </section>
        </div>
      )}
    </main>
  );
}

function Icon({ name }: { name: "play" | "stop" | "mic" }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      {name === "play" && <path d="M4.5 2.5v11l9-5.5z" fill="currentColor" stroke="none" />}
      {name === "stop" && <path d="M3.5 3.5h9v9h-9z" fill="currentColor" stroke="none" />}
      {name === "mic" && (
        <>
          <rect x="5.75" y="1.75" width="4.5" height="8" rx="2.25" />
          <path d="M3 8a5 5 0 0 0 10 0M8 13v2" strokeLinecap="square" />
        </>
      )}
    </svg>
  );
}
