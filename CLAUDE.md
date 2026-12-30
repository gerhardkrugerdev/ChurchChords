# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Church Chords is an offline Android app for a church band's guitar chord sheets: import song sheets (PDF or `.docx`) into a library, change key, simplify chords, set a capo, plan Sunday sets, tune a guitar, and follow a band leader over Bluetooth.

## Commands

There are no tests, linter config, or package manager, and no Gradle. The GitHub repo is public: the signing key, song sheets (`sets/`) and built files are in `.gitignore` and must stay out.

```sh
powershell -ExecutionPolicy Bypass -File android\build.ps1          # writes ChurchChords.apk
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Debug   # allows DevTools over adb
```

The build tools (JDK, SDK) live in `%LOCALAPPDATA%\ChurchChords-android-tools` (`jdk`, `sdk`, `cli`); the script expects them there and does not install them. It copies `web/` into the APK's assets, so any change under `web/` or `android/` needs a rebuild. The version code is minutes since 2026-01-01, so each build installs over the previous one as long as it is signed with the same key. Min SDK is 29 (Android 10).

The page guards `window.Android`, so layout and logic work can be tried by serving `web/` from a local HTTP server; saving, printing, song-page fetching, Back handling and band sessions only work in the APK.

## Architecture

- `android/src/.../MainActivity.java` is a WebView wrapper that serves `web/` from inside the APK and does what a WebView can't: save and share files, print, pick files, handle Back, fetch a song page, allow the microphone, and run band sessions (`Session.java`).
- `web/index.html` is the application (CSS, markup, JS in one file); `web/docx.js` reads Word files. `pdf.min.js` and `pdf.worker.min.js` are vendored PDF.js. The app must keep working without internet, so don't add CDN dependencies.
- The page and Java call each other (`window.Android.saveFile`/`print`/`fetchPage`/`discardPhoto`; `goBack()`, `openShared()`, `pageFetched()`); keep both sides in step. The scripts are plain `<script>`s sharing one global scope, so a new top-level name must not clash with one in another file (a duplicate `let`/`const`/`function` stops the later file from running at all).
- Files are served at `https://appassets.androidplatform.net/`. Changing that origin loses saved libraries, as does a new signing key (`android/signing.keystore`, keep it private).

### Song pipeline in `index.html`

1. `readLines` (PDF) and `readDocxLines` (Word) both produce lines of `{t, xs}`, with an x coordinate for every character. In PDFs, larger text is grouped first so superscripts such as the `7` in `F#m7` join the right line. Word files have no positions, so x is measured from the fonts.
2. `parse` builds songs from those lines. A line starting with `*` begins a song (`songsFrom` treats a file with no `*` as one song named after it). A line is a chord line only if every token passes `chordTokens`; its chords are held as `pending` and placed over the next lyric line by x position.
3. `view` picks what is on screen: a library song, or a set item whose `shift`/`capo`/`level` override the song's. `chord` transposes and simplifies at display time. Stored songs keep the original chords; `shift`, `capo` and `level` are per-song settings. The displayed chord is `shift - capo`, spelled with sharps or flats according to the shape key.
4. `drawSong` (screen and set PDF) splits each lyric into word spans so chords stay above their syllables when lines wrap.

The header skip list in `parse` (`VERWERK`, `LOFPRYSING`, `Musiek:` and so on) and the section words are tuned to the church's own PDF layout, which is partly Afrikaans. Check parser changes against a real song PDF; none is included in the repository.

## Add song

`web/add.js` turns pasted text into a song (column position = chord position) and reads Ultimate Guitar pages (the `.js-store` `data-content` JSON; its tonality is the key of the written shapes). Stored chords are sounding, so capo songs are moved up and keep `capo`. Fetching goes through `Bridge.fetchPage` in `MainActivity`, which allows only https on that one host; keep it locked to it.

## Photo import (beta)

Shown to users as **Beta** (a pill in the Add song dialog, and in the README and the result note) because Tesseract reads chords poorly; keep that label until the accuracy is better. `web/ocr.js` fills the Add song box from a photo of a chord sheet. Tesseract.js, its three LSTM core builds (the worker picks one by CPU features), the English and Afrikaans models and licences are vendored in `web/ocr/` (16 MB in the repo, about 10 MB in the APK); everything loads from the app, never a CDN. `ocrLines` turns Tesseract's per-letter boxes into the same `{t, xs}` lines as `readLines`; `sheetText` then builds pasted-style text with each chord placed at the index of the letter it sits over, so `textSong` does the rest. Keep OCR repairs the same length as the text they replace, or the x positions go out of step. A new worker is made and terminated for every photo to give its memory back.

In `MainActivity`, `onShowFileChooser` sends an image input with `capture` to the system camera app (`takePhoto`, which writes to a new MediaStore entry, so the app needs no camera permission) and an image-only input to the gallery. The page calls `Android.discardPhoto()` once it has read the picture, which deletes only the camera's own copy.

To try it without a device: serve `web/` over HTTP, open the Add song dialog in a desktop browser and put a photo in the gallery input. The OCR itself runs the same there; only the camera and the WebView's loading of the worker are Android-only.

## Tuner

`web/tuner.js` detects pitch (YIN) from the microphone. In `MainActivity`, `Chooser.onPermissionRequest` grants audio capture to the app's own page only.

## Band session

`web/session.js` holds the logic and `Session.java` the Bluetooth (BLE advertisement with the L2CAP port and leader name, then unpaired L2CAP with length-prefixed JSON, leader to members only). Messages are `{t:'set',set,songs,at}`, `{t:'at',at}` and `{t:'end'}`; page and Java talk through `Android.session*` and `sessionEvent()`. The set carries the leader's key shifts but no capo: each member's capo, chord level and speed are in `mine`, keyed by song title. Received data is untrusted. Testing Java changes end to end needs two Android devices.

## UI modes

Tablet-first and touch operated: keep targets large. `render` redraws everything from state. `tab` (`songs`/`sets`) selects the mode, `detail` opens a song over a list, and `body.play` is Play mode; CSS classes on `body` decide which panes show. The song list pane is shared by Songs and Set builder.

## Persistence and sharing

The library lives in `localStorage` under `chords` as `{songs, cur, size, sets, tab, setId, pos, mine, me}`; a song is `{id, title, key, rows, shift, capo, level}`, a set is `{id, name, date, items: [{id, shift, capo, level}]}`.

- Keep changes to this shape compatible with already saved libraries (the first version had no ids or sets).
- Each phone or tablet has its own library. Set files and backups (same JSON format, `importData`) are how data moves.
- Songs match by title. Re-importing a PDF/Word song replaces its content but keeps its id and sounding key; importing a set file or backup never overwrites an existing song.
- Imported JSON comes from other people: validate it, and render with `textContent` only.
