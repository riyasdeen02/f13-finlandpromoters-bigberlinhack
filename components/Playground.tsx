"use client";
import { useCallback, useState } from "react";
import { SvgView } from "@/components/SvgView";
import { useDraw } from "@/lib/espresso/client";
import { downloadSvg } from "@/lib/espresso/svg";
import { LANGUAGES, MAX_REQUEST_CHARS, type Language } from "@/lib/espresso/types";

const EXAMPLES = [
  "a red bicycle",
  "a friendly toy robot",
  "the water cycle",
  "cross-section of a volcano",
  "bar chart of votes: Yes 412, No 288, Abstain 37",
  "flowchart of how a pull request gets merged",
  "map of Germany with Berlin, Hamburg and Munich marked",
  "map of Europe with Germany, France and Poland highlighted",
];

export function Playground() {
  const { draw, result, error, loading } = useDraw();
  const [request, setRequest] = useState("a red bicycle");
  const [labels, setLabels] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [fade, setFade] = useState(0);
  const [part, setPart] = useState("");

  // Demo of working with the live SVG: show the name of the part under the pointer.
  const onReady = useCallback((el: SVGSVGElement) => {
    setPart("");
    el.addEventListener("pointerover", (e) => {
      const g = (e.target as Element).closest<SVGGElement>("g[data-part]");
      setPart(g?.dataset.part ?? "");
    });
    el.addEventListener("pointerleave", () => setPart(""));
  }, []);

  const send = (text = request, fresh = false) => {
    if (!text.trim()) return;
    setFade(0);
    draw({ request: text, labels, language, photo, fresh });
  };

  const stats = result
    ? `${(result.svg.length / 1024).toFixed(1)} kB` +
      (result.cached ? " · from cache" : ` · ${(result.ms / 1000).toFixed(1)} s`)
    : null;

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-4 md:grid-cols-[22rem_1fr] md:p-8">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <header>
          <p className="text-xs font-semibold uppercase tracking-widest text-mute">
            F13 Espresso
          </p>
          <h1 className="mt-1 text-2xl font-semibold">Playground</h1>
        </header>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="request" className="text-sm font-medium">
            What to draw
          </label>
          <textarea
            id="request"
            rows={4}
            maxLength={MAX_REQUEST_CHARS}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
            }}
            className="resize-y rounded-md border border-line bg-white p-3 text-base"
          />
        </div>

        <fieldset className="flex flex-col gap-3 text-sm">
          <legend className="sr-only">Options</legend>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={labels}
              onChange={(e) => setLabels(e.target.checked)}
              className="size-4 accent-ink"
            />
            Label the parts
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={photo}
              onChange={(e) => setPhoto(e.target.checked)}
              className="size-4 accent-ink"
            />
            Also make a photo
          </label>
          <label className="flex items-center justify-between gap-2">
            Label language
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              disabled={!labels}
              className="rounded-md border border-line bg-white px-2 py-1.5 disabled:opacity-50"
            >
              {LANGUAGES.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
        </fieldset>

        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-md bg-ink px-4 py-2.5 font-medium text-white active:scale-[0.98]"
          >
            {loading ? "Drawing…" : "Draw"}
          </button>
          <button
            type="button"
            onClick={() => send(request, true)}
            title="Skip the cache and draw a new variant"
            className="rounded-md border border-line bg-white px-4 py-2.5 font-medium active:scale-[0.98]"
          >
            Redraw
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Try one</p>
          <ul className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  onClick={() => {
                    setRequest(text);
                    send(text);
                  }}
                  className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-xs hover:border-ink"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </form>

      <section className="flex min-w-0 flex-col gap-3" aria-live="polite">
        <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-white md:aspect-auto md:min-h-[32rem] md:flex-1">
          {result ? (
            <>
              <SvgView
                svg={result.svg}
                className="absolute inset-0 p-4 [&_[data-part]]:cursor-pointer [&_[data-part]]:transition-opacity [&_[data-part]:hover]:opacity-50"
                onReady={onReady}
              />
              {part && (
                <p className="absolute left-3 top-3 rounded-md bg-ink px-2 py-1 text-xs text-white">
                  {part}
                </p>
              )}
              {result.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={result.photo.dataUrl}
                  alt=""
                  className="pointer-events-none absolute inset-0 size-full object-contain p-4"
                  style={{ opacity: fade }}
                />
              )}
            </>
          ) : (
            !loading &&
            !error && (
              <p className="absolute inset-0 grid place-items-center p-8 text-center text-mute">
                Describe a thing, a diagram, a chart or a map, then press Draw.
              </p>
            )
          )}

          {loading && (
            <div className="absolute inset-0 grid place-items-center bg-white/80">
              <div className="flex flex-col items-center gap-3 text-sm text-mute">
                <svg viewBox="0 0 64 64" className="size-14" aria-hidden>
                  <path
                    d="M8 40c8-24 16 16 24-8s16 16 24-8"
                    fill="none"
                    stroke="var(--color-ink)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray="90"
                    strokeDashoffset="90"
                    className="motion-safe:animate-[sketch_1.4s_ease-in-out_infinite_alternate]"
                  />
                </svg>
                Drawing. This can take a minute.
              </div>
            </div>
          )}

          {error && !loading && (
            <div
              role="alert"
              className="absolute inset-x-4 top-4 rounded-md border border-line bg-accent/30 p-3 text-sm"
            >
              <p className="font-medium">{error.message}</p>
              <p className="mt-0.5 text-mute">
                {error.code}
                {error.status ? ` · ${error.status}` : ""}
              </p>
            </div>
          )}
        </div>

        {result && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="tabular-nums text-mute">{stats}</span>
            {result.photo && (
              <label className="flex items-center gap-2">
                Drawing
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={fade}
                  onChange={(e) => setFade(Number(e.target.value))}
                  className="accent-ink"
                />
                Photo
              </label>
            )}
            <button
              type="button"
              onClick={() => downloadSvg(result.svg)}
              className="ml-auto rounded-md border border-line bg-white px-3 py-1.5 font-medium"
            >
              Download SVG
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
