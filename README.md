# Harmony Coach

A practice app for learning to sing harmony against a lead vocal. It runs entirely in the browser: recordings and song files stay on your device.

## Run it

Open `index.html` by double-clicking it. There is nothing to install or build. On a phone, use a web address that starts with `https://`, because phone browsers only allow the microphone there.

## How to practice

1. **Song**: set the key, tempo and chord chart.
2. **Melody**: sing it, or choose **Use a song file** to pull it out of a recording. A vocal-only track gives the best result. With a full band mix, expect to fix some notes: tap a note on the timeline to move or delete it.
3. **Harmony**: set your comfortable range and pick a part above or below the melody. **Hold your line** loops a few bars while the lead gets louder and your guide fades out.
4. **Review**: record a take and see where you were pulled to the melody. Singing the melody in another octave counts as the melody.

## New version (trial)

`new/index.html` is a redesign to compare with the current app. It has two places: **Songs**, a library with a three-step setup, and **Practice**, which opens straight into the exercise. It shares the code in `js/`; its own screens are in `new/app.js` and `new/app.css`. Songs in each version are kept separately.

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

The scripts are plain `<script>` files that share one scope, loaded in the order listed in `index.html`. ES modules would stop the app from opening by double-click.

Run the tests with `node --test` (Node 20 or later).
