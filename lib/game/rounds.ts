export interface Round {
  /** What Espresso is asked to draw. */
  prompt: string;
  /** Guesses that count as right. The first is shown as the answer. */
  answers: string[];
}

/** All of these were checked against the live model and come back with many named parts. */
export const ROUNDS: Round[] = [
  { prompt: "a red bicycle", answers: ["bicycle", "bike", "cycle"] },
  { prompt: "a dragon breathing fire", answers: ["dragon"] },
  { prompt: "a wizard holding a staff", answers: ["wizard", "sorcerer", "mage", "magician"] },
  { prompt: "a treasure chest full of gold coins, cartoon style", answers: ["treasure chest", "treasure", "chest"] },
  { prompt: "a sports car, top-down view", answers: ["car", "sports car", "racecar", "race car"] },
  { prompt: "a friendly toy robot", answers: ["robot", "android"] },
  { prompt: "a cat riding a skateboard", answers: ["cat", "skateboard", "kitten"] },
  { prompt: "a hot air balloon", answers: ["hot air balloon", "balloon"] },
  { prompt: "a spaceship, side view", answers: ["spaceship", "space ship", "starship", "rocket", "spacecraft"] },
  { prompt: "the queen of hearts playing card", answers: ["playing card", "queen of hearts", "queen", "card"] },
  { prompt: "a human skeleton", answers: ["skeleton", "bones"] },
  { prompt: "an espresso machine", answers: ["espresso machine", "coffee machine", "coffee maker", "espresso"] },
];

const clean = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** One typo is forgiven on longer words. */
function near(a: string, b: string) {
  if (a === b) return true;
  if (b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return true;
}

export function isRight(guess: string, answers: string[]) {
  const g = clean(guess);
  if (!g) return false;
  const words = g.split(" ");
  return answers.some((answer) => {
    const a = clean(answer);
    return near(g, a) || (!a.includes(" ") && words.some((w) => near(w, a)));
  });
}

/** Part names can give the game away ("dragon wing"): blank those words. */
export function maskName(name: string, answers: string[]) {
  const secret = new Set(answers.flatMap((a) => clean(a).split(" ")));
  return name
    .split(" ")
    .map((w) => (secret.has(clean(w)) ? "???" : w))
    .join(" ");
}

export function shuffle<T>(list: T[]) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A challenge link carries the round in the URL. Same words always give the same picture. */
export function encodeChallenge(round: Round) {
  const bytes = new TextEncoder().encode(JSON.stringify(round));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeChallenge(code: string): Round | null {
  try {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const round = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (typeof round?.prompt !== "string" || !Array.isArray(round?.answers)) return null;
    return {
      prompt: round.prompt.slice(0, 300),
      answers: round.answers.filter((a: unknown) => typeof a === "string").slice(0, 8),
    };
  } catch {
    return null;
  }
}
