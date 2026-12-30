# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Church Chords is an offline guitar chord sheet tool: import song sheets (PDF or `.docx`) into a library, change key, simplify chords, set a capo, and plan Sunday sets. Band members use it on phones and tablets.

## Commands

Requires Go (`go.mod` declares 1.22.2). There are no tests, linter config, or frontend build step. The GitHub repo is public: the signing key, song sheets (`sets/`) and built files are in `.gitignore` and must stay out.

```sh
# Desktop build, no console window
go build -ldflags "-H=windowsgui" -o ChurchChords.exe .
# Console build, used for web mode (shows the URL and errors)
go build -o ChurchChords-web.exe .

go run . -web                  # http://127.0.0.1:8765
go run . -web -addr :8765      # also reachable by other devices on the network
go vet ./...
```

`web/` is embedded with `go:embed`, so changes to the HTML or JS only reach the executables after rebuilding **both**. The `.exe` files in the folder are what the user runs.

## Architecture

- `main.go` is only a launcher: it serves the embedded `web/` folder, then (unless `-web` is set or no browser is found) opens Edge or Chrome with `--app=` and exits when that window closes. The one endpoint, `/fetch`, gets an Ultimate Guitar page for "Add song"; keep it locked to that host.
- `web/index.html` is the application (CSS, markup, JS in one file); `web/docx.js` reads Word files. `pdf.min.js` and `pdf.worker.min.js` are vendored PDF.js. The app must keep working without internet, so don't add CDN dependencies.

### Song pipeline in `index.html`

1. `readLines` (PDF) and `readDocxLines` (Word) both produce lines of `{t, xs}`, with an x coordinate for every character. In PDFs, larger text is grouped first so superscripts such as the `7` in `F#m7` join the right line. Word files have no positions, so x is measured from the fonts.
2. `parse` builds songs from those lines. A line starting with `*` begins a song (`songsFrom` treats a file with no `*` as one song named after it). A line is a chord line only if every token passes `chordTokens`; its chords are held as `pending` and placed over the next lyric line by x position.
3. `view` picks what is on screen: a library song, or a set item whose `shift`/`capo`/`level` override the song's. `chord` transposes and simplifies at display time. Stored songs keep the original chords; `shift`, `capo` and `level` are per-song settings. The displayed chord is `shift - capo`, spelled with sharps or flats according to the shape key.
4. `drawSong` (screen and set PDF) splits each lyric into word spans so chords stay above their syllables when lines wrap.

The header skip list in `parse` (`VERWERK`, `LOFPRYSING`, `Musiek:` and so on) and the section words are tuned to the church's own PDF layout, which is partly Afrikaans. Check parser changes against a real song PDF; none is included in the repository.

## Add song

`web/add.js` turns pasted text into a song (column position = chord position) and reads Ultimate Guitar pages (the `.js-store` `data-content` JSON; its tonality is the key of the written shapes). Stored chords are sounding, so capo songs are moved up and keep `capo`. Fetching goes through `/fetch` in `main.go` or `Bridge.fetchPage` in `MainActivity`; both allow only https on that one host. A plain static web host has neither, so only pasting works there.

## Tuner

`web/tuner.js` detects pitch (YIN) from the microphone; it needs a secure context. In Android, `Chooser.onPermissionRequest` grants audio capture to the app's own page only.

## Android app

`android/` wraps `web/` in a WebView (no Gradle): `powershell -ExecutionPolicy Bypass -File android\build.ps1` writes `ChurchChords.apk` (`-Debug` allows DevTools over adb). The tools live in `%LOCALAPPDATA%\ChurchChords-android-tools`. A WebView can't download, print or handle Back, so the page calls `window.Android.saveFile`/`print` and `MainActivity` calls `goBack()`; keep both sides in step. Files are served from the APK at `https://appassets.androidplatform.net/`; changing that origin loses saved libraries, as does a new signing key (`android/signing.keystore`, keep it private).

## UI modes

Tablet-first and touch operated: keep targets large. `render` redraws everything from state. `tab` (`songs`/`sets`) selects the mode, `detail` opens a song over a list, and `body.play` is Play mode; CSS classes on `body` decide which panes show. The song list pane is shared by Songs and Set builder.

## Persistence and sharing

The library lives in `localStorage` under `chords` as `{songs, cur, size, sets, tab, setId, pos}`; a song is `{id, title, key, rows, shift, capo, level}`, a set is `{id, name, date, items: [{id, shift, capo, level}]}`.

- Keep changes to this shape compatible with already saved libraries (the first version had no ids or sets).
- Storage is per origin and browser profile: changing the default port hides the saved library, the desktop window (its own profile under the user config dir) doesn't share it with a normal browser tab, and each phone or tablet has its own. Set files and backups (same JSON format, `importData`) are how data moves.
- Songs match by title. Re-importing a PDF/Word song replaces its content but keeps its id and sounding key; importing a set file or backup never overwrites an existing song.
- Imported JSON comes from other people: validate it, and render with `textContent` only.

## Phones and tablets

The screen wake lock and the service worker (`sw.js`) only work on https or localhost, not over the `http://<PC-IP>` address. `web/` can be hosted as-is on a static https host. Add any new file in `web/` to the `FILES` list in `sw.js`.
