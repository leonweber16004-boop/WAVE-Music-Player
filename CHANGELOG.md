# WAVE Changelog

## 1.4.1 – DJ Studio Crossfade Upgrade
- Replaced sequential fade-out/fade-in with a true two-deck overlapping crossfade.
- Added equal-power crossfade curves for smoother perceived loudness during transitions.
- Added beat-aware transition timing using estimated bar positions.
- Added pitch-preserving tempo matching, limited to a conservative adjustment range.
- Rebuilt the DJ Studio interface with dual virtual decks, waveform displays, BPM metrics, a mixer and a redesigned setlist.
- Added manual crossfader override during automatic transitions.
- Preserved the existing IndexedDB audio library, Electron user data path, Wrapped statistics and local settings.

## 1.4.0 – MEGA DJ UPDATE
- Added AI DJ Studio with offline BPM and energy analysis for locally imported songs.
- Added Smart DJ set generation that orders tracks by tempo, energy and metadata similarity.
- Added automatic fade transitions with configurable transition timing.
- DJ mode prioritizes the saved playback queue and falls back to compatible local tracks.
- DJ preferences, analysis results and generated setlists are stored locally.
- Improved escaping of user-provided track and playlist metadata in rendered views.
- Added a release-time JavaScript syntax and data-preservation validation step.
- Preserved the existing IndexedDB audio database, local MP3 files, Wrapped statistics and user preferences.

## 1.3.2 – Free Music & Audio Update
- Added a Free Music tab powered by the Internet Archive, restricted to entries marked CC0 / Public Domain.
- Free catalog tracks stream directly and are not copied into the local MP3 database.
- Reworked home-card playback using delegated click handling to avoid fragile inline event references.
- Added adaptive loudness stabilization and peak compression.
- Preserved the existing local music library, IndexedDB database, Wrapped statistics and preferences.


## 1.3.1 – Karaoke Update
- Replaced the Live Lyrics presentation with a dedicated Karaoke Studio.
- Added playback speed control (75%–125%) with pitch preservation where supported.
- Added experimental center-channel vocal reduction; results depend on the audio mix and may also reduce centered instruments.
- Added automatic synchronized lyrics lookup through LRCLIB, with exact matching and a conservative search fallback.
- Lyrics remain saved locally per track; manual .lrc import and backups are still supported.
- Improved lyric-line transition animation and fixed the home-page card play button.
- Preserved the existing local music library, audio files, Wrapped statistics and preferences.

## 1.3.0 – Playback & Queue Update
- The play queue is now saved locally and restored after restarting WAVE.
- Added three repeat modes: off, repeat queue and repeat one.
- Playback now stops at the end of the library when repeat is disabled.
- Added clearer feedback when an audio file cannot be played.
- Queue changes are saved immediately, and deleted songs are removed from the saved queue.
- Preserved the existing local music database, audio files, Wrapped statistics and preferences.

## 1.2.0 – Library & Control Update
- Added song deletion directly from the library, including removal of its local audio record.
- Added editing for title, artist and album.
- Kept Wrapped identity statistics synchronized when metadata changes.
- Added offline MP3 ID3-tag reading for title, artist and album, including a scan of existing local files at startup.
- Reworked online music recognition with multiple search terms and title/artist matching.
- Added a manual full-library recognition action.
- Expanded settings: 16 accent presets, custom color, font size, player blur, glow, compact cards, reduced motion, filename display, delete confirmation, ID3-tag reading, catalog region and automatic artwork lookup.
- Added backup import and export shortcuts in the Control Center.
- Preserved the existing local music database and user profile.

## 1.1.0 – Big Glow-Up
- Redesigned Personal Studio settings with color presets and custom accent color.
- Added AMOLED theme, glow toggle, compact song cards and reduced-motion preference.
- Added online metadata lookup through the iTunes Search catalog.
- Improved filename parsing and catalog-based album/artwork enrichment.
- Preserved local audio storage, Wrapped, favorites, playlists and lyrics.

## 1.0.5 – Update-Center & Personalisierung
- Added an in-app update center with live download progress and release notes.
- Added German/English language selection, custom accent color and Dark/AMOLED themes.

## 1.0.4 – Bugfix update
- Improved cover artwork lookup, fallback artwork and button visibility.
