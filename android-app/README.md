# WAVE for Android

This folder contains the separate Capacitor-based Android build setup. The Windows Electron app remains in the repository root and is not changed by Android builds.

## Architecture

- The Android app reuses the existing WAVE web interface from the repository root.
- Capacitor packages that interface into an Android application.
- Android-specific UI, file access and background audio support are added here without replacing the Windows Electron main process.
- User music and app databases must remain on the device. Never commit personal audio files or app-data folders.

## Local build (Windows)

1. Install Node.js LTS and Android Studio with the Android SDK.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npx cap add android` once.
5. Run `npm run sync`.
6. Open the generated `android` folder in Android Studio, or run `cd android && gradlew.bat assembleDebug`.

The debug APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Current limitations

This is the packaging foundation, not a finished mobile release. The current WAVE player uses browser IndexedDB and desktop-oriented controls. Android file picking, persistent audio storage, mobile navigation, lock-screen controls and reliable background playback still need dedicated implementation and device testing before release.
