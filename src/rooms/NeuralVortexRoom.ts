import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import {
  createCanvasTexture,
  createGantryAndCables,
  createHazardTrim,
  createSeededRandom,
} from '../engine/environment';
import type { PlayerState } from '../engine/playerController';
import { BaseCyberRoom, clampNumber } from './baseRoom';
import type { InspectCameraPose, QualityMode, RoomParamValue } from './types';

type SwarmMode = 'ORBITAL' | 'NET BURST';

const ARENA_RADIUS = 16.0;
const ECO_PARTICLES = 3000;
const HIGH_PARTICLES = 6000;

export class NeuralVortexRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'vortex';
  public readonly spawn = { x: 0, z: 8.5, yaw: Math.PI };
  public readonly bounds: RoomBounds = { kind: 'circle', radius: ARENA_RADIUS };

  private swarmMode: SwarmMode = 'ORBITAL';
  private turbulence = 0.75;

  private readonly rackPositions: Array<{ x: number; z: number; angle: number }> = [];
  private particlePoints: THREE.Points | null = null;
  private particleCount = 0;
  private posAttr: THREE.BufferAttribute | null = null;
  private colorAttr: THREE.BufferAttribute | null = null;

  private baseAngles = new Float32Array(0);
  private baseRadii = new Float32Array(0);
  private baseHeights = new Float32Array(0);
  private orbitSpeeds = new Float32Array(0);
  private phases = new Float32Array(0);
  private impulseX = new Float32Array(0);
  private impulseY = new Float32Array(0);
  private impulseZ = new Float32Array(0);

  private coreCrystal: THREE.Mesh | null = null;
  private netLight: THREE.PointLight | null = null;
  private lastObservedPulseAge = 99;
  private lastObservedPulseX = Number.NaN;
  private lastObservedPulseZ = Number.NaN;
  private shockwaveFlash = 0;

  constructor() {
    super();

    // Central neural node plinth
    this.colliders.push({ kind: 'circle', x: 0, z: 0, radius: 1.45 });

    // Ring of 8 server-rack monoliths leaving south return corridor clear
    const rackAnglesDeg = [-148, -112, -72, -32, 32, 72, 112, 148];
    const rackRadius = 11.4;
    for (const deg of rackAnglesDeg) {
      const angle = (deg * Math.PI) / 180;
      const rx = Math.sin(angle) * rackRadius;
      const rz = -Math.cos(angle) * rackRadius;
      this.rackPositions.push({ x: rx, z: rz, angle });
      this.colliders.push({ kind: 'circle', x: rx, z: rz, radius: 0.85 });
    }

    // Inspect pedestal & zone
    this.colliders.push({ kind: 'circle', x: -4.8, z: 4.8, radius: 0.72 });
    this.inspectZone = {
      id: 'inspect-vortex',
      kind: 'inspect',
      x: -4.8,
      z: 4.8,
      radius: 2.4,
      label: 'INSPECT NEURAL VORTEX',
    };
    this.inspectCamera = {
      pos: [0, 5.2, 9.8],
      target: [0, 3.1, 0],
    } satisfies InspectCameraPose;

    this.registerReturnPortal(13.0, 0.94, -5.2, Math.atan2(5.2, -13.0));
  }

  public setParam(key: string, value: RoomParamValue): void {
    if (key === 'swarmMode' && typeof value === 'string') {
      if (value === 'ORBITAL' || value === 'NET BURST') {
        this.swarmMode = value;
      }
      return;
    }
    if (key === 'turbulence' && typeof value === 'number' && Number.isFinite(value)) {
      this.turbulence = clampNumber(value, 0.1, 2.0);
    }
  }

  public getParams(): Record<string, RoomParamValue> {
    return {
      swarmMode: this.swarmMode,
      turbulence: this.turbulence,
    };
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.vortex;
    this.lastObservedPulseAge = 99;
    this.lastObservedPulseX = Number.NaN;
    this.lastObservedPulseZ = Number.NaN;
    this.shockwaveFlash = 0;

    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#05030d',
      fogColor: '#090418',
      fogDensity: 0.02,
      floorPrimary: meta.accent,
      floorSecondary: meta.secondary,
      skylineAccents: [meta.accent, meta.secondary],
      rainCountHigh: 280,
      rainCountEco: 120,
      rainRadius: 23,
      rimColor: meta.secondary,
      rimIntensity: 0.9,
    });

    this.buildArenaPerimeterTrim(meta.accent, 10);
    this.buildServerChamber();
    this.buildVortexParticles(quality);
    this.buildInspectPedestalVisual(meta.accent, 'NEURAL VORTEX', 0.65);
    this.buildReturnGate(meta.accent);
  }

  protected onUpdate(
    dt: number,
    elapsed: number,
    player: PlayerState,
    quality: QualityMode,
  ): void {
    if (this.coreCrystal) {
      this.coreCrystal.rotation.y = elapsed * 0.95;
      this.coreCrystal.rotation.z = Math.sin(elapsed * 1.4) * 0.25;
      this.coreCrystal.position.y = 2.4 + Math.sin(elapsed * 2.1) * 0.15;
    }

    if (!this.particlePoints || !this.posAttr || !this.colorAttr) {
      return;
    }

    const activeCount = Math.min(
      this.particleCount,
      quality === 'eco' ? ECO_PARTICLES : HIGH_PARTICLES,
    );
    this.particlePoints.geometry.setDrawRange(0, activeCount);

    // Detect fresh player pulse (step, jump, double-jump, or landing), including rapid equal-age pulses
    const pulseMoved =
      player.lastPulseX !== this.lastObservedPulseX ||
      player.lastPulseZ !== this.lastObservedPulseZ;
    const newPulseTriggered =
      player.lastPulseAge < 0.2 &&
      (player.lastPulseAge < this.lastObservedPulseAge || pulseMoved);
    this.lastObservedPulseAge = player.lastPulseAge;
    this.lastObservedPulseX = player.lastPulseX;
    this.lastObservedPulseZ = player.lastPulseZ;

    if (newPulseTriggered) {
      this.shockwaveFlash = 1.0;
    } else {
      this.shockwaveFlash = Math.max(0, this.shockwaveFlash - dt * 2.2);
    }

    const playerSpeed = Math.hypot(player.vx, player.vz);
    const wakeStrength = playerSpeed > 1.8 ? (playerSpeed / 7.6) * 2.8 * dt : 0;
    const pulseStrength = newPulseTriggered ? 9.5 : 0;

    const posArray = this.posAttr.array as Float32Array;
    const colArray = this.colorAttr.array as Float32Array;
    const isNetBurst = this.swarmMode === 'NET BURST';
    const turb = this.turbulence;
    const damp = dt > 0 ? Math.exp(-3.1 * dt) : 1;

    const pulseOriginX = newPulseTriggered ? player.lastPulseX : player.x;
    const pulseOriginY = player.y + 0.75;
    const pulseOriginZ = newPulseTriggered ? player.lastPulseZ : player.z;

    const violetR = 0.66;
    const violetG = 0.33;
    const violetB = 0.97;
    const magentaR = 1.0;
    const magentaG = 0.16;
    const magentaB = 0.52;
    const cyanR = 0.16;
    const cyanG = 0.95;
    const cyanB = 1.0;

    for (let i = 0; i < activeCount; i += 1) {
      const idx = i * 3;
      const ph = this.phases[i];
      const baseR = this.baseRadii[i];
      const speed = this.orbitSpeeds[i] * (isNetBurst ? 1.45 : 1.0);
      const angle = this.baseAngles[i] + elapsed * speed;

      const swirl = Math.sin(elapsed * (1.2 + turb * 0.7) + ph + baseR * 0.45);
      const curlY = Math.cos(elapsed * (1.5 + turb * 0.8) + ph * 1.3) * turb * 0.9;

      const targetR = isNetBurst
        ? baseR * (0.75 + 0.65 * (0.5 + 0.5 * Math.sin(elapsed * 1.8 + ph))) +
          turb * 1.4 * swirl
        : baseR + swirl * turb * 0.68;

      const targetX = Math.cos(angle) * targetR;
      const targetZ = Math.sin(angle) * targetR;
      const targetY = Math.max(
        0.25,
        this.baseHeights[i] +
          curlY +
          (isNetBurst ? Math.sin(angle * 2 + elapsed * 2.2) * 0.9 : 0),
      );

      // Inject mascot movement wake & electromagnetic jump shockwaves
      if (pulseStrength > 0 || wakeStrength > 0) {
        const dx = targetX + this.impulseX[i] - pulseOriginX;
        const dy = targetY + this.impulseY[i] - pulseOriginY;
        const dz = targetZ + this.impulseZ[i] - pulseOriginZ;
        const distSq = dx * dx + dy * dy + dz * dz;
        const maxRange = newPulseTriggered ? 9.5 : 3.2;
        if (distSq < maxRange * maxRange && distSq > 1e-4) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / maxRange;
          const force = (pulseStrength + wakeStrength) * falloff;
          // Outward radial + perpendicular vortex tangential kick
          this.impulseX[i] += ((dx / dist) * 0.75 - (dz / dist) * 0.65) * force;
          this.impulseY[i] += ((dy / dist) * 0.45 + 0.5) * force;
          this.impulseZ[i] += ((dz / dist) * 0.75 + (dx / dist) * 0.65) * force;
        }
      }

      if (dt > 0) {
        this.impulseX[i] *= damp;
        this.impulseY[i] *= damp;
        this.impulseZ[i] *= damp;
      }

      const px = targetX + this.impulseX[i];
      const py = Math.max(0.2, targetY + this.impulseY[i]);
      const pz = targetZ + this.impulseZ[i];

      posArray[idx] = px;
      posArray[idx + 1] = py;
      posArray[idx + 2] = pz;

      const energy = Math.min(
        1,
        Math.hypot(this.impulseX[i], this.impulseY[i], this.impulseZ[i]) * 0.35,
      );
      const blend = 0.5 + 0.5 * Math.sin(ph + elapsed * 1.4);
      const baseRed = violetR + (magentaR - violetR) * blend;
      const baseGreen = violetG + (magentaG - violetG) * blend;
      const baseBlue = violetB + (magentaB - violetB) * blend;

      colArray[idx] = baseRed + (cyanR - baseRed) * energy;
      colArray[idx + 1] = baseGreen + (cyanG - baseGreen) * energy;
      colArray[idx + 2] = baseBlue + (cyanB - baseBlue) * energy;
    }

    this.posAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;

    if (this.netLight) {
      this.netLight.intensity = 2.6 + this.shockwaveFlash * 2.2 + turb * 0.4;
    }
  }

  protected onDispose(): void {
    this.particlePoints = null;
    this.particleCount = 0;
    this.posAttr = null;
    this.colorAttr = null;
    this.baseAngles = new Float32Array(0);
    this.baseRadii = new Float32Array(0);
    this.baseHeights = new Float32Array(0);
    this.orbitSpeeds = new Float32Array(0);
    this.phases = new Float32Array(0);
    this.impulseX = new Float32Array(0);
    this.impulseY = new Float32Array(0);
    this.impulseZ = new Float32Array(0);
    this.coreCrystal = null;
    this.netLight = null;
    this.lastObservedPulseAge = 99;
    this.lastObservedPulseX = Number.NaN;
    this.lastObservedPulseZ = Number.NaN;
  }

  private buildServerChamber(): void {
    const trim = createHazardTrim(3.2, 3.2, '#a855f7');
    this.root.add(trim);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#0c0e1c',
      roughness: 0.36,
      metalness: 0.8,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: '#a855f7',
      emissive: '#a855f7',
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    const nodePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.38, 0.55, 8),
      chassisMat,
    );
    nodePlinth.position.y = 0.275;
    this.root.add(nodePlinth);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#ff2a85',
      emissive: '#a855f7',
      emissiveIntensity: 1.65,
      wireframe: true,
    });
    this.coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.75, 1),
      crystalMat,
    );
    this.coreCrystal.position.y = 2.4;
    this.root.add(this.coreCrystal);

    // Server rack monoliths with glowing LED strips
    const ledTex = createCanvasTexture(128, 512, (ctx, w, h) => {
      ctx.fillStyle = '#070812';
      ctx.fillRect(0, 0, w, h);
      const rand = createSeededRandom(8831);
      for (let y = 12; y < h - 12; y += 14) {
        const active = rand() > 0.3;
        if (!active) continue;
        ctx.fillStyle = rand() > 0.65 ? '#ff2a85' : '#a855f7';
        const segW = 24 + rand() * (w - 44);
        ctx.fillRect(14, y, segW, 6);
      }
    });
    const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });

    const rackGeo = new THREE.BoxGeometry(1.35, 6.2, 1.1);
    const screenGeo = new THREE.PlaneGeometry(0.92, 5.4);
    const gantryAnchors: [number, number, number][] = [];

    for (let i = 0; i < this.rackPositions.length; i += 1) {
      const rack = this.rackPositions[i];
      const yaw = Math.atan2(-rack.x, -rack.z);

      const group = new THREE.Group();
      group.position.set(rack.x, 0, rack.z);
      group.rotation.y = yaw;

      const body = new THREE.Mesh(rackGeo, chassisMat);
      body.position.y = 3.1;
      group.add(body);

      const ledFront = new THREE.Mesh(screenGeo, ledMat);
      ledFront.position.set(0, 3.1, 0.57);
      group.add(ledFront);

      const topCap = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.16, 1.2),
        neonMat,
      );
      topCap.position.y = 6.25;
      group.add(topCap);

      this.root.add(group);
      gantryAnchors.push([rack.x, 6.2, rack.z]);
    }

    const gantry = createGantryAndCables(gantryAnchors, '#a855f7');
    this.root.add(gantry);

    this.netLight = new THREE.PointLight('#a855f7', 3.0, 24, 1.3);
    this.netLight.position.set(0, 3.2, 0);
    this.root.add(this.netLight);
  }

  private buildVortexParticles(quality: QualityMode): void {
    const count = HIGH_PARTICLES;
    this.particleCount = count;

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.baseAngles = new Float32Array(count);
    this.baseRadii = new Float32Array(count);
    this.baseHeights = new Float32Array(count);
    this.orbitSpeeds = new Float32Array(count);
    this.phases = new Float32Array(count);
    this.impulseX = new Float32Array(count);
    this.impulseY = new Float32Array(count);
    this.impulseZ = new Float32Array(count);

    const rand = createSeededRandom(42099);

    for (let i = 0; i < count; i += 1) {
      const r = 1.6 + Math.pow(rand(), 0.72) * 8.2;
      const angle = rand() * Math.PI * 2;
      const height = 0.45 + rand() * 6.8;
      const dir = i % 9 === 0 ? -0.45 : 1.0;

      this.baseRadii[i] = r;
      this.baseAngles[i] = angle;
      this.baseHeights[i] = height;
      this.orbitSpeeds[i] = (0.35 + (1 - r / 10.5) * 0.85) * dir;
      this.phases[i] = rand() * Math.PI * 2;

      const idx = i * 3;
      positions[idx] = Math.cos(angle) * r;
      positions[idx + 1] = height;
      positions[idx + 2] = Math.sin(angle) * r;

      colors[idx] = 0.75;
      colors[idx + 1] = 0.25;
      colors[idx + 2] = 0.95;
    }

    const geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(colors, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);

    geometry.setAttribute('position', this.posAttr);
    geometry.setAttribute('color', this.colorAttr);
    geometry.setDrawRange(0, quality === 'eco' ? ECO_PARTICLES : HIGH_PARTICLES);

    const spriteTex = createCanvasTexture(64, 64, (ctx, w, h) => {
      if (typeof ctx.createRadialGradient === 'function') {
        const grad = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.35, 'rgba(255,255,255,0.8)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = '#ffffff';
      }
      ctx.fillRect(0, 0, w, h);
    });

    const material = new THREE.PointsMaterial({
      size: 0.16,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.particlePoints = new THREE.Points(geometry, material);
    this.particlePoints.name = 'NeuralVortexParticles';
    this.particlePoints.frustumCulled = false;
    this.root.add(this.particlePoints);
  }
}
