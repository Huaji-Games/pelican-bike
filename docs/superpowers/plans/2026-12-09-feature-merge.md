# v0.1.15 feature merge implementation plan

> Execute inline with superpowers:executing-plans. User explicitly approved merging the five screenshot items into v0.1.14.

**Goal:** Merge keyboard compatibility, in-game result modal/highlights, appearance preview, standalone telnet runner, and joint deployment configuration.

**Architecture:** Keep the v0.1.14 web simulation, map, protocol and scenery byte-identical. Selectively copy the UI/TUI/workspace/deployment files from D:/pelican-bike-main.zip; adapt result statistics to authoritative jumpCount. Appearance stays local preview, as in the source archive.

**Constraints:** No speed-death rules, unfinished pit map, remote upload or deployment. Preserve current documentation and old versions. Use v0.1.15 for the deliverable; independent TUI retains its own version.

- [x] Test key-code/key fallback and result statistics before implementing their integration helpers.
- [x] Merge only the selected source/workspace/deploy files, retaining v0.1.14 physics and map hashes.
- [x] Verify frontend type/build, appearance selection/persistence, in-game result modal/rematch, and terminal game input/quit.
- [x] Run regression tests and a three-client match; review the diff independently.
- [x] Save Desktop/迭代版本/v0.1.15 and a lean source ZIP; update local demo only after verification.
