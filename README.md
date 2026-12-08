# Resonance — Android Music Player

A Spotify-inspired, OLED dark-mode Android music player built with **React Native**, **Expo SDK 58**, **Expo Router**, and **expo-audio**.

## Features

- **Play Out of the Box (100% Offline)**: Includes 8 bundled polyphonic musical tracks (`assets/audio/`) with matching editorial cover artwork (`assets/artwork/`), dynamic ambient gradients, and synced interactive lyrics.
- **Android Local Music Scanner & File Importer**:
  - Scans Android `MediaStore` (`expo-media-library` with granular `audio` permission) for MP3, M4A, FLAC, OGG, and WAV files.
  - Supports manual multi-file import (`expo-document-picker`) directly from device storage or Downloads.
- **Spotify-Grade Navigation & UI**:
  - **Liked Songs**: Dedicated bottom tab with a saved manual order. Press and hold any song to enter sorting mode, drag songs into place, then drag other songs immediately without holding again. Tap **Done** to return to playback. Drag near the list edges to scroll through long lists; order is saved after every drop and restored on launch.
  - **Home**: Ambient color-matched hero, filter chips, 2×3 quick-access grid, Recently Played carousel, Curated Mixes, and local scanner banner.
  - **Search**: Instant live filtering across songs, artists, albums, and playlists, recent search chips, and 2-column Browse All genre cards.
  - **Your Library**: Pinned Liked Songs & On-Device Audio, custom playlist creation/renaming/deletion, artist grouping, and A–Z sorting.
  - **Persistent MiniPlayer & Fullscreen Now Playing**: Floating gradient mini-player docked above the bottom tabs, interactive seek scrubber, live animated equalizer bars, synced lyrics view, shuffle, repeat (`off` / `all` / `one`), queue management, sleep timer, and EQ / live playback speed & volume controls.
- **Background Playback & Lock Screen Controls**: Configured with `expo-audio` foreground service metadata and lock-screen transport integration.

## Running the App

Device scans now show live checked/found counts, the current filename, cancellation,
and result messages, including inside **On-Device Audio**. Scans page through the
whole audio library and save completed results for the next launch. Cancelled or
failed scans keep the previous library.

Embedded title, artist, album, genre, duration, and artwork are read by the local
`modules/audio-metadata` Expo module. Artwork is stored in app files; missing or
unsupported artwork uses a placeholder. Imported audio is copied to permanent app
storage, with older cached imports migrated when refreshed.

Open **Your Library → settings** for the demo music toggle, automatic refresh,
folder selection/exclusions, and recording, ringtone, and WhatsApp filters.
The **Folders** tab browses discovered folders. Recording filters use Android's
labels and common folder names; manually imported files remain visible.
Automatic refresh runs while the app is open and when it returns to the foreground,
with permission already granted. Removed or inaccessible songs are marked unavailable.

The last track, queue, source, and playback position are saved and restored paused;
opening the app never starts playback automatically. Position is saved every five
seconds and when the app goes into the background.

Rebuild the native app after pulling these changes: the metadata module is not
included in Expo Go. Android is verified locally; iOS native code requires a build
on an Apple build host.

```bash
# Start Metro dev server
npx expo start

# Build & run native Android dev build
npx expo run:android

# Run in web browser preview
npx expo start --web
```

On Windows, `plugins/withWindowsNativePaths.js` shortens native object paths and
places the app's CMake cache in `<project drive>:/rn-build/<checkout hash>` to
avoid Ninja's Windows path limit, including release builds for 32-bit Android.
For this checkout, the cache is under `C:/rn-build`; the project stays in place.
Each checkout has a separate cache. To use another short, writable location,
pass `-Presonance.cmakeBuildRoot=C:/your-short-cache` to Gradle.
After pulling changes to config plugins, run
`npx expo prebuild --platform android --no-install` before rebuilding with
`npx expo run:android`. See [Reanimated's Windows build guide](https://docs.swmansion.com/react-native-reanimated/docs/guides/building-on-windows/).

## Verification

### Riff voice control (Android, English)

Open **Your Library → settings → Riff voice control**. Download the offline
English model once, choose a song, connect your headset, and enable Riff while
the app is visible. Say **“Riff”**, wait for the tone, then say **“next”** or
**“previous”**. “Riff next” and “Riff play previous” also work in one utterance.
Voice “previous” always selects the previous song; the existing previous button
still restarts the current song after three seconds. “Cancel” cancels listening.

Music drops to 20% of your selected volume during the seven-second command window.
Your volume preference is preserved and restored after a command, timeout, stop,
or error. Uncertain or unsupported commands do not change songs. Listening runs
in an explicit microphone foreground service with a **Stop Riff** notification
action and continues with the screen locked. It does not auto-enable on launch,
restart after process death, or survive dismissing the app from recent tasks.

The recognizer uses Vosk 0.3.75 and the Apache-2.0 licensed
[small US English 0.15 model](https://alphacephei.com/vosk/models). The model is a
one-time ~40 MB HTTPS download, checksum verified and installed in app-private,
non-backed-up storage; it is excluded from the APK. The Vosk/JNA runtime itself
does increase the native binary size. Recognition runs locally without saving or
uploading microphone audio or transcripts. Continuous recognition uses extra
battery and model memory. This is a constrained speech-recognition prototype,
not a trained, noise-validated keyword detector.

**Use headset microphone** requires an actual headset input and stops Riff if it
disconnects. Bluetooth can switch to a bidirectional call profile, reducing music
quality for the duration of voice mode; disabling Riff restores the prior audio
mode. Turn the option off to test with the phone microphone. Device routing,
phone-call interruptions, muffled speech, and wind noise require physical-device
testing; software cannot recover speech that never reaches the microphone.
Test while stationary with the actual helmet and earbuds before relying on it.

This feature needs a new native Android build, not an OTA update or Expo Go:

```bash
npx expo prebuild --platform android --no-install
npx expo run:android
```

Native command-gate tests (from `android/`):

```bash
./gradlew :riff-voice:testDebugUnitTest
```

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
npm test
```
