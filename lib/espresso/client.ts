"use client";
import { useCallback, useRef, useState } from "react";
import type { DrawErrorBody, DrawRequest, DrawResult } from "./types";

export class DrawError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "DrawError";
  }
}

/** Ask our own server for a picture. Safe to call from the browser. */
export async function draw(req: DrawRequest, signal?: AbortSignal): Promise<DrawResult> {
  const response = await fetch("/api/draw", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const e = (body as DrawErrorBody | null)?.error;
    throw new DrawError(
      e?.code ?? "unknown",
      e?.message ?? "The picture could not be made. Try again.",
      response.status,
    );
  }
  return body as DrawResult;
}

/** React state around `draw`. A new call cancels the one before it. */
export function useDraw() {
  const [result, setResult] = useState<DrawResult | null>(null);
  const [error, setError] = useState<DrawError | null>(null);
  const [loading, setLoading] = useState(false);
  const running = useRef<AbortController | null>(null);

  const run = useCallback(async (req: DrawRequest) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setLoading(true);
    setError(null);
    try {
      const out = await draw(req, controller.signal);
      setResult(out);
      return out;
    } catch (e) {
      if (controller.signal.aborted) return null;
      setError(e instanceof DrawError ? e : new DrawError("unknown", String(e), 0));
      return null;
    } finally {
      if (running.current === controller) setLoading(false);
    }
  }, []);

  return { draw: run, result, error, loading };
}
