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

```bash
# Start Metro dev server
npx expo start

# Build & run native Android dev build
npx expo run:android

# Run in web browser preview
npx expo start --web
```

## Verification

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
```
