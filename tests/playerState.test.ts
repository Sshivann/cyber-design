import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraRig } from '../src/engine/cameraRig';
import type { RoomBounds } from '../src/engine/collision';
import { PlayerController, type JumpPad } from '../src/engine/playerController';

function createMockAudio() {
  return {
    playStep: vi.fn(),
    playJump: vi.fn(),
    playLand: vi.fn(),
    playJumpPad: vi.fn(),
  };
}

describe('PlayerController', () => {
  const bounds: RoomBounds = { kind: 'circle', radius: 17 };

  it('immediately clears waypoint when directional keyboard input (W) is pressed', () => {
    const player = new PlayerController(0, 5, 0);
    player.setWaypoint(6, -4);
    expect(player.state.waypoint).toEqual({ x: 6, z: -4 });

    player.setKeyState('KeyW', true);
    expect(player.state.waypoint).toBeNull();

    // Also verify raw 'w' key input clears waypoint immediately
    player.setKeyState('KeyW', false);
    player.setWaypoint(-3, 2);
    expect(player.state.waypoint).toEqual({ x: -3, z: 2 });
    player.setKeyState('w', true);
    expect(player.state.waypoint).toBeNull();
  });

  it('allows ground jump + 1 mid-air thruster double jump, rejects a 3rd air jump, and resets on landing', () => {
    const audio = createMockAudio();
    const player = new PlayerController(0, 0, 0);

    expect(player.state.grounded).toBe(true);
    expect(player.state.jumpCount).toBe(0);

    // 1st jump (ground)
    expect(player.triggerJump()).toBe(true);
    expect(player.state.grounded).toBe(false);
    expect(player.state.jumpCount).toBe(1);
    expect(player.state.vy).toBeGreaterThan(0);

    const frame1 = player.update(0.05, 0, [], bounds, [], audio);
    expect(frame1.jumped).toBe(true);
    expect(frame1.doubleJumped).toBe(false);
    expect(audio.playJump).toHaveBeenCalledWith(false);
    expect(player.state.y).toBeGreaterThan(0);
    expect(player.state.grounded).toBe(false);

    // 2nd jump (mid-air double jump)
    expect(player.triggerJump()).toBe(true);
    expect(player.state.jumpCount).toBe(2);

    const frame2 = player.update(0.05, 0, [], bounds, [], audio);
    expect(frame2.jumped).toBe(false);
    expect(frame2.doubleJumped).toBe(true);
    expect(audio.playJump).toHaveBeenCalledWith(true);

    // 3rd jump in mid-air must be rejected
    const vyBeforeRejectedJump = player.state.vy;
    expect(player.triggerJump()).toBe(false);
    expect(player.state.jumpCount).toBe(2);
    expect(player.state.vy).toBe(vyBeforeRejectedJump);

    // Simulate until landing
    let landedImpact = 0;
    for (let i = 0; i < 60; i += 1) {
      const events = player.update(0.05, 0, [], bounds, [], audio);
      if (events.landedImpact > 0) {
        landedImpact = events.landedImpact;
        break;
      }
    }

    expect(landedImpact).toBeGreaterThan(0);
    expect(player.state.grounded).toBe(true);
    expect(player.state.y).toBe(0);
    expect(player.state.jumpCount).toBe(0);
    expect(player.state.lastPulseAge).toBe(0);
    expect(audio.playLand).toHaveBeenCalledTimes(1);

    // Jump count is reset after landing, so jumping works again
    expect(player.triggerJump()).toBe(true);
    expect(player.state.jumpCount).toBe(1);
  });

  it('steers toward waypoint and clears it on arrival', () => {
    const audio = createMockAudio();
    const player = new PlayerController(0, 0, 0);
    player.setWaypoint(3, 0);

    for (let i = 0; i < 60; i += 1) {
      player.update(0.05, 0, [], bounds, [], audio);
      if (player.state.waypoint === null) {
        break;
      }
    }

    expect(player.state.waypoint).toBeNull();
    expect(player.state.x).toBeCloseTo(3, 0);
    expect(player.state.z).toBeCloseTo(0, 1);
    expect(audio.playStep).toHaveBeenCalled();
  });

  it('launches from jump pads, sets jumpCount = 1, and records pulse position', () => {
    const audio = createMockAudio();
    const player = new PlayerController(4, -2, 0);
    const jumpPads: JumpPad[] = [{ x: 4, z: -2, radius: 1.4, boost: 16.5 }];

    const events = player.update(0.016, 0, [], bounds, jumpPads, audio);

    expect(events.jumpPadTriggered).toBe(true);
    expect(player.state.grounded).toBe(false);
    expect(player.state.vy).toBe(16.5);
    expect(player.state.jumpCount).toBe(1);
    expect(player.state.lastPulseX).toBeCloseTo(4, 5);
    expect(player.state.lastPulseZ).toBeCloseTo(-2, 5);
    expect(player.state.lastPulseAge).toBe(0);
    expect(audio.playJumpPad).toHaveBeenCalledTimes(1);

    // Player still gets 1 mid-air thruster boost after a jump pad launch
    expect(player.triggerJump()).toBe(true);
    expect(player.state.jumpCount).toBe(2);
    expect(player.triggerJump()).toBe(false);
  });

  it('supports 0.1s coyote time before falling into air-only jump state', () => {
    const audio = createMockAudio();
    const withinCoyote = new PlayerController(0, 0, 0);
    withinCoyote.state.grounded = false;
    withinCoyote.state.y = 1.5;

    // 0.06s airborne is still inside 0.1s coyote window -> counts as ground jump (jumpCount = 1)
    withinCoyote.update(0.06, 0, [], bounds, [], audio);
    expect(withinCoyote.triggerJump()).toBe(true);
    expect(withinCoyote.state.jumpCount).toBe(1);
    // Double jump remains available
    expect(withinCoyote.triggerJump()).toBe(true);
    expect(withinCoyote.state.jumpCount).toBe(2);
    expect(withinCoyote.triggerJump()).toBe(false);

    // Beyond 0.1s coyote window -> mid-air jump consumes air charge (jumpCount = 2)
    const pastCoyote = new PlayerController(0, 0, 0);
    pastCoyote.state.grounded = false;
    pastCoyote.state.y = 2.0;
    pastCoyote.update(0.12, 0, [], bounds, [], audio);
    expect(pastCoyote.triggerJump()).toBe(true);
    expect(pastCoyote.state.jumpCount).toBe(2);
    expect(pastCoyote.triggerJump()).toBe(false);
  });

  it('moves relative to cameraYaw, cancels waypoint on touch move, and resets cleanly via resetAt', () => {
    const audio = createMockAudio();
    const player = new PlayerController(0, 0, 0);

    // With cameraYaw = PI/2, camera looks toward -X, so pressing W moves toward -X
    player.setKeyState('KeyW', true);
    player.update(0.1, Math.PI / 2, [], bounds, [], audio);
    expect(player.state.x).toBeLessThan(0);
    expect(Math.abs(player.state.z)).toBeLessThan(1e-4);

    player.setKeyState('KeyW', false);
    player.setWaypoint(8, 8);
    expect(player.state.waypoint).toEqual({ x: 8, z: 8 });
    player.setTouchMove(0, -1);
    expect(player.state.waypoint).toBeNull();

    player.resetAt(2, -5, Math.PI);
    expect(player.state.x).toBe(2);
    expect(player.state.z).toBe(-5);
    expect(player.state.y).toBe(0);
    expect(player.state.vx).toBe(0);
    expect(player.state.vz).toBe(0);
    expect(player.state.yaw).toBe(Math.PI);
    expect(player.state.grounded).toBe(true);
    expect(player.state.jumpCount).toBe(0);
    expect(player.state.expression).toBe('idle');
  });
});

describe('CameraRig', () => {
  it('clamps pitch strictly within [0.18, 1.15] rad and keeps camera above floor y = 0 under extreme drags', () => {
    const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 200);
    const rig = new CameraRig(camera);
    const playerPos = new THREE.Vector3(0, 0, 0);

    // Extreme downward/negative drag attempt
    rig.addOrbitDelta(0, -100000);
    rig.addZoomDelta(-1000); // push to minimum orbit distance
    for (let i = 0; i < 60; i += 1) {
      rig.update(0.05, playerPos);
      expect(rig.getPitch()).toBeGreaterThanOrEqual(0.18 - 1e-6);
      expect(rig.getPitch()).toBeLessThanOrEqual(1.15 + 1e-6);
      expect(camera.position.y).toBeGreaterThan(0);
    }
    expect(rig.getPitch()).toBeCloseTo(0.18, 3);

    // Extreme upward/positive drag attempt
    rig.addOrbitDelta(0, 100000);
    for (let i = 0; i < 60; i += 1) {
      rig.update(0.05, playerPos);
      expect(rig.getPitch()).toBeGreaterThanOrEqual(0.18 - 1e-6);
      expect(rig.getPitch()).toBeLessThanOrEqual(1.15 + 1e-6);
      expect(camera.position.y).toBeGreaterThan(0);
    }
    expect(rig.getPitch()).toBeCloseTo(1.15, 3);
  });

  it('smoothly blends to inspect pose and back to player orbit when cleared', () => {
    const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 200);
    const rig = new CameraRig(camera);
    const playerPos = new THREE.Vector3(0, 0, 5);

    rig.update(0.016, playerPos);
    const orbitPos = camera.position.clone();

    rig.setInspectPose(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(3, 2.5, 4));
    for (let i = 0; i < 80; i += 1) {
      rig.update(0.05, playerPos);
    }

    expect(camera.position.x).toBeCloseTo(3, 2);
    expect(camera.position.y).toBeCloseTo(2.5, 2);
    expect(camera.position.z).toBeCloseTo(4, 2);

    rig.clearInspectPose();
    for (let i = 0; i < 80; i += 1) {
      rig.update(0.05, playerPos);
    }

    expect(camera.position.distanceTo(orbitPos)).toBeLessThan(0.05);
  });

  it('tracks damped orbit yaw via getYaw() and clamps zoom distance', () => {
    const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 200);
    const rig = new CameraRig(camera);
    const playerPos = new THREE.Vector3(0, 0, 0);

    expect(rig.getYaw()).toBe(0);
    rig.addOrbitDelta(-100, 0);
    rig.addZoomDelta(10000);
    for (let i = 0; i < 40; i += 1) {
      rig.update(0.05, playerPos);
    }
    expect(rig.getYaw()).toBeCloseTo(0.6, 2);
    expect(rig.getDistance()).toBeCloseTo(16.0, 2);

    rig.addZoomDelta(-10000);
    for (let i = 0; i < 40; i += 1) {
      rig.update(0.05, playerPos);
    }
    expect(rig.getDistance()).toBeCloseTo(4.2, 2);
  });
});
