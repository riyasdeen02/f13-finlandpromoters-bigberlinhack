# Espresso base

Starting point for our Big Berlin Hack project on F13's Espresso model (words in, one SVG out).
Next.js 16 + TypeScript + Tailwind. The API key stays on the server.

## Run

```bash
cp .env.example .env.local   # then paste the key into ESPRESSO_API_KEY
npm install
npm run dev                  # http://localhost:3000
```

Behind an HTTP proxy, start Node with `NODE_USE_ENV_PROXY=1`.

The key lasts 48 hours. Get a new one from the F13 page with the same email.

## Pages

| Page | What it is |
| --- | --- |
| `/` | **Take Anything Apart** - type a thing or a short story (one page per sentence). Tap a part to pick it, drag it, paint it, remove it, take the whole drawing apart, or "Look inside" to get a new drawing of just that part. |
| `/game` | **Piece by Piece** - a drawing appears one part at a time; guess it early for more points. Has shareable challenge links. |
| `/playground` | Raw test page for the API options. |

## What is here

| Path | What it does |
| --- | --- |
| `lib/espresso/server.ts` | Server-only `draw()`. Calls Espresso, spaces calls to stay under 2 a second, retries 429/502/504, 300 s timeout, caches answers in `.cache/espresso/`, joins duplicate requests. |
| `app/api/draw/route.ts` | `POST /api/draw` - the only thing the browser talks to. |
| `lib/espresso/client.ts` | Browser `draw()` and the `useDraw()` hook. |
| `lib/espresso/svg.ts` | `sanitizeSvg`, `getParts`, `svgToDataUrl`, `downloadSvg`. |
| `components/SvgView.tsx` | Puts a drawing in the page as real DOM. `onReady` gives the live `<svg>` to style, animate or make clickable. |
| `components/Explorer.tsx` | The take-apart and story page. |
| `components/Game.tsx`, `lib/game/rounds.ts` | The guessing game and its rounds. |
| `components/Playground.tsx` | Test page: prompt, labels, language, photo fade, download. |
| `lib/espresso/types.ts` | Shared types and the 55 language codes. |

## Use it

In a client component:

```tsx
const { draw, result, error, loading } = useDraw();
draw({ request: "the water cycle" });
draw({ request: "a running shoe", labels: true, language: "ja" });
draw({ request: "a hot air balloon", photo: true });   // result.photo.dataUrl
draw({ request: "a red bicycle", fresh: true });        // skip cache, new variant
```

```tsx
<SvgView svg={result.svg} onReady={(el) => el.querySelectorAll("path") /* ... */} />
```

On the server (route handler, server action):

```ts
import { draw } from "@/lib/espresso/server";
const { svg } = await draw({ request: "map of Peru" });
```

Raw HTTP:

```bash
curl -s localhost:3000/api/draw -H 'Content-Type: application/json' -d '{"request":"a red bicycle"}'
```

Errors come back as `{ error: { code, message, status } }`. The one to handle in UI is
`unsupported_request` (422): the words named nothing to draw.

## Good to know

- Drawings come as one group per part, and `SvgView` tags each with its name: `<g data-part="wheel rim">`. Use `getParts(el)` or CSS like `[data-part="basket"]` to recolour, animate or make parts clickable. Diagrams, charts and maps do not have these groups; they use real `<text>` instead.

- The words pick the kind of picture: say "bar chart of...", "flowchart of...", "map of..." or you get a drawing.
- `labels`, `language` work on drawings only; `photo` on drawings and diagrams. Both are best effort.
- The same words always give the same picture. There is no "another version"; change the words.
- Nothing is remembered between calls. To change a picture, send the whole request again in other words.
- Drawings can take a while. The cache makes repeat prompts instant, which helps for demos. `ESPRESSO_CACHE=off` turns it off.
- On a serverless host the disk cache is skipped silently and the rate limiter is per instance.
