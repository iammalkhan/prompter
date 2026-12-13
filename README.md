# Prompter

A teleprompter with camera for your phone. Scrolls your script over the live picture and records vertical (9:16) or horizontal (16:9) video. Works with Hindi and other languages.

## Get it

- **Android:** download `Prompter.apk` from the [latest release](../../releases/latest) and open it. Allow "install from this source" when asked. Needs Android 10 or newer.
- **iPhone (or Android without the APK):** open this repository's GitHub Pages link, then *Share → Add to Home Screen* (iPhone) or *⋮ → Install app* (Android).

Recorded videos from the APK are saved in `Movies/Prompter`.

The APK is a test-signed build. To install a newer one you may need to uninstall the old one first, which removes saved scripts, so copy them out before.

## Folders

- `app/` – the web app
- `android/` – the Android wrapper
- `.github/workflows/` – builds the APK and publishes the web page on every push to `main`
