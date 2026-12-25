# Harmony Coach

A practice app for learning to sing harmony against a lead vocal. It runs entirely in the browser: recordings and song files stay on your device.

## Run it

Open `index.html` by double-clicking it. There is nothing to install or build. On a phone, use a web address that starts with `https://`, because phone browsers only allow the microphone there.

## How to practice

1. **Songs**: tap **Add a song**. Pick a song file or sing the melody yourself, check the key, tempo and chords, then choose a part above or below the melody. A vocal-only track gives the best result. With a full band mix, expect to fix some notes: tap a note on the timeline to move or delete it.
2. **Practice**: press **Start** and sing the note shown. Your notes slide towards a fixed "now" line, higher notes sit higher, and a strip above counts down the beats to the next note. Notes can be shown as letters, scale numbers or do re mi. The card turns green on your line and red when you slip to the melody, in any octave. The lead gets louder and your guide fades as you improve.
3. **Record a take**, on the Practice screen, gives you a review of the whole song.

The **Learn** page explains intervals, chords and band tips, with examples to play.

Set your vocal range in Settings so the harmony fits your voice.

## Code

| File | What it does |
| --- | --- |
| `js/theory.js` | Chords, scales, note detection from pitch, suggested harmony line |
| `js/song-analysis.js` | Finds melody, tempo, key and chords in audio |
| `js/state.js` | Saved settings and takes, tempo and key changes |
| `js/storage.js` | Keeps audio across reloads |
| `js/audio.js` | Microphone, live pitch, playback and recording |
| `js/analysis.js` | Scores a recorded harmony and writes coaching tips |
| `js/timeline.js` | Draws the timeline |
| `js/readout.js` | Main loop and live readouts |
| `js/panels.js` | Side panel for each step |
| `js/training.js` | Hold your line |
| `js/song-import.js` | Song file screen |
| `js/main.js` | Buttons, keyboard and startup |
| `js/learn.js` | Sound examples for the Learn page |
| `js/app.js` | Song library, add-a-song steps and the Practice screen |

The scripts are plain `<script>` files that share one scope, loaded in the order listed in `index.html`. ES modules would stop the app from opening by double-click.

After changing any file, raise the `?v=` number in `index.html` so browsers load the new files together.

Run the tests with `node --test` (Node 20 or later).
