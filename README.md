# PitchPop

A mobile-friendly singing game. Match the pink notes with your voice, watch your pitch in mint, and build a streak. Three original songs include synthesized backing tracks, a melody guide, and timed lyrics.

![Song selection, singing and results in the mobile layout](docs/mobile.webp)

[Desktop gameplay](docs/desktop.webp) · [Start screen](docs/start.webp) · [Live pitch](docs/play.webp) · [Song import](docs/upload.webp)

## Play

With Node.js 20 or newer, run `node server.js` from this directory and open [the local game](http://127.0.0.1:5173/). There are no runtime packages to install. The server only listens on this computer. Set the `PORT` environment variable to use a different port.

For a portable offline copy, run `node scripts/standalone.js` and open `dist/PitchPop.html` in a modern desktop browser. This build bundles the code, artwork, font and music in one file. Use the local server if the browser restricts microphones on local files.

On a phone, the microphone needs a secure browser context. Serve the standalone HTML or the static files (`index.html`, `src/` and `assets/`) from an HTTPS host you trust. A computer's localhost link won't point to that computer on a phone.

1. **Listen** plays the tune without using the microphone. Try *Neon Skies* for a 40-second round.
2. **Start singing** asks for microphone access. Use headphones to prevent the backing track from reaching the mic. Wired headphones usually make timing easier.
3. Sing or hum as the notes cross the bright line. Hold the pitch for up to 100 points per note. Five hits in a row raise the multiplier by one, up to 4×.
4. Open **Settings** to adjust the backing and guide separately. Octave assist accepts the same note in another octave. Pause, end the round or switch tabs to release the mic.

## Use your own music

Choose **Upload song**, select a recording up to six minutes and 64 MB, and tap **Find the melody**. Supported audio formats depend on the browser. MP3 and WAV are good starting points.

The app estimates one dominant pitch at a time. An isolated voice or single instrument gives the clearest results. Chords, backing singers and loud bass can pull the target away from the lead. Repeated pitches can merge. Listen before playing and turn down **Backing track** to hear the estimated guide by itself.

Paste one phrase per line or import a plain-text or LRC file. LRC timestamps set line starts. Word timing is estimated from note onsets. For example, a timed lyrics file could contain these two lines.

```text
[00:02.22]We light up the night
[00:06.67]Under neon skies
```

With no lyrics, the game displays note names. It doesn't transcribe words or score pronunciation.

The browser handles all processing. Mic audio is never saved. One imported track is kept in memory until replaced or the page reloads. Only personal best scores for the built-in songs are saved in local storage when available.

## How it works

- `src/pitch.js` estimates pitch with normalized autocorrelation. `src/analysis.js` filters the file, smooths short pitch jumps and maps notes to lyric lines.
- `src/songs.js` contains the original music and lyrics. The artist names are fictional. The guide plays the sung melody instrumentally.
- `src/audio.js` schedules playback using Web Audio and compensates for reported output latency. Device input lag and room acoustics can still affect short notes.
- `src/scoring.js` awards full credit within 40 cents and partial credit within 90 cents. Hits require at least 50% of a note's available base points. The accuracy summary averages per-note credit before streak multipliers.
- `src/stage.js` draws the pitch track and synchronizes word highlighting. The resting screen previews the first phrase. Each round starts from the beginning.

## Verification

Run `node --test` for the pitch, analysis, scoring and music tests. With the local server running, Playwright available to Node and Chrome installed, run `node scripts/browser-smoke.cjs` for a full browser round. Set `APP_URL` to test a different local port. The browser test injects a synthesized MediaStream, exercises file import and mic denial, and checks that tracks stop. The screenshots above use that synthetic singer. Physical microphones still need device testing.

## Where AI could help

The highest-value addition would be optional vocal separation before melody extraction. Keep the resulting notes editable, show uncertain regions, and let the singer audition the guide. A transcription pass could supply draft words and timestamps for review. Scoring can stay local and responsive. If processing moves off-device, make sharing the recording an explicit choice.

A line-delivery exercise could reuse the timed script, playback, microphone and feedback. Start with measurable cues such as pauses and pace, and let performers choose the interpretation.

## Credits

[Artwork and generation prompts](docs/artwork.md) · [Outfit font license](assets/OFL.txt)
