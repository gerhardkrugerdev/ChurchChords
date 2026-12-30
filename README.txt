Church Chords

Windows: double-click ChurchChords.exe (opens its own window using Edge or Chrome).
Web app:            ChurchChords-web.exe -web      then open http://127.0.0.1:8765
Phone/tablet too:   ChurchChords-web.exe -web -addr :8765
                    then open http://<your-PC-IP>:8765 on the same Wi-Fi.
                    Anyone on that network can open it while it runs.

SONGS
  Import adds songs from PDF or Word (.docx) files. Start each song title with *.
  A file with no * is taken as one song, named after the file.
  Old .doc files: open in Word and Save As .docx first.

ADD ONE SONG
  "Add song" at the top. Paste chords (chords on the line above the words), or
  paste an Ultimate Guitar link and press Get (needs internet). Check the
  preview, then Save. Make sure your church's song licence covers the copy.

THE THREE TABS (bottom of the screen)
  Songs       - search by title or words; "+ Add" puts a song in the set.
  Set builder - choose or create a set, then add songs. Each row has - and +
                for the key, arrows to reorder and X to remove. Keys chosen
                here belong to that set only. "Share" saves a set file that
                another user adds with Import; "Save as PDF" prints it.
  Play        - full screen chart with big buttons. Swipe left or right to
                change song. "Key" shows key, capo and text size controls.
                "Auto" scrolls by itself; - and + set the speed, which is
                remembered per song. A finger resting on the chart holds it.

TUNER
  The "Tuner" tab listens through the microphone. Allow it when asked. Pluck one
  string: it picks the nearest of the six strings and says whether to tighten or
  loosen. Tap a string to tune only that one; "Any note" is for other tunings.
  Works in the Android app, on the PC, or over https (not the Wi-Fi address).

KEEPING YOUR SONGS
  Each computer, phone or tablet has its own library. Use "Back up" now and then;
  Import restores the file.

PHONES AND TABLETS
  The screen is only kept awake when the app is opened over https (or on the PC
  itself). Over the Wi-Fi address above, set the device auto-lock to Never.
  For https: upload the contents of the "web" folder to a static web host
  (for example GitHub Pages or Netlify), open the address on each device and use
  "Add to Home Screen". It then works without internet after the first visit.

SHARING A SET BY WHATSAPP (Android app)
  Set builder > Share set > WhatsApp > pick the person or group.
  They tap the file in WhatsApp and choose Church Chords. (Or in the app use
  Import and pick the file.) Songs they already have are kept as they are.
  Sending the same set again replaces their copy of that set.

ANDROID APP
  Install ChurchChords.apk (Android 10 or newer). No PC or internet needed.
  The phone or tablet asks you to allow installing from this source.
  Each device has its own library: use Back up / Import to copy songs.
  Rebuild after changes:  powershell -ExecutionPolicy Bypass -File android\build.ps1
  Keep android\signing.keystore and signing-password.txt safe and private.
  Without them, updates cannot be installed over the app.

Build from source (Go 1.22.2+):
  go build -o ChurchChords-web.exe .
  Without a black console window: go build -ldflags "-H=windowsgui" -o ChurchChords.exe .
