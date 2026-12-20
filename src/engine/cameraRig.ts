import * as THREE from 'three';

export type Vec3Like =
  | THREE.Vector3
  | { x: number; y: number; z: number }
  | readonly [number, number, number];

export const CAMERA_PITCH_MIN = 0.18;
export const CAMERA_PITCH_MAX = 1.15;
export const CAMERA_DISTANCE_MIN = 4.2;
export const CAMERA_DISTANCE_MAX = 16.0;

const DEFAULT_PITCH = 0.215;
const DEFAULT_DISTANCE = 9.4;
const BASE_FOV = 56;
const ORBIT_SENSITIVITY = 0.006;
const ZOOM_SENSITIVITY = 0.008;
const TARGET_HEIGHT_OFFSET = 1.65;
const MIN_CAMERA_Y = 0.35;

const ORBIT_DAMP_K = 14.0;
const FOLLOW_DAMP_K = 10.0;
const INSPECT_DAMP_K = 7.0;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function writeVec3(source: Vec3Like, dest: THREE.Vector3): THREE.Vector3 {
  if (Array.isArray(source)) {
    return dest.set(source[0], source[1], source[2]);
  }
  const obj = source as { x: number; y: number; z: number };
  return dest.set(obj.x, obj.y, obj.z);
}

/**
 * Smoothly damped 3rd-person orbit camera with clamped pitch [0.18, 1.15] rad,
 * scroll zoom, and smooth interpolation into/out of curated exhibit inspect poses.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private yaw = 0;
  private targetYaw = 0;
  private pitch = DEFAULT_PITCH;
  private targetPitch = DEFAULT_PITCH;
  private distance = DEFAULT_DISTANCE;
  private targetDistance = DEFAULT_DISTANCE;

  private readonly currentTarget = new THREE.Vector3();
  private readonly currentPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();

  private initialized = false;
  private fovKick = 0;
  private inspectPose: { target: THREE.Vector3; cameraPos: THREE.Vector3 } | null = null;

  constructor(camera?: THREE.PerspectiveCamera) {
    this.camera = camera ?? new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 220);
  }

  public getYaw(): number {
    return this.yaw;
  }

  public getPitch(): number {
    return this.pitch;
  }

  public getDistance(): number {
    return this.distance;
  }

  public triggerFovKick(boostDeg: number): void {
    if (!Number.isFinite(boostDeg)) {
      return;
    }
    this.fovKick = clamp(Math.max(this.fovKick, boostDeg), 0, 14);
  }

  public isInspecting(): boolean {
    return this.inspectPose !== null;
  }

  public addOrbitDelta(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return;
    }
    this.targetYaw -= dx * ORBIT_SENSITIVITY;
    this.targetPitch = clamp(
      this.targetPitch + dy * ORBIT_SENSITIVITY,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
  }

  public addZoomDelta(delta: number): void {
    if (!Number.isFinite(delta)) {
      return;
    }
    this.targetDistance = clamp(
      this.targetDistance + delta * ZOOM_SENSITIVITY,
      CAMERA_DISTANCE_MIN,
      CAMERA_DISTANCE_MAX,
    );
  }

  public setInspectPose(target: Vec3Like, cameraPos: Vec3Like): void {
    this.inspectPose = {
      target: writeVec3(target, new THREE.Vector3()),
      cameraPos: writeVec3(cameraPos, new THREE.Vector3()),
    };
  }

  public clearInspectPose(): void {
    this.inspectPose = null;
  }

  public snapTo(playerPos: Vec3Like, yaw?: number): void {
    if (yaw !== undefined && Number.isFinite(yaw)) {
      this.yaw = yaw;
      this.targetYaw = yaw;
    }
    this.pitch = clamp(this.targetPitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
    this.distance = clamp(this.targetDistance, CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX);
    this.computeOrbitPose(playerPos, this.desiredTarget, this.desiredPos);
    this.currentTarget.copy(this.desiredTarget);
    this.currentPos.copy(this.desiredPos);
    this.initialized = true;
    this.fovKick = 0;
    if (Math.abs(this.camera.fov - BASE_FOV) > 0.05) {
      this.camera.fov = BASE_FOV;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  public update(dt: number, playerPos: Vec3Like): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    if (this.inspectPose) {
      if (!this.initialized) {
        this.currentTarget.copy(this.inspectPose.target);
        this.currentPos.copy(this.inspectPose.cameraPos);
        this.initialized = true;
      } else {
        const inspectAlpha = 1 - Math.exp(-INSPECT_DAMP_K * dt);
        this.currentTarget.lerp(this.inspectPose.target, inspectAlpha);
        this.currentPos.lerp(this.inspectPose.cameraPos, inspectAlpha);
      }

      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentTarget);
      return;
    }

    const orbitAlpha = 1 - Math.exp(-ORBIT_DAMP_K * dt);
    this.yaw += (this.targetYaw - this.yaw) * orbitAlpha;
    this.pitch = clamp(
      this.pitch + (this.targetPitch - this.pitch) * orbitAlpha,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    this.distance = clamp(
      this.distance + (this.targetDistance - this.distance) * orbitAlpha,
      CAMERA_DISTANCE_MIN,
      CAMERA_DISTANCE_MAX,
    );

    this.computeOrbitPose(playerPos, this.desiredTarget, this.desiredPos);

    if (!this.initialized) {
      this.currentTarget.copy(this.desiredTarget);
      this.currentPos.copy(this.desiredPos);
      this.initialized = true;
    } else {
      const followAlpha = 1 - Math.exp(-FOLLOW_DAMP_K * dt);
      this.currentTarget.lerp(this.desiredTarget, followAlpha);
      this.currentPos.lerp(this.desiredPos, followAlpha);
      this.currentPos.y = Math.max(MIN_CAMERA_Y, this.currentPos.y);
    }

    if (this.fovKick > 0.01) {
      this.fovKick *= Math.exp(-6.5 * dt);
      const nextFov = BASE_FOV + this.fovKick;
      if (Math.abs(this.camera.fov - nextFov) > 0.05) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    } else if (Math.abs(this.camera.fov - BASE_FOV) > 0.05) {
      this.fovKick = 0;
      this.camera.fov = BASE_FOV;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  private computeOrbitPose(
    playerPos: Vec3Like,
    outTarget: THREE.Vector3,
    outPos: THREE.Vector3,
  ): void {
    writeVec3(playerPos, outTarget);
    outTarget.y += TARGET_HEIGHT_OFFSET;

    const horizDist = Math.cos(this.pitch) * this.distance;
    const vertDist = Math.sin(this.pitch) * this.distance;

    outPos.set(
      outTarget.x + Math.sin(this.yaw) * horizDist,
      Math.max(MIN_CAMERA_Y, outTarget.y + vertDist),
      outTarget.z + Math.cos(this.yaw) * horizDist,
    );
  }
}
