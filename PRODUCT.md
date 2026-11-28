# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Phone-first responsive web app, installable as a PWA. Same Next.js codebase serves desktop.

## Name

Oddchestra. Tagline: "your wacky band, always with you".

## Users

Hackathon judges at the Big Berlin Hack, watching a 2-minute live demo. No music knowledge assumed. This is a demo build, not a public launch: no accounts, no payments.

## Product Purpose

A pocket loop studio where any object is an instrument. You name a thing ("a coffee machine", or "a guitar"), it appears as a real photo, and it joins your song as a looping track. Success: in two minutes a judge watches a coffee machine, a rubber duck and a guitar become a band playing one song, and smiles.

Pitch arc: learning guitar is a dream for many; so is drums; but playing your coffee machine is a different story. Ends on "your wacky band, always with you".

## Positioning

Every DAW starts from instruments someone already sampled. Oddchestra starts from any word: the instrument is generated on the spot (Espresso draws it in named parts with a matching photo, Gemini picks which parts sound and how, ElevenLabs makes the sounds), and you give it notes by humming, beatboxing, or picking a known song.

## Operating Context

- The app opens straight into a new song. There is no separate home screen; recent songs live in a small switcher inside the studio.
- Song model: stacked loops. Each instrument is a track looping 1, 2, 4 or 8 bars, layered like a groovebox. Up to 6 tracks per song.
- v1 essentials: BPM with metronome and count-in; quantize; key/scale lock (hums snap to the key); per-track volume, mute and solo.
- Notes come only from: humming (melody), beatboxing (rhythm), a picked song, or suggested patterns. There is no live tapping to play.
- Suggested patterns are tailored to the object: Gemini proposes 3 to 4 named rhythms or melodies that fit what the thing is, each one tap to try.
- Beatbox: the recording is split by frequency band and each band drives the object's parts, low hits to low-sounding parts and high hits to high ones. How many bands depends on how many sounding parts the instrument has.
- Picked songs: melodies are to be scraped from tab or sheet sites. Which site is undecided (the user will say). Every demo song is cached in advance so the stage never depends on a live scrape.
- When a part plays, the view zooms toward that part of the photo and it vibrates as if struck; the drawing's part outline carries the hit.
- Songs are saved on the device only.

## Capabilities and Constraints

- Backend exists and stays: `/api/draw` (Espresso drawing + photo), `/api/design` (Gemini playable parts), `/api/sound` (ElevenLabs), `/api/tune` (Gemini melody), `/api/listen` (Gemini voice command), `/api/explain`. Browser music code lives in `lib/music/` (instrument mapping, pitch detection, hum transcription, notes).
- A new instrument takes 15 to 20 seconds to draw. Every wait says what is happening and the studio stays usable. Repeated objects are instant from the disk cache.
- Espresso drawings assume a white background; one art style only.
- All API keys stay on the server.
- Not built yet: beatbox transcription, song scraping, object-tailored suggestions, the loop engine with transport, mixer and quantize.
- No Higgsfield or other paid image generation. Visuals come from Espresso photos and code.

## Brand Commitments

- The F13 brand rule is dropped. Oddchestra has its own identity; Espresso is credited as "powered by".
- Voice: dry, short, deadpan, set against loud visuals; the contrast is the joke. Controls name their action. No exclamation marks.
- Light theme.
- UI sounds only outside the music-making flow, because inside it the music is the sound.
- Reference the user made binding: the TWOMUCH.STUDIO style reference (real objects floating frame-free on a canvas, pill controls, one compressed grotesque, a rationed accent), taken as a system and made louder. From the Behance portfolio and beeit.it inspiration: colour explosion, collage and cut-outs, huge expressive type, bouncy motion. Maximalist.

## Evidence on Hand

- Working backend and music libraries in this repo.
- No real users, testimonials, or metrics. Do not invent any.

## Product Principles

1. Sound within seconds. Every screen moves the judge toward hearing the band.
2. The object is the interface. Instruments are photos you watch get struck, not icons.
3. Never stall on stage. Waits narrate, demo content is cached, failures fall back quietly.
4. Loud picture, quiet words.
