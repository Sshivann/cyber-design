// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CyberAudioEngine } from '../src/engine/audio';
import {
  WorldEngine,
  type QualityMode,
  type RenderPipeline,
  type WorldSnapshot,
} from '../src/engine/worldEngine';

function makePointerEvent(
  type: string,
  init: {
    pointerId?: number;
    button?: number;
    clientX?: number;
    clientY?: number;
  } = {},
): Event {
  const evt = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  Object.defineProperty(evt, 'pointerId', {
    value: init.pointerId ?? 1,
    configurable: true,
  });
  return evt;
}

function createMockAudioEngine() {
  let enabled = true;
  const mock = {
    isEnabled: vi.fn(() => enabled),
    setEnabled: vi.fn((next: boolean) => {
      enabled = next;
    }),
    unlock: vi.fn(async () => {}),
    playHover: vi.fn(),
    playClick: vi.fn(),
    playStep: vi.fn(),
    playJump: vi.fn(),
    playLand: vi.fn(),
    playPortalWarp: vi.fn(),
    playJumpPad: vi.fn(),
    dispose: vi.fn(),
  };
  return mock as unknown as CyberAudioEngine & typeof mock;
}

function createMockPipelineFactory(mountEl: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      right: 1280,
      bottom: 720,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  const warpHistory: Array<{ time: number; warp: number; aberration: number }> = [];
  let currentQuality: QualityMode = 'high';
  let lastSize = { width: 1280, height: 720 };
  let capturedScene: THREE.Scene | null = null;
  let capturedCamera: THREE.PerspectiveCamera | null = null;

  const pipeline: RenderPipeline = {
    domElement: canvas,
    setQuality: vi.fn((mode: QualityMode) => {
      currentQuality = mode;
    }),
    resize: vi.fn((width: number, height: number) => {
      lastSize = { width, height };
      if (capturedCamera) {
        capturedCamera.aspect = width / height;
        capturedCamera.updateProjectionMatrix();
      }
    }),
    setWarpUniforms: vi.fn((time: number, warp: number, aberration: number) => {
      warpHistory.push({ time, warp, aberration });
    }),
    render: vi.fn(),
    getMemoryStats: vi.fn(() => ({ geometries: 12, textures: 6 })),
    dispose: vi.fn(() => {
      canvas.remove();
    }),
  };

  const createPipeline = (
    _mount: HTMLElement,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialQuality: QualityMode,
  ): RenderPipeline => {
    mountEl.appendChild(canvas);
    capturedScene = scene;
    capturedCamera = camera;
    currentQuality = initialQuality;
    return pipeline;
  };

  return {
    createPipeline,
    pipeline,
    canvas,
    warpHistory,
    getQuality: () => currentQuality,
    getLastSize: () => lastSize,
    getScene: () => capturedScene!,
    getCamera: () => capturedCamera!,
  };
}

describe('WorldEngine', () => {
  let mountEl: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });
    document.body.innerHTML = '<div id="webgl-mount"></div>';
    mountEl = document.getElementById('webgl-mount') as HTMLDivElement;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    delete window.__CYBER_PORTFOLIO_DEBUG__;
  });

  it('initializes nexus hub with camera behind mascot looking north, exposes read-only debug API, and emits snapshots', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      audio,
      createPipeline: mock.createPipeline,
    });

    const snapshots: WorldSnapshot[] = [];
    const unsubscribe = engine.subscribe((snap) => snapshots.push(snap));

    await engine.init();

    // Camera starts behind mascot (spawn z=5.5, yaw=PI -> camera at +Z > 5.5 looking north toward -Z)
    expect(mock.getCamera().position.z).toBeGreaterThan(10);
    const forward = new THREE.Vector3();
    mock.getCamera().getWorldDirection(forward);
    expect(forward.z).toBeLessThan(-0.5);

    expect(snapshots).toHaveLength(2); // initial subscribe + final init emit (no duplicate enterRoom emit)
    const initial = snapshots[snapshots.length - 1];
    expect(initial).toEqual({
      roomId: 'nexus',
      nearPortal: null,
      nearInspect: false,
      nearInspectRoom: null,
      nearKiosk: null,
      inspecting: false,
      sfxEnabled: true,
      quality: 'high',
      showControlsHelp: false,
      atmosphereMood: undefined,
      shardsCollected: undefined,
      shardsTotal: undefined,
      statusMessage: null,
    });
    expect(mock.pipeline.render).toHaveBeenCalledTimes(1);

    const debugApi = window.__CYBER_PORTFOLIO_DEBUG__;
    expect(debugApi).toBeDefined();
    expect(debugApi!.getSceneStats()).toEqual({
      roomId: 'nexus',
      rendererGeometries: 12,
      rendererTextures: 6,
    });

    // Mutating returned debug snapshot/playerState must not mutate engine state
    const debugSnap = debugApi!.getSnapshot();
    debugSnap.roomId = 'akira';
    expect(engine.getSnapshot().roomId).toBe('nexus');

    engine.setQuality('eco');
    expect(mock.getQuality()).toBe('eco');
    expect(engine.getSnapshot().quality).toBe('eco');

    engine.toggleSfx();
    expect(engine.getSnapshot().sfxEnabled).toBe(false);
    expect(audio.setEnabled).toHaveBeenCalledWith(false);

    engine.toggleControlsHelp();
    expect(engine.getSnapshot().showControlsHelp).toBe(true);

    // Window resize propagates to pipeline
    Object.defineProperty(window, 'innerWidth', { value: 960, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 540, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(mock.getLastSize()).toEqual({ width: 960, height: 540 });

    unsubscribe();
    engine.dispose();
    expect(window.__CYBER_PORTFOLIO_DEBUG__).toBeUndefined();
    expect(mock.pipeline.dispose).toHaveBeenCalledTimes(1);
    expect(audio.dispose).toHaveBeenCalledTimes(1);
  });

  it('runs 450ms portal warp transition, swaps & disposes rooms at 225ms, and clamps huge RAF dt spikes', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      audio,
      createPipeline: mock.createPipeline,
    });

    await engine.init();

    expect(engine.requestRoomChange('akira')).toBe(true);
    expect(audio.playPortalWarp).toHaveBeenCalledTimes(1);

    // Duplicate non-forced and quick-jump requests during active warp are blocked
    expect(engine.requestRoomChange('katana')).toBe(false);
    expect(engine.requestRoomChange('katana', true)).toBe(false);

    // Advance 160ms (< 225ms midpoint): still in nexus, uWarp > 0
    for (let i = 0; i < 10; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('nexus');
    const latestWarp = mock.warpHistory[mock.warpHistory.length - 1];
    expect(latestWarp.warp).toBeGreaterThan(0.4);

    // Advance past 225ms midpoint (~240ms total) -> swaps into 'akira' and disposes 'nexus'
    for (let i = 0; i < 6; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('akira');
    expect(mock.getScene().getObjectByName('Room_nexus')).toBeUndefined();
    expect(mock.getScene().getObjectByName('Room_akira')).toBeDefined();
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().z).toBeCloseTo(7.5, 2);

    // Complete 450ms warp
    for (let i = 0; i < 16; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(mock.warpHistory[mock.warpHistory.length - 1].warp).toBe(0);

    // Post-spawn 0.9s cooldown blocks normal portal change, even after a huge 5s tab-background dt spike
    // because RAF dt is clamped to <= 0.1s!
    vi.setSystemTime(Date.now() + 5000);
    await vi.advanceTimersByTimeAsync(16);
    expect(engine.requestRoomChange('nexus', false)).toBe(false);

    // Quick-jump overrides post-spawn cooldown cleanly, and no-ops when targeting current room
    expect(engine.requestRoomChange('akira', true)).toBe(false);
    expect(engine.requestRoomChange('katana', true)).toBe(true);
    for (let i = 0; i < 20; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('katana');

    engine.dispose();
  });

  it('supports inspect drawer params, Escape priority, focus guards, waypoint reticle, drag vs click, and portal auto-entry', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      initialRoom: 'akira',
      audio,
      createPipeline: mock.createPipeline,
    });

    await engine.init();

    const reticle = mock.getScene().getObjectByName('CyberWaypointReticle')!;
    expect(reticle).toBeDefined();
    expect(reticle.visible).toBe(false);

    // Open inspect & modify live room params
    engine.openInspect();
    expect(engine.getSnapshot().inspecting).toBe(true);

    engine.setRoomParam('overdrive', 2.1);
    engine.setRoomParam('palette', 'ACID-VIOLET');
    expect(engine.getRoomParams()).toEqual({
      overdrive: 2.1,
      glitchWarp: 0.35,
      palette: 'ACID-VIOLET',
    });

    // While an HTMLInputElement is focused, WASD/Space/M are ignored, while Escape still works
    const slider = document.createElement('input');
    document.body.appendChild(slider);
    slider.focus();

    slider.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
    expect(engine.getSnapshot().sfxEnabled).toBe(true);

    slider.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    expect(engine.getSnapshot().inspecting).toBe(false);

    // Open controls help then close it with Escape
    engine.toggleControlsHelp();
    expect(engine.getSnapshot().showControlsHelp).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    expect(engine.getSnapshot().showControlsHelp).toBe(false);

    // Toggle SFX via 'M' key
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
    expect(engine.getSnapshot().sfxEnabled).toBe(false);

    // Click on canvas floor (< 6px drag) places waypoint & shows reticle; KeyW clears both
    mock.canvas.dispatchEvent(
      makePointerEvent('pointerdown', {
        pointerId: 1,
        button: 0,
        clientX: 780,
        clientY: 320,
      }),
    );
    window.dispatchEvent(
      makePointerEvent('pointerup', {
        pointerId: 1,
        button: 0,
        clientX: 781,
        clientY: 321,
      }),
    );
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint).not.toBeNull();
    await vi.advanceTimersByTimeAsync(34);
    expect(reticle.visible).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint).toBeNull();
    await vi.advanceTimersByTimeAsync(34);
    expect(reticle.visible).toBe(false);

    // Window blur releases held directional keys cleanly
    window.dispatchEvent(new Event('blur'));

    // Drag >= 6px orbits camera without placing a waypoint
    const yawBeforeDrag = mock.getCamera().position.x;
    mock.canvas.dispatchEvent(
      makePointerEvent('pointerdown', {
        pointerId: 2,
        button: 0,
        clientX: 640,
        clientY: 360,
      }),
    );
    window.dispatchEvent(
      makePointerEvent('pointermove', {
        pointerId: 2,
        clientX: 720,
        clientY: 360,
      }),
    );
    window.dispatchEvent(
      makePointerEvent('pointerup', {
        pointerId: 2,
        button: 0,
        clientX: 720,
        clientY: 360,
      }),
    );
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint).toBeNull();
    await vi.advanceTimersByTimeAsync(48);
    expect(mock.getCamera().position.x).not.toBe(yawBeforeDrag);

    // Space triggers jump and emits chromatic aberration pulse
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().grounded).toBe(false);
    await vi.advanceTimersByTimeAsync(32);
    expect(mock.warpHistory[mock.warpHistory.length - 1].aberration).toBeGreaterThan(0);

    // Quick-jump to katana then back to akira to reset position & camera yaw cleanly,
    // wait out cooldown, then walk south (+Z, nz = +1 from camYaw=0) into return portal at (0, 12.2)
    expect(engine.requestRoomChange('katana', true)).toBe(true);
    for (let i = 0; i < 35; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('katana');

    expect(engine.requestRoomChange('akira', true)).toBe(true);
    for (let i = 0; i < 35; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('akira');

    // Wait out 0.9s post-spawn cooldown
    for (let i = 0; i < 65; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }

    // Walk southwest toward relocated return gate at (-6.2, 11.2) from spawn (0, 7.5)
    const rdx = -6.2 - 0;
    const rdz = 11.2 - 7.5;
    const rlen = Math.hypot(rdx, rdz);
    engine.setTouchMove(rdx / rlen, rdz / rlen);
    for (let i = 0; i < 120; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
      if (engine.getSnapshot().roomId === 'nexus') {
        break;
      }
    }
    for (let i = 0; i < 20; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('nexus');

    engine.dispose();
  });

  it('raycasts portal and inspect pedestal meshes for click-to-walk/interact and [E] triggerInteract', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      initialRoom: 'nexus',
      audio,
      createPipeline: mock.createPipeline,
    });

    await engine.init();

    // Project akira portal gate (angle = -1.08, r = 13.4 -> x = -11.82, z = -6.31) to screen coords and click it
    const akiraX = Math.sin(-1.08) * 13.4;
    const akiraZ = -Math.cos(-1.08) * 13.4;
    const cam = mock.getCamera();
    cam.updateMatrixWorld();
    const projected = new THREE.Vector3(akiraX, 1.9, akiraZ).project(cam);
    const clickX = ((projected.x + 1) * 0.5) * 1280;
    const clickY = ((1 - projected.y) * 0.5) * 720;

    mock.canvas.dispatchEvent(
      makePointerEvent('pointerdown', {
        pointerId: 5,
        button: 0,
        clientX: clickX,
        clientY: clickY,
      }),
    );
    window.dispatchEvent(
      makePointerEvent('pointerup', {
        pointerId: 5,
        button: 0,
        clientX: clickX,
        clientY: clickY,
      }),
    );

    // Waypoint should target the akira gate and mascot walks until warp triggers
    const wp = window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint;
    expect(wp).not.toBeNull();
    expect(wp!.x).toBeLessThan(-10);

    for (let i = 0; i < 200; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
      if (engine.getSnapshot().roomId === 'akira') {
        break;
      }
    }
    expect(engine.getSnapshot().roomId).toBe('akira');

    // Wait out warp + cooldown in akira, then walk near inspect pedestal at (4.2, 4.6) and press [E]
    for (let i = 0; i < 90; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }

    // Move toward pedestal at (4.2, 4.6) from spawn (0, 7.5) using touch vector
    const dx = 4.2 - 0;
    const dz = 4.6 - 7.5;
    const len = Math.hypot(dx, dz);
    engine.setTouchMove(dx / len, dz / len);
    for (let i = 0; i < 60; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
      if (engine.getSnapshot().nearInspect) {
        engine.setTouchMove(0, 0);
        break;
      }
    }
    expect(engine.getSnapshot().nearInspect).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
    expect(engine.getSnapshot().inspecting).toBe(true);

    // Close inspect, verify wheel zoom changes camera distance, then click pedestal from spawn -> auto-opens inspect
    engine.closeInspect();
    expect(engine.getSnapshot().inspecting).toBe(false);

    const camZBeforeWheel = mock.getCamera().position.z;
    mock.canvas.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 300, bubbles: true, cancelable: true }),
    );
    await vi.advanceTimersByTimeAsync(200);
    expect(mock.getCamera().position.z).toBeGreaterThan(camZBeforeWheel);

    // Dispose detaches all listeners cleanly
    engine.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
    expect(engine.getSnapshot().sfxEnabled).toBe(true);
  });

  it('prevents clicking through solid foreground props to portals behind them and supports click-to-inspect from afar', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      initialRoom: 'nexus',
      audio,
      createPipeline: mock.createPipeline,
    });

    await engine.init();

    // Click central reactor base at (0, 0.4, 0) which sits in front of katana portal (0, 1.9, -13.4)
    const cam = mock.getCamera();
    cam.updateMatrixWorld();
    const reactorProjected = new THREE.Vector3(0, 0.4, 0).project(cam);
    const rx = ((reactorProjected.x + 1) * 0.5) * 1280;
    const ry = ((1 - reactorProjected.y) * 0.5) * 720;

    mock.canvas.dispatchEvent(
      makePointerEvent('pointerdown', { pointerId: 9, button: 0, clientX: rx, clientY: ry }),
    );
    window.dispatchEvent(
      makePointerEvent('pointerup', { pointerId: 9, button: 0, clientX: rx, clientY: ry }),
    );

    // Should NOT set waypoint behind the reactor (consumes click on non-walkable prop)
    const reactorClickWp = window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint;
    expect(reactorClickWp).toBeNull();

    // Switch to akira and click the inspect pedestal beacon at (4.2, 1.72, 4.6) from spawn
    expect(engine.requestRoomChange('akira', true)).toBe(true);
    for (let i = 0; i < 35; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('akira');

    cam.updateMatrixWorld();
    const pedProjected = new THREE.Vector3(4.2, 0.68, 4.6).project(cam);
    const px = ((pedProjected.x + 1) * 0.5) * 1280;
    const py = ((1 - pedProjected.y) * 0.5) * 720;

    mock.canvas.dispatchEvent(
      makePointerEvent('pointerdown', { pointerId: 10, button: 0, clientX: px, clientY: py }),
    );
    window.dispatchEvent(
      makePointerEvent('pointerup', { pointerId: 10, button: 0, clientX: px, clientY: py }),
    );

    const wpPed = window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().waypoint;
    expect(wpPed).toEqual({ x: 4.2, z: 4.6 });
    for (let i = 0; i < 120; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
      if (engine.getSnapshot().inspecting) {
        break;
      }
    }
    expect(engine.getSnapshot().inspecting).toBe(true);
    expect(engine.getSnapshot().nearInspect).toBe(true);

    engine.dispose();
  });

  it('gates gameplay inputs while Controls Help modal is open, prioritizes Esc for Help over Inspect, and ignores modifier combos', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(mountEl);
    const engine = new WorldEngine(mountEl, {
      initialRoom: 'akira',
      audio,
      createPipeline: mock.createPipeline,
    });

    await engine.init();

    // Modifier combos should not move, jump, or interact
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', ctrlKey: true, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', metaKey: true, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', altKey: true, bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().z).toBeCloseTo(7.5, 4);
    expect(window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState().grounded).toBe(true);

    // Open InspectDrawer first, then open Controls Help on top (z-index 55 > 40)
    engine.openInspect();
    engine.toggleControlsHelp();
    expect(engine.getSnapshot().inspecting).toBe(true);
    expect(engine.getSnapshot().showControlsHelp).toBe(true);

    // First Escape closes Controls Help, leaving InspectDrawer open
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    expect(engine.getSnapshot().showControlsHelp).toBe(false);
    expect(engine.getSnapshot().inspecting).toBe(true);

    // Close InspectDrawer, then open Controls Help alone and verify all gameplay inputs are blocked
    engine.closeInspect();
    engine.toggleControlsHelp();
    const beforeState = window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState();
    const camPosBefore = mock.getCamera().position.clone();

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
    engine.triggerJump();
    engine.triggerInteract();
    mock.canvas.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 11, button: 0, clientX: 640, clientY: 360 }));
    window.dispatchEvent(makePointerEvent('pointermove', { pointerId: 11, clientX: 760, clientY: 360 }));
    window.dispatchEvent(makePointerEvent('pointerup', { pointerId: 11, button: 0, clientX: 760, clientY: 360 }));
    mock.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 250, bubbles: true, cancelable: true }));

    await vi.advanceTimersByTimeAsync(120);
    const afterState = window.__CYBER_PORTFOLIO_DEBUG__!.getPlayerState();
    expect(afterState.x).toBeCloseTo(beforeState.x, 4);
    expect(afterState.z).toBeCloseTo(beforeState.z, 4);
    expect(afterState.grounded).toBe(true);
    expect(afterState.waypoint).toBeNull();
    expect(mock.getCamera().position.x).toBeCloseTo(camPosBefore.x, 4);
    expect(mock.getCamera().position.z).toBeCloseTo(camPosBefore.z, 4);

    engine.dispose();
  });
});
