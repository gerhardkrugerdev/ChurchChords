# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Church Chords is an offline Android app for a church band's guitar chord sheets: import song sheets (PDF or `.docx`) into a library, change key, simplify chords, set a capo, plan Sunday sets, tune a guitar, and follow a band leader over Bluetooth.

## Commands

There are no tests, linter config, or package manager, and no Gradle. The GitHub repo is public: the signing key, song sheets (`sets/`) and built files are in `.gitignore` and must stay out.

```sh
powershell -ExecutionPolicy Bypass -File android\build.ps1          # writes ChurchChords.apk
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Debug   # allows DevTools over adb
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Play    # writes ChurchChords.aab for Google Play
```

The build tools (JDK, SDK) live in `%LOCALAPPDATA%\ChurchChords-android-tools` (`jdk`, `sdk`, `cli`); the script expects them there and does not install them. It copies `web/` into the APK's assets, so any change under `web/` or `android/` needs a rebuild. The version code is minutes since 2026-01-01, so each build installs over the previous one as long as it is signed with the same key. The version name is `yyyy.MM.dd.xx`, where `xx` counts the builds made that day (kept in `android/build-count.txt`, git-ignored); Settings → About shows it via `Bridge.appVersion()`. Min SDK is 29 (Android 10).

The page guards `window.Android`, so layout and logic work can be tried by serving `web/` from a local HTTP server (`python -m http.server -d web`, then open `http://localhost:8000`); saving, printing, song-page fetching, Back handling and band sessions only work in the APK.

The Play build (`-Play`) targets API 36, signs with `android/upload.keystore` (git-ignored) and needs `platforms-android-36` and `bundletool` under the tools `sdk` folder. Play forbids self-updating, so it swaps in `android/play/Updater.java` and `android/play/update.js` (do-nothing stand-ins) and strips the install permission, the Updates help and the GitHub link by pattern; the script stops if a pattern no longer matches. Keep the stand-in's methods in step with `Updater.java`.

## Architecture

- `android/src/.../MainActivity.java` is a WebView wrapper that serves `web/` from inside the APK and does what a WebView can't: save and share files, print, pick files, handle Back, fetch a song page, update the app (`Updater.java`), allow the microphone, and run band sessions (`Session.java`).
- Back reaches `back()` from a `OnBackInvokedCallback` on Android 13 and later and from `onBackPressed` before that; target 36 (the Play build) never calls the latter on Android 16.
- `web/index.html` is the application (CSS, markup, JS in one file); `web/docx.js` reads Word files. `pdf.min.js` and `pdf.worker.min.js` are vendored PDF.js. The app must keep working without internet, so don't add CDN dependencies.
- The page and Java call each other (`window.Android.saveFile`/`print`/`fetchPage`/`discardPhoto`/`deviceName`/`session*`/`update*`; `goBack()`, `openShared()`, `pageFetched()`, `sessionEvent()`, `updateEvent()`; Java also dispatches `afterprint` when printing ends); keep both sides in step.
- The scripts are plain `<script>`s sharing one global scope, so a new top-level name must not clash with one in another file (a duplicate `let`/`const`/`function` stops the later file from running at all). Load order is `docx.js`, `shapes.js` (chord shapes and diagrams, no page access), then `index.html`'s inline script, then `add.js`, `ocr.js`, `tuner.js`, `keyfinder.js`, `session.js`, `follow.js`, `beat.js`, `timing.js`, `cues.js`, `update.js`, which use the inline script's helpers. `session.js` wraps `render`, so every redraw while leading also broadcasts the set. `chordTokens` is shared by PDF/Word parsing, pasted text and photo import, so check all three after changing it.
- `MainActivity.Assets` only knows the MIME types for `.html`, `.js` and `.png`; anything else is served as `text/plain`, so a new `.css`, `.wasm` or `.svg` file needs an entry there.
- Files are served at `https://appassets.androidplatform.net/`. Changing that origin loses saved libraries, as does a new signing key (`android/signing.keystore`, keep it private).

### Song pipeline in `index.html`

1. `readLines` (PDF) and `readDocxLines` (Word) both produce lines of `{t, xs}`, with an x coordinate for every character. In PDFs, larger text is grouped first so superscripts such as the `7` in `F#m7` join the right line. Word files have no positions, so x is measured from the fonts.
2. `parse` builds songs from those lines. A line starting with `*` begins a song (`songsFrom` treats a file with no `*` as one song named after it). A line is a chord line only if every token passes `chordTokens`; its chords are held as `pending` and placed over the next lyric line by x position.
3. `view` picks what is on screen: a library song, or a set item whose `shift`/`capo`/`level` override the song's. `chord` transposes and simplifies at display time. Stored songs keep the original chords; `shift`, `capo` and `level` are per-song settings. The displayed chord is `shift - capo`, spelled with sharps or flats according to the shape key.
4. `drawSong` (screen and set PDF) splits each lyric into word spans so chords stay above their syllables when lines wrap.

The header skip list in `parse` (`VERWERK`, `LOFPRYSING`, `Musiek:` and so on) and the section words are tuned to the church's own PDF layout, which is partly Afrikaans. Check parser changes against a real song PDF; none is in the repository, but local samples may be in `sets/` (git-ignored, never commit them).

### Save as PDF

`buildPrint` lays each set song out in `#print` 700 units wide, and `fitPrint` picks the largest text, in one to three columns, that fits one page (990 units). Print CSS sizes it in `vw`, so it scales to the paper. Page rules are needed twice: under `#print.measuring` on screen and under `@media print`. The layout is slow on a tablet, so the button is disabled while it runs, and `Bridge.print` ignores a second call while the dialog is opening (it used to crash). Check changes in Android's print preview, not only a desktop browser.

## Add song

`web/add.js` turns pasted text into a song (column position = chord position) and reads Ultimate Guitar pages (the `.js-store` `data-content` JSON; its tonality is the key of the written shapes). Stored chords are sounding, so capo songs are moved up and keep `capo`. Fetching goes through `Bridge.fetchPage` in `MainActivity`, which allows only https on that one host; keep it locked to it.

Worship Together refuses anything but the user's own browser (Imperva; it blocks an in-app WebView too), so don't try to fetch it or disguise the app. Instead **Import files** takes a page saved from a browser: `savedPage` unpacks MHTML and `siteSong` reads the chart (`#chordPro`, `.chord-pro-line`/`-segment`, `data-original-chord`).

**Edit song** reuses the same dialog (`openSong(song)`): `songText` writes the rows back out as pasted text, so keep it the reverse of `textSong` (both go through `rowReader`). Saving reads only the changed lines again (`editRows`); every other row is kept exactly. Changing the **Original key** only renames the key; chords are not moved. A blank line between stanzas is a row `{l:'',c:[]}`. The **Order** view moves sections (`blocksOf`: each starts at a heading or after a blank line) by moving the rows themselves, and saves them to the library song, so every set sees the new order. Closing with unsaved changes takes two taps (`closeAdd`).

## Photo import (beta)

Shown to users as **Beta** (a pill in the Add song dialog, and in the README and the result note) because Tesseract reads chords poorly; keep that label until the accuracy is better. `web/ocr.js` fills the Add song box from a photo of a chord sheet. Tesseract.js, its three LSTM core builds (the worker picks one by CPU features), the English and Afrikaans models and licences are vendored in `web/ocr/` (16 MB in the repo, about 10 MB in the APK); everything loads from the app, never a CDN. `ocrLines` turns Tesseract's per-letter boxes into the same `{t, xs}` lines as `readLines`; `sheetText` then builds pasted-style text with each chord placed at the index of the letter it sits over, so `textSong` does the rest. Keep OCR repairs the same length as the text they replace, or the x positions go out of step. A new worker is made and terminated for every photo to give its memory back.

In `MainActivity`, `onShowFileChooser` sends an image input with `capture` to the system camera app (`takePhoto`, which writes to a new MediaStore entry, so the app needs no camera permission) and an image-only input to the gallery. The page calls `Android.discardPhoto()` once it has read the picture, which deletes only the camera's own copy.

To try it without a device: serve `web/` over HTTP, open the Add song dialog in a desktop browser and put a photo in the gallery input. The OCR itself runs the same there; only the camera and the WebView's loading of the worker are Android-only.

## Tuner

`web/tuner.js` detects pitch (YIN) from the microphone. In `MainActivity`, `Chooser.onPermissionRequest` grants audio capture to the app's own page only.

## Find key

`web/keyfinder.js` adds up the spectral peaks of the microphone sound by pitch class (correcting for tuning away from A440) and correlates the total with the Krumhansl-Kessler profiles of the 24 keys. It only reports; it changes no song. It uses the same microphone permission as the tuner.

## Tempo

`web/beat.js` shows a pulsing box in the Play mode strip and saves a tapped tempo (four or more taps). The box counts the bar from `sig` (`SIGS`; in 6/8 and 12/8 the BPM is the main beat). `bpm`/`bpmAt` and `sig`/`sigAt` belong to the library song, not to set items; `timed()` filters them on import and in band sessions, and the newest stamp wins (`retime`) (`bpm` 0 means cleared). A band member reads their own library copy, found by title.

`web/timing.js` (**Beat check (test)**) finds strums in the microphone sound and shows arrows in the beat box by how well they fit the song's `bpm`. It judges tempo and evenness only, not alignment with the flash, because microphone delay is unknown.

## Follow (test)

`web/follow.js` listens in Play mode, moves a highlight through the song's chords and scrolls with it; tapping a line corrects it. It is experimental and reuses `addNotes` from `keyfinder.js`. It and `beat.js` wrap `render`, as `session.js` does.

## Band session

`web/session.js` holds the logic and `Session.java` the Bluetooth (BLE advertisement with the L2CAP port and leader name, then unpaired L2CAP with length-prefixed JSON, leader to members only). Messages are `{t:'set',set,songs,at}`, `{t:'at',at}`, `{t:'beat',id,bpm,sig,origin,now}` (from `beat.js`, every 2 s in Play mode, to line up the members' pulse) `{t:'cue',cue}` (`cues.js`; only words in `CUES` are shown) and `{t:'end'}`; page and Java talk through `Android.session*` and `sessionEvent()`. The set carries the leader's key shifts but no capo: each member's capo, chord level and speed are in `mine`, keyed by song title. Members keep a copy of the leader's set through `importData`, which replaces a set with the same id. A session takes at most seven members (`MOST` in `Session.java`). Received data is untrusted. Testing Java changes end to end needs two Android devices.

## Updates

`web/update.js` looks every time the app starts (then asks: update now or later), once a day when it comes back, and from Settings, and `Updater.java` asks the GitHub API for the latest release, downloads `ChurchChords.apk` and installs it with `PackageInstaller`, which always asks the user. It only sees releases tagged `v` plus the version name (`yyyy.MM.dd.xx`), which `android/release.ps1` prints or publishes. The page passes no address: keep the downloads locked to this repository.

## UI modes

Tablet-first and touch operated: keep targets large. `render` redraws everything from state. `tab` (`songs`/`sets`) selects the mode, `detail` opens a song over a list, and `body.play` is Play mode (with `body.shapes` adding the chord shape column, a per-device `shapes` setting). Play mode has its own text size, `playSize` (0 means a bit larger than `size`), and its `keydown` handler serves Bluetooth page-turn pedals; CSS classes on `body` decide which panes show. The song list pane is shared by Songs and Set builder; the set list shows a chord-flow hint between songs (`setFlow`, sounding chords with the set's shifts). On narrow screens **Add songs** in a set shows the song list alone (`picking`). In Play mode the Back button asks twice like Exit. Removing or resetting offers Undo (`toast(text, undo)`); set messages with `say`, never `$('msg')` directly, so a stale Undo cannot show. The header has **Add** (a chooser: add one song, or import files) and **Settings** (a dialog holding Back up, Help and About).

## Persistence and sharing

The library lives in `localStorage` under `chords` as `{songs, cur, size, playSize, sets, tab, setId, pos, mine, me, theme}`; a song is `{id, title, key, rows, shift, capo, level, speed}` (plus `keyAt`, `bpm`, `bpmAt`, `sig`, `sigAt` once set by hand), a set is `{id, name, date, items: [{id, shift, capo, level, speed}]}`; `rows` are `{sec}` headings or `{l, c: [[charIndex, chord]]}` lines (both empty for a blank line). `speed` is the per-song auto-scroll speed. `theme` is `''` (follow the device), `light` or `dark`, set in Settings and not part of backups.

- Keep changes to this shape compatible with already saved libraries (the first version had no ids or sets).
- `settings()` and `goodRow()` filter imported data, so a new field is silently dropped from set files, backups and band sessions until it is added there; check `addToSet`, `storeSong`, `broadcast` and `takeSet` too.
- Each phone or tablet has its own library. Set files and backups (same JSON format, `importData`) are how data moves.
- Songs match by title. Re-importing a PDF/Word song replaces its content but keeps its id and sounding key; importing a set file or backup never overwrites an existing song, except for its key name (below).
- `keyAt` on a song is when its original key was set by hand. A newer one is taken over on import and in band sessions (`importData`), and a hand-set key survives re-importing the song (`storeSong`). Compare two copies of a song by their chords (`apart`), not their key labels, which may differ.
- Imported JSON comes from other people: validate it, and render with `textContent` only.
