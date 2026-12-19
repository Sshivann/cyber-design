import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import { createGantryAndCables, createHazardTrim } from '../engine/environment';
import type { PlayerState } from '../engine/playerController';
import { BaseCyberRoom } from './baseRoom';
import type { QualityMode, RoomParamValue } from './types';

interface GatePlacement {
  targetRoom: Exclude<RoomId, 'nexus'>;
  x: number;
  z: number;
  rotationY: number;
}

interface SecurityDrone {
  group: THREE.Group;
  rotorLeft: THREE.Mesh;
  rotorRight: THREE.Mesh;
  scanCone: THREE.Mesh;
  orbitA: number;
  orbitB: number;
  baseY: number;
  speed: number;
  phase: number;
}

const HUB_RADIUS = 17;
const GATE_RADIUS = 13.4;

const GATE_ANGLES: Record<Exclude<RoomId, 'nexus'>, number> = {
  akira: -1.08,
  katana: 0,
  vortex: 1.08,
  cyberfix: -2.06,
  signal: 2.06,
};

export class NexusHubRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'nexus';
  public readonly spawn = { x: 0, z: 5.5, yaw: Math.PI };
  public readonly bounds: RoomBounds = { kind: 'circle', radius: HUB_RADIUS };

  private readonly gatePlacements: GatePlacement[] = [];
  private reactorCore: THREE.Mesh | null = null;
  private reactorInnerCore: THREE.Mesh | null = null;
  private reactorRings: THREE.Mesh[] = [];
  private drones: SecurityDrone[] = [];
  private coreLight: THREE.PointLight | null = null;

  constructor() {
    super();

    this.colliders.push({ kind: 'circle', x: 0, z: 0, radius: 1.85 });

    for (const portalMeta of PORTFOLIO_CONFIG.rooms.nexus.portals) {
      if (portalMeta.targetRoom === 'nexus') {
        continue;
      }
      const angle = GATE_ANGLES[portalMeta.targetRoom];
      const gx = Math.sin(angle) * GATE_RADIUS;
      const gz = -Math.cos(angle) * GATE_RADIUS;
      const rotationY = Math.atan2(this.spawn.x - gx, this.spawn.z - gz);

      this.gatePlacements.push({
        targetRoom: portalMeta.targetRoom,
        x: gx,
        z: gz,
        rotationY,
      });

      this.portals.push({
        id: portalMeta.targetRoom,
        kind: portalMeta.targetRoom,
        x: gx,
        z: gz,
        radius: 2.1,
        label: `SECTOR ${portalMeta.sectorCode} // ${portalMeta.label}`,
      });

      this.colliders.push(
        ...BaseCyberRoom.createGatePillarColliders(gx, gz, rotationY, 1),
      );
    }

    const padCoords: ReadonlyArray<readonly [number, number]> = [
      [-5.4, -9.2],
      [5.4, -9.2],
      [-9.6, 0.2],
      [9.6, 0.2],
    ];
    for (const [px, pz] of padCoords) {
      this.jumpPads.push({ x: px, z: pz, radius: 1.35, boost: 14.5 });
    }
  }

  public setParam(_key: string, _value: RoomParamValue): void {
    // Nexus Hub has no interactive drawer parameters.
  }

  public getParams(): Record<string, RoomParamValue> {
    return {};
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.nexus;
    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#04060f',
      fogColor: '#050814',
      fogDensity: 0.017,
      floorPrimary: meta.accent,
      floorSecondary: meta.secondary,
      skylineAccents: [meta.accent, meta.secondary],
      rainCountHigh: 420,
      rainCountEco: 180,
      rainRadius: 26,
      rimColor: meta.secondary,
      rimIntensity: 0.85,
    });

    this.buildArenaPerimeterTrim('#00f0ff', 8);
    this.buildCentralReactor();

    const orderedPlacements = [...this.gatePlacements].sort(
      (a, b) => GATE_ANGLES[a.targetRoom] - GATE_ANGLES[b.targetRoom],
    );
    const mastGeo = new THREE.CylinderGeometry(0.065, 0.085, 5.95, 8);
    const mastMat = new THREE.MeshStandardMaterial({
      color: '#131724',
      roughness: 0.45,
      metalness: 0.72,
    });

    const gantryAnchors: [number, number, number][] = [];
    for (const placement of orderedPlacements) {
      const portalMeta = meta.portals.find(
        (p) => p.targetRoom === placement.targetRoom,
      );
      const zone = this.portals.find((p) => p.kind === placement.targetRoom);
      if (!portalMeta || !zone) {
        continue;
      }

      this.buildPortalGateVisual(zone, {
        sectorCode: portalMeta.sectorCode,
        title: portalMeta.label,
        subtitle: portalMeta.subtitle,
        accent: portalMeta.accent,
        rotationY: placement.rotationY,
        scale: 1,
      });

      this.buildFloorConduitStrip(
        placement.x,
        placement.z,
        portalMeta.accent,
      );

      const anchorX = placement.x * 1.045;
      const anchorZ = placement.z * 1.045;
      const mast = new THREE.Mesh(mastGeo, mastMat);
      mast.position.set(anchorX, 2.975, anchorZ);
      this.root.add(mast);

      gantryAnchors.push([anchorX, 5.95, anchorZ]);
    }

    const gantry = createGantryAndCables(gantryAnchors, meta.secondary);
    this.root.add(gantry);

    this.buildJumpPadVisuals(meta.secondary);
    this.buildSecurityDrones();
  }

  protected onUpdate(
    dt: number,
    elapsed: number,
    player: PlayerState,
    _quality: QualityMode,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.1);

    if (this.reactorCore) {
      this.reactorCore.rotation.y = elapsed * 0.65;
      this.reactorCore.rotation.x = Math.sin(elapsed * 1.1) * 0.22;
      this.reactorCore.position.y = 2.65 + Math.sin(elapsed * 2.2) * 0.14;
      this.reactorCore.scale.setScalar(1 + pulse * 0.08);
    }

    if (this.reactorInnerCore) {
      this.reactorInnerCore.rotation.y = -elapsed * 1.2;
      this.reactorInnerCore.rotation.z = elapsed * 0.7;
      this.reactorInnerCore.position.y = 2.65 + Math.sin(elapsed * 2.2) * 0.14;
    }

    for (let i = 0; i < this.reactorRings.length; i += 1) {
      const ring = this.reactorRings[i];
      const dir = i % 2 === 0 ? 1 : -1;
      ring.rotation.y = elapsed * (0.55 + i * 0.25) * dir;
      ring.rotation.x = Math.PI / 2 + Math.sin(elapsed * 1.2 + i) * 0.26;
    }

    if (this.coreLight) {
      const distToCenter = Math.hypot(player.x, player.z);
      const proximityBoost = Math.max(0, 1 - distToCenter / 8) * 1.4;
      this.coreLight.intensity = 2.6 + pulse * 1.1 + proximityBoost;
    }

    for (const drone of this.drones) {
      const t = elapsed * drone.speed + drone.phase;
      const nx = Math.sin(t) * drone.orbitA;
      const nz = Math.sin(t * 2) * drone.orbitB;
      const nextT = t + Math.max(dt, 0.016) * drone.speed;
      const dx = Math.sin(nextT) * drone.orbitA - nx;
      const dz = Math.sin(nextT * 2) * drone.orbitB - nz;

      drone.group.position.set(
        nx,
        drone.baseY + Math.sin(elapsed * 2.6 + drone.phase) * 0.35,
        nz,
      );
      if (Math.hypot(dx, dz) > 1e-4) {
        drone.group.rotation.y = Math.atan2(dx, dz);
      }
      drone.group.rotation.z = Math.sin(t * 2) * 0.14;
      drone.rotorLeft.rotation.y = elapsed * 18;
      drone.rotorRight.rotation.y = -elapsed * 18;
      const coneMat = drone.scanCone.material as THREE.MeshBasicMaterial;
      coneMat.opacity = 0.09 + 0.06 * Math.sin(elapsed * 4.5 + drone.phase);
    }
  }

  protected onDispose(): void {
    this.reactorCore = null;
    this.reactorInnerCore = null;
    this.reactorRings = [];
    this.drones = [];
    this.coreLight = null;
  }

  private buildCentralReactor(): void {
    const reactorGroup = new THREE.Group();
    reactorGroup.name = 'NexusReactorCore';

    const hazardTrim = createHazardTrim(3.6, 3.6, '#ff2a55');
    reactorGroup.add(hazardTrim);

    const carbonMat = new THREE.MeshStandardMaterial({
      color: '#101423',
      roughness: 0.38,
      metalness: 0.78,
    });
    const cyanNeonMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.2,
    });
    const crimsonNeonMat = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.2,
    });

    const baseTier = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.72, 0.42, 8),
      carbonMat,
    );
    baseTier.position.y = 0.21;
    reactorGroup.add(baseTier);

    const midTier = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.25, 0.48, 8),
      carbonMat,
    );
    midTier.position.y = 0.66;
    reactorGroup.add(midTier);

    const collarRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.045, 8, 32),
      cyanNeonMat,
    );
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 0.92;
    reactorGroup.add(collarRing);

    const beamMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const verticalBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.48, 6.2, 16, 1, true),
      beamMat,
    );
    verticalBeam.position.y = 3.6;
    reactorGroup.add(verticalBeam);

    const outerCageMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 1.7,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
    });
    this.reactorCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.92, 0),
      outerCageMat,
    );
    this.reactorCore.position.y = 2.65;
    reactorGroup.add(this.reactorCore);

    this.reactorInnerCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.48, 0),
      crimsonNeonMat,
    );
    this.reactorInnerCore.position.y = 2.65;
    reactorGroup.add(this.reactorInnerCore);

    for (let i = 0; i < 2; i += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.32 + i * 0.34, 0.036, 8, 36),
        i === 0 ? crimsonNeonMat : cyanNeonMat,
      );
      ring.position.y = 2.65;
      ring.rotation.x = Math.PI / 2;
      reactorGroup.add(ring);
      this.reactorRings.push(ring);
    }

    this.coreLight = new THREE.PointLight('#00f0ff', 3.0, 22, 1.4);
    this.coreLight.position.set(0, 3.2, 0);
    reactorGroup.add(this.coreLight);

    this.root.add(reactorGroup);
  }

  private buildFloorConduitStrip(
    targetX: number,
    targetZ: number,
    accentHex: string,
  ): void {
    const startR = 1.95;
    const endR = Math.hypot(targetX, targetZ) - 1.5;
    const length = Math.max(1, endR - startR);
    const angle = Math.atan2(targetX, targetZ);

    const conduitMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.65,
    });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.14, length), conduitMat);
    const midR = startR + length * 0.5;
    strip.rotation.x = -Math.PI / 2;
    strip.rotation.z = angle;
    strip.position.set(
      Math.sin(angle) * midR,
      0.014,
      Math.cos(angle) * midR,
    );
    strip.userData.walkableFloor = true;
    this.root.add(strip);
  }

  private buildSecurityDrones(): void {
    const specs = [
      { accent: '#ff2a55', orbitA: 9.8, orbitB: 5.2, baseY: 6.4, speed: 0.38, phase: 0.2 },
      { accent: '#00f0ff', orbitA: 8.2, orbitB: 6.4, baseY: 7.5, speed: -0.32, phase: 3.1 },
    ];

    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#111624',
      roughness: 0.35,
      metalness: 0.8,
    });
    const hullGeo = new THREE.BoxGeometry(0.9, 0.28, 1.25);
    const rotorGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.04, 12);
    const eyeGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const coneGeo = new THREE.CylinderGeometry(0.08, 1.35, 3.8, 14, 1, true);

    for (const spec of specs) {
      const group = new THREE.Group();
      group.name = 'CyberSecurityDrone';

      const hull = new THREE.Mesh(hullGeo, bodyMat);
      group.add(hull);

      const accentMat = new THREE.MeshStandardMaterial({
        color: spec.accent,
        emissive: spec.accent,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      });

      const eye = new THREE.Mesh(eyeGeo, accentMat);
      eye.position.set(0, -0.02, 0.62);
      group.add(eye);

      const rotorLeft = new THREE.Mesh(rotorGeo, accentMat);
      rotorLeft.position.set(-0.66, 0.14, 0);
      group.add(rotorLeft);

      const rotorRight = new THREE.Mesh(rotorGeo, accentMat);
      rotorRight.position.set(0.66, 0.14, 0);
      group.add(rotorRight);

      const scanMat = new THREE.MeshBasicMaterial({
        color: spec.accent,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const scanCone = new THREE.Mesh(coneGeo, scanMat);
      scanCone.position.set(0, -2.0, 0.18);
      group.add(scanCone);

      this.root.add(group);
      this.drones.push({
        group,
        rotorLeft,
        rotorRight,
        scanCone,
        orbitA: spec.orbitA,
        orbitB: spec.orbitB,
        baseY: spec.baseY,
        speed: spec.speed,
        phase: spec.phase,
      });
    }
  }
}
