# Resonance — Android Music Player

A Spotify-inspired, OLED dark-mode Android music player built with **React Native**, **Expo SDK 58**, **Expo Router**, and **expo-audio**.

## Features

- **Play Out of the Box (100% Offline)**: Includes 8 bundled polyphonic musical tracks (`assets/audio/`) with matching editorial cover artwork (`assets/artwork/`), dynamic ambient gradients, and synced interactive lyrics.
- **Android Local Music Scanner & File Importer**:
  - Scans Android `MediaStore` (`expo-media-library` with granular `audio` permission) for MP3, M4A, FLAC, OGG, and WAV files.
  - Supports manual multi-file import (`expo-document-picker`) directly from device storage or Downloads.
- **Spotify-Grade Navigation & UI**:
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
places the app's CMake cache in `.cxx` to avoid Ninja's Windows path limit.
After pulling changes to config plugins, run
`npx expo prebuild --platform android --no-install` before rebuilding with
`npx expo run:android`. See [Reanimated's Windows build guide](https://docs.swmansion.com/react-native-reanimated/docs/guides/building-on-windows/).

## Verification

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
npm test
```
