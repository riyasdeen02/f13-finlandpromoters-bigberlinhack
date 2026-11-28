import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  LANGUAGES,
  MAX_IMAGE_CHARS,
  MAX_REQUEST_CHARS,
  type DrawRequest,
  type DrawResult,
} from "./types";

const DEFAULT_BASE_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1";
const TIMEOUT_MS = 300_000; // the doc asks for up to 300 s per request
const MIN_GAP_MS = 550; // limit is 2 requests a second per email
const MAX_ATTEMPTS = 3;
const CACHE_DIR = path.join(process.cwd(), ".cache", "espresso");

export class EspressoError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "EspressoError";
  }
}

// Survive dev hot reloads: one limiter and one in-flight map per process.
const state = ((globalThis as Record<string, unknown>).__espresso ??= {
  nextSlot: 0,
  inflight: new Map<string, Promise<DrawResult>>(),
}) as { nextSlot: number; inflight: Map<string, Promise<DrawResult>> };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Space out request starts so we stay under 2 a second. */
async function takeSlot() {
  const now = Date.now();
  const at = Math.max(now, state.nextSlot);
  state.nextSlot = at + MIN_GAP_MS;
  if (at > now) await sleep(at - now);
}

export function validate(input: unknown): DrawRequest {
  const body = (input ?? {}) as Record<string, unknown>;
  const request = typeof body.request === "string" ? body.request.trim() : "";
  const image = typeof body.image === "string" ? body.image : undefined;
  if (image !== undefined) {
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      throw new EspressoError(400, "invalid_request", "The picture must be a PNG, JPEG or WebP data URL.");
    }
    if (image.length > MAX_IMAGE_CHARS) {
      throw new EspressoError(400, "invalid_request", "The picture is over 5 MB. Send a smaller one.");
    }
  }
  if (!request && !image) {
    throw new EspressoError(400, "invalid_request", "Say what to draw, or send a picture of it.");
  }
  if (request.length > MAX_REQUEST_CHARS) {
    throw new EspressoError(
      400,
      "invalid_request",
      `Keep the request under ${MAX_REQUEST_CHARS} characters.`,
    );
  }
  const language = body.language as DrawRequest["language"];
  if (language !== undefined && !LANGUAGES.includes(language!)) {
    throw new EspressoError(400, "invalid_request", "Unknown language code.");
  }
  return {
    request,
    image,
    labels: body.labels === true,
    language,
    photo: body.photo === true,
    fresh: body.fresh === true,
  };
}

function cacheKey(r: DrawRequest) {
  return createHash("sha256")
    .update(JSON.stringify([r.request, !!r.labels, r.language ?? "en", !!r.photo, r.image ?? ""]))
    .digest("hex")
    .slice(0, 32);
}

const cacheOn = () => process.env.ESPRESSO_CACHE !== "off";

async function cacheGet(key: string): Promise<DrawResult | null> {
  if (!cacheOn()) return null;
  try {
    const hit = JSON.parse(await readFile(path.join(CACHE_DIR, `${key}.json`), "utf8"));
    return { ...hit, cached: true, ms: 0 };
  } catch {
    return null;
  }
}

async function cacheSet(key: string, value: DrawResult) {
  if (!cacheOn()) return;
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(path.join(CACHE_DIR, `${key}.json`), JSON.stringify(value));
  } catch {
    // Read-only disk (serverless): run without a cache.
  }
}

async function callUpstream(r: DrawRequest): Promise<DrawResult> {
  const apiKey = process.env.ESPRESSO_API_KEY;
  if (!apiKey) {
    throw new EspressoError(
      500,
      "missing_api_key",
      "ESPRESSO_API_KEY is not set. Copy .env.example to .env.local and add the key.",
    );
  }
  const baseUrl = (process.env.ESPRESSO_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const payload = JSON.stringify({
    model: "espresso",
    // With a reference image the message is a text part (optional) and the picture.
    messages: [
      {
        role: "user",
        content: r.image
          ? [
              ...(r.request ? [{ type: "text", text: r.request }] : []),
              { type: "image_url", image_url: { url: r.image } },
            ]
          : r.request,
      },
    ],
    ...(r.labels ? { labels: true } : {}),
    ...(r.language ? { language: r.language } : {}),
    ...(r.photo ? { photo: true } : {}),
  });

  let last: EspressoError | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await takeSlot();
    const started = Date.now();
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === "TimeoutError";
      last = new EspressoError(
        timedOut ? 504 : 502,
        timedOut ? "timeout" : "network_error",
        timedOut ? "The picture took too long." : "Could not reach the Espresso API.",
      );
      continue;
    }

    const body = await response.json().catch(() => null);
    if (response.ok) {
      const svg: unknown = body?.choices?.[0]?.message?.content;
      if (typeof svg !== "string" || !svg.includes("<svg")) {
        last = new EspressoError(502, "generation_failed", "The answer held no SVG.");
        continue;
      }
      const image = body?.generated_image?.image;
      return {
        svg,
        photo: image?.b64_json
          ? {
              format: image.format ?? "png",
              width: image.width ?? 1024,
              height: image.height ?? 1024,
              dataUrl: `data:image/${image.format ?? "png"};base64,${image.b64_json}`,
            }
          : undefined,
        cached: false,
        ms: Date.now() - started,
      };
    }

    last = new EspressoError(
      response.status,
      body?.error?.code ?? "upstream_error",
      body?.error?.message ?? `Espresso answered ${response.status}.`,
    );
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after")) || 1;
      await sleep(wait * 1000);
    } else if (response.status !== 502 && response.status !== 504) {
      break; // 400, 401, 422...: sending it again will not help
    }
  }
  throw last!;
}

/**
 * Draw one picture. Server only.
 * Handles the rate limit, retries, an on-disk cache and duplicate requests.
 */
export async function draw(input: DrawRequest): Promise<DrawResult> {
  const r = validate(input);
  const key = cacheKey(r);

  if (!r.fresh) {
    const hit = await cacheGet(key);
    if (hit) return hit;
    const running = state.inflight.get(key);
    if (running) return running;
  }

  const job = callUpstream(r)
    .then(async (result) => {
      await cacheSet(key, result);
      return result;
    })
    .finally(() => {
      if (state.inflight.get(key) === job) state.inflight.delete(key);
    });
  state.inflight.set(key, job);
  return job;
}
