# Harmony Coach

A practice app for learning to sing harmony against a lead vocal. It runs entirely in the browser: recordings and song files stay on your device. Chord charts do too. With the home server below, they are shared between your own devices.

## Run it

Open `index.html` by double-clicking it. There is nothing to install or build. On a phone, use a web address that starts with `https://`, because phone browsers only allow the microphone there.

## How to practice

1. **Songs**: tap **Add a song**. Pick a song file or sing the melody yourself, check the key, tempo and chords, then choose a part above or below the melody. A vocal-only track gives the best result. With a full band mix, expect to fix some notes: tap a note on Melody to move or delete it.
2. **Practice**: press **Start** and sing the note shown. Your notes slide towards a fixed "now" line, higher notes sit higher, and a strip above counts down the beats to the next note. Notes can be shown as letters, scale numbers or do re mi. The card turns green on your line and red when you slip to the melody, in any octave. The lead gets louder and your guide fades as you improve.
   **Key**, in Practice settings, moves the whole song. Every recording keeps the key it was made in, and each key can have its own melody and takes. In a key without a recording you hear the notes moved over as guide tones.
   Drag the notes, or the slider under them, to go anywhere in the song. Tap a note to hear it, or a line of the words to go there. A tapped note of your harmony can be changed to another note of the chord, or by half steps. Changed notes have a white dot, and ↺ brings the app's note back. **Pause** keeps your place and **Start here** goes on from it, always after one bar of clicks. A pass that starts partway is scored, but does not move you up a step. The steps, bars, speed, sound, key and note names are in **Practice settings**.
3. **Record**, next to Start, records you singing the whole song. Your review then opens on Recordings.

**Recordings**, on a song's card and on Practice, lists every melody and harmony of the song by key. Tick the ones to hear together, set how loud each one is, and see their notes over each other. You can also record one again or delete it.

The **Learn** page explains intervals, chords and band tips, with examples to play.

**Time:** each song has a time signature and a tempo, in step 1. In 6/8, 9/8 and 12/8 the tempo counts the big beats, or every eighth note if that is what your chart gives. − and + change the tempo by a half, and you can type any number, such as 73.5. **Tap** sets the tempo from at least four taps, to the nearest half.

**Recording** opens its own screen, with the lyrics, the chord, your note and whether you are in tune. Nothing starts until you press the big **Start** button, and the song then starts at the very moment of the press. That lets you line it up with a recording you hear in your earbuds. If you would rather hear one bar of clicks first, choose **Count in 1 bar** above the button, here or on Practice. The app remembers it. **Start over** throws the try away. After the last bar it keeps listening for one more bar, with the click still going and **Still recording** on the screen, so a held last note is not cut off. For the melody, "in tune" means close to the nearest note. For a harmony take, it means close to your line.

**Screen:** it stays on by itself while you record, practice, play something or read a chart. This needs an `https://` address. A phone left untouched on Practice for ten minutes may go to sleep again.

**Play while I sing**, beside Record melody and in Practice settings, turns the chords, the click, the melody and your harmony line on or off, also while a song runs.

**Playing guitar while you sing:** turn on **I'm playing guitar too** before you record. The notes are then worked out from the recording after you stop, which takes a moment. Keep the mic closer to your mouth than to the guitar: where only the guitar plays, extra notes can appear. The live note display still hears both.

Set your vocal range in Settings, by hand or with **Find it by singing**, so the harmony fits your voice. A part above the melody stays above it, and the app tells you when it goes past your range. When the lead sings in another octave, the whole line moves to where it fits you.

## Chord charts

**Charts** keeps chord charts with the chords above the words. Paste a chart, or pick a PDF or text file, then change its key with − and +. Chords can be on their own line above the words or in brackets, as in `[G]this`. A line that starts with `Note:` says how to play a section. It shows in small print, without that word. The text is always stored in the key it was written in, so changing keys never alters it.

**Bars:** every block under a chord is one bar, and a partly filled block is part of a bar. They light up as the bars pass while you sing. A chart doesn't say how long its chords last, so the bars start as a guess: say how many bars a line of words lasts, then tap a chord to change it, also in the repeats of that section, which get an outline while they change along with it. Pick 1 to 4 whole bars, or change the length by a bar or by one count. The counts are those of the time signature: four in a bar of 4/4, six in 6/8. It comes from the chart's song, or else from a line in the chart such as `Time: 6/8`, or else it is 4/4. Chords you didn't touch keep their bars when you edit the chart or import it again. They are saved in the chart's text, as a last line such as `{bars: 2 2 1 .5}`.

**Undo and redo** are the two arrows on a chart and while editing one, or Ctrl+Z and Ctrl+Shift+Z. They cover the text, chords, bars, key and name. A saved edit is one step on the chart. The steps last until the app is closed or reloaded, and start over when the chart changes on another device.

**Sing it**, on a chart, makes a song from it. In step 1 of a song you can also pick a chart, or one of its sections. The song takes its words, chords and bars from the chart and follows later changes. Practice and the recording screen show the chart in the song's key and mark the chord being played. Songs from before charts keep their own chords, and step 1 can make a chart from them.

A PDF needs real text in it, because a scan is only a picture. Compare the preview with the original before saving.

## Home server

`python3 server/server.py <address> <port> <data folder>` serves the app from your own computer and shares chord charts, songs and recordings between your devices. It needs Python 3.9 or newer and Git, and nothing else.

- **Your data never goes to GitHub.** Songs, recordings, charts, the password and the sign-in log are in the data folder. This repository is public, so the server refuses a data folder inside it. The server only pulls from GitHub, once a minute, and never pushes.
- **Password:** open the app at the computer's own home address, and choose one on the Songs screen. Each device types it once. `forget-password <data folder>` removes it and signs out every device.
- **Away from home:** put a reverse proxy with https in front of it. It must allow uploads of 100 MB. Signing in from outside works only over https. The proxy has to send `X-Forwarded-For`. The microphone also needs https.
- **Wrong passwords:** after 5 from one address it has to wait 15 minutes, and after 15 in a day an internet address is blocked for 30 days. `unban <data folder>` lifts that. `sign-ins.log` lists every sign-in.
- **Backups:** one copy a day in `backups/` in the data folder, 14 kept. To go back to one, stop the server, delete `harmony.sqlite` with its `-wal` and `-shm` files, and put the copy in its place. The copies hold everything except the recordings, which are in `files/` and are kept for 15 days after they are deleted.
- **Limits:** 20 GB of recordings, 100 MB for one file. The numbers are at the top of `server.py`.
- **Moving from another address:** a browser keeps songs per address. In Settings, use **Save everything to a file** at the old address and **Load from a file** at the new one.
- It doesn't restart itself, so restart it after `server.py` changes.

Each device keeps its own full copy, sends changes when it can, and the newest change to a song or chart wins.

## Code

| File | What it does |
| --- | --- |
| `js/meter.js` | Time signatures and tempo |
| `js/theory.js` | Chords, scales, note detection from pitch, suggested harmony line |
| `js/song-analysis.js` | Finds melody, tempo, key and chords in audio |
| `js/state.js` | Saved settings and takes, tempo and key changes |
| `js/storage.js` | Keeps recordings in the browser |
| `js/keys.js` | Recordings in several keys |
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
| `js/charts.js` | Charts screens |
| `js/practice.js` | Moving through the song on Practice: drag, tap, pause and go on |
| `js/voice.js` | Calms the live picture of the voice, without touching what is saved |
| `js/sound.js` | Listening level of a recording, and a check for gaps in the sound |
| `js/recordings.js` | Every recording of a song in one place |
| `js/range.js` | Finds the singer's range from held notes |
| `js/words.js` | Links a song to its chart, and follows along on Practice |
| `js/lengths.js` | Guesses how many bars each chord lasts |
| `js/bars.js` | The bars in a chart: reading, saving and changing them |
| `js/undo.js` | Undo and redo for charts |
| `js/sing.js` | The recording screen |
| `js/screen.js` | Keeps the screen on while it is needed |
| `js/share.js` | Shares everything with the home server, and saves it to one file |
| `server/server.py` | The home server |
| `vendor/pdfjs` | PDF.js 3.11.174, the last version that works without modules. Keep `isEvalSupported: false` |
| `js/app.js` | Song library, add-a-song steps and the Practice screen |

The scripts are plain `<script>` files that share one scope, loaded in the order listed in `index.html`. ES modules would stop the app from opening by double-click.

After changing any file, raise the `?v=` number in `index.html` so browsers load the new files together.

Run the tests with `node --test` (Node 20 or later), and the server's with `python3 -m unittest discover server`.
