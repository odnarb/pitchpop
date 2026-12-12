# PitchPop

A mobile-friendly game for singing and beatboxing. Match a melody, learn vocal percussion or put your timing to the test with a 24-hit beat challenge.

![Beatbox practice, challenge and take results](docs/beatbox-mobile.webp)

![Song selection, singing and results in the mobile layout](docs/mobile.webp)

[Beatbox](docs/beatbox-desktop.webp) · [Singing](docs/desktop.webp) · [Start screen](docs/start.webp) · [Live pitch](docs/play.webp) · [Song import](docs/upload.webp)

## Play

With Node.js 20 or newer, run `node server.js` from this directory and open [the local game](http://127.0.0.1:5173/). There are no runtime packages to install. The server only listens on this computer. Set the `PORT` environment variable to use a different port.

For a portable offline copy, run `node scripts/standalone.js` and open `dist/PitchPop.html` in a modern desktop browser. This build bundles the code, artwork, font and music in one file. Use the local server if the browser restricts microphones on local files.

For a mobile browser, serve the standalone HTML or the static files (`index.html`, `src/` and `assets/`) from an HTTPS host you trust. A computer's localhost link won't point to that computer on a phone.

### Android test build

Open `PitchPop.apk` on an Android phone with an up-to-date Android System WebView. The APK targets Android 16 and has a minimum of Android 8. It bundles Sing, Beatbox, and all songs and artwork for offline play. Allow microphone access when you first sing or record. **Upload song** uses the system file picker. The download arrow on a take opens Android's Save dialog. Save any recordings you want to keep before leaving the app.

To build locally, set `JAVA_HOME` to a JDK 17 or newer and `ANDROID_HOME` to an Android SDK with Platform 36 and Build Tools 36.0.0. Run `node scripts/android.js` from the repository root. It produces `dist/PitchPop.apk`, checks the APK signature and verifies zip alignment. No Gradle or network connection is needed once the tools are installed.

The test keystore and its password are generated under `.work/android-key/` on first build. To use a separate private directory, set `PITCHPOP_KEY_DIR` before building. Keep both files private and retain them for updates. A build signed with another key requires uninstalling the old one, which clears local progress.

The native shell loads bundled files under a local WebView origin and declares no internet or broad storage permissions. Back closes an open panel or stops an active round. In the Android 16 emulator, test an export by saving a beatbox take, importing that WAV in Sing and tapping **Find the melody**. Use a real phone and headphones to evaluate microphone latency and accuracy.

## Beatbox

Select **Beatbox** or open the [trainer](http://127.0.0.1:5173/#beatbox). Try the 15 lessons in order or go straight to a specific sound with **Lessons**.

1. **Step by step** breaks each technique into three short exercises. Tap the big letter to hear a synthesized reference. You can also tap any sound in the practice pattern.
2. **Hear demo** plays the whole pattern. Slow it down with the minus button. Numbers mark the pulse. The symbols between numbers divide the beat into smaller steps. A dash is a rest.
3. **Record take** starts with four clicks. Match the sounds as their tiles light up. The first lesson uses a B kick, a T hi-hat and a K snare. Try headphones to keep the click out of your recording.
4. Replay your take and tap individual hits to check the detected sound and timing. If every hit shows a similar late offset, increase mic delay in **Beatbox settings**. You can also turn off the click after the count-in.
5. **Beat challenge** creates a random 24-hit pattern. Aim for 75% on Easy, Normal and Expert. Each take earns up to 50 XP based on accuracy. The first scoring take for each lesson or difficulty earns 10 more. Each 100 XP adds a level.

In **My takes** (the cassette icon), try a 30-second freestyle or review the five most recent recordings. These stay in memory in the current tab. Use the download arrow to save a WAV before reloading. You can remove individual takes with the trash icon. Changing modes or leaving the tab cancels an active recording and releases its microphone.

The detector estimates three families from the onset, decay and frequency distribution. Both T and Tss count as hats, and K and PF count as snares. It cannot verify mouth position. Real voices, background percussion and device filtering can confuse it. The exercises draw on [Human Beatbox's basic lesson](https://www.humanbeatbox.com/wp-content/uploads/2014/10/Lesson-1-Lesson-Plan.pdf), [FootboxG's outward K demonstration](https://www.youtube.com/watch?v=BTWwO_Dh21g) and this [PF snare breakdown](https://learnbeatboxing.com/pf-snare-beatbox/).

## Sing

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

The browser handles all processing. Singing mode never records mic audio. One imported track is kept in memory until replaced or the page reloads. Built-in song high scores, beatbox XP and best beatbox percentages are saved in local storage when available. Audio never leaves the browser through PitchPop.

## How it works

- `src/pitch.js` estimates pitch with normalized autocorrelation. `src/analysis.js` filters the file, smooths short pitch jumps and maps notes to lyric lines.
- `src/songs.js` contains the original music and lyrics. The artist names are fictional. The guide plays the sung melody instrumentally.
- `src/audio.js` schedules playback using Web Audio and compensates for reported output latency. Device input lag and room acoustics can still affect short notes.
- `src/scoring.js` awards full credit within 40 cents and partial credit within 90 cents. Hits require at least 50% of a note's available base points. The accuracy summary averages per-note credit before streak multipliers.
- `src/stage.js` draws the pitch track and synchronizes word highlighting. The resting screen previews the first phrase. Each round starts from the beginning.
- `src/beat-audio.js` synthesizes percussion and captures mono PCM with AudioWorklet or a ScriptProcessor fallback. `src/beat-detect.js` isolates short bursts, then compares their frequency bands. `src/takes.js` handles replay and WAV export.
- `src/beat-score.js` matches each detected hit to at most one cue. Correct sounds within 55 ms score 100 points. The outer window awards 70 points up to 170 ms or the nearest neighboring midpoint. Wrong sounds and misses score zero. Extra attacks reduce the accuracy percentage.

## Verification

After building the standalone file, run `node scripts/modes-smoke.cjs` with Playwright and Chrome to check the Sing and Beatbox switch at ten screen sizes, including phone landscape, repeated taps, history navigation and reduced motion.

Run `node --test` for the audio, scoring and lesson tests. With Playwright available to Node and Chrome installed, run `node scripts/browser-smoke.cjs` against the local server for singing. Run `node scripts/beatbox-smoke.cjs` after building the standalone file for the beatbox walkthrough, recording, replay, downloads and negative checks. Set `APP_URL` to run either against a local server. The tests and screenshots use synthetic microphone streams. Physical microphones still need device testing.

## Where AI could help

The highest-value addition would be optional vocal separation before melody extraction. Keep the resulting notes editable, show uncertain regions, and let the singer audition the guide. A transcription pass could supply draft words and timestamps for review. Scoring can stay local and responsive. If processing moves off-device, make sharing the recording an explicit choice.

A line-delivery exercise could reuse the timed script, playback, microphone and feedback. Start with measurable cues such as pauses and pace, and let performers choose the interpretation.

## Credits

[Artwork and generation prompts](docs/artwork.md) · [Outfit font license](assets/OFL.txt)
