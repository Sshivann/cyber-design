import * as THREE from 'three';

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const x = (px - cx) / rx;
  const y = (py - cy) / ry;
  const z = (pz - cz) / rz;
  const k0 = Math.hypot(x, y, z);
  if (k0 < 1e-6) {
    return -Math.min(rx, ry, rz);
  }
  const k1 = Math.hypot(x / rx, y / ry, z / rz);
  return (k0 * (k0 - 1)) / Math.max(k1, 1e-6);
}

function sdRoundCone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / Math.max(l2, 1e-6);

  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;

  const xox = pax * l2 - bax * y;
  const xoy = pay * l2 - bay * y;
  const xoz = paz * l2 - baz * y;
  const x2 = xox * xox + xoy * xoy + xoz * xoz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) {
    return Math.sqrt(Math.max(0, x2 + z2)) * il2 - r2;
  }
  if (Math.sign(y) * a2 * y2 < k) {
    return Math.sqrt(Math.max(0, x2 + y2)) * il2 - r1;
  }
  return (Math.sqrt(Math.max(0, x2 * a2 * il2)) + y * rr) * il2 - r1;
}

/**
 * Signed distance field (SDF) of an organic, seamless Gengar sculpture
 * (~1.42m tall, feet resting flush on y=0, facing +Z).
 */
export function evaluateGengarSdf(px: number, py: number, pz: number): number {
  const ax = Math.abs(px);

  // 1. Plump, pear-round Gengar body/head fusion
  let d = sdEllipsoid(px, py, pz, 0, 0.72, 0.0, 0.50, 0.45, 0.46);
  const belly = sdEllipsoid(px, py, pz, 0, 0.54, 0.03, 0.49, 0.34, 0.45);
  d = smin(d, belly, 0.14);

  // Subtle broad lower cheeks/jawline
  const cheek = sdEllipsoid(ax, py, pz, 0.25, 0.62, 0.16, 0.24, 0.21, 0.26);
  d = smin(d, cheek, 0.14);

  // 2. Iconic wide, chunky, slightly curved pointed Gengar ears
  const ear = sdRoundCone(ax, py, pz, 0.26, 0.94, -0.02, 0.58, 1.38, -0.09, 0.195, 0.026);
  d = smin(d, ear, 0.09);

  // 3. Three swept wild forehead hair tufts between the ears
  const tuftCenter = sdRoundCone(px, py, pz, 0, 1.07, 0.06, 0, 1.34, -0.14, 0.125, 0.022);
  const tuftSide = sdRoundCone(ax, py, pz, 0.12, 1.05, 0.01, 0.19, 1.27, -0.14, 0.095, 0.02);
  d = smin(d, tuftCenter, 0.06);
  d = smin(d, tuftSide, 0.055);

  // 4. Jagged dorsal spine spikes marching down the curved back (-Z)
  const sp1 = sdRoundCone(px, py, pz, 0, 0.95, -0.18, 0, 1.12, -0.46, 0.115, 0.022);
  const sp2 = sdRoundCone(px, py, pz, 0, 0.78, -0.32, 0, 0.89, -0.60, 0.105, 0.022);
  const sp3 = sdRoundCone(px, py, pz, 0, 0.61, -0.36, 0, 0.68, -0.62, 0.092, 0.02);
  d = smin(d, sp1, 0.055);
  d = smin(d, sp2, 0.05);
  d = smin(d, sp3, 0.045);

  // 5. Short, plump, tapering Gengar tail curling gently out the back
  const tail = sdRoundCone(px, py, pz, 0, 0.37, -0.27, 0, 0.45, -0.74, 0.19, 0.032);
  d = smin(d, tail, 0.09);

  // 6. Seamless chunky stubby arms flowing out from rounded shoulders + 3 plump fingers
  const arm = sdRoundCone(ax, py, pz, 0.38, 0.65, 0.02, 0.68, 0.46, 0.12, 0.155, 0.095);
  d = smin(d, arm, 0.085);

  const f1 = sdRoundCone(ax, py, pz, 0.66, 0.46, 0.14, 0.75, 0.40, 0.19, 0.042, 0.022);
  const f2 = sdRoundCone(ax, py, pz, 0.68, 0.44, 0.11, 0.77, 0.37, 0.12, 0.042, 0.022);
  const f3 = sdRoundCone(ax, py, pz, 0.67, 0.46, 0.07, 0.74, 0.39, 0.04, 0.038, 0.02);
  d = smin(d, f1, 0.032);
  d = smin(d, f2, 0.032);
  d = smin(d, f3, 0.032);

  // 7. Wide squat chunky thighs seamlessly blending into rounded 3-toed feet (resting on y=0)
  const leg = sdRoundCone(ax, py, pz, 0.25, 0.44, 0.0, 0.30, 0.12, 0.02, 0.185, 0.13);
  d = smin(d, leg, 0.095);

  const foot = sdEllipsoid(ax, py, pz, 0.31, 0.095, 0.12, 0.135, 0.095, 0.185);
  d = smin(d, foot, 0.055);

  const toeMid = sdEllipsoid(ax, py, pz, 0.31, 0.068, 0.275, 0.048, 0.052, 0.065);
  const toeOut = sdEllipsoid(ax, py, pz, 0.39, 0.066, 0.245, 0.044, 0.048, 0.06);
  const toeIn = sdEllipsoid(ax, py, pz, 0.23, 0.066, 0.245, 0.044, 0.048, 0.06);
  d = smin(d, toeMid, 0.028);
  d = smin(d, toeOut, 0.028);
  d = smin(d, toeIn, 0.028);

  // Smooth flat ground contact trim so feet rest cleanly on y=0.015
  const floorTrim = 0.015 - py;
  d = -smin(-d, -floorTrim, 0.025);

  return d;
}

export function estimateGengarNormal(x: number, y: number, z: number): [number, number, number] {
  const e = 0.008;
  const nx = evaluateGengarSdf(x + e, y, z) - evaluateGengarSdf(x - e, y, z);
  const ny = evaluateGengarSdf(x, y + e, z) - evaluateGengarSdf(x, y - e, z);
  const nz = evaluateGengarSdf(x, y, z + e) - evaluateGengarSdf(x, y, z - e);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Marches a ray along Z (either inward from front +Z or from back -Z) until
 * it hits the Gengar SDF surface, returning the surface Z coordinate.
 */
export function marchGengarSurfaceZ(
  x: number,
  y: number,
  startZ = 0.72,
  dir: -1 | 1 = -1,
  fallbackZ = 0.45,
): number {
  let z = startZ;
  for (let s = 0; s < 64; s += 1) {
    const d = evaluateGengarSdf(x, y, z);
    if (d <= 0.004) {
      return z;
    }
    z += dir * Math.max(0.008, d * 0.72);
    if (Math.abs(z) > 1.2) {
      break;
    }
  }
  return fallbackZ;
}

/**
 * Marches a radial ray in the XZ plane inward toward (0, y, 0) to seat
 * wrap-around accessories (visor temple arms, shoulder harness) flush on Gengar.
 */
export function marchGengarRadial(
  angleRad: number,
  y: number,
  startRadius = 0.95,
  fallbackRadius = 0.48,
): [number, number, number] {
  const dx = Math.sin(angleRad);
  const dz = Math.cos(angleRad);
  let r = startRadius;
  for (let s = 0; s < 64; s += 1) {
    const x = dx * r;
    const z = dz * r;
    const d = evaluateGengarSdf(x, y, z);
    if (d <= 0.004) {
      return [x, y, z];
    }
    r -= Math.max(0.008, d * 0.72);
    if (r < 0.05) break;
  }
  return [dx * fallbackRadius, y, dz * fallbackRadius];
}

const CUBE_CORNERS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * Generates a watertight, silky-smooth organic BufferGeometry for Gengar using
 * Surface Nets with analytical SDF gradient normals and baked crease AO vertex colors.
 */
export function buildSculptedGengarGeometry(): THREE.BufferGeometry {
  const minX = -0.84;
  const maxX = 0.84;
  const minY = -0.02;
  const maxY = 1.48;
  const minZ = -0.82;
  const maxZ = 0.62;
  const step = 0.045;

  const nx = Math.ceil((maxX - minX) / step) + 1;
  const ny = Math.ceil((maxY - minY) / step) + 1;
  const nz = Math.ceil((maxZ - minZ) / step) + 1;
  const total = nx * ny * nz;

  const field = new Float32Array(total);
  const idx = (x: number, y: number, z: number) => x + nx * (y + ny * z);

  for (let z = 0; z < nz; z += 1) {
    const wz = minZ + z * step;
    for (let y = 0; y < ny; y += 1) {
      const wy = minY + y * step;
      for (let x = 0; x < nx; x += 1) {
        field[idx(x, y, z)] = evaluateGengarSdf(minX + x * step, wy, wz);
      }
    }
  }

  const cellToVert = new Int32Array(total).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  const cornerVals = new Float32Array(8);
  for (let z = 0; z < nz - 1; z += 1) {
    for (let y = 0; y < ny - 1; y += 1) {
      for (let x = 0; x < nx - 1; x += 1) {
        let mask = 0;
        for (let c = 0; c < 8; c += 1) {
          const [cx, cy, cz] = CUBE_CORNERS[c];
          const v = field[idx(x + cx, y + cy, z + cz)];
          cornerVals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;
        for (const [a, b] of CUBE_EDGES) {
          const va = cornerVals[a];
          const vb = cornerVals[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          const [ax, ay, az] = CUBE_CORNERS[a];
          const [bx, by, bz] = CUBE_CORNERS[b];
          sx += ax + (bx - ax) * t;
          sy += ay + (by - ay) * t;
          sz += az + (bz - az) * t;
          count += 1;
        }
        const vx = minX + (x + sx / count) * step;
        const vy = minY + (y + sy / count) * step;
        const vz = minZ + (z + sz / count) * step;
        const [gnx, gny, gnz] = estimateGengarNormal(vx, vy, vz);

        // Two-sample analytical SDF ambient occlusion baked directly into vertex colors
        const ao1 = evaluateGengarSdf(vx + gnx * 0.08, vy + gny * 0.08, vz + gnz * 0.08) / 0.08;
        const ao2 = evaluateGengarSdf(vx + gnx * 0.2, vy + gny * 0.2, vz + gnz * 0.2) / 0.2;
        const ao = Math.max(0.38, Math.min(1.0, 0.36 + 0.64 * Math.max(0, (ao1 + ao2) * 0.5)));

        // Subtle rich Gengar plum-to-lavender vertical gradient (lighter crown, deeper lower legs)
        const hGrad = Math.max(0, Math.min(1, vy / 1.35));
        const r = (0.40 + 0.17 * hGrad) * ao;
        const g = (0.28 + 0.12 * hGrad) * ao;
        const b = (0.62 + 0.20 * hGrad) * ao;

        cellToVert[idx(x, y, z)] = positions.length / 3;
        positions.push(vx, vy, vz);
        normals.push(gnx, gny, gnz);
        colors.push(r, g, b);
      }
    }
  }

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) {
      indices.push(a, c, b, a, d, c);
    } else {
      indices.push(a, b, c, a, c, d);
    }
  };

  // Emit outward-wound quads for sign-changing grid edges
  for (let z = 1; z < nz - 1; z += 1) {
    for (let y = 1; y < ny - 1; y += 1) {
      for (let x = 1; x < nx - 1; x += 1) {
        const v0 = field[idx(x, y, z)];
        const inside0 = v0 < 0;

        // X-axis edge -> quad in YZ plane
        if (x < nx - 1 && (field[idx(x + 1, y, z)] < 0) !== inside0) {
          pushQuad(
            cellToVert[idx(x, y - 1, z - 1)],
            cellToVert[idx(x, y, z - 1)],
            cellToVert[idx(x, y, z)],
            cellToVert[idx(x, y - 1, z)],
            !inside0,
          );
        }
        // Y-axis edge -> quad in XZ plane
        if (y < ny - 1 && (field[idx(x, y + 1, z)] < 0) !== inside0) {
          pushQuad(
            cellToVert[idx(x - 1, y, z - 1)],
            cellToVert[idx(x - 1, y, z)],
            cellToVert[idx(x, y, z)],
            cellToVert[idx(x, y, z - 1)],
            !inside0,
          );
        }
        // Z-axis edge -> quad in XY plane
        if (z < nz - 1 && (field[idx(x, y, z + 1)] < 0) !== inside0) {
          pushQuad(
            cellToVert[idx(x - 1, y - 1, z)],
            cellToVert[idx(x, y - 1, z)],
            cellToVert[idx(x, y, z)],
            cellToVert[idx(x - 1, y, z)],
            !inside0,
          );
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Conforms a PlaneGeometry cleanly onto the exact curved front surface of the
 * sculpted Gengar SDF so eyes & grin wrap around his cheeks with zero gaps.
 */
export function buildConformedFacePlane(
  headPivotY: number,
  width = 0.78,
  height = 0.48,
): THREE.PlaneGeometry {
  const plane = new THREE.PlaneGeometry(width, height, 22, 14);
  const pos = plane.getAttribute('position') as THREE.BufferAttribute;
  const centerY = 0.74;

  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const wy = centerY + ly;

    // March from front (z=0.72) inward until hitting SDF surface
    const hitZ = marchGengarSurfaceZ(lx, wy, 0.72, -1, 0.45);

    const [nx, ny, nz] = estimateGengarNormal(lx, wy, hitZ);
    const offset = 0.014;
    pos.setXYZ(i, lx + nx * offset, ly + (centerY - headPivotY) + ny * offset, hitZ + nz * offset);
  }
  plane.computeVertexNormals();
  return plane;
}

/**
 * Conforms a sleek rimless cyberpunk AR mono-visor glass strip across Gengar's
 * brow/eyes, curving cleanly outward past his cheeks with zero clipping.
 */
export function buildConformedVisorGeometry(
  headPivotY: number,
  arcHalfAngle = 0.76,
  yCenter = 0.818,
  height = 0.145,
  surfaceOffset = 0.036,
): THREE.BufferGeometry {
  const segX = 28;
  const segY = 5;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i += 1) {
    const u = pos.getX(i) * 2; // -1..+1
    const v = pos.getY(i) * 2; // -1..+1
    const angle = u * arcHalfAngle;
    // Slight aggressive downward slant in the center like classic cyberpunk shades
    const slant = (1 - Math.abs(u) * Math.abs(u)) * -0.022;
    // Taper slightly narrower at the far temples
    const halfH = height * 0.5 * (1 - Math.pow(Math.abs(u), 2.4) * 0.36);
    const wy = yCenter + slant + v * halfH;

    const [sx, sy, sz] = marchGengarRadial(angle, wy);
    const [nx, ny, nz] = estimateGengarNormal(sx, sy, sz);
    const localOffset = surfaceOffset + (1 - Math.abs(u) * 0.25) * 0.012;
    pos.setXYZ(
      i,
      sx + nx * localOffset,
      sy - headPivotY + ny * localOffset,
      sz + nz * localOffset,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek TubeGeometry rim rail conformed directly along the top/bottom
 * edge of the AR visor or wrapping around Gengar's temples toward his ears.
 */
export function buildConformedArcTube(
  headPivotY: number,
  points: Array<{ angle: number; y: number; offset: number }>,
  radius = 0.01,
  tubularSegments = 32,
): THREE.TubeGeometry {
  const vecs = points.map(({ angle, y, offset }) => {
    const [sx, sy, sz] = marchGengarRadial(angle, y);
    const [nx, ny, nz] = estimateGengarNormal(sx, sy, sz);
    return new THREE.Vector3(
      sx + nx * offset,
      sy - headPivotY + ny * offset,
      sz + nz * offset,
    );
  });
  const curve = new THREE.CatmullRomCurve3(vecs);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, 8, false);
}

/**
 * Builds a conformed upper-back / shoulder cyber-harness tube connecting
 * two anchor angles smoothly across Gengar's curved SDF back surface.
 */
export function buildConformedBodyTube(
  points: Array<{ angle: number; y: number; offset: number }>,
  radius = 0.018,
  tubularSegments = 28,
): THREE.TubeGeometry {
  const vecs = points.map(({ angle, y, offset }) => {
    const [sx, sy, sz] = marchGengarRadial(angle, y, 0.96, 0.48);
    const [nx, ny, nz] = estimateGengarNormal(sx, sy, sz);
    return new THREE.Vector3(sx + nx * offset, sy + ny * offset, sz + nz * offset);
  });
  const curve = new THREE.CatmullRomCurve3(vecs);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, 10, false);
}
