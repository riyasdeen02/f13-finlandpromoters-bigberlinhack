# To do

**Done on the `claude/studio-todo` branch** (off `studio-collage`): items 1, 2, 3, 5 and 6 below. Item 4 (song search) is still open. What was built:

- **1. Keyboard.** A key listener in `Studio.tsx` plays the hero's parts (`press` / `release`, so a held melody key sustains). Letter badges show on the hero only, and only on devices with a mouse or trackpad.
- **2. Real sounds in playback.** `Player` now shares the `Engine`'s audio clock and output, and each part has a `sound` callback (`Instrument.playAt`) that plays the object's own ElevenLabs sample at the scheduled time. The synth is the fallback while a sound loads or when there is no key.
- **3. Humming and beatboxing.** Record does a one-bar count-in, records one loop, and writes a take into that instrument's track for the active band track (`lib/music/take.ts`). Humming becomes melody or harmony notes; beatboxing is split by brightness into as many bands as the object has sounds. "Undo take" goes back. Not built: quantize strength, key/scale lock.
- **5. Harmony.** `lib/music/harmony.ts` finds the key of a melody and writes a root-and-fifth line that changes every two beats. Harmony instruments get it automatically once a melody has been hummed, until they record their own.
- **6. Moving parts.** `/api/design` also returns a motion (lift, press, slide, spin, flip, swing, shake) and a direction per playable part, and `Instrument.move` animates the part and its lit copy that way on every hit.

**Second round, same branch:**

- **4. Song search.** `/api/song` searches the web with Tavily (`TAVILY_API_KEY`), has Gemini read the melody out of the pages, and returns a 16-beat melody, a tempo and one of the library beats. "+ Track" adds it as a band track: melody instruments play the tune, harmony instruments get a line written from it, rhythm instruments get the beat. Each song is looked up once and cached in `.cache/songs/`. Look up every demo song beforehand.
- **Hum and beatbox, simpler.** No count-in. Press Hum (or Beatbox), make the sound, and it stops when you go quiet and plays straight back, starting on beat one. A live "Hearing E" line shows the microphone is working.
- **Mute for every band member.** A band strip above the tracks lists each instrument with its own mute button, so the side instruments can be muted without bringing them to the middle.
- **Better instruments.** `/api/instrument` replaces the separate draw and design calls. Espresso's shapes are the same on every request but its part names are not, and the names decide how playable the result is, so a new object is requested five times (one with the photo, four without) and Gemini's best-rated naming is kept. Real instruments get their real tuning. Twelve known-good instruments are saved in `data/instruments/` and load instantly: a guitar (six strings added, tuned E A D G B E), a harp (22 strings), a piano, a xylophone, a drum kit, a kalimba, a pan flute, wind chimes, bottles, a coffee machine, a rubber duck, a toaster.

**Third round, same branch (on top of `studio-collage` at 359fcb4):**

- **Real instruments sound like themselves.** Gemini marks the sounding part of a real instrument with a `timbre` (plucked, bowed, piano, mallet, bell, wind, brass, kick, snare, hat, cymbal, tom) and `lib/music/synth.ts` plays it with a built-in model at the exact pitch: a simulated string for guitars and harps, struck partials for bars and bells, synthesized drums. No sound effect is fetched for those parts. Objects that are not instruments still get generated ElevenLabs sounds, now folded to within about a fifth of their own pitch so they stay recognisable.
- **No more playable bodies.** On a real instrument only parts that make its sound are chosen; a guitar is its six strings and nothing else. A second note-making part keeps its own notes (a piano's black keys).
- **Hum and beatbox are stricter, and tidied afterwards.** Higher loudness gates, a longer minimum note, faint and stray notes dropped, and the live "hearing" threshold measured against the room. After recording: hummed notes snap to eighths and to the key of the tune, and small gaps are closed; a beatboxed bar is worked out by vote across the bars recorded and repeated to fill the loop. Beatbox hits are named by fixed brightness bands (dark = kick, middle = snare, bright = hat).
- **Stand-in designs are no longer cached** when Gemini fails, and the design step retries twice.
- **API check:** all nine routes answer. `/api/tune` and `/api/explain` are not used by any screen; `/api/listen` is only reached through `lib/voice/client.ts`, which no component uses.

**Fourth round (final before recording):**

- **A piano is laid out as a piano.** `Instrument.keyboard` finds the white and black keys, joins the pieces each black key is drawn in, and reads the black-key pattern to find C, so every key gets its true note whatever note the drawing starts on. The home row plays the white keys from C and the row above (W E T Y U O P) plays the black keys between them. Espresso's three-octave keyboard has black keys in the wrong groups, so "a piano keyboard" now uses the saved one-octave piano, which is drawn correctly.
- **A violin with strings.** Espresso draws a violin without them, as it does a guitar; the saved violin has four added, tuned G D A E, with a bowed sound that sustains while held.
- **A playhead on the track.** A line travels across the instrument's track in time with the loop.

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
