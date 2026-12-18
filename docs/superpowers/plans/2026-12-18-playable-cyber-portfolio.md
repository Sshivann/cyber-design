# Playable Cyberpunk 3D Design Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a self-contained, playable Three.js WebGL2 cyberpunk 3D portfolio featuring a blinking `o w o` preloader, stylized cyber-mascot controls, procedural Web Audio SFX, and 6 portal-linked themed rooms driven by a single typed config file.

**Architecture:** A root Vite + TypeScript `WorldEngine` manages one persistent WebGL2 `EffectComposer` (`UnrealBloomPass` + custom CRT/chromatic glitch-warp `ShaderPass`) and swaps modular `CyberRoom` scenes behind a 450ms portal warp transition with strict GPU resource disposal. An analytical circle/AABB kinematic `PlayerController` + damped 3rd-person `CameraRig` drives mascot movement, jumps, jump pads, and exhibit inspection across desktop and mobile, layered beneath chamfered cyber-glass DOM HUD and drawer overlays.

**Tech Stack:** Vite, TypeScript (strict), Three.js (stable WebGL2 + postprocessing), `@fontsource/space-grotesk`, `@fontsource/jetbrains-mono`, Web Audio API, Vitest.

**Spec:** [2026-12-18-playable-cyber-portfolio-design.md](file:///c:/Users/cwan1/Desktop/portfolio/docs/superpowers/specs/2026-12-18-playable-cyber-portfolio-design.md)

## Global Constraints

- Runs reliably on WebGL2 via stable `three` (zero experimental WebGPU, zero external `.vrm`/`.webm`/`.opus`/Typekit runtime dependencies).
- Pure-black `#000000` preloader with centered `128x128` glowing coral-crimson `o w o` canvas that blinks and dissolves smoothly into `SECTOR 00 // NEON NEXUS`.
- Palette & visual DNA: obsidian `#050509` / `#0d1020`, crimson `#ff2a55`, electric cyan `#00f0ff`, cyber yellow `#fcee0a`, violet `#a855f7`, acid mint `#10f5c4`, amber `#ff7b54`; distant megacity skyline, overhead gantry cables, cyber-rain, hazard stripes, and CRT scanlines.
- Full input parity: `WASD`/Arrows, `Space` jump + double-jump boost, jump pads, mouse-drag orbit + scroll zoom, click-to-move waypoint reticle, `E`/click portal & exhibit interaction, `M` SFX toggle, `Esc` close/menu, plus mobile touch thumbstick + buttons.
- `AudioContext` initializes/resumes only on user gesture with zero uncaught errors on load or in headless environments.
- `QUALITY: HIGH / ECO` toggle adjusts DPR, bloom intensity, and cyber-rain particle count; `.superpowers/` ignored in `.gitignore`.

## Review Focus

- **Corner & Pillar Snagging / Boundary Escape:** Mascot pressing diagonally into overlapping portal pillars or jumping near room edges must slide smoothly and clamp inside room bounds without getting stuck or escaping (`tests/collision.test.ts`).
- **Rapid Double-Trigger & Mid-Warp Loops:** Stepping into a portal or pressing quick-jump/`E` during an active 450ms warp transition (or immediately after spawning onto a return gate) must ignore duplicate triggers until transition completes and spawn cooldown clears (`tests/roomTransition.test.ts`).
- **Click-to-Move vs. Keyboard Fight & Camera Floor Clipping:** Any `WASD`/Arrow input must immediately cancel an active click-to-move waypoint, and vertical orbit pitch must clamp above floor height so the camera never clips below the grid (`tests/playerState.test.ts`).
- **AudioContext Autoplay & Missing Web Audio API:** Calling SFX triggers before user gesture or in environments without `AudioContext` must remain a safe no-op without throwing (`tests/audioEngine.test.ts`).
- **GPU Disposal & Stale UI Across Repeated Room Warps:** Entering/leaving rooms repeatedly must invoke `room.dispose()` on the outgoing room and reset open inspect drawers/context prompts cleanly (`tests/roomTransition.test.ts`, verified visually in live WebGL browser check).

---

### Task 1: Project Scaffolding, Git Setup & Portfolio Config Data

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `src/data/portfolio.ts`
- Test: `tests/portfolioConfig.test.ts`

**Interfaces:**
- Produces: `RoomId` (`'nexus' | 'akira' | 'katana' | 'vortex' | 'cyberfix' | 'signal'`), `ExhibitControlSpec`, `RoomMeta`, `PortfolioConfig`, `PORTFOLIO_CONFIG` in `src/data/portfolio.ts`.

- [ ] **Step 1: Initialize `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, and minimal `index.html`**

Create `.gitignore` ignoring `node_modules/`, `dist/`, and `.superpowers/`. Configure `package.json` with scripts (`dev`, `build`, `preview`, `test`) and dependencies (`three`, `@fontsource/space-grotesk`, `@fontsource/jetbrains-mono`; devDeps `vite`, `typescript`, `@types/three`, `vitest`, `jsdom`). Set `tsconfig.json` with `strict: true`, `target: "ES2022"`, `moduleResolution: "Bundler"`, `noEmit: true`. In `index.html`, include `#preloader` (`background: #000000`, centered `<canvas id="preloader-canvas" width="128" height="128">` and `#preloader-status` text `BOOTING SHADERS // SECTOR-00`), `#webgl-mount`, and `#hud-root`.

- [ ] **Step 2: Install dependencies and verify toolchain**

Run: `npm install`
Expected: `node_modules/` created and exit code 0.

- [ ] **Step 3: Write failing config validation test**

Create `tests/portfolioConfig.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { PORTFOLIO_CONFIG, type RoomId } from '../src/data/portfolio';

describe('PORTFOLIO_CONFIG', () => {
  it('defines Nexus hub plus 5 distinct cyberpunk portal rooms with valid accents and controls', () => {
    const ids: RoomId[] = ['nexus', 'akira', 'katana', 'vortex', 'cyberfix', 'signal'];
    expect(Object.keys(PORTFOLIO_CONFIG.rooms)).toEqual(ids);
    expect(PORTFOLIO_CONFIG.identity.handle).toBe('GEN-02 // CYBER-LAB');
    expect(PORTFOLIO_CONFIG.rooms.nexus.portals).toHaveLength(5);
    for (const portal of PORTFOLIO_CONFIG.rooms.nexus.portals) {
      expect(ids).toContain(portal.targetRoom);
      expect(portal.targetRoom).not.toBe('nexus');
    }
    expect(PORTFOLIO_CONFIG.rooms.akira.controls.length).toBeGreaterThanOrEqual(2);
    expect(PORTFOLIO_CONFIG.contact.email).toContain('@');
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/portfolioConfig.test.ts`
Expected: FAIL because `src/data/portfolio.ts` does not exist yet.

- [ ] **Step 5: Implement `src/data/portfolio.ts`**

Export typed `RoomId`, `ExhibitControlSpec` (union of slider `{ type: 'range'; key: string; label: string; min: number; max: number; step: number; defaultValue: number }` and toggle `{ type: 'toggle'; key: string; label: string; defaultValue: boolean }` and mode cycle `{ type: 'select'; key: string; label: string; options: string[]; defaultValue: string }`), `PortalDoorMeta`, `RoomMeta`, and `PORTFOLIO_CONFIG` containing:
- `identity`: `{ handle: 'GEN-02 // CYBER-LAB', role: 'CREATIVE GRAPHICS & INTERACTIVE DESIGN', tagline: '...' }`
- `rooms`:
  - `nexus`: `SECTOR 00 // NEON NEXUS`, accent `#ff2a55`, secondary `#00f0ff`, 5 radial portal entries (`akira`, `katana`, `vortex`, `cyberfix`, `signal`).
  - `akira`: `01 // AKIRA OVERDRIVE`, accent `#ff2a55`, secondary `#00f0ff`, controls (`overdrive`, `glitchWarp`, `palette`).
  - `katana`: `02 // KATANA KINETIC TYPE`, accent `#00f0ff`, secondary `#fcee0a`, controls (`scrollSpeed`, `glitchFlicker`, `wireframe`).
  - `vortex`: `03 // NEURAL VORTEX`, accent `#a855f7`, secondary `#ff2a85`, controls (`swarmMode`, `turbulence`).
  - `cyberfix`: `04 // CYBERFIX RIG`, accent `#10f5c4`, secondary `#ff2a55`, controls (`explodeAssembly`, `wireframe`).
  - `signal`: `05 // NETRUNNER SIGNAL`, accent `#ff7b54`, secondary `#ff2a55`, bio/capabilities array + social links.
- `contact`: `{ email: 'signal@cyberlab.design', socials: [...] }`.

- [ ] **Step 6: Run test to verify it passes and initialize git**

Run: `npx vitest run tests/portfolioConfig.test.ts`
Expected: PASS (1 passed).

```bash
git init
git add .gitignore package.json package-lock.json tsconfig.json vite.config.ts index.html src/data/portfolio.ts tests/portfolioConfig.test.ts docs/
git commit -m "chore: scaffold vite threejs portfolio and typed cyber config"
```

---

### Task 2: Analytical Collision, Trigger & Movement Math (`src/engine/collision.ts`)

**Files:**
- Create: `src/engine/collision.ts`
- Test: `tests/collision.test.ts`

**Interfaces:**
- Produces:
  - `Vec2` (`{ x: number; z: number }`)
  - `CircleCollider` (`{ kind: 'circle'; x: number; z: number; radius: number }`)
  - `AabbCollider` (`{ kind: 'aabb'; minX: number; maxX: number; minZ: number; maxZ: number }`)
  - `RoomBounds` (`{ kind: 'circle'; radius: number } | { kind: 'rect'; halfWidth: number; halfDepth: number }`)
  - `TriggerZone<T extends string>` (`{ id: string; kind: T; x: number; z: number; radius: number; label: string }`)
  - `resolveHorizontalMovement(nextX: number, nextZ: number, playerRadius: number, colliders: readonly (CircleCollider | AabbCollider)[], bounds: RoomBounds): Vec2`
  - `findNearestTrigger<T extends string>(x: number, z: number, zones: readonly TriggerZone<T>[]): TriggerZone<T> | null`

- [ ] **Step 1: Write failing tests covering sliding collisions, corner resolution, and arena bounds**

Create `tests/collision.test.ts` asserting:
1. Moving diagonally into an `AabbCollider` slides along the free axis rather than zeroing movement or penetrating inside `[minX - r, maxX + r]`.
2. Pressing into two overlapping `CircleCollider` pillars resolves cleanly without oscillating or leaving `playerRadius` overlap.
3. Moving past both `circle` and `rect` `RoomBounds` clamps smoothly inside `(radius - playerRadius)` / `(halfWidth - playerRadius)`.
4. `findNearestTrigger` returns `null` when outside all zone radii and selects the closest zone when overlapping two trigger radii.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/collision.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/engine/collision.ts`**

Run 3 projection iterations over `colliders` (pushing out along minimum penetration normal for `AabbCollider` including corner rounding, and radial normal for `CircleCollider`) followed by `bounds` clamping on each iteration so corner wedges never force the player outside the arena.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/collision.test.ts`
Expected: PASS (all cases pass).

- [ ] **Step 5: Commit**

```bash
git add src/engine/collision.ts tests/collision.test.ts
git commit -m "feat: add analytical sliding collision and trigger proximity helpers"
```

---

### Task 3: Procedural Web Audio Synthesizer (`src/engine/audio.ts`)

**Files:**
- Create: `src/engine/audio.ts`
- Test: `tests/audioEngine.test.ts`

**Interfaces:**
- Produces: `CyberAudioEngine` class in `src/engine/audio.ts` with:
  - `constructor(ctxFactory?: () => AudioContext | null)`
  - `unlock(): Promise<void>`
  - `setEnabled(enabled: boolean): void`
  - `isEnabled(): boolean`
  - `playHover(): void`
  - `playClick(): void`
  - `playStep(): void`
  - `playJump(isDoubleJump?: boolean): void`
  - `playLand(impactSpeed: number): void`
  - `playPortalWarp(): void`
  - `playJumpPad(): void`
  - `dispose(): void`

- [ ] **Step 1: Write failing tests for headless safety, gesture unlock, and mute gating**

Create `tests/audioEngine.test.ts` testing:
1. Calling `playHover()`, `playJump()`, `playPortalWarp()`, `unlock()` when `AudioContext` is unavailable (`() => null`) never throws or leaves unhandled rejections.
2. When `setEnabled(false)` is active, sound triggers do not invoke oscillator creation on a mock `AudioContext`.
3. Calling `unlock()` resumes a `'suspended'` mock `AudioContext`, starts the subtle ambient cyberpunk pad only when enabled, and `dispose()` closes the context cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/audioEngine.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/engine/audio.ts`**

Build native Web Audio synthesis (oscillators, lowpass/bandpass `BiquadFilterNode`, `GainNode` envelopes, short noise buffer for thruster/portal sweeps, and a very quiet `-28dB` filtered cyber-bass drone toggled cleanly with `setEnabled`). Never instantiate `AudioContext` during module import or constructor—only inside `unlock()` or post-unlock calls.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/audioEngine.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/audio.ts tests/audioEngine.test.ts
git commit -m "feat: add procedural web audio cyber synthesizer"
```

---

### Task 4: Room Transition State Machine, Player Controller & Camera Rig

**Files:**
- Create: `src/engine/roomFlow.ts`
- Create: `src/engine/playerController.ts`
- Create: `src/engine/cameraRig.ts`
- Test: `tests/roomTransition.test.ts`
- Test: `tests/playerState.test.ts`

**Interfaces:**
- Consumes: `RoomId` (`src/data/portfolio.ts`), `resolveHorizontalMovement`, `findNearestTrigger`, `RoomBounds`, `CircleCollider`, `AabbCollider`, `TriggerZone` (`src/engine/collision.ts`), `CyberAudioEngine` (`src/engine/audio.ts`).
- Produces:
  - `RoomTransitionController` in `src/engine/roomFlow.ts`: `canTriggerPortal()`, `beginTransition(target: RoomId, onSwap: (id: RoomId) => void, forceQuickJump?: boolean): boolean`, `tick(dt: number)` (450ms total warp with room swap at midpoint 225ms + 0.9s post-spawn portal cooldown so spawning near a return gate never loops), `isTransitioning()`, `getWarpProgress()`.
  - `PlayerFrameEvents` (`{ jumped: boolean; doubleJumped: boolean; landedImpact: number; stepped: boolean; jumpPadTriggered: boolean }`), `PlayerState` (`x, y, z, vx, vy, vz, yaw, grounded, jumpCount, blinkTimer, lastPulseX, lastPulseZ, lastPulseAge, expression: 'idle' | 'jump' | 'warp', waypoint: { x: number; z: number } | null`), `PlayerController` in `src/engine/playerController.ts`: `setKeyState`, `setTouchMove`, `setWaypoint`, `triggerJump`, `resetAt(x, z, yaw)`, `update(dt, cameraYaw, colliders, bounds, jumpPads, audio): PlayerFrameEvents`.
  - `CameraRig` in `src/engine/cameraRig.ts`: `addOrbitDelta(dx, dy)`, `addZoomDelta(delta)`, `setInspectPose(target, cameraPos) | clearInspectPose()`, `update(dt, playerPos)`.

- [ ] **Step 1: Write failing tests for transition guard (`tests/roomTransition.test.ts`) and player/camera behavior (`tests/playerState.test.ts`)**

In `tests/roomTransition.test.ts`:
- Assert `beginTransition('akira', swapFn)` blocks duplicate calls (`beginTransition('katana', ...)` returns `false`) while active.
- Assert `swapFn` fires once at midpoint (`>= 0.225s`), completes at `0.45s`, and `canTriggerPortal()` stays `false` for `0.9s` after spawn unless triggered manually via HUD (`forceQuickJump`).

In `tests/playerState.test.ts`:
- Assert keyboard directional input (`W`) immediately clears `state.waypoint` (`null`).
- Assert `triggerJump()` allows ground jump + 1 mid-air thruster double jump, rejects a 3rd jump in mid-air, and resets on landing.
- Assert `CameraRig` pitch remains clamped strictly inside `[0.18, 1.15]` rad even under extreme downward/upward drag deltas so the camera never dips below floor `y = 0`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/roomTransition.test.ts tests/playerState.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/engine/roomFlow.ts`, `src/engine/playerController.ts`, and `src/engine/cameraRig.ts`**

Keep `PlayerController` and `CameraRig` pure-math + minimal Three.js `Vector3`/`PerspectiveCamera` integration so unit tests run instantaneously in Node/Vitest without WebGL context. Include coyote time (`0.1s`), input-cancelling waypoint steering, landing shockwave callback, and smooth exponential damping (`1 - Math.exp(-k * dt)`) in `CameraRig`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/roomTransition.test.ts tests/playerState.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/roomFlow.ts src/engine/playerController.ts src/engine/cameraRig.ts tests/roomTransition.test.ts tests/playerState.test.ts
git commit -m "feat: add portal transition guard, kinematic player controller, and orbit camera rig"
```

---

### Task 5: GLSL Shaders, Cyberpunk Environment Builders & Cyber-Mascot

**Files:**
- Create: `src/engine/shaders.ts`
- Create: `src/engine/environment.ts`
- Create: `src/engine/mascot.ts`

**Interfaces:**
- Consumes: `PlayerState` (`src/engine/playerController.ts`).
- Produces:
  - `disposeObject3D(root: THREE.Object3D): void` in `src/engine/environment.ts` (traverses and disposes every geometry, material, and material texture).
  - `createNeonGridFloorMaterial(primaryHex, secondaryHex)`, `createPortalShaderMaterial(hex)`, `createAkiraCoreShaderMaterial(primaryHex, secondaryHex)`, `WarpGlitchShader` (`ShaderMaterial` uniforms for `EffectComposer` `ShaderPass`: `tDiffuse`, `uTime`, `uWarp`, `uAberration`, `uScanlines`).
  - `createMegacitySkyline(accentA, accentB)`, `createCyberRain(count, radius)`, `createGantryAndCables(anchors, accentHex)`, `createPortalGate(options)` (returns `{ group, update(dt, elapsed, highlight) }`), `createInspectPedestal(color, label)`, `createJumpPad(x, z, radius, color)`, `createHazardTrim(width, depth)`.
  - `CyberMascot` class in `src/engine/mascot.ts`: `{ group, spawnLandingRing(x, z, color), update(dt, elapsed, state), dispose() }`.

- [ ] **Step 1: Implement `src/engine/shaders.ts`**

Write clean, WebGL2-compatible GLSL `ShaderMaterial` builders:
- Dual-layer wet hex/square neon grid floor with subtle specular horizon sheen and reactive `uPulsePos`/`uPulseAge` radial shockwave rings.
- Swirling portal gate energy shader with jagged cyber interference bands.
- Vertex-displaced iridescent glitch plasma core shader (`uOverdrive`, `uGlitch`, `uPaletteMix`) for Room 01.
- Full-screen `WarpGlitchShader` combining crisp radial RGB chromatic split (`uWarp`), subtle jump-triggered edge aberration (`uAberration`), faint CRT scanlines (`uScanlines`), and dark vignette.

- [ ] **Step 2: Implement `src/engine/environment.ts`**

Build reusable, crisp cyberpunk props and architecture:
- Instanced distant megabuilding skyline with procedural glowing window-strip textures and blinking aviation beacons.
- `CyberRain` `THREE.LineSegments` or streaky instanced motes falling softly through the neon fog.
- Industrial portal gates with angled hazard-striped pillars, overhead neon signage plates rendered cleanly via high-DPI `HTMLCanvasElement` `CanvasTexture` (crisp monospace sector numbers + cyber bars), and pulsing energy core.
- `disposeObject3D` that safely traverses meshes/lines/points and disposes geometries, materials, and non-shared textures so room switching leaks zero GPU memory.

- [ ] **Step 3: Implement `src/engine/mascot.ts`**

Build the procedural cyber-runner (`~1.45m` tall):
- Matte dark-graphite capsule/armored body + chamfered head visor displaying a procedural high-contrast `CanvasTexture` `o w o` coral-crimson face (`idle`, `blink`, `wide` on jump/warp).
- Twin rear glowing cyan/crimson thruster nozzles that flare upward on jump/double-jump, forward lean along velocity, squash-and-stretch scale spring on jump/land, and temporary expanding cyan shockwave rings pooled cleanly for landings/steps.

- [ ] **Step 4: Run TypeScript typecheck**

Run: `npx tsc --noEmit`
Expected: PASS with zero errors.

- [ ] **Step 5: Commit**

```bash
git add src/engine/shaders.ts src/engine/environment.ts src/engine/mascot.ts
git commit -m "feat: add cyberpunk glsl shaders, environment builders, and owo cyber-mascot"
```

---

### Task 6: Modular Portal Rooms (`NexusHub` + 5 Cyberpunk Showcase Rooms)

**Files:**
- Create: `src/rooms/types.ts`
- Create: `src/rooms/NexusHubRoom.ts`
- Create: `src/rooms/AkiraOverdriveRoom.ts`
- Create: `src/rooms/KatanaTypeRoom.ts`
- Create: `src/rooms/NeuralVortexRoom.ts`
- Create: `src/rooms/CyberfixRigRoom.ts`
- Create: `src/rooms/NetrunnerSignalRoom.ts`
- Create: `src/rooms/roomRegistry.ts`

**Interfaces:**
- Consumes: `PORTFOLIO_CONFIG`, `RoomId` (`src/data/portfolio.ts`), `CircleCollider`, `AabbCollider`, `RoomBounds`, `TriggerZone` (`src/engine/collision.ts`), `PlayerState` (`src/engine/playerController.ts`), `src/engine/shaders.ts`, `src/engine/environment.ts`.
- Produces:
  - `CyberRoom` interface in `src/rooms/types.ts`:
    - `readonly id: RoomId`
    - `readonly spawn: { x: number; z: number; yaw: number }`
    - `readonly bounds: RoomBounds`
    - `readonly colliders: (CircleCollider | AabbCollider)[]`
    - `readonly portals: TriggerZone<RoomId>[]`
    - `readonly jumpPads: { x: number; z: number; radius: number; boost: number }[]`
    - `readonly inspectZone: TriggerZone<'inspect'> | null`
    - `readonly inspectCamera: { pos: [number, number, number]; target: [number, number, number] } | null`
    - `build(scene: THREE.Scene, quality: 'high' | 'eco'): void`
    - `update(dt: number, elapsed: number, player: PlayerState, quality: 'high' | 'eco'): void`
    - `setParam(key: string, value: number | boolean | string): void`
    - `getParams(): Record<string, number | boolean | string>`
    - `dispose(): void`
  - `createRoom(id: RoomId): CyberRoom` in `src/rooms/roomRegistry.ts`.

- [ ] **Step 1: Define `src/rooms/types.ts` and build `NexusHubRoom.ts` (`SECTOR 00 // NEON NEXUS`)**

Build the octagonal wet-grid plaza (`radius: 17`), central pulsing reactor core, distant skyline, overhead gantry cables, cyber-rain, 2 patrolling overhead security drones, 4 rim jump pads, and 5 glowing portal gates (`akira`, `katana`, `vortex`, `cyberfix`, `signal`) facing spawn `(0, 5.5)`.

- [ ] **Step 2: Build Rooms 01–03 (`AkiraOverdriveRoom.ts`, `KatanaTypeRoom.ts`, `NeuralVortexRoom.ts`)**

- `AkiraOverdriveRoom`: Crimson/cyan orbital containment chamber with vertex-displaced plasma core (`createAkiraCoreShaderMaterial`), 3 gyroscopic rotating neon rings, reactive floor ripple uniform updated on player steps/landings, 2 jump pads, inspect pedestal, and return gate (`nexus`). Binds `overdrive`, `glitchWarp`, `palette`.
- `KatanaTypeRoom`: Tall obsidian monolith alley lined with curved & vertical glowing procedural canvas-texture cyber billboards/ribbons, sweeping spotlights, floor tempo trigger plates that react when stepped on, inspect pedestal, and return gate (`nexus`). Binds `scrollSpeed`, `glitchFlicker`, `wireframe`.
- `NeuralVortexRoom`: Netrunner dark server-rack chamber with 3,000–6,000 (`ECO` vs `HIGH`) glowing GPU point particles flowing in an orbital/curl-noise vortex; mascot movement & jumps inject radial electromagnetic shockwaves into particle velocities, plus inspect pedestal and return gate. Binds `swarmMode`, `turbulence`.

- [ ] **Step 3: Build Rooms 04–05 (`CyberfixRigRoom.ts`, `NetrunnerSignalRoom.ts`) and `roomRegistry.ts`**

- `CyberfixRigRoom`: Underground cyber-garage bay with hazard-bordered holographic turntable, multi-part articulated cyber-visor/deck sculpture inside a scan cage (sub-parts separate cleanly along local normals with `explodeAssembly` slider), wireframe toggle, and 6 spring-reactive neon crates around the floor that bounce away with spark bursts when bumped by the mascot.
- `NetrunnerSignalRoom`: Curved hacker uplink terminal bay with animated procedural waveform CRT screens, orbiting neon capability badges (`THREE.JS`, `GLSL`, `CYBER UI`, `MOTION`, `3D SYSTEMS`), inspect terminal opening bio/contact drawer, and return gate.
- `roomRegistry.ts`: factory mapping `RoomId` -> fresh `CyberRoom` instance.

- [ ] **Step 4: Run TypeScript typecheck**

Run: `npx tsc --noEmit`
Expected: PASS with zero errors.

- [ ] **Step 5: Commit**

```bash
git add src/rooms/
git commit -m "feat: implement nexus hub and five themed cyberpunk portal rooms"
```

---

### Task 7: Root `WorldEngine` (`src/engine/worldEngine.ts`) & Preloader (`src/ui/preloader.ts`)

**Files:**
- Create: `src/engine/worldEngine.ts`
- Create: `src/ui/preloader.ts`

**Interfaces:**
- Consumes: `PORTFOLIO_CONFIG`, `RoomId`, `createRoom`, `CyberRoom`, `CyberMascot`, `PlayerController`, `CameraRig`, `RoomTransitionController`, `CyberAudioEngine`, `WarpGlitchShader`.
- Produces:
  - `QualityMode` (`'high' | 'eco'`)
  - `WorldSnapshot` (`{ roomId, nearPortal, nearInspect, inspecting, sfxEnabled, quality, showControlsHelp }`)
  - `WorldEngine` in `src/engine/worldEngine.ts`: `init()`, `setQuality(mode)`, `toggleSfx()`, `toggleControlsHelp()`, `setTouchMove(nx, nz)`, `triggerJump()`, `triggerInteract()`, `requestRoomChange(target, quickJump?)`, `openInspect()`, `closeInspect()`, `setRoomParam(key, val)`, `getRoomParams()`, `subscribe(cb)`, `dispose()`.
  - `PreloaderController` in `src/ui/preloader.ts`: starts blinking `o w o` canvas animation on `#preloader-canvas`, dissolves cleanly when `WorldEngine.init()` completes.

- [ ] **Step 1: Implement `src/ui/preloader.ts`**

Draw crisp coral-crimson `#ff2a55` glowing eyes + `w` mouth onto `#preloader-canvas` (`128x128`), running periodic natural blink + subtle micro-glitch flicker, then scale/fade `#preloader` out cleanly after a `>= 750ms` minimum beat once `WorldEngine` compiles shaders.

- [ ] **Step 2: Implement `src/engine/worldEngine.ts`**

Wire `THREE.WebGLRenderer` (`antialias: true`, `ACESFilmicToneMapping`), `EffectComposer` (`RenderPass`, `UnrealBloomPass`, `ShaderPass(WarpGlitchShader)`), `ResizeObserver`/window resize, pointer raycast onto floor plane for click-to-move and onto portals/pedestal meshes for click-to-interact, keyboard/pointer listeners, `RoomTransitionController` driving `WarpGlitchShader` `uWarp` intensity, and strict `currentRoom.dispose()` on room swap. Expose `window.__CYBER_PORTFOLIO_DEBUG__` (read-only state snapshot getter for automated browser verification without affecting visuals).

- [ ] **Step 3: Run TypeScript typecheck**

Run: `npx tsc --noEmit`
Expected: PASS with zero errors.

- [ ] **Step 4: Commit**

```bash
git add src/engine/worldEngine.ts src/ui/preloader.ts
git commit -m "feat: add world engine postprocessing pipeline and blinking owo preloader"
```

---

### Task 8: Chamfered Cyber HUD, Inspect Glass Drawer, Touch Controls & Entrypoint

**Files:**
- Create: `src/styles/main.css`
- Create: `src/ui/hud.ts`
- Create: `src/ui/drawer.ts`
- Create: `src/ui/touchControls.ts`
- Create: `src/main.ts`

**Interfaces:**
- Consumes: `PORTFOLIO_CONFIG`, `RoomMeta`, `WorldEngine`, `WorldSnapshot`, `@fontsource/space-grotesk`, `@fontsource/jetbrains-mono`.
- Produces: `HudController`, `InspectDrawer`, `TouchControls`, wired in `src/main.ts` + complete cyberpunk UI styles in `src/styles/main.css`.

- [ ] **Step 1: Implement `src/styles/main.css`**

Import bundled `@fontsource/space-grotesk` (500, 700) and `@fontsource/jetbrains-mono` (400, 600). Style `#preloader` (`#000000`, subtle CSS scanline layer), fullscreen `#webgl-mount`, angled chamfered corners (`clip-path: polygon(...)`) for `.cyber-panel`, `.sector-chip`, `.context-prompt`, `.hud-btn`, `.glass-drawer` (`rgba(6, 8, 16, 0.84)` + `backdrop-filter: blur(16px)` + crimson/cyan edge highlights), `.controls-legend` auto-dimming once active, `.copy-toast`, and responsive mobile `.touch-controls` (shown on coarse pointers / narrow viewports).

- [ ] **Step 2: Implement `src/ui/hud.ts`, `src/ui/drawer.ts`, `src/ui/touchControls.ts`, and `src/main.ts`**

- `HudController`: renders top-left identity (`GEN-02 // CYBER-LAB`), active sector badge, `00..05` quick-jump bar, top-right `SFX: ON/OFF`, `HIGH / ECO`, `?` Controls modal toggle, and bottom-center contextual `[E] JACK IN` / `[E] INSPECT EXHIBIT` button (clickable on desktop/mobile!).
- `InspectDrawer`: renders active room title, cyber index, design thesis, tool tags, live interactive sliders/toggles/selects calling `engine.setRoomParam(key, val)`, `Prev / Next Sector` buttons, `ESC / Return to World` button, and when on `signal` (`05 // NETRUNNER SIGNAL`), renders designer bio, capability pills, one-click `Copy Email` (showing neon `SIGNAL COPIED` toast), and social links.
- `TouchControls`: floating left thumbstick feeding `engine.setTouchMove(nx, nz)` + right `JUMP` (`engine.triggerJump()`) and `USE` (`engine.triggerInteract()`) buttons.
- `src/main.ts`: mounts `PreloaderController`, `WorldEngine`, `HudController`, `InspectDrawer`, `TouchControls`, awaits `engine.init()`, and reveals the live Nexus.

- [ ] **Step 3: Run full unit tests, TypeScript check & Vite production build**

Run: `npx vitest run; npx tsc --noEmit; npm run build`
Expected: All unit tests pass, zero TS errors, `dist/` builds cleanly.

- [ ] **Step 4: Commit**

```bash
git add src/styles/main.css src/ui/ src/main.ts
git commit -m "feat: add chamfered cyber hud, inspect glass drawer, touch controls, and app entry"
```

---

### Task 9: End-to-End Live WebGL Verification & Polish

**Files:**
- Modify (only if live playtest reveals visual, layout, or runtime console issues): relevant `src/` files.

- [ ] **Step 1: Run complete unit test suite + typecheck + production build**

Run: `npx vitest run; npx tsc --noEmit; npm run build`
Expected: All tests pass, clean build output in `dist/`.

- [ ] **Step 2: Launch Vite preview/dev server and run headless browser WebGL verification**

Start `npm run preview -- --port 4173 --host 127.0.0.1` as a daemon, then open `http://127.0.0.1:4173` in the browser subagent to verify:
1. Preloader renders blinking `o w o` and transitions cleanly into `SECTOR 00 // NEON NEXUS` with zero console errors or unhandled rejections.
2. Movement (`WASD` + `Space` jump), click-to-move, drag orbit, and entering/quick-jumping through **all 6 rooms** (`nexus`, `akira`, `katana`, `vortex`, `cyberfix`, `signal`) render distinctly with visible cyber skyline/architecture/centerpieces.
3. Opening the **Inspect Drawer** (`E` or clicking prompt), toggling live exhibit sliders/wireframe, copying email in `05 // NETRUNNER SIGNAL`, toggling `SFX: ON/OFF` & `HIGH / ECO`, and checking mobile viewport (`390x844`) for touch controls & drawer layout.
4. Capture and inspect screenshots across Nexus and themed rooms via `read_file` to verify visual craft and fix any clipping, bloom blow-out, or UI overlap.

- [ ] **Step 3: Stop temporary preview server, re-run full check suite after any final polish, and commit**

Run: `npx vitest run; npx tsc --noEmit; npm run build`
Expected: All tests pass and clean production bundle.
