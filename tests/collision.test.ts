import { describe, expect, it } from 'vitest';
import {
  findNearestTrigger,
  resolveHorizontalMovement,
  type AabbCollider,
  type CircleCollider,
  type RoomBounds,
  type TriggerZone,
} from '../src/engine/collision';

describe('resolveHorizontalMovement', () => {
  const rectBounds: RoomBounds = { kind: 'rect', halfWidth: 20, halfDepth: 20 };
  const circleBounds: RoomBounds = { kind: 'circle', radius: 15 };
  const playerRadius = 0.5;

  it('slides along the free axis when moving diagonally into an AABB collider', () => {
    const wall: AabbCollider = {
      kind: 'aabb',
      minX: 2,
      maxX: 4,
      minZ: -4,
      maxZ: 4,
    };

    // Player approaches from the left side (x < minX) moving diagonally (+X, +Z)
    const resolved = resolveHorizontalMovement(1.8, 1.25, playerRadius, [wall], rectBounds);

    // X should be pushed out to wall.minX - playerRadius (1.5), while Z slides freely to 1.25
    expect(resolved.x).toBeCloseTo(1.5, 5);
    expect(resolved.z).toBeCloseTo(1.25, 5);
    expect(resolved.x).toBeLessThanOrEqual(wall.minX - playerRadius + 1e-6);
  });

  it('rounds AABB corners smoothly when moving diagonally past a corner', () => {
    const box: AabbCollider = {
      kind: 'aabb',
      minX: 1,
      maxX: 3,
      minZ: 1,
      maxZ: 3,
    };

    // Player center near bottom-left corner (1, 1) within playerRadius
    const resolved = resolveHorizontalMovement(0.7, 0.7, playerRadius, [box], rectBounds);

    const dx = resolved.x - box.minX;
    const dz = resolved.z - box.minZ;
    const cornerDist = Math.hypot(dx, dz);

    expect(cornerDist).toBeCloseTo(playerRadius, 5);
    expect(resolved.x).toBeLessThan(box.minX);
    expect(resolved.z).toBeLessThan(box.minZ);
  });

  it('pushes out cleanly along minimum penetration normal when center is inside an AABB', () => {
    const box: AabbCollider = {
      kind: 'aabb',
      minX: -2,
      maxX: 2,
      minZ: -2,
      maxZ: 2,
    };

    // Inside box, closest to minX face (-2)
    const resolved = resolveHorizontalMovement(-1.7, 0.2, playerRadius, [box], rectBounds);
    expect(resolved.x).toBeCloseTo(box.minX - playerRadius, 5);
    expect(resolved.z).toBeCloseTo(0.2, 5);
  });

  it('resolves pressing into two overlapping CircleCollider pillars without oscillation or overlap', () => {
    const pillarA: CircleCollider = { kind: 'circle', x: -0.6, z: 0, radius: 1.0 };
    const pillarB: CircleCollider = { kind: 'circle', x: 0.6, z: 0, radius: 1.0 };
    const colliders = [pillarA, pillarB];

    // Press into the cleft between the two overlapping pillars from +Z
    let pos = { x: 0.05, z: 1.0 };
    for (let step = 0; step < 5; step += 1) {
      pos = resolveHorizontalMovement(pos.x, pos.z - 0.15, playerRadius, colliders, rectBounds);
    }

    const distA = Math.hypot(pos.x - pillarA.x, pos.z - pillarA.z);
    const distB = Math.hypot(pos.x - pillarB.x, pos.z - pillarB.z);
    const minAllowed = 1.0 + playerRadius;

    expect(Number.isFinite(pos.x)).toBe(true);
    expect(Number.isFinite(pos.z)).toBe(true);
    expect(distA).toBeGreaterThanOrEqual(minAllowed - 1e-4);
    expect(distB).toBeGreaterThanOrEqual(minAllowed - 1e-4);
  });

  it('handles concentric CircleCollider without producing NaN', () => {
    const pillar: CircleCollider = { kind: 'circle', x: 3, z: -2, radius: 1.0 };
    const resolved = resolveHorizontalMovement(3, -2, playerRadius, [pillar], rectBounds);

    expect(Number.isFinite(resolved.x)).toBe(true);
    expect(Number.isFinite(resolved.z)).toBe(true);
    expect(Math.hypot(resolved.x - pillar.x, resolved.z - pillar.z)).toBeCloseTo(
      pillar.radius + playerRadius,
      5,
    );
  });

  it('clamps smoothly inside circle RoomBounds accounting for playerRadius', () => {
    const resolved = resolveHorizontalMovement(30, 40, playerRadius, [], circleBounds);
    const maxRadius = circleBounds.radius - playerRadius;
    const dist = Math.hypot(resolved.x, resolved.z);

    expect(dist).toBeCloseTo(maxRadius, 5);
    expect(resolved.x).toBeCloseTo(maxRadius * (3 / 5), 5);
    expect(resolved.z).toBeCloseTo(maxRadius * (4 / 5), 5);
  });

  it('clamps smoothly inside rect RoomBounds accounting for playerRadius', () => {
    const resolved = resolveHorizontalMovement(-25, 22, playerRadius, [], rectBounds);

    expect(resolved.x).toBeCloseTo(-(rectBounds.halfWidth - playerRadius), 5);
    expect(resolved.z).toBeCloseTo(rectBounds.halfDepth - playerRadius, 5);
  });

  it('keeps player inside arena bounds even when a collider pushes toward the boundary', () => {
    const edgePillar: CircleCollider = { kind: 'circle', x: 13.8, z: 0, radius: 1.2 };
    const resolved = resolveHorizontalMovement(14.5, 0, playerRadius, [edgePillar], circleBounds);

    const distFromOrigin = Math.hypot(resolved.x, resolved.z);
    expect(distFromOrigin).toBeLessThanOrEqual(circleBounds.radius - playerRadius + 1e-6);
  });
});

describe('findNearestTrigger', () => {
  type ZoneKind = 'portal' | 'terminal' | 'return';

  const zones: TriggerZone<ZoneKind>[] = [
    { id: 'p1', kind: 'portal', x: 0, z: 0, radius: 2.5, label: 'Portal 1' },
    { id: 't1', kind: 'terminal', x: 3, z: 0, radius: 2.5, label: 'Terminal 1' },
    { id: 'r1', kind: 'return', x: -10, z: -10, radius: 2.0, label: 'Return Pad' },
  ];

  it('returns null when outside all zone radii', () => {
    expect(findNearestTrigger(10, 10, zones)).toBeNull();
    expect(findNearestTrigger(0, 2.51, zones)).toBeNull();
    expect(findNearestTrigger(0, 0, [])).toBeNull();
  });

  it('selects the closest zone when overlapping two trigger radii', () => {
    // At x = 1.2, z = 0: distance to p1 is 1.2 (<= 2.5), distance to t1 is 1.8 (<= 2.5)
    expect(findNearestTrigger(1.2, 0, zones)?.id).toBe('p1');

    // At x = 2.1, z = 0: distance to p1 is 2.1 (<= 2.5), distance to t1 is 0.9 (<= 2.5)
    expect(findNearestTrigger(2.1, 0, zones)?.id).toBe('t1');
  });

  it('includes positions right on the zone radius boundary', () => {
    expect(findNearestTrigger(-10, -8, zones)?.id).toBe('r1');
  });
});
