import * as THREE from 'three';
import type { RoomId } from '../data/portfolio';
import type {
  AabbCollider,
  CircleCollider,
  RoomBounds,
  TriggerZone,
} from '../engine/collision';
import {
  createCyberRain,
  createInspectPedestal,
  createJumpPad,
  createMegacitySkyline,
  createPortalGate,
  disposeObject3D,
  type CyberRainHandle,
  type InspectPedestalHandle,
  type JumpPadHandle,
  type PortalGateHandle,
  type PortalGateOptions,
  type SkylineHandle,
} from '../engine/environment';
import type { JumpPad, PlayerState } from '../engine/playerController';
import { createNeonGridFloorMaterial } from '../engine/shaders';
import type {
  CyberRoom,
  InspectCameraPose,
  QualityMode,
  RoomParamValue,
} from './types';

interface PortalBinding {
  zone: TriggerZone<RoomId>;
  handle: PortalGateHandle;
}

export interface BaseAtmosphereConfig {
  background: THREE.ColorRepresentation;
  fogColor: THREE.ColorRepresentation;
  fogDensity: number;
  floorPrimary: THREE.ColorRepresentation;
  floorSecondary: THREE.ColorRepresentation;
  skylineAccents?: [THREE.ColorRepresentation, THREE.ColorRepresentation];
  skylineMinRadius?: number;
  skylineMaxRadius?: number;
  rainCountHigh?: number;
  rainCountEco?: number;
  rainRadius?: number;
  hemiSky?: THREE.ColorRepresentation;
  hemiGround?: THREE.ColorRepresentation;
  hemiIntensity?: number;
  keyColor?: THREE.ColorRepresentation;
  keyIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function tagObjectRecursive(
  root: THREE.Object3D,
  tags: Record<string, unknown>,
): void {
  root.traverse((obj) => {
    obj.userData = { ...obj.userData, ...tags };
  });
}

/**
 * Shared lifecycle, lighting, wet shader deck, portal gate, jump pad,
 * and disposal scaffolding for all modular cyberpunk rooms.
 */
export abstract class BaseCyberRoom implements CyberRoom {
  public abstract readonly id: RoomId;
  public abstract readonly spawn: { x: number; z: number; yaw: number };
  public abstract readonly bounds: RoomBounds;
  public readonly colliders: (CircleCollider | AabbCollider)[] = [];
  public readonly portals: TriggerZone<RoomId>[] = [];
  public readonly jumpPads: JumpPad[] = [];
  public inspectZone: TriggerZone<'inspect'> | null = null;
  public inspectCamera: InspectCameraPose | null = null;

  protected root = new THREE.Group();
  protected floorMaterial: THREE.ShaderMaterial | null = null;
  protected floorMesh: THREE.Mesh | null = null;
  protected built = false;

  private hostScene: THREE.Scene | null = null;
  private prevBackground: THREE.Scene['background'] = null;
  private prevFog: THREE.Scene['fog'] = null;

  private portalBindings: PortalBinding[] = [];
  private jumpPadHandles: JumpPadHandle[] = [];
  private pedestalHandle: InspectPedestalHandle | null = null;
  private skylineHandle: SkylineHandle | null = null;
  private rainHandle: CyberRainHandle | null = null;
  private rainCountHigh = 0;
  private rainCountEco = 0;
  private returnGateRotationY = Math.PI;

  public build(scene: THREE.Scene, quality: QualityMode): void {
    if (this.built) {
      this.dispose();
    }

    this.hostScene = scene;
    this.prevBackground = scene.background;
    this.prevFog = scene.fog;

    this.root = new THREE.Group();
    this.root.name = `Room_${this.id}`;
    scene.add(this.root);

    this.onBuild(scene, quality);
    this.built = true;
  }

  public update(
    dt: number,
    elapsed: number,
    player: PlayerState,
    quality: QualityMode,
  ): void {
    if (!this.built) {
      return;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;

    if (this.floorMaterial) {
      this.floorMaterial.uniforms.uTime.value = elapsed;
      this.floorMaterial.uniforms.uPulsePos.value.set(
        player.lastPulseX,
        player.lastPulseZ,
      );
      this.floorMaterial.uniforms.uPulseAge.value = player.lastPulseAge;
    }

    for (const binding of this.portalBindings) {
      const dist = Math.hypot(
        player.x - binding.zone.x,
        player.z - binding.zone.z,
      );
      const highlight = clampNumber(
        1 - Math.max(0, dist - binding.zone.radius) / 3.4,
        0,
        1,
      );
      binding.handle.update(safeDt, elapsed, highlight);
    }

    if (this.pedestalHandle && this.inspectZone) {
      const dist = Math.hypot(
        player.x - this.inspectZone.x,
        player.z - this.inspectZone.z,
      );
      const highlight = clampNumber(
        1 - Math.max(0, dist - this.inspectZone.radius) / 3.0,
        0,
        1,
      );
      this.pedestalHandle.update(safeDt, elapsed, highlight);
    }

    for (const pad of this.jumpPadHandles) {
      pad.update(safeDt, elapsed);
    }

    this.skylineHandle?.update(elapsed);
    if (this.rainHandle) {
      const targetRain = quality === 'eco' ? this.rainCountEco : this.rainCountHigh;
      this.rainHandle.setActiveCount(targetRain);
      this.rainHandle.update(safeDt);
    }

    this.onUpdate(safeDt, elapsed, player, quality);
  }

  public abstract setParam(key: string, value: RoomParamValue): void;
  public abstract getParams(): Record<string, RoomParamValue>;

  public dispose(): void {
    if (!this.built) {
      return;
    }

    this.built = false;
    this.onDispose();

    disposeObject3D(this.root);
    this.root.clear();

    if (this.hostScene) {
      this.hostScene.background = this.prevBackground;
      this.hostScene.fog = this.prevFog;
    }

    this.hostScene = null;
    this.prevBackground = null;
    this.prevFog = null;
    this.floorMaterial = null;
    this.floorMesh = null;
    this.portalBindings = [];
    this.jumpPadHandles = [];
    this.pedestalHandle = null;
    this.skylineHandle = null;
    this.rainHandle = null;
    this.rainCountHigh = 0;
    this.rainCountEco = 0;
  }

  protected abstract onBuild(scene: THREE.Scene, quality: QualityMode): void;
  protected abstract onUpdate(
    dt: number,
    elapsed: number,
    player: PlayerState,
    quality: QualityMode,
  ): void;

  protected onDispose(): void {
    // Subclasses override to clear custom object references.
  }

  protected setupAtmosphereAndFloor(
    scene: THREE.Scene,
    quality: QualityMode,
    cfg: BaseAtmosphereConfig,
  ): void {
    scene.background = new THREE.Color(cfg.background);
    scene.fog = new THREE.FogExp2(
      new THREE.Color(cfg.fogColor).getHex(),
      cfg.fogDensity,
    );

    const hemi = new THREE.HemisphereLight(
      cfg.hemiSky ?? '#385080',
      cfg.hemiGround ?? '#070912',
      cfg.hemiIntensity ?? 0.9,
    );
    this.root.add(hemi);

    const keyLight = new THREE.DirectionalLight(
      cfg.keyColor ?? '#d4ebff',
      cfg.keyIntensity ?? 1.15,
    );
    keyLight.position.set(12, 22, 10);
    this.root.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      cfg.rimColor ?? cfg.floorPrimary,
      cfg.rimIntensity ?? 0.75,
    );
    rimLight.position.set(-14, 10, -14);
    this.root.add(rimLight);

    this.floorMaterial = createNeonGridFloorMaterial(
      cfg.floorPrimary,
      cfg.floorSecondary,
    );
    const floorGeo = new THREE.CircleGeometry(58, 48);
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMaterial);
    this.floorMesh.name = 'CyberDeckFloor';
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.userData.walkableFloor = true;
    this.root.add(this.floorMesh);

    if (cfg.skylineAccents) {
      this.skylineHandle = createMegacitySkyline(
        cfg.skylineAccents[0],
        cfg.skylineAccents[1],
        {
          buildingCount: quality === 'eco' ? 32 : 60,
          minRadius: cfg.skylineMinRadius ?? 36,
          maxRadius: cfg.skylineMaxRadius ?? 86,
        },
      );
      this.root.add(this.skylineHandle.group);
    }

    this.rainCountHigh = cfg.rainCountHigh ?? 360;
    this.rainCountEco = cfg.rainCountEco ?? 150;
    const maxRain = Math.max(this.rainCountHigh, this.rainCountEco);
    if (maxRain > 0) {
      const initialRain = quality === 'eco' ? this.rainCountEco : this.rainCountHigh;
      this.rainHandle = createCyberRain(maxRain, cfg.rainRadius ?? 24, initialRain);
      this.root.add(this.rainHandle.group);
    }
  }

  protected buildArenaPerimeterTrim(
    accentHex: THREE.ColorRepresentation,
    sides = 8,
  ): void {
    if (this.bounds.kind !== 'circle') {
      return;
    }

    const r = this.bounds.radius;
    const curbMat = new THREE.MeshStandardMaterial({
      color: '#0e1220',
      roughness: 0.42,
      metalness: 0.72,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.3,
      roughness: 0.25,
      metalness: 0.2,
    });

    const curb = new THREE.Mesh(
      new THREE.RingGeometry(r + 0.08, r + 0.65, sides),
      curbMat,
    );
    curb.rotation.x = -Math.PI / 2;
    curb.rotation.z = Math.PI / sides;
    curb.position.y = 0.015;
    this.root.add(curb);

    const rail = new THREE.Mesh(
      new THREE.TorusGeometry(r + 0.2, 0.045, 6, sides * 2),
      neonMat,
    );
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 0.06;
    this.root.add(rail);
  }

  protected buildPortalGateVisual(
    zone: TriggerZone<RoomId>,
    options: Omit<PortalGateOptions, 'position' | 'portalId'>,
  ): PortalGateHandle {
    const handle = createPortalGate({
      ...options,
      position: [zone.x, 0, zone.z],
      portalId: zone.id,
    });

    tagObjectRecursive(handle.group, {
      interactKind: 'portal',
      portalId: zone.id,
      portalTarget: zone.kind,
    });

    this.root.add(handle.group);
    this.portalBindings.push({ zone, handle });
    return handle;
  }

  protected registerReturnPortal(
    z: number,
    scale = 0.94,
    x = 0,
    rotationY = Math.PI,
  ): void {
    this.returnGateRotationY = rotationY;
    this.portals.push({
      id: 'nexus',
      kind: 'nexus',
      x,
      z,
      radius: 2.0,
      label: 'RETURN // SECTOR 00 NEXUS',
    });
    this.colliders.push(
      ...BaseCyberRoom.createGatePillarColliders(x, z, rotationY, scale),
    );
  }

  protected buildReturnGate(
    accentHex: THREE.ColorRepresentation,
    label = 'NEON NEXUS',
    scale = 0.94,
  ): PortalGateHandle {
    const zone = this.portals.find((p) => p.kind === 'nexus');
    if (!zone) {
      throw new Error(`Missing return portal trigger zone in room ${this.id}`);
    }
    return this.buildPortalGateVisual(zone, {
      sectorCode: '00',
      title: label,
      subtitle: 'RETURN TO HUB',
      accent: accentHex,
      rotationY: this.returnGateRotationY,
      scale,
    });
  }

  protected buildJumpPadVisuals(color: THREE.ColorRepresentation): void {
    for (const pad of this.jumpPads) {
      const handle = createJumpPad(pad.x, pad.z, pad.radius, color);
      this.root.add(handle.group);
      this.jumpPadHandles.push(handle);
    }
  }

  protected buildInspectPedestalVisual(
    color: THREE.ColorRepresentation,
    label: string,
    rotationY = 0,
  ): InspectPedestalHandle | null {
    if (!this.inspectZone) {
      return null;
    }
    const handle = createInspectPedestal(color, label);
    handle.group.position.set(this.inspectZone.x, 0, this.inspectZone.z);
    handle.group.rotation.y = rotationY;
    tagObjectRecursive(handle.group, {
      interactKind: 'inspect',
      inspectId: this.inspectZone.id,
    });
    this.root.add(handle.group);
    this.pedestalHandle = handle;
    return handle;
  }

  protected static createGatePillarColliders(
    x: number,
    z: number,
    rotationY: number,
    scale = 1,
  ): [CircleCollider, CircleCollider] {
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);
    const offset = 1.88 * scale;
    const pillarRadius = 0.45 * scale;
    return [
      {
        kind: 'circle',
        x: x - offset * cos,
        z: z + offset * sin,
        radius: pillarRadius,
      },
      {
        kind: 'circle',
        x: x + offset * cos,
        z: z - offset * sin,
        radius: pillarRadius,
      },
    ];
  }
}
