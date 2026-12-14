# Prompter

A teleprompter with camera for your phone. Scrolls your script over the live picture and records vertical (9:16) or horizontal (16:9) video. Works with Hindi and other languages.

## Get it

- **Android:** download `Prompter.apk` from the [latest release](../../releases/latest) and open it. Allow "install from this source" when asked. Needs Android 10 or newer.
- **iPhone (or Android without the APK):** open this repository's GitHub Pages link, then *Share → Add to Home Screen* (iPhone) or *⋮ → Install app* (Android).

Recorded videos from the APK are saved in `Movies/Prompter`.

The APK is signed with a key that is kept in this repository, so newer versions install over older ones. Because the key is public, only install APKs from this repository's releases page. If you have an APK from before this key was added, copy your scripts out and uninstall it once.

**Edit video** on the home screen trims, removes pauses, makes captions from your voice (Whisper, on the phone) or by tapping along to your script, adds pictures, sounds and music, and exports a new video.

## Folders

- `app/` – the web app
- `android/` – the Android wrapper
- `.github/workflows/` – builds the APK and publishes the web page on every push to `main`
