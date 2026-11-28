"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Nav } from "@/components/Nav";
import { Recorder } from "@/components/Recorder";
import { VoiceButton } from "@/components/VoiceButton";
import { SvgView } from "@/components/SvgView";
import { draw } from "@/lib/espresso/client";
import { Engine } from "@/lib/music/engine";
import { BEAT_KEYS, Instrument, MELODY_KEYS, type Key } from "@/lib/music/instrument";
import { analyseHum } from "@/lib/music/hum";
import { ftom, noteName, parseNotes, tuneToText } from "@/lib/music/notes";
import { detectPitch } from "@/lib/music/pitch";
import type { Design, Tune } from "@/lib/music/types";
import { useVoice } from "@/lib/voice/client";

export type Mode = "play" | "instruments" | "learn";

const MODES: Record<Mode, { label: string; placeholder: string; ideas: string[] }> = {
  play: {
    label: "What do you want to play?",
    placeholder: "a red bicycle",
    ideas: ["a red bicycle", "a row of eight glass bottles", "a dragon breathing fire", "an espresso machine", "a hot air balloon"],
  },
  instruments: {
    label: "Pick an instrument, or name one",
    placeholder: "a harp",
    ideas: ["a harp", "a kalimba", "a drum kit", "a piano keyboard with one octave of keys", "a pan flute", "an acoustic guitar", "a trumpet"],
  },
  learn: {
    label: "Learn a song on",
    placeholder: "a kalimba",
    ideas: ["a kalimba", "a harp", "a piano keyboard with one octave of keys", "a pan flute"],
  },
};

const SONGS = [
  { name: "Twinkle, Twinkle", notes: "C C G G A A G_ F F E E D D C_" },
  { name: "Ode to Joy", notes: "E E F G G F E D C C D E E_ D D_" },
  { name: "Mary Had a Little Lamb", notes: "E D C D E E E_ D D D_ E G G_" },
  { name: "Frère Jacques", notes: "C D E C C D E C E F G_ E F G_" },
];

const QUESTIONS = ["the circle of fifths", "how a guitar makes sound", "what is a C major chord", "how does the ear hear music", "how loud are different instruments", "how is a pop song built"];
const HUM_SECONDS = 15;

type Stage = "idle" | "drawing" | "tuning" | "ready" | "failed";
type SoundState = "waiting" | "ready" | "synth";

interface Row {
  part: string;
  kind: "pitched" | "hit";
  count: number;
  state: SoundState;
}

export function Player({ mode = "play" }: { mode?: Mode }) {
  const config = MODES[mode];
  const [text, setText] = useState("");
  const [object, setObject] = useState("");
  const [stage, setStage] = useState<Stage>("idle");
  const [problem, setProblem] = useState("");
  const [svg, setSvg] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [tagline, setTagline] = useState("");
  const [photo, setPhoto] = useState("");
  const [real, setReal] = useState(true);
  const [hints, setHints] = useState(true);
  const [pressed, setPressed] = useState<Set<string>>(new Set());
  const [letters, setLetters] = useState<{ letter: string; label: string }[]>([]);
  const [tuneText, setTuneText] = useState("C E G E C E G_ A G E C_");
  const [tune, setTune] = useState<Tune | null>(null);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState<"" | "fetching" | "playing" | "listening">("");
  const [tuneNote, setTuneNote] = useState("");
  const [hearing, setHearing] = useState("");
  const [hummed, setHummed] = useState(false);
  const [guess, setGuess] = useState("");
  const [follow, setFollow] = useState<{ name: string; at: number; total: number } | null>(null);
  const [diagram, setDiagram] = useState({ ask: "", svg: "", title: "", caption: "", busy: false, problem: "" });

  const pending = useRef<Tune | null>(null);
  const performRef = useRef<(song: Tune) => void>(() => {});
  const lesson = useRef<{ notes: number[]; at: number; name: string } | null>(null);
  const userHit = useRef<(key: Key) => void>(() => {});

  const engine = useRef<Engine | null>(null);
  const instrument = useRef<Instrument | null>(null);
  const run = useRef(0);
  const objectRef = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopHum = useRef<(() => void) | null>(null);
  const photoRef = useRef("");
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
    lesson.current = null;
    setFollow(null);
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
      photoRef.current = out.photo?.dataUrl ?? "";
      setPhoto(photoRef.current);
    } catch (e) {
      if (run.current !== id) return;
      setProblem(e instanceof Error ? e.message : "The drawing could not be made.");
      setStage("failed");
    }
  };

  /** The drawing is in the page: decide what is playable and fetch its sounds. */
  const onReady = useCallback(async (el: SVGSVGElement) => {
    const id = run.current;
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
    if (photoRef.current) made.setPhoto(photoRef.current, el);
    setLetters(
      [...made.byLetter].map(([letter, key]) => ({
        letter,
        label: key.kind === "pitched" ? noteName(key.midi) : key.part,
      })),
    );
    setTagline(design.tagline.charAt(0).toUpperCase() + design.tagline.slice(1));
    setRows(
      design.voices.map((v) => ({
        part: v.part,
        kind: v.kind,
        count: v.kind === "pitched" ? made.melody.length : (counts.get(v.part) ?? 0),
        state: design.samples ? "waiting" : "synth",
      })),
    );
    setStage("ready");

    const startPending = () => {
      const song = pending.current;
      pending.current = null;
      if (song && run.current === id) performRef.current(song);
    };
    if (design.samples) {
      for (const v of design.voices) {
        made.loadSound(v.part).then((ok) => {
          if (run.current !== id) return;
          setRows((list) => list.map((r) => (r.part === v.part ? { ...r, state: ok ? "ready" : "synth" } : r)));
          if (v.kind === "pitched") startPending(); // a waiting tune starts once the melody has its real sound
        });
      }
    } else startPending();

    // Press a part, hold it, or sweep across several.
    made.listen(el, (key) => userHit.current(key));
  }, []);

  // Computer keyboard: home row for the melody, bottom row for the beats.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const made = instrument.current;
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea");
      if (!made || typing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const letter = e.key.toLowerCase();
      const key = made.byLetter.get(letter);
      if (!key) return;
      made.press(key);
      userHit.current(key);
      setPressed((set) => new Set(set).add(letter));
    };
    const onUp = (e: KeyboardEvent) => {
      const letter = e.key.toLowerCase();
      const key = instrument.current?.byLetter.get(letter);
      if (key) instrument.current?.release(key);
      setPressed((set) => {
        const next = new Set(set);
        next.delete(letter);
        return next;
      });
    };
    const onBlur = () => {
      instrument.current?.releaseAll();
      setPressed(new Set());
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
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
      instrument.current?.glow(realRef.current ? glow : 0);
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
    if (!made || made.melody.length === 0) {
      // Nothing to play it on yet: draw the performer, then start.
      pending.current = song;
      setTune(song);
      setBusy("");
      if (stage !== "drawing" && stage !== "tuning") make(text.trim() || config.placeholder);
      return;
    }
    endLesson();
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
      if (midi !== null) instrument.current?.playNote(midi + shift, Math.max(200, beats * beat * 0.8));
      timer.current = setTimeout(() => step(i + 1), beats * beat);
    };
    step(0);
  };

  const endLesson = () => {
    lesson.current = null;
    instrument.current?.point();
    setFollow(null);
  };

  /** Follow-along: light the next key and wait for it to be pressed. */
  const startLesson = (song: { name: string; notes: string }) => {
    const made = instrument.current;
    const parsed = parseNotes(song.notes);
    if (!made || !parsed || made.melody.length === 0) return;
    stopTune();
    const shift = made.fit(parsed);
    const notes = parsed.notes.map((n) => n[0]).filter((n): n is number => n !== null).map((n) => n + shift);
    lesson.current = { notes, at: 0, name: song.name };
    made.point(made.nearest(notes[0]));
    setFollow({ name: song.name, at: 0, total: notes.length });
  };

  useEffect(() => {
    performRef.current = perform;
    userHit.current = (key) => {
      const now = lesson.current;
      const made = instrument.current;
      if (!now || !made || key.kind !== "pitched" || made.nearest(now.notes[now.at])?.midi !== key.midi) return;
      now.at++;
      if (now.at >= now.notes.length) {
        lesson.current = null;
        made.point();
        setFollow({ name: now.name, at: now.notes.length, total: now.notes.length });
      } else {
        made.point(made.nearest(now.notes[now.at]));
        setFollow({ name: now.name, at: now.at, total: now.notes.length });
      }
    };
  });

  /** A music question: Gemini turns it into something Espresso draws well, and explains the picture. */
  const askDiagram = async (ask: string) => {
    const question = ask.trim();
    if (!question) return;
    setDiagram({ ask: question, svg: "", title: "", caption: "", busy: true, problem: "" });
    let plan = { request: question, title: question, caption: "" };
    try {
      const response = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ask: question }),
      });
      if (response.ok) plan = await response.json();
    } catch {
      // No plan: ask Espresso with the question as typed.
    }
    try {
      const out = await draw({ request: plan.request }).catch(() => draw({ request: question }));
      setDiagram({ ask: question, svg: out.svg, title: plan.title, caption: plan.caption, busy: false, problem: "" });
    } catch (e) {
      setDiagram({
        ask: question,
        svg: "",
        title: "",
        caption: "",
        busy: false,
        problem: e instanceof Error ? e.message : "That could not be drawn.",
      });
    }
  };

  const playTyped = async (spoken?: string) => {
    const words = (spoken ?? tuneText).trim();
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
    setGuess("");
    const eng = getEngine();
    eng.wake();
    let stream: MediaStream;
    try {
      // Noise suppression treats a steady hum as noise and removes it, so it is turned off.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
    } catch {
      setTuneNote("The microphone is blocked. Allow it in the browser, or type notes.");
      return;
    }
    // The recording is analysed as a whole once it ends. The live readout is only a guide.
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const source = eng.ctx.createMediaStreamSource(stream);
    const ear = eng.ctx.createAnalyser();
    ear.fftSize = 2048;
    source.connect(ear);
    const scratch = new Float32Array(ear.fftSize);
    const poll = setInterval(() => {
      ear.getFloatTimeDomainData(scratch);
      const hz = detectPitch(scratch, eng.ctx.sampleRate, 80, 1000, 0.22);
      setHearing(hz ? noteName(Math.round(ftom(hz))) : "");
    }, 80);

    recorder.onstop = async () => {
      setHearing("");
      setBusy("fetching");
      let heard: Tune | null = null;
      try {
        const bytes = await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer();
        const audio = await eng.ctx.decodeAudioData(bytes);
        heard = analyseHum(audio.getChannelData(0), audio.sampleRate);
      } catch {
        heard = null;
      }
      setBusy("");
      if (heard) {
        setTuneText(tuneToText(heard)); // shown as notes, so it can be corrected by hand
        setHummed(true);
        perform(heard);
      } else setTuneNote("No tune was heard. Sing \"la la la\" a little louder, and hold each note.");
    };
    const finish = () => {
      clearInterval(poll);
      clearTimeout(limit);
      stopHum.current = null;
      source.disconnect();
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
    };
    const limit = setTimeout(finish, HUM_SECONDS * 1000);
    stopHum.current = finish;
    recorder.start();
    setBusy("listening");
  };

  /** Ask Gemini whether the hummed notes are a tune it knows, and tidy small slips. */
  const guessTune = async () => {
    const words = tuneText.trim();
    if (!parseNotes(words)) return;
    setGuess("Thinking");
    try {
      const response = await fetch("/api/tune", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ heard: words }),
      });
      if (!response.ok) throw new Error();
      const out: { name: string | null; tune: Tune } = await response.json();
      if (out.name) {
        setTuneText(tuneToText(out.tune));
        setGuess(`Sounds like ${out.name}. Notes corrected.`);
        perform(out.tune);
      } else setGuess("Not a tune it knows. Left as you hummed it.");
    } catch {
      setGuess("It could not guess this time.");
    }
  };

  // Speaking does what typing does: name a thing, ask for a tune, or (in Learn) ask a question.
  const voice = useVoice(mode, (heard) => {
    if (heard.action === "draw") make(heard.text);
    else if (heard.action === "tune") {
      setTuneText(heard.text);
      playTyped(heard.text);
    } else if (heard.action === "ask") askDiagram(heard.text);
  });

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

  const lessonPanel = (
    <section aria-labelledby="learn-h">
      <h2 id="learn-h" className="text-sm font-medium">
        Follow the lights
      </h2>
      <ul className="mt-2 border-t border-line">
        {SONGS.map((song) => (
          <li key={song.name} className="border-b border-line">
            <button
              type="button"
              onClick={() => startLesson(song)}
              aria-pressed={follow?.name === song.name && follow.at < follow.total}
              className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left hover:bg-mist aria-pressed:bg-mist"
            >
              <span className="font-medium">{song.name}</span>
              <span className="text-sm tabular-nums text-mute">
                {follow?.name === song.name ? `${follow.at} of ${follow.total}` : "Start"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-2 min-h-6 text-sm text-mute">
        {!follow
          ? "Pick a song. The part to press next lights up and waits for you."
          : follow.at >= follow.total
            ? `That was ${follow.name}. Pick another, or play it again.`
            : "Press the lit part."}
      </p>
      {follow && follow.at < follow.total && (
        <button type="button" onClick={endLesson} className="mt-1 border border-ink px-4 py-2 text-sm font-medium hover:bg-fog">
          Stop following
        </button>
      )}
    </section>
  );

  const diagramPanel = (
    <section aria-labelledby="diagram-h" className="mt-12 border-t border-line pt-8">
      <h2 id="diagram-h" className="text-sm font-medium">
        See how music works
      </h2>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          askDiagram(diagram.ask);
        }}
      >
        <label htmlFor="diagram" className="sr-only">
          A question about music
        </label>
        <input
          id="diagram"
          value={diagram.ask}
          onChange={(e) => setDiagram((d) => ({ ...d, ask: e.target.value }))}
          placeholder="why do minor keys sound sad"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 border border-line px-3 text-base placeholder:text-mute focus:border-ink focus:outline-none"
        />
        <button
          type="submit"
          disabled={diagram.busy || !diagram.ask.trim()}
          className="h-11 shrink-0 bg-ink px-5 font-medium text-paper hover:bg-coal active:translate-y-px disabled:bg-fog disabled:text-mute"
        >
          {diagram.busy ? "Drawing" : "Show me"}
        </button>
      </form>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">
        {QUESTIONS.map((ask) => (
          <li key={ask}>
            <button
              type="button"
              onClick={() => askDiagram(ask)}
              className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
            >
              {ask}
            </button>
          </li>
        ))}
      </ul>
      {diagram.problem && (
        <p role="alert" className="mt-4 text-sm text-bad">
          {diagram.problem} Ask it another way.
        </p>
      )}
      {diagram.busy && <p className="mt-5 text-sm text-mute motion-safe:animate-pulse">Working out the best picture for that.</p>}
      {diagram.svg && (
        <figure className="mt-5 grid gap-5 md:grid-cols-[1fr_18rem] md:gap-8">
          <div className="border border-line">
            <SvgView svg={diagram.svg} className="aspect-[3/2] w-full p-[4%]" motion="fade" />
          </div>
          <figcaption>
            <h3 className="text-xl font-medium tracking-[-0.02em]">{diagram.title}</h3>
            {diagram.caption && <p className="mt-2 text-mute">{diagram.caption}</p>}
          </figcaption>
        </figure>
      )}
    </section>
  );

  const partsPanel = (
    <section aria-labelledby="parts-h">
      <h2 id="parts-h" className="text-sm font-medium">
        Parts you can play
      </h2>
      <ul className="mt-2 border-t border-line">
        {rows.map((row) => {
          const hint =
            row.kind === "pitched"
              ? `keys ${letters.filter((l) => MELODY_KEYS.includes(l.letter)).map((l) => l.letter.toUpperCase()).join(" ")}`
              : beatIndex(row.part) >= 0 && beatIndex(row.part) < BEAT_KEYS.length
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

  );

  const tunePanel = (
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
          onChange={(e) => {
            setTuneText(e.target.value);
            setGuess("");
          }}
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
            {busy === "playing" ? "Stop" : busy === "fetching" ? "Working" : "Play"}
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
          {hummed && busy !== "listening" && (
            <button
              type="button"
              onClick={guessTune}
              disabled={guess === "Thinking"}
              className="h-11 px-2 text-sm text-mute underline decoration-line underline-offset-4 hover:text-ink"
            >
              {guess === "Thinking" ? "Thinking" : "Guess the tune"}
            </button>
          )}
        </div>
      </form>
      <details className="mt-3 text-sm text-mute">
        <summary className="cursor-pointer underline decoration-line underline-offset-4 hover:text-ink">How to hum so it understands</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Press Hum a tune and allow the microphone.</li>
          <li>Sing &ldquo;la la la&rdquo; or &ldquo;da da da&rdquo;, or whistle. One note at a time.</li>
          <li>Sing at a steady pace. For the same note twice, say &ldquo;la, la&rdquo; with a clear break.</li>
          <li>Watch &ldquo;Hearing&rdquo;: it shows the note it picks up while you sing.</li>
          <li>Press Stop listening. The notes appear in the box, where you can correct them.</li>
          <li>If it is a well-known tune, Guess the tune can name it and fix small slips.</li>
        </ol>
        <p className="mt-2">A quiet room helps. Words, chords and background music confuse it. You do not need to be in tune with a piano: it measures how sharp or flat you sing and corrects for it.</p>
      </details>
      <p aria-live="polite" className="mt-3 min-h-6 text-sm">
        {tuneNote && <span className="text-bad">{tuneNote}</span>}
        {guess && guess !== "Thinking" && <span className="mb-1 block text-ink">{guess}</span>}
        {busy === "listening" && (
          <span className="text-mute">
            Listening for up to {HUM_SECONDS} seconds.{" "}
            <span className="font-medium text-ink">{hearing ? `Hearing ${hearing}` : "Hearing nothing yet"}</span>
          </span>
        )}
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
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-10 md:px-10">
      <Nav />

      <form
        className="mt-6 flex items-end gap-3 md:mt-9"
        onSubmit={(e) => {
          e.preventDefault();
          make(text);
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="object" className="text-sm text-mute">
            {config.label}
          </label>
          <input
            id="object"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={config.placeholder}
            autoComplete="off"
            spellCheck={false}
            className={`mt-1 w-full border-b border-ink bg-transparent pb-2 font-medium tracking-[-0.03em] placeholder:text-ash focus:outline-none text-3xl md:text-5xl`}
          />
        </div>
        <VoiceButton state={voice.state} onClick={voice.toggle} className="size-12 md:size-14" />
        <button
          type="submit"
          disabled={stage === "drawing" || !text.trim()}
          className="h-12 shrink-0 bg-accent px-5 font-medium transition-colors hover:bg-accent-hi active:translate-y-px disabled:bg-fog disabled:text-mute md:h-14 md:px-7"
        >
          {stage === "drawing" ? "Drawing" : "Draw it"}
        </button>
      </form>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">
        {config.ideas.map((idea) => (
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

      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-mute">
        {voice.state === "listening" ? "Listening. Say what to play, or ask for a tune." : voice.state === "thinking" ? "Working out what you said." : voice.note}
      </p>

      <section className="relative mt-2 border border-line" aria-label="Instrument">
        <div className="relative aspect-[4/3] w-full touch-none select-none sm:aspect-auto sm:h-[min(54vh,34rem)]">
          {svg && (
            <div className="stage absolute inset-0" data-hints={hints ? "" : undefined}>
              <SvgView svg={svg} className="absolute inset-0 p-[5%]" onReady={onReady} motion="trace" />
            </div>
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
        {stage === "ready" && (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-mute">
            <input type="checkbox" checked={hints} onChange={(e) => setHints(e.target.checked)} className="size-4 accent-ink" />
            Show keys
          </label>
        )}
        {photo && stage === "ready" && (
          <label className="flex cursor-pointer items-center gap-2 text-mute">
            <input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} className="size-4 accent-ink" />
            Turns real as you play
          </label>
        )}
      </div>

      {stage === "ready" && letters.length > 0 && (
        <ul aria-label="Keyboard" className="mt-4 flex flex-wrap gap-1">
          {letters.map(({ letter, label }) => (
            <li key={letter}>
              <button
                type="button"
                onPointerDown={() => {
                  const key = instrument.current?.byLetter.get(letter);
                  if (!key) return;
                  instrument.current?.press(key);
                  userHit.current(key);
                }}
                onPointerUp={() => {
                  const key = instrument.current?.byLetter.get(letter);
                  if (key) instrument.current?.release(key);
                }}
                onPointerLeave={() => {
                  const key = instrument.current?.byLetter.get(letter);
                  if (key) instrument.current?.release(key);
                }}
                title={label}
                className={`flex h-12 min-w-11 flex-col items-center justify-center border px-2 leading-none select-none active:bg-accent ${pressed.has(letter) ? "border-ink bg-accent" : "border-line hover:border-ink"}`}
              >
                <span className="font-medium">{letter.toUpperCase()}</span>
                <span className="mt-1 max-w-16 truncate text-[11px] text-mute">{label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {stage === "ready" && (
        <div className="mt-4">
          <Recorder getEngine={getEngine} name={object} />
        </div>
      )}

      {stage === "ready" && (
        <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-14">
          {partsPanel}
          {mode === "learn" ? lessonPanel : tunePanel}
        </div>
      )}

      {mode === "learn" && diagramPanel}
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
