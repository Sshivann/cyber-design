export interface Vec2 {
  x: number;
  z: number;
}

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  radius: number;
}

export interface AabbCollider {
  kind: 'aabb';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type RoomBounds =
  | { kind: 'circle'; radius: number }
  | { kind: 'rect'; halfWidth: number; halfDepth: number };

export interface TriggerZone<T extends string> {
  id: string;
  kind: T;
  x: number;
  z: number;
  radius: number;
  label: string;
}

const PROJECTION_ITERATIONS = 3;
const EPSILON_SQ = 1e-12;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolveCircleCollider(
  x: number,
  z: number,
  playerRadius: number,
  collider: CircleCollider,
): Vec2 {
  const minDist = collider.radius + playerRadius;
  const dx = x - collider.x;
  const dz = z - collider.z;
  const distSq = dx * dx + dz * dz;

  if (distSq >= minDist * minDist) {
    return { x, z };
  }

  if (distSq <= EPSILON_SQ) {
    // Deterministic fallback when the player center coincides with the collider center.
    return { x: collider.x + minDist, z: collider.z };
  }

  const dist = Math.sqrt(distSq);
  const push = minDist - dist;
  return {
    x: x + (dx / dist) * push,
    z: z + (dz / dist) * push,
  };
}

function resolveAabbCollider(
  x: number,
  z: number,
  playerRadius: number,
  collider: AabbCollider,
): Vec2 {
  const closestX = clamp(x, collider.minX, collider.maxX);
  const closestZ = clamp(z, collider.minZ, collider.maxZ);
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq > EPSILON_SQ) {
    if (distSq >= playerRadius * playerRadius) {
      return { x, z };
    }
    const dist = Math.sqrt(distSq);
    const push = playerRadius - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
    };
  }

  // Player center is inside (or on the edge of) the AABB: eject along shallowest face normal.
  const penLeft = x - collider.minX;
  const penRight = collider.maxX - x;
  const penTop = z - collider.minZ;
  const penBottom = collider.maxZ - z;
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);

  if (minPen === penLeft) {
    return { x: collider.minX - playerRadius, z };
  }
  if (minPen === penRight) {
    return { x: collider.maxX + playerRadius, z };
  }
  if (minPen === penTop) {
    return { x, z: collider.minZ - playerRadius };
  }
  return { x, z: collider.maxZ + playerRadius };
}

function clampToRoomBounds(x: number, z: number, playerRadius: number, bounds: RoomBounds): Vec2 {
  if (bounds.kind === 'circle') {
    const maxRadius = Math.max(0, bounds.radius - playerRadius);
    const distSq = x * x + z * z;
    if (distSq <= maxRadius * maxRadius) {
      return { x, z };
    }
    const dist = Math.sqrt(distSq);
    if (dist <= EPSILON_SQ) {
      return { x: 0, z: 0 };
    }
    return {
      x: (x / dist) * maxRadius,
      z: (z / dist) * maxRadius,
    };
  }

  const limitX = Math.max(0, bounds.halfWidth - playerRadius);
  const limitZ = Math.max(0, bounds.halfDepth - playerRadius);
  return {
    x: clamp(x, -limitX, limitX),
    z: clamp(z, -limitZ, limitZ),
  };
}

/**
 * Resolves horizontal XZ player movement against static colliders and room bounds
 * using iterative projection so sliding and corner wedges remain stable inside the arena.
 */
export function resolveHorizontalMovement(
  nextX: number,
  nextZ: number,
  playerRadius: number,
  colliders: readonly (CircleCollider | AabbCollider)[],
  bounds: RoomBounds,
): Vec2 {
  let pos: Vec2 = { x: nextX, z: nextZ };

  for (let iter = 0; iter < PROJECTION_ITERATIONS; iter += 1) {
    for (const collider of colliders) {
      pos =
        collider.kind === 'circle'
          ? resolveCircleCollider(pos.x, pos.z, playerRadius, collider)
          : resolveAabbCollider(pos.x, pos.z, playerRadius, collider);
    }
    pos = clampToRoomBounds(pos.x, pos.z, playerRadius, bounds);
  }

  return pos;
}

/**
 * Returns the nearest trigger zone whose radius contains (x, z), or null if none match.
 */
export function findNearestTrigger<T extends string>(
  x: number,
  z: number,
  zones: readonly TriggerZone<T>[],
): TriggerZone<T> | null {
  let nearest: TriggerZone<T> | null = null;
  let nearestDistSq = Infinity;

  for (const zone of zones) {
    const dx = x - zone.x;
    const dz = z - zone.z;
    const distSq = dx * dx + dz * dz;
    if (zone.radius >= 0 && distSq <= zone.radius * zone.radius && distSq < nearestDistSq) {
      nearestDistSq = distSq;
      nearest = zone;
    }
  }

  return nearest;
}
