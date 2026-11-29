"use client";

const IDEAS: { name: string; wacky: boolean }[] = [
  { name: "a guitar", wacky: false },
  { name: "a drum kit", wacky: false },
  { name: "a piano keyboard with one octave of keys", wacky: false },
  { name: "a violin", wacky: false },
  { name: "a trumpet", wacky: false },
  { name: "a kalimba", wacky: false },
  { name: "a coffee machine", wacky: true },
  { name: "a rubber duck", wacky: true },
  { name: "a toaster", wacky: true },
  { name: "a washing machine", wacky: true },
  { name: "a traffic cone", wacky: true },
  { name: "a bicycle bell", wacky: true },
];

/** Up to six ideas: a mix of real instruments and odd objects, narrowed by what is typed. */
function pick(typed: string, taken: string[]) {
  const q = typed.trim().toLowerCase().replace(/^an? /, "");
  const free = IDEAS.filter((i) => !taken.includes(i.name));
  if (q) return free.filter((i) => i.name.includes(q)).slice(0, 6);
  // Nothing typed: alternate normal and wacky so both kinds are always on offer.
  const normal = free.filter((i) => !i.wacky);
  const wacky = free.filter((i) => i.wacky);
  return Array.from({ length: 3 }, (_, k) => [normal[k], wacky[k]]).flat().filter(Boolean);
}

/**
 * Spotlight-style results under the add bar. Arrow keys move through them; Enter or a click adds one.
 */
export function Suggestions({
  typed,
  taken,
  onPick,
  onBack,
}: {
  typed: string;
  /** Names already on stage, left out. */
  taken: string[];
  onPick: (name: string) => void;
  /** Arrow up from the first row returns to the text field. */
  onBack: () => void;
}) {
  const ideas = pick(typed, taken);
  if (!ideas.length) return null;

  const move = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const row = e.currentTarget.parentElement;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      (row?.nextElementSibling?.firstElementChild as HTMLElement | null)?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = row?.previousElementSibling?.firstElementChild as HTMLElement | null;
      if (prev) prev.focus();
      else onBack();
    }
  };

  return (
    <ul aria-label="Suggestions" className="mt-2 rounded-[20px] border border-carbon bg-paper-white p-1.5">
      {ideas.map((idea) => (
        <li key={idea.name}>
          <button
            type="button"
            onClick={() => onPick(idea.name)}
            onKeyDown={move}
            className="block w-full rounded-full px-4 py-2 text-left text-base leading-tight font-medium hover:bg-lavender focus-visible:bg-carbon focus-visible:text-paper-white focus-visible:outline-none"
          >
            {idea.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
