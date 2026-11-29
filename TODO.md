# To do

**Done on the `claude/studio-todo` branch** (off `studio-collage`): items 1, 2, 3, 5 and 6 below. Item 4 (song search) is still open. What was built:

- **1. Keyboard.** A key listener in `Studio.tsx` plays the hero's parts (`press` / `release`, so a held melody key sustains). Letter badges show on the hero only, and only on devices with a mouse or trackpad.
- **2. Real sounds in playback.** `Player` now shares the `Engine`'s audio clock and output, and each part has a `sound` callback (`Instrument.playAt`) that plays the object's own ElevenLabs sample at the scheduled time. The synth is the fallback while a sound loads or when there is no key.
- **3. Humming and beatboxing.** Record does a one-bar count-in, records one loop, and writes a take into that instrument's track for the active band track (`lib/music/take.ts`). Humming becomes melody or harmony notes; beatboxing is split by brightness into as many bands as the object has sounds. "Undo take" goes back. Not built: quantize strength, key/scale lock.
- **5. Harmony.** `lib/music/harmony.ts` finds the key of a melody and writes a root-and-fifth line that changes every two beats. Harmony instruments get it automatically once a melody has been hummed, until they record their own.
- **6. Moving parts.** `/api/design` also returns a motion (lift, press, slide, spin, flip, swing, shake) and a direction per playable part, and `Instrument.move` animates the part and its lit copy that way on every hit.

The original notes follow.

Open work on the studio (`studio-collage` branch). Each item says what is missing and where the existing code to start from lives.

## 1. Computer keyboard plays the object's parts

Pressing keys should play the parts of the instrument in the middle, as on `main`.

- `lib/music/instrument.ts` already maps keys: `MELODY_KEYS` (home row, `asdfghjkl;'`) for pitched parts and `BEAT_KEYS` (`zxcvbnm`) for hits, collected in `instrument.byLetter`. It also draws a small letter badge on each part; the badges are hidden by `.stage .badge { display: none }` in `app/globals.css`.
- What's missing: a `keydown` listener in `components/Studio.tsx` that strikes the hero's part (`playables.current.get(heroId)?.byLetter.get(key)`), ignoring keys typed into inputs. `origin/main:components/Player.tsx` has a working version to copy.
- Decide whether to show the letter badges (perhaps only on desktop, or while a key is held).

## 2. ElevenLabs sound effects for each part

Each part should sound like the real object, not a synth.

- Server: `app/api/sound/route.ts` and `lib/sound/server.ts` call ElevenLabs (needs `ELEVENLABS_API_KEY`).
- Client: `buildInstrument` (`lib/music/build.ts`) asks Gemini (`/api/design`) which parts are playable and what they should sound like. `Instrument.loadSound()` fetches and tunes each sound; `Studio.tsx`'s `onDrawing` already calls it when `design.samples` is true.
- What's missing: the band's playback (`lib/music/player.ts`) still uses its own synth for every note. Route each part's notes to that instrument's loaded samples instead (keep the synth as the fallback while a sound loads or when there is no key).

## 3. Humming and beatboxing

The Record button in the instrument panel (`Take` in `components/InstrumentPanel.tsx`) is UI only: it toggles, nothing is captured.

- Humming: `lib/music/hum.ts` (`analyseHum`) turns a recording into notes, with `lib/music/pitch.ts`. Record the mic for exactly one loop (count-in, then 4 bars at the BPM) on the audio clock, convert note times to beats, quantize, and write them into that instrument's track.
- Beatboxing: per `PRODUCT.md`, split the recording by frequency band and drive the object's parts low-to-high, with as many bands as the instrument has sounding parts. Output drum notes (`DRUM_VOICES` in `lib/music/library.ts`).
- A recorded take should replace that instrument's song/beat part, with a way to go back.

## 4. Search and scrape real songs

The "+ Track" dialog has a song search that isn't connected ("Song search is not connected yet." in `components/Studio.tsx`).

- `lib/music/library.ts` holds four stand-in songs (`SONGS`), each with rhythm, melody and harmony parts over 4 bars, plus six genre beats (`BEATS`).
- What's missing: search, scrape a tab or sheet site for the melody (which site is still undecided), and turn it into the same `Song` shape. Every song used in the demo must be cached in advance so the stage never depends on a live scrape (`PRODUCT.md`).
- `/api/tune` (Gemini melody from a name or description) can be a fallback.

## 5. Harmony generation

The role labelled "Harmony" (`id: "bass"` in `ROLES`) currently plays a hand-written root-note line per song.

- What's missing: generate a harmony part from the song's melody (chord roots, a bass line or a counter-melody that fits the key), so scraped songs and recorded hums get one too.

## 6. Moving parts of objects

When a part plays, it should move the way the real thing does: a bottle cap lifts off and pops, a lid flips, a lever presses, a drawer slides.

- Today every struck part gets the same short shake and a lit copy (`mark()` and `light()` in `lib/music/instrument.ts`), plus the squiggles.
- Idea: have Gemini (`/api/design`) also return a motion per playable part (lift, rotate around a hinge, slide, press, spin) with a direction, then animate `key.els` with that transform on each hit. Parts are real SVG groups (`g[data-part]`) inside the live drawing, so they can be moved independently.
