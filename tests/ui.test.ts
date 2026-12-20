// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PORTFOLIO_CONFIG } from '../src/data/portfolio';
import type { CyberAudioEngine } from '../src/engine/audio';
import {
  WorldEngine,
  type QualityMode,
  type RenderPipeline,
  type WorldSnapshot,
} from '../src/engine/worldEngine';
import { InspectDrawer } from '../src/ui/drawer';
import { HudController } from '../src/ui/hud';
import { TouchControls } from '../src/ui/touchControls';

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

  const pipeline: RenderPipeline = {
    domElement: canvas,
    setQuality: vi.fn(),
    resize: vi.fn(),
    setWarpUniforms: vi.fn(),
    render: vi.fn(),
    getMemoryStats: vi.fn(() => ({ geometries: 4, textures: 2 })),
    dispose: vi.fn(() => {
      canvas.remove();
    }),
  };

  const createPipeline = (
    _mount: HTMLElement,
    _scene: THREE.Scene,
    _camera: THREE.PerspectiveCamera,
    _quality: QualityMode,
  ): RenderPipeline => {
    mountEl.appendChild(canvas);
    return pipeline;
  };

  return { createPipeline, pipeline, canvas };
}

function createStubEngine(initial: Partial<WorldSnapshot> = {}) {
  let snapshot: WorldSnapshot = {
    roomId: 'nexus',
    nearPortal: null,
    nearInspect: false,
    inspecting: false,
    sfxEnabled: true,
    quality: 'high',
    showControlsHelp: false,
    ...initial,
  };
  const subscribers = new Set<(snap: WorldSnapshot) => void>();
  let roomParams: Record<string, number | boolean | string> = {};

  const engine = {
    getSnapshot: vi.fn(() => ({
      ...snapshot,
      nearPortal: snapshot.nearPortal ? { ...snapshot.nearPortal } : null,
    })),
    subscribe: vi.fn((cb: (snap: WorldSnapshot) => void) => {
      subscribers.add(cb);
      cb(engine.getSnapshot());
      return () => {
        subscribers.delete(cb);
      };
    }),
    setQuality: vi.fn((mode: QualityMode) => {
      snapshot = { ...snapshot, quality: mode };
      emit();
    }),
    toggleSfx: vi.fn(() => {
      snapshot = { ...snapshot, sfxEnabled: !snapshot.sfxEnabled };
      emit();
    }),
    toggleControlsHelp: vi.fn(() => {
      snapshot = { ...snapshot, showControlsHelp: !snapshot.showControlsHelp };
      emit();
    }),
    setTouchMove: vi.fn(),
    triggerJump: vi.fn(),
    triggerInteract: vi.fn(),
    requestRoomChange: vi.fn(() => true),
    openInspect: vi.fn(() => {
      snapshot = { ...snapshot, inspecting: true };
      emit();
    }),
    closeInspect: vi.fn(() => {
      snapshot = { ...snapshot, inspecting: false };
      emit();
    }),
    setRoomParam: vi.fn((key: string, val: number | boolean | string) => {
      roomParams[key] = val;
    }),
    getRoomParams: vi.fn(() => ({ ...roomParams })),
    emitSnapshot(patch: Partial<WorldSnapshot>) {
      snapshot = { ...snapshot, ...patch };
      emit();
    },
    setStubParams(params: Record<string, number | boolean | string>) {
      roomParams = { ...params };
    },
  };

  function emit() {
    const copy = engine.getSnapshot();
    for (const cb of subscribers) {
      cb(copy);
    }
  }

  return engine;
}

describe('Cyber UI Layer', () => {
  let webglMount: HTMLDivElement;
  let hudRoot: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    document.body.innerHTML =
      '<div id="webgl-mount"></div><div id="hud-root"></div>';
    webglMount = document.getElementById('webgl-mount') as HTMLDivElement;
    hudRoot = document.getElementById('hud-root') as HTMLDivElement;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    delete window.__CYBER_PORTFOLIO_DEBUG__;
  });

  it('HudController renders identity, quick-jump sector bar, toggles, contextual prompts, controls modal, and auto-dims legend', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(webglMount);
    const engine = new WorldEngine(webglMount, {
      initialRoom: 'nexus',
      audio,
      createPipeline: mock.createPipeline,
    });
    await engine.init();

    const hud = new HudController(engine, hudRoot);

    expect(hudRoot.textContent).toContain(PORTFOLIO_CONFIG.identity.handle);
    expect(hudRoot.textContent).toContain(PORTFOLIO_CONFIG.rooms.nexus.title);

    const chips = Array.from(
      hudRoot.querySelectorAll<HTMLButtonElement>('.sector-chip'),
    );
    expect(chips).toHaveLength(6);
    expect(chips[0].classList.contains('is-active')).toBe(true);

    // Top-right toggles
    const sfxBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="toggle-sfx"]',
    )!;
    const qualityBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="toggle-quality"]',
    )!;
    const helpBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="toggle-help"]',
    )!;

    expect(sfxBtn.textContent).toBe('SFX: ON');
    sfxBtn.click();
    expect(sfxBtn.textContent).toBe('SFX: OFF');

    expect(qualityBtn.textContent).toContain('HIGH');
    qualityBtn.click();
    expect(qualityBtn.textContent).toContain('ECO');
    expect(engine.getSnapshot().quality).toBe('eco');

    // Verify legend is initially bright before dispatching keyboard interaction
    const legend = hudRoot.querySelector('[data-role="controls-legend"]')!;
    expect(legend.classList.contains('is-dimmed')).toBe(false);

    // Controls modal opens, focuses closeBtn, traps Tab/Shift+Tab, and restores focus to helpBtn on close
    expect(hudRoot.querySelector('[data-role="controls-modal"]')).toBeNull();
    helpBtn.focus();
    helpBtn.click();
    const modal = hudRoot.querySelector('[data-role="controls-modal"]')!;
    expect(modal).not.toBeNull();
    expect(modal.textContent).toContain('[WASD / ARROWS] ROAM CITY');
    expect(modal.textContent).toContain('[SHIFT] CYBER DASH');
    expect(modal.textContent).toContain('[SPACE] JUMP / DOUBLE BOOST');
    expect(modal.textContent).toContain('[CLICK SCREEN] HACK BILLBOARD');
    expect(modal.textContent).toContain('[E / CLICK] USE KIOSK / INSPECT');
    expect(modal.textContent).toContain('[N] ATMOSPHERE MOOD');
    expect(modal.textContent).toContain('[00–05] FAST TRAVEL');

    const closeHelpBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="close-help"]',
    )!;
    expect(document.activeElement).toBe(closeHelpBtn);
    const tabEvt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    modal.dispatchEvent(tabEvt);
    expect(tabEvt.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeHelpBtn);
    const shiftTabEvt = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    modal.dispatchEvent(shiftTabEvt);
    expect(shiftTabEvt.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeHelpBtn);

    closeHelpBtn.click();
    expect(hudRoot.querySelector('[data-role="controls-modal"]')).toBeNull();
    expect(document.activeElement).toBe(helpBtn);

    // Quick-jump chip switches room cleanly after warp midpoint
    const akiraChip = hudRoot.querySelector<HTMLButtonElement>(
      '.sector-chip[data-room-id="akira"]',
    )!;
    akiraChip.click();
    for (let i = 0; i < 20; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('akira');
    expect(akiraChip.classList.contains('is-active')).toBe(true);
    expect(hudRoot.style.getPropertyValue('--room-accent')).toBe(
      PORTFOLIO_CONFIG.rooms.akira.accent,
    );

    // Keycap legend dims on activity / after idle delay
    vi.advanceTimersByTime(4600);
    expect(legend.classList.contains('is-dimmed')).toBe(true);

    hud.dispose();
    engine.dispose();
  });

  it('HudController shows clickable contextual prompt for nearPortal and nearInspect and invokes triggerInteract', () => {
    const stub = createStubEngine({ roomId: 'akira' });
    const hud = new HudController(stub as unknown as WorldEngine, hudRoot);

    expect(hudRoot.querySelector('[data-role="context-prompt"]')).toBeNull();

    stub.emitSnapshot({
      nearPortal: {
        id: 'akira',
        kind: 'akira',
        x: 0,
        z: 0,
        radius: 2,
        label: 'SECTOR 01 // AKIRA OVERDRIVE',
      },
    });
    const portalPrompt = hudRoot.querySelector<HTMLButtonElement>(
      '[data-role="context-prompt"]',
    )!;
    expect(portalPrompt.textContent).toBe(
      '[E] JACK IN // SECTOR 01 // AKIRA OVERDRIVE',
    );
    portalPrompt.click();
    expect(stub.triggerInteract).toHaveBeenCalledTimes(1);

    stub.emitSnapshot({
      nearPortal: null,
      nearInspect: true,
    });
    const inspectPrompt = hudRoot.querySelector<HTMLButtonElement>(
      '[data-role="context-prompt"]',
    )!;
    expect(inspectPrompt.textContent).toBe(
      `[E] INSPECT // ${PORTFOLIO_CONFIG.rooms.akira.title}`,
    );
    inspectPrompt.click();
    expect(stub.triggerInteract).toHaveBeenCalledTimes(2);

    hud.dispose();
  });

  it('InspectDrawer drives live room sliders/selects/toggles via setRoomParam, Prev/Next sector nav, and Close', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(webglMount);
    const engine = new WorldEngine(webglMount, {
      initialRoom: 'katana',
      audio,
      createPipeline: mock.createPipeline,
    });
    await engine.init();

    const drawer = new InspectDrawer(engine, hudRoot);
    const drawerEl = hudRoot.querySelector<HTMLElement>('[data-role="inspect-drawer"]')!;
    expect(drawerEl.classList.contains('is-open')).toBe(false);
    expect(drawerEl.getAttribute('aria-hidden')).toBe('true');
    expect(drawerEl.inert).toBe(true);
    expect(drawerEl.hasAttribute('inert')).toBe(true);

    const triggerBtn = document.createElement('button');
    document.body.appendChild(triggerBtn);
    triggerBtn.focus();

    engine.openInspect();
    expect(drawerEl.classList.contains('is-open')).toBe(true);
    expect(drawerEl.getAttribute('aria-hidden')).toBe('false');
    expect(drawerEl.inert).toBe(false);
    expect(drawerEl.hasAttribute('inert')).toBe(false);
    expect(drawerEl.textContent).toContain(PORTFOLIO_CONFIG.rooms.katana.title);
    expect(drawerEl.textContent).toContain(PORTFOLIO_CONFIG.rooms.katana.thesis);
    const initialCloseBtn = drawerEl.querySelector<HTMLButtonElement>(
      '[data-action="close-inspect"]',
    )!;
    expect(document.activeElement).toBe(initialCloseBtn);

    // Toggle controls use valid <label htmlFor="ctrl-..."> instead of nesting <div> inside <label>
    const nestedDivInLabel = drawerEl.querySelector('label > div.control-row__head');
    expect(nestedDivInLabel).toBeNull();
    const wireframeLabel = drawerEl.querySelector<HTMLLabelElement>('label[for="ctrl-wireframe"]');
    expect(wireframeLabel).not.toBeNull();

    // Range slider calls engine.setRoomParam
    const speedSlider = drawerEl.querySelector<HTMLInputElement>(
      'input[type="range"][data-param-key="scrollSpeed"]',
    )!;
    speedSlider.value = '1.6';
    speedSlider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(engine.getRoomParams().scrollSpeed).toBeCloseTo(1.6, 5);

    // Toggle checkbox calls engine.setRoomParam
    const wireframeToggle = drawerEl.querySelector<HTMLInputElement>(
      'input[type="checkbox"][data-param-key="wireframe"]',
    )!;
    expect(wireframeToggle.checked).toBe(false);
    wireframeToggle.checked = true;
    wireframeToggle.dispatchEvent(new Event('change', { bubbles: true }));
    expect(engine.getRoomParams().wireframe).toBe(true);

    // Close button calls engine.closeInspect()
    const closeBtn = drawerEl.querySelector<HTMLButtonElement>(
      '[data-action="close-inspect"]',
    )!;
    closeBtn.click();
    expect(engine.getSnapshot().inspecting).toBe(false);
    expect(drawerEl.classList.contains('is-open')).toBe(false);
    expect(drawerEl.inert).toBe(true);
    expect(document.activeElement).toBe(triggerBtn);

    // Re-open and test Next Sector quick-jump (katana -> vortex)
    engine.openInspect();
    const nextBtn = drawerEl.querySelector<HTMLButtonElement>(
      '[data-action="next-sector"]',
    )!;
    nextBtn.click();
    for (let i = 0; i < 32; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('vortex');

    // Open inspect in vortex and verify select control calls setRoomParam
    engine.openInspect();
    const swarmSelect = drawerEl.querySelector<HTMLSelectElement>(
      'select[data-param-key="swarmMode"]',
    )!;
    swarmSelect.value = 'NET BURST';
    swarmSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(engine.getRoomParams().swarmMode).toBe('NET BURST');

    // Prev Sector quick-jump returns to katana
    const prevBtn = drawerEl.querySelector<HTMLButtonElement>(
      '[data-action="prev-sector"]',
    )!;
    prevBtn.click();
    for (let i = 0; i < 32; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('katana');

    drawer.dispose();
    engine.dispose();
  });

  it('InspectDrawer renders Netrunner Signal bio, capabilities, socials, and Copy Signal toast with clipboard & fallback', async () => {
    const audio = createMockAudioEngine();
    const mock = createMockPipelineFactory(webglMount);
    const engine = new WorldEngine(webglMount, {
      initialRoom: 'signal',
      audio,
      createPipeline: mock.createPipeline,
    });
    await engine.init();

    const drawer = new InspectDrawer(engine, hudRoot);
    engine.openInspect();

    const drawerEl = hudRoot.querySelector('[data-role="inspect-drawer"]')!;
    const signalRoom = PORTFOLIO_CONFIG.rooms.signal;

    expect(drawerEl.textContent).toContain(signalRoom.bio!);
    for (const cap of signalRoom.capabilities!) {
      expect(drawerEl.textContent).toContain(cap);
    }
    expect(drawerEl.textContent).toContain(PORTFOLIO_CONFIG.contact.email);

    const socialLinks = Array.from(
      drawerEl.querySelectorAll<HTMLAnchorElement>('a.social-link'),
    );
    expect(socialLinks).toHaveLength(PORTFOLIO_CONFIG.contact.socials.length);
    for (const link of socialLinks) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
    }

    // 1) Clipboard API path
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const copyBtn = drawerEl.querySelector<HTMLButtonElement>(
      '[data-action="copy-signal"]',
    )!;
    copyBtn.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(writeText).toHaveBeenCalledWith(PORTFOLIO_CONFIG.contact.email);
    const toast = hudRoot.querySelector('[data-role="copy-toast"]')!;
    expect(toast.textContent).toBe('SIGNAL COPIED');
    expect(toast.classList.contains('is-visible')).toBe(true);

    // Toast hides after timeout
    vi.advanceTimersByTime(2300);
    expect(toast.classList.contains('is-visible')).toBe(false);

    // 2) Fallback execCommand path when clipboard.writeText rejects
    writeText.mockRejectedValueOnce(new Error('Clipboard denied'));
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      value: execCommand,
      configurable: true,
    });

    copyBtn.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(toast.textContent).toBe('SIGNAL COPIED');
    expect(toast.classList.contains('is-visible')).toBe(true);

    drawer.dispose();
    engine.dispose();
  });

  it('TouchControls maps upward thumbstick drag to negative nz (forward), resets on release, and fires Jump/Use once', () => {
    const stub = createStubEngine();
    const touch = new TouchControls(stub as unknown as WorldEngine, hudRoot);

    const stickEl = hudRoot.querySelector<HTMLDivElement>(
      '[data-role="touch-stick"]',
    )!;
    stickEl.getBoundingClientRect = () =>
      ({
        left: 20,
        top: 700,
        width: 112,
        height: 112,
        right: 132,
        bottom: 812,
        x: 20,
        y: 700,
        toJSON: () => ({}),
      }) as DOMRect;

    // Center is (76, 756), maxRadius is 112 * 0.42 = 47.04
    stickEl.dispatchEvent(
      makePointerEvent('pointerdown', {
        pointerId: 7,
        button: 0,
        clientX: 76,
        clientY: 756,
      }),
    );
    window.dispatchEvent(
      makePointerEvent('pointermove', {
        pointerId: 7,
        clientX: 76,
        clientY: 660, // strongly upward -> dy < 0 -> nz = -1
      }),
    );

    const calls = stub.setTouchMove.mock.calls;
    const latest = calls[calls.length - 1];
    expect(latest[0]).toBeCloseTo(0, 4);
    expect(latest[1]).toBe(-1);

    window.dispatchEvent(
      makePointerEvent('pointerup', {
        pointerId: 7,
        button: 0,
        clientX: 76,
        clientY: 660,
      }),
    );
    const resetCall = calls[calls.length - 1];
    expect(resetCall).toEqual([0, 0]);

    // Jump & Use buttons fire once on pointerdown + synthetic click, and once on direct click
    const jumpBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="touch-jump"]',
    )!;
    const useBtn = hudRoot.querySelector<HTMLButtonElement>(
      '[data-action="touch-use"]',
    )!;

    // Right-click on touch action button is ignored
    jumpBtn.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 12, button: 2 }));
    expect(stub.triggerJump).toHaveBeenCalledTimes(0);

    // Primary pointerdown + mouse click (detail: 1) fires once
    jumpBtn.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 8, button: 0 }));
    jumpBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(stub.triggerJump).toHaveBeenCalledTimes(1);

    // Drag-off (pointerleave + window pointerup) clears handled flag, and keyboard click (detail: 0) still fires
    jumpBtn.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 9, button: 0 }));
    jumpBtn.dispatchEvent(makePointerEvent('pointerleave', { pointerId: 9 }));
    window.dispatchEvent(makePointerEvent('pointerup', { pointerId: 9, button: 0 }));
    jumpBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    expect(stub.triggerJump).toHaveBeenCalledTimes(3);

    useBtn.click();
    expect(stub.triggerInteract).toHaveBeenCalledTimes(1);

    // Suppression during inspect drawer open
    stub.emitSnapshot({ inspecting: true });
    const touchRoot = hudRoot.querySelector('[data-role="touch-controls"]')!;
    expect(touchRoot.classList.contains('is-suppressed')).toBe(true);
    expect(touchRoot.getAttribute('aria-hidden')).toBe('true');

    touch.dispose();
  });
});
