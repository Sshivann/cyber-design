import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { RoomId } from '../data/portfolio';
import { createRoom } from '../rooms/roomRegistry';
import type { CyberRoom, QualityMode, RoomParamValue } from '../rooms/types';
import { CyberAudioEngine } from './audio';
import { CameraRig } from './cameraRig';
import {
  findNearestTrigger,
  type RoomBounds,
  type TriggerZone,
} from './collision';
import { disposeObject3D } from './environment';
import { CyberMascot } from './mascot';
import {
  PLAYER_RADIUS,
  PlayerController,
  type PlayerState,
} from './playerController';
import { RoomTransitionController } from './roomFlow';
import { OpenWorldCity, type AtmosphereMood } from '../world/OpenWorldCity';
import { detectActiveDistrict } from './cityLayout';
import { WarpGlitchShader } from './shaders';

export type { QualityMode, RoomParamValue } from '../rooms/types';

export interface WorldSnapshot {
  roomId: RoomId;
  nearPortal: TriggerZone<RoomId> | null;
  nearInspect: boolean;
  nearInspectRoom?: RoomId | null;
  nearKiosk?: { id: string; label: string } | null;
  inspecting: boolean;
  sfxEnabled: boolean;
  quality: QualityMode;
  showControlsHelp: boolean;
  atmosphereMood?: AtmosphereMood;
  shardsCollected?: number;
  shardsTotal?: number;
  statusMessage?: string | null;
}

export interface CyberPortfolioDebugApi {
  getSnapshot(): WorldSnapshot;
  getPlayerState(): PlayerState;
  getSceneStats(): {
    roomId: RoomId;
    rendererGeometries: number;
    rendererTextures: number;
  };
}

export interface RenderPipeline {
  domElement: HTMLElement;
  setQuality(mode: QualityMode): void;
  resize(width: number, height: number): void;
  setWarpUniforms(time: number, warp: number, aberration: number): void;
  render(): void;
  getMemoryStats(): { geometries: number; textures: number };
  dispose(): void;
}

export interface WorldEngineOptions {
  mode?: 'rooms' | 'open-world';
  initialRoom?: RoomId;
  initialQuality?: QualityMode;
  audio?: CyberAudioEngine;
  createPipeline?: (
    mountEl: HTMLElement,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    quality: QualityMode,
  ) => RenderPipeline;
}

declare global {
  interface Window {
    __CYBER_PORTFOLIO_DEBUG__?: CyberPortfolioDebugApi;
  }
}

const MAX_FRAME_DT = 0.1;
const DRAG_THRESHOLD_PX = 6;
const PORTAL_PROMPT_EXTRA_RADIUS = 1.25;
const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const MOVEMENT_KEYS_TO_RELEASE = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
] as const;

const DIRECTIONAL_KEY_CODES = new Set<string>(MOVEMENT_KEYS_TO_RELEASE);

type PendingInteraction =
  | { kind: 'portal'; target: RoomId }
  | { kind: 'inspect'; roomId?: RoomId };

interface WaypointReticleHandle {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  centerDot: THREE.Mesh;
  update(elapsed: number, waypoint: { x: number; z: number } | null): void;
}

function createWaypointReticle(): WaypointReticleHandle {
  const group = new THREE.Group();
  group.name = 'CyberWaypointReticle';
  group.visible = false;

  const cyanMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const outerGeo = new THREE.RingGeometry(0.32, 0.42, 32);
  outerGeo.rotateX(-Math.PI / 2);
  const outerRing = new THREE.Mesh(outerGeo, cyanMat);

  const innerMat = new THREE.MeshBasicMaterial({
    color: '#ff2a55',
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerGeo = new THREE.RingGeometry(0.14, 0.21, 4);
  innerGeo.rotateX(-Math.PI / 2);
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  innerRing.position.y = 0.005;

  const dotGeo = new THREE.CircleGeometry(0.065, 16);
  dotGeo.rotateX(-Math.PI / 2);
  const centerDot = new THREE.Mesh(dotGeo, cyanMat);
  centerDot.position.y = 0.008;

  group.add(outerRing, innerRing, centerDot);

  return {
    group,
    outerRing,
    innerRing,
    centerDot,
    update(elapsed: number, waypoint: { x: number; z: number } | null): void {
      if (!waypoint) {
        group.visible = false;
        return;
      }
      group.visible = true;
      group.position.set(waypoint.x, 0.035, waypoint.z);
      const pulse = 1 + Math.sin(elapsed * 7.5) * 0.1;
      outerRing.scale.setScalar(pulse);
      outerRing.rotation.y = elapsed * 2.2;
      innerRing.rotation.y = -elapsed * 3.4;
      centerDot.scale.setScalar(1 + Math.cos(elapsed * 9.0) * 0.2);
    },
  };
}

function getEffectivePixelRatio(mode: QualityMode): number {
  const rawDpr =
    typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? Math.max(1, window.devicePixelRatio)
      : 1;
  return mode === 'high' ? Math.min(rawDpr, 2) : Math.min(rawDpr, 1.25);
}

function createDefaultRenderPipeline(
  mountEl: HTMLElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  initialQuality: QualityMode,
): RenderPipeline {
  const width = Math.max(1, mountEl.clientWidth || window.innerWidth || 1280);
  const height = Math.max(1, mountEl.clientHeight || window.innerHeight || 720);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const domEl = renderer.domElement;
  domEl.style.display = 'block';
  domEl.style.width = '100%';
  domEl.style.height = '100%';
  domEl.style.touchAction = 'none';
  mountEl.appendChild(domEl);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.34,
    0.34,
    0.84,
  );
  const outputPass = new OutputPass();
  const warpPass = new ShaderPass(WarpGlitchShader);

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(warpPass);

  let activeQuality: QualityMode = initialQuality;

  const applyQuality = (mode: QualityMode) => {
    activeQuality = mode;
    const dpr = getEffectivePixelRatio(mode);
    renderer.setPixelRatio(dpr);
    composer.setPixelRatio(dpr);

    if (mode === 'high') {
      bloomPass.enabled = true;
      bloomPass.strength = 0.34;
      bloomPass.radius = 0.34;
      bloomPass.threshold = 0.84;
    } else {
      bloomPass.enabled = true;
      bloomPass.strength = 0.16;
      bloomPass.radius = 0.2;
      bloomPass.threshold = 0.88;
    }
  };

  const applySize = (w: number, h: number) => {
    const safeW = Math.max(1, Math.round(w));
    const safeH = Math.max(1, Math.round(h));
    camera.aspect = safeW / safeH;
    camera.updateProjectionMatrix();

    const dpr = getEffectivePixelRatio(activeQuality);
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeW, safeH, false);
    composer.setPixelRatio(dpr);
    composer.setSize(safeW, safeH);
  };

  applyQuality(initialQuality);
  applySize(width, height);

  return {
    domElement: domEl,
    setQuality: applyQuality,
    resize: applySize,
    setWarpUniforms(time: number, warp: number, aberration: number): void {
      warpPass.uniforms.uTime.value = time;
      warpPass.uniforms.uWarp.value = warp;
      warpPass.uniforms.uAberration.value = aberration;
    },
    render(): void {
      composer.render();
    },
    getMemoryStats() {
      return {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
    },
    dispose(): void {
      renderPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      warpPass.dispose();
      composer.dispose();
      renderer.dispose();
      domEl.remove();
    },
  };
}

function clampPointToBounds(
  x: number,
  z: number,
  bounds: RoomBounds,
): { x: number; z: number } {
  if (bounds.kind === 'circle') {
    const maxR = Math.max(0.2, bounds.radius - PLAYER_RADIUS);
    const dist = Math.hypot(x, z);
    if (dist <= maxR || dist < 1e-6) {
      return { x, z };
    }
    return {
      x: (x / dist) * maxR,
      z: (z / dist) * maxR,
    };
  }

  const limitX = Math.max(0.2, bounds.halfWidth - PLAYER_RADIUS);
  const limitZ = Math.max(0.2, bounds.halfDepth - PLAYER_RADIUS);
  return {
    x: Math.max(-limitX, Math.min(limitX, x)),
    z: Math.max(-limitZ, Math.min(limitZ, z)),
  };
}

function findNearestPortalInRange(
  x: number,
  z: number,
  portals: readonly TriggerZone<RoomId>[],
  extraRadius: number,
): TriggerZone<RoomId> | null {
  let nearest: TriggerZone<RoomId> | null = null;
  let nearestDistSq = Infinity;

  for (const portal of portals) {
    const limit = portal.radius + extraRadius;
    const dx = x - portal.x;
    const dz = z - portal.z;
    const distSq = dx * dx + dz * dz;
    if (distSq <= limit * limit && distSq < nearestDistSq) {
      nearestDistSq = distSq;
      nearest = portal;
    }
  }

  return nearest;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') {
    return false;
  }
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function cloneSnapshot(snapshot: WorldSnapshot): WorldSnapshot {
  return {
    ...snapshot,
    nearPortal: snapshot.nearPortal ? { ...snapshot.nearPortal } : null,
    nearKiosk: snapshot.nearKiosk ? { ...snapshot.nearKiosk } : null,
  };
}

/**
 * Root Three.js WebGL2 world orchestrator managing post-processing, modular room
 * lifecycle & GPU disposal, mascot kinematics, pointer/keyboard inputs, and HUD state.
 */
export class WorldEngine {
  private readonly mountEl: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly player: PlayerController;
  private readonly cameraRig: CameraRig;
  private readonly mascot: CyberMascot;
  private readonly transition: RoomTransitionController;
  private readonly audio: CyberAudioEngine;
  private readonly reticle: WaypointReticleHandle;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly floorHit = new THREE.Vector3();
  private readonly tmpCamForward = new THREE.Vector3();
  private readonly createPipelineFn: NonNullable<WorldEngineOptions['createPipeline']>;

  private readonly subscribers = new Set<(snapshot: WorldSnapshot) => void>();

  private readonly mode: 'rooms' | 'open-world';
  private pipeline: RenderPipeline | null = null;
  private currentRoom: CyberRoom | null = null;
  private openWorld: OpenWorldCity | null = null;
  private raycastMeshes: THREE.Object3D[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private listenerCleanups: Array<() => void> = [];
  private debugApiRef: CyberPortfolioDebugApi | null = null;

  private roomId: RoomId;
  private quality: QualityMode;
  private nearPortal: TriggerZone<RoomId> | null = null;
  private nearInspect = false;
  private nearInspectRoom: RoomId | null = null;
  private nearKiosk: { id: string; label: string } | null = null;
  private statusMessage: string | null = null;
  private statusTimer = 0;
  private propBumpCooldown = 0;
  private inspecting = false;
  private showControlsHelp = false;
  private lastEmittedSnapshot: WorldSnapshot | null = null;

  private pendingAction: PendingInteraction | null = null;
  private aberrationPulse = 0;
  private elapsed = 0;
  private lastFrameTimeMs = 0;
  private rafId: number | null = null;
  private initialized = false;
  private disposed = false;

  private activePointer: {
    id: number;
    button: number;
    downX: number;
    downY: number;
    lastX: number;
    lastY: number;
    movedDist: number;
    dragging: boolean;
  } | null = null;

  constructor(mountEl: HTMLElement, options: WorldEngineOptions = {}) {
    this.mountEl = mountEl;
    this.mode = options.mode ?? 'rooms';
    this.roomId = options.initialRoom ?? 'nexus';
    this.quality = options.initialQuality ?? 'high';
    this.audio = options.audio ?? new CyberAudioEngine();
    this.createPipelineFn = options.createPipeline ?? createDefaultRenderPipeline;

    this.scene = new THREE.Scene();
    this.player = new PlayerController();
    this.cameraRig = new CameraRig();
    this.mascot = new CyberMascot();
    this.transition = new RoomTransitionController();
    this.reticle = createWaypointReticle();
  }

  public async init(): Promise<void> {
    if (this.initialized || this.disposed) {
      return;
    }
    this.initialized = true;

    this.pipeline = this.createPipelineFn(
      this.mountEl,
      this.scene,
      this.cameraRig.camera,
      this.quality,
    );

    this.scene.add(this.mascot.group);
    this.scene.add(this.reticle.group);

    this.enterRoom(this.roomId, false);
    this.syncViewportSize();
    this.mascot.update(0, 0, this.player.state);
    if (this.openWorld) {
      this.openWorld.update(0, 0, this.player.state, this.quality, this.nearInspectRoom);
    } else {
      this.currentRoom?.update(0, 0, this.player.state, this.quality);
    }
    this.cameraRig.update(0.016, this.player.state);
    this.pipeline.setWarpUniforms(0, 0, 0);
    this.pipeline.render();

    this.attachListeners();
    this.registerDebugApi();
    this.emitSnapshot(true);
    this.startLoop();
  }

  public setQuality(mode: QualityMode): void {
    if (this.disposed || this.quality === mode) {
      return;
    }
    this.quality = mode;
    this.pipeline?.setQuality(mode);
    this.audio.playClick();
    this.emitSnapshot();
  }

  public toggleSfx(): void {
    if (this.disposed) {
      return;
    }
    void this.audio.unlock();
    const next = !this.audio.isEnabled();
    this.audio.setEnabled(next);
    if (next) {
      this.audio.playClick();
    }
    this.emitSnapshot();
  }

  public toggleControlsHelp(): void {
    if (this.disposed) {
      return;
    }
    this.showControlsHelp = !this.showControlsHelp;
    if (this.showControlsHelp) {
      this.releaseAllMovementKeys();
    }
    this.audio.playClick();
    this.emitSnapshot();
  }

  public setTouchMove(nx: number, nz: number): void {
    if (this.disposed) {
      return;
    }
    const mag = Math.hypot(nx, nz);
    if ((this.showControlsHelp || this.inspecting) && mag > 0) {
      return;
    }
    if (mag > 0.05) {
      this.pendingAction = null;
    }
    this.player.setTouchMove(nx, nz);
  }

  public triggerJump(): void {
    if (
      this.disposed ||
      this.inspecting ||
      this.showControlsHelp ||
      this.transition.isTransitioning()
    ) {
      return;
    }
    this.player.triggerJump();
  }

  public triggerDash(): void {
    if (
      this.disposed ||
      this.inspecting ||
      this.showControlsHelp ||
      this.transition.isTransitioning()
    ) {
      return;
    }
    if (this.player.triggerDash(this.cameraRig.getYaw())) {
      this.audio.playDash?.();
      this.cameraRig.triggerFovKick(7.5);
      this.aberrationPulse = Math.max(this.aberrationPulse, 0.85);
      this.mascot.spawnLandingRing(this.player.state.x, this.player.state.z, '#ff9c42');
    }
  }

  public cycleAtmosphereMood(): void {
    if (this.disposed || !this.openWorld) {
      return;
    }
    const order: AtmosphereMood[] = ['noir', 'akira', 'ghost'];
    const current = this.openWorld.getAtmosphereMood();
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.openWorld.setAtmosphereMood(next);
    this.audio.playClick();
    this.setStatusMessage(`ATMOS // ${next.toUpperCase()} GRADE`);
    this.emitSnapshot();
  }

  private setStatusMessage(msg: string, duration = 2.6): void {
    this.statusMessage = msg;
    this.statusTimer = duration;
    this.emitSnapshot();
  }

  public triggerInteract(): void {
    if (
      this.disposed ||
      this.inspecting ||
      this.showControlsHelp ||
      this.transition.isTransitioning()
    ) {
      return;
    }
    if (this.nearPortal) {
      this.requestRoomChange(this.nearPortal.kind, false);
      return;
    }
    if (this.nearKiosk && this.openWorld) {
      const label = this.openWorld.triggerKiosk(this.nearKiosk.id);
      if (label) {
        this.player.refillDash();
        this.audio.playVending?.();
        this.cameraRig.triggerFovKick(3.2);
        this.mascot.spawnLandingRing(this.player.state.x, this.player.state.z, '#ff9c42');
        this.setStatusMessage(`${label} // DASH RECHARGED`);
      }
      return;
    }
    if (this.nearInspect) {
      this.openInspect();
    }
  }

  public requestRoomChange(target: RoomId, quickJump = false): boolean {
    if (this.disposed || !this.initialized) {
      return false;
    }
    if (quickJump && target === this.roomId && !this.transition.isTransitioning()) {
      return false;
    }

    const started = this.transition.beginTransition(
      target,
      (nextId) => {
        this.enterRoom(nextId);
      },
      quickJump,
    );

    if (!started) {
      return false;
    }

    this.pendingAction = null;
    this.inspecting = false;
    this.cameraRig.clearInspectPose();
    this.player.setWarping(true);
    this.audio.playPortalWarp();
    this.emitSnapshot();
    return true;
  }

  public openInspect(): void {
    if (this.disposed || this.inspecting || this.transition.isTransitioning()) {
      return;
    }

    const inspectRoomId = this.openWorld ? this.nearInspectRoom : this.roomId;
    const pose = this.openWorld
      ? (inspectRoomId ? this.openWorld.getInspectCamera(inspectRoomId) : null)
      : (this.currentRoom?.inspectCamera ?? null);
    if (!pose || !inspectRoomId) {
      return;
    }

    this.roomId = inspectRoomId;
    this.inspecting = true;
    this.pendingAction = null;
    this.player.state.waypoint = null;
    this.cameraRig.setInspectPose(pose.target, pose.pos);
    this.audio.playClick();
    this.emitSnapshot();
  }

  public closeInspect(): void {
    if (this.disposed || !this.inspecting) {
      return;
    }
    this.inspecting = false;
    this.cameraRig.clearInspectPose();
    this.audio.playClick();
    this.emitSnapshot();
  }

  public setRoomParam(key: string, val: RoomParamValue): void {
    if (this.disposed) {
      return;
    }
    if (this.openWorld) {
      this.openWorld.setDistrictParam(this.roomId, key, val);
      return;
    }
    this.currentRoom?.setParam(key, val);
  }

  public getRoomParams(): Record<string, RoomParamValue> {
    if (this.openWorld) {
      return this.openWorld.getDistrictParams(this.roomId);
    }
    return this.currentRoom ? this.currentRoom.getParams() : {};
  }

  public getPlayerPosition(): { x: number; z: number; yaw: number } {
    return {
      x: this.player.state.x,
      z: this.player.state.z,
      yaw: this.player.state.yaw,
    };
  }

  public getSnapshot(): WorldSnapshot {
    const shards = this.openWorld?.getShardProgress();
    return cloneSnapshot({
      roomId: this.roomId,
      nearPortal: this.nearPortal,
      nearInspect: this.nearInspect,
      nearInspectRoom: this.nearInspectRoom,
      nearKiosk: this.nearKiosk,
      inspecting: this.inspecting,
      sfxEnabled: this.audio.isEnabled(),
      quality: this.quality,
      showControlsHelp: this.showControlsHelp,
      atmosphereMood: this.openWorld?.getAtmosphereMood(),
      shardsCollected: shards?.collected,
      shardsTotal: shards?.total,
      statusMessage: this.statusMessage,
    });
  }

  public subscribe(cb: (snapshot: WorldSnapshot) => void): () => void {
    this.subscribers.add(cb);
    if (!this.disposed) {
      cb(this.getSnapshot());
    }
    return () => {
      this.subscribers.delete(cb);
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    for (const cleanup of this.listenerCleanups) {
      cleanup();
    }
    this.listenerCleanups = [];

    this.subscribers.clear();
    this.raycastMeshes = [];

    this.currentRoom?.dispose();
    this.currentRoom = null;

    this.openWorld?.dispose();
    this.openWorld = null;

    this.mascot.dispose();
    disposeObject3D(this.reticle.group);

    this.pipeline?.dispose();
    this.pipeline = null;

    this.audio.dispose();

    if (
      typeof window !== 'undefined' &&
      this.debugApiRef &&
      window.__CYBER_PORTFOLIO_DEBUG__ === this.debugApiRef
    ) {
      delete window.__CYBER_PORTFOLIO_DEBUG__;
    }
    this.debugApiRef = null;
  }

  private enterRoom(roomId: RoomId, emit = true): void {
    this.inspecting = false;
    this.cameraRig.clearInspectPose();
    this.pendingAction = null;

    if (this.mode === 'open-world') {
      if (!this.openWorld) {
        this.openWorld = new OpenWorldCity();
        this.openWorld.build(this.scene, this.quality);
        this.collectRaycastTargetsFromRoot(this.openWorld.getRoot());
      }
      const spawn = this.openWorld.getDistrictSpawn(roomId);
      this.roomId = roomId;
      this.player.resetAt(spawn.x, spawn.z, spawn.yaw);
      this.player.setWarping(this.transition.isTransitioning());
      const behindMascotCameraYaw = Math.atan2(
        Math.sin(spawn.yaw - Math.PI),
        Math.cos(spawn.yaw - Math.PI),
      );
      this.cameraRig.snapTo({ x: spawn.x, y: 0, z: spawn.z }, behindMascotCameraYaw);
      this.nearPortal = null;
      this.nearInspect = false;
      this.nearInspectRoom = null;
      if (emit) {
        this.emitSnapshot();
      }
      return;
    }

    this.raycastMeshes = [];
    this.currentRoom?.dispose();

    const nextRoom = createRoom(roomId);
    nextRoom.build(this.scene, this.quality);
    this.currentRoom = nextRoom;
    this.roomId = roomId;

    this.collectRaycastTargets(roomId);

    this.player.resetAt(
      nextRoom.spawn.x,
      nextRoom.spawn.z,
      nextRoom.spawn.yaw,
    );
    this.player.setWarping(this.transition.isTransitioning());
    // Mascot faces (sin(yaw), cos(yaw)); camera sits behind mascot at yaw - PI so it looks forward into the room.
    const behindMascotCameraYaw = Math.atan2(
      Math.sin(nextRoom.spawn.yaw - Math.PI),
      Math.cos(nextRoom.spawn.yaw - Math.PI),
    );
    this.cameraRig.snapTo(
      { x: nextRoom.spawn.x, y: 0, z: nextRoom.spawn.z },
      behindMascotCameraYaw,
    );

    this.nearPortal = null;
    this.nearInspect = false;
    this.nearInspectRoom = null;
    if (emit) {
      this.emitSnapshot();
    }
  }

  private collectRaycastTargets(roomId: RoomId): void {
    const roomRoot = this.scene.getObjectByName(`Room_${roomId}`);
    if (!roomRoot) {
      return;
    }
    this.collectRaycastTargetsFromRoot(roomRoot);
  }

  private collectRaycastTargetsFromRoot(root: THREE.Object3D): void {
    const meshes: THREE.Object3D[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) {
        return;
      }
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) {
        return;
      }
      const kind = obj.userData?.interactKind;
      if (kind === 'portal' || kind === 'inspect') {
        meshes.push(obj);
        return;
      }
      // Exclude faint additive scan cones / wireframe cages and distant skyline instanced towers
      // so foreground props occlude clicks accurately while thin volumetric beams stay click-through.
      if (
        obj instanceof THREE.InstancedMesh ||
        ('wireframe' in mat && (mat as { wireframe?: boolean }).wireframe) ||
        (mat.transparent && mat.opacity < 0.35 && !(mat instanceof THREE.ShaderMaterial))
      ) {
        return;
      }
      meshes.push(obj);
    });
    this.raycastMeshes = meshes;
  }

  private startLoop(): void {
    this.lastFrameTimeMs = this.now();
    if (typeof requestAnimationFrame !== 'function') {
      return;
    }

    const onFrame = () => {
      if (this.disposed) {
        return;
      }
      const nowMs = this.now();
      const rawDt = (nowMs - this.lastFrameTimeMs) / 1000;
      this.lastFrameTimeMs = nowMs;

      this.stepFrame(rawDt);
      this.rafId = requestAnimationFrame(onFrame);
    };

    this.rafId = requestAnimationFrame(onFrame);
  }

  private stepFrame(rawDt: number): void {
    const dt = Math.min(Math.max(Number.isFinite(rawDt) ? rawDt : 0, 0), MAX_FRAME_DT);
    this.elapsed += dt;

    this.transition.tick(dt);
    const warping = this.transition.isTransitioning();
    this.player.setWarping(warping);

    const activeWorld = this.openWorld ?? this.currentRoom;
    if (activeWorld && !warping) {
      if (!this.inspecting) {
        const events = this.player.update(
          dt,
          this.cameraRig.getYaw(),
          activeWorld.colliders,
          activeWorld.bounds,
          activeWorld.jumpPads,
          this.audio,
        );
        this.handlePlayerEvents(events);
      }

      this.evaluateProximityAndPending();
    }

    this.aberrationPulse = Math.max(0, this.aberrationPulse - dt * 3.2);
    this.propBumpCooldown = Math.max(0, this.propBumpCooldown - dt);
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - dt);
      if (this.statusTimer === 0 && this.statusMessage !== null) {
        this.statusMessage = null;
        this.emitSnapshot();
      }
    }

    this.mascot.update(dt, this.elapsed, this.player.state);
    this.reticle.update(this.elapsed, this.player.state.waypoint);
    if (this.openWorld) {
      const propEvents = this.openWorld.update(
        dt,
        this.elapsed,
        this.player.state,
        this.quality,
        this.nearInspectRoom,
        this.player.isDashing(),
      );
      if (propEvents.collectedShardCount !== null) {
        this.audio.playCollectShard?.(propEvents.collectedShardCount);
        this.aberrationPulse = Math.max(this.aberrationPulse, 0.7);
        this.cameraRig.triggerFovKick(4.5);
        this.mascot.spawnLandingRing(this.player.state.x, this.player.state.z, '#2ee6ff');
        const total = this.openWorld.getShardProgress().total;
        this.setStatusMessage(
          propEvents.overdriveUnlocked
            ? `CITY OVERDRIVE // ALL ${total}/${total} SHARDS SYNCED`
            : `DATA SHARD ${propEvents.collectedShardCount}/${total} ACQUIRED`,
          propEvents.overdriveUnlocked ? 4.2 : 2.6,
        );
      }
      if (propEvents.bumpedProp && this.propBumpCooldown <= 0) {
        this.propBumpCooldown = 0.14;
        this.audio.playPropBump?.();
      }
      if (propEvents.steamTriggered) {
        this.audio.playSteam?.();
      }
    } else {
      this.currentRoom?.update(dt, this.elapsed, this.player.state, this.quality);
    }
    this.cameraRig.update(dt, this.player.state);

    const warpIntensity = warping
      ? Math.pow(Math.sin(this.transition.getWarpProgress() * Math.PI), 0.75) * 1.15
      : 0;
    this.pipeline?.setWarpUniforms(
      this.elapsed,
      warpIntensity,
      this.aberrationPulse,
    );
    this.pipeline?.render();
  }

  private handlePlayerEvents(events: {
    jumped: boolean;
    doubleJumped: boolean;
    landedImpact: number;
    jumpPadTriggered: boolean;
  }): void {
    const { x, z } = this.player.state;
    if (events.jumped) {
      this.mascot.spawnLandingRing(x, z, '#00f0ff');
      this.aberrationPulse = Math.max(this.aberrationPulse, 0.45);
    }
    if (events.doubleJumped) {
      this.mascot.spawnLandingRing(x, z, '#ff2a55');
      this.aberrationPulse = Math.max(this.aberrationPulse, 0.95);
    }
    if (events.jumpPadTriggered) {
      this.mascot.spawnLandingRing(x, z, '#10f5c4');
      this.aberrationPulse = Math.max(this.aberrationPulse, 1.0);
      this.cameraRig.triggerFovKick(6.0);
    }
    if (events.landedImpact > 0) {
      this.mascot.spawnLandingRing(x, z, '#00f0ff');
      if (events.landedImpact > 5) {
        this.aberrationPulse = Math.max(
          this.aberrationPulse,
          Math.min(0.75, events.landedImpact / 18),
        );
      }
    }
  }

  private evaluateProximityAndPending(): void {
    const px = this.player.state.x;
    const pz = this.player.state.z;

    if (this.openWorld) {
      const nextDistrict = this.inspecting ? this.roomId : detectActiveDistrict(px, pz);
      const nearZone = findNearestTrigger(px, pz, this.openWorld.inspectZones);
      const nearInspectNow = nearZone !== null;
      const nearInspectRoomNow = nearZone ? nearZone.kind : null;
      const kioskZone = findNearestTrigger(px, pz, this.openWorld.getKioskZones());
      const nearKioskNow = kioskZone ? { id: kioskZone.id, label: kioskZone.label } : null;

      if (this.pendingAction) {
        if (this.pendingAction.kind === 'inspect' && nearZone && !this.inspecting) {
          this.pendingAction = null;
          this.player.state.waypoint = null;
          this.nearInspect = true;
          this.nearInspectRoom = nearZone.kind;
          this.openInspect();
          return;
        }
        if (this.player.state.waypoint === null) {
          this.pendingAction = null;
        }
      }

      if (
        this.roomId !== nextDistrict ||
        this.nearInspect !== nearInspectNow ||
        this.nearInspectRoom !== nearInspectRoomNow ||
        (this.nearKiosk?.id ?? null) !== (nearKioskNow?.id ?? null)
      ) {
        this.roomId = nextDistrict;
        this.nearPortal = null;
        this.nearInspect = nearInspectNow;
        this.nearInspectRoom = nearInspectRoomNow;
        this.nearKiosk = nearKioskNow;
        this.emitSnapshot();
      }
      return;
    }

    if (!this.currentRoom) {
      return;
    }

    const insidePortal = findNearestTrigger(px, pz, this.currentRoom.portals);
    const promptPortal = findNearestPortalInRange(
      px,
      pz,
      this.currentRoom.portals,
      PORTAL_PROMPT_EXTRA_RADIUS,
    );
    const nearInspectNow =
      this.currentRoom.inspectZone !== null &&
      findNearestTrigger(px, pz, [this.currentRoom.inspectZone]) !== null;

    if (this.pendingAction) {
      if (
        this.pendingAction.kind === 'portal' &&
        promptPortal &&
        promptPortal.kind === this.pendingAction.target &&
        !this.inspecting &&
        this.transition.canTriggerPortal()
      ) {
        this.requestRoomChange(promptPortal.kind, false);
        return;
      }
      if (
        this.pendingAction.kind === 'inspect' &&
        nearInspectNow &&
        !this.inspecting
      ) {
        this.pendingAction = null;
        this.player.state.waypoint = null;
        this.nearPortal = promptPortal;
        this.nearInspect = true;
        this.openInspect();
        return;
      }
      if (this.player.state.waypoint === null) {
        this.pendingAction = null;
      }
    }

    if (
      insidePortal &&
      !this.inspecting &&
      this.transition.canTriggerPortal()
    ) {
      this.requestRoomChange(insidePortal.kind, false);
      return;
    }

    const prevPortalId = this.nearPortal?.id ?? null;
    const nextPortalId = promptPortal?.id ?? null;
    if (prevPortalId !== nextPortalId || this.nearInspect !== nearInspectNow) {
      this.nearPortal = promptPortal;
      this.nearInspect = nearInspectNow;
      this.emitSnapshot();
    }
  }

  private attachListeners(): void {
    if (typeof window === 'undefined' || !this.pipeline) {
      return;
    }

    const domEl = this.pipeline.domElement;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) {
          this.syncViewportSize();
          return;
        }
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.pipeline?.resize(width, height);
        }
      });
      this.resizeObserver.observe(this.mountEl);
    }

    const addListener = (
      target: Window | HTMLElement | Document,
      type: string,
      handler: EventListenerOrEventListenerObject,
      options?: AddEventListenerOptions | boolean,
    ) => {
      target.addEventListener(type, handler, options);
      this.listenerCleanups.push(() => {
        target.removeEventListener(type, handler, options);
      });
    };

    const onWindowResize = () => this.syncViewportSize();
    addListener(window, 'resize', onWindowResize);

    const onGestureUnlock = () => {
      void this.audio.unlock();
    };
    addListener(window, 'pointerdown', onGestureUnlock, { passive: true });
    addListener(window, 'keydown', onGestureUnlock);

    const onPointerDown = (rawEvent: Event) => {
      const event = rawEvent as PointerEvent;
      void this.audio.unlock();
      if (this.showControlsHelp) {
        return;
      }
      if (event.button !== 0 && event.button !== 2) {
        return;
      }
      try {
        domEl.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic events or non-capturable pointers continue via window listeners.
      }
      this.activePointer = {
        id: event.pointerId,
        button: event.button,
        downX: event.clientX,
        downY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        movedDist: 0,
        dragging: false,
      };
    };

    const releaseActivePointerCapture = (pointerId: number) => {
      try {
        if (domEl.hasPointerCapture?.(pointerId)) {
          domEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors for synthetic pointer ids.
      }
    };

    const onPointerMove = (rawEvent: Event) => {
      const event = rawEvent as PointerEvent;
      if (
        this.showControlsHelp ||
        !this.activePointer ||
        event.pointerId !== this.activePointer.id
      ) {
        return;
      }
      const dx = event.clientX - this.activePointer.lastX;
      const dy = event.clientY - this.activePointer.lastY;
      this.activePointer.lastX = event.clientX;
      this.activePointer.lastY = event.clientY;
      this.activePointer.movedDist = Math.max(
        this.activePointer.movedDist,
        Math.hypot(
          event.clientX - this.activePointer.downX,
          event.clientY - this.activePointer.downY,
        ),
      );

      if (this.activePointer.movedDist >= DRAG_THRESHOLD_PX) {
        this.activePointer.dragging = true;
        if (!this.inspecting) {
          this.cameraRig.addOrbitDelta(dx, dy);
        }
      }
    };

    const onPointerUp = (rawEvent: Event) => {
      const event = rawEvent as PointerEvent;
      if (!this.activePointer || event.pointerId !== this.activePointer.id) {
        return;
      }
      const ptr = this.activePointer;
      this.activePointer = null;
      releaseActivePointerCapture(ptr.id);

      if (
        !ptr.dragging &&
        ptr.movedDist < DRAG_THRESHOLD_PX &&
        ptr.button === 0 &&
        !this.inspecting &&
        !this.showControlsHelp &&
        !this.transition.isTransitioning()
      ) {
        this.handleCanvasClick(event.clientX, event.clientY);
      }
    };

    const onPointerCancel = (rawEvent: Event) => {
      const event = rawEvent as PointerEvent;
      if (this.activePointer && event.pointerId === this.activePointer.id) {
        const ptrId = this.activePointer.id;
        this.activePointer = null;
        releaseActivePointerCapture(ptrId);
      }
    };

    const onContextMenu = (rawEvent: Event) => {
      rawEvent.preventDefault();
    };

    const onWheel = (rawEvent: Event) => {
      const event = rawEvent as WheelEvent;
      if (this.inspecting || this.showControlsHelp) {
        return;
      }
      event.preventDefault();
      this.cameraRig.addZoomDelta(event.deltaY);
    };

    const onKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      if (event.code === 'Escape') {
        if (this.showControlsHelp) {
          this.toggleControlsHelp();
        } else if (this.inspecting) {
          this.closeInspect();
        }
        return;
      }

      if (isEditableTarget(event.target)) {
        return;
      }

      const hasModifier = event.ctrlKey || event.metaKey || event.altKey;

      if (event.code === 'KeyM' && !hasModifier && !event.repeat) {
        this.toggleSfx();
        return;
      }

      if (this.inspecting || this.showControlsHelp || hasModifier) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
          this.triggerJump();
        }
        return;
      }

      if (event.code === 'KeyE') {
        if (!event.repeat) {
          this.triggerInteract();
        }
        return;
      }

      if ((event.code === 'ShiftLeft' || event.code === 'ShiftRight') && !event.repeat) {
        this.triggerDash();
        return;
      }

      if (event.code === 'KeyN' && !event.repeat) {
        this.cycleAtmosphereMood();
        return;
      }

      const keyToken = DIRECTIONAL_KEY_CODES.has(event.code)
        ? event.code
        : event.key;
      if (event.code.startsWith('Arrow')) {
        event.preventDefault();
      }
      if (
        DIRECTIONAL_KEY_CODES.has(event.code) ||
        ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(event.key)
      ) {
        this.pendingAction = null;
      }
      this.player.setKeyState(keyToken, true);
    };

    const onKeyUp = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const keyToken = DIRECTIONAL_KEY_CODES.has(event.code)
        ? event.code
        : event.key;
      this.player.setKeyState(keyToken, false);
    };

    const onBlur = () => {
      this.releaseAllMovementKeys();
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.releaseAllMovementKeys();
      }
    };

    addListener(domEl, 'pointerdown', onPointerDown);
    addListener(domEl, 'contextmenu', onContextMenu);
    addListener(window, 'pointermove', onPointerMove);
    addListener(window, 'pointerup', onPointerUp);
    addListener(window, 'pointercancel', onPointerCancel);
    addListener(domEl, 'wheel', onWheel, { passive: false });
    addListener(window, 'keydown', onKeyDown);
    addListener(window, 'keyup', onKeyUp);
    addListener(window, 'blur', onBlur);
    if (typeof document !== 'undefined') {
      addListener(document, 'visibilitychange', onVisibilityChange);
    }
  }

  private releaseAllMovementKeys(): void {
    if (this.activePointer && this.pipeline) {
      const ptrId = this.activePointer.id;
      try {
        if (this.pipeline.domElement.hasPointerCapture?.(ptrId)) {
          this.pipeline.domElement.releasePointerCapture(ptrId);
        }
      } catch {
        // Ignore release errors for synthetic pointer ids.
      }
    }
    this.activePointer = null;
    for (const code of MOVEMENT_KEYS_TO_RELEASE) {
      this.player.setKeyState(code, false);
    }
    this.player.setTouchMove(0, 0);
  }

  private handleCanvasClick(clientX: number, clientY: number): void {
    const activeBounds = this.openWorld?.bounds ?? this.currentRoom?.bounds;
    if (!this.pipeline || !activeBounds) {
      return;
    }

    const rect = this.pipeline.domElement.getBoundingClientRect();
    const width =
      rect.width > 0
        ? rect.width
        : this.mountEl.clientWidth || window.innerWidth || 1280;
    const height =
      rect.height > 0
        ? rect.height
        : this.mountEl.clientHeight || window.innerHeight || 720;

    if (width <= 0 || height <= 0) {
      return;
    }

    this.ndc.set(
      ((clientX - rect.left) / width) * 2 - 1,
      -((clientY - rect.top) / height) * 2 + 1,
    );

    this.cameraRig.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.cameraRig.camera);

    if (this.raycastMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(
        this.raycastMeshes,
        false,
      );
      const hit = this.pickValidClickHit(hits);
      if (hit) {
        const hitData = hit.object.userData ?? {};
        if (hitData.interactKind === 'portal') {
          const zone = this.findPortalZone(hitData);
          if (zone) {
            const dist = Math.hypot(
              this.player.state.x - zone.x,
              this.player.state.z - zone.z,
            );
            if (dist <= zone.radius + PORTAL_PROMPT_EXTRA_RADIUS) {
              this.requestRoomChange(zone.kind, false);
            } else {
              this.pendingAction = { kind: 'portal', target: zone.kind };
              this.player.setWaypoint(zone.x, zone.z);
              this.audio.playClick();
            }
            return;
          }
        }

        if (hitData.interactKind === 'inspect') {
          if (this.openWorld) {
            const targetRoom = hitData.inspectRoom as RoomId | undefined;
            const iz = this.openWorld.inspectZones.find((z) => z.kind === targetRoom);
            if (iz) {
              const dist = Math.hypot(this.player.state.x - iz.x, this.player.state.z - iz.z);
              if (dist <= iz.radius) {
                this.nearInspect = true;
                this.nearInspectRoom = iz.kind;
                this.openInspect();
              } else {
                this.pendingAction = { kind: 'inspect', roomId: iz.kind };
                this.player.setWaypoint(iz.x, iz.z);
                this.audio.playClick();
              }
              return;
            }
          } else if (this.currentRoom?.inspectZone) {
            const iz = this.currentRoom.inspectZone;
            const dist = Math.hypot(
              this.player.state.x - iz.x,
              this.player.state.z - iz.z,
            );
            if (dist <= iz.radius) {
              this.openInspect();
            } else {
              this.pendingAction = { kind: 'inspect' };
              this.player.setWaypoint(iz.x, iz.z);
              this.audio.playClick();
            }
            return;
          }
        }

        if (hitData.interactKind === 'billboard' && this.openWorld) {
          const bbId = String(hitData.billboardId ?? '');
          const next = this.openWorld.cycleBillboard(bbId);
          if (next) {
            this.audio.playHackScreen?.();
            this.aberrationPulse = Math.max(this.aberrationPulse, 0.72);
            this.setStatusMessage(`FEED HIJACKED // ${next.label}`);
            return;
          }
        }

        if (hitData.interactKind === 'kiosk' && this.openWorld) {
          const kioskId = String(hitData.kioskId ?? '');
          const label = this.openWorld.triggerKiosk(kioskId);
          if (label) {
            this.player.refillDash();
            this.audio.playVending?.();
            this.cameraRig.triggerFovKick(3.2);
            this.mascot.spawnLandingRing(hit.point.x, hit.point.z, '#ff9c42');
            this.setStatusMessage(`${label} // DASH RECHARGED`);
            return;
          }
        }

        if (hitData.interactKind === 'steam' && this.openWorld) {
          if (this.openWorld.triggerSteamNear(hit.point.x, hit.point.z)) {
            this.audio.playSteam?.();
          }
        }

        if (hitData.walkableFloor === true) {
          const clamped = clampPointToBounds(
            hit.point.x,
            hit.point.z,
            activeBounds,
          );
          this.pendingAction = null;
          this.player.setWaypoint(clamped.x, clamped.z);
          this.audio.playClick();
          return;
        }

        // Solid non-walkable foreground prop: consume click instead of falling through to floor behind it.
        return;
      }
    }

    const hitFloor = this.raycaster.ray.intersectPlane(FLOOR_PLANE, this.floorHit);
    if (!hitFloor) {
      return;
    }

    const clamped = clampPointToBounds(
      hitFloor.x,
      hitFloor.z,
      activeBounds,
    );
    this.pendingAction = null;
    this.player.setWaypoint(clamped.x, clamped.z);
    this.audio.playClick();
  }

  private pickValidClickHit(
    hits: readonly THREE.Intersection[],
  ): THREE.Intersection | null {
    if (hits.length === 0 || (!this.currentRoom && !this.openWorld)) {
      return null;
    }

    const cam = this.cameraRig.camera;
    cam.getWorldDirection(this.tmpCamForward);
    const camToPlayerDist = Math.hypot(
      this.player.state.x - cam.position.x,
      this.player.state.y + 1.0 - cam.position.y,
      this.player.state.z - cam.position.z,
    );

    for (const hit of hits) {
      const hitData = hit.object.userData ?? {};
      if (hitData.interactKind === 'portal') {
        const zone = this.findPortalZone(hitData);
        if (zone) {
          const aheadDot =
            (zone.x - this.player.state.x) * this.tmpCamForward.x +
            (zone.z - this.player.state.z) * this.tmpCamForward.z;
          if (aheadDot < -0.5 && hit.distance < camToPlayerDist) {
            // Skip return portal gates sitting directly behind the mascot between camera and arena
            continue;
          }
        }
      }
      return hit;
    }

    return null;
  }

  private findPortalZone(
    hitData: Record<string, unknown>,
  ): TriggerZone<RoomId> | undefined {
    return this.currentRoom?.portals.find(
      (p) => p.kind === hitData.portalTarget || p.id === hitData.portalId,
    );
  }

  private syncViewportSize(): void {
    if (!this.pipeline) {
      return;
    }
    const width =
      this.mountEl.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 0) ||
      1280;
    const height =
      this.mountEl.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 0) ||
      720;
    this.pipeline.resize(width, height);
  }

  private emitSnapshot(force = false): void {
    const next = this.getSnapshot();
    const prev = this.lastEmittedSnapshot;
    if (
      !force &&
      prev &&
      prev.roomId === next.roomId &&
      (prev.nearPortal?.id ?? null) === (next.nearPortal?.id ?? null) &&
      prev.nearInspect === next.nearInspect &&
      (prev.nearInspectRoom ?? null) === (next.nearInspectRoom ?? null) &&
      (prev.nearKiosk?.id ?? null) === (next.nearKiosk?.id ?? null) &&
      prev.inspecting === next.inspecting &&
      prev.sfxEnabled === next.sfxEnabled &&
      prev.quality === next.quality &&
      prev.showControlsHelp === next.showControlsHelp &&
      prev.atmosphereMood === next.atmosphereMood &&
      prev.shardsCollected === next.shardsCollected &&
      prev.shardsTotal === next.shardsTotal &&
      prev.statusMessage === next.statusMessage
    ) {
      return;
    }
    this.lastEmittedSnapshot = cloneSnapshot(next);
    for (const cb of this.subscribers) {
      cb(cloneSnapshot(next));
    }
  }

  private registerDebugApi(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const api: CyberPortfolioDebugApi = {
      getSnapshot: () => this.getSnapshot(),
      getPlayerState: () => ({
        ...this.player.state,
        waypoint: this.player.state.waypoint
          ? { ...this.player.state.waypoint }
          : null,
      }),
      getSceneStats: () => {
        const mem = this.pipeline?.getMemoryStats() ?? {
          geometries: 0,
          textures: 0,
        };
        return {
          roomId: this.roomId,
          rendererGeometries: mem.geometries,
          rendererTextures: mem.textures,
        };
      },
    };
    this.debugApiRef = api;
    window.__CYBER_PORTFOLIO_DEBUG__ = api;
  }

  private now(): number {
    return typeof performance !== 'undefined' &&
      typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }
}
