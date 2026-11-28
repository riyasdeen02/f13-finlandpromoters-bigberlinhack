"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SvgView } from "@/components/SvgView";
import { draw } from "@/lib/espresso/client";
import type { DrawResult } from "@/lib/espresso/types";

const IDEAS = [
  "a red bicycle",
  "an espresso machine",
  "a dragon breathing fire",
  "A knight rides to a castle. A dragon guards a treasure chest. The knight flies home in a hot air balloon.",
];
const PAINTS = ["#e03131", "#f08c00", "#ffd43b", "#2f9e44", "#1c7ed6", "#7048e8", "#f783ac", "#343a40", "#ffffff"];

/** One step of the breadcrumb: the whole thing, then each part looked into. */
interface Crumb {
  label: string;
  request: string;
}

/** One movable piece of the drawing on screen. */
interface Piece {
  el: SVGGElement;
  name: string;
  /** Where "take apart" throws it, in drawing units. */
  ex: number;
  ey: number;
  /** Where the user has dragged it. */
  dx: number;
  dy: number;
}

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(/[.!?]+$/, ""))
    .filter(Boolean)
    .slice(0, 8);

export function Explorer() {
  const [text, setText] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [trail, setTrail] = useState<Crumb[]>([]);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [picked, setPicked] = useState("");
  const [apart, setApart] = useState(false);
  const [listening, setListening] = useState(false);

  const pending = useRef(new Map<string, Promise<DrawResult>>());
  const pieces = useRef<Piece[]>([]);
  const svgEl = useRef<SVGSVGElement | null>(null);
  const apartRef = useRef(false);
  const wanted = useRef("");

  const fetchDrawing = useCallback((request: string) => {
    let job = pending.current.get(request);
    if (!job) {
      job = draw({ request });
      job.catch(() => pending.current.delete(request));
      pending.current.set(request, job);
    }
    return job;
  }, []);

  /** Show the drawing for the last crumb of a trail. */
  const show = useCallback(
    async (next: Crumb[]) => {
      const request = next[next.length - 1].request;
      wanted.current = request;
      setTrail(next);
      setPicked("");
      setApart(false);
      apartRef.current = false;
      setProblem("");
      setLoading(true);
      try {
        const out = await fetchDrawing(request);
        if (wanted.current !== request) return;
        setResult(out);
      } catch (e) {
        if (wanted.current !== request) return;
        setProblem(e instanceof Error ? e.message : "The picture could not be made.");
      } finally {
        if (wanted.current === request) setLoading(false);
      }
    },
    [fetchDrawing],
  );

  const begin = (input: string) => {
    const list = sentences(input);
    if (list.length === 0) return;
    setText(input);
    setPages(list);
    setPage(0);
    if (list[1]) fetchDrawing(list[1]).catch(() => {});
    show([{ label: list[0], request: list[0] }]);
  };

  const turn = (to: number) => {
    setPage(to);
    if (pages[to + 1]) fetchDrawing(pages[to + 1]).catch(() => {});
    show([{ label: pages[to], request: pages[to] }]);
  };

  const place = useCallback((p: Piece) => {
    const k = apartRef.current ? 1 : 0;
    p.el.style.transform = `translate(${p.ex * k + p.dx}px, ${p.ey * k + p.dy}px)`;
  }, []);

  /** A new drawing is in the page: make its parts touchable. */
  const onReady = useCallback(
    (svg: SVGSVGElement) => {
      svgEl.current = svg;
      svg.style.overflow = "visible";
      const view = svg.viewBox.baseVal;
      const midX = view.x + view.width / 2;
      const midY = view.y + view.height / 2;

      const list: Piece[] = [...svg.querySelectorAll<SVGGElement>("g[data-component-id]")].map((el) => {
        const box = el.getBBox();
        return {
          el,
          name: el.dataset.part ?? "",
          ex: (box.x + box.width / 2 - midX) * 0.3,
          ey: (box.y + box.height / 2 - midY) * 0.3,
          dx: 0,
          dy: 0,
        };
      });
      pieces.current = list;
      setNames([...new Set(list.map((p) => p.name).filter(Boolean))]);

      const pieceOf = (target: EventTarget | null) => {
        const g = (target as Element | null)?.closest?.("g[data-part]");
        return g ? pieces.current.find((p) => p.el === g) : undefined;
      };

      // Hover: light up every piece with the same name.
      svg.addEventListener("pointerover", (e) => {
        const hit = pieceOf(e.target);
        if (!hit || svg.dataset.sel) return;
        svg.dataset.focus = "1";
        for (const p of pieces.current) p.el.toggleAttribute("data-hot", p.name === hit.name);
      });
      svg.addEventListener("pointerleave", () => {
        if (svg.dataset.sel) return;
        delete svg.dataset.focus;
      });

      // Press and move drags one piece. Press and release picks its name.
      svg.addEventListener("pointerdown", (e) => {
        const hit = pieceOf(e.target);
        if (!hit) {
          setPicked("");
          return;
        }
        const scale = svg.getScreenCTM()?.a || 1;
        const from = { x: e.clientX, y: e.clientY, dx: hit.dx, dy: hit.dy };
        let moved = false;
        const move = (m: PointerEvent) => {
          const mx = m.clientX - from.x;
          const my = m.clientY - from.y;
          if (!moved && Math.hypot(mx, my) < 5) return;
          moved = true;
          hit.el.setAttribute("data-dragging", "");
          hit.dx = from.dx + mx / scale;
          hit.dy = from.dy + my / scale;
          place(hit);
        };
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          hit.el.removeAttribute("data-dragging");
          if (!moved) setPicked((now) => (now === hit.name ? "" : hit.name));
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
    },
    [place],
  );

  // Keep the highlight in step with the picked part.
  useEffect(() => {
    const svg = svgEl.current;
    if (!svg) return;
    if (picked) {
      svg.dataset.sel = "1";
      svg.dataset.focus = "1";
      for (const p of pieces.current) p.el.toggleAttribute("data-hot", p.name === picked);
    } else {
      delete svg.dataset.sel;
      delete svg.dataset.focus;
    }
  }, [picked, result]);

  // Start drawing the inside of a part as soon as it is picked, so "Look inside" is quick.
  const here = trail[trail.length - 1];
  const insideRequest = picked && here ? `the ${picked} of ${here.label}` : "";
  useEffect(() => {
    if (insideRequest) fetchDrawing(insideRequest).catch(() => {});
  }, [insideRequest, fetchDrawing]);

  const toggleApart = () => {
    apartRef.current = !apart;
    setApart(!apart);
    pieces.current.forEach(place);
  };

  const paint = (colour: string) => {
    for (const p of pieces.current) {
      if (p.name !== picked) continue;
      for (const shape of p.el.querySelectorAll("path")) shape.setAttribute("fill", colour);
    }
  };

  const hide = () => {
    for (const p of pieces.current) if (p.name === picked) p.el.setAttribute("data-gone", "");
    setPicked("");
  };

  const reset = () => {
    pieces.current = pieces.current.map((p) => ({ ...p, dx: 0, dy: 0 }));
    for (const p of pieces.current) p.el.removeAttribute("data-gone");
    apartRef.current = false;
    setApart(false);
    pieces.current.forEach(place);
    setPicked("");
  };

  const listen = () => {
    const w = window as unknown as Record<string, unknown>;
    const Recognition = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
          onend: () => void;
          start: () => void;
        })
      | undefined;
    if (!Recognition) {
      setProblem("This browser cannot listen. Type the words instead.");
      return;
    }
    const rec = new Recognition();
    rec.lang = "en-US";
    rec.onresult = (e) => begin(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const started = trail.length > 0;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 md:p-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Take Anything Apart</h1>
        <p className="text-sm text-mute">
          Name a thing or tell a short story. Then tap, drag, paint and look inside every part.
        </p>
      </header>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          begin(text);
        }}
      >
        <label htmlFor="words" className="sr-only">
          A thing or a story
        </label>
        <input
          id="words"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="a red bicycle"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2.5 text-base"
        />
        <button
          type="button"
          onClick={listen}
          aria-pressed={listening}
          className="rounded-md border border-line bg-white px-4 py-2.5 font-medium aria-pressed:bg-accent"
        >
          {listening ? "Listening…" : "Speak"}
        </button>
        <button type="submit" className="rounded-md bg-ink px-5 py-2.5 font-medium text-white active:scale-[0.98]">
          Draw
        </button>
      </form>

      {!started && (
        <ul className="flex flex-wrap gap-1.5">
          {IDEAS.map((idea) => (
            <li key={idea}>
              <button
                type="button"
                onClick={() => begin(idea)}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-sm hover:border-ink"
              >
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}

      {started && (
        <>
          <nav aria-label="Where you are" className="flex flex-wrap items-center gap-1 text-sm">
            {trail.map((crumb, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span className="text-mute">›</span>}
                {i < trail.length - 1 ? (
                  <button type="button" onClick={() => show(trail.slice(0, i + 1))} className="underline">
                    {crumb.label}
                  </button>
                ) : (
                  <span className="font-semibold">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>

          <div className="explore relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-line bg-white">
            {result && <SvgView svg={result.svg} className="absolute inset-0 p-[9%]" onReady={onReady} />}
            {loading && (
              <p className="absolute inset-0 grid place-items-center bg-white/85 p-8 text-center text-mute motion-safe:animate-pulse">
                Drawing {here?.label}. This can take a few seconds.
              </p>
            )}
            {problem && !loading && (
              <p role="alert" className="absolute inset-x-4 top-4 rounded-md bg-accent/40 p-3 text-sm">
                {problem}
              </p>
            )}
          </div>

          <div className="flex min-h-11 flex-wrap items-center gap-2" aria-live="polite">
            {picked ? (
              <>
                <span className="rounded-full bg-accent px-3 py-1.5 text-sm font-semibold">{picked}</span>
                <button
                  type="button"
                  onClick={() => show([...trail, { label: picked, request: insideRequest }])}
                  className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white active:scale-[0.98]"
                >
                  Look inside
                </button>
                <span className="flex gap-1" role="group" aria-label="Paint this part">
                  {PAINTS.map((colour) => (
                    <button
                      key={colour}
                      type="button"
                      onClick={() => paint(colour)}
                      aria-label={`Paint ${colour}`}
                      className="size-8 rounded-full border border-line active:scale-90"
                      style={{ background: colour }}
                    />
                  ))}
                </span>
                <button type="button" onClick={hide} className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium">
                  Remove
                </button>
              </>
            ) : (
              <p className="text-sm text-mute">
                {names.length > 0
                  ? "Tap a part to pick it. Drag a part to move it."
                  : !loading && result
                    ? "This picture has no separate parts. Try naming one thing."
                    : ""}
              </p>
            )}
            <span className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={toggleApart}
                aria-pressed={apart}
                className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium aria-pressed:bg-accent"
              >
                {apart ? "Put together" : "Take apart"}
              </button>
              <button type="button" onClick={reset} className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium">
                Reset
              </button>
            </span>
          </div>

          {names.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Parts">
              {names.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => setPicked(picked === name ? "" : name)}
                    aria-pressed={picked === name}
                    className="rounded-full border border-line bg-white px-2.5 py-1 text-xs hover:border-ink aria-pressed:border-ink aria-pressed:bg-accent"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {pages.length > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => turn(page - 1)}
                disabled={page === 0}
                className="rounded-md border border-line bg-white px-4 py-2 font-medium disabled:opacity-40"
              >
                Back
              </button>
              <p className="text-center">
                <span className="text-sm tabular-nums text-mute">
                  Page {page + 1} of {pages.length}
                </span>
                <br />
                {pages[page]}.
              </p>
              <button
                type="button"
                onClick={() => turn(page + 1)}
                disabled={page === pages.length - 1}
                className="rounded-md bg-ink px-4 py-2 font-medium text-white disabled:opacity-40"
              >
                Next page
              </button>
            </div>
          )}
        </>
      )}

      <footer className="mt-auto pt-4 text-xs text-mute">
        Drawn live by F13 Espresso ·{" "}
        <Link href="/game" className="underline">
          Guessing game
        </Link>{" "}
        ·{" "}
        <Link href="/playground" className="underline">
          Playground
        </Link>
      </footer>
    </main>
  );
}
