# GEN-02 // CYBER-LAB

A playable cyberpunk 3D design portfolio built with **TypeScript**, **Vite**, and **Three.js (WebGL2)**. Explore a rain-slicked `100m × 100m` Night-City open world featuring 6 themed sectors, 10 giant hackable video billboards playing looping cyberpunk `.mp4` reels (with automatic GLSL fallback), 16 towering megabuildings, flying `Spinner` traffic, interactive street kiosks & steam vents, collectible Data Shards, live atmosphere moods, procedural Web Audio SFX, and an obsidian-glass inspect drawer.

## Features

- **Floating Cyberpunk Gengar (`src/engine/gengarSdf.ts`, `src/engine/mascot.ts`):** Pure-TypeScript Surface-Nets SDF sculpted ghost with baked crease AO, carbon-weave shader, glowing cyan/magenta circuit seams & dual-tone Fresnel rim, translucent AR mono-visor over reticle cyber-eyes and toothy grin, ear/wrist cyber-cuffs, swept comms antenna, twin rear anti-grav thruster pods, counter-rotating under-foot holo-rings, and ghostly mist. Hover-glide, click-to-move, double jump, jump pads, and **Cyber Dash** (`Shift`) with camera FOV kick, chromatic-aberration pulse, blinking/wide face expressions, and pooled shockwave rings.
- **Wet Tokyo Asphalt & Rain Reflections (`src/engine/shaders.ts`):** Procedural slate asphalt aggregate, concrete expansion seams, rain puddles with delicate concentric raindrop ripples, and shimmering vertical sodium/scarlet/cyan neon reflections blended seamlessly beneath worn white crosswalks and avenues.
- **Seamless Open-World City (`src/world/OpenWorldCity.ts`):** All 6 districts linked by rain-slicked avenues, walk-through arches, and a live `RADAR // 100M` mini-map (plus a modular standalone rooms mode in `src/rooms/`).
- **10 Hackable Hybrid Video Billboards (`src/engine/billboards.ts`):** Plays bundled local H.264 `.mp4` loops (`public/videos/`) through an LED scanline + chromatic-split GLSL screen shader, falling back cleanly to procedural GLSL reels if a clip fails to load. Click any screen to hijack/cycle through all 5 video channels live.
- **Night-City Architecture (`src/world/cyberArchitecture.ts`, `src/engine/environment.ts`):**
  - 16 multi-tiered perimeter megabuildings with glowing storefronts, slanted rain awnings, corner neon light-pipes, ziggurat crowns, spires, and rooftop holographic rings
  - Dual-sided Japanese katakana + English vertical neon signage blades (non-mirrored from both sides)
  - 6 elevated overhead cyber skybridges and 33 animated flying `Spinner` traffic light-pods
  - Instanced distant skyline with sweeping searchlight sky beams and dynamic cyber-rain (`HIGH` / `ECO` quality toggle)
- **Interactive Street Life (`src/world/streetProps.ts`):**
  - 4 glowing vending/ramen kiosks (`NEON RAMEN`, `SODA // 24H`, `CYBER BREW`, `SYNTH MED`) — press `E` or click to trigger a neon surge and recharge Dash
  - 6 steel manhole grates with soft feathered steam plumes that burst when stepped on or clicked
  - 16 kickable physics cones and hazard drums that scatter when bumped or dashed through
  - Curved Japanese cobra-head streetlamps with sagging overhead power cables, swaying `電/脳/夜/光` lanterns, concrete bollards, and `止まれ / STOP // 00` street stencils
  - **8 collectible Data Shards** scattered across the city (`CITY OVERDRIVE` pulse when all 8 are synced)
  - Overhead security drones with volumetric scanning spotlight cones that lock crimson onto nearby movement
- **Atmosphere Moods, Audio & HUD:** Live mood switcher (`N` / `ATMOS` button cycling `NOIR`, `AKIRA`, `GHOST`), procedural Web Audio synthesizer SFX (`SFX: ON/OFF`), obsidian-glass single-row desktop HUD, blinking coral-crimson `o w o` preloader, keyboard-accessible controls modal (`?` / `Esc`), and responsive mobile touch controls (thumbstick + `USE` / `JUMP`).
- **Zero external runtime CDN dependencies:** Fonts (`@fontsource/space-grotesk`, `@fontsource/jetbrains-mono`), shaders, audio, and `.mp4` loops are all bundled or served locally.

## Sectors

| Code | Sector | Highlights & Live Controls |
| :--- | :--- | :--- |
| `00` | **NEON NEXUS** | Central plaza, brutalist transit pylon & gyro core, jump pads, kiosks, tracking sky drones |
| `01` | **AKIRA OVERDRIVE** | Vertex-displaced plasma core & gyro rings (`OVERDRIVE`, `GLITCH WARP`, `CORE PALETTE`) |
| `02` | **KATANA KINETIC TYPE** | Monolith canyon with scrolling canvas banners & spotlights (`RIBBON SPEED`, `GLITCH FLICKER`, `BLUEPRINT WIREFRAME`) |
| `03` | **NEURAL VORTEX** | GPU particle swarm reacting to footsteps/landings (`SWARM MODE`, `TURBULENCE`) |
| `04` | **CYBERFIX RIG** | Exploded 3D hardware rig & spring-damped crates (`EXPLODE ASSEMBLY`, `DIAGNOSTIC WIREFRAME`) |
| `05` | **NETRUNNER SIGNAL** | Curved CRT waveform monitors, orbiting capability badges, bio & uplink details |

## Controls

| Action | Input |
| :--- | :--- |
| Move | `WASD` / Arrow keys, or click the floor |
| Cyber Dash | `Shift` |
| Jump / Double Jump | `Space` |
| Orbit / Zoom Camera | Drag / Scroll wheel |
| Hack Billboard Screen | Click any giant LED billboard |
| Use Kiosk / Inspect Terminal | `E` (when nearby) or click it |
| Steam Vent Burst | Step on or click manhole grates |
| Atmosphere Mood (`NOIR` / `AKIRA` / `GHOST`) | `N` or `ATMOS` HUD button |
| Fast-Travel Sectors | HUD sector strip (`00`–`05`) |
| Audio / Quality / Help | `M` / `SFX` toggle, `QUALITY: HIGH/ECO`, `?` (`Esc` closes overlays) |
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
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |

## Project Structure

```text
├── public/videos/          # Local H.264 looping .mp4 clips for billboards (see README there to swap)
├── src/
│   ├── data/portfolio.ts   # Sector metadata, live control specs, billboard & video config
│   ├── engine/             # Shaders, billboards, collision, camera, SDF Gengar mascot, audio, city layout, WorldEngine
│   ├── rooms/              # Standalone 6-room registry & individual room modules
│   ├── world/              # OpenWorldCity, Night-City architecture/traffic & interactive street props
│   ├── ui/                 # Preloader, HUD, mini-radar, inspect drawer, touch controls
│   ├── styles/main.css     # Obsidian-glass HUD & responsive layout styles
│   └── main.ts             # Entry point (boots WorldEngine in open-world mode)
└── tests/                  # Vitest + jsdom test suite (11 files, 73 tests)
```

## Customizing Videos & Content

- **Portfolio text, sectors, links & billboard placement:** Edit `src/data/portfolio.ts`.
- **Swap billboard videos:** Drop `.mp4` or `.webm` loops into `public/videos/` and update the matching `videoUrl` in `src/data/portfolio.ts` (and `BILLBOARD_VIDEO_CHANNELS` in `src/engine/billboards.ts` if adding new channels). See [public/videos/README.md](public/videos/README.md) for details on the bundled clips and fallback behavior.

## License

MIT — see [LICENSE](LICENSE).
