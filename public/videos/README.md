# Local Billboard Videos

Bundled looping H.264 `.mp4` cyberpunk reels (640×360, 30fps, 4.0s seamless loops, no audio, `+faststart`) wired to the 10 billboards in `src/data/portfolio.ts`:

- `cyber-city-drive.mp4` — synthwave highway drive toward a striped sun (`cyber-tunnel`)
- `cyber-mecha-optic.mp4` — targeting reticle with blinking `o w o` visor & HUD telemetry (`mecha-hud`)
- `neural-data-rain.mp4` — falling neon matrix & deep-net data streams (`neural-matrix`)
- `akira-light-trails.mp4` — high-speed crimson/cyan plasma light trails (`akira-pulse`)
- `cyber-synth-pulse.mp4` — equalizer spectrum & dual waveform ribbons (`audio-wave`)

To swap any screen, drop your own `.mp4` or `.webm` loop here and point `videoUrl` in `src/data/portfolio.ts` at `/videos/<your-file>.mp4`. If a clip fails to load or autoplay is blocked, the billboard automatically falls back to its built-in animated GLSL reel.
