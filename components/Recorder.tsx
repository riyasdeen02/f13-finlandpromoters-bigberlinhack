"use client";
import { useEffect, useRef, useState } from "react";
import type { Engine } from "@/lib/music/engine";
import { toMp3 } from "@/lib/music/mp3";

/**
 * Record what the app is playing, listen back, and save it as an MP3.
 * Only the app's own sound is captured, never the microphone.
 */
export function Recorder({ getEngine, name }: { getEngine: () => Engine; name: string }) {
  const [state, setState] = useState<"idle" | "recording" | "ready">("idle");
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const take = useRef<AudioBuffer | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    if (state !== "recording") return;
    const began = performance.now();
    const tick = setInterval(() => setSeconds(Math.floor((performance.now() - began) / 1000)), 250);
    return () => clearInterval(tick);
  }, [state]);

  useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
      source.current?.stop();
    },
    [],
  );

  const start = () => {
    const engine = getEngine();
    engine.wake();
    setProblem("");
    const rec = new MediaRecorder(engine.tap());
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      try {
        take.current = await engine.ctx.decodeAudioData(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer());
        setSeconds(Math.round(take.current.duration));
        setState("ready");
      } catch {
        setProblem("Nothing was recorded. Play something while it records.");
        setState("idle");
      }
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setState("recording");
  };

  const stopPlayback = () => {
    source.current?.stop();
    source.current = null;
    setPlaying(false);
  };

  const play = () => {
    if (playing) return stopPlayback();
    const engine = getEngine();
    if (!take.current) return;
    const src = engine.ctx.createBufferSource();
    src.buffer = take.current;
    src.connect(engine.ctx.destination); // straight to the speakers, so it is not recorded again
    src.onended = () => {
      if (source.current === src) {
        source.current = null;
        setPlaying(false);
      }
    };
    src.start();
    source.current = src;
    setPlaying(true);
  };

  const download = async () => {
    if (!take.current) return;
    setSaving(true);
    try {
      const url = URL.createObjectURL(await toMp3(take.current));
      const file = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "play-anything"}.mp3`;
      Object.assign(document.createElement("a"), { href: url, download: file }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setProblem("The MP3 could not be made. Record it again.");
    }
    setSaving(false);
  };

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const button = "flex h-10 items-center gap-2 border border-ink px-4 text-sm font-medium hover:bg-fog active:translate-y-px disabled:border-line disabled:text-mute";

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Recording">
      {state !== "recording" ? (
        <button type="button" onClick={start} className={button}>
          <span aria-hidden className="size-2.5 rounded-full bg-bad" />
          {state === "ready" ? "Record again" : "Record audio"}
        </button>
      ) : (
        <button type="button" onClick={() => recorder.current?.stop()} className={`${button} bg-accent`}>
          <span aria-hidden className="size-2.5 bg-ink" />
          Stop recording
        </button>
      )}
      {state === "ready" && (
        <>
          <button type="button" onClick={play} className={button}>
            {playing ? "Stop" : "Play it back"}
          </button>
          <button type="button" onClick={download} disabled={saving} className={`${button} bg-ink text-paper hover:bg-coal`}>
            {saving ? "Making MP3" : "Download MP3"}
          </button>
        </>
      )}
      <span className="tabular-nums text-mute" aria-live="polite">
        {problem || (state === "recording" ? `Recording ${time}` : state === "ready" ? `${time} recorded` : "")}
      </span>
    </div>
  );
}
