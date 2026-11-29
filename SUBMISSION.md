# Oddchestra

**Your wacky band, always with you.** Name any object, or point a camera at one, and it becomes a playable instrument in a band you conduct.

Built at the Big Berlin Hack on F13's unreleased Espresso model.

## What it is

Oddchestra turns everyday things into a band. Type "a toaster", and a few seconds later there is a drawing of a toaster on screen that you can play: press its lever and it twangs, knock on its body and it clanks like sheet metal. Add a coffee machine, a rubber duck and a guitar, and you have four players. Give them a song, hum a tune, or tap out a rhythm on the drawing itself, and the band plays it back in a loop on the objects' own sounds.

It needs no musical knowledge. The app decides which objects should carry the tune and which should keep the beat, keeps everything in the same key, and snaps your timing to the beat. The result is that someone who has never made music can have a four-piece band playing something recognisable in about two minutes.

### What a person does

1. **Adds instruments.** Types the name of any object, or takes a photo of one. Up to six share the stage; the one in the middle is the one being played.
2. **Plays them.** Clicks or taps the parts of the drawing, or uses the computer keyboard (the home row for notes, the bottom row for percussion). Every strike lights the part and moves it the way the real thing moves: a lever slides, a knob spins, a lid flips.
3. **Gives the band a song.** Picks one of eight classical and folk pieces taken note for note from their scores, searches for a song by name, or starts blank.
4. **Records parts.** Hums a melody into the microphone, or plays a rhythm in by hitting the drawing. Each take is four bars and joins the loop at once.
5. **Shapes the band.** Mutes players, swaps one object for another, turns a melody into chords, picks a groove for each rhythm instrument, changes the tempo.

### Why Espresso is the heart of it

Espresso does not return a flat picture. It returns vector art in which every part of the object is a separate, named shape: "toasting lever", "bread slot", "browning control knob". That one property is what the whole product stands on. Because the lever is its own shape with its own name, it can be given its own sound, its own motion and its own key on the keyboard. A bitmap image generator could draw a prettier toaster, but nobody could play it.

Espresso also returns a photograph that lies exactly over the drawing. The instruments at the side of the stage show as photographs, and the one in the middle as the playable drawing.

## How it works

### The four services

| Service | What it does here |
|---|---|
| **F13 Espresso** | Draws the object as SVG with named parts, and a matching photo. Also draws from a camera photo, so the instrument is the very object in front of you. |
| **Google Gemini** | Looks at the list of part names and decides how the object is played: which parts make sound, what each sounds like, how each moves, what each is made of, and whether the object suits melody or rhythm. Also names the object in a camera photo and reads melodies out of web pages. |
| **ElevenLabs** | Generates every sound: the object's own sounds, a knock for each material, and recordings of real instruments. |
| **Tavily** | Web search, used only to find pages that write out a song's melody. |

All four are called from the server. No key ever reaches the browser. Every result is cached on disk, so an object, a sound or a song is only ever generated once.

### From a word to an instrument

This is the main pipeline, in `lib/music/instrument.server.ts`.

1. **Draw it several times.** The same words can come back from Espresso split into parts in different ways, and that decides how playable the result is. A harp drawn as one shape called "strings" cannot play a tune; one drawn as 22 separate strings can. So an object is drawn five times in parallel. One request also asks for the photo.
2. **Design each drawing.** For every drawing, Gemini receives the object's name and its parts with their counts, and returns two to five playable parts. Each gets a kind (one "pitched" part for notes, the rest percussion), a description of its sound, a motion and a direction. Gemini also rates from 1 to 5 how well those parts let the object be played like the real thing.
3. **Keep the most playable.** Each drawing is scored on Gemini's rating, how many separate pieces the note-making part has, and how many percussion parts there are. Rules correct known mistakes: on a guitar the strings are played, never the frets. The best drawing wins and is remembered.
4. **Pair the photo honestly.** Espresso's photo fits only the drawing it came with. It is kept only when its drawing has exactly the same shapes as the one chosen; otherwise the drawing is shown alone.
5. **Decide its role and materials.** Gemini judges, from the sound the real object makes, whether it suits melody (it rings, squeaks or whistles) or rhythm (it clicks, thuds or hisses). A second question asks what every part is made of, from nine materials. Any sound that describes the machine at work (steam, a motor) is replaced by the sound of that part being struck.

A set of hand-checked instruments is stored in `data/instruments/` and used directly, so the demo's common objects are instant and always the same.

### From a drawing to something you can play

The SVG is cleaned with DOMPurify and inserted into the page as live elements, not as an image, so each part can be clicked, lit and animated (`lib/music/instrument.ts`).

- **Keys.** Pieces of a part that touch end to end are joined, so a kalimba tine drawn in three fragments is one key. Pitched pieces are ordered by position and given the notes of a scale; a real instrument gets its true tuning (a guitar's six strings, a piano's keys found by the pattern of its black keys).
- **Sound.** Each part's sound is fetched from ElevenLabs, trimmed and levelled. The pitch of the recording is measured with the YIN method, then the sound is played faster or slower to reach each note.
- **Real instruments.** A piano or violin is played from three recorded single notes, low, middle and high. Each note uses the nearest recording, so nothing is stretched far from how the instrument sounds. Built-in sound models stand in while the recordings load.
- **Everything else knocks.** Parts that are not keys still sound when struck, with the knock of their material. A large part sounds lower than a small one.
- **Motion.** Each part moves as Gemini said the real one does, using the Web Animations API.

### The band

All tracks loop over the same four bars of 4/4 (`lib/music/player.ts`). The player schedules notes slightly ahead on the Web Audio clock, the standard way to keep browser timing tight. Every instrument plays its part through its own sounds.

- **Melody and rhythm.** Each instrument is one or the other. A melody instrument plays the track's tune; a rhythm instrument plays a groove, mapped onto its low, middle and high parts.
- **Harmony.** One melody instrument can be switched to chords. The key of the track is found from its notes using Krumhansl's key profiles, and each note of the tune is turned into a chord of that key, voiced to move as little as possible from the last one.
- **Songs.** Eight public-domain pieces are built in, copied bar by bar from the scores on their Wikipedia pages. Song search finds pages that write out a melody, and Gemini turns them into a four-bar loop with a tempo and a groove.

### Recording a part

Pressing record stops the band. The first sound you make is beat one: the band comes in with the click, and exactly four bars are captured. The band then restarts with the new part in it.

- **Humming** (`lib/music/hum.ts`). The recording is analysed after it ends. Pitch and loudness are read every 10 ms; octave slips are repaired; notes are split where the voice stops, where it is sung again, or where the pitch settles somewhere new, so vibrato and slides do not break a note. The singer's own tuning offset is measured and removed before rounding to notes. Notes snap to eighths against the band's clock, and the tune is brought into the track's key.
- **Playing it in.** Every click and key press on the drawing is recorded with the exact spot struck, snapped to the nearest eighth after removing the player's overall early or late lean, and played back on that same spot.

While a voice is being recorded, the band leaves out its melody parts, so the microphone does not pick up the speakers and mistake them for the singer.

### Structure

```
app/api/instrument   name or photo -> drawing, photo, playable design
app/api/sound        description   -> MP3 (ElevenLabs)
app/api/song         song title    -> four-bar melody, tempo, groove
app/api/identify     camera photo  -> the object's name
lib/espresso         Espresso client: rate limit, retries, cache
lib/music            design, instrument, player, hum, harmony, pieces
components           Studio (state), Stage (collage), InstrumentPanel, Transport
data/instruments     hand-checked instruments
```

Next.js 16 with React 19 and TypeScript, Tailwind 4 for styling. All sound runs in the browser on the Web Audio API with no audio library. The visual style follows the Slush design reference in `DESIGN.md`.

### Working within Espresso's limits

- **Speed.** A new drawing takes 9 to 18 seconds. Drawing five at once, caching everything and shipping checked instruments keeps the wait to one moment per new object.
- **Rate limit.** Two requests a second: requests are spaced 550 ms apart and retried on a busy response.
- **It cannot edit.** Espresso cannot change a drawing it made, so a better version is found by drawing again and choosing, not by correcting.

## Known limits

- Song search is unreliable for pop songs: the web pages it reads give note letters without rhythm, and the result is often wrong. The eight built-in pieces exist because they are right.
- Humming works best with headphones. Without them the click still reaches the microphone.
- The band has one tempo and one four-bar loop; there is no song structure beyond it.
- The first use of a new object costs several Espresso and ElevenLabs requests.
