"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SvgView } from "@/components/SvgView";
import { draw } from "@/lib/espresso/client";
import type { DrawResult } from "@/lib/espresso/types";
import {
  ROUNDS,
  decodeChallenge,
  encodeChallenge,
  isRight,
  maskName,
  shuffle,
  type Round,
} from "@/lib/game/rounds";

const ROUNDS_PER_GAME = 5;
const MAX_STEPS = 10;
const STEP_MS = 2600;

type Phase = "start" | "loading" | "playing" | "right" | "missed" | "failed" | "done";

/** One reveal step: some parts of the drawing and the names shown for them. */
interface Step {
  els: SVGGElement[];
  names: string[];
}

/** Split a drawing into reveal steps, smallest and least telling parts first. */
function planSteps(svg: SVGSVGElement, answers: string[]): Step[] {
  const byName = new Map<string, { els: SVGGElement[]; area: number }>();
  for (const el of svg.querySelectorAll<SVGGElement>("g[data-component-id]")) {
    const name = el.dataset.part ?? "";
    const box = el.getBBox();
    const entry = byName.get(name) ?? { els: [], area: 0 };
    entry.els.push(el);
    entry.area += box.width * box.height;
    byName.set(name, entry);
    el.style.transition = "opacity 500ms ease-out";
    el.style.opacity = "0";
  }
  const groups = [...byName.entries()].sort((a, b) => a[1].area - b[1].area);
  const size = Math.max(1, Math.ceil(groups.length / MAX_STEPS));
  const steps: Step[] = [];
  for (let i = 0; i < groups.length; i += size) {
    const chunk = groups.slice(i, i + size);
    steps.push({
      els: chunk.flatMap(([, g]) => g.els),
      names: chunk.map(([name]) => maskName(name, answers)).filter(Boolean),
    });
  }
  return steps;
}

export function Game() {
  const [phase, setPhase] = useState<Phase>("start");
  const [rounds, setRounds] = useState<Round[]>([]);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [shown, setShown] = useState(0);
  const [score, setScore] = useState(0);
  const [gained, setGained] = useState(0);
  const [guess, setGuess] = useState("");
  const [wrong, setWrong] = useState(0);
  const [problem, setProblem] = useState("");

  const pending = useRef(new Map<string, Promise<DrawResult>>());
  const input = useRef<HTMLInputElement>(null);
  const round = rounds[index];

  const fetchRound = useCallback((r: Round | undefined) => {
    if (!r) return null;
    let job = pending.current.get(r.prompt);
    if (!job) {
      job = draw({ request: r.prompt });
      job.catch(() => pending.current.delete(r.prompt));
      pending.current.set(r.prompt, job);
    }
    return job;
  }, []);

  const load = useCallback(
    async (list: Round[], i: number) => {
      setIndex(i);
      setPhase("loading");
      setResult(null);
      setSteps([]);
      setShown(0);
      setGuess("");
      setProblem("");
      fetchRound(list[i + 1])?.catch(() => {}); // warm the next one while this one is played
      try {
        setResult(await fetchRound(list[i])!);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "The picture could not be made.");
        setPhase("failed");
      }
    },
    [fetchRound],
  );

  const start = () => {
    const code = new URLSearchParams(window.location.search).get("c");
    const challenge = code ? decodeChallenge(code) : null;
    const list = challenge ? [challenge] : shuffle(ROUNDS).slice(0, ROUNDS_PER_GAME);
    setRounds(list);
    setScore(0);
    load(list, 0);
  };

  const onReady = useCallback(
    (el: SVGSVGElement) => {
      const plan = planSteps(el, round?.answers ?? []);
      setSteps(plan);
      setShown(0);
      setPhase("playing");
    },
    [round],
  );

  // Reveal one more step on a timer while the round is live.
  useEffect(() => {
    if (phase !== "playing" || steps.length === 0) return;
    if (shown >= steps.length) {
      const t = setTimeout(() => setPhase("missed"), STEP_MS * 2);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 600 : STEP_MS);
    return () => clearTimeout(t);
  }, [phase, shown, steps]);

  // Keep the drawing in step with the state.
  useEffect(() => {
    const all = phase === "right" || phase === "missed";
    steps.forEach((step, i) => {
      for (const el of step.els) el.style.opacity = all || i < shown ? "1" : "0";
    });
  }, [steps, shown, phase]);

  useEffect(() => {
    if (phase === "playing") input.current?.focus();
  }, [phase, wrong]);

  const submit = () => {
    if (phase !== "playing" || !round || !guess.trim()) return;
    if (isRight(guess, round.answers)) {
      const left = steps.length - Math.max(shown, 1);
      const points = 100 + Math.round((900 * left) / Math.max(steps.length - 1, 1));
      setGained(points);
      setScore((s) => s + points);
      setPhase("right");
    } else {
      setWrong((n) => n + 1);
      setGuess("");
    }
  };

  const next = () => (index + 1 < rounds.length ? load(rounds, index + 1) : setPhase("done"));

  const names = steps.slice(0, shown).flatMap((s) => s.names);
  const over = phase === "right" || phase === "missed";

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 md:p-8">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">Piece by Piece</h1>
        {rounds.length > 0 && phase !== "start" && (
          <p className="text-sm tabular-nums text-mute">
            {rounds.length > 1 && `Round ${Math.min(index + 1, rounds.length)} of ${rounds.length} · `}
            <span className="font-semibold text-ink">{score}</span> points
          </p>
        )}
      </header>

      {phase === "start" && (
        <section className="flex flex-col gap-5 rounded-lg border border-line bg-white p-6">
          <p className="text-lg">
            A secret drawing appears one piece at a time. Guess what it is before it is finished.
            The fewer pieces you need, the more points you get.
          </p>
          <button
            type="button"
            onClick={start}
            className="self-start rounded-md bg-ink px-5 py-3 font-medium text-white active:scale-[0.98]"
          >
            Start game
          </button>
        </section>
      )}

      {phase === "done" && (
        <section className="flex flex-col gap-5 rounded-lg border border-line bg-white p-6">
          <p className="text-lg">
            You scored <span className="font-semibold tabular-nums">{score}</span> out of{" "}
            <span className="tabular-nums">{rounds.length * 1000}</span>.
          </p>
          <button
            type="button"
            onClick={start}
            className="self-start rounded-md bg-ink px-5 py-3 font-medium text-white active:scale-[0.98]"
          >
            Play again
          </button>
          <ChallengeForm />
        </section>
      )}

      {phase !== "start" && phase !== "done" && (
        <>
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-line bg-white">
            {result && <SvgView svg={result.svg} className="absolute inset-0 p-4" onReady={onReady} />}
            {phase === "loading" && (
              <p className="absolute inset-0 grid place-items-center p-8 text-center text-mute motion-safe:animate-pulse">
                Sketching a secret drawing. This can take a few seconds.
              </p>
            )}
            {phase === "failed" && (
              <div role="alert" className="absolute inset-0 grid place-items-center p-8 text-center">
                <div className="flex flex-col items-center gap-3">
                  <p>{problem}</p>
                  <button
                    type="button"
                    onClick={() => load(rounds, index)}
                    className="rounded-md border border-line px-4 py-2 font-medium"
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
            {phase === "playing" && steps.length > 0 && (
              <div
                className="absolute inset-x-0 bottom-0 flex gap-1 p-2"
                role="progressbar"
                aria-label="Pieces revealed"
                aria-valuemin={0}
                aria-valuemax={steps.length}
                aria-valuenow={shown}
              >
                {steps.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i < shown ? "bg-ink" : "bg-line"}`}
                  />
                ))}
              </div>
            )}
          </div>

          <ul className="flex min-h-8 flex-wrap gap-1.5" aria-label="Pieces so far">
            {[...new Set(names)].map((name) => (
              <li key={name} className="rounded-full bg-accent/50 px-2.5 py-1 text-xs">
                {name}
              </li>
            ))}
          </ul>

          {phase === "playing" && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <label htmlFor="guess" className="sr-only">
                Your guess
              </label>
              <input
                id="guess"
                ref={input}
                key={wrong}
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
                placeholder={wrong ? "Not that. Guess again" : "What is it?"}
                autoComplete="off"
                className={`min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2.5 text-base ${wrong ? "motion-safe:animate-[shake_300ms]" : ""}`}
              />
              <button
                type="submit"
                className="rounded-md bg-ink px-5 py-2.5 font-medium text-white active:scale-[0.98]"
              >
                Guess
              </button>
              <button
                type="button"
                onClick={() => setPhase("missed")}
                className="rounded-md border border-line bg-white px-4 py-2.5 font-medium"
              >
                Give up
              </button>
            </form>
          )}

          {over && round && (
            <div className="flex flex-wrap items-center justify-between gap-3" aria-live="polite">
              <p className="text-lg">
                {phase === "right" ? (
                  <>
                    Yes, <span className="font-semibold">{round.answers[0]}</span>.{" "}
                    <span className="tabular-nums">+{gained}</span> points
                  </>
                ) : (
                  <>
                    It was <span className="font-semibold">{round.answers[0]}</span>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={next}
                autoFocus
                className="rounded-md bg-ink px-5 py-2.5 font-medium text-white active:scale-[0.98]"
              >
                {index + 1 < rounds.length ? "Next drawing" : "See score"}
              </button>
            </div>
          )}
        </>
      )}

      <footer className="mt-auto pt-4 text-xs text-mute">
        Drawn live by F13 Espresso ·{" "}
        <Link href="/" className="underline">
          Explorer
        </Link>{" "}
        ·{" "}
        <Link href="/playground" className="underline">
          Playground
        </Link>
      </footer>
    </main>
  );
}

/** Make a link that challenges a friend with any drawing. */
function ChallengeForm() {
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [link, setLink] = useState("");

  return (
    <form
      className="flex flex-col gap-3 border-t border-line pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!prompt.trim() || !answer.trim()) return;
        const code = encodeChallenge({ prompt: prompt.trim(), answers: [answer.trim()] });
        const url = `${window.location.origin}/game?c=${code}`;
        setLink(url);
        navigator.clipboard?.writeText(url).catch(() => {});
      }}
    >
      <p className="font-medium">Challenge a friend with your own drawing</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="c-prompt" className="text-sm">
          What to draw
        </label>
        <input
          id="c-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="a pirate ship with black sails"
          className="rounded-md border border-line px-3 py-2"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="c-answer" className="text-sm">
          The word they must guess
        </label>
        <input
          id="c-answer"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="ship"
          className="rounded-md border border-line px-3 py-2"
        />
      </div>
      <button type="submit" className="self-start rounded-md border border-line px-4 py-2 font-medium">
        Create link
      </button>
      {link && (
        <p className="break-all text-sm" aria-live="polite">
          Link copied: <a href={link} className="underline">{link}</a>
        </p>
      )}
    </form>
  );
}
