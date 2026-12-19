import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import {
  createGantryAndCables,
  createHazardStripeTexture,
  createHazardTrim,
} from '../engine/environment';
import { PLAYER_RADIUS, type PlayerState } from '../engine/playerController';
import { BaseCyberRoom, clampNumber } from './baseRoom';
import type { InspectCameraPose, QualityMode, RoomParamValue } from './types';

interface ExplodablePart {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeDir: THREE.Vector3;
  distance: number;
}

interface SpringCrate {
  group: THREE.Group;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hitCooldown: number;
}

interface SparkSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const ARENA_RADIUS = 15.5;
const CRATE_RADIUS = 0.68;
const SPARK_POOL_SIZE = 48;

export class CyberfixRigRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'cyberfix';
  public readonly spawn = { x: 0, z: 7.8, yaw: Math.PI };
  public readonly bounds: RoomBounds = { kind: 'circle', radius: ARENA_RADIUS };

  private explodeAssembly = 0;
  private wireframe = false;
  private currentExplode = 0;

  private rigPivot: THREE.Group | null = null;
  private turntableRing: THREE.Mesh | null = null;
  private scanPlane: THREE.Mesh | null = null;
  private explodableParts: ExplodablePart[] = [];
  private wireframeMaterials: THREE.MeshStandardMaterial[] = [];
  private crates: SpringCrate[] = [];

  private sparkPosAttr: THREE.BufferAttribute | null = null;
  private sparkPool: SparkSlot[] = [];
  private sparkCursor = 0;

  constructor() {
    super();

    // Central holographic turntable plinth
    this.colliders.push({ kind: 'circle', x: 0, z: 0, radius: 2.45 });

    // Workshop structural corner columns
    const colCoords: ReadonlyArray<readonly [number, number]> = [
      [-9.8, -8.4],
      [9.8, -8.4],
      [-9.8, 6.8],
      [9.8, 6.8],
    ];
    for (const [cx, cz] of colCoords) {
      this.colliders.push({ kind: 'circle', x: cx, z: cz, radius: 0.72 });
    }

    // Inspect pedestal & zone
    this.colliders.push({ kind: 'circle', x: 4.5, z: 4.8, radius: 0.72 });
    this.inspectZone = {
      id: 'inspect-cyberfix',
      kind: 'inspect',
      x: 4.5,
      z: 4.8,
      radius: 2.4,
      label: 'INSPECT CYBERFIX RIG',
    };
    this.inspectCamera = {
      pos: [3.6, 3.8, 5.2],
      target: [0, 2.35, 0],
    } satisfies InspectCameraPose;

    this.registerReturnPortal(11.4, 0.94, -6.0, Math.atan2(6.0, -11.4));
  }

  public setParam(key: string, value: RoomParamValue): void {
    if (
      key === 'explodeAssembly' &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      this.explodeAssembly = clampNumber(value, 0, 1);
      return;
    }
    if (key === 'wireframe' && typeof value === 'boolean') {
      this.wireframe = value;
      this.applyWireframe();
    }
  }

  public getParams(): Record<string, RoomParamValue> {
    return {
      explodeAssembly: this.explodeAssembly,
      wireframe: this.wireframe,
    };
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.cyberfix;
    this.currentExplode = this.explodeAssembly;

    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#04090c',
      fogColor: '#050e12',
      fogDensity: 0.019,
      floorPrimary: meta.accent,
      floorSecondary: meta.secondary,
      skylineAccents: [meta.accent, meta.secondary],
      rainCountHigh: 280,
      rainCountEco: 120,
      rainRadius: 23,
      rimColor: meta.accent,
      rimIntensity: 0.9,
    });

    this.buildArenaPerimeterTrim(meta.accent, 8);
    this.buildGarageColumnsAndGantry();
    this.buildTurntableAndRig();
    this.buildSpringCrates();
    this.buildSparkPool();
    this.buildInspectPedestalVisual(meta.accent, 'CYBERFIX RIG', -0.68);
    this.buildReturnGate(meta.accent);

    this.applyExplodePositions(this.currentExplode);
    this.applyWireframe();
  }

  protected onUpdate(
    dt: number,
    elapsed: number,
    player: PlayerState,
    _quality: QualityMode,
  ): void {
    // Interpolate exploded assembly separation cleanly
    if (dt > 0) {
      const alpha = 1 - Math.exp(-12 * dt);
      this.currentExplode += (this.explodeAssembly - this.currentExplode) * alpha;
    } else {
      this.currentExplode = this.explodeAssembly;
    }
    this.applyExplodePositions(this.currentExplode);

    if (this.rigPivot) {
      this.rigPivot.rotation.y = elapsed * 0.42;
      this.rigPivot.position.y = 2.35 + Math.sin(elapsed * 2.1) * 0.09;
    }

    if (this.turntableRing) {
      this.turntableRing.rotation.z = -elapsed * 0.55;
    }

    if (this.scanPlane) {
      this.scanPlane.position.y = 2.35 + Math.sin(elapsed * 2.4) * 1.15;
    }

    // Update 6 spring-reactive neon crates
    const hitDist = CRATE_RADIUS + PLAYER_RADIUS;
    for (let i = 0; i < this.crates.length; i += 1) {
      const crate = this.crates[i];
      crate.hitCooldown = Math.max(0, crate.hitCooldown - dt);

      const dx = crate.x - player.x;
      const dz = crate.z - player.z;
      const dist = Math.hypot(dx, dz);

      if (dist < hitDist && player.y < 1.35) {
        const nx = dist > 1e-4 ? dx / dist : Math.cos(i * 1.05);
        const nz = dist > 1e-4 ? dz / dist : Math.sin(i * 1.05);
        const overlap = hitDist - dist;
        crate.x += nx * overlap * 0.85;
        crate.z += nz * overlap * 0.85;

        if (crate.hitCooldown <= 0) {
          crate.vx += nx * 8.6 + player.vx * 0.35;
          crate.vz += nz * 8.6 + player.vz * 0.35;
          crate.hitCooldown = 0.22;
          this.spawnSparkBurst(crate.x, 0.58, crate.z);
        }
      }

      if (dt > 0) {
        const stiffness = 24.0;
        const damping = 6.2;
        const maxR = ARENA_RADIUS - 0.9;
        let remaining = dt;
        while (remaining > 0) {
          const step = Math.min(remaining, 0.05);
          const ax = -stiffness * (crate.x - crate.homeX) - damping * crate.vx;
          const az = -stiffness * (crate.z - crate.homeZ) - damping * crate.vz;
          crate.vx += ax * step;
          crate.vz += az * step;
          crate.x += crate.vx * step;
          crate.z += crate.vz * step;

          // Keep crates cleanly inside arena floor
          const r = Math.hypot(crate.x, crate.z);
          if (r > maxR) {
            crate.x = (crate.x / r) * maxR;
            crate.z = (crate.z / r) * maxR;
            crate.vx *= -0.45;
            crate.vz *= -0.45;
          }
          remaining -= step;
        }
      }

      const speed = Math.hypot(crate.vx, crate.vz);
      crate.group.position.set(
        crate.x,
        0.52 + Math.min(0.32, speed * 0.038),
        crate.z,
      );
      crate.group.rotation.z = -crate.vx * 0.05;
      crate.group.rotation.x = crate.vz * 0.05;
    }

    this.updateSparks(dt);
  }

  protected onDispose(): void {
    this.rigPivot = null;
    this.turntableRing = null;
    this.scanPlane = null;
    this.explodableParts = [];
    this.wireframeMaterials = [];
    this.crates = [];
    this.sparkPosAttr = null;
    this.sparkPool = [];
  }

  private buildGarageColumnsAndGantry(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#101521',
      roughness: 0.4,
      metalness: 0.78,
    });
    const mintNeon = new THREE.MeshStandardMaterial({
      color: '#10f5c4',
      emissive: '#10f5c4',
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });

    const colCoords: ReadonlyArray<readonly [number, number]> = [
      [-9.8, -8.4],
      [9.8, -8.4],
      [-9.8, 6.8],
      [9.8, 6.8],
    ];
    const colGeo = new THREE.CylinderGeometry(0.42, 0.56, 6.4, 8);
    const anchors: [number, number, number][] = [];

    for (const [cx, cz] of colCoords) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, 3.2, cz);
      this.root.add(col);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.04, 8, 16),
        mintNeon,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(cx, 5.2, cz);
      this.root.add(collar);

      anchors.push([cx, 6.3, cz]);
    }

    const gantry = createGantryAndCables(anchors, '#10f5c4');
    this.root.add(gantry);
  }

  private buildTurntableAndRig(): void {
    const hazardTrim = createHazardTrim(5.4, 5.4, '#10f5c4');
    this.root.add(hazardTrim);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#111623',
      roughness: 0.34,
      metalness: 0.82,
    });
    this.wireframeMaterials.push(chassisMat);

    const armorMat = new THREE.MeshStandardMaterial({
      color: '#171d2e',
      roughness: 0.28,
      metalness: 0.78,
    });
    this.wireframeMaterials.push(armorMat);

    const mintNeonMat = new THREE.MeshStandardMaterial({
      color: '#10f5c4',
      emissive: '#10f5c4',
      emissiveIntensity: 1.55,
      roughness: 0.2,
    });
    const crimsonNeonMat = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.35, 0.38, 16),
      chassisMat,
    );
    base.position.y = 0.19;
    this.root.add(base);

    this.turntableRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.18, 0.055, 8, 48),
      mintNeonMat,
    );
    this.turntableRing.rotation.x = Math.PI / 2;
    this.turntableRing.position.y = 0.4;
    this.root.add(this.turntableRing);

    // Holographic wireframe scan cage
    const cageMat = new THREE.MeshBasicMaterial({
      color: '#10f5c4',
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });
    const scanCage = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.2, 3.4),
      cageMat,
    );
    scanCage.position.y = 2.35;
    this.root.add(scanCage);

    const scanPlaneMat = new THREE.MeshBasicMaterial({
      color: '#10f5c4',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scanPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.3, 3.3),
      scanPlaneMat,
    );
    this.scanPlane.rotation.x = -Math.PI / 2;
    this.scanPlane.position.y = 2.35;
    this.root.add(this.scanPlane);

    // Articulated Multi-Part Cyber-Visor / Deck Hardware Rig
    this.rigPivot = new THREE.Group();
    this.rigPivot.name = 'CyberfixVisorRig';
    this.rigPivot.position.y = 2.35;
    this.root.add(this.rigPivot);

    // Core inner processor (stationary center)
    const innerCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      mintNeonMat,
    );
    this.rigPivot.add(innerCore);

    const coreDeck = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.64, 0.96),
      chassisMat,
    );
    this.rigPivot.add(coreDeck);

    const addExplodable = (
      obj: THREE.Object3D,
      base: [number, number, number],
      dir: [number, number, number],
      distance: number,
    ) => {
      const basePos = new THREE.Vector3(base[0], base[1], base[2]);
      const explodeDir = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
      obj.position.copy(basePos);
      this.rigPivot!.add(obj);
      this.explodableParts.push({ obj, basePos, explodeDir, distance });
    };

    // 1. Front armored visor brow shield
    const visorGroup = new THREE.Group();
    const visorPlate = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.44, 0.24),
      armorMat,
    );
    const visorGlowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.12, 0.26),
      crimsonNeonMat,
    );
    visorGroup.add(visorPlate, visorGlowStrip);
    addExplodable(visorGroup, [0, 0.12, 0.62], [0, 0.18, 1], 1.25);

    // 2 & 3. Left & Right optic lens pods
    for (const side of [-1, 1] as const) {
      const podGroup = new THREE.Group();
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.24, 0.34, 12),
        chassisMat,
      );
      housing.rotation.x = Math.PI / 2;
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.38, 12),
        mintNeonMat,
      );
      lens.rotation.x = Math.PI / 2;
      podGroup.add(housing, lens);
      addExplodable(
        podGroup,
        [side * 0.56, 0.08, 0.48],
        [side, 0.1, 0.55],
        1.15,
      );
    }

    // 4. Top heatsink fin array
    const heatsinkGroup = new THREE.Group();
    for (let f = -2; f <= 2; f += 1) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.34, 0.92),
        armorMat,
      );
      fin.position.x = f * 0.22;
      heatsinkGroup.add(fin);
    }
    const finRail = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.08, 0.14),
      mintNeonMat,
    );
    finRail.position.y = 0.16;
    heatsinkGroup.add(finRail);
    addExplodable(heatsinkGroup, [0, 0.54, -0.04], [0, 1, 0], 1.15);

    // 5 & 6. Side cyber-ear antenna modules
    for (const side of [-1, 1] as const) {
      const earGroup = new THREE.Group();
      const clampBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.46, 0.52),
        armorMat,
      );
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.72, 0.18),
        crimsonNeonMat,
      );
      blade.position.set(side * 0.08, 0.42, -0.08);
      blade.rotation.z = -side * 0.22;
      earGroup.add(clampBlock, blade);
      addExplodable(
        earGroup,
        [side * 0.68, 0.1, -0.05],
        [side, 0.45, -0.15],
        1.2,
      );
    }

    // 7. Rear neural capacitor pack
    const batteryGroup = new THREE.Group();
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.56, 0.36),
      armorMat,
    );
    const cellA = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.52, 10),
      mintNeonMat,
    );
    cellA.position.set(-0.22, 0, -0.14);
    const cellB = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.52, 10),
      crimsonNeonMat,
    );
    cellB.position.set(0.22, 0, -0.14);
    batteryGroup.add(pack, cellA, cellB);
    addExplodable(batteryGroup, [0, -0.04, -0.66], [0, -0.05, -1], 1.25);

    // 8. Lower jaw telemetry guard
    const jawGuard = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.26, 0.72),
      armorMat,
    );
    addExplodable(jawGuard, [0, -0.48, 0.18], [0, -1, 0.3], 0.95);

    const rigLight = new THREE.PointLight('#10f5c4', 2.8, 18, 1.3);
    rigLight.position.set(0, 3.8, 1.5);
    this.root.add(rigLight);
  }

  private buildSpringCrates(): void {
    const crateCoords: ReadonlyArray<readonly [number, number]> = [
      [-5.6, -2.8],
      [-6.2, 2.0],
      [-3.2, -6.0],
      [3.2, -6.0],
      [6.2, 2.0],
      [5.6, -2.8],
    ];

    const hazardTex = createHazardStripeTexture('#10f5c4', 2, 1);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#101522',
      roughness: 0.42,
      metalness: 0.75,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.48,
      metalness: 0.35,
    });
    const trimMatMint = new THREE.MeshStandardMaterial({
      color: '#10f5c4',
      emissive: '#10f5c4',
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const trimMatCrimson = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    const boxGeo = new THREE.BoxGeometry(1.02, 1.02, 1.02);
    const bandGeo = new THREE.BoxGeometry(1.06, 0.24, 1.06);
    const capGeo = new THREE.BoxGeometry(1.08, 0.1, 1.08);

    for (let i = 0; i < crateCoords.length; i += 1) {
      const [cx, cz] = crateCoords[i];
      const group = new THREE.Group();
      group.name = `SpringCrate_${i}`;
      group.position.set(cx, 0.52, cz);

      const core = new THREE.Mesh(boxGeo, bodyMat);
      const band = new THREE.Mesh(bandGeo, bandMat);
      const topTrim = new THREE.Mesh(
        capGeo,
        i % 2 === 0 ? trimMatMint : trimMatCrimson,
      );
      topTrim.position.y = 0.48;
      group.add(core, band, topTrim);

      this.root.add(group);
      this.crates.push({
        group,
        homeX: cx,
        homeZ: cz,
        x: cx,
        z: cz,
        vx: 0,
        vz: 0,
        hitCooldown: 0,
      });
    }
  }

  private buildSparkPool(): void {
    const positions = new Float32Array(SPARK_POOL_SIZE * 3);
    for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
      positions[i * 3 + 1] = -50;
      this.sparkPool.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.45,
      });
    }

    const geometry = new THREE.BufferGeometry();
    this.sparkPosAttr = new THREE.BufferAttribute(positions, 3);
    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.sparkPosAttr);

    const material = new THREE.PointsMaterial({
      color: '#10f5c4',
      size: 0.18,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const sparkPoints = new THREE.Points(geometry, material);
    sparkPoints.name = 'CrateSparkPool';
    sparkPoints.frustumCulled = false;
    this.root.add(sparkPoints);
  }

  private spawnSparkBurst(x: number, y: number, z: number): void {
    const burstCount = 10;
    for (let n = 0; n < burstCount; n += 1) {
      const slot = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL_SIZE;

      const angle = (n / burstCount) * Math.PI * 2 + (n % 2) * 0.3;
      const speed = 2.6 + (n % 4) * 1.1;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = 2.2 + (n % 3) * 1.2;
      slot.vz = Math.sin(angle) * speed;
      slot.life = 0;
      slot.maxLife = 0.42;
    }
  }

  private updateSparks(dt: number): void {
    if (!this.sparkPosAttr) {
      return;
    }
    const pos = this.sparkPosAttr.array as Float32Array;
    for (let i = 0; i < this.sparkPool.length; i += 1) {
      const slot = this.sparkPool[i];
      const idx = i * 3;
      if (!slot.active) {
        pos[idx + 1] = -50;
        continue;
      }
      if (dt > 0) {
        slot.life += dt;
        if (slot.life >= slot.maxLife) {
          slot.active = false;
          pos[idx + 1] = -50;
          continue;
        }
        slot.vy -= 14.0 * dt;
        slot.x += slot.vx * dt;
        slot.y = Math.max(0.05, slot.y + slot.vy * dt);
        slot.z += slot.vz * dt;
      }
      pos[idx] = slot.x;
      pos[idx + 1] = slot.y;
      pos[idx + 2] = slot.z;
    }
    this.sparkPosAttr.needsUpdate = true;
  }

  private applyExplodePositions(factor: number): void {
    for (const part of this.explodableParts) {
      part.obj.position
        .copy(part.basePos)
        .addScaledVector(part.explodeDir, factor * part.distance);
    }
  }

  private applyWireframe(): void {
    for (const mat of this.wireframeMaterials) {
      mat.wireframe = this.wireframe;
    }
  }
}
