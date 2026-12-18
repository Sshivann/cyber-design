# Playable Cyberpunk 3D Design Portfolio — Design Specification

**Date:** 2026-12-18  
**Project Size:** Project (greenfield interactive 3D web application)  
**Target Workspace:** `c:\Users\cwan1\Desktop\portfolio`  

---

## 1. Intent & Why

Build a playable, real-time 3D portfolio inspired by `samsy.ninja` (`SMSY-Gen02`), crafted primarily as an experiential **cyberpunk design showcase**. Rather than reading a flat scrolling webpage or navigating a traditional resume site, visitors drop into a rain-slicked, neon-drenched megacity cyberspace and explore it as a stylized cyber-mascot—leaping across cyber jump-pads, stepping through industrial-neon portal gates into themed Night-City/netrunner rooms, perturbing reactive holographic data streams and glitch shaders, and inspecting creative works in-world.

The playable world itself—its atmosphere, shaders, kinetic street typography, hardware rigs, and tactile feedback—demonstrates visual craft and real-time 3D direction.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Iconic Cyberpunk Entry Preloader:** Pure-black (`#000000`) preloader centered on a glowing, blinking coral-crimson `o w o` optic emblem (`eyes + w mouth`) with subtle CRT scanline texture that warms up WebGL shaders and dissolves via a quick glitch-iris transition into the 3D Nexus.
2. **Playable Cyber-Mascot & Tactile Controls:** Crisp arcade 3rd-person mascot movement (`WASD`/Arrows, `Space` jump + mid-air thruster boost, glowing jump pads, mouse-drag camera orbit, click-to-move waypoint ring, and automatic mobile virtual joystick + jump/action buttons).
3. **Portal-Linked Cyberpunk Districts / Rooms:** A rain-lit neon **Sector 00 Nexus** surrounded by distant megastructure silhouettes, holographic billboards, overhead gantry cables, and 5 heavy industrial-neon portal gates warping the mascot via a full-screen chromatic glitch-warp shader into 4 distinct cyberpunk design exhibit rooms + 1 Netrunner About/Contact terminal bay.
4. **Unmistakably Cyberpunk Architecture & Interactive Exhibits:** Each room delivers dense cyberpunk staging—wet/reflective dark grid decks, hazard stripes, emissive conduit cables, distant skylines/light beams, falling neon cyber-rain, a custom GLSL/3D centerpiece, spring-reactive props, and an in-world inspect terminal (`E` or click) opening an angled chamfered cyber-glass panel with live interactive shader/rig controls.
5. **Post-Processing & Analog Cyberpunk Audio:** WebGL2 rendering with `EffectComposer` + `UnrealBloomPass` + custom cyberpunk post-pass (subtle CRT scanlines, vignette, and reactive chromatic aberration on jump/dash/portal warp), paired with synthesized Web Audio SFX (glitch UI ticks, thruster jump chirps, sub-bass footsteps, electric portal arcs, and low analog synthwave drone) with an `SFX: ON/OFF` toggle.
6. **Single-File Content Config:** All personal identity, sector names, exhibit copy, accent colors, and social/contact links live in one typed config module (`src/data/portfolio.ts`) pre-populated with cohesive cyberpunk design exhibits so personal content can be dropped in cleanly later.

### Non-Goals
- **No live WebSocket multiplayer server:** Standalone client-side world requiring zero backend infrastructure. *(Builder call: ambient hovering cyber-drones or holographic particles populate spaces for atmosphere, with no network sync.)*
- **No experimental WebGPU dependency:** Runs reliably on WebGL2 across modern desktop and mobile browsers without failing initialization like experimental `three.js r182dev` WebGPU builds.
- **No external runtime CDN asset failures:** No external `.vrm`, `.webm`, `.opus`, or Typekit requests; geometry, procedural canvas neon billboards/kanji/display textures, GLSL shaders, and synthesized Web Audio are self-contained locally.
- **No traditional scrolling landing page or backend contact form:** Contact uses one-click copy-email and external links inside the Netrunner terminal room.

### Anti-Goals (Failure Modes to Avoid)
- **Generic sterile dark boxes:** Rooms without skyline depth, conduits, neon signage, scanlines, or atmospheric fog won't feel cyberpunk.
- **Clunky controls or camera clipping:** Getting stuck on portal frames/crates or camera dipping under the floor deck.
- **Overblown unreadable clutter:** Neon bloom and scanlines must enhance silhouette clarity and HUD legibility, never wash out text or make exhibits hard to inspect.
- **Performance collapse:** Unoptimized reflections or particle counts dropping frame rates below smooth interactive play.

---

## 3. Constraints

- **Greenfield Directory:** `c:\Users\cwan1\Desktop\portfolio` starts empty; Node.js and npm are installed locally.
- **Cross-Browser Compatibility:** Standard WebGL2 via stable Three.js, plus a `QUALITY: HIGH / ECO` HUD toggle (scaling pixel ratio, bloom intensity, and cyber-rain density) for lower-power laptops.
- **Input Parity:** Full playability across Keyboard + Mouse, Trackpad, and Touchscreens (auto-detected virtual thumbstick + Jump/Action buttons).
- **Audio Autoplay Compliance:** Web Audio `AudioContext` initializes/resumes cleanly on the user's first pointer/keyboard interaction—zero console warnings or blocks on load.
- **Repo Hygiene:** Exclude `.superpowers/` via `.gitignore` when git is initialized.

---

## 4. Approaches Considered & Selected

### Considered Alternatives
1. **Lean Vanilla Three.js + Modular Room Engine (Vite + TypeScript) — *Selected***
   - Dedicated root WebGL2 renderer + `EffectComposer` post-processing swaps modular `Room` scene instances behind a full-screen glitch-portal warp transition. Analytical kinematic character controller + spring-reactive props + chamfered cyber-HUD overlays in TypeScript/CSS.
   - *Tradeoff:* Thin HUD overlays are written in TypeScript/CSS rather than React JSX, trading React component ergonomics for minimal bundle size, zero framework re-render stutter during room warps, and direct control over custom GLSL shaders and the 60–120 FPS loop.
2. **React Three Fiber (`@react-three/fiber` + Drei + Postprocessing) — *Rejected***
   - *Tradeoff:* Larger bundle, React reconciliation overhead during scene swaps, and wrapper friction around raw GLSL shaders and tight frame-loop movement.
3. **Vanilla Three.js + Rapier3D WASM Physics — *Rejected***
   - *Tradeoff:* Adds WASM bundle weight, async init complexity, and delicate rigid-body tuning vs. crisp analytical arcade kinematics and spring-damped prop reactions.

---

## 5. Architecture & Detailed Design

### Decisions Made With User vs. Design Calls Proposed

| Aspect | Status | Choice |
|---|---|---|
| Visual Direction | **User decided** | **Heavy Neon Cyberpunk** (`samsy.ninja`-inspired dark rain-slicked grid, crimson/magenta `#ff2a55`, electric cyan `#00f0ff`, acid cyber-yellow `#fcee0a`, distant megacity skyline, gantry cables, CRT scanlines, `o w o` cyber-mascot) |
| World Navigation | **User decided** | **Portal-Linked Rooms** (Central spawn hub with industrial-neon portal gates teleporting into separate themed cyberpunk rooms) |
| Technical Stack | **User approved** | **Approach 1: Vite + TypeScript + Vanilla Three.js + Procedural Web Audio** |
| Sample Content & Identity | **Proposed call** | Cohesive cyberpunk persona (`SMSY // CYBER-LAB` or `GEN-02 // CYBER-LAB`) and 4 cyberpunk design exhibit rooms + 1 Netrunner contact room stored in `src/data/portfolio.ts` for easy editing |
| Mascot & Physics Feel | **Proposed call** | Articulated cyber-mecha/visor mascot (`o w o` glowing optic eyes, thruster pack, cyan jump shockwaves) with analytical circle/AABB collision, jump pads, and spring-reactive crates/props |
| Atmospheric Layer | **Proposed call** | Distant silhouetted megabuilding skyline with emissive window grids, overhead cables/trusses, procedural neon billboard banners, falling cyber-rain streaks, and dual-layer wet-grid shader floor |

### 5.1 Entry & Preloader Flow
- Fullscreen `#000000` overlay with subtle CRT scanlines and a centered `128x128` canvas rendering the glowing coral-crimson `o w o` face (`eyes` + `w` mouth + soft bloom halo).
- Eyes blink and flicker subtly with tiny cyber telemetry (`BOOTING SHADERS // SECTOR-00`) while Three.js renderer, shaders, and initial Nexus Hub geometry compile.
- Once ready (after a brief ~750ms beat so the signature emblem registers cleanly), the emblem pulses and dissolves via a sleek horizontal cyber-iris wipe straight into **Sector 00 // Neon Nexus** with zero modal blockers.

### 5.2 Playable Cyber-Mascot & Camera System
- **Cyber-Mascot (`PlayerController`):**
  - Stylized cyberpunk bot/runner silhouette (`~1.45m` tall): armored matte carbon torso/head shell (`#11131f`), chamfered visor displaying live glowing crimson-coral `o w o` eyes & `w` mouth (blinking on idle, widening into excited/dash eyes on jump/portal entry), twin glowing cyan/crimson rear thruster vents, and neon rim lighting.
  - **Movement:** `WASD` / Arrow keys move relative to camera yaw with responsive acceleration and lean-into-turn tilt.
  - **Jump & Air Boost:** `Space` triggers a crisp jump with squash-and-stretch, expanding cyan floor shockwave ring, and mid-air thruster double-jump burst (plus glowing hazard-striped **Jump Pads** launching the mascot high toward upper billboards and sculptures).
  - **Click-to-Move:** Clicking anywhere on walkable floor spawns a rotating cyan cyber-reticle on the deck and guides the mascot there smoothly; any keyboard input immediately cancels autopilot.
  - **Collision:** Analytical arena bounds + smooth sliding against portal pylons, pedestals, and cyber-crates—never snagging.
- **Camera (`CameraRig`):**
  - Smooth damped 3rd-person follow rig with mouse/touch drag orbit (yaw + clamped pitch) and scroll-wheel zoom.
  - Glides into curated close-up **Inspect Framing** when activating an exhibit terminal, then interpolates smoothly back on `Esc` / Close.

### 5.3 Portal-Linked Cyberpunk Rooms

```
                [ 02: KATANA // KINETIC TYPE ]
                              ^
                              |
[ 01: AKIRA // OVERDRIVE ] <- [ 00: SECTOR 00 NEXUS ] -> [ 03: NEURAL // VORTEX ]
                              |
                              v
          [ 04: CYBERFIX // RIG ]   [ 05: NETRUNNER // SIGNAL ]
```

#### Room 00 — `SECTOR 00 // NEON NEXUS` (Central Cyber Plaza)
- Rain-slicked dark octagonal hex-grid deck surrounded by a dramatic distant **megacity skyline** (stepped dark skyscrapers with glowing cyan/crimson/amber window bands and pulsing roof beacons emerging from deep midnight fog).
- Overhead neon gantry trusses, sagging power cables connecting the central holographic reactor spire to **5 heavy industrial-neon portal gates** (with hazard-stripe bases, emissive conduit piping, swirling shader portal membranes, and floating bilingual/cyber index plaques).
- Ambient falling neon cyber-rain streaks, patrolling tiny holographic security drones high overhead, and 4 rim **Jump Pads**.
- Stepping through a portal gate (or pressing `E` / clicking within range) triggers a **450ms RGB-split chromatic glitch warp shader + electric arc synth** and spawns the mascot into the target room.

#### Room 01 — `01 // AKIRA OVERDRIVE` (Crimson `#ff2a55` & Cyan `#00f0ff`)
- **Theme:** High-energy GLSL plasma/displacement & containment engineering.
- **Staging:** Orbital cyber containment chamber with industrial gantry pillars, warning chevrons, and a large suspended vertex-displaced crimson/cyan plasma core inside rotating gyroscopic neon rings.
- **Playability:** Mascot footsteps and jumps send outward electromagnetic pulse ripples across the dark shader deck; rim jump pads let the player leap near the gyro rings; **Inspect Drawer** exposes live sliders (`Overdrive`, `Glitch Warp`, `Core Palette`).

#### Room 02 — `02 // KATANA KINETIC TYPE` (Electric Cyan `#00f0ff` & Cyber Yellow `#fcee0a`)
- **Theme:** Cyberpunk street-signage, holographic typography & motion direction.
- **Staging:** An alley-like towering monolith canyon lined with glowing vertical holographic billboards, procedural canvas-rendered cyber typography banners (crisp display headers, katakana-inspired tech markings, sector stamps), and sweeping searchlight beams.
- **Playability:** Stepping onto illuminated floor trigger pads shifts billboard scroll direction and strobe cadence; **Inspect Drawer** offers live toggles (`Ribbon Speed`, `Glitch Flicker`, `Blueprint Wireframe`).

#### Room 03 — `03 // NEURAL VORTEX` (Cyber Violet `#a855f7` & Magenta `#ff2a85`)
- **Theme:** Netrunner cyberspace & GPU particle field dynamics.
- **Staging:** Deep dark net-chamber ringed by glowing server-rack pillars and data cables feeding thousands of luminous GPU point-sprite particles flowing in a curl-noise / orbital cyber-vortex.
- **Playability:** Walking or jumping near the vortex injects real-time radial electromagnetic shockwaves that scatter and swirl the data particles; **Inspect Drawer** toggles `Swarm Mode` (`Orbital` / `Net Burst`) and `Turbulence`.

#### Room 04 — `04 // CYBERFIX RIG` (Acid Mint `#10f5c4` & Crimson `#ff2a55`)
- **Theme:** Underground cyber-garage & interactive 3D hardware visualization.
- **Staging:** Gritty cyber-workshop bay with hazard-bordered turntable plinth, overhead diagnostic light rig, and an articulated multi-part cybernetic visor/deck assembly hovering inside a holographic wireframe scan cage, flanked by spring-reactive neon crates.
- **Playability:** Bumping perimeter cyber-crates knocks them back with spring-damped bounce and spark particles; **Inspect Drawer** provides live `Explode Assembly` slider and `Diagnostic Wireframe` toggle.

#### Room 05 — `05 // NETRUNNER SIGNAL` (Amber `#ff7b54` & Crimson `#ff2a55`)
- **Theme:** Dark hacker uplink bay for designer bio & contact.
- **Staging:** Curved array of floating holographic CRT monitors displaying animated signal waveforms, orbiting capability chips (`THREE.JS`, `GLSL`, `CYBER UI`, `MOTION`, `3D SYSTEMS`), and a central uplink console.
- **Playability:** Activating the console focuses the monitor array and opens the Profile & Uplink glass drawer with designer bio, capabilities, one-click `Copy Email` (with neon toast feedback), and social/work links.

#### Return & Quick-Jump Flow
- Every non-hub room places a glowing **Return Gate (`← SECTOR 00`)** right behind the mascot's spawn position.
- Top-left HUD includes a sleek chamfered **Sector Quick-Jump Bar** (`00 · 01 · 02 · 03 · 04 · 05`) so visitors can either explore physically or jump straight between rooms anytime.

### 5.4 Cyberpunk HUD & Chamfered Glass UI
- **Visual Language:** Angled chamfered corners (`clip-path` cuts), `1px` neon rim borders, subtle corner crosshair ticks, faint scanline overlay on drawers, tabular monospace telemetry (`SECTOR: 00 // NEXUS`, `FPS/MODE`, `SFX: ON/OFF`), and crisp geometric display headings.
- **HUD Layout (Non-Intrusive Corners):**
  - **Top-Left:** Identity stamp (`GEN-02 // CYBER-LAB`), active sector tag, and quick-jump sector chips.
  - **Top-Right:** `SFX: ON/OFF` toggle, `HIGH / ECO` quality toggle, and `?` Controls toggle.
  - **Bottom-Center:** Contextual cyber prompt (`[E] JACK IN // AKIRA OVERDRIVE` or `[E] INSPECT EXHIBIT`) when near a portal/pedestal, plus a subtle auto-fading keycap legend (`[WASD] MOVE  [SPACE] JUMP  [DRAG] ORBIT  [CLICK] WALK`).
  - **Right Slide-Over Glass Drawer (On Inspect):** Translucent dark obsidian glass (`rgba(6, 8, 16, 0.84)` + backdrop blur + crimson/cyan edge glow) with project index, title, design thesis, interactive live exhibit controls, `Prev / Next Sector`, and `ESC / Return to World`.

### 5.5 Procedural Web Audio Engine
- Synthesized via native `AudioContext` (zero external audio dependencies):
  - **Hover / HUD Tick:** Crisp high-tech frequency chirp.
  - **Jump / Thruster Boost:** Snappy upward cyber synth sweep + soft noise air burst.
  - **Land / Footstep:** Tight sub-bass cyber tap scaled by impact velocity.
  - **Portal Glitch Warp:** Bandpass noise sweep + detuned fifth harmonic shimmer synced to the 450ms warp.
  - **Ambient Bed:** Subtle low dark-synth cyberpunk drone active when `SFX: ON`.

---

## 6. What Is Left to the Builder

The implementation plan and engineering execution will determine:
1. Exact dependency versions (`vite`, `typescript`, `three`, `@types/three`, optional bundled geometric/mono font packages) and strict `tsconfig` settings.
2. Internal module boundaries (`Room` lifecycle interface with strict `dispose()` cleanup of geometries/materials/textures on room switch, post-processing composer pipeline, kinematic input/collision controller, procedural texture/billboard canvas generators, and Web Audio synthesizer).
3. Exact GLSL shader implementations, cyber-rain particle buffers, skyline instancing, and adaptive `HIGH / ECO` thresholds.
4. Automated verification strategy (TypeScript compile & Vite production build checks, unit tests for analytical collisions/config/state transitions, and live headless browser WebGL verification across preloader, portals, all rooms, inspect drawer, and mobile viewport).
