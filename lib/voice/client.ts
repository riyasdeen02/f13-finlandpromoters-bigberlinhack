"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Heard } from "@/app/api/listen/route";

export type { Heard };

const MAX_MS = 8000;
const QUIET_MS = 1300;

/** 16-bit mono WAV, the plainest format a speech model accepts. */
function toWav(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/**
 * Speak to the app. Records until the person stops talking, then asks the server what was said
 * and what they want. Works in any browser with a microphone.
 */
export function useVoice(tab: string, onHeard: (heard: Heard) => void) {
  const [state, setState] = useState<"idle" | "listening" | "thinking">("idle");
  const [note, setNote] = useState("");
  const stopRef = useRef<(() => void) | null>(null);
  const handler = useRef(onHeard);

  useEffect(() => {
    handler.current = onHeard;
  });
  useEffect(() => () => stopRef.current?.(), []);

  const toggle = useCallback(async () => {
    if (stopRef.current) {
      stopRef.current();
      return;
    }
    setNote("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setNote("The microphone is blocked. Allow it in the browser.");
      return;
    }
    const ctx = new AudioContext();
    const ear = ctx.createAnalyser();
    ear.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(ear);
    const scratch = new Float32Array(ear.fftSize);
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);

    const began = performance.now();
    let spoke = false;
    let lastSound = began;
    const watch = setInterval(() => {
      ear.getFloatTimeDomainData(scratch);
      let sum = 0;
      for (const v of scratch) sum += v * v;
      const now = performance.now();
      if (Math.sqrt(sum / scratch.length) > 0.02) {
        spoke = true;
        lastSound = now;
      }
      if ((spoke && now - lastSound > QUIET_MS) || now - began > MAX_MS) stop();
    }, 100);

    const stop = () => {
      if (!stopRef.current) return;
      stopRef.current = null;
      clearInterval(watch);
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
    };

    recorder.onstop = async () => {
      if (!spoke) {
        void ctx.close();
        setState("idle");
        setNote("Nothing was heard. Press the microphone and speak.");
        return;
      }
      setState("thinking");
      try {
        const audio = await ctx.decodeAudioData(await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer());
        // Speech needs only 16 kHz mono, which keeps the upload small.
        const offline = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
        const src = offline.createBufferSource();
        src.buffer = audio;
        src.connect(offline.destination);
        src.start();
        const small = await offline.startRendering();
        const response = await fetch("/api/listen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tab, audio: toBase64(toWav(small.getChannelData(0), 16000)) }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message);
        const heard = body as Heard;
        if (heard.action === "none") setNote(heard.heard ? `Heard "${heard.heard}", but not what to do with it.` : "That was not clear. Try again.");
        else {
          setNote(`Heard "${heard.heard}"`);
          handler.current(heard);
        }
      } catch (e) {
        setNote(e instanceof Error && e.message ? e.message : "That could not be understood. Try again.");
      }
      void ctx.close();
      setState("idle");
    };

    stopRef.current = stop;
    recorder.start();
    setState("listening");
  }, [tab]);

  return { state, note, toggle };
}
