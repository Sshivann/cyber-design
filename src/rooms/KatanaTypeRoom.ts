import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import { createCanvasTexture, createHazardTrim } from '../engine/environment';
import type { PlayerState } from '../engine/playerController';
import { BaseCyberRoom, clampNumber } from './baseRoom';
import type { InspectCameraPose, QualityMode, RoomParamValue } from './types';

interface ScrollingBillboard {
  texture: THREE.Texture;
  material: THREE.MeshBasicMaterial;
  axis: 'x' | 'y';
  rateScale: number;
  baseOpacity: number;
  phase: number;
}

interface TempoPlate {
  x: number;
  z: number;
  radius: number;
  cadenceMultiplier: number;
  ringMesh: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  energy: number;
  wasInside: boolean;
}

interface SearchlightRig {
  pivot: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
  baseYaw: number;
  sweepAmp: number;
  speed: number;
  phase: number;
}

const HALF_WIDTH = 9.5;
const HALF_DEPTH = 16.5;

export class KatanaTypeRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'katana';
  public readonly spawn = { x: 0, z: 10.5, yaw: Math.PI };
  public readonly bounds: RoomBounds = {
    kind: 'rect',
    halfWidth: HALF_WIDTH,
    halfDepth: HALF_DEPTH,
  };

  private scrollSpeed = 0.8;
  private glitchFlicker = true;
  private wireframe = false;

  private billboards: ScrollingBillboard[] = [];
  private wireframeMaterials: THREE.MeshStandardMaterial[] = [];
  private tempoPlates: TempoPlate[] = [];
  private searchlights: SearchlightRig[] = [];
  private activeCadence = 1.0;
  private cadenceDecayTimer = 0;

  constructor() {
    super();

    // Left and right towering monolith wall rows
    const wallZs = [-9.5, -3.5, 2.5, 8.0];
    for (const wz of wallZs) {
      this.colliders.push(
        { kind: 'aabb', minX: -9.5, maxX: -6.8, minZ: wz - 1.5, maxZ: wz + 1.5 },
        { kind: 'aabb', minX: 6.8, maxX: 9.5, minZ: wz - 1.5, maxZ: wz + 1.5 },
      );
    }
    // North hero monolith arch backdrop
    this.colliders.push({
      kind: 'aabb',
      minX: -9.5,
      maxX: 9.5,
      minZ: -16.5,
      maxZ: -12.6,
    });

    // Inspect pedestal & zone
    this.colliders.push({ kind: 'circle', x: 3.8, z: 6.2, radius: 0.72 });
    this.inspectZone = {
      id: 'inspect-katana',
      kind: 'inspect',
      x: 3.8,
      z: 6.2,
      radius: 2.4,
      label: 'INSPECT KINETIC CANYON',
    };
    this.inspectCamera = {
      pos: [0, 4.6, 6.8],
      target: [0, 5.0, -9.5],
    } satisfies InspectCameraPose;

    this.registerReturnPortal(13.4, 0.94, -5.8, Math.atan2(5.8, -6.4));
  }

  public setParam(key: string, value: RoomParamValue): void {
    if (key === 'scrollSpeed' && typeof value === 'number' && Number.isFinite(value)) {
      this.scrollSpeed = clampNumber(value, -2.0, 2.0);
      return;
    }
    if (key === 'glitchFlicker' && typeof value === 'boolean') {
      this.glitchFlicker = value;
      return;
    }
    if (key === 'wireframe' && typeof value === 'boolean') {
      this.wireframe = value;
      this.applyWireframe();
    }
  }

  public getParams(): Record<string, RoomParamValue> {
    return {
      scrollSpeed: this.scrollSpeed,
      glitchFlicker: this.glitchFlicker,
      wireframe: this.wireframe,
    };
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.katana;
    this.activeCadence = 1.0;
    this.cadenceDecayTimer = 0;

    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#030711',
      fogColor: '#050b18',
      fogDensity: 0.018,
      floorPrimary: meta.accent,
      floorSecondary: meta.secondary,
      skylineAccents: [meta.accent, meta.secondary],
      rainCountHigh: 340,
      rainCountEco: 140,
      rainRadius: 24,
      rimColor: meta.secondary,
      rimIntensity: 0.85,
    });

    this.buildCanyonTrim();
    this.buildMonolithWalls();
    this.buildCurvedAndHeroBillboards();
    this.buildSweepingSearchlights();
    this.buildTempoTriggerPlates();
    this.buildInspectPedestalVisual(meta.accent, 'KATANA TYPE', -0.5);
    this.buildReturnGate(meta.accent);
    this.applyWireframe();
  }

  protected onUpdate(
    dt: number,
    elapsed: number,
    player: PlayerState,
    _quality: QualityMode,
  ): void {
    // Check player interaction with floor tempo plates
    for (const plate of this.tempoPlates) {
      const dist = Math.hypot(player.x - plate.x, player.z - plate.z);
      const inside = dist <= plate.radius && player.y <= 0.6;
      if (inside && !plate.wasInside) {
        plate.energy = 1.0;
        this.activeCadence = plate.cadenceMultiplier;
        this.cadenceDecayTimer = 3.2;
      } else if (inside) {
        plate.energy = Math.max(plate.energy, 0.75);
      }
      plate.wasInside = inside;
      plate.energy = Math.max(0, plate.energy - dt * 1.4);
      plate.padMat.emissiveIntensity = 1.15 + plate.energy * 2.2;
      plate.ringMesh.scale.setScalar(1 + plate.energy * 0.28);
      plate.ringMesh.rotation.z = elapsed * (0.9 + plate.energy * 2.5);
    }

    if (this.cadenceDecayTimer > 0) {
      this.cadenceDecayTimer = Math.max(0, this.cadenceDecayTimer - dt);
      if (this.cadenceDecayTimer === 0) {
        this.activeCadence = 1.0;
      }
    }

    const effectiveSpeed = this.scrollSpeed * this.activeCadence;

    // Scroll canvas typography billboards & apply optional glitch flicker
    for (const board of this.billboards) {
      const delta = effectiveSpeed * board.rateScale * dt * 0.38;
      if (delta !== 0) {
        if (board.axis === 'y') {
          board.texture.offset.y = (board.texture.offset.y + delta) % 1;
        } else {
          board.texture.offset.x = (board.texture.offset.x + delta) % 1;
        }
      }

      if (this.glitchFlicker) {
        const tick = Math.floor(elapsed * 18 + board.phase * 7);
        const hash = Math.abs(Math.sin(tick * 12.9898) * 43758.5453) % 1;
        board.material.opacity =
          hash > 0.92 ? board.baseOpacity * 0.42 : board.baseOpacity;
      } else {
        board.material.opacity = board.baseOpacity;
      }
    }

    // Sweep overhead canyon searchlights
    for (const light of this.searchlights) {
      const sweep = Math.sin(elapsed * light.speed + light.phase) * light.sweepAmp;
      light.pivot.rotation.y = light.baseYaw + sweep;
      light.pivot.rotation.x = 0.52 + Math.sin(elapsed * 0.9 + light.phase) * 0.14;
      light.beamMat.opacity =
        0.1 +
        0.05 * Math.sin(elapsed * 3.0 + light.phase) +
        (Math.abs(this.activeCadence) > 1.2 ? 0.05 : 0);
    }
  }

  protected onDispose(): void {
    this.billboards = [];
    this.wireframeMaterials = [];
    this.tempoPlates = [];
    this.searchlights = [];
  }

  private buildCanyonTrim(): void {
    const trim = createHazardTrim(HALF_WIDTH * 2 + 0.4, HALF_DEPTH * 2 + 0.4, '#fcee0a');
    this.root.add(trim);
  }

  private buildMonolithWalls(): void {
    const monolithMat = new THREE.MeshStandardMaterial({
      color: '#0a0e1b',
      roughness: 0.35,
      metalness: 0.8,
    });
    this.wireframeMaterials.push(monolithMat);

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 1.25,
      roughness: 0.25,
      metalness: 0.3,
    });
    this.wireframeMaterials.push(frameMat);

    const wallSpecs = [
      { z: -9.5, h: 11.5, label: 'KATANA // 02', sub: 'KINETIC MONOLITH', accent: '#00f0ff' },
      { z: -3.5, h: 9.8, label: 'SYNTACTIC GRID', sub: 'TYPE MATRIX', accent: '#fcee0a' },
      { z: 2.5, h: 10.6, label: 'NIGHT SIGNAL', sub: 'VECTOR CANYON', accent: '#00f0ff' },
      { z: 8.0, h: 8.4, label: 'OVERPASS // 02', sub: 'SECTOR ACCESS', accent: '#ff2a55' },
    ];

    const columnGeo = new THREE.BoxGeometry(2.4, 1, 2.8);

    for (let i = 0; i < wallSpecs.length; i += 1) {
      const spec = wallSpecs[i];
      for (const side of [-1, 1] as const) {
        const monolith = new THREE.Mesh(columnGeo, monolithMat);
        monolith.scale.y = spec.h;
        monolith.position.set(side * 8.15, spec.h * 0.5, spec.z);
        this.root.add(monolith);

        const tex = this.createVerticalTypeTexture(
          spec.label,
          spec.sub,
          side === -1 ? spec.accent : '#fcee0a',
        );
        const signMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.94,
          side: THREE.DoubleSide,
        });
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, spec.h * 0.72),
          signMat,
        );
        sign.position.set(side * 6.86, spec.h * 0.52, spec.z);
        sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        this.root.add(sign);

        this.billboards.push({
          texture: tex,
          material: signMat,
          axis: 'y',
          rateScale: side === -1 ? 1.0 : -0.85,
          baseOpacity: 0.94,
          phase: i * 0.9 + (side === 1 ? 0.5 : 0),
        });

        // Neon top crown strip
        const crown = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 0.14, 2.95),
          frameMat,
        );
        crown.position.set(side * 8.15, spec.h + 0.07, spec.z);
        this.root.add(crown);
      }
    }

    // Hero North Monolith Gatehouse
    const heroWall = new THREE.Mesh(
      new THREE.BoxGeometry(18.6, 13.5, 3.2),
      monolithMat,
    );
    heroWall.name = 'KatanaHeroWall';
    heroWall.position.set(0, 6.75, -14.8);
    this.root.add(heroWall);
  }

  private buildCurvedAndHeroBillboards(): void {
    // Hero kinetic billboard centered on the north monolith wall
    const heroTex = this.createHorizontalRibbonTexture(
      'KATANA // KINETIC TYPE // 02',
      'GEN-02 // STREET SIGNAGE // MOTION',
      '#00f0ff',
      '#fcee0a',
    );
    const heroMat = new THREE.MeshBasicMaterial({
      map: heroTex,
      transparent: true,
      opacity: 0.96,
    });
    const heroBanner = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 4.2), heroMat);
    heroBanner.name = 'KatanaHeroBanner';
    heroBanner.position.set(0, 6.8, -13.12);
    this.root.add(heroBanner);
    this.billboards.push({
      texture: heroTex,
      material: heroMat,
      axis: 'x',
      rateScale: 1.25,
      baseOpacity: 0.96,
      phase: 0.3,
    });

    // Two curved overhead holographic ticker ribbons spanning the canyon
    // Positioned & sized so arc apexes and cages clear heroBanner/heroWall and flanking monoliths.
    const ribbonSpecs = [
      { z: -5.2, y: 9.8, radius: 6.0, colorA: '#00f0ff', colorB: '#ff2a55', scale: 1.1 },
      { z: 0.6, y: 10.6, radius: 6.1, colorA: '#fcee0a', colorB: '#00f0ff', scale: -1.35 },
    ];

    for (let i = 0; i < ribbonSpecs.length; i += 1) {
      const spec = ribbonSpecs[i];
      const tex = this.createHorizontalRibbonTexture(
        'CYBERNETIC // TYPOGRAPHY // VECTOR STREAM',
        'NIGHT CITY // SECTOR 02 // REAL-TIME CANVAS',
        spec.colorA,
        spec.colorB,
      );
      // Cylinder arc spans theta 0.62*PI (+X right) -> 1.38*PI (-X left), viewed from inside:
      // flip horizontal UV mapping so text reads left-to-right from the canyon floor/inspect camera.
      tex.repeat.x = -1;
      tex.offset.x = 1;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });
      const arcGeo = new THREE.CylinderGeometry(
        spec.radius,
        spec.radius,
        1.75,
        32,
        1,
        true,
        Math.PI * 0.62,
        Math.PI * 0.76,
      );
      const ribbon = new THREE.Mesh(arcGeo, mat);
      ribbon.name = `KatanaTickerRibbon_${i}`;
      ribbon.position.set(0, spec.y, spec.z);
      this.root.add(ribbon);

      const cageMat = new THREE.MeshStandardMaterial({
        color: spec.colorA,
        emissive: spec.colorA,
        emissiveIntensity: 1.1,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      });
      const cage = new THREE.Mesh(arcGeo.clone(), cageMat);
      cage.name = `KatanaTickerCage_${i}`;
      cage.position.set(0, spec.y, spec.z);
      cage.scale.setScalar(1.015);
      this.root.add(cage);

      this.billboards.push({
        texture: tex,
        material: mat,
        axis: 'x',
        rateScale: spec.scale,
        baseOpacity: 0.88,
        phase: 1.7 + i,
      });
    }
  }

  private buildSweepingSearchlights(): void {
    const beamGeo = new THREE.CylinderGeometry(0.14, 2.75, 22, 16, 1, true);
    beamGeo.translate(0, -11, 0);

    const configs = [
      { x: -7.5, y: 11.4, z: -9.5, color: '#00f0ff', baseYaw: 0.4, speed: 0.72, phase: 0 },
      { x: 7.5, y: 11.4, z: -3.5, color: '#fcee0a', baseYaw: -0.45, speed: 0.88, phase: 2.1 },
    ];

    for (const cfg of configs) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, cfg.y, cfg.z);

      const beamMat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(beamGeo, beamMat);
      pivot.add(cone);

      const emitter = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 10),
        new THREE.MeshBasicMaterial({ color: cfg.color }),
      );
      pivot.add(emitter);

      this.root.add(pivot);
      this.searchlights.push({
        pivot,
        beamMat,
        baseYaw: cfg.baseYaw,
        sweepAmp: 0.75,
        speed: cfg.speed,
        phase: cfg.phase,
      });
    }
  }

  private buildTempoTriggerPlates(): void {
    const specs = [
      { x: -2.8, z: 2.5, radius: 1.45, color: '#00f0ff', cadence: 1.85 },
      { x: 2.8, z: -3.2, radius: 1.45, color: '#fcee0a', cadence: -1.8 },
      { x: 0, z: -8.8, radius: 1.55, color: '#ff2a55', cadence: 2.5 },
    ];

    for (const spec of specs) {
      const padMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 1.15,
        roughness: 0.25,
        metalness: 0.3,
      });

      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.radius * 0.85, spec.radius * 0.92, 0.08, 24),
        padMat,
      );
      disc.position.set(spec.x, 0.04, spec.z);
      disc.userData.walkableFloor = true;
      this.root.add(disc);

      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius * 0.98, 0.045, 8, 28),
        padMat,
      );
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.set(spec.x, 0.09, spec.z);
      ringMesh.userData.walkableFloor = true;
      this.root.add(ringMesh);

      this.tempoPlates.push({
        x: spec.x,
        z: spec.z,
        radius: spec.radius,
        cadenceMultiplier: spec.cadence,
        ringMesh,
        padMat,
        energy: 0,
        wasInside: false,
      });
    }
  }

  private applyWireframe(): void {
    for (const mat of this.wireframeMaterials) {
      mat.wireframe = this.wireframe;
    }
  }

  private createVerticalTypeTexture(
    title: string,
    subtitle: string,
    accentHex: string,
  ): THREE.Texture {
    const tex = createCanvasTexture(256, 768, (ctx, w, h) => {
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      // Repeating kinetic banner blocks
      const rowH = 128;
      for (let y = 0; y < h; y += rowH) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(20, y + 18, w - 40, 8);

        ctx.fillStyle = '#f3f7ff';
        ctx.font = '700 32px "Space Grotesk", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(title, w * 0.5, y + 66, w - 44);

        ctx.fillStyle = accentHex;
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText(subtitle, w * 0.5, y + 98, w - 44);
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createHorizontalRibbonTexture(
    headline: string,
    subline: string,
    primaryHex: string,
    secondaryHex: string,
  ): THREE.Texture {
    const tex = createCanvasTexture(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = '#040711';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = primaryHex;
      ctx.fillRect(0, 10, w, 6);
      ctx.fillStyle = secondaryHex;
      ctx.fillRect(0, h - 16, w, 6);

      ctx.fillStyle = '#f7f9ff';
      ctx.font = '700 54px "Space Grotesk", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(headline, 36, 122, w - 72);

      ctx.fillStyle = primaryHex;
      ctx.font = '600 24px "JetBrains Mono", monospace';
      ctx.fillText(subline, 38, 178, w - 76);

      // Cyber hazard chevron accents
      ctx.fillStyle = secondaryHex;
      for (let x = 24; x < w; x += 64) {
        ctx.fillRect(x, 28, 28, 10);
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }
}
