import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import {
  createCyberCityArchitecture,
  type CyberArchitectureHandle,
} from './cyberArchitecture';
import {
  createCyberStreetProps,
  type StreetKioskZone,
  type StreetPropsHandle,
} from './streetProps';
import { createVideoBillboard, type VideoBillboardHandle } from '../engine/billboards';
import { DISTRICT_LAYOUTS, OPEN_WORLD_BOUNDS } from '../engine/cityLayout';
import type {
  AabbCollider,
  CircleCollider,
  RoomBounds,
  TriggerZone,
} from '../engine/collision';
import {
  createCanvasTexture,
  createCyberRain,
  createHazardTrim,
  createInspectPedestal,
  createJumpPad,
  createMegacitySkyline,
  createSeededRandom,
  disposeObject3D,
  type CyberRainHandle,
  type InspectPedestalHandle,
  type JumpPadHandle,
  type SkylineHandle,
} from '../engine/environment';
import type { JumpPad, PlayerState } from '../engine/playerController';
import {
  createAkiraCoreShaderMaterial,
  createNeonGridFloorMaterial,
} from '../engine/shaders';
import type {
  InspectCameraPose,
  QualityMode,
  RoomParamValue,
} from '../rooms/types';

const RAIN_HIGH_COUNT = 820;
const RAIN_ECO_COUNT = 320;
const VORTEX_HIGH_COUNT = 5200;
const VORTEX_ECO_COUNT = 2600;

const AKIRA_PALETTES: Record<string, { primary: string; secondary: string; mix: number }> = {
  'CRIMSON-CYAN': { primary: '#ff2a55', secondary: '#00f0ff', mix: 0.0 },
  'SOLAR-AMBER': { primary: '#fcee0a', secondary: '#ff4d2e', mix: 0.48 },
  'ACID-VIOLET': { primary: '#10f5c4', secondary: '#a855f7', mix: 0.85 },
};

interface StreetArchHandle {
  group: THREE.Group;
  neonMat: THREE.MeshStandardMaterial;
}

interface ExplodePart {
  mesh: THREE.Mesh;
  base: THREE.Vector3;
  offset: THREE.Vector3;
}

interface SpringCrate {
  group: THREE.Group;
  anchorX: number;
  anchorZ: number;
  vx: number;
  vz: number;
  radius: number;
}

export type AtmosphereMood = 'noir' | 'akira' | 'ghost';

const ATMOSPHERE_PRESETS: Record<
  AtmosphereMood,
  {
    bg: string;
    fogDensity: number;
    hemiSky: string;
    hemiGround: string;
    keyColor: string;
    rimColor: string;
    floorPrimary: string;
    floorSecondary: string;
    floorWarm: string;
  }
> = {
  noir: {
    bg: '#080c12',
    fogDensity: 0.0112,
    hemiSky: '#4e6782',
    hemiGround: '#1b110d',
    keyColor: '#9fc5e8',
    rimColor: '#ff7b3b',
    floorPrimary: '#ff2b4a',
    floorSecondary: '#2ee6ff',
    floorWarm: '#ff9c42',
  },
  akira: {
    bg: '#0e0709',
    fogDensity: 0.0118,
    hemiSky: '#7d3b46',
    hemiGround: '#1c0c08',
    keyColor: '#ff9e78',
    rimColor: '#ff2a55',
    floorPrimary: '#ff2a55',
    floorSecondary: '#ff9c42',
    floorWarm: '#fcee0a',
  },
  ghost: {
    bg: '#050c0f',
    fogDensity: 0.0112,
    hemiSky: '#3b6d75',
    hemiGround: '#0a1414',
    keyColor: '#95f0e0',
    rimColor: '#3be8b0',
    floorPrimary: '#10f5c4',
    floorSecondary: '#2ee6ff',
    floorWarm: '#9be7ff',
  },
};

interface DroneHandle {
  group: THREE.Group;
  cone: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  accent: string;
  orbitA: number;
  orbitB: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface KatanaTicker {
  mesh: THREE.Mesh;
  tex: THREE.Texture;
  dir: number;
  baseOpacity: number;
}

interface SignalMonitor {
  group: THREE.Group;
  waveLine: THREE.Line;
  wavePositions: Float32Array;
  eqBars: THREE.Mesh[];
  phase: number;
}

function createArchBannerTexture(code: string, title: string, accent: string): THREE.Texture {
  return createCanvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 12, h);
    ctx.fillRect(w - 12, 0, 12, h);
    ctx.fillRect(0, h - 4, w, 4);

    ctx.fillStyle = accent;
    ctx.font = '700 30px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, 26, h / 2);

    ctx.fillStyle = '#f4f6ff';
    ctx.font = '700 28px "Space Grotesk", sans-serif';
    ctx.fillText(title, 92, h / 2, w - 120);
  });
}

function createKatanaBannerTexture(
  primaryLine: string,
  subLine: string,
  accent: string,
  secondary: string,
  horizontal = false,
): THREE.Texture {
  const width = horizontal ? 1024 : 256;
  const height = horizontal ? 192 : 768;
  return createCanvasTexture(
    width,
    height,
    (ctx, w, h) => {
      ctx.fillStyle = '#060812';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, 8);
      ctx.fillRect(0, h - 8, w, 8);

      if (horizontal) {
        ctx.fillStyle = accent;
        ctx.font = '700 66px "Space Grotesk", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(primaryLine, 28, h * 0.44, w - 56);
        ctx.fillStyle = secondary;
        ctx.font = '600 28px "JetBrains Mono", monospace';
        ctx.fillText(subLine, 30, h * 0.78, w - 60);
      } else {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = '#f4f6ff';
        ctx.font = '700 54px "Space Grotesk", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(primaryLine, 0, -24, h - 60);
        ctx.fillStyle = accent;
        ctx.font = '600 26px "JetBrains Mono", monospace';
        ctx.fillText(subLine, 0, 34, h - 60);
        ctx.restore();
      }
    },
    { repeatX: 1, repeatY: 1 },
  );
}

function createCrtScreenTexture(title: string, subtitle: string, accent: string): THREE.Texture {
  return createCanvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(20, 18, w - 40, 26);

    ctx.fillStyle = '#05070e';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 30, 32, w - 64);

    ctx.fillStyle = '#cbd5f5';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, 28, 76, w - 56);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 108, w - 48, 148);
  });
}

function createBadgeTexture(label: string, accent: string): THREE.Texture {
  return createCanvasTexture(320, 96, (ctx, w, h) => {
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#f4f6ff';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2, w - 32);
  });
}

/**
 * Seamless 100m x 100m cyberpunk open-world city uniting all 6 districts
 * (`00`–`05`) with connecting neon boulevards, walk-through arches, 10 giant
 * hybrid cybernetic video billboards, jump pads, drones, and live exhibits.
 */
export class OpenWorldCity {
  public readonly bounds: RoomBounds = OPEN_WORLD_BOUNDS;
  public readonly colliders: (CircleCollider | AabbCollider)[] = [];
  public readonly jumpPads: JumpPad[] = [];
  public readonly inspectZones: TriggerZone<RoomId>[] = [];
  public readonly spawn = {
    x: DISTRICT_LAYOUTS.nexus.spawnX,
    z: DISTRICT_LAYOUTS.nexus.spawnZ,
    yaw: DISTRICT_LAYOUTS.nexus.spawnYaw,
  };

  private readonly root = new THREE.Group();
  private scene: THREE.Scene | null = null;
  private prevBackground: THREE.Color | THREE.Texture | THREE.CubeTexture | null = null;
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null;
  private built = false;

  private floorMat: THREE.ShaderMaterial | null = null;
  private skyline: SkylineHandle | null = null;
  private architecture: CyberArchitectureHandle | null = null;
  private streetProps: StreetPropsHandle | null = null;
  private rain: CyberRainHandle | null = null;
  private billboards: VideoBillboardHandle[] = [];
  private billboardById = new Map<string, VideoBillboardHandle>();
  private mood: AtmosphereMood = 'noir';
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private overdriveActive = false;
  private overdriveTimer = 0;
  private jumpPadHandles: JumpPadHandle[] = [];
  private pedestals = new Map<RoomId, InspectPedestalHandle>();
  private arches: StreetArchHandle[] = [];
  private drones: DroneHandle[] = [];
  private nexusRings: THREE.Mesh[] = [];
  private nexusCore: THREE.Mesh | null = null;

  // Akira district state
  private akiraCoreMat: THREE.ShaderMaterial | null = null;
  private akiraCore: THREE.Mesh | null = null;
  private akiraRings: THREE.Mesh[] = [];
  private akiraParams: { overdrive: number; glitchWarp: number; palette: string } = {
    overdrive: 1.0,
    glitchWarp: 0.35,
    palette: 'CRIMSON-CYAN',
  };

  // Katana district state
  private katanaTickers: KatanaTicker[] = [];
  private katanaWireMeshes: THREE.Mesh[] = [];
  private katanaSpotlights: THREE.Mesh[] = [];
  private katanaParams: { scrollSpeed: number; glitchFlicker: boolean; wireframe: boolean } = {
    scrollSpeed: 0.8,
    glitchFlicker: true,
    wireframe: false,
  };

  // Vortex district state
  private vortexPoints: THREE.Points | null = null;
  private vortexBasePos: Float32Array | null = null;
  private vortexPos: Float32Array | null = null;
  private vortexVel: Float32Array | null = null;
  private vortexCore: THREE.Mesh | null = null;
  private vortexLastPulseAge = Infinity;
  private vortexLastPulseX = NaN;
  private vortexLastPulseZ = NaN;
  private vortexParams: { swarmMode: string; turbulence: number } = {
    swarmMode: 'ORBITAL',
    turbulence: 0.75,
  };

  // Cyberfix district state
  private cyberfixRigPivot: THREE.Group | null = null;
  private cyberfixParts: ExplodePart[] = [];
  private cyberfixWireMeshes: THREE.Mesh[] = [];
  private cyberfixCrates: SpringCrate[] = [];
  private cyberfixExplodeCurrent = 0;
  private cyberfixParams: { explodeAssembly: number; wireframe: boolean } = {
    explodeAssembly: 0,
    wireframe: false,
  };

  // Signal district state
  private signalMonitors: SignalMonitor[] = [];
  private signalBadges: { mesh: THREE.Object3D; angle: number; baseY: number }[] = [];

  public getDistrictSpawn(id: RoomId): { x: number; z: number; yaw: number } {
    const spec = DISTRICT_LAYOUTS[id];
    return { x: spec.spawnX, z: spec.spawnZ, yaw: spec.spawnYaw };
  }

  public getInspectCamera(id: RoomId): InspectCameraPose | null {
    return DISTRICT_LAYOUTS[id].inspectCamera ?? null;
  }

  public getDistrictParams(id: RoomId): Record<string, RoomParamValue> {
    if (id === 'akira') return { ...this.akiraParams };
    if (id === 'katana') return { ...this.katanaParams };
    if (id === 'vortex') return { ...this.vortexParams };
    if (id === 'cyberfix') return { ...this.cyberfixParams };
    return {};
  }

  public setDistrictParam(id: RoomId, key: string, value: RoomParamValue): void {
    if (id === 'akira') {
      if (key === 'overdrive' && typeof value === 'number' && Number.isFinite(value)) {
        this.akiraParams.overdrive = Math.max(0.2, Math.min(2.5, value));
      } else if (key === 'glitchWarp' && typeof value === 'number' && Number.isFinite(value)) {
        this.akiraParams.glitchWarp = Math.max(0, Math.min(1.5, value));
      } else if (
        key === 'palette' &&
        typeof value === 'string' &&
        Object.prototype.hasOwnProperty.call(AKIRA_PALETTES, value)
      ) {
        this.akiraParams.palette = value;
      }
      this.applyAkiraParams();
    } else if (id === 'katana') {
      if (key === 'scrollSpeed' && typeof value === 'number' && Number.isFinite(value)) {
        this.katanaParams.scrollSpeed = Math.max(-2, Math.min(2, value));
      } else if (key === 'glitchFlicker' && typeof value === 'boolean') {
        this.katanaParams.glitchFlicker = value;
      } else if (key === 'wireframe' && typeof value === 'boolean') {
        this.katanaParams.wireframe = value;
        for (const m of this.katanaWireMeshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.wireframe = value;
        }
      }
    } else if (id === 'vortex') {
      if (key === 'swarmMode' && (value === 'ORBITAL' || value === 'NET BURST')) {
        this.vortexParams.swarmMode = value;
      } else if (key === 'turbulence' && typeof value === 'number' && Number.isFinite(value)) {
        this.vortexParams.turbulence = Math.max(0.1, Math.min(2.0, value));
      }
    } else if (id === 'cyberfix') {
      if (key === 'explodeAssembly' && typeof value === 'number' && Number.isFinite(value)) {
        this.cyberfixParams.explodeAssembly = Math.max(0, Math.min(1, value));
      } else if (key === 'wireframe' && typeof value === 'boolean') {
        this.cyberfixParams.wireframe = value;
        for (const m of this.cyberfixWireMeshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.wireframe = value;
        }
      }
    }
  }

  public getRoot(): THREE.Group {
    return this.root;
  }

  public getKioskZones(): StreetKioskZone[] {
    return this.streetProps?.kioskZones ?? [];
  }

  public getShardProgress(): { collected: number; total: number } {
    return {
      collected: this.streetProps?.getCollectedCount() ?? 0,
      total: this.streetProps?.shardTotal ?? 0,
    };
  }

  public getAtmosphereMood(): AtmosphereMood {
    return this.mood;
  }

  public setAtmosphereMood(mood: AtmosphereMood): void {
    this.mood = mood;
    const p = ATMOSPHERE_PRESETS[mood];
    if (this.scene) {
      this.scene.background = new THREE.Color(p.bg);
      this.scene.fog = new THREE.FogExp2(p.bg, p.fogDensity);
    }
    if (this.hemiLight) {
      this.hemiLight.color.set(p.hemiSky);
      this.hemiLight.groundColor.set(p.hemiGround);
    }
    if (this.keyLight) {
      this.keyLight.color.set(p.keyColor);
    }
    if (this.rimLight) {
      this.rimLight.color.set(p.rimColor);
    }
    if (this.floorMat) {
      this.floorMat.uniforms.uPrimary.value.set(p.floorPrimary);
      this.floorMat.uniforms.uSecondary.value.set(p.floorSecondary);
      this.floorMat.uniforms.uWarmAccent.value.set(p.floorWarm);
    }
  }

  public cycleBillboard(billboardId: string): { label: string; videoUrl: string } | null {
    const handle = this.billboardById.get(billboardId);
    if (!handle) {
      return null;
    }
    return handle.cycleChannel();
  }

  public triggerKiosk(id: string): string | null {
    return this.streetProps?.triggerKiosk(id) ?? null;
  }

  public triggerSteamNear(x: number, z: number): boolean {
    return this.streetProps?.triggerSteamNear(x, z) ?? false;
  }

  public build(scene: THREE.Scene, quality: QualityMode): void {
    if (this.built) {
      return;
    }
    this.built = true;
    this.scene = scene;
    this.prevBackground = scene.background;
    this.prevFog = scene.fog;

    const p = ATMOSPHERE_PRESETS[this.mood];
    scene.background = new THREE.Color(p.bg);
    scene.fog = new THREE.FogExp2(p.bg, p.fogDensity);

    this.root.name = 'OpenWorldCyberCity';
    this.colliders.length = 0;
    this.jumpPads.length = 0;
    this.inspectZones.length = 0;

    this.buildLighting();
    this.buildFloorAndRoads();
    this.buildPerimeterAndSkyline(quality);
    this.buildDistrictArches();
    this.buildVideoBillboards();
    this.buildNexusPlaza();
    this.buildAkiraDistrict();
    this.buildKatanaDistrict();
    this.buildVortexDistrict(quality);
    this.buildCyberfixDistrict();
    this.buildSignalDistrict();
    this.buildStreetPropsAndLamps();

    this.streetProps = createCyberStreetProps();
    this.root.add(this.streetProps.group);
    this.colliders.push(...this.streetProps.colliders);

    scene.add(this.root);
  }

  public update(
    dt: number,
    elapsed: number,
    player: PlayerState,
    quality: QualityMode,
    nearInspectRoom: RoomId | null,
    dashing = false,
  ): {
    collectedShardCount: number | null;
    bumpedProp: boolean;
    steamTriggered: boolean;
    overdriveUnlocked: boolean;
  } {
    if (!this.built) {
      return {
        collectedShardCount: null,
        bumpedProp: false,
        steamTriggered: false,
        overdriveUnlocked: false,
      };
    }
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    if (this.floorMat) {
      this.floorMat.uniforms.uTime.value = elapsed;
      this.floorMat.uniforms.uPulsePos.value.set(player.lastPulseX, player.lastPulseZ);
      this.floorMat.uniforms.uPulseAge.value = player.lastPulseAge;
    }

    this.skyline?.update(elapsed);
    this.architecture?.update(elapsed);

    if (this.rain) {
      const targetRain = quality === 'eco' ? RAIN_ECO_COUNT : RAIN_HIGH_COUNT;
      this.rain.lines.geometry.setDrawRange(0, targetRain * 2);
      this.rain.update(safeDt);
    }

    for (const bb of this.billboards) {
      bb.update(elapsed);
    }

    for (const pad of this.jumpPadHandles) {
      pad.update(safeDt, elapsed);
    }

    for (const [id, ped] of this.pedestals) {
      ped.update(safeDt, elapsed, nearInspectRoom === id ? 1 : 0);
    }

    const propEvents = this.streetProps
      ? this.streetProps.update(
          safeDt,
          elapsed,
          player.x,
          player.y,
          player.z,
          player.vx,
          player.vz,
          dashing,
        )
      : { collectedShardCount: null, bumpedProp: false, steamTriggered: false };

    let overdriveUnlocked = false;
    if (
      propEvents.collectedShardCount !== null &&
      this.streetProps &&
      propEvents.collectedShardCount >= this.streetProps.shardTotal &&
      !this.overdriveActive
    ) {
      this.overdriveActive = true;
      this.overdriveTimer = 10.0;
      overdriveUnlocked = true;
    }
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - safeDt);
    }

    // Subtle breathing on arches (surges during city overdrive)
    const archSurge = this.overdriveTimer > 0 ? 0.85 * Math.sin(elapsed * 8) : 0;
    for (let i = 0; i < this.arches.length; i += 1) {
      this.arches[i].neonMat.emissiveIntensity =
        0.95 + 0.22 * Math.sin(elapsed * 2.0 + i * 1.1) + archSurge;
    }

    this.updateNexus(elapsed, player.x, player.z);
    this.updateAkira(elapsed);
    this.updateKatana(safeDt, elapsed);
    this.updateVortex(safeDt, elapsed, player, quality);
    this.updateCyberfix(safeDt, elapsed, player);
    this.updateSignal(elapsed);

    return { ...propEvents, overdriveUnlocked };
  }

  public dispose(): void {
    if (!this.built) {
      return;
    }
    this.built = false;

    for (const bb of this.billboards) {
      bb.dispose();
    }
    this.billboards = [];
    this.billboardById.clear();

    disposeObject3D(this.root);
    this.root.clear();

    if (this.scene) {
      this.scene.background = this.prevBackground;
      this.scene.fog = this.prevFog;
      this.scene = null;
    }

    this.prevBackground = null;
    this.prevFog = null;
    this.floorMat = null;
    this.skyline = null;
    this.architecture = null;
    this.streetProps = null;
    this.hemiLight = null;
    this.keyLight = null;
    this.rimLight = null;
    this.overdriveActive = false;
    this.overdriveTimer = 0;
    this.rain = null;
    this.jumpPadHandles = [];
    this.pedestals.clear();
    this.arches = [];
    this.drones = [];
    this.nexusRings = [];
    this.nexusCore = null;
    this.akiraCoreMat = null;
    this.akiraCore = null;
    this.akiraRings = [];
    this.katanaTickers = [];
    this.katanaWireMeshes = [];
    this.katanaSpotlights = [];
    this.vortexPoints = null;
    this.vortexBasePos = null;
    this.vortexPos = null;
    this.vortexVel = null;
    this.vortexCore = null;
    this.cyberfixRigPivot = null;
    this.cyberfixParts = [];
    this.cyberfixWireMeshes = [];
    this.cyberfixCrates = [];
    this.signalMonitors = [];
    this.signalBadges = [];
    this.colliders.length = 0;
    this.jumpPads.length = 0;
    this.inspectZones.length = 0;
  }

  private buildLighting(): void {
    const p = ATMOSPHERE_PRESETS[this.mood];
    this.hemiLight = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, 0.92);
    this.root.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(p.keyColor, 1.05);
    this.keyLight.position.set(18, 42, 26);
    this.root.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(p.rimColor, 0.85);
    this.rimLight.position.set(-28, 22, -32);
    this.root.add(this.rimLight);

    // Grounded district bounce pools (warm sodium + targeted district hues)
    const fills: Array<[number, number, number, string, number, number]> = [
      [0, 5.5, 0, '#ff9c42', 1.8, 24],
      [-34, 5.5, 0, '#ff2b4a', 2.4, 24],
      [0, 6.5, -34, '#2ee6ff', 2.2, 24],
      [34, 5.5, 0, '#a855f7', 2.4, 24],
      [-26, 5.2, 30, '#10f5c4', 2.1, 22],
      [26, 5.2, 30, '#ff7b54', 2.2, 22],
    ];
    for (const [x, y, z, color, intensity, distance] of fills) {
      const pt = new THREE.PointLight(color, intensity, distance, 1.6);
      pt.position.set(x, y, z);
      this.root.add(pt);
    }
  }

  private buildFloorAndRoads(): void {
    const p = ATMOSPHERE_PRESETS[this.mood];
    this.floorMat = createNeonGridFloorMaterial(p.floorPrimary, p.floorSecondary);
    this.floorMat.uniforms.uWarmAccent.value.set(p.floorWarm);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(148, 148), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.name = 'OpenWorldFloor';
    floor.userData.walkableFloor = true;
    this.root.add(floor);

    // Rain-slicked Tokyo asphalt avenues with subtle painted lane dashes & curb reflectors
    const avenues: Array<{
      x1: number;
      z1: number;
      x2: number;
      z2: number;
      width: number;
      accent: string;
    }> = [
      { x1: 0, z1: -6, x2: 0, z2: -28, width: 7.4, accent: '#ff9c42' },
      { x1: -6, z1: 0, x2: -28, z2: 0, width: 7.4, accent: '#ff3b5c' },
      { x1: 6, z1: 0, x2: 28, z2: 0, width: 7.4, accent: '#2ee6ff' },
      { x1: -4.2, z1: 5.0, x2: -21.5, z2: 25.0, width: 6.4, accent: '#ff9c42' },
      { x1: 4.2, z1: 5.0, x2: 21.5, z2: 25.0, width: 6.4, accent: '#ff9c42' },
    ];

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: '#0b0e14',
      roughness: 0.28,
      metalness: 0.32,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const lanePaintMat = new THREE.MeshBasicMaterial({
      color: '#cfd6de',
      transparent: true,
      opacity: 0.42,
    });
    const curbSteelMat = new THREE.MeshStandardMaterial({
      color: '#1b2029',
      roughness: 0.72,
      metalness: 0.25,
    });

    for (const ave of avenues) {
      const dx = ave.x2 - ave.x1;
      const dz = ave.z2 - ave.z1;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const midX = (ave.x1 + ave.x2) * 0.5;
      const midZ = (ave.z1 + ave.z2) * 0.5;

      const roadGroup = new THREE.Group();
      roadGroup.position.set(midX, 0.01, midZ);
      roadGroup.rotation.y = yaw;

      const deck = new THREE.Mesh(new THREE.PlaneGeometry(ave.width, len), asphaltMat);
      deck.rotation.x = -Math.PI / 2;
      deck.userData.walkableFloor = true;
      roadGroup.add(deck);

      // Subtle concrete shoulder curbs + spaced cat's-eye reflector studs
      const studMat = new THREE.MeshBasicMaterial({
        color: ave.accent,
        transparent: true,
        opacity: 0.78,
      });
      const studCount = Math.max(4, Math.floor(len / 4.2));
      for (const sx of [-1, 1] as const) {
        const curb = new THREE.Mesh(new THREE.PlaneGeometry(0.28, len), curbSteelMat);
        curb.rotation.x = -Math.PI / 2;
        curb.position.set(sx * (ave.width * 0.5 - 0.14), 0.006, 0);
        curb.userData.walkableFloor = true;
        roadGroup.add(curb);

        for (let i = 0; i < studCount; i += 1) {
          const t = (i + 0.5) / studCount - 0.5;
          const stud = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.34), studMat);
          stud.rotation.x = -Math.PI / 2;
          stud.position.set(sx * (ave.width * 0.5 - 0.24), 0.011, t * len);
          stud.userData.walkableFloor = true;
          roadGroup.add(stud);
        }
      }

      // Worn painted white dashed center divider
      const dashCount = Math.max(3, Math.floor(len / 3.4));
      for (let i = 0; i < dashCount; i += 1) {
        const t = (i + 0.5) / dashCount - 0.5;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.3), lanePaintMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(0, 0.009, t * len);
        dash.userData.walkableFloor = true;
        roadGroup.add(dash);
      }

      this.root.add(roadGroup);
    }

    // Recessed brushed-steel plaza ring with slim amber inset (no loud neon ring)
    const plazaRing = new THREE.Mesh(
      new THREE.RingGeometry(11.35, 11.7, 56),
      new THREE.MeshStandardMaterial({
        color: '#20262f',
        roughness: 0.45,
        metalness: 0.72,
      }),
    );
    plazaRing.rotation.x = -Math.PI / 2;
    plazaRing.position.y = 0.014;
    plazaRing.userData.walkableFloor = true;
    this.root.add(plazaRing);

    const plazaInset = new THREE.Mesh(
      new THREE.RingGeometry(11.49, 11.55, 56),
      new THREE.MeshBasicMaterial({
        color: '#ff9c42',
        transparent: true,
        opacity: 0.42,
      }),
    );
    plazaInset.rotation.x = -Math.PI / 2;
    plazaInset.position.y = 0.018;
    plazaInset.userData.walkableFloor = true;
    this.root.add(plazaInset);
  }

  private buildPerimeterAndSkyline(quality: QualityMode): void {
    this.skyline = createMegacitySkyline('#ff2a55', '#00f0ff', {
      buildingCount: 84,
      minRadius: 72,
      maxRadius: 124,
    });
    this.root.add(this.skyline.group);

    this.architecture = createCyberCityArchitecture();
    this.root.add(this.architecture.group);

    this.rain = createCyberRain(RAIN_HIGH_COUNT, 56);
    const activeCount = quality === 'eco' ? RAIN_ECO_COUNT : RAIN_HIGH_COUNT;
    this.rain.lines.geometry.setDrawRange(0, activeCount * 2);
    this.root.add(this.rain.group);

    // Subtle glowing city perimeter barricade rails marking ±50m bounds
    const railMat = new THREE.MeshStandardMaterial({
      color: '#111626',
      emissive: '#ff2a55',
      emissiveIntensity: 0.4,
      roughness: 0.4,
      metalness: 0.7,
    });
    const wallSpan = 100.8;
    for (const side of [-1, 1] as const) {
      const hBar = new THREE.Mesh(new THREE.BoxGeometry(wallSpan, 0.65, 0.45), railMat);
      hBar.position.set(0, 0.325, side * 50.4);
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, wallSpan), railMat);
      vBar.position.set(side * 50.4, 0.325, 0);
      this.root.add(hBar, vBar);
    }
  }

  private buildDistrictArches(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#0f1321',
      roughness: 0.42,
      metalness: 0.75,
    });

    for (const id of ['akira', 'katana', 'vortex', 'cyberfix', 'signal'] as const) {
      const spec = DISTRICT_LAYOUTS[id];
      const meta = PORTFOLIO_CONFIG.rooms[id];
      if (spec.archX === undefined || spec.archZ === undefined) {
        continue;
      }

      const arch = new THREE.Group();
      arch.name = `DistrictArch_${id}`;
      arch.position.set(spec.archX, 0, spec.archZ);
      arch.rotation.y = spec.archRotationY ?? 0;

      const neonMat = new THREE.MeshStandardMaterial({
        color: meta.accent,
        emissive: meta.accent,
        emissiveIntensity: 1.4,
        roughness: 0.25,
        metalness: 0.2,
      });

      const pillarHalfSpan = 4.2;
      const height = 5.4;

      for (const sx of [-1, 1] as const) {
        const px = sx * pillarHalfSpan;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, height, 0.72), steelMat);
        pillar.position.set(px, height * 0.5, 0);
        arch.add(pillar);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, height - 0.6, 0.14), neonMat);
        strip.position.set(px - sx * 0.34, height * 0.5, 0.32);
        arch.add(strip);

        // World-space circle collider for each arch pillar
        const rot = spec.archRotationY ?? 0;
        const wx = spec.archX + px * Math.cos(rot);
        const wz = spec.archZ - px * Math.sin(rot);
        this.colliders.push({ kind: 'circle', x: wx, z: wz, radius: 0.55 });
      }

      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(pillarHalfSpan * 2 + 1.0, 0.72, 0.85),
        steelMat,
      );
      lintel.position.set(0, height + 0.1, 0);
      arch.add(lintel);

      const bannerTex = createArchBannerTexture(
        meta.index,
        meta.title.replace(/^\d+\s*\/\/\s*/, ''),
        meta.accent,
      );
      const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
      const frontBanner = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.3), bannerMat);
      frontBanner.position.set(0, height + 0.15, 0.45);
      const backBanner = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.3), bannerMat);
      backBanner.position.set(0, height + 0.15, -0.45);
      backBanner.rotation.y = Math.PI;
      arch.add(frontBanner, backBanner);

      this.arches.push({ group: arch, neonMat });
      this.root.add(arch);
    }
  }

  private buildVideoBillboards(): void {
    PORTFOLIO_CONFIG.billboards.forEach((cfg, idx) => {
      const handle = createVideoBillboard(cfg, idx * 0.73);
      this.billboards.push(handle);
      this.billboardById.set(cfg.id, handle);
      this.root.add(handle.group);

      // Grounded mast colliders in world coordinates
      const mastSpan = Math.max(2.2, cfg.width * 0.34);
      const cosR = Math.cos(cfg.rotationY);
      const sinR = Math.sin(cfg.rotationY);
      for (const sx of [-1, 1] as const) {
        const lx = sx * mastSpan;
        const lz = -0.25;
        const wx = cfg.position[0] + lx * cosR + lz * sinR;
        const wz = cfg.position[2] - lx * sinR + lz * cosR;
        this.colliders.push({ kind: 'circle', x: wx, z: wz, radius: 0.72 });
      }
    });
  }

  private buildNexusPlaza(): void {
    // Brutalist dark-steel transit pylon & slender kinetic gyro core
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#161b23',
      roughness: 0.42,
      metalness: 0.76,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#ff9c42',
      emissive: '#ff9c42',
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 1.05, 8), baseMat);
    base.position.y = 0.525;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.1, 8), trimMat);
    collar.position.y = 1.05;
    this.root.add(base, collar);
    this.colliders.push({ kind: 'circle', x: 0, z: 0, radius: 1.55 });

    const coreMat = new THREE.MeshStandardMaterial({
      color: '#1c2430',
      emissive: '#ff2b4a',
      emissiveIntensity: 1.15,
      wireframe: true,
      roughness: 0.25,
    });
    this.nexusCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 1), coreMat);
    this.nexusCore.position.y = 2.65;
    this.root.add(this.nexusCore);

    // Slender, restrained brushed-metal & neon hairline gyro rings (keeps sightline clear!)
    for (let i = 0; i < 2; i += 1) {
      const mat = new THREE.MeshStandardMaterial({
        color: i === 0 ? '#242d3a' : '#ff9c42',
        emissive: i === 0 ? '#2ee6ff' : '#ff3b5c',
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.7,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2 + i * 0.38, 0.028, 8, 48), mat);
      ring.position.y = 2.65;
      this.nexusRings.push(ring);
      this.root.add(ring);
    }

    // 4 Nexus plaza industrial boost lifts
    const padCoords: Array<[number, number, string]> = [
      [-6.5, -6.5, '#ff9c42'],
      [6.5, -6.5, '#2ee6ff'],
      [-6.5, 6.5, '#ff3b5c'],
      [6.5, 6.5, '#ff9c42'],
    ];
    for (const [x, z, color] of padCoords) {
      this.addJumpPad(x, z, 1.15, 15.8, color);
    }

    // Patrolling security drones with active tracking searchlight cones
    const droneSpecs = [
      { accent: '#ff9c42', orbitA: 15, orbitB: 10, baseY: 8.2, speed: 0.34, phase: 0.2 },
      { accent: '#2ee6ff', orbitA: 23, orbitB: 17, baseY: 10.6, speed: -0.26, phase: 2.1 },
      { accent: '#ff3b5c', orbitA: 13, orbitB: 25, baseY: 9.8, speed: 0.29, phase: 4.0 },
    ];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#151a22',
      roughness: 0.38,
      metalness: 0.85,
    });
    const coneGeo = new THREE.ConeGeometry(1.4, 8.2, 16, 1, true);
    coneGeo.translate(0, -4.1, 0);
    for (const spec of droneSpecs) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), bodyMat);
      body.scale.set(1.25, 0.62, 1.5);
      const eyeMat = new THREE.MeshBasicMaterial({ color: spec.accent });
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), eyeMat);
      eye.position.z = 0.44;
      const coneMat = new THREE.MeshBasicMaterial({
        color: spec.accent,
        transparent: true,
        opacity: 0.04,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = -0.18;
      g.add(body, eye, cone);
      this.drones.push({ group: g, cone, coneMat, eyeMat, ...spec });
      this.root.add(g);
    }
  }

  private buildAkiraDistrict(): void {
    const { centerX: cx, centerZ: cz, inspectX, inspectZ } = DISTRICT_LAYOUTS.akira;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.root.add(g);

    g.add(createHazardTrim(15.5, 15.5, '#ff2a55'));

    // Sunken glowing containment pool
    const well = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 5.2, 48),
      new THREE.MeshBasicMaterial({ color: '#ff2a55', transparent: true, opacity: 0.28 }),
    );
    well.rotation.x = -Math.PI / 2;
    well.position.y = 0.02;
    well.userData.walkableFloor = true;
    g.add(well);

    this.akiraCoreMat = createAkiraCoreShaderMaterial('#ff2a55', '#00f0ff');
    this.akiraCore = new THREE.Mesh(new THREE.IcosahedronGeometry(2.15, 5), this.akiraCoreMat);
    this.akiraCore.position.y = 3.6;
    g.add(this.akiraCore);
    this.colliders.push({ kind: 'circle', x: cx, z: cz, radius: 2.3 });

    for (let i = 0; i < 3; i += 1) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? '#ff2a55' : '#00f0ff',
        emissive: i % 2 === 0 ? '#ff2a55' : '#00f0ff',
        emissiveIntensity: 1.5,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.15 + i * 0.65, 0.09, 10, 48), mat);
      ring.position.y = 3.6;
      this.akiraRings.push(ring);
      g.add(ring);
    }

    // 4 Containment pylons
    const pylonMat = new THREE.MeshStandardMaterial({ color: '#111524', metalness: 0.72, roughness: 0.36 });
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const px = sx * 6.2;
        const pz = sz * 6.2;
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), pylonMat);
        pylon.position.set(px, 3.1, pz);
        g.add(pylon);
        this.colliders.push({ kind: 'circle', x: cx + px, z: cz + pz, radius: 0.68 });
      }
    }

    this.addJumpPad(cx + 0.5, cz - 5.2, 1.25, 16.5, '#00f0ff');
    this.addJumpPad(cx - 5.4, cz + 4.4, 1.25, 16.5, '#ff2a55');

    if (inspectX !== undefined && inspectZ !== undefined) {
      this.addInspectPedestal('akira', inspectX, inspectZ, Math.PI * 0.35, '#ff2a55', 'AKIRA CORE');
    }
    this.applyAkiraParams();
  }

  private applyAkiraParams(): void {
    if (!this.akiraCoreMat) {
      return;
    }
    const preset = AKIRA_PALETTES[this.akiraParams.palette] ?? AKIRA_PALETTES['CRIMSON-CYAN'];
    this.akiraCoreMat.uniforms.uOverdrive.value = this.akiraParams.overdrive;
    this.akiraCoreMat.uniforms.uGlitch.value = this.akiraParams.glitchWarp;
    this.akiraCoreMat.uniforms.uPaletteMix.value = preset.mix;
    this.akiraCoreMat.uniforms.uPrimary.value.set(preset.primary);
    this.akiraCoreMat.uniforms.uSecondary.value.set(preset.secondary);
  }

  private buildKatanaDistrict(): void {
    const { centerX: cx, centerZ: cz, inspectX, inspectZ } = DISTRICT_LAYOUTS.katana;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.root.add(g);

    const monolithMat = new THREE.MeshStandardMaterial({
      color: '#0e111d',
      roughness: 0.36,
      metalness: 0.72,
    });

    // Towering monolith canyon flanking north boulevard
    const monolithSpecs = [
      { x: -8.2, z: -2.0, w: 2.2, h: 11.5, d: 2.8, txt: 'OVERPASS // 02', sub: 'VECTOR ALLEY', c: '#00f0ff' },
      { x: 8.2, z: -2.0, w: 2.2, h: 12.2, d: 2.8, txt: 'NIGHT SIGNAL', sub: 'MOTION TYPE', c: '#fcee0a' },
      { x: -8.6, z: 4.5, w: 2.0, h: 9.8, d: 2.6, txt: 'SYNTACTIC GRID', sub: 'CANVAS 2D', c: '#fcee0a' },
      { x: 8.6, z: 4.5, w: 2.0, h: 10.4, d: 2.6, txt: 'TYPE // DRIVE', sub: 'CYBER DECK', c: '#00f0ff' },
    ];
    for (const s of monolithSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), monolithMat.clone());
      m.position.set(s.x, s.h * 0.5, s.z);
      g.add(m);
      this.katanaWireMeshes.push(m);
      this.colliders.push({
        kind: 'aabb',
        minX: cx + s.x - s.w * 0.5,
        maxX: cx + s.x + s.w * 0.5,
        minZ: cz + s.z - s.d * 0.5,
        maxZ: cz + s.z + s.d * 0.5,
      });

      const tex = createKatanaBannerTexture(s.txt, s.sub, s.c, '#ff2a55', false);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 6.2),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
      );
      sign.position.set(s.x + (s.x < 0 ? s.w * 0.5 + 0.08 : -s.w * 0.5 - 0.08), 5.1, s.z);
      sign.rotation.y = s.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(sign);
    }

    // Two elevated left-to-right curved scrolling typography ribbons
    const ribbonSpecs = [
      { z: 0.6, y: 8.9, radius: 6.4, text: 'CYBERNETIC // TYPOGRAPHY // VECTOR STREAM', c: '#00f0ff', s: '#fcee0a', dir: 1 },
      { z: 4.8, y: 9.8, radius: 6.6, text: 'SECTOR 02 // REAL-TIME CANVAS SIGNAGE', c: '#fcee0a', s: '#00f0ff', dir: -1 },
    ];
    for (const r of ribbonSpecs) {
      const tex = createKatanaBannerTexture(r.text, 'KATANA // LIVE STREAM', r.c, r.s, true);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.94,
      });
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(r.radius, r.radius, 1.55, 36, 1, true, Math.PI * 0.65, Math.PI * 0.7),
        mat,
      );
      mesh.position.set(0, r.y, r.z);
      g.add(mesh);
      this.katanaTickers.push({ mesh, tex, dir: r.dir, baseOpacity: 0.94 });
    }

    // Sweeping spotlight cones
    for (const sx of [-4.2, 4.2] as const) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.4, 11.5, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: sx < 0 ? '#00f0ff' : '#fcee0a',
          transparent: true,
          opacity: 0.045,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      cone.position.set(sx, 6.2, -1.0);
      g.add(cone);
      this.katanaSpotlights.push(cone);
    }

    // Illuminated floor tempo plates
    for (const [px, pz, col] of [
      [-3.5, 2.2, '#00f0ff'],
      [3.5, 2.2, '#fcee0a'],
    ] as const) {
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(1.3, 1.4, 0.08, 24),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.2 }),
      );
      plate.position.set(px, 0.04, pz);
      plate.userData.walkableFloor = true;
      g.add(plate);
    }

    if (inspectX !== undefined && inspectZ !== undefined) {
      this.addInspectPedestal('katana', inspectX, inspectZ, 0, '#00f0ff', 'KATANA TYPE');
    }
  }

  private buildVortexDistrict(quality: QualityMode): void {
    const { centerX: cx, centerZ: cz, inspectX, inspectZ } = DISTRICT_LAYOUTS.vortex;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.root.add(g);

    // Server rack monolith ring
    const rackMat = new THREE.MeshStandardMaterial({
      color: '#10101f',
      roughness: 0.35,
      metalness: 0.78,
    });
    const ledMat = new THREE.MeshBasicMaterial({ color: '#a855f7' });
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const rx = Math.cos(ang) * 7.8;
      const rz = Math.sin(ang) * 7.8;
      if (rx < -5.5 && Math.abs(rz) < 3.5) {
        continue; // Keep West avenue entry open!
      }
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 5.4, 0.9), rackMat);
      rack.position.set(rx, 2.7, rz);
      rack.rotation.y = -ang + Math.PI / 2;
      g.add(rack);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.4, 0.1), ledMat);
      led.position.set(rx * 0.93, 2.7, rz * 0.93);
      led.rotation.y = -ang + Math.PI / 2;
      g.add(led);
      this.colliders.push({ kind: 'circle', x: cx + rx, z: cz + rz, radius: 0.75 });
    }

    // Central neural wireframe node
    this.vortexCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.25, 1),
      new THREE.MeshStandardMaterial({
        color: '#ff2a85',
        emissive: '#a855f7',
        emissiveIntensity: 1.7,
        wireframe: true,
      }),
    );
    this.vortexCore.position.y = 3.2;
    g.add(this.vortexCore);

    // 5,200 high / 2,600 eco GPU point particles allocated upfront
    const rand = createSeededRandom(30303);
    const positions = new Float32Array(VORTEX_HIGH_COUNT * 3);
    const basePositions = new Float32Array(VORTEX_HIGH_COUNT * 3);
    const velocities = new Float32Array(VORTEX_HIGH_COUNT * 3);
    const colors = new Float32Array(VORTEX_HIGH_COUNT * 3);
    const cA = new THREE.Color('#a855f7');
    const cB = new THREE.Color('#ff2a85');
    const tmp = new THREE.Color();

    for (let i = 0; i < VORTEX_HIGH_COUNT; i += 1) {
      const r = 1.6 + rand() * 5.1;
      const theta = rand() * Math.PI * 2;
      const h = 0.6 + rand() * 5.8;
      const px = Math.cos(theta) * r;
      const pz = Math.sin(theta) * r;
      positions[i * 3] = px;
      positions[i * 3 + 1] = h;
      positions[i * 3 + 2] = pz;
      basePositions[i * 3] = px;
      basePositions[i * 3 + 1] = h;
      basePositions[i * 3 + 2] = pz;

      tmp.copy(cA).lerp(cB, rand());
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, quality === 'eco' ? VORTEX_ECO_COUNT : VORTEX_HIGH_COUNT);

    const pMat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.vortexPoints = new THREE.Points(geo, pMat);
    this.vortexBasePos = basePositions;
    this.vortexPos = positions;
    this.vortexVel = velocities;
    g.add(this.vortexPoints);

    if (inspectX !== undefined && inspectZ !== undefined) {
      this.addInspectPedestal('vortex', inspectX, inspectZ, -Math.PI * 0.35, '#a855f7', 'NEURAL VORTEX');
    }
  }

  private buildCyberfixDistrict(): void {
    const { centerX: cx, centerZ: cz, inspectX, inspectZ } = DISTRICT_LAYOUTS.cyberfix;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.root.add(g);

    g.add(createHazardTrim(12.2, 12.2, '#10f5c4'));

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.0, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.35, metalness: 0.78 }),
    );
    plinth.position.y = 0.25;
    g.add(plinth);
    this.colliders.push({ kind: 'circle', x: cx, z: cz, radius: 2.85 });

    // Wireframe diagnostic scan cage
    const cage = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 3.6, 4.4),
      new THREE.MeshBasicMaterial({
        color: '#10f5c4',
        wireframe: true,
        transparent: true,
        opacity: 0.36,
      }),
    );
    cage.position.y = 2.6;
    g.add(cage);

    // Multi-part articulated explodable cyber-visor / deck rig
    this.cyberfixRigPivot = new THREE.Group();
    this.cyberfixRigPivot.position.y = 2.55;
    g.add(this.cyberfixRigPivot);

    const chassisMat = new THREE.MeshStandardMaterial({ color: '#181e2c', metalness: 0.8, roughness: 0.28 });
    const mintMat = new THREE.MeshStandardMaterial({ color: '#10f5c4', emissive: '#10f5c4', emissiveIntensity: 1.15 });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: '#ff2a55', emissive: '#ff2a55', emissiveIntensity: 1.35 });

    const partDefs: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; base: [number, number, number]; offset: [number, number, number] }> = [
      { geo: new THREE.BoxGeometry(2.2, 0.72, 1.3), mat: chassisMat.clone(), base: [0, 0, 0], offset: [0, 0, 0] },
      { geo: new THREE.BoxGeometry(1.9, 0.44, 0.22), mat: crimsonMat.clone(), base: [0, 0.05, 0.68], offset: [0, 0.1, 1.05] },
      { geo: new THREE.BoxGeometry(2.0, 0.24, 1.15), mat: mintMat.clone(), base: [0, 0.46, 0], offset: [0, 1.05, 0] },
      { geo: new THREE.BoxGeometry(2.0, 0.2, 1.15), mat: chassisMat.clone(), base: [0, -0.44, 0], offset: [0, -0.95, 0] },
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.36, 16), mat: mintMat.clone(), base: [-1.25, 0, 0], offset: [-1.15, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.36, 16), mat: mintMat.clone(), base: [1.25, 0, 0], offset: [1.15, 0, 0] },
      { geo: new THREE.BoxGeometry(0.42, 0.38, 0.8), mat: chassisMat.clone(), base: [-0.7, 0.12, -0.78], offset: [-0.65, 0.4, -0.95] },
      { geo: new THREE.BoxGeometry(0.42, 0.38, 0.8), mat: chassisMat.clone(), base: [0.7, 0.12, -0.78], offset: [0.65, 0.4, -0.95] },
    ];
    for (const def of partDefs) {
      const m = new THREE.Mesh(def.geo, def.mat);
      if (def.geo instanceof THREE.CylinderGeometry) {
        m.rotation.z = Math.PI / 2;
      }
      const base = new THREE.Vector3(...def.base);
      const offset = new THREE.Vector3(...def.offset);
      m.position.copy(base);
      this.cyberfixRigPivot.add(m);
      this.cyberfixParts.push({ mesh: m, base, offset });
      this.cyberfixWireMeshes.push(m);
    }

    // 6 Bumpable spring-reactive neon crates
    const crateCoords: Array<[number, number, string]> = [
      [-4.8, -2.5, '#10f5c4'],
      [4.8, -2.5, '#ff2a55'],
      [-5.2, 2.8, '#ff2a55'],
      [5.2, 2.8, '#10f5c4'],
      [-2.2, 4.9, '#fcee0a'],
      [2.2, 4.9, '#10f5c4'],
    ];
    for (const [lx, lz, col] of crateCoords) {
      const cg = new THREE.Group();
      cg.position.set(cx + lx, 0, cz + lz);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.95, 0.95),
        new THREE.MeshStandardMaterial({ color: '#141926', roughness: 0.4, metalness: 0.65 }),
      );
      box.position.y = 0.475;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(0.98, 0.1, 0.98),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      trim.position.y = 0.86;
      cg.add(box, trim);
      this.root.add(cg);
      this.cyberfixCrates.push({ group: cg, anchorX: cx + lx, anchorZ: cz + lz, vx: 0, vz: 0, radius: 0.56 });
    }

    if (inspectX !== undefined && inspectZ !== undefined) {
      this.addInspectPedestal('cyberfix', inspectX, inspectZ, Math.PI * 0.15, '#10f5c4', 'CYBERFIX RIG');
    }
  }

  private buildSignalDistrict(): void {
    const { centerX: cx, centerZ: cz, inspectX, inspectZ } = DISTRICT_LAYOUTS.signal;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.root.add(g);

    g.add(createHazardTrim(12.2, 12.2, '#ff7b54'));

    // 5 widely spaced curved CRT monitors facing NW toward plaza/spawn
    const monitorSpecs = [
      { angle: -52, title: 'CH-01 // BIO.SYS', sub: 'CREATIVE DIRECTOR', color: '#ff7b54' },
      { angle: -26, title: 'CH-02 // GLSL CORE', sub: 'WEBGL2 PIPELINE', color: '#ff2a55' },
      { angle: 0, title: 'CH-03 // GEN-02', sub: 'SIGNAL ACTIVE 99.8%', color: '#ff7b54' },
      { angle: 26, title: 'CH-04 // AUDIO SYNTH', sub: 'PROCEDURAL DSP', color: '#ff2a55' },
      { angle: 52, title: 'CH-05 // COMMS', sub: 'DIRECT UPLINK', color: '#ff7b54' },
    ];
    const arcRadius = 6.2;
    const baseYaw = Math.atan2(26 - 19.2, 30 - 22.0); // SE arc facing NW straight at spawn approach

    const casingMat = new THREE.MeshStandardMaterial({ color: '#11141f', roughness: 0.42, metalness: 0.72 });
    const pedestalMat = new THREE.MeshStandardMaterial({ color: '#0c0f18', roughness: 0.5, metalness: 0.65 });

    monitorSpecs.forEach((spec, idx) => {
      const a = baseYaw + (spec.angle * Math.PI) / 180;
      const mx = Math.sin(a) * arcRadius;
      const mz = Math.cos(a) * arcRadius;
      const monYaw = a + Math.PI;

      const mg = new THREE.Group();
      mg.position.set(mx, 0, mz);
      mg.rotation.y = monYaw;

      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 1.38, 12), pedestalMat);
      stand.position.y = 0.69;
      mg.add(stand);

      const casing = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.48, 0.7), casingMat);
      casing.position.y = 2.04;
      mg.add(casing);

      const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(2.14, 1.54, 0.08),
        new THREE.MeshStandardMaterial({ color: spec.color, emissive: spec.color, emissiveIntensity: 0.95 }),
      );
      bezel.position.set(0, 2.04, 0.34);
      mg.add(bezel);

      const screenTex = createCrtScreenTexture(spec.title, spec.sub, spec.color);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 1.24),
        new THREE.MeshBasicMaterial({ map: screenTex }),
      );
      screen.position.set(0, 2.04, 0.39);
      mg.add(screen);

      // Animated oscilloscope wave line clearly centered below subtitle
      const ptsCount = 24;
      const wavePositions = new Float32Array(ptsCount * 3);
      for (let i = 0; i < ptsCount; i += 1) {
        wavePositions[i * 3] = -0.78 + (i / (ptsCount - 1)) * 1.56;
      }
      const waveGeo = new THREE.BufferGeometry();
      waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePositions, 3));
      const waveLine = new THREE.Line(waveGeo, new THREE.LineBasicMaterial({ color: spec.color }));
      waveLine.position.set(0, 1.98, 0.405);
      mg.add(waveLine);

      // Compact EQ bars seated below oscilloscope box
      const eqBars: THREE.Mesh[] = [];
      const barMat = new THREE.MeshBasicMaterial({ color: spec.color });
      for (let b = 0; b < 8; b += 1) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.02), barMat);
        bar.position.set(-0.63 + b * 0.18, 1.52, 0.405);
        mg.add(bar);
        eqBars.push(bar);
      }

      g.add(mg);
      this.colliders.push({ kind: 'circle', x: cx + mx, z: cz + mz, radius: 1.05 });
      this.signalMonitors.push({ group: mg, waveLine, wavePositions, eqBars, phase: idx * 0.9 });
    });

    // Raised orbiting capability badges safely above monitors (dual FrontSide planes avoid mirrored backs)
    const badges = ['THREE.JS', 'GLSL', 'CYBER UI', 'MOTION', '3D SYSTEMS'];
    badges.forEach((label, i) => {
      const tex = createBadgeTexture(label, i % 2 === 0 ? '#ff7b54' : '#ff2a55');
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
      const geo = new THREE.PlaneGeometry(1.9, 0.56);
      const badgeGroup = new THREE.Group();
      const front = new THREE.Mesh(geo, mat);
      front.position.z = 0.015;
      const back = new THREE.Mesh(geo, mat);
      back.position.z = -0.015;
      back.rotation.y = Math.PI;
      badgeGroup.add(front, back);
      const baseY = 5.45 + (i % 2) * 0.35;
      g.add(badgeGroup);
      this.signalBadges.push({ mesh: badgeGroup, angle: (i / badges.length) * Math.PI * 2, baseY });
    });

    if (inspectX !== undefined && inspectZ !== undefined) {
      this.addInspectPedestal('signal', inspectX, inspectZ, -Math.PI * 0.18, '#ff7b54', 'UPLINK // BIO');
    }
  }

  private buildStreetPropsAndLamps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#101421', metalness: 0.8, roughness: 0.35 });
    const lampPositions: Array<[number, number, string]> = [
      [-4.6, -18.5, '#00f0ff'],
      [4.6, -18.5, '#fcee0a'],
      [-18.5, -4.6, '#ff2a55'],
      [-18.5, 4.6, '#00f0ff'],
      [18.5, -4.6, '#a855f7'],
      [18.5, 4.6, '#ff2a85'],
      [-15.5, 13.0, '#10f5c4'],
      [15.5, 13.0, '#ff7b54'],
    ];

    for (const [lx, lz, color] of lampPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 4.8, 8), poleMat);
      pole.position.set(lx, 2.4, lz);
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.16, 0.24),
        new THREE.MeshBasicMaterial({ color }),
      );
      cap.position.set(lx, 4.78, lz);
      this.root.add(pole, cap);
      this.colliders.push({ kind: 'circle', x: lx, z: lz, radius: 0.32 });
    }
  }

  private addJumpPad(x: number, z: number, radius: number, boost: number, color: string): void {
    const handle = createJumpPad(x, z, radius, color);
    this.jumpPadHandles.push(handle);
    this.jumpPads.push({ x, z, radius, boost });
    this.root.add(handle.group);
  }

  private addInspectPedestal(
    id: RoomId,
    x: number,
    z: number,
    rotationY: number,
    color: string,
    label: string,
  ): void {
    const ped = createInspectPedestal(color, label);
    ped.group.position.set(x, 0, z);
    ped.group.rotation.y = rotationY;
    ped.group.traverse((obj) => {
      obj.userData.interactKind = 'inspect';
      obj.userData.inspectRoom = id;
    });
    this.pedestals.set(id, ped);
    this.root.add(ped.group);
    this.colliders.push({ kind: 'circle', x, z, radius: 0.72 });
    this.inspectZones.push({
      id,
      kind: id,
      x,
      z,
      radius: 2.35,
      label: PORTFOLIO_CONFIG.rooms[id].title,
    });
  }

  private updateNexus(elapsed: number, playerX: number, playerZ: number): void {
    if (this.nexusCore) {
      this.nexusCore.rotation.y = elapsed * 0.5;
      this.nexusCore.rotation.x = Math.sin(elapsed * 0.8) * 0.2;
      this.nexusCore.position.y = 2.65 + Math.sin(elapsed * 1.8) * 0.12;
    }
    this.nexusRings.forEach((ring, i) => {
      ring.rotation.x = elapsed * (0.4 + i * 0.16) * (i % 2 === 0 ? 1 : -1);
      ring.rotation.y = elapsed * (0.3 + i * 0.12);
    });
    for (const d of this.drones) {
      const a = elapsed * d.speed + d.phase;
      const dx = Math.cos(a) * d.orbitA;
      const dy = d.baseY + Math.sin(elapsed * 1.6 + d.phase) * 0.45;
      const dz = Math.sin(a) * d.orbitB;
      d.group.position.set(dx, dy, dz);
      d.group.rotation.y = Math.atan2(-Math.sin(a) * d.orbitA * d.speed, Math.cos(a) * d.orbitB * d.speed);

      // Volumetric searchlight locks onto player when patrolling overhead
      const hDist = Math.hypot(playerX - dx, playerZ - dz);
      if (hDist < 12.5) {
        d.coneMat.color.set('#ff2848');
        d.coneMat.opacity = 0.09;
        d.eyeMat.color.set('#ff2848');
        const localX = (playerX - dx) * 0.04;
        const localZ = (playerZ - dz) * 0.04;
        d.cone.rotation.z = Math.max(-0.45, Math.min(0.45, localX));
        d.cone.rotation.x = Math.max(-0.45, Math.min(0.45, -localZ));
      } else {
        d.coneMat.color.set(d.accent);
        d.coneMat.opacity = 0.04;
        d.eyeMat.color.set(d.accent);
        d.cone.rotation.x = Math.sin(elapsed * 0.9 + d.phase) * 0.12;
        d.cone.rotation.z = Math.cos(elapsed * 0.7 + d.phase) * 0.12;
      }
    }
  }

  private updateAkira(elapsed: number): void {
    if (this.akiraCoreMat) {
      this.akiraCoreMat.uniforms.uTime.value = elapsed;
    }
    if (this.akiraCore) {
      this.akiraCore.rotation.y = elapsed * (0.28 + this.akiraParams.overdrive * 0.22);
    }
    this.akiraRings.forEach((ring, i) => {
      const spd = 0.4 + this.akiraParams.overdrive * 0.35 + i * 0.14;
      ring.rotation.x = elapsed * spd * (i % 2 === 0 ? 1 : -1);
      ring.rotation.z = elapsed * spd * 0.6;
    });
  }

  private updateKatana(dt: number, elapsed: number): void {
    for (const tk of this.katanaTickers) {
      const delta = dt * this.katanaParams.scrollSpeed * 0.26 * tk.dir;
      if (delta !== 0) {
        tk.tex.offset.x = ((tk.tex.offset.x + delta) % 1 + 1) % 1;
      }
      const mat = tk.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = this.katanaParams.glitchFlicker
        ? tk.baseOpacity * (0.86 + 0.14 * Math.sin(elapsed * 19 + tk.dir * 3))
        : tk.baseOpacity;
    }
    this.katanaSpotlights.forEach((cone, i) => {
      cone.rotation.z = Math.sin(elapsed * 0.75 + i * 2.1) * 0.28;
    });
  }

  private updateVortex(
    dt: number,
    elapsed: number,
    player: PlayerState,
    quality: QualityMode,
  ): void {
    if (!this.vortexPoints || !this.vortexPos || !this.vortexBasePos || !this.vortexVel) {
      return;
    }
    const { centerX: cx, centerZ: cz } = DISTRICT_LAYOUTS.vortex;
    const activeCount = quality === 'eco' ? VORTEX_ECO_COUNT : VORTEX_HIGH_COUNT;
    const posAttr = this.vortexPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.vortexPoints.geometry.setDrawRange(0, activeCount);

    const pulseMoved =
      Math.hypot(player.lastPulseX - this.vortexLastPulseX, player.lastPulseZ - this.vortexLastPulseZ) > 0.25;
    const newPulse =
      player.lastPulseAge < 0.2 &&
      (player.lastPulseAge < this.vortexLastPulseAge || pulseMoved);
    const localPulseX = player.lastPulseX - cx;
    const localPulseZ = player.lastPulseZ - cz;
    const burst = this.vortexParams.swarmMode === 'NET BURST' ? 1.55 : 1.0;
    const turb = this.vortexParams.turbulence;

    for (let i = 0; i < activeCount; i += 1) {
      const idx = i * 3;
      const bx = this.vortexBasePos[idx];
      const by = this.vortexBasePos[idx + 1];
      const bz = this.vortexBasePos[idx + 2];
      const baseR = Math.hypot(bx, bz) * burst;
      const baseAng = Math.atan2(bz, bx) + elapsed * (0.42 + (1.2 / Math.max(1.2, baseR))) * turb;

      const targetX = Math.cos(baseAng) * baseR;
      const targetY = by + Math.sin(elapsed * 1.4 + i * 0.03) * 0.28 * turb;
      const targetZ = Math.sin(baseAng) * baseR;

      let vx = this.vortexVel[idx];
      let vy = this.vortexVel[idx + 1];
      let vz = this.vortexVel[idx + 2];

      if (newPulse && Math.hypot(localPulseX, localPulseZ) < 12) {
        const dx = this.vortexPos[idx] - localPulseX;
        const dz = this.vortexPos[idx + 2] - localPulseZ;
        const d = Math.hypot(dx, dz) + 0.4;
        if (d < 6.0) {
          const force = (1 - d / 6.0) * 6.5;
          vx += (dx / d) * force;
          vz += (dz / d) * force;
          vy += force * 0.4;
        }
      }

      vx += (targetX - this.vortexPos[idx]) * 3.8 * dt;
      vy += (targetY - this.vortexPos[idx + 1]) * 3.8 * dt;
      vz += (targetZ - this.vortexPos[idx + 2]) * 3.8 * dt;
      const damp = Math.exp(-3.4 * dt);
      vx *= damp;
      vy *= damp;
      vz *= damp;

      this.vortexPos[idx] += vx * dt;
      this.vortexPos[idx + 1] += vy * dt;
      this.vortexPos[idx + 2] += vz * dt;
      this.vortexVel[idx] = vx;
      this.vortexVel[idx + 1] = vy;
      this.vortexVel[idx + 2] = vz;
    }

    this.vortexLastPulseAge = player.lastPulseAge;
    this.vortexLastPulseX = player.lastPulseX;
    this.vortexLastPulseZ = player.lastPulseZ;
    posAttr.needsUpdate = true;

    if (this.vortexCore) {
      this.vortexCore.rotation.y = elapsed * (0.65 + turb * 0.5);
      this.vortexCore.rotation.x = elapsed * 0.4;
    }
  }

  private updateCyberfix(dt: number, elapsed: number, player: PlayerState): void {
    const targetExplode = this.cyberfixParams.explodeAssembly;
    this.cyberfixExplodeCurrent += (targetExplode - this.cyberfixExplodeCurrent) * (1 - Math.exp(-8 * dt));
    for (const part of this.cyberfixParts) {
      part.mesh.position.copy(part.base).addScaledVector(part.offset, this.cyberfixExplodeCurrent);
    }
    if (this.cyberfixRigPivot) {
      this.cyberfixRigPivot.rotation.y = elapsed * 0.55;
      this.cyberfixRigPivot.position.y = 2.55 + Math.sin(elapsed * 2.0) * 0.1;
    }

    let rem = dt;
    while (rem > 1e-6) {
      const step = Math.min(rem, 0.05);
      rem -= step;
      for (const c of this.cyberfixCrates) {
        const dx = c.group.position.x - player.x;
        const dz = c.group.position.z - player.z;
        const dist = Math.hypot(dx, dz);
        const minDist = c.radius + 0.48;
        if (dist > 0.001 && dist < minDist && player.y < 1.2) {
          const push = (minDist - dist) * 18;
          c.vx += (dx / dist) * push * step + player.vx * 0.35;
          c.vz += (dz / dist) * push * step + player.vz * 0.35;
        }
        c.vx += (c.anchorX - c.group.position.x) * 24 * step;
        c.vz += (c.anchorZ - c.group.position.z) * 24 * step;
        const damp = Math.exp(-6.2 * step);
        c.vx *= damp;
        c.vz *= damp;
        c.group.position.x += c.vx * step;
        c.group.position.z += c.vz * step;
      }
    }
  }

  private updateSignal(elapsed: number): void {
    for (const mon of this.signalMonitors) {
      const posAttr = mon.waveLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const pts = mon.wavePositions.length / 3;
      for (let i = 0; i < pts; i += 1) {
        const t = i / (pts - 1);
        mon.wavePositions[i * 3 + 1] =
          Math.sin(t * Math.PI * 3.5 + elapsed * 3.8 + mon.phase) * 0.11 +
          Math.cos(t * Math.PI * 7.0 - elapsed * 2.1 + mon.phase) * 0.04;
      }
      posAttr.needsUpdate = true;

      mon.eqBars.forEach((bar, b) => {
        const amp = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 4.2 + mon.phase + b * 0.6));
        bar.scale.y = amp;
        bar.position.y = 1.44 + amp * 0.08;
      });
    }

    for (const b of this.signalBadges) {
      const a = b.angle + elapsed * 0.32;
      b.mesh.position.set(Math.cos(a) * 4.4, b.baseY + Math.sin(elapsed * 1.8 + b.angle) * 0.18, Math.sin(a) * 4.4);
      b.mesh.rotation.y = -a + Math.PI / 2;
    }
  }
}
