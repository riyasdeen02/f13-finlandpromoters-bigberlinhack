import "server-only";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Ask Gemini a question and get JSON back.
 * Returns null when there is no key or the call fails, so callers can fall back.
 */
export async function askJson<T>(
  prompt: string,
  /** A sound for Gemini to listen to, as base64. */
  audio?: { mime: string; data: string },
): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
  try {
    const response = await fetch(`${BASE}/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          { parts: [...(audio ? [{ inlineData: { mimeType: audio.mime, data: audio.data } }] : []), { text: prompt }] },
        ],
        generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
      }),
      signal: AbortSignal.timeout(30_000),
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
