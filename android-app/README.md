# WAVE for Android — Preview

This folder contains the separate Capacitor-based Android preview. The Windows Electron app remains in the repository root and is not changed by Android builds.

## What this preview includes

- A dedicated smartphone-first WAVE design with bottom navigation, Home, Discover, Library, Profile and a player screen.
- Sample preview tracks and clickable navigation so the app can already be explored.
- No personal music import, playlists, settings, Wrapped history or persistent app data yet. The sample player is a visual prototype and does not play audio.
- The Android build packages `mobile.html`; it does not change or replace the Windows `index.html`.

## Build an APK locally (Windows)

1. Install Node.js LTS and Android Studio with the Android SDK.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npx cap add android` once.
5. Run `npm run sync`.
6. Open the generated `android` folder in Android Studio and build a debug APK, or run `cd android && gradlew.bat assembleDebug`.

The debug APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

## GitHub Actions

The workflow `.github/workflows/android-apk.yml` builds a debug APK for this branch. After a successful run, download the `WAVE-Android-debug` artifact from the workflow run.

## Next steps before a real music-player release

Android file picking, persistent audio storage, playback, lock-screen controls, reliable background playback, mobile-specific settings and device testing will be implemented in later versions. Do not add personal audio files or app-data folders to Git.
