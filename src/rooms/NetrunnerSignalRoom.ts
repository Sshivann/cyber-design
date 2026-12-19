import * as THREE from 'three';
import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import type { RoomBounds } from '../engine/collision';
import {
  createCanvasTexture,
  createGantryAndCables,
  createHazardTrim,
} from '../engine/environment';
import type { PlayerState } from '../engine/playerController';
import { BaseCyberRoom } from './baseRoom';
import type { InspectCameraPose, QualityMode, RoomParamValue } from './types';

interface CrtMonitor {
  waveAttr: THREE.BufferAttribute;
  waveSamples: number;
  eqBars: THREE.Mesh[];
  phase: number;
  freq: number;
}

interface OrbitBadge {
  group: THREE.Group;
  angleOffset: number;
  baseY: number;
}

const ARENA_RADIUS = 15.0;
const CAPABILITY_BADGES = [
  'THREE.JS',
  'GLSL',
  'CYBER UI',
  'MOTION',
  '3D SYSTEMS',
] as const;

export class NetrunnerSignalRoom extends BaseCyberRoom {
  public readonly id: RoomId = 'signal';
  public readonly spawn = { x: 0, z: 7.5, yaw: Math.PI };
  public readonly bounds: RoomBounds = { kind: 'circle', radius: ARENA_RADIUS };

  private readonly monitorCoords: Array<{ x: number; z: number; yaw: number }> = [];
  private monitors: CrtMonitor[] = [];
  private badges: OrbitBadge[] = [];
  private signalLight: THREE.PointLight | null = null;

  constructor() {
    super();

    // 5 curved CRT monitor desk mounts centered on (0, 0.2) arc with clear bezel & rear-casing gaps
    const arcAnglesDeg = [-52, -26, 0, 26, 52];
    const arcRadius = 6.8;
    for (const deg of arcAnglesDeg) {
      const angle = (deg * Math.PI) / 180;
      const mx = Math.sin(angle) * arcRadius;
      const mz = 0.2 - Math.cos(angle) * arcRadius;
      const yaw = Math.atan2(-mx, 4.5 - mz);
      this.monitorCoords.push({ x: mx, z: mz, yaw });
      this.colliders.push({ kind: 'circle', x: mx, z: mz, radius: 0.92 });
    }

    // Central uplink inspect terminal pedestal
    this.colliders.push({ kind: 'circle', x: 0, z: 1.4, radius: 0.72 });
    this.inspectZone = {
      id: 'inspect-signal',
      kind: 'inspect',
      x: 0,
      z: 1.4,
      radius: 2.5,
      label: 'OPEN UPLINK TERMINAL',
    };
    this.inspectCamera = {
      pos: [0, 3.6, 7.6],
      target: [0, 2.5, -4.6],
    } satisfies InspectCameraPose;

    this.registerReturnPortal(11.0, 0.94, -5.8, Math.atan2(5.8, -11.0));
  }

  public setParam(_key: string, _value: RoomParamValue): void {
    // Netrunner Signal exposes profile & contact drawer without shader sliders.
  }

  public getParams(): Record<string, RoomParamValue> {
    return {};
  }

  protected onBuild(scene: THREE.Scene, quality: QualityMode): void {
    const meta = PORTFOLIO_CONFIG.rooms.signal;

    this.setupAtmosphereAndFloor(scene, quality, {
      background: '#080408',
      fogColor: '#10050b',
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
    this.buildCrtMonitorBay();
    this.buildOrbitingCapabilityBadges();
    this.buildInspectPedestalVisual(meta.accent, 'UPLINK // BIO', 0);
    this.buildReturnGate(meta.accent);
  }

  protected onUpdate(
    _dt: number,
    elapsed: number,
    player: PlayerState,
    _quality: QualityMode,
  ): void {
    // Animate CRT oscilloscope traces & equalizer bars
    for (let m = 0; m < this.monitors.length; m += 1) {
      const mon = this.monitors[m];
      const arr = mon.waveAttr.array as Float32Array;
      for (let i = 0; i < mon.waveSamples; i += 1) {
        const t = i / (mon.waveSamples - 1);
        const x = (t - 0.5) * 1.65;
        const carrier = Math.sin(t * mon.freq * Math.PI * 2 - elapsed * 5.2 + mon.phase);
        const mod = Math.cos(t * 9.0 + elapsed * 2.8 + m) * 0.45;
        const y = (carrier * 0.15 + mod * 0.09) * Math.sin(t * Math.PI);
        arr[i * 3] = x;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = 0.03;
      }
      mon.waveAttr.needsUpdate = true;

      for (let b = 0; b < mon.eqBars.length; b += 1) {
        const bar = mon.eqBars[b];
        const amp =
          0.25 +
          0.75 *
            Math.abs(
              Math.sin(elapsed * (3.6 + b * 0.4) + mon.phase + b * 0.7),
            );
        bar.scale.y = amp;
        bar.position.y = amp * 0.1;
      }
    }

    // Orbit neon capability badges cleanly above the CRT array and in front of the rear gantry
    for (let i = 0; i < this.badges.length; i += 1) {
      const badge = this.badges[i];
      const orbitAngle = badge.angleOffset + elapsed * 0.28;
      const rx = Math.cos(orbitAngle) * 5.0;
      const rz = -0.8 + Math.sin(orbitAngle) * 1.9;
      const bob = Math.sin(elapsed * 1.8 + i * 1.1) * 0.18;

      badge.group.position.set(rx, badge.baseY + bob, rz);
      // Keep badges gently oriented toward the inspect camera / spawn
      badge.group.rotation.y = Math.sin(elapsed * 0.7 + i) * 0.18;
    }

    if (this.signalLight) {
      const dist = Math.hypot(player.x, player.z - 1.4);
      const proximity = Math.max(0, 1 - dist / 6) * 1.1;
      this.signalLight.intensity = 2.6 + 0.4 * Math.sin(elapsed * 3.2) + proximity;
    }
  }

  protected onDispose(): void {
    this.monitors = [];
    this.badges = [];
    this.signalLight = null;
  }

  private buildCrtMonitorBay(): void {
    const trim = createHazardTrim(4.2, 3.4, '#ff7b54');
    trim.position.set(0, 0, 1.4);
    this.root.add(trim);

    const deskMat = new THREE.MeshStandardMaterial({
      color: '#12101a',
      roughness: 0.42,
      metalness: 0.76,
    });
    const amberNeon = new THREE.MeshStandardMaterial({
      color: '#ff7b54',
      emissive: '#ff7b54',
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const crimsonNeon = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });

    const screenHeaders = [
      'CH-01 // BIO.SYS',
      'CH-02 // GLSL CORE',
      'CH-03 // GEN-02 UPLINK',
      'CH-04 // AUDIO SYNTH',
      'CH-05 // COMMS LINK',
    ];
    const screenSubtitles = [
      PORTFOLIO_CONFIG.identity.handle,
      'WEBGL2 PIPELINE',
      'SIGNAL ACTIVE // 99.8%',
      'PROCEDURAL DSP',
      PORTFOLIO_CONFIG.contact.email.toUpperCase(),
    ];

    const gantryAnchors: [number, number, number][] = [];
    const waveSamples = 28;
    const eqGeo = new THREE.BoxGeometry(0.11, 0.2, 0.04);

    for (let i = 0; i < this.monitorCoords.length; i += 1) {
      const coord = this.monitorCoords[i];
      const group = new THREE.Group();
      group.name = `CrtMonitor_${i}`;
      group.position.set(coord.x, 0, coord.z);
      group.rotation.y = coord.yaw;

      // Desk pylon & CRT housing
      const pylon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.54, 1.35, 8),
        deskMat,
      );
      pylon.position.y = 0.675;
      group.add(pylon);

      const casing = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.55, 0.72),
        deskMat,
      );
      casing.position.set(0, 2.25, 0);
      group.add(casing);

      const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(2.18, 1.62, 0.08),
        i % 2 === 0 ? amberNeon : crimsonNeon,
      );
      bezel.position.set(0, 2.25, 0.34);
      group.add(bezel);

      // CRT CanvasTexture face
      const screenTex = this.createCrtScreenTexture(
        screenHeaders[i],
        screenSubtitles[i],
        i % 2 === 0 ? '#ff7b54' : '#ff2a55',
      );
      const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
      const screenMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 1.35),
        screenMat,
      );
      screenMesh.position.set(0, 2.25, 0.39);
      group.add(screenMesh);

      // Animated oscilloscope waveform line overlay
      const wavePositions = new Float32Array(waveSamples * 3);
      const waveGeo = new THREE.BufferGeometry();
      const waveAttr = new THREE.BufferAttribute(wavePositions, 3);
      waveAttr.setUsage(THREE.DynamicDrawUsage);
      waveGeo.setAttribute('position', waveAttr);
      const waveLine = new THREE.Line(
        waveGeo,
        new THREE.LineBasicMaterial({
          color: i % 2 === 0 ? '#ffaa70' : '#ff5588',
        }),
      );
      waveLine.position.set(0, 2.2, 0.41);
      group.add(waveLine);

      // Animated EQ spectrum bars strictly inside lower CRT margin below oscilloscope frame
      const eqBars: THREE.Mesh[] = [];
      const eqHolder = new THREE.Group();
      eqHolder.position.set(0, 1.66, 0.41);
      for (let b = 0; b < 8; b += 1) {
        const bar = new THREE.Mesh(
          eqGeo,
          i % 2 === 0 ? amberNeon : crimsonNeon,
        );
        bar.position.set((b - 3.5) * 0.2, 0.1, 0);
        eqHolder.add(bar);
        eqBars.push(bar);
      }
      group.add(eqHolder);

      this.root.add(group);
      this.monitors.push({
        waveAttr,
        waveSamples,
        eqBars,
        phase: i * 1.15,
        freq: 2.0 + (i % 3) * 0.9,
      });

      gantryAnchors.push([
        coord.x - Math.sin(coord.yaw) * 0.65,
        4.6,
        coord.z - Math.cos(coord.yaw) * 0.65,
      ]);
    }

    const gantry = createGantryAndCables(gantryAnchors, '#ff7b54');
    this.root.add(gantry);

    this.signalLight = new THREE.PointLight('#ff7b54', 2.8, 22, 1.3);
    this.signalLight.position.set(0, 3.2, -1.5);
    this.root.add(this.signalLight);
  }

  private buildOrbitingCapabilityBadges(): void {
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#12101a',
      roughness: 0.35,
      metalness: 0.78,
    });
    const frameGeo = new THREE.BoxGeometry(2.15, 0.68, 0.08);
    const faceGeo = new THREE.PlaneGeometry(2.02, 0.56);

    for (let i = 0; i < CAPABILITY_BADGES.length; i += 1) {
      const label = CAPABILITY_BADGES[i];
      const accent = i % 2 === 0 ? '#ff7b54' : '#ff2a55';
      const tex = this.createBadgeTexture(label, accent);

      const group = new THREE.Group();
      group.name = `CapabilityBadge_${label}`;

      const frame = new THREE.Mesh(frameGeo, frameMat);
      group.add(frame);

      const badgeMat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
      });
      const front = new THREE.Mesh(faceGeo, badgeMat);
      front.position.z = 0.05;
      group.add(front);

      const back = new THREE.Mesh(faceGeo, badgeMat);
      back.position.z = -0.05;
      back.rotation.y = Math.PI;
      group.add(back);

      this.root.add(group);
      this.badges.push({
        group,
        angleOffset: (i / CAPABILITY_BADGES.length) * Math.PI * 2,
        baseY: 5.95 + (i % 2) * 0.25,
      });
    }
  }

  private createCrtScreenTexture(
    header: string,
    subline: string,
    accentHex: string,
  ): THREE.Texture {
    return createCanvasTexture(512, 384, (ctx, w, h) => {
      ctx.fillStyle = '#09040a';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      for (let y = 0; y < h; y += 6) {
        ctx.fillRect(0, y, w, 2);
      }

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = accentHex;
      ctx.fillRect(24, 24, w - 48, 36);
      ctx.fillStyle = '#080408';
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(header, 36, 49, w - 72);

      ctx.fillStyle = '#ffe5db';
      ctx.font = '700 24px "Space Grotesk", sans-serif';
      ctx.fillText(subline, 26, 102, w - 52);

      ctx.strokeStyle = 'rgba(255, 123, 84, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 124, w - 48, 164);
    });
  }

  private createBadgeTexture(label: string, accentHex: string): THREE.Texture {
    return createCanvasTexture(384, 112, (ctx, w, h) => {
      ctx.fillStyle = '#0b060d';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 5;
      ctx.strokeRect(6, 6, w - 12, h - 12);

      ctx.fillStyle = accentHex;
      ctx.fillRect(14, 14, 12, h - 28);

      ctx.fillStyle = '#fff3ee';
      ctx.font = '700 38px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, w * 0.54, 69, w - 52);
    });
  }
}
