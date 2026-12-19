# GEN-02 // CYBER-LAB

A playable cyberpunk 3D design portfolio built with **TypeScript**, **Vite**, and **Three.js (WebGL2)**. Explore a seamless `100m × 100m` neon open-world city featuring 6 themed sectors, 10 giant video billboards playing looping cyberpunk `.mp4` reels (with automatic GLSL fallback), towering Night-City megabuildings, flying `Spinner` traffic, procedural Web Audio SFX, and an interactive inspect drawer with live exhibit controls.

## Features

- **Playable `o w o` Mascot:** Walk, sprint/jump (with double jump & jump pads), click-to-move, orbit camera, and animated visor expressions + footstep/landing pulse waves across the neon hex grid.
- **Seamless Open-World City (`src/world/OpenWorldCity.ts`):** All 6 districts linked by glowing boulevards, walk-through arches, and a live `RADAR // 100M` mini-map (plus a modular standalone rooms mode in `src/rooms/`).
- **10 Hybrid Video Billboards (`src/engine/billboards.ts`):** Plays bundled local H.264 `.mp4` loops (`public/videos/`) through a custom LED scanline + chromatic-aberration GLSL screen shader, falling back gracefully to procedural GLSL cyber reels if a video fails to load or autoplay is blocked.
- **Night-City Architecture (`src/world/cyberArchitecture.ts`, `src/engine/environment.ts`):**
  - 16 multi-tiered perimeter megabuildings with glowing storefronts, slanted rain awnings, corner neon light-pipes, ziggurat crowns, spires, and rooftop holographic rings
  - Dual-sided Japanese katakana + English vertical neon signage blades (non-mirrored from both sides)
  - 6 elevated overhead cyber skybridges and 33 animated flying `Spinner` traffic light-pods
  - Instanced distant skyline with sweeping searchlight sky beams and dynamic cyber-rain (`HIGH` / `ECO` quality toggle)
- **Procedural Audio & HUD:** Web Audio synthesizer SFX (`SFX: ON/OFF`), chamfered cyber-glass HUD, blinking coral-crimson `o w o` preloader, keyboard-accessible controls modal (`?` / `Esc`), inspect drawer with live shader/animation controls, and responsive mobile touch controls (thumbstick + `USE` / `JUMP`).
- **Zero external runtime CDN dependencies:** Fonts (`@fontsource/space-grotesk`, `@fontsource/jetbrains-mono`), shaders, audio, and `.mp4` loops are all bundled or served locally.

## Sectors

| Code | Sector | Highlights & Live Controls |
| :--- | :--- | :--- |
| `00` | **NEON NEXUS** | Central octagonal plaza, holographic reactor spire, jump pads, patrolling sky drones |
| `01` | **AKIRA OVERDRIVE** | Vertex-displaced plasma core & gyro rings (`OVERDRIVE`, `GLITCH WARP`, `CORE PALETTE`) |
| `02` | **KATANA KINETIC TYPE** | Monolith canyon with scrolling canvas banners & spotlights (`RIBBON SPEED`, `GLITCH FLICKER`, `BLUEPRINT WIREFRAME`) |
| `03` | **NEURAL VORTEX** | GPU particle swarm reacting to footsteps/landings (`SWARM MODE`, `TURBULENCE`) |
| `04` | **CYBERFIX RIG** | Exploded 3D hardware rig & spring-damped crates (`EXPLODE ASSEMBLY`, `DIAGNOSTIC WIREFRAME`) |
| `05` | **NETRUNNER SIGNAL** | Curved CRT waveform monitors, orbiting capability badges, bio & uplink details |

## Controls

| Action | Input |
| :--- | :--- |
| Move | `WASD` / Arrow keys, or click the floor |
| Jump / Double Jump | `Space` |
| Orbit / Zoom Camera | Drag / Scroll wheel |
| Inspect Sector Terminal | `E` (when near a pedestal) or click the pedestal |
| Fast-Travel Sectors | HUD sector strip (`00`–`05`) |
| Audio / Quality / Help | `SFX` toggle, `QUALITY: HIGH/ECO` toggle, `?` button (`Esc` closes overlays) |
| Mobile | Virtual thumbstick + `USE` / `JUMP` buttons |

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Build production bundle into `dist/` (copies `public/videos/`) |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit & integration suite (`vitest run`) |
| `npx tsc --noEmit` | Run TypeScript typechecking |

## Project Structure

```text
├── public/videos/          # Local H.264 looping .mp4 clips for billboards (see README there to swap)
├── src/
│   ├── data/portfolio.ts   # Sector metadata, live control specs, billboard & video config
│   ├── engine/             # Shaders, billboards, collision, camera, mascot, audio, city layout, WorldEngine
│   ├── rooms/              # Standalone 6-room registry & individual room modules
│   ├── world/              # OpenWorldCity & Night-City perimeter architecture / flying traffic
│   ├── ui/                 # Preloader, HUD, mini-radar, inspect drawer, touch controls
│   ├── styles/main.css     # Cyber-glass HUD & responsive layout styles
│   └── main.ts             # Entry point (boots WorldEngine in open-world mode)
└── tests/                  # Vitest + jsdom test suite (11 files, 73 tests)
```

## Customizing Videos & Content

- **Portfolio text, sectors, links & billboard placement:** Edit `src/data/portfolio.ts`.
- **Swap billboard videos:** Drop `.mp4` or `.webm` loops into `public/videos/` and update the matching `videoUrl` in `src/data/portfolio.ts`. See [public/videos/README.md](public/videos/README.md) for details on the bundled clips and fallback behavior.

## License

MIT — see [LICENSE](LICENSE).
