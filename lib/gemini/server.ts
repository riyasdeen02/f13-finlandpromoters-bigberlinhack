import "server-only";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Ask Gemini a question and get JSON back.
 * Returns null when there is no key or the call fails, so callers can fall back.
 */
export async function askJson<T>(
  prompt: string,
  /** A sound or picture for Gemini to take in, as base64. */
  media?: { mime: string; data: string },
  /** A stronger model for harder questions. Defaults to the fast one. */
  model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest",
): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const response = await fetch(`${BASE}/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          { parts: [...(media ? [{ inlineData: { mimeType: media.mime, data: media.data } }] : []), { text: prompt }] },
        ],
        generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
      }),
      signal: AbortSignal.timeout(40_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = await response.json();
    const text: unknown = body?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === "string" ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}
