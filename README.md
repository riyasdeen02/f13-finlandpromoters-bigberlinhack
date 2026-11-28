# Play Anything

Name any object. F13's Espresso model draws it as vector art in named parts, Gemini decides which parts are playable and what they sound like, ElevenLabs makes those sounds, and the drawing becomes an instrument.

Built for the Big Berlin Hack. Next.js 16, TypeScript, Tailwind 4.

## The four tabs

| Tab | What it is |
| --- | --- |
| **Play Anything** (`/`) | Type any object and play it. |
| **Instruments** (`/instruments`) | The same stage, starting from real instruments: harp, kalimba, drum kit, piano keys, pan flute, guitar, trumpet. |
| **Create** (`/create`) | Build a band of up to four objects. Pick one, press Record and play it; what you hit joins its loop. Add the next one on top. A player can also be given typed notes, a described tune, or a typed drum pattern using its key letters (`beat: ZC/ C/ XC/ C/`). The speed is adjustable. "Real" shows every player as its photo. |
| **Learn** (`/learn`) | Follow the lights: pick a song, the part to press next lights up and waits for you. Below it, "See how music works": ask any music question; Gemini turns it into a request Espresso draws well and writes a short explanation beside the picture. |

## What you can do on the stage

- **Play it**: tap a part, hold it to keep the note sounding, or press and sweep across several. Every strike lights the part, shakes it, and shows a ring and the note name.
- **Keyboard**: the home row (`A S D F ...`) plays the melody part and the bottom row (`Z X C ...`) the beats. Letter badges on the drawing and the key strip under it show which key plays what; "Show keys" hides the badges.
- **Let it play a tune**: type notes (`C E G_ - A`; `_` doubles a note, `/` halves it), describe one ("a sleepy lullaby"), or hum into the microphone. A hummed tune is written back as notes so it can be corrected.
- **Speak**: the microphone button beside the main box on every tab. Say what to draw ("draw me a harp"), ask for a tune ("play twinkle twinkle"), ask a question in Learn, or say "add a drum kit", "play" or "stop" in Create. It stops listening when you stop talking. Needs `GEMINI_API_KEY`.
- **Record audio**: records what the app plays (never the microphone), plays it back, and downloads it as an MP3.
- **Watch it turn real**: the louder and longer you play, the more the drawing fades into its photo.

## Run

```bash
cp .env.example .env.local   # then fill in the keys
npm install
npm run dev                  # http://localhost:3000
```

Only `ESPRESSO_API_KEY` is required. Without `GEMINI_API_KEY` the most repeated part carries the melody and described tunes are random. Without `ELEVENLABS_API_KEY` a built-in synth is used.

Behind an HTTP proxy, start Node with `NODE_USE_ENV_PROXY=1`.

## How it works

1. `POST /api/draw` asks Espresso for the drawing and its matching photo in one request (`lib/espresso/server.ts`). Each part arrives as its own group with a name; `sanitizeSvg` keeps that name as `data-part`.
2. `POST /api/design` sends the part names to Gemini, which picks 2 to 5 playable parts, marks one as the melody, and writes a sound description for each (`app/api/design/route.ts`).
3. `GET /api/sound` turns each description into a short MP3 with ElevenLabs (`lib/sound/server.ts`).
4. In the browser, `lib/music/instrument.ts` turns every piece of the melody part into a key: long or large pieces sound low, equal pieces run left to right. The recorded sound's own pitch is detected (`lib/music/pitch.ts`) and it is sped up or slowed down per note.
5. `POST /api/explain` has Gemini rewrite a music question into the short textbook wording or the fully listed chart that Espresso needs.
6. `POST /api/listen` sends a short spoken recording to Gemini, which returns what was said and what to do (`lib/voice/client.ts`).
7. `POST /api/tune` asks Gemini for a melody from a description. Typed notes are parsed in the browser (`lib/music/notes.ts`). A hummed tune is recorded, then analysed as a whole in the browser with no model (`lib/music/hum.ts`): pitch every 10 ms, octave repair, note splitting, correction for the singer's own tuning, and beat estimation. "Guess the tune" optionally sends the resulting notes to Gemini to name a well-known melody and fix small slips.

Every drawing sketches itself in with [anime.js](https://animejs.com) (`lib/draw-on.ts`): outlines are traced part by part, then the colour arrives. It takes about a second, the instrument is playable throughout, and it is skipped for people who have reduced motion switched on.

Everything the three services return is cached on disk in `.cache/`, so a repeated object is instant. Run through your demo objects once beforehand.

## Good to know about Espresso

- A new drawing with its photo takes about 15 to 20 seconds.
- The same words always give the same picture.
- Only drawings of things have named parts. Diagrams, charts and maps do not.
- There is one art style; style words are ignored.
- Keys never reach the browser. All three services are called from the server.
