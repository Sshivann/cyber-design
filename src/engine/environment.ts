import * as THREE from 'three';
import { createPortalShaderMaterial } from './shaders';

export interface SkylineHandle {
  group: THREE.Group;
  update(elapsed: number): void;
}

export interface CyberRainHandle {
  group: THREE.Group;
  lines: THREE.LineSegments;
  setActiveCount(count: number): void;
  update(dt: number): void;
}

export interface PortalGateOptions {
  sectorCode: string;
  title?: string;
  label?: string;
  subtitle?: string;
  accent: THREE.ColorRepresentation;
  position?: readonly [number, number, number];
  rotationY?: number;
  scale?: number;
  portalId?: string;
}

export interface PortalGateHandle {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  membraneMesh: THREE.Mesh;
  update(dt: number, elapsed: number, highlight: number): void;
}

export interface InspectPedestalHandle {
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  update(dt: number, elapsed: number, highlight?: number): void;
}

export interface JumpPadHandle {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
}

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'emissiveMap',
  'alphaMap',
  'roughnessMap',
  'metalnessMap',
  'normalMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'envMap',
  'lightMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'iridescenceMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'matcap',
  'gradientMap',
  'anisotropyMap',
  'iridescenceThicknessMap',
  'specularColorMap',
  'specularIntensityMap',
] as const;

export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toVec3(pos: THREE.Vector3 | readonly [number, number, number]): THREE.Vector3 {
  return pos instanceof THREE.Vector3 ? pos.clone() : new THREE.Vector3(pos[0], pos[1], pos[2]);
}

function disposeTexture(tex: unknown, disposedTextures: Set<THREE.Texture>): void {
  if (!(tex instanceof THREE.Texture) || disposedTextures.has(tex)) {
    return;
  }
  if (tex.userData && tex.userData.shared === true) {
    return;
  }
  disposedTextures.add(tex);
  tex.dispose();
}

function disposeMaterial(
  mat: THREE.Material,
  disposedMaterials: Set<THREE.Material>,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (disposedMaterials.has(mat)) {
    return;
  }
  disposedMaterials.add(mat);

  const record = mat as unknown as Record<string, unknown>;
  for (const key of MATERIAL_TEXTURE_KEYS) {
    disposeTexture(record[key], disposedTextures);
  }

  if (mat instanceof THREE.ShaderMaterial && mat.uniforms) {
    for (const uniform of Object.values(mat.uniforms)) {
      const val = uniform?.value;
      if (val instanceof THREE.Texture) {
        disposeTexture(val, disposedTextures);
      } else if (Array.isArray(val)) {
        for (const item of val) {
          disposeTexture(item, disposedTextures);
        }
      }
    }
  }

  mat.dispose();
}

/**
 * Traverses an Object3D subtree and disposes all geometries, materials,
 * material texture maps, InstancedMesh buffers, and ShaderMaterial texture uniforms
 * (skipping textures explicitly marked `userData.shared === true`), then detaches
 * `root` from its parent so room switches leak zero GPU resources.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const withGeo = obj as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    if (withGeo.geometry && !disposedGeometries.has(withGeo.geometry)) {
      disposedGeometries.add(withGeo.geometry);
      withGeo.geometry.dispose();
    }

    const withMat = obj as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
    if (withMat.material) {
      if (Array.isArray(withMat.material)) {
        for (const m of withMat.material) {
          if (m) {
            disposeMaterial(m, disposedMaterials, disposedTextures);
          }
        }
      } else {
        disposeMaterial(withMat.material, disposedMaterials, disposedTextures);
      }
    }

    const instanced = obj as THREE.InstancedMesh;
    if (instanced.isInstancedMesh) {
      instanced.dispose();
    }
  });

  root.removeFromParent();
}

export interface CanvasTextureOptions {
  repeatX?: number;
  repeatY?: number;
  anisotropy?: number;
  srgb?: boolean;
}

/**
 * Safely creates a procedural CanvasTexture in browser contexts and falls back
 * to a 1x1 DataTexture in headless Node/test environments without a 2D canvas.
 */
export function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  options: CanvasTextureOptions = {},
): THREE.Texture {
  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;
  const anisotropy = options.anisotropy ?? 4;
  const srgb = options.srgb ?? true;

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx, width, height);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = anisotropy;
      if (repeatX !== 1 || repeatY !== 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
      }
      tex.needsUpdate = true;
      return tex;
    }
  }

  const fallback = new THREE.DataTexture(
    new Uint8Array([16, 20, 34, 255]),
    1,
    1,
    THREE.RGBAFormat,
  );
  fallback.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  fallback.needsUpdate = true;
  return fallback;
}

/**
 * Procedural diagonal cyberpunk hazard chevron stripe texture.
 */
export function createHazardStripeTexture(
  accentHex: THREE.ColorRepresentation = '#fcee0a',
  repeatX = 4,
  repeatY = 1,
): THREE.Texture {
  const accent = new THREE.Color(accentHex).getStyle();
  return createCanvasTexture(
    256,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#0c0f18';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = accent;
      const stripeW = 24;
      for (let x = -h; x < w + h; x += stripeW * 2) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + stripeW, h);
        ctx.lineTo(x + stripeW + h, 0);
        ctx.lineTo(x + h, 0);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp dark inner pin-rails
      ctx.fillStyle = 'rgba(5, 7, 14, 0.85)';
      ctx.fillRect(0, 0, w, 6);
      ctx.fillRect(0, h - 6, w, 6);
    },
    { repeatX, repeatY },
  );
}

function createSkylineWindowTexture(
  accentA: THREE.ColorRepresentation,
  accentB: THREE.ColorRepresentation,
  variant = 0,
): THREE.Texture {
  const colA = new THREE.Color(accentA).getStyle();
  const colB = new THREE.Color(accentB).getStyle();
  const warmAmber = 'rgba(255, 198, 108, 0.72)';
  const coolGlass = 'rgba(148, 206, 255, 0.58)';
  const rand = createSeededRandom(90421 + variant * 7919);

  return createCanvasTexture(
    512,
    1024,
    (ctx, w, h) => {
      // Deep obsidian brushed-steel glass base
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#070c1a');
      bg.addColorStop(0.55, '#050812');
      bg.addColorStop(1, '#03050c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural vertical concrete ribs / curtain-wall mullions
      ctx.fillStyle = 'rgba(120, 150, 210, 0.05)';
      for (let x = 0; x < w; x += 32) {
        ctx.fillRect(x, 0, 2, h);
      }

      const cols = 20;
      const rows = 58;
      const cellW = w / cols;
      const cellH = h / rows;

      for (let r = 0; r < rows; r += 1) {
        const y = r * cellH;
        const isMechFloor = r % 13 === 0 || (r + variant * 3) % 19 === 0;
        const isNeonBand = r % 18 === 4 || (variant % 2 === 1 && r === 12);
        const isLitOfficeRow = rand() > 0.62;

        // Horizontal structural floor slab shadow line
        ctx.fillStyle = 'rgba(2, 4, 10, 0.92)';
        ctx.fillRect(0, y, w, 3);

        if (isMechFloor) {
          // Dark louvered HVAC/mechanical floor with tiny status LEDs
          ctx.fillStyle = 'rgba(18, 26, 46, 0.72)';
          ctx.fillRect(0, y + 3, w, cellH - 4);
          ctx.fillStyle = 'rgba(4, 6, 12, 0.85)';
          for (let lx = 8; lx < w - 8; lx += 16) {
            ctx.fillRect(lx, y + 5, 8, cellH - 8);
          }
          for (let c = 0; c < cols; c += 5) {
            if (rand() > 0.4) {
              ctx.fillStyle = (c + r) % 2 === 0 ? colA : colB;
              ctx.fillRect(c * cellW + 6, y + cellH * 0.48, 5, 3);
            }
          }
          continue;
        }

        if (isNeonBand) {
          // Full-width glowing architectural signage / sponsor accent band
          ctx.fillStyle = (r + variant) % 2 === 0 ? colA : colB;
          ctx.globalAlpha = 0.82;
          ctx.fillRect(10, y + 5, w - 20, Math.max(4, cellH - 9));
          ctx.fillStyle = '#060914';
          for (let gx = 28; gx < w - 28; gx += 46) {
            ctx.fillRect(gx, y + 5, 10, Math.max(4, cellH - 9));
          }
          ctx.globalAlpha = 1;
          continue;
        }

        for (let c = 0; c < cols; c += 1) {
          // Leave central elevator shaft channel darker with sparse vertical LEDs
          const inCore = variant !== 2 && (c === 9 || c === 10);
          const x = c * cellW;
          if (inCore) {
            if (rand() > 0.78) {
              ctx.fillStyle = r % 2 === 0 ? colB : colA;
              ctx.globalAlpha = 0.65;
              ctx.fillRect(x + 6, y + 4, cellW - 12, cellH - 7);
              ctx.globalAlpha = 1;
            }
            continue;
          }

          const roll = rand();
          const threshold = isLitOfficeRow ? 0.34 : 0.74;
          if (roll > threshold) {
            const pick = rand();
            if (pick > 0.92) {
              ctx.fillStyle = colA;
              ctx.globalAlpha = 0.95;
            } else if (pick > 0.83) {
              ctx.fillStyle = colB;
              ctx.globalAlpha = 0.92;
            } else if (pick > 0.64) {
              ctx.fillStyle = warmAmber;
              ctx.globalAlpha = 0.78;
            } else {
              ctx.fillStyle = coolGlass;
              ctx.globalAlpha = 0.45 + rand() * 0.4;
            }
            // Wide contiguous office pane
            const paneW = roll > 0.86 ? cellW - 3 : cellW - 5;
            ctx.fillRect(x + 2, y + 4, paneW, cellH - 7);

            // Micro vertical window blind divider
            ctx.fillStyle = 'rgba(4, 7, 16, 0.55)';
            ctx.fillRect(x + paneW * 0.5 + 1, y + 4, 1.5, cellH - 7);
            ctx.globalAlpha = 1;
          }
        }
      }

      // Diagonal industrial exoskeleton X-bracing bays
      ctx.strokeStyle = 'rgba(18, 28, 52, 0.78)';
      ctx.lineWidth = 6;
      const braceH = h / 4;
      for (let b = 0; b < 4; b += 1) {
        const y0 = b * braceH;
        const y1 = y0 + braceH;
        ctx.beginPath();
        ctx.moveTo(8, y0);
        ctx.lineTo(w - 8, y1);
        ctx.moveTo(w - 8, y0);
        ctx.lineTo(8, y1);
        ctx.stroke();
      }

      // Full-height twin vertical neon edge spines
      ctx.fillStyle = colB;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(6, 0, 5, h);
      ctx.fillStyle = colA;
      ctx.fillRect(w - 11, 0, 5, h);
      ctx.globalAlpha = 1;

      // Glowing rooftop parapet collar strip
      ctx.fillStyle = variant % 2 === 0 ? colB : colA;
      ctx.fillRect(0, 0, w, 10);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.fillRect(0, 2, w, 3);
    },
    { repeatX: 1, repeatY: 1 },
  );
}

function createPortalSignTexture(
  sectorCode: string,
  title: string,
  subtitle: string,
  accentHex: THREE.ColorRepresentation,
): THREE.Texture {
  const accent = new THREE.Color(accentHex).getStyle();
  return createCanvasTexture(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = '#070913';
    ctx.fillRect(0, 0, w, h);

    // Subtle scanline texture
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }

    // Outer neon border + top/bottom hazard bar
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = accent;
    for (let x = 26; x < 240; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x + 14, 22);
      ctx.lineTo(x + 24, 42);
      ctx.lineTo(x + 10, 42);
      ctx.closePath();
      ctx.fill();
    }

    // Sector code badge
    ctx.fillStyle = accent;
    ctx.fillRect(28, 66, 196, 186);
    ctx.fillStyle = '#05070e';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SECTOR', 126, 114);
    ctx.font = '700 94px "JetBrains Mono", monospace';
    ctx.fillText(sectorCode, 126, 214, 176);

    // Main title & subtitle
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4f7ff';
    ctx.font = '700 58px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.fillText(title.toUpperCase(), 258, 146, w - 295);

    ctx.fillStyle = accent;
    ctx.font = '600 26px "JetBrains Mono", monospace';
    ctx.fillText(subtitle.toUpperCase(), 260, 198, w - 295);

    // Status telemetry bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(260, 226, w - 300, 3);
    ctx.fillStyle = '#9db4d8';
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText('PORTAL LINK // [E] JACK IN', 260, 260);

    // Cyber indicator ticks on right
    ctx.fillStyle = accent;
    ctx.fillRect(w - 92, 26, 62, 14);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(w - 134, 26, 32, 14);
  });
}

function createInspectScreenTexture(
  label: string,
  accentHex: THREE.ColorRepresentation,
): THREE.Texture {
  const accent = new THREE.Color(accentHex).getStyle();
  return createCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#060812';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = accent;
    ctx.fillRect(24, 24, 152, 34);
    ctx.fillStyle = '#05070e';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText('[E] INSPECT', 36, 48);

    ctx.fillStyle = '#f2f6ff';
    ctx.font = '700 34px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.fillText(label.toUpperCase(), 24, 114, w - 48);

    // Waveform telemetry bars
    ctx.fillStyle = accent;
    for (let i = 0; i < 24; i += 1) {
      const barH = 14 + Math.abs(Math.sin(i * 0.72)) * 48;
      ctx.fillRect(24 + i * 19, h - 28 - barH, 12, barH);
    }
  });
}

/**
 * Builds an instanced distant megabuilding skyline with multi-zone cyberpunk
 * facade textures, brutalist podiums, stepped ziggurat crowns, spires,
 * glowing edge neon strips, sweeping searchlights, and blinking beacons.
 */
export function createMegacitySkyline(
  accentA: THREE.ColorRepresentation,
  accentB: THREE.ColorRepresentation,
  options: { buildingCount?: number; minRadius?: number; maxRadius?: number } = {},
): SkylineHandle {
  const count = options.buildingCount ?? 60;
  const minRadius = options.minRadius ?? 36;
  const maxRadius = options.maxRadius ?? 86;
  const rand = createSeededRandom(133742);

  const group = new THREE.Group();
  group.name = 'MegacitySkyline';

  const windowTex = createSkylineWindowTexture(accentA, accentB, 0);
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#1b2238',
    map: windowTex,
    emissive: '#ffffff',
    emissiveMap: windowTex,
    emissiveIntensity: 1.08,
    roughness: 0.48,
    metalness: 0.45,
  });

  const towers = new THREE.InstancedMesh(towerGeo, towerMat, count);
  towers.name = 'SkylineTowers';

  const darkArchMat = new THREE.MeshStandardMaterial({
    color: '#080c18',
    roughness: 0.56,
    metalness: 0.58,
  });

  const podiums = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkArchMat, count);
  podiums.name = 'SkylinePodiums';

  const crowns = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkArchMat, count);
  crowns.name = 'SkylineCrowns';

  const bulkheads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkArchMat, count);
  bulkheads.name = 'SkylineBulkheads';

  const spireGeo = new THREE.CylinderGeometry(0.04, 0.14, 1, 5);
  const spires = new THREE.InstancedMesh(spireGeo, darkArchMat, count);
  spires.name = 'SkylineSpires';

  const beaconGeo = new THREE.SphereGeometry(0.36, 8, 8);
  const beaconMatA = new THREE.MeshBasicMaterial({ color: accentA });
  const beaconMatB = new THREE.MeshBasicMaterial({ color: accentB });

  const stripGeo = new THREE.BoxGeometry(1, 1, 1);
  const countA = Math.ceil(count / 2);
  const countB = count - countA;
  const beaconsA = new THREE.InstancedMesh(beaconGeo, beaconMatA, countA);
  const beaconsB = new THREE.InstancedMesh(beaconGeo, beaconMatB, countB);
  const stripsA = new THREE.InstancedMesh(stripGeo, beaconMatA, countA);
  const stripsB = new THREE.InstancedMesh(stripGeo, beaconMatB, countB);
  beaconsA.name = 'SkylineBeaconsA';
  beaconsB.name = 'SkylineBeaconsB';
  stripsA.name = 'SkylineNeonStripsA';
  stripsB.name = 'SkylineNeonStripsB';

  interface BeaconMeta {
    x: number;
    y: number;
    z: number;
    phase: number;
    speed: number;
  }
  const beaconMetasA: BeaconMeta[] = [];
  const beaconMetasB: BeaconMeta[] = [];

  const dummy = new THREE.Object3D();
  const colA = new THREE.Color(accentA);
  const colB = new THREE.Color(accentB);
  let idxA = 0;
  let idxB = 0;

  for (let i = 0; i < count; i += 1) {
    const baseAngle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const radius = minRadius + rand() * (maxRadius - minRadius);
    const width = 4.4 + rand() * 7.8;
    const depth = 4.4 + rand() * 7.4;
    const height = 22 + rand() * 58;
    const yaw = -baseAngle + (rand() - 0.5) * 0.25;

    const x = Math.cos(baseAngle) * radius;
    const z = Math.sin(baseAngle) * radius;

    // Grounded wider podium tier
    const podiumH = 5.5 + rand() * 6.5;
    dummy.position.set(x, podiumH * 0.5 - 2.0, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(width * 1.24, podiumH, depth * 1.24);
    dummy.updateMatrix();
    podiums.setMatrixAt(i, dummy.matrix);

    // Main shaft
    dummy.position.set(x, height * 0.5 - 2.0, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
    towers.setColorAt(i, i % 2 === 0 ? colA : colB);

    // Stepped upper ziggurat crown tier
    const crownH = 4.0 + rand() * 10.0;
    const crownY = height + crownH * 0.5 - 2.0;
    dummy.position.set(x, crownY, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(width * 0.68, crownH, depth * 0.68);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);

    // Top mechanical penthouse bulkhead
    const bulkH = 2.4 + rand() * 4.0;
    dummy.position.set(x, height + crownH + bulkH * 0.5 - 2.0, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(width * 0.42, bulkH, depth * 0.42);
    dummy.updateMatrix();
    bulkheads.setMatrixAt(i, dummy.matrix);

    // Antenna spire rising above bulkhead
    const spireH = 6.0 + rand() * 14.0;
    const spireBaseY = height + crownH + bulkH - 2.0;
    dummy.position.set(x, spireBaseY + spireH * 0.5, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, spireH, 1);
    dummy.updateMatrix();
    spires.setMatrixAt(i, dummy.matrix);

    // Vertical glowing neon corner edge band facing inward
    const inwardX = x - Math.cos(baseAngle) * (Math.min(width, depth) * 0.52);
    const inwardZ = z - Math.sin(baseAngle) * (Math.min(width, depth) * 0.52);
    dummy.position.set(inwardX, height * 0.5 - 1.5, inwardZ);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(0.28, height * 0.9, 0.28);
    dummy.updateMatrix();

    const meta: BeaconMeta = {
      x,
      y: spireBaseY + spireH,
      z,
      phase: rand() * Math.PI * 2,
      speed: 2.0 + rand() * 2.5,
    };
    if (i % 2 === 0) {
      stripsA.setMatrixAt(idxA, dummy.matrix);
      beaconMetasA.push(meta);
      idxA += 1;
    } else {
      stripsB.setMatrixAt(idxB, dummy.matrix);
      beaconMetasB.push(meta);
      idxB += 1;
    }
  }

  towers.instanceMatrix.needsUpdate = true;
  if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
  podiums.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  bulkheads.instanceMatrix.needsUpdate = true;
  spires.instanceMatrix.needsUpdate = true;
  stripsA.instanceMatrix.needsUpdate = true;
  stripsB.instanceMatrix.needsUpdate = true;

  // Distant atmospheric sweeping searchlight sky beams
  const beamGeo = new THREE.CylinderGeometry(0.22, 2.8, 76, 12, 1, true);
  const skyBeams: { mesh: THREE.Mesh; baseZ: number; phase: number }[] = [];
  for (let b = 0; b < 6; b += 1) {
    const angle = (b / 6) * Math.PI * 2 + 0.35;
    const dist = minRadius + 14;
    const beamMat = new THREE.MeshBasicMaterial({
      color: b % 2 === 0 ? accentA : accentB,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(Math.cos(angle) * dist, 34, Math.sin(angle) * dist);
    const baseZ = (b % 2 === 0 ? 1 : -1) * 0.16;
    beam.rotation.z = baseZ;
    beam.rotation.x = 0.09;
    group.add(beam);
    skyBeams.push({ mesh: beam, baseZ, phase: b * 1.15 });
  }

  group.add(podiums, towers, crowns, bulkheads, spires, stripsA, stripsB, beaconsA, beaconsB);

  const updateBeacons = (
    mesh: THREE.InstancedMesh,
    metas: readonly BeaconMeta[],
    elapsed: number,
  ) => {
    for (let i = 0; i < metas.length; i += 1) {
      const m = metas[i];
      const pulse = Math.sin(elapsed * m.speed + m.phase) > 0.2 ? 1.15 : 0.18;
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(pulse);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  updateBeacons(beaconsA, beaconMetasA, 0);
  updateBeacons(beaconsB, beaconMetasB, 0);

  return {
    group,
    update(elapsed: number): void {
      updateBeacons(beaconsA, beaconMetasA, elapsed);
      updateBeacons(beaconsB, beaconMetasB, elapsed);
      for (const sb of skyBeams) {
        sb.mesh.rotation.z = sb.baseZ + Math.sin(elapsed * 0.35 + sb.phase) * 0.18;
      }
    },
  };
}

/**
 * Builds streaky neon cyber-rain LineSegments falling through midnight fog.
 */
export function createCyberRain(
  count: number,
  radius: number,
  initialActiveCount?: number,
): CyberRainHandle {
  const safeCount = Math.max(1, Math.floor(count));
  let activeCount = Math.max(
    0,
    Math.min(safeCount, Math.floor(initialActiveCount ?? safeCount)),
  );
  const safeRadius = Math.max(2, radius);
  const rand = createSeededRandom(55123);

  const group = new THREE.Group();
  group.name = 'CyberRain';

  const positions = new Float32Array(safeCount * 6);
  const colors = new Float32Array(safeCount * 6);
  const speeds = new Float32Array(safeCount);
  const lengths = new Float32Array(safeCount);

  const cyan = new THREE.Color('#28f0ff');
  const crimson = new THREE.Color('#ff2a6d');
  const ice = new THREE.Color('#8bb6ff');
  const maxY = 22;

  for (let i = 0; i < safeCount; i += 1) {
    const r = Math.sqrt(rand()) * safeRadius;
    const theta = rand() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const y = rand() * maxY;
    const len = 0.5 + rand() * 0.65;
    speeds[i] = 14 + rand() * 9;
    lengths[i] = len;

    const base = i * 6;
    positions[base] = x;
    positions[base + 1] = y;
    positions[base + 2] = z;
    positions[base + 3] = x + 0.06;
    positions[base + 4] = y + len;
    positions[base + 5] = z + 0.04;

    const c = rand() > 0.84 ? crimson : rand() > 0.4 ? cyan : ice;
    colors[base] = c.r * 0.65;
    colors[base + 1] = c.g * 0.65;
    colors[base + 2] = c.b * 0.65;
    colors[base + 3] = c.r;
    colors[base + 4] = c.g;
    colors[base + 5] = c.b;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setDrawRange(0, activeCount * 2);

  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  group.add(lines);

  return {
    group,
    lines,
    setActiveCount(nextCount: number): void {
      const clamped = Math.max(0, Math.min(safeCount, Math.floor(nextCount)));
      if (clamped === activeCount) {
        return;
      }
      activeCount = clamped;
      geometry.setDrawRange(0, activeCount * 2);
    },
    update(dt: number): void {
      if (!Number.isFinite(dt) || dt <= 0) {
        return;
      }
      const clampedDt = Math.min(dt, 0.25);
      for (let i = 0; i < activeCount; i += 1) {
        const base = i * 6;
        let nextY = positions[base + 1] - speeds[i] * clampedDt;
        if (nextY < -0.5) {
          nextY = maxY + (nextY % maxY);
        }
        positions[base + 1] = nextY;
        positions[base + 4] = nextY + lengths[i];
      }
      posAttr.needsUpdate = true;
    },
  };
}

/**
 * Builds industrial overhead gantry trusses, glowing collars, and sagging catenary
 * power cables linking anchor points into a suspended cyber relay canopy.
 */
export function createGantryAndCables(
  anchors: ReadonlyArray<THREE.Vector3 | readonly [number, number, number]>,
  accentHex: THREE.ColorRepresentation,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'GantryAndCables';

  if (anchors.length === 0) {
    return group;
  }

  const points = anchors.map(toVec3);
  const center = new THREE.Vector3();
  let maxY = 0;
  for (const p of points) {
    center.add(p);
    if (p.y > maxY) maxY = p.y;
  }
  center.divideScalar(points.length);
  const hubApex = new THREE.Vector3(center.x, maxY + 2.2, center.z);

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#131724',
    roughness: 0.45,
    metalness: 0.72,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: '#0b0d14',
    roughness: 0.65,
    metalness: 0.3,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Central gantry halo ring above the arena
  const ringRadius = points.length >= 3 ? 2.4 : 1.1;
  const hubRing = new THREE.Mesh(
    new THREE.TorusGeometry(ringRadius, 0.08, 10, 32),
    steelMat,
  );
  hubRing.rotation.x = Math.PI / 2;
  hubRing.position.copy(hubApex);
  group.add(hubRing);

  const neonCollar = new THREE.Mesh(
    new THREE.TorusGeometry(ringRadius * 0.92, 0.032, 8, 32),
    neonMat,
  );
  neonCollar.rotation.x = Math.PI / 2;
  neonCollar.position.set(hubApex.x, hubApex.y - 0.12, hubApex.z);
  group.add(neonCollar);

  const nodeGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.26, 8);
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < points.length; i += 1) {
    const start = points[i];
    const dirToHub = new THREE.Vector3().subVectors(hubApex, start);
    const len = dirToHub.length();
    if (len > 0.2) {
      // Straight overhead truss strut
      const strutGeo = new THREE.CylinderGeometry(0.055, 0.07, len, 6);
      const strut = new THREE.Mesh(strutGeo, steelMat);
      strut.position.copy(start).lerp(hubApex, 0.5);
      strut.quaternion.setFromUnitVectors(up, dirToHub.clone().normalize());
      group.add(strut);
    }

    // Anchor node collar
    const collar = new THREE.Mesh(nodeGeo, neonMat);
    collar.position.copy(start);
    group.add(collar);

    // Sagging primary + secondary power cables toward hub
    const midA = start.clone().lerp(hubApex, 0.35);
    midA.y -= 0.75;
    const midB = start.clone().lerp(hubApex, 0.7);
    midB.y -= 0.6;
    const curve = new THREE.CatmullRomCurve3([start, midA, midB, hubApex]);
    const cableGeo = new THREE.TubeGeometry(curve, 18, 0.042, 6, false);
    group.add(new THREE.Mesh(cableGeo, cableMat));

    // Perimeter catenary link between adjacent anchors
    if (points.length >= 2) {
      const next = points[(i + 1) % points.length];
      if (points.length === 2 && i === 1) {
        continue;
      }
      const sagMid = start.clone().lerp(next, 0.5);
      sagMid.y -= 1.05;
      const ringCurve = new THREE.CatmullRomCurve3([start, sagMid, next]);
      const ringCableGeo = new THREE.TubeGeometry(ringCurve, 16, 0.032, 6, false);
      group.add(new THREE.Mesh(ringCableGeo, cableMat));
    }
  }

  return group;
}

/**
 * Builds an industrial-neon portal gate with angled hazard-striped pillars,
 * glowing conduits, procedural CanvasTexture sector signage, and swirling shader core.
 */
export function createPortalGate(options: PortalGateOptions): PortalGateHandle {
  const title = options.title ?? options.label ?? 'SECTOR PORTAL';
  const subtitle = options.subtitle ?? 'NEURAL UPLINK GATE';
  const scale = options.scale ?? 1;

  const group = new THREE.Group();
  group.name = `PortalGate_${options.sectorCode}`;
  if (options.position) {
    group.position.set(options.position[0], options.position[1], options.position[2]);
  }
  if (options.rotationY !== undefined) {
    group.rotation.y = options.rotationY;
  }
  if (scale !== 1) {
    group.scale.setScalar(scale);
  }

  const metalMat = new THREE.MeshStandardMaterial({
    color: '#121622',
    roughness: 0.36,
    metalness: 0.72,
  });
  const hazardTex = createHazardStripeTexture(options.accent, 2, 1);
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.52,
    metalness: 0.35,
  });
  const conduitMat = new THREE.MeshStandardMaterial({
    color: options.accent,
    emissive: options.accent,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Base hazard plinths
  const plinthGeo = new THREE.BoxGeometry(0.92, 0.38, 1.04);
  for (const side of [-1, 1] as const) {
    const plinth = new THREE.Mesh(plinthGeo, hazardMat);
    plinth.position.set(side * 1.92, 0.19, 0);
    group.add(plinth);
  }

  // Angled heavy industrial pillars
  const pillarGeo = new THREE.BoxGeometry(0.56, 3.65, 0.74);
  const conduitGeo = new THREE.CylinderGeometry(0.055, 0.055, 3.4, 10);
  for (const side of [-1, 1] as const) {
    const pillarPivot = new THREE.Group();
    pillarPivot.position.set(side * 1.78, 2.0, 0);
    pillarPivot.rotation.z = side * 0.085;

    const pillar = new THREE.Mesh(pillarGeo, metalMat);
    pillarPivot.add(pillar);

    const innerConduit = new THREE.Mesh(conduitGeo, conduitMat);
    innerConduit.position.set(-side * 0.32, 0, 0.16);
    pillarPivot.add(innerConduit);

    const outerConduit = new THREE.Mesh(conduitGeo, conduitMat);
    outerConduit.position.set(side * 0.31, 0, -0.14);
    pillarPivot.add(outerConduit);

    group.add(pillarPivot);
  }

  // Overhead gantry lintel + rear crossbeam
  const lintelGeo = new THREE.BoxGeometry(4.05, 0.56, 0.86);
  const lintel = new THREE.Mesh(lintelGeo, metalMat);
  lintel.position.set(0, 3.85, 0);
  group.add(lintel);

  const topPipeGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.8, 10);
  const topPipe = new THREE.Mesh(topPipeGeo, conduitMat);
  topPipe.rotation.z = Math.PI / 2;
  topPipe.position.set(0, 4.18, 0);
  group.add(topPipe);

  // High-DPI CanvasTexture signage plates (front + back)
  const signTex = createPortalSignTexture(options.sectorCode, title, subtitle, options.accent);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const signGeo = new THREE.PlaneGeometry(3.35, 1.05);

  const frontSign = new THREE.Mesh(signGeo, signMat);
  frontSign.position.set(0, 4.18, 0.46);
  group.add(frontSign);

  const backSign = new THREE.Mesh(signGeo, signMat);
  backSign.position.set(0, 4.18, -0.46);
  backSign.rotation.y = Math.PI;
  group.add(backSign);

  // Outer neon energy ring
  const ringGeo = new THREE.TorusGeometry(1.36, 0.065, 12, 48);
  const ringMesh = new THREE.Mesh(ringGeo, conduitMat);
  ringMesh.position.set(0, 1.92, 0);
  group.add(ringMesh);

  // Swirling shader membrane
  const portalMat = createPortalShaderMaterial(options.accent);
  const membraneGeo = new THREE.CircleGeometry(1.3, 48);
  const membraneMesh = new THREE.Mesh(membraneGeo, portalMat);
  membraneMesh.position.set(0, 1.92, 0);
  group.add(membraneMesh);

  if (options.portalId) {
    const meta = { interactKind: 'portal', portalId: options.portalId };
    group.traverse((obj) => {
      obj.userData = { ...obj.userData, ...meta };
    });
  }

  let smoothedHighlight = 0;

  return {
    group,
    ringMesh,
    membraneMesh,
    update(dt: number, elapsed: number, highlight: number): void {
      const target = Math.max(0, Math.min(1, Number.isFinite(highlight) ? highlight : 0));
      const alpha = dt > 0 ? 1 - Math.exp(-10 * Math.min(dt, 0.25)) : 1;
      smoothedHighlight += (target - smoothedHighlight) * alpha;

      portalMat.uniforms.uTime.value = elapsed;
      portalMat.uniforms.uHighlight.value = smoothedHighlight;

      conduitMat.emissiveIntensity =
        1.25 + 0.25 * Math.sin(elapsed * 3.0) + smoothedHighlight * 1.35;
      ringMesh.rotation.z = elapsed * (0.28 + smoothedHighlight * 0.9);
      const ringScale = 1 + smoothedHighlight * 0.045 + Math.sin(elapsed * 4.2) * 0.012;
      ringMesh.scale.setScalar(ringScale);
    },
  };
}

/**
 * Builds an angled cyber-terminal pedestal with procedural HUD screen and floating hologram crystal.
 */
export function createInspectPedestal(
  color: THREE.ColorRepresentation,
  label: string,
): InspectPedestalHandle {
  const group = new THREE.Group();
  group.name = `InspectPedestal_${label}`;
  group.userData.interactKind = 'inspect';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#111524',
    roughness: 0.38,
    metalness: 0.72,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Octagonal base + trim
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.76, 0.22, 8), bodyMat);
  base.position.y = 0.11;
  group.add(base);

  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.03, 8, 24), neonMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.22;
  group.add(trim);

  // Angled kiosk column
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.34), bodyMat);
  column.position.set(0, 0.68, 0);
  column.rotation.x = -0.14;
  group.add(column);

  // Display console screen
  const screenTex = createInspectScreenTexture(label, color);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.46), screenMat);
  screen.position.set(0, 1.12, 0.22);
  screen.rotation.x = -0.45;
  group.add(screen);

  // Floating holographic beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.7,
    wireframe: true,
    transparent: true,
    opacity: 0.92,
  });
  const beaconMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), beaconMat);
  beaconMesh.position.set(0, 1.72, 0);
  group.add(beaconMesh);

  group.traverse((obj) => {
    obj.userData.interactKind = 'inspect';
  });

  let smoothedHighlight = 0;

  return {
    group,
    beaconMesh,
    update(dt: number, elapsed: number, highlight = 0): void {
      const target = Math.max(0, Math.min(1, Number.isFinite(highlight) ? highlight : 0));
      const alpha = dt > 0 ? 1 - Math.exp(-10 * Math.min(dt, 0.25)) : 1;
      smoothedHighlight += (target - smoothedHighlight) * alpha;

      beaconMesh.rotation.y = elapsed * (1.25 + smoothedHighlight * 1.6);
      beaconMesh.rotation.x = Math.sin(elapsed * 1.8) * 0.25;
      beaconMesh.position.y = 1.72 + Math.sin(elapsed * 2.6) * 0.08;
      beaconMesh.scale.setScalar(1 + smoothedHighlight * 0.24);
      beaconMat.emissiveIntensity = 1.45 + smoothedHighlight * 1.35;
      neonMat.emissiveIntensity = 1.25 + smoothedHighlight * 1.25;
    },
  };
}

/**
 * Builds a low-profile glowing cyber jump pad with hazard rim and ascending pulse rings.
 */
export function createJumpPad(
  x: number,
  z: number,
  radius: number,
  color: THREE.ColorRepresentation,
): JumpPadHandle {
  const safeRadius = Math.max(0.5, radius);
  const group = new THREE.Group();
  group.name = 'CyberJumpPad';
  group.position.set(x, 0, z);

  const hazardTex = createHazardStripeTexture(color, 6, 1);
  const baseMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.48,
    metalness: 0.45,
  });
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(safeRadius * 0.94, safeRadius, 0.1, 16),
    baseMat,
  );
  base.position.y = 0.05;
  group.add(base);

  const coreMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.15,
  });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(safeRadius * 0.68, safeRadius * 0.72, 0.12, 24), coreMat);
  core.position.y = 0.06;
  group.add(core);

  const pulseRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
  const ringGeo = new THREE.TorusGeometry(safeRadius * 0.72, 0.032, 8, 32);
  for (let i = 0; i < 2; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
    pulseRings.push({ mesh, mat, phase: i * 0.5 });
  }

  group.traverse((obj) => {
    obj.userData.walkableFloor = true;
  });

  return {
    group,
    update(_dt: number, elapsed: number): void {
      coreMat.emissiveIntensity = 1.25 + 0.45 * Math.sin(elapsed * 4.5);
      for (const ring of pulseRings) {
        const t = (elapsed * 0.95 + ring.phase) % 1;
        ring.mesh.position.y = 0.12 + t * 0.95;
        ring.mesh.scale.setScalar(0.85 + t * 0.3);
        ring.mat.opacity = (1 - t) * 0.85;
      }
    },
  };
}

/**
 * Builds a rectangular industrial hazard-striped deck trim border with glowing corner brackets.
 */
export function createHazardTrim(
  width: number,
  depth: number,
  accentHex: THREE.ColorRepresentation = '#fcee0a',
): THREE.Group {
  const safeW = Math.max(1.2, width);
  const safeD = Math.max(1.2, depth);
  const barThickness = 0.32;
  const barHeight = 0.06;

  const group = new THREE.Group();
  group.name = 'HazardTrim';

  const texX = createHazardStripeTexture(accentHex, Math.max(2, Math.round(safeW * 0.8)), 1);
  const texZ = createHazardStripeTexture(accentHex, Math.max(2, Math.round(safeD * 0.8)), 1);

  const matX = new THREE.MeshStandardMaterial({
    map: texX,
    roughness: 0.52,
    metalness: 0.4,
  });
  const matZ = new THREE.MeshStandardMaterial({
    map: texZ,
    roughness: 0.52,
    metalness: 0.4,
  });

  const barGeoX = new THREE.BoxGeometry(safeW, barHeight, barThickness);
  const barGeoZ = new THREE.BoxGeometry(barThickness, barHeight, safeD);

  const north = new THREE.Mesh(barGeoX, matX);
  north.position.set(0, barHeight * 0.5, -safeD * 0.5);
  const south = new THREE.Mesh(barGeoX, matX);
  south.position.set(0, barHeight * 0.5, safeD * 0.5);

  const west = new THREE.Mesh(barGeoZ, matZ);
  west.position.set(-safeW * 0.5, barHeight * 0.5, 0);
  const east = new THREE.Mesh(barGeoZ, matZ);
  east.position.set(safeW * 0.5, barHeight * 0.5, 0);

  group.add(north, south, west, east);

  // Corner neon L-anchors
  const cornerMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.2,
  });
  const cornerGeo = new THREE.BoxGeometry(0.46, 0.09, 0.46);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const corner = new THREE.Mesh(cornerGeo, cornerMat);
      corner.position.set(sx * safeW * 0.5, 0.045, sz * safeD * 0.5);
      group.add(corner);
    }
  }

  group.traverse((obj) => {
    obj.userData.walkableFloor = true;
  });

  return group;
}
