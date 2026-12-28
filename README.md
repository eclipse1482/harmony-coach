# Harmony Coach

A practice app for learning to sing harmony against a lead vocal. It runs entirely in the browser: recordings and song files stay on your device. Chord charts do too, unless you run the home server below.

## Run it

Open `index.html` by double-clicking it. There is nothing to install or build. On a phone, use a web address that starts with `https://`, because phone browsers only allow the microphone there.

## How to practice

1. **Songs**: tap **Add a song**. Pick a song file or sing the melody yourself, check the key, tempo and chords, then choose a part above or below the melody. A vocal-only track gives the best result. With a full band mix, expect to fix some notes: tap a note on the timeline to move or delete it.
2. **Practice**: press **Start** and sing the note shown. Your notes slide towards a fixed "now" line, higher notes sit higher, and a strip above counts down the beats to the next note. Notes can be shown as letters, scale numbers or do re mi. The card turns green on your line and red when you slip to the melody, in any octave. The lead gets louder and your guide fades as you improve.
3. **Record a take**, on the Practice screen, gives you a review of the whole song.

The **Learn** page explains intervals, chords and band tips, with examples to play.

Set your vocal range in Settings so the harmony fits your voice.

## Chord charts

**Charts** keeps chord charts with the chords above the words. Paste a chart, or pick a PDF or text file, then change its key with − and +. Chords can be on their own line above the words or in brackets, as in `[G]this`. The text is always stored in the key it was written in, so changing keys never alters it.

A PDF needs real text in it, because a scan is only a picture. Compare the preview with the original before saving.

## Home server

`python3 server/server.py <address> <port> <data folder>` serves the app from your own computer and shares the chord charts between your devices. It needs Python 3.9 or newer and Git, and nothing else. Songs and recordings still stay in each browser.

- **Your data never goes to GitHub.** The charts, password and sign-in log are in the data folder. This repository is public, so the server refuses a data folder inside it. The server only pulls from GitHub, once a minute, and never pushes.
- **Password:** open the app at the computer's own home address, go to Charts and choose one. Each device types it once. `forget-password <data folder>` removes it and signs out every device.
- **Away from home:** put a reverse proxy with https in front of it. Signing in from outside works only over https. The proxy has to send `X-Forwarded-For`. The microphone also needs https.
- **Wrong passwords:** after 5 from one address it has to wait 15 minutes, and after 15 in a day an internet address is blocked for 30 days. `unban <data folder>` lifts that. `sign-ins.log` lists every sign-in.
- **Backups:** one copy a day in `backups/` in the data folder, 14 kept. To go back to one, stop the server, delete `charts.sqlite` with its `-wal` and `-shm` files, and put the copy in its place.
- It doesn't restart itself, so restart it after `server.py` changes.

Each device keeps its own copy of the charts, sends changes when it can, and the newest change to a chart wins.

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
| `js/chart-text.js` | Reads chord charts, changes their key, turns PDF text into lines |
| `js/charts.js` | Charts screens and sharing them with the home server |
| `server/server.py` | The home server |
| `vendor/pdfjs` | PDF.js 3.11.174, the last version that works without modules. Keep `isEvalSupported: false` |
| `js/app.js` | Song library, add-a-song steps and the Practice screen |

The scripts are plain `<script>` files that share one scope, loaded in the order listed in `index.html`. ES modules would stop the app from opening by double-click.

After changing any file, raise the `?v=` number in `index.html` so browsers load the new files together.

Run the tests with `node --test` (Node 20 or later), and the server's with `python3 -m unittest discover server`.
