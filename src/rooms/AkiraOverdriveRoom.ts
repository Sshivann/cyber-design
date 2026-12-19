import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import { createGantryAndCables, createHazardTrim } from '../engine/environment';
import type { PlayerState } from '../engine/playerController';
import { createAkiraCoreShaderMaterial } from '../engine/shaders';
import { BaseCyberRoom, clampNumber } from './baseRoom';
import type { InspectCameraPose, QualityMode, RoomParamValue } from './types';

type AkiraPaletteKey = 'CRIMSON-CYAN' | 'SOLAR-AMBER' | 'ACID-VIOLET';

interface PaletteSpec {
  primary: string;
  secondary: string;
  mix: number;
}

const AKIRA_PALETTES: Record<AkiraPaletteKey, PaletteSpec> = {
  'CRIMSON-CYAN': { primary: '#ff2a55', secondary: '#00f0ff', mix: 0.0 },
  'SOLAR-AMBER': { primary: '#ff7b00', secondary: '#fcee0a', mix: 0.55 },
  'ACID-VIOLET': { primary: '#b829ff', secondary: '#10f5c4', mix: 1.0 },
};

const ARENA_RADIUS = 15.5;
const CORE_HEIGHT = 3.55;

export class AkiraOverdriveRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'akira';
  public readonly spawn = { x: 0, z: 7.5, yaw: Math.PI };
  public readonly bounds: RoomBounds = { kind: 'circle', radius: ARENA_RADIUS };

  private overdrive = 1.0;
  private glitchWarp = 0.35;
  private palette: AkiraPaletteKey = 'CRIMSON-CYAN';

  private coreMaterial: THREE.ShaderMaterial | null = null;
  private coreMesh: THREE.Mesh | null = null;
  private gyroRings: THREE.Group[] = [];
  private ringMaterials: THREE.MeshStandardMaterial[] = [];
  private coreLight: THREE.PointLight | null = null;
  private pulseRingMesh: THREE.Mesh | null = null;

  constructor() {
    super();

    // Central containment plinth collider
    this.colliders.push({ kind: 'circle', x: 0, z: 0, radius: 2.05 });

    // 4 outer containment gantry pylons
    const pylonOffsets: ReadonlyArray<readonly [number, number]> = [
      [-9.2, -7.2],
      [9.2, -7.2],
      [-9.2, 6.4],
      [9.2, 6.4],
    ];
    for (const [px, pz] of pylonOffsets) {
      this.colliders.push({ kind: 'circle', x: px, z: pz, radius: 0.78 });
    }

    // Inspect pedestal & zone
    this.colliders.push({ kind: 'circle', x: 4.2, z: 4.6, radius: 0.72 });
    this.inspectZone = {
      id: 'inspect-akira',
      kind: 'inspect',
      x: 4.2,
      z: 4.6,
      radius: 2.4,
      label: 'INSPECT AKIRA CORE',
    };
    this.inspectCamera = {
      pos: [0, 4.4, 8.2],
      target: [0, 3.35, 0],
    } satisfies InspectCameraPose;

    // 2 jump pads flanking the containment core
    this.jumpPads.push(
      { x: -6.8, z: -1.2, radius: 1.35, boost: 15.0 },
      { x: 6.8, z: -1.2, radius: 1.35, boost: 15.0 },
    );

    this.registerReturnPortal(11.2, 0.94, -6.2, Math.atan2(6.2, -11.2));
  }

  public setParam(key: string, value: RoomParamValue): void {
    if (key === 'overdrive' && typeof value === 'number' && Number.isFinite(value)) {
      this.overdrive = clampNumber(value, 0.2, 2.5);
      this.applyParams();
      return;
    }
    if (key === 'glitchWarp' && typeof value === 'number' && Number.isFinite(value)) {
      this.glitchWarp = clampNumber(value, 0, 1.5);
      this.applyParams();
      return;
    }
    if (key === 'palette' && typeof value === 'string') {
      if (Object.prototype.hasOwnProperty.call(AKIRA_PALETTES, value)) {
        this.palette = value as AkiraPaletteKey;
        this.applyParams();
      }
    }
  }

  public getParams(): Record<string, RoomParamValue> {
    return {
      overdrive: this.overdrive,
      glitchWarp: this.glitchWarp,
      palette: this.palette,
    };
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.akira;
    const activePalette = AKIRA_PALETTES[this.palette];

    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#05040d',
      fogColor: '#080514',
      fogDensity: 0.019,
      floorPrimary: activePalette.primary,
      floorSecondary: activePalette.secondary,
      skylineAccents: [meta.accent, meta.secondary],
      rainCountHigh: 320,
      rainCountEco: 130,
      rainRadius: 23,
      rimColor: activePalette.primary,
      rimIntensity: 0.9,
    });

    this.buildArenaPerimeterTrim(activePalette.primary, 8);
    this.buildContainmentChamber();
    this.buildJumpPadVisuals(activePalette.secondary);
    this.buildInspectPedestalVisual(activePalette.secondary, 'AKIRA CORE', -0.65);
    this.buildReturnGate(meta.accent);
    this.applyParams();
  }

  protected onUpdate(
    _dt: number,
    elapsed: number,
    player: PlayerState,
    _quality: QualityMode,
  ): void {
    if (this.coreMaterial) {
      this.coreMaterial.uniforms.uTime.value = elapsed;
    }

    const glitchJitter =
      this.glitchWarp > 0.05 && Math.sin(elapsed * 29.0) > 0.92
        ? (Math.sin(elapsed * 87.0) * 0.06 * this.glitchWarp)
        : 0;

    if (this.coreMesh) {
      this.coreMesh.rotation.y = elapsed * (0.42 * this.overdrive);
      this.coreMesh.position.set(
        glitchJitter,
        CORE_HEIGHT + Math.sin(elapsed * 1.9) * 0.1,
        0,
      );
    }

    const spinRate = 0.55 + this.overdrive * 0.75;
    for (let i = 0; i < this.gyroRings.length; i += 1) {
      const ringGroup = this.gyroRings[i];
      const sign = i % 2 === 0 ? 1 : -1;
      ringGroup.rotation.x = elapsed * spinRate * (0.65 + i * 0.25) * sign + i * 0.8;
      ringGroup.rotation.y = elapsed * spinRate * (0.45 + i * 0.3) * -sign;
      ringGroup.rotation.z = Math.sin(elapsed * (0.8 + i * 0.2)) * 0.35 + glitchJitter;
    }

    if (this.pulseRingMesh) {
      const pulsePhase = Math.max(0, 1 - player.lastPulseAge / 0.8);
      const pulseMat = this.pulseRingMesh.material as THREE.MeshBasicMaterial;
      pulseMat.opacity = 0.25 + pulsePhase * 0.65;
      this.pulseRingMesh.scale.setScalar(1 + pulsePhase * 0.35);
    }

    if (this.coreLight) {
      const pulseBoost = player.lastPulseAge < 0.4 ? (1 - player.lastPulseAge / 0.4) * 1.5 : 0;
      this.coreLight.intensity = 2.5 + this.overdrive * 1.3 + pulseBoost;
    }
  }

  protected onDispose(): void {
    this.coreMaterial = null;
    this.coreMesh = null;
    this.gyroRings = [];
    this.ringMaterials = [];
    this.coreLight = null;
    this.pulseRingMesh = null;
  }

  private buildContainmentChamber(): void {
    const activePalette = AKIRA_PALETTES[this.palette];

    const hazardTrim = createHazardTrim(4.6, 4.6, activePalette.primary);
    this.root.add(hazardTrim);

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#111524',
      roughness: 0.34,
      metalness: 0.82,
    });

    const basePedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.95, 0.48, 8),
      metalMat,
    );
    basePedestal.position.y = 0.24;
    this.root.add(basePedestal);

    // Floor electromagnetic resonance collar
    const pulseMat = new THREE.MeshBasicMaterial({
      color: activePalette.secondary,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pulseRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.42, 48),
      pulseMat,
    );
    this.pulseRingMesh.rotation.x = -Math.PI / 2;
    this.pulseRingMesh.position.y = 0.025;
    this.root.add(this.pulseRingMesh);

    // Vertex-displaced GLSL plasma core
    this.coreMaterial = createAkiraCoreShaderMaterial(
      activePalette.primary,
      activePalette.secondary,
    );
    this.coreMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.48, 5),
      this.coreMaterial,
    );
    this.coreMesh.name = 'AkiraPlasmaCore';
    this.coreMesh.position.y = CORE_HEIGHT;
    this.root.add(this.coreMesh);

    // 3 counter-rotating gyroscopic containment rings
    const ringRadii = [2.25, 2.75, 3.25];
    for (let i = 0; i < ringRadii.length; i += 1) {
      const r = ringRadii[i];
      const ringGroup = new THREE.Group();
      ringGroup.position.y = CORE_HEIGHT;

      const accent = i % 2 === 0 ? activePalette.primary : activePalette.secondary;
      const ringMat = new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 1.45,
        roughness: 0.22,
        metalness: 0.3,
      });
      this.ringMaterials.push(ringMat);

      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.055, 10, 56),
        ringMat,
      );
      ringGroup.add(torus);

      // Structural stabilizer clamps on each gyro ring
      const clampGeo = new THREE.BoxGeometry(0.24, 0.16, 0.3);
      for (let c = 0; c < 4; c += 1) {
        const theta = (c / 4) * Math.PI * 2;
        const clampMesh = new THREE.Mesh(clampGeo, metalMat);
        clampMesh.position.set(Math.cos(theta) * r, Math.sin(theta) * r, 0);
        clampMesh.rotation.z = theta;
        ringGroup.add(clampMesh);
      }

      this.root.add(ringGroup);
      this.gyroRings.push(ringGroup);
    }

    // 4 industrial containment pylons + overhead gantry cables
    const pylonCoords: ReadonlyArray<readonly [number, number]> = [
      [-9.2, -7.2],
      [9.2, -7.2],
      [-9.2, 6.4],
      [9.2, 6.4],
    ];
    const pylonGeo = new THREE.CylinderGeometry(0.42, 0.62, 6.8, 8);
    const gantryAnchors: [number, number, number][] = [];

    for (let i = 0; i < pylonCoords.length; i += 1) {
      const [px, pz] = pylonCoords[i];
      const pylon = new THREE.Mesh(pylonGeo, metalMat);
      pylon.position.set(px, 3.4, pz);
      this.root.add(pylon);

      const bandMat = this.ringMaterials[i % this.ringMaterials.length];
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.04, 8, 16),
        bandMat,
      );
      band.rotation.x = Math.PI / 2;
      band.position.set(px, 5.4, pz);
      this.root.add(band);

      gantryAnchors.push([px, 6.6, pz]);
    }

    const gantry = createGantryAndCables(gantryAnchors, activePalette.secondary);
    this.root.add(gantry);

    this.coreLight = new THREE.PointLight(activePalette.primary, 3.6, 24, 1.3);
    this.coreLight.position.set(0, CORE_HEIGHT, 0);
    this.root.add(this.coreLight);
  }

  private applyParams(): void {
    const active = AKIRA_PALETTES[this.palette];

    if (this.coreMaterial) {
      this.coreMaterial.uniforms.uOverdrive.value = this.overdrive;
      this.coreMaterial.uniforms.uGlitch.value = this.glitchWarp;
      this.coreMaterial.uniforms.uPaletteMix.value = active.mix;
      this.coreMaterial.uniforms.uPrimary.value.set(active.primary);
      this.coreMaterial.uniforms.uSecondary.value.set(active.secondary);
    }

    if (this.floorMaterial) {
      this.floorMaterial.uniforms.uPrimary.value.set(active.primary);
      this.floorMaterial.uniforms.uSecondary.value.set(active.secondary);
    }

    for (let i = 0; i < this.ringMaterials.length; i += 1) {
      const mat = this.ringMaterials[i];
      const color = i % 2 === 0 ? active.primary : active.secondary;
      mat.color.set(color);
      mat.emissive.set(color);
      mat.emissiveIntensity = 1.2 + this.overdrive * 0.45;
    }

    if (this.pulseRingMesh) {
      (this.pulseRingMesh.material as THREE.MeshBasicMaterial).color.set(
        active.secondary,
      );
    }

    if (this.coreLight) {
      this.coreLight.color.set(active.primary);
    }
  }
}
