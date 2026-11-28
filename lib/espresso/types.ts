/** Shared between server and browser. No secrets, no node imports. */

export const LANGUAGES = [
  "en", "fr", "de", "es", "it", "pt-PT", "pt-BR", "nl", "ca", "eu", "gl", "cy",
  "ga", "mt", "sv", "da", "nb", "fi", "is", "pl", "cs", "sk", "hu", "sl", "hr",
  "ro", "et", "lv", "lt", "bg", "sr", "sr-Latn", "bs", "mk", "sq", "el", "tr",
  "uk", "ru", "be", "zh-Hans", "zh-Hant", "ja", "ko", "id", "ms", "fil", "vi",
  "th", "hi", "bn", "ar", "fa", "ur", "he",
] as const;

export type Language = (typeof LANGUAGES)[number];

export const MAX_REQUEST_CHARS = 8000;

export interface DrawRequest {
  /** What to draw: "a red bicycle", "the water cycle", "map of Peru"... */
  request: string;
  /** Name each part of a drawing beside it. Drawings only. */
  labels?: boolean;
  /** Language of a drawing's labels. Default "en". */
  language?: Language;
  /** Also return a PNG photo that lies exactly under the drawing. */
  photo?: boolean;
  /** Skip the cache and ask the model again (gives a new variant). */
  fresh?: boolean;
}

export interface DrawPhoto {
  format: string;
  width: number;
  height: number;
  /** data: URL, ready for <img src>. */
  dataUrl: string;
}

export interface DrawResult {
  svg: string;
  /** Present only when `photo: true` was asked and one was made. */
  photo?: DrawPhoto;
  cached: boolean;
  /** Milliseconds the upstream call took (0 when cached). */
  ms: number;
}

export interface DrawErrorBody {
  error: { code: string; message: string; status: number };
}
