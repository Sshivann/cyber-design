import type { RoomId } from '../data/portfolio';
import type { RoomBounds } from './collision';

export interface DistrictLayoutSpec {
  id: RoomId;
  centerX: number;
  centerZ: number;
  radius: number;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  archX?: number;
  archZ?: number;
  archRotationY?: number;
  inspectX?: number;
  inspectZ?: number;
  inspectCamera?: {
    pos: [number, number, number];
    target: [number, number, number];
  };
}

export const OPEN_WORLD_BOUNDS: RoomBounds = {
  kind: 'rect',
  halfWidth: 50,
  halfDepth: 50,
};

export const DISTRICT_LAYOUTS: Record<RoomId, DistrictLayoutSpec> = {
  nexus: {
    id: 'nexus',
    centerX: 0,
    centerZ: 0,
    radius: 14,
    spawnX: 0,
    spawnZ: 9.5,
    spawnYaw: Math.PI,
  },
  akira: {
    id: 'akira',
    centerX: -34,
    centerZ: 0,
    radius: 12.2,
    spawnX: -24.5,
    spawnZ: 0,
    spawnYaw: -Math.PI / 2,
    archX: -14.5,
    archZ: 0,
    archRotationY: Math.PI / 2,
    inspectX: -28.0,
    inspectZ: 3.6,
    inspectCamera: {
      pos: [-25.6, 4.6, 8.8],
      target: [-34.0, 2.8, 0],
    },
  },
  katana: {
    id: 'katana',
    centerX: 0,
    centerZ: -34,
    radius: 13.0,
    spawnX: 0,
    spawnZ: -23.0,
    spawnYaw: Math.PI,
    archX: 0,
    archZ: -14.5,
    archRotationY: 0,
    inspectX: 0,
    inspectZ: -27.2,
    inspectCamera: {
      pos: [0, 5.2, -21.0],
      target: [0, 6.2, -39.0],
    },
  },
  vortex: {
    id: 'vortex',
    centerX: 34,
    centerZ: 0,
    radius: 12.2,
    spawnX: 24.5,
    spawnZ: 0,
    spawnYaw: Math.PI / 2,
    archX: 14.5,
    archZ: 0,
    archRotationY: -Math.PI / 2,
    inspectX: 28.0,
    inspectZ: 3.6,
    inspectCamera: {
      pos: [25.6, 4.8, 8.8],
      target: [34.0, 2.9, 0],
    },
  },
  cyberfix: {
    id: 'cyberfix',
    centerX: -26,
    centerZ: 30,
    radius: 11.4,
    spawnX: -19.2,
    spawnZ: 22.0,
    spawnYaw: Math.atan2(-6.8, 8.0),
    archX: -10.5,
    archZ: 12.0,
    archRotationY: Math.atan2(-10.5, 12.0) + Math.PI,
    inspectX: -21.0,
    inspectZ: 26.2,
    inspectCamera: {
      pos: [-18.2, 4.4, 21.8],
      target: [-26.0, 2.3, 30.0],
    },
  },
  signal: {
    id: 'signal',
    centerX: 26,
    centerZ: 30,
    radius: 11.4,
    spawnX: 19.2,
    spawnZ: 22.0,
    spawnYaw: Math.atan2(6.8, 8.0),
    archX: 10.5,
    archZ: 12.0,
    archRotationY: Math.atan2(10.5, 12.0) + Math.PI,
    inspectX: 21.0,
    inspectZ: 26.2,
    inspectCamera: {
      pos: [17.8, 4.2, 20.4],
      target: [26.8, 2.5, 31.2],
    },
  },
};

export const DISTRICT_ORDER: readonly RoomId[] = [
  'nexus',
  'akira',
  'katana',
  'vortex',
  'cyberfix',
  'signal',
];

/**
 * Returns whichever district contains `(x, z)` cleanly, preferring the nearest
 * district inside its radius and falling back to `'nexus'` in connecting streets.
 */
export function detectActiveDistrict(x: number, z: number): RoomId {
  let bestId: RoomId = 'nexus';
  let bestRatio = Infinity;

  for (const id of DISTRICT_ORDER) {
    if (id === 'nexus') {
      continue;
    }
    const spec = DISTRICT_LAYOUTS[id];
    const dist = Math.hypot(x - spec.centerX, z - spec.centerZ);
    if (dist <= spec.radius) {
      const ratio = dist / spec.radius;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        bestId = id;
      }
    }
  }

  return bestId;
}
