# Build prompt: Stage

We are a team at the Big Berlin Hack building on F13's unreleased Espresso model, which turns a text request into one SVG. Judging is 70% creativity and 30% solving a real problem, and the brief is "build the most fun experience on top of our model". We do not want an educational app or a quiz. We want something creative, playful and meaningful that people enjoy for its own sake and want to share.

Please build the product described below in this repository. It replaces the current home page. Work through the tiers in order and get each tier working and verified in a real browser before starting the next, because we would much prefer a polished core over a half-working everything.

## The product

Working name: **Stage**. You describe a scenario in words ("a dragon lands on a castle while a knight eats a döner"). The scene is built in front of you from Espresso drawings, one object dropping in at a time. Every object is a real physical thing: it falls, collides, can be thrown, and can shatter into its named parts. Then you direct the scene through a comment thread ("add a hot air balloon", "make the dragon green", "zero gravity", "blow up the castle"), and each comment is a step in a history you can go back to. Objects make sounds. The best moment can be replayed in slow motion and the whole scene shared as a link.

The feeling to aim for: a toy box where anything you can name exists and behaves.

## Before you start: environment

Set up the environment yourself and check it before writing code.

1. Run `npm install`.
2. Keys live in `.env.local` (and `.env` for ElevenLabs). Both are gitignored. Do not print them, commit them, or copy them into any other file.
3. If `.env.local` is missing, copy `.env.example` to `.env.local` and ask us for the Espresso key. Do not continue without it.
4. Check the Espresso key works: start the app with `npm run dev` and send `curl -s localhost:3000/api/draw -H 'Content-Type: application/json' -d '{"request":"a red bicycle"}'`. An SVG means it is good; `invalid_api_key` means the 48-hour key has expired and we need to give you a new one.
5. `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` are optional. Tell us which of them you found, so we know which features will use their fallback.

## What already exists in this repo (reuse it)

- Next.js 16, TypeScript, Tailwind 4. Read `AGENTS.md` first: this Next.js version differs from older ones, and the relevant guides are in `node_modules/next/dist/docs/`.
- `lib/espresso/server.ts`: server-only `draw()` that calls Espresso with the key from `ESPRESSO_API_KEY`, spaces calls to stay under the limit, retries, and caches every answer on disk in `.cache/espresso/`. `POST /api/draw` exposes it. Keep the key server-side; the API refuses browser calls anyway.
- `lib/espresso/client.ts` (`draw`, `useDraw`), `lib/espresso/svg.ts` (`sanitizeSvg`, `getParts`), `components/SvgView.tsx`.
- `components/Explorer.tsx` has working code for hover highlight, tap to pick, drag, paint, remove and take-apart on a single drawing. `components/Game.tsx` shows how a round is encoded into a share link. Borrow from both, then move them under `/lab/...` so the home page is Stage.
- `README.md` documents all of this.

## What we learned about Espresso from 50 live requests

Design around these; they are measured, not guesses.

- A drawing of a thing comes back as flat `<g id="component-N" data-component-id="N">` groups, each holding `<path>` shapes with their own `fill`, and a comment naming the part (`<!--basket-->`). `sanitizeSvg` turns that comment into a `data-part` attribute. A bicycle had 64 parts; a puppy had 7. Names repeat (several parts called "frame") and vary between drawings ("wing", "wing membrane", "dragon wing").
- Parts are flat and do not overlap: when one is moved there is empty space behind it.
- Only drawings have these named groups. Diagrams, charts and maps come back as plain shapes with real `<text>`.
- One art style only. Style words such as "pixel art" or "watercolor" are ignored. That is fine here: everything in a scene matches.
- The same words always return the same picture. There is no "another version". This makes scenes shareable as links and props reusable.
- It follows colour, pose and view well: "a blue bicycle", "rear view", "top-down view", "side view".
- It draws whole scenes well in one request, but for physics we want each object requested separately so each is a complete thing.
- It cannot edit or remember a picture. "Add a hat" has to be a new drawing of a hat layered into the scene.
- It is poor at: sets of several items in one request (returned only the first), logos, text inside drawings, abstract concepts, and fictional places on maps.
- Speed: a drawing it has not made before takes 9 to 18 seconds; repeats and common prompts take about 1 second; diagrams and charts 1 to 4 seconds. Limit is 2 requests a second per key.
- `photo: true` also returns a PNG photo that lines up exactly under the drawing (about 14 seconds).
- A nonsense request sometimes returns a drawing anyway and sometimes a 422 `unsupported_request`. Handle both.

## Tier 1: the core (must be excellent)

1. **Scenario to scene.** One input. The scenario is turned into a list of 2 to 6 objects, each with an Espresso request ("a green dragon, side view"), a rough size and a starting position. If `ANTHROPIC_API_KEY` is set, use Claude on the server for this and return structured JSON; if it is not set, fall back to a simple splitter on commas and "and" so the app still works. Request the objects in parallel within the rate limit and drop each one into the scene as it arrives, so the wait is part of the show.
2. **Physics.** Use a 2D physics engine (matter.js is a good fit). Each object is one rigid body shaped from its outline, with a floor and walls at the stage edges. Objects can be grabbed and thrown with mouse or touch. Keep rendering as live SVG in the DOM, moved by transforms each frame, so parts stay addressable.
3. **Shatter.** Hitting an object hard enough, or choosing "break", splits it into its named parts, each becoming its own body. This is the signature moment, so make it feel good.
4. **Forces.** Simple controls for gravity (normal, zero, upside down), wind, earthquake, and a magnet that follows the pointer.
5. **Tap a part.** Tapping shows the part's name and lets the user paint it, remove it, or break it off.

## Tier 2: directing

6. **Comment thread.** A side panel where each comment changes the scene and is kept as a step. Three kinds: changes to existing things (instant, done in the browser), additions (a new Espresso drawing dropped in), and scene-wide commands (gravity, explode, clear). With `ANTHROPIC_API_KEY`, Claude maps the comment to actions given the current object and part names; without it, support a small fixed command set and show the available commands. Clicking an earlier step restores that state.
7. **Time.** Pause, slow motion, and a replay of the last ten seconds.
8. **Share link.** Encode the scene (object requests, positions, colours, forces) in the URL. Because Espresso is deterministic, opening the link rebuilds the same scene.

## Tier 3: sound and life

9. **Sound.** Collision and tap sounds. Start with synthesised Web Audio sounds so it works with no key. If `ELEVENLABS_API_KEY` is set, generate one sound effect per object from its name on the server, cache it on disk like the drawings, and use it for that object. Limit how many sounds play at once. The ElevenLabs CLI onboarding has been started in this repo; run `npx -y @elevenlabs/cli@latest onboard check --env-path .env` and follow what it prints. Never put that key in browser code and never print the env file.
10. **Smart motion by name.** Parts whose names contain "wheel" spin when the object moves, "wing" flaps, "flame" or "fire" flickers, "eye" follows the pointer. Match loosely because names vary.
11. **"Make it real".** For one chosen object, fetch its photo with `photo: true` and fade between drawing and photo.

## Tier 4: stretch, only if everything above is solid

Materials inferred from names (a balloon floats, an anvil is heavy), weather and day/night, tools such as a wrecking ball and a slingshot, recording a clip, phone tilt as gravity, a map as the backdrop of a top-down scene, and several people in one scene at once.

## Design

We use the Impeccable design skill for interface work. If it is not installed in this project yet, run `npx impeccable install --yes --project --providers=claude`, then run `/impeccable init` using the product description and the brand rules below as the context. Use it when building and polishing each tier's interface. Do not commit `.claude/settings.local.json`.

Follow F13's own site (https://www.f13.com): modern, minimal, mostly black on white with one yellow accent, and generous empty space. The stage is the product, so the interface should almost disappear around it.

- Colours: background `#ffffff`, text `#000000`, accent `#ffcf22` (hover `#ffdc5e`), greys `#595959`, `#8c8c8c`, `#bfbfbf`, `#d9d9d9`, `#f0f0f0`, `#f5f5f5`, near-black `#222222`, success `#0abc39`, error `#ff1f17`.
- Type: F13 uses Saans, which we cannot ship. Use `"Helvetica Neue", Helvetica, Arial, sans-serif` at weights 400 and 500 only, with tight, confident headings. Espresso sets its own SVG text in the same stack.
- Shape: square corners on panels, inputs and buttons; fully round only for pills and circular controls. Thin 1px lines, no shadows, no gradients, no glass effects.
- Details from their site worth echoing: small numbered labels such as "(01)", and example prompts shown as plain text the user can click.
- The stage background stays white, because Espresso drawings assume white.
- It has to work at phone width (375px) with touch, and respect reduced-motion settings for interface animation. Keyboard users should be able to reach every control.
- Loading states matter here: a new object takes up to 18 seconds, so show what is being drawn and keep the scene playable meanwhile.

## How to work

- Check each tier in a real browser against the live API before moving on, at desktop and phone width, and look at the result yourself. Chromium and Playwright may already be available.
- Pre-warm the cache for the example scenarios so the demo path is instant, and add a script for it (`npm run warm`).
- Keep `npm run build` and `npm run lint` passing.
- Performance: a scene may hold a few hundred parts after shattering. Keep it smooth, and cap or merge tiny parts if needed.
- Update `README.md` so a teammate can run it and knows which keys are optional.
- Commit in small steps on the current branch. Do not commit any key or env file.

When you finish a tier, tell us what works, what you verified, and anything that turned out differently from this plan.
