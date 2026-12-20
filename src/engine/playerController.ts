import type { CyberAudioEngine } from './audio';
import {
  resolveHorizontalMovement,
  type AabbCollider,
  type CircleCollider,
  type RoomBounds,
} from './collision';

export type PlayerExpression = 'idle' | 'jump' | 'warp';

export interface PlayerFrameEvents {
  jumped: boolean;
  doubleJumped: boolean;
  landedImpact: number;
  stepped: boolean;
  jumpPadTriggered: boolean;
  dashed?: boolean;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  jumpCount: number;
  blinkTimer: number;
  lastPulseX: number;
  lastPulseZ: number;
  lastPulseAge: number;
  expression: PlayerExpression;
  waypoint: { x: number; z: number } | null;
}

export interface JumpPad {
  x: number;
  z: number;
  radius: number;
  boost: number;
}

export type PlayerAudioSink = Pick<
  CyberAudioEngine,
  'playStep' | 'playJump' | 'playLand' | 'playJumpPad'
>;

export const PLAYER_RADIUS = 0.45;
export const MOVE_SPEED = 7.6;
export const GROUND_ACCEL = 44.0;
export const AIR_ACCEL = 22.0;
export const GRAVITY = 28.0;
export const JUMP_VELOCITY = 10.6;
export const DOUBLE_JUMP_VELOCITY = 9.8;
export const COYOTE_TIME_SECONDS = 0.1;

const MAX_AIR_JUMPS = 2;
const STEP_STRIDE = 1.85;
const WAYPOINT_ARRIVAL_RADIUS = 0.35;
const WAYPOINT_STUCK_TIMEOUT = 0.65;
const BLINK_CYCLE_SECONDS = 3.0;
const JUMP_PAD_ACTIVATION_Y = 0.35;
const DASH_SPEED = 19.6;
const DASH_DURATION_SECONDS = 0.22;
const DASH_COOLDOWN_SECONDS = 0.85;
const MAX_SUBSTEP_DT = 0.05;
const MAX_FRAME_DT = 2.0;
const TURN_DAMP_K = 16.0;

type CanonicalDirectionKey =
  | 'KeyW'
  | 'KeyS'
  | 'KeyA'
  | 'KeyD'
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight';

const KEY_ALIASES: Record<string, CanonicalDirectionKey> = {
  KeyW: 'KeyW',
  w: 'KeyW',
  W: 'KeyW',
  KeyS: 'KeyS',
  s: 'KeyS',
  S: 'KeyS',
  KeyA: 'KeyA',
  a: 'KeyA',
  A: 'KeyA',
  KeyD: 'KeyD',
  d: 'KeyD',
  D: 'KeyD',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function approachVelocity(current: number, target: number, maxDelta: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) {
    return target;
  }
  return current + Math.sign(diff) * maxDelta;
}

function findActiveJumpPad(x: number, z: number, jumpPads: readonly JumpPad[]): JumpPad | null {
  for (const pad of jumpPads) {
    if (pad.radius < 0) continue;
    const dx = x - pad.x;
    const dz = z - pad.z;
    if (dx * dx + dz * dz <= pad.radius * pad.radius) {
      return pad;
    }
  }
  return null;
}

/**
 * Kinematic 3rd-person cyber-mascot controller with coyote time, double jump,
 * jump pads, click-to-move waypoint steering, and analytical sliding collision.
 */
export class PlayerController {
  public readonly state: PlayerState;

  private readonly pressedKeys = new Set<CanonicalDirectionKey>();
  private touchX = 0;
  private touchZ = 0;
  private coyoteTimer = COYOTE_TIME_SECONDS;
  private stepAccum = 0;
  private waypointStuckTime = 0;
  private pendingJumped = false;
  private pendingDoubleJumped = false;
  private pendingDashed = false;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = 1;
  private warping = false;

  constructor(initialX = 0, initialZ = 0, initialYaw = 0) {
    this.state = {
      x: initialX,
      y: 0,
      z: initialZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: initialYaw,
      grounded: true,
      jumpCount: 0,
      blinkTimer: BLINK_CYCLE_SECONDS,
      lastPulseX: initialX,
      lastPulseZ: initialZ,
      lastPulseAge: 99,
      expression: 'idle',
      waypoint: null,
    };
  }

  public getState(): PlayerState {
    return this.state;
  }

  public setKeyState(keyOrCode: string, pressed: boolean): void {
    const canonical = KEY_ALIASES[keyOrCode];
    if (!canonical) {
      return;
    }

    if (pressed) {
      this.pressedKeys.add(canonical);
      this.state.waypoint = null;
      this.waypointStuckTime = 0;
    } else {
      this.pressedKeys.delete(canonical);
    }
  }

  /**
   * Sets normalized touch thumbstick movement (`nx` right +, `nz` down/backward + so up/forward is -1).
   */
  public setTouchMove(nx: number, nz: number): void {
    const safeX = Number.isFinite(nx) ? clamp(nx, -1, 1) : 0;
    const safeZ = Number.isFinite(nz) ? clamp(nz, -1, 1) : 0;
    const mag = Math.hypot(safeX, safeZ);

    if (mag > 1) {
      this.touchX = safeX / mag;
      this.touchZ = safeZ / mag;
    } else {
      this.touchX = safeX;
      this.touchZ = safeZ;
    }

    if (mag > 0.05) {
      this.state.waypoint = null;
      this.waypointStuckTime = 0;
    }
  }

  public setWaypoint(x: number, z: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      return;
    }
    this.state.waypoint = { x, z };
    this.waypointStuckTime = 0;
  }

  public setWarping(warping: boolean): void {
    this.warping = warping;
    this.refreshExpression();
  }

  public resetAt(x: number, z: number, yaw: number): void {
    this.state.x = x;
    this.state.y = 0;
    this.state.z = z;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.vz = 0;
    this.state.yaw = yaw;
    this.state.grounded = true;
    this.state.jumpCount = 0;
    this.state.lastPulseX = x;
    this.state.lastPulseZ = z;
    this.state.lastPulseAge = 99;
    this.state.waypoint = null;

    this.coyoteTimer = COYOTE_TIME_SECONDS;
    this.stepAccum = 0;
    this.waypointStuckTime = 0;
    this.pendingJumped = false;
    this.pendingDoubleJumped = false;
    this.pendingDashed = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.warping = false;
    this.state.expression = 'idle';
  }

  public triggerJump(): boolean {
    if (this.state.grounded || (this.state.jumpCount === 0 && this.coyoteTimer > 0)) {
      this.state.vy = JUMP_VELOCITY;
      this.state.grounded = false;
      this.state.jumpCount = 1;
      this.coyoteTimer = 0;
      this.stepAccum = 0;
      this.pendingJumped = true;
      this.refreshExpression();
      return true;
    }

    if (this.state.jumpCount < MAX_AIR_JUMPS) {
      this.state.vy = DOUBLE_JUMP_VELOCITY;
      this.state.grounded = false;
      this.state.jumpCount = MAX_AIR_JUMPS;
      this.coyoteTimer = 0;
      this.stepAccum = 0;
      this.pendingDoubleJumped = true;
      this.refreshExpression();
      return true;
    }

    return false;
  }

  public getDashCooldownRatio(): number {
    return clamp(1 - this.dashCooldown / DASH_COOLDOWN_SECONDS, 0, 1);
  }

  public isDashing(): boolean {
    return this.dashTimer > 0;
  }

  public refillDash(): void {
    this.dashCooldown = 0;
  }

  public triggerDash(cameraYaw: number): boolean {
    if (this.dashCooldown > 0 || this.dashTimer > 0) {
      return false;
    }
    const { wishX, wishZ } = this.computeWishDirection(cameraYaw);
    const wishMag = Math.hypot(wishX, wishZ);
    if (wishMag > 0.05) {
      this.dashDirX = wishX / wishMag;
      this.dashDirZ = wishZ / wishMag;
    } else {
      this.dashDirX = Math.sin(this.state.yaw);
      this.dashDirZ = Math.cos(this.state.yaw);
    }
    this.state.waypoint = null;
    this.dashTimer = DASH_DURATION_SECONDS;
    this.dashCooldown = DASH_COOLDOWN_SECONDS;
    this.pendingDashed = true;
    return true;
  }

  public update(
    dt: number,
    cameraYaw: number,
    colliders: readonly (CircleCollider | AabbCollider)[],
    bounds: RoomBounds,
    jumpPads: readonly JumpPad[],
    audio?: PlayerAudioSink | null,
  ): PlayerFrameEvents {
    const events: PlayerFrameEvents = {
      jumped: false,
      doubleJumped: false,
      landedImpact: 0,
      stepped: false,
      jumpPadTriggered: false,
      dashed: false,
    };

    if (this.pendingDashed) {
      events.dashed = true;
      this.pendingDashed = false;
      this.recordPulse();
    }

    if (this.pendingJumped) {
      events.jumped = true;
      this.pendingJumped = false;
      this.recordPulse();
      audio?.playJump(false);
    }

    if (this.pendingDoubleJumped) {
      events.doubleJumped = true;
      this.pendingDoubleJumped = false;
      this.recordPulse();
      audio?.playJump(true);
    }

    if (!Number.isFinite(dt) || dt <= 0) {
      return events;
    }

    const totalDt = Math.min(dt, MAX_FRAME_DT);
    const substeps = Math.max(1, Math.ceil(totalDt / MAX_SUBSTEP_DT));
    const stepDt = totalDt / substeps;

    for (let i = 0; i < substeps; i += 1) {
      this.stepSubframe(stepDt, cameraYaw, colliders, bounds, jumpPads, audio, events);
    }

    return events;
  }

  private stepSubframe(
    dt: number,
    cameraYaw: number,
    colliders: readonly (CircleCollider | AabbCollider)[],
    bounds: RoomBounds,
    jumpPads: readonly JumpPad[],
    audio: PlayerAudioSink | null | undefined,
    events: PlayerFrameEvents,
  ): void {
    this.state.lastPulseAge = Math.min(99, this.state.lastPulseAge + dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.state.blinkTimer -= dt;
    if (this.state.blinkTimer <= 0) {
      this.state.blinkTimer += BLINK_CYCLE_SECONDS;
    }

    const { wishX, wishZ, manualActive } = this.computeWishDirection(cameraYaw);

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.state.vx = this.dashDirX * DASH_SPEED;
      this.state.vz = this.dashDirZ * DASH_SPEED;
    } else {
      const accel = this.state.grounded ? GROUND_ACCEL : AIR_ACCEL;
      const maxDeltaV = accel * dt;
      this.state.vx = approachVelocity(this.state.vx, wishX * MOVE_SPEED, maxDeltaV);
      this.state.vz = approachVelocity(this.state.vz, wishZ * MOVE_SPEED, maxDeltaV);
    }

    const prevX = this.state.x;
    const prevZ = this.state.z;
    const resolved = resolveHorizontalMovement(
      prevX + this.state.vx * dt,
      prevZ + this.state.vz * dt,
      PLAYER_RADIUS,
      colliders,
      bounds,
    );
    this.state.x = resolved.x;
    this.state.z = resolved.z;

    const movedDist = Math.hypot(resolved.x - prevX, resolved.z - prevZ);

    if (!manualActive && this.state.waypoint !== null) {
      if (movedDist < 0.25 * MOVE_SPEED * dt) {
        this.waypointStuckTime += dt;
        if (this.waypointStuckTime >= WAYPOINT_STUCK_TIMEOUT) {
          this.state.waypoint = null;
          this.waypointStuckTime = 0;
        }
      } else {
        this.waypointStuckTime = 0;
      }
    }

    const wishMag = Math.hypot(wishX, wishZ);
    const velMag = Math.hypot(this.state.vx, this.state.vz);
    if (wishMag > 0.05 || velMag > 0.35) {
      const faceX = wishMag > 0.05 ? wishX : this.state.vx;
      const faceZ = wishMag > 0.05 ? wishZ : this.state.vz;
      const targetYaw = Math.atan2(faceX, faceZ);
      const deltaYaw = normalizeAngle(targetYaw - this.state.yaw);
      this.state.yaw = normalizeAngle(this.state.yaw + deltaYaw * (1 - Math.exp(-TURN_DAMP_K * dt)));
    }

    if (this.state.grounded && velMag > 1.0 && movedDist > 0.001) {
      this.stepAccum += movedDist;
      if (this.stepAccum >= STEP_STRIDE) {
        this.stepAccum -= STEP_STRIDE;
        events.stepped = true;
        this.recordPulse();
        audio?.playStep();
      }
    } else {
      this.stepAccum = 0;
    }

    if (!this.state.grounded) {
      this.state.vy -= GRAVITY * dt;
      this.state.y += this.state.vy * dt;

      if (this.state.jumpCount === 0) {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      if (this.state.y <= 0) {
        const impactSpeed = Math.abs(this.state.vy);
        this.state.y = 0;

        const padOnTouchdown = findActiveJumpPad(this.state.x, this.state.z, jumpPads);
        if (padOnTouchdown) {
          this.launchFromJumpPad(padOnTouchdown, audio, events);
        } else {
          this.state.vy = 0;
          this.state.grounded = true;
          this.state.jumpCount = 0;
          this.coyoteTimer = COYOTE_TIME_SECONDS;
          if (impactSpeed > 0.5) {
            events.landedImpact = Math.max(events.landedImpact, impactSpeed);
            this.recordPulse();
            audio?.playLand(impactSpeed);
          }
        }
      }
    } else {
      this.state.y = 0;
      this.state.vy = 0;
      this.coyoteTimer = COYOTE_TIME_SECONDS;
    }

    if (
      !events.jumpPadTriggered &&
      (this.state.grounded || (this.state.y <= JUMP_PAD_ACTIVATION_Y && this.state.vy <= 0))
    ) {
      const pad = findActiveJumpPad(this.state.x, this.state.z, jumpPads);
      if (pad) {
        this.launchFromJumpPad(pad, audio, events);
      }
    }

    this.refreshExpression();
  }

  private computeWishDirection(cameraYaw: number): {
    wishX: number;
    wishZ: number;
    manualActive: boolean;
  } {
    const kbZ =
      (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown') ? 1 : 0) -
      (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp') ? 1 : 0);
    const kbX =
      (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight') ? 1 : 0) -
      (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft') ? 1 : 0);

    const localX = clamp(kbX + this.touchX, -1, 1);
    const localZ = clamp(kbZ + this.touchZ, -1, 1);
    const localMag = Math.hypot(localX, localZ);

    if (localMag > 0.05) {
      const norm = localMag > 1 ? localMag : 1;
      const nx = localX / norm;
      const nz = localZ / norm;
      const sinYaw = Math.sin(cameraYaw);
      const cosYaw = Math.cos(cameraYaw);
      return {
        wishX: nx * cosYaw + nz * sinYaw,
        wishZ: -nx * sinYaw + nz * cosYaw,
        manualActive: true,
      };
    }

    if (this.state.waypoint !== null) {
      const dx = this.state.waypoint.x - this.state.x;
      const dz = this.state.waypoint.z - this.state.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= WAYPOINT_ARRIVAL_RADIUS) {
        this.state.waypoint = null;
        this.waypointStuckTime = 0;
        return { wishX: 0, wishZ: 0, manualActive: false };
      }

      const speedScale = Math.max(0.45, Math.min(1, dist / 0.9));
      return {
        wishX: (dx / dist) * speedScale,
        wishZ: (dz / dist) * speedScale,
        manualActive: false,
      };
    }

    return { wishX: 0, wishZ: 0, manualActive: false };
  }

  private launchFromJumpPad(
    pad: JumpPad,
    audio: PlayerAudioSink | null | undefined,
    events: PlayerFrameEvents,
  ): void {
    this.state.vy = pad.boost;
    this.state.grounded = false;
    this.state.jumpCount = 1;
    this.coyoteTimer = 0;
    this.stepAccum = 0;
    events.jumpPadTriggered = true;
    this.recordPulse();
    audio?.playJumpPad();
  }

  private recordPulse(): void {
    this.state.lastPulseX = this.state.x;
    this.state.lastPulseZ = this.state.z;
    this.state.lastPulseAge = 0;
  }

  private refreshExpression(): void {
    if (this.warping) {
      this.state.expression = 'warp';
      return;
    }
    this.state.expression = this.state.grounded ? 'idle' : 'jump';
  }
}
