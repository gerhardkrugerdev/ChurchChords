# Church Chords

Guitar chord sheets for a church band, on Android tablets and phones. It works
without internet; only getting a song from a link and updating need a
connection.

## Install

Download `ChurchChords.apk` from the
[latest release](https://github.com/gerhardkrugerdev/ChurchChords/releases/latest)
on your phone or tablet (Android 10 or newer) and open it. You will be asked to
allow installing from that source. You can also [build it](#build) yourself.

## Updates

When there is internet, the app asks GitHub each time it starts whether there is a newer
release, and offers to update now or later. **Settings** → **Check for updates**
asks at any time. Tap
**Update** and Android asks before installing; the first time, you also allow
Church Chords to install apps. Your songs and sets are kept. Version 1.4 and
older can't update themselves: install a newer release by hand once.

A copy built for Google Play (see [below](#google-play)) leaves all of this out;
Play updates it.

The screen stays on while the app is open.

## Adding songs

**From PDF or Word files.** Tap **Add**, then **Import files**, and pick `.pdf` or `.docx` files.

- Start each song title with `*` to hold several songs in one file. A file with
  no `*` is taken as one song, named after the file.
- After importing, **Save as Sunday set** turns those songs into a set.
- Scanned pages have no text and can't be read. Old `.doc` files need to be
  saved as `.docx` first.

**One at a time.** Tap **Add**, then **Add a song**, then either paste chords (on the line above
the words), paste an Ultimate Guitar link and tap **Get**, or photograph a
sheet. Check the preview and save.

**From Worship Together.** The site refuses the app, so links to it can't be
fetched. Open the song in Chrome, tap **⋮** and then **Download**, and in the app
use **Add** → **Import files** to pick the saved page.

**From a photo (beta).** In **Add a song**, tap **Take photo** (or **Photo from gallery**)
and choose the language. The app reads the page without internet and puts the
chords over the words in the box, where you correct it. It makes mistakes, so
compare each line with the sheet, chords especially. This feature is still
beta and is marked that way in the app. Lay the sheet flat, in good
light, one song at a time, with the page filling the picture. The photo from the
camera is not kept.

Make sure your church's song licence covers the copies you add.

## The tabs

| Tab | What it does |
| --- | --- |
| **Songs** | Search by title or words. **Add to set** puts a song in the set. |
| **Set builder** | Make a set for a date, add songs, change their order and key. Keys chosen here belong to that set only. Between two songs it shows the last chord of one and the first chord of the next, marked when they flow. |
| **Play** | Full-screen chart with large buttons: the song open under Songs, or else the set. |
| **Tuner** | Guitar tuner using the microphone. |
| **Find key** | Listens to music and says which key it is in. |

### Changing a song

Open a song to change its key, set a capo (**Easiest** picks one for you), show
**Simple chords**, or make the text bigger or smaller. **Reset** goes back to
the original.

**Edit song** changes the title, chords and words. If the app shows the wrong
key, set **Original key** there: the chords stay as they are, and capo and set
keys are named from it. The corrected key goes along with set files and band
sessions. Importing the song's file again replaces your changes to its chords,
words and order.

**Order**, in the same screen, moves sections up and down. Tap a section to name
it, repeat it, remove it, or split it where a new verse starts. A new order
applies to the song everywhere, including every set it is in. Someone who
already has the song keeps their own order when they import your set file.

### Play mode

- **Previous** and **Next**, or a swipe left or right, change song.
- **Up** and **Down** move through the song.
- **Auto** scrolls by itself. Use **-** and **+** for the speed, which is
  remembered for each song. From the top of a song it waits five seconds before
  it moves. A finger resting on the chart holds it still.
- A strip at the top keeps your capo or key, your place and the next song in
  view. The end of each song has a button for the next one.
- A Bluetooth page-turn pedal that types arrow or page keys scrolls, then moves
  to the next or previous song from the end or the top.
- Chord shapes for the song run down the right side, as you play them with your
  capo. **Shapes** removes or restores them. Tap any chord to see its shape; on
  a phone that is the only way, to leave room for the words.
- **Tools** opens the key, capo, text size, tuner and Find key controls over the
  song. Play mode remembers its own text size.
- **Exit** and the Back button ask for a second tap.

### Tuner

Allow the microphone when asked, then pluck one string. The tuner picks the
nearest of the six strings and says whether to tighten or loosen it. Tap a
string to tune only that one, or **Any note** for other tunings. Nothing is
recorded or sent anywhere.

### Find key

Allow the microphone when asked, then let it hear the song for 20 to 30
seconds. It shows the most likely key, the next most likely, and whether it is
fairly sure. It can mistake a key for a close relative (G for Em, or for D), so
check it on your guitar. Tap **Start again** for the next song. Nothing is
recorded or sent anywhere.

## Sharing a set

In **Set builder**, tap **Share set** and choose WhatsApp or another app. The
other person taps the file and opens it with Church Chords, or taps **Add**,
then **Import files**.

Songs they already have are kept as they are. Sending the same set again
replaces their copy of that set.

**Save as PDF** makes a printable copy of the set: a list of the songs, then each
song on its own page. A long song is set in two or three columns with smaller text
to fit. Preparing it takes a few seconds.

## Playing together

A band session keeps everyone in one room on the same song, over Bluetooth. It
needs no internet or Wi-Fi, and devices don't have to be paired.

1. The leader opens a set in **Set builder** and taps **Start session**.
2. Each band member taps **Session**, then **Join** next to the leader's name.

Members get the set straight away and keep a copy. They see the leader's current
song and key, and can't change the key. Capo, **Simple chords**, text size and
scrolling are each member's own, and the capo is remembered for each song.

A member who moves to another song stops following until they tap **Back to
(leader)'s song**. **Exit**, tapped twice, leaves the session.

Each device needs Church Chords, Android 10 or newer and Bluetooth switched on.
Allow **Nearby devices** when asked (on Android 10 and 11, **Location**, which
must also be switched on). Up to seven members can join, though some devices
manage fewer. Anyone nearby with the app can join while a session is running.

## Keeping your songs

Each device has its own library, and uninstalling the app removes it. Open
**Settings** in the header and tap **Back up** now and then to save a copy to
Downloads; **Add** → **Import files** restores it.

## Build

There is no Gradle. `android/build.ps1` runs on Windows and needs these under
`%LOCALAPPDATA%\ChurchChords-android-tools`:

| Folder | Contents |
| --- | --- |
| `jdk\<jdk folder>` | JDK 17 |
| `sdk\build-tools-35.0.0\<folder>` | Android build tools 35.0.0 |
| `sdk\platforms-android-35\<folder>` | Android 35 platform (`android.jar`) |

```powershell
powershell -ExecutionPolicy Bypass -File android\build.ps1          # writes ChurchChords.apk
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Debug   # allows DevTools over adb
```

The first build creates `android/signing.keystore` and
`android/signing-password.txt`. Keep both safe and private: updates only install
over an app signed with the same key. A fresh clone makes a new key, so its APK
can't update an app built elsewhere.

### Google Play

```powershell
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Play   # writes ChurchChords.aab
```

This needs two more things in the same tools folder:

| Folder | Contents |
| --- | --- |
| `sdk\platforms-android-36\<folder>` | Android 36 platform (`android.jar`) |
| `sdk\bundletool` | Google's `bundletool` jar |

The Play build targets Android 16 (API 36) and has no self-updater, install
permission or GitHub link, as Play requires. The first build creates
`android/upload.keystore` and `android/upload-password.txt`, which sign what you
upload: keep them safe and private too. If `com.churchchords.app` is not
available in Play, add `-Package your.new.name`.

### Releasing

Installed apps update from the latest GitHub release. It must be tagged `v` plus
the app's version (such as `v2027.01.01.05`), hold `ChurchChords.apk` and be
signed with the same key.

```powershell
powershell -ExecutionPolicy Bypass -File android\release.ps1            # builds and says what to upload
powershell -ExecutionPolicy Bypass -File android\release.ps1 -Publish   # or releases it with the GitHub CLI
```

## Code

- `web/` holds the app itself (HTML and JavaScript), packed into the APK.
- `android/` is the Java wrapper that runs it and handles files, sharing,
  printing, the microphone and Bluetooth.
- PDF files are read with [PDF.js](https://mozilla.github.io/pdf.js/); its
  licence is in `web/pdfjs-LICENSE.txt`.
