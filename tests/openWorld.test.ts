// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PORTFOLIO_CONFIG, type CyberReelKind } from '../src/data/portfolio';
import type { CyberAudioEngine } from '../src/engine/audio';
import {
  createCyberReelShaderMaterial,
  createVideoBillboard,
} from '../src/engine/billboards';
import {
  detectActiveDistrict,
  DISTRICT_LAYOUTS,
  DISTRICT_ORDER,
} from '../src/engine/cityLayout';
import { PLAYER_RADIUS, type PlayerState } from '../src/engine/playerController';
import {
  WorldEngine,
  type QualityMode,
  type RenderPipeline,
} from '../src/engine/worldEngine';
import { OpenWorldCity } from '../src/world/OpenWorldCity';

function makePlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 0,
    y: 0,
    z: 9.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI,
    grounded: true,
    jumpCount: 0,
    blinkTimer: 0,
    lastPulseX: 0,
    lastPulseZ: 0,
    lastPulseAge: 10,
    expression: 'idle',
    waypoint: null,
    ...overrides,
  };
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
    getMemoryStats: vi.fn(() => ({ geometries: 12, textures: 8 })),
    dispose: vi.fn(() => canvas.remove()),
  };

  return (
    _mount: HTMLElement,
    _scene: THREE.Scene,
    _camera: THREE.PerspectiveCamera,
    _quality: QualityMode,
  ): RenderPipeline => {
    mountEl.appendChild(canvas);
    return pipeline;
  };
}

describe('Hybrid Open-World City & Cybernetic Video Billboards', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    delete window.__CYBER_PORTFOLIO_DEBUG__;
  });

  it('defines 10 unique billboards with valid GLSL smoothstep ranges across all 5 cyber reels', () => {
    expect(PORTFOLIO_CONFIG.billboards).toHaveLength(10);
    const ids = new Set(PORTFOLIO_CONFIG.billboards.map((b) => b.id));
    expect(ids.size).toBe(10);

    const reels: CyberReelKind[] = [
      'cyber-tunnel',
      'mecha-hud',
      'neural-matrix',
      'akira-pulse',
      'audio-wave',
    ];
    for (const reel of reels) {
      const mat = createCyberReelShaderMaterial(reel, '#ff2a55', '#00f0ff', 16 / 9, 0.5);
      const matches = [
        ...mat.fragmentShader.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g),
      ];
      expect(matches.length).toBeGreaterThan(0);
      for (const m of matches) {
        expect(Number(m[1])).toBeLessThan(Number(m[2]));
      }
      mat.dispose();
    }
  });

  it('falls back cleanly to procedural reel when videoUrl fails or is missing and disposes cleanly', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const bb = createVideoBillboard({
      ...PORTFOLIO_CONFIG.billboards[0],
      videoUrl: '/videos/missing.mp4',
    });
    expect(bb.usingRealVideo()).toBe(false);
    expect(bb.screenMaterial.uniforms.uUseVideo.value).toBe(0);
    bb.update(1.25);
    expect(bb.screenMaterial.uniforms.uTime.value).toBeCloseTo(1.25, 4);
    expect(() => bb.dispose()).not.toThrow();
    expect(() => bb.dispose()).not.toThrow();
  });

  it('detects active district across the 100m x 100m open-world map', () => {
    for (const id of DISTRICT_ORDER) {
      const spec = DISTRICT_LAYOUTS[id];
      expect(detectActiveDistrict(spec.centerX, spec.centerZ)).toBe(id);
    }
    expect(detectActiveDistrict(0, 12)).toBe('nexus');
  });

  it('builds OpenWorldCity with safe district spawns, live eco<->high scaling, params, and idempotent dispose', () => {
    const city = new OpenWorldCity();
    const scene = new THREE.Scene();
    city.build(scene, 'eco');

    expect(city.inspectZones).toHaveLength(5);
    expect(city.jumpPads.length).toBeGreaterThanOrEqual(6);

    // Every district spawn stays inside bounds and clear of static colliders
    for (const id of DISTRICT_ORDER) {
      const sp = city.getDistrictSpawn(id);
      if (city.bounds.kind === 'rect') {
        expect(Math.abs(sp.x)).toBeLessThanOrEqual(city.bounds.halfWidth - PLAYER_RADIUS);
        expect(Math.abs(sp.z)).toBeLessThanOrEqual(city.bounds.halfDepth - PLAYER_RADIUS);
      }
      for (const col of city.colliders) {
        if (col.kind === 'circle') {
          expect(Math.hypot(sp.x - col.x, sp.z - col.z)).toBeGreaterThan(col.radius + PLAYER_RADIUS);
        }
      }
    }

    // All 10 video billboards mounted + CyberCityArchitecture mounted
    for (const cfg of PORTFOLIO_CONFIG.billboards) {
      expect(scene.getObjectByName(`VideoBillboard_${cfg.id}`)).toBeDefined();
    }
    const arch = scene.getObjectByName('CyberCityArchitecture');
    expect(arch).toBeDefined();
    const cyberBuildings = arch!.children.filter((c) => c.name.startsWith('CyberBuilding_'));
    expect(cyberBuildings.length).toBeGreaterThanOrEqual(16);

    // Every billboard videoUrl targets a local /videos/*.mp4 clip
    for (const cfg of PORTFOLIO_CONFIG.billboards) {
      expect(cfg.videoUrl).toMatch(/^\/videos\/[a-z0-9-]+\.mp4$/);
    }

    // Live param mutation & prototype-key rejection
    city.setDistrictParam('akira', 'overdrive', 2.1);
    city.setDistrictParam('akira', 'palette', 'toString');
    expect(city.getDistrictParams('akira').overdrive).toBe(2.1);
    expect(city.getDistrictParams('akira').palette).toBe('CRIMSON-CYAN');

    // Live rain scaling eco -> high -> eco
    const rainLines = scene
      .getObjectByName('CyberRain')!
      .children.find((c) => c instanceof THREE.LineSegments) as THREE.LineSegments;
    expect(rainLines.geometry.drawRange.count).toBe(320 * 2);
    city.update(0.016, 0.2, makePlayerState(), 'high', null);
    expect(rainLines.geometry.drawRange.count).toBe(820 * 2);
    city.update(0.016, 0.3, makePlayerState(), 'eco', null);
    expect(rainLines.geometry.drawRange.count).toBe(320 * 2);

    // Interactive props, kiosks, billboard channel hacking, atmosphere moods & Data Shards
    expect(city.getShardProgress()).toEqual({ collected: 0, total: 8 });
    expect(city.triggerKiosk('kiosk-nw')).toBe('NEON RAMEN');
    const hacked = city.cycleBillboard('bb-nexus-nw');
    expect(hacked?.videoUrl).toMatch(/^\/videos\/[a-z0-9-]+\.mp4$/);
    city.setAtmosphereMood('akira');
    expect(city.getAtmosphereMood()).toBe('akira');
    city.setAtmosphereMood('ghost');
    expect(city.getAtmosphereMood()).toBe('ghost');
    // Walk onto first shard at (0, -10.4)
    const shardRes = city.update(0.016, 0.4, makePlayerState({ x: 0, y: 0, z: -10.4 }), 'eco', null);
    expect(shardRes.collectedShardCount).toBe(1);
    expect(city.getShardProgress().collected).toBe(1);

    city.dispose();
    expect(city.getRoot().children).toHaveLength(0);
    expect(() => city.dispose()).not.toThrow();
  });

  it('WorldEngine open-world mode keeps one continuous city during fast travel and supports live district params', async () => {
    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const engine = new WorldEngine(mount, {
      mode: 'open-world',
      audio: createMockAudioEngine(),
      createPipeline: createMockPipelineFactory(mount),
    });

    await engine.init();
    expect(engine.getSnapshot().roomId).toBe('nexus');

    // Fast-travel to akira district
    expect(engine.requestRoomChange('akira', true)).toBe(true);
    for (let i = 0; i < 35; i += 1) {
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(engine.getSnapshot().roomId).toBe('akira');
    expect(engine.getPlayerPosition().x).toBeCloseTo(DISTRICT_LAYOUTS.akira.spawnX, 1);

    engine.setRoomParam('overdrive', 1.8);
    expect(engine.getRoomParams().overdrive).toBeCloseTo(1.8, 3);

    engine.dispose();
  });
});
