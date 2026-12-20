import * as THREE from 'three';
import type { CircleCollider, TriggerZone } from '../engine/collision';
import { createCanvasTexture, createSeededRandom } from '../engine/environment';

export interface StreetKioskZone extends TriggerZone<string> {
  label: string;
}

export interface StreetPropsHandle {
  group: THREE.Group;
  colliders: CircleCollider[];
  kioskZones: StreetKioskZone[];
  shardTotal: number;
  getCollectedCount(): number;
  triggerKiosk(id: string): string | null;
  triggerSteamNear(x: number, z: number): boolean;
  update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    dashing: boolean,
  ): {
    collectedShardCount: number | null;
    bumpedProp: boolean;
    steamTriggered: boolean;
  };
}

interface KioskRecord {
  id: string;
  label: string;
  x: number;
  z: number;
  accentMat: THREE.MeshBasicMaterial;
  surge: number;
}

interface SteamVent {
  x: number;
  z: number;
  puffs: Array<{ sprite: THREE.Sprite; phase: number; speed: number; driftX: number; driftZ: number }>;
  surge: number;
  cooldown: number;
}

interface KickProp {
  mesh: THREE.Object3D;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  spin: number;
  tiltX: number;
  tiltZ: number;
}

interface DataShard {
  id: string;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  collected: boolean;
  phase: number;
}

function createKioskSignTexture(jp: string, title: string, accent: string): THREE.Texture {
  return createCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = '#05070a';
    ctx.font = '700 32px "Yu Gothic", "Meiryo", "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(jp, w / 2, 30);

    ctx.fillStyle = '#eef4ff';
    ctx.font = '700 36px "JetBrains Mono", monospace';
    ctx.fillText(title, w / 2, 108, w - 40);

    // Glowing vending can matrix grid
    const colors = ['#ff3b5c', '#ff9c42', '#3ae6ff', '#d4f542', '#ff64a8'];
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        const bx = 46 + c * 72;
        const by = 148 + r * 44;
        ctx.fillStyle = colors[(r * 3 + c) % colors.length];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(bx, by, 54, 28);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(bx, by + 20, 54, 8);
      }
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

function createCrosswalkTexture(): THREE.Texture {
  return createCanvasTexture(512, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(218, 224, 232, 0.72)';
    const bars = 6;
    const step = w / bars;
    for (let i = 0; i < bars; i += 1) {
      // Subtle distressed scuff fade via alpha bars
      ctx.globalAlpha = 0.56 + (i % 2) * 0.14;
      ctx.fillRect(i * step + 12, 16, step - 24, h - 32);
    }
    // Worn tire marks cutting subtly across the paint
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#06080b';
    ctx.fillRect(102, 0, 28, h);
    ctx.fillRect(382, 0, 28, h);
    ctx.globalAlpha = 1;
  });
}

function createStreetStencilTexture(text: string, sub: string, accent: string): THREE.Texture {
  return createCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = 'rgba(225, 232, 240, 0.58)';
    ctx.font = '700 84px "Yu Gothic", "Meiryo", "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h * 0.44);

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.62;
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(sub, w / 2, h * 0.76);
    ctx.globalAlpha = 1;
  });
}

function createLanternTexture(glyph: string, accent: string): THREE.Texture {
  return createCanvasTexture(128, 192, (ctx, w, h) => {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(20, 8, 6, 0.35)';
    for (let y = 0; y < h; y += 22) {
      ctx.fillRect(0, y, w, 4);
    }
    ctx.fillStyle = '#0a0706';
    ctx.font = '700 68px "Yu Gothic", "Meiryo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, w / 2, h / 2);
  });
}

function createSoftSteamTexture(): THREE.Texture {
  return createCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const drawPuff = (cx: number, cy: number, r: number, alpha: number) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      g.addColorStop(0.45, `rgba(255, 255, 255, ${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    };
    drawPuff(w * 0.5, h * 0.5, w * 0.46, 0.7);
    drawPuff(w * 0.36, h * 0.44, w * 0.28, 0.45);
    drawPuff(w * 0.64, h * 0.56, w * 0.3, 0.45);
  });
}

function createGrateTexture(): THREE.Texture {
  return createCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0f1318';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#05070a';
    for (let y = 14; y < h - 10; y += 16) {
      ctx.fillRect(14, y, w - 28, 8);
    }
    ctx.strokeStyle = '#333d4a';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

/**
 * Adds dense, grounded Tokyo street furniture, interactive vending/ramen kiosks,
 * pressurized steam vents, cobra-head sodium streetlamps with sagging overhead
 * utility cables & swaying lanterns, kickable physics cones/drums, painted
 * crosswalk decals, and 8 collectible Data Shards.
 */
export function createCyberStreetProps(): StreetPropsHandle {
  const group = new THREE.Group();
  group.name = 'CyberStreetProps';

  const colliders: CircleCollider[] = [];
  const kioskZones: StreetKioskZone[] = [];
  const kiosks: KioskRecord[] = [];
  const steamVents: SteamVent[] = [];
  const kickProps: KickProp[] = [];
  const shards: DataShard[] = [];
  const lanterns: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  const rand = createSeededRandom(207702);

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#12161c',
    roughness: 0.48,
    metalness: 0.72,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#1b2028',
    roughness: 0.82,
    metalness: 0.14,
  });
  const sodiumGlowMat = new THREE.MeshBasicMaterial({ color: '#ffaf5c' });
  const cableMat = new THREE.MeshBasicMaterial({ color: '#0b0e13' });

  // 1. Worn Japanese pedestrian crosswalks & asphalt stencils
  const cwTex = createCrosswalkTexture();
  const cwMat = new THREE.MeshBasicMaterial({
    map: cwTex,
    transparent: true,
    depthWrite: false,
  });
  const cwGeo = new THREE.PlaneGeometry(6.4, 2.5);
  const crosswalks: Array<[number, number, number]> = [
    [0, -10.8, 0],
    [-10.8, 0, Math.PI / 2],
    [10.8, 0, Math.PI / 2],
    [-8.2, 9.6, Math.atan2(-10.5, 12.0)],
    [8.2, 9.6, Math.atan2(10.5, 12.0)],
  ];
  for (const [x, z, rotY] of crosswalks) {
    const cw = new THREE.Mesh(cwGeo, cwMat);
    cw.rotation.x = -Math.PI / 2;
    cw.rotation.z = -rotY;
    cw.position.set(x, 0.022, z);
    cw.userData.walkableFloor = true;
    group.add(cw);
  }

  const stopTex = createStreetStencilTexture('止まれ', 'STOP // 00', '#ff9c42');
  const stopMat = new THREE.MeshBasicMaterial({ map: stopTex, transparent: true, depthWrite: false });
  for (const [x, z, rotY] of [
    [0, -7.2, Math.PI],
    [0, 6.2, 0],
  ] as Array<[number, number, number]>) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), stopMat);
    st.rotation.x = -Math.PI / 2;
    st.rotation.z = rotY;
    st.position.set(x, 0.021, z);
    st.userData.walkableFloor = true;
    group.add(st);
  }

  // 2. Interactive Cyber Vending & Ramen Kiosks
  const kioskSpecs = [
    { id: 'kiosk-nw', x: -13.8, z: -7.6, rotY: Math.PI * 0.36, jp: 'ラーメン 24H', title: 'NEON RAMEN', accent: '#ff9c42' },
    { id: 'kiosk-ne', x: 13.8, z: -7.6, rotY: -Math.PI * 0.36, jp: '電脳飲料', title: 'SODA // 24H', accent: '#2ee6ff' },
    { id: 'kiosk-sw', x: -13.8, z: 7.4, rotY: Math.PI * 0.64, jp: '珈琲工房', title: 'CYBER BREW', accent: '#ff3b5c' },
    { id: 'kiosk-se', x: 13.8, z: 7.4, rotY: -Math.PI * 0.64, jp: '生体補給', title: 'SYNTH MED', accent: '#a8ff60' },
  ];

  for (const spec of kioskSpecs) {
    const kg = new THREE.Group();
    kg.name = `StreetKiosk_${spec.id}`;
    kg.position.set(spec.x, 0, spec.z);
    kg.rotation.y = spec.rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.65, 1.45), darkSteelMat);
    body.position.y = 1.325;
    kg.add(body);

    const signTex = createKioskSignTexture(spec.jp, spec.title, spec.accent);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(2.18, 1.72),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    face.position.set(0, 1.42, 0.75);
    kg.add(face);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.14, 1.25), darkSteelMat);
    awning.position.set(0, 2.52, 0.92);
    awning.rotation.x = 0.25;
    kg.add(awning);

    const accentMat = new THREE.MeshBasicMaterial({ color: spec.accent });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.1, 0.1), accentMat);
    bar.position.set(0, 2.38, 1.46);
    kg.add(bar);

    kg.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.userData.interactKind = 'kiosk';
        obj.userData.kioskId = spec.id;
      }
    });

    group.add(kg);
    colliders.push({ kind: 'circle', x: spec.x, z: spec.z, radius: 1.4 });
    kioskZones.push({
      id: spec.id,
      kind: spec.id,
      x: spec.x,
      z: spec.z,
      radius: 2.8,
      label: spec.title,
    });
    kiosks.push({ id: spec.id, label: spec.title, x: spec.x, z: spec.z, accentMat, surge: 0 });
  }

  // 3. Curved Japanese Cobra-Head Streetlamps + Overhead Catenary Utility Cables + Lanterns
  const lampCoords: Array<[number, number, number]> = [
    [-5.8, -11.8, Math.PI / 2],
    [5.8, -11.8, -Math.PI / 2],
    [-11.8, -5.8, 0],
    [11.8, -5.8, 0],
    [-11.8, 5.8, Math.PI],
    [11.8, 5.8, Math.PI],
    [-16.5, -24.5, Math.PI / 2],
    [16.5, -24.5, -Math.PI / 2],
  ];

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.13, 6.2, 8);
  const armGeo = new THREE.BoxGeometry(0.09, 0.09, 1.65);
  const lampHeadGeo = new THREE.BoxGeometry(0.45, 0.12, 0.28);
  const lampTips: THREE.Vector3[] = [];

  for (const [lx, lz, rotY] of lampCoords) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    lg.rotation.y = rotY;

    const pole = new THREE.Mesh(poleGeo, darkSteelMat);
    pole.position.y = 3.1;
    const arm = new THREE.Mesh(armGeo, darkSteelMat);
    arm.position.set(0, 6.12, 0.72);
    const head = new THREE.Mesh(lampHeadGeo, sodiumGlowMat);
    head.position.set(0, 6.02, 1.38);
    lg.add(pole, arm, head);
    group.add(lg);
    colliders.push({ kind: 'circle', x: lx, z: lz, radius: 0.24 });
    lampTips.push(new THREE.Vector3(lx, 6.05, lz));
  }

  // Soft warm sodium pool lights along the central plaza
  for (const [px, pz, col] of [
    [-6.0, -11.8, '#ff9c42'],
    [6.0, -11.8, '#ff9c42'],
    [-12.5, 0, '#ff3b5c'],
    [12.5, 0, '#2ee6ff'],
  ] as Array<[number, number, string]>) {
    const pt = new THREE.PointLight(col, 1.8, 18, 1.6);
    pt.position.set(px, 5.4, pz);
    group.add(pt);
  }

  // Sagging catenary power cables connecting lamp pairs with swaying lanterns
  const cablePairs: Array<[number, number]> = [
    [0, 1],
    [2, 3],
    [4, 5],
    [0, 2],
    [1, 3],
    [6, 7],
  ];
  const lanternGlyphs = ['電', '脳', '夜', '光', '零', '弐'];
  cablePairs.forEach(([a, b], idx) => {
    const p0 = lampTips[a];
    const p2 = lampTips[b];
    const mid = p0.clone().lerp(p2, 0.5);
    mid.y -= 1.05 + (idx % 2) * 0.35;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.035, 5, false), cableMat);
    group.add(tube);

    // Hang 2 tiny glowing lanterns per overhead cable
    for (const t of [0.34, 0.66]) {
      const lp = curve.getPoint(t);
      const tex = createLanternTexture(
        lanternGlyphs[(idx + (t > 0.5 ? 1 : 0)) % lanternGlyphs.length],
        idx % 2 === 0 ? '#ff5e3a' : '#ff9c42',
      );
      const lMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.48, 10),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      lMesh.position.set(lp.x, lp.y - 0.36, lp.z);
      group.add(lMesh);
      lanterns.push({ mesh: lMesh, phase: idx * 1.4 + t * 5 });
    }
  });

  // 4. Concrete bollards lining plaza edges (solid street framing)
  const bollardGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.85, 8);
  const bollardCapMat = new THREE.MeshBasicMaterial({ color: '#ff9c42' });
  const bollardCapGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.08, 8);
  for (const [bx, bz] of [
    [-4.2, -9.4],
    [4.2, -9.4],
    [-9.4, -4.2],
    [-9.4, 4.2],
    [9.4, -4.2],
    [9.4, 4.2],
  ] as Array<[number, number]>) {
    const bol = new THREE.Mesh(bollardGeo, concreteMat);
    bol.position.set(bx, 0.425, bz);
    const cap = new THREE.Mesh(bollardCapGeo, bollardCapMat);
    cap.position.set(bx, 0.72, bz);
    group.add(bol, cap);
    colliders.push({ kind: 'circle', x: bx, z: bz, radius: 0.24 });
  }

  // 5. Interactive Street Steam Vents / Steel Manhole Grates (soft wispy sprites)
  const grateTex = createGrateTexture();
  const steamTex = createSoftSteamTexture();
  const grateMat = new THREE.MeshStandardMaterial({
    map: grateTex,
    roughness: 0.65,
    metalness: 0.78,
  });
  const ventCoords: Array<[number, number, string]> = [
    [-5.0, 4.2, '#ffcf9c'],
    [5.0, 4.2, '#b8f0ff'],
    [-6.2, -16.5, '#ffcf9c'],
    [6.2, -16.5, '#ffb5c4'],
    [-21.0, -5.8, '#ffcf9c'],
    [21.0, 5.8, '#b8f0ff'],
  ];

  for (const [vx, vz, tint] of ventCoords) {
    const grate = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), grateMat);
    grate.rotation.x = -Math.PI / 2;
    grate.position.set(vx, 0.025, vz);
    grate.userData.walkableFloor = true;
    grate.userData.interactKind = 'steam';
    group.add(grate);

    const puffs: SteamVent['puffs'] = [];
    for (let i = 0; i < 4; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: steamTex,
        color: tint,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(vx, 0.35 + i * 0.6, vz);
      group.add(sprite);
      puffs.push({
        sprite,
        phase: rand(),
        speed: 0.24 + rand() * 0.14,
        driftX: (rand() - 0.5) * 0.65,
        driftZ: (rand() - 0.5) * 0.65,
      });
    }
    steamVents.push({ x: vx, z: vz, puffs, surge: 0, cooldown: 0 });
  }

  // 6. Kickable Physics Street Cones & Hazard Drums
  const coneGeo = new THREE.ConeGeometry(0.24, 0.72, 10);
  const coneMat = new THREE.MeshStandardMaterial({
    color: '#ff5d2e',
    roughness: 0.45,
    metalness: 0.12,
  });
  const stripeGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.12, 10);
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e8eef5' });
  const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.88, 12);
  const drumMat = new THREE.MeshStandardMaterial({
    color: '#202630',
    roughness: 0.55,
    metalness: 0.65,
  });
  const drumBandMat = new THREE.MeshBasicMaterial({ color: '#ff9c42' });

  const propSpecs: Array<{ x: number; z: number; kind: 'cone' | 'drum' }> = [
    { x: -3.2, z: 3.4, kind: 'cone' },
    { x: 3.2, z: 3.4, kind: 'cone' },
    { x: -4.8, z: -2.6, kind: 'cone' },
    { x: 4.8, z: -2.6, kind: 'cone' },
    { x: -8.6, z: -9.8, kind: 'drum' },
    { x: 8.6, z: -9.8, kind: 'drum' },
    { x: -2.9, z: -18.2, kind: 'cone' },
    { x: 2.9, z: -18.2, kind: 'cone' },
    { x: -18.5, z: 2.8, kind: 'drum' },
    { x: -20.2, z: 3.2, kind: 'cone' },
    { x: 18.5, z: -2.8, kind: 'drum' },
    { x: 20.2, z: -3.2, kind: 'cone' },
    { x: -12.5, z: 18.2, kind: 'cone' },
    { x: 12.5, z: 18.2, kind: 'cone' },
    { x: -3.2, z: 21.0, kind: 'drum' },
    { x: 3.2, z: 21.0, kind: 'drum' },
  ];

  for (const ps of propSpecs) {
    const pg = new THREE.Group();
    if (ps.kind === 'cone') {
      const c = new THREE.Mesh(coneGeo, coneMat);
      c.position.y = 0.36;
      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.position.y = 0.42;
      pg.add(c, st);
    } else {
      const d = new THREE.Mesh(drumGeo, drumMat);
      d.position.y = 0.44;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.14, 12), drumBandMat);
      band.position.y = 0.56;
      pg.add(d, band);
    }
    pg.position.set(ps.x, 0, ps.z);
    group.add(pg);
    kickProps.push({
      mesh: pg,
      homeX: ps.x,
      homeZ: ps.z,
      x: ps.x,
      z: ps.z,
      vx: 0,
      vz: 0,
      radius: ps.kind === 'cone' ? 0.28 : 0.36,
      spin: 0,
      tiltX: 0,
      tiltZ: 0,
    });
  }

  // 7. Collectible Encrypted Data Shards (8 across the open city!)
  const shardCoords: Array<{ id: string; x: number; y: number; z: number; color: string }> = [
    { id: 'shard-nexus-n', x: 0, y: 1.45, z: -10.4, color: '#ff9c42' },
    { id: 'shard-nexus-w', x: -10.6, y: 1.45, z: 0, color: '#2ee6ff' },
    { id: 'shard-akira', x: -34, y: 1.55, z: 7.2, color: '#ff3b5c' },
    { id: 'shard-katana', x: 0, y: 1.55, z: -42.5, color: '#2ee6ff' },
    { id: 'shard-vortex', x: 34, y: 1.55, z: -7.2, color: '#a855f7' },
    { id: 'shard-cyberfix', x: -31, y: 1.55, z: 34.5, color: '#10f5c4' },
    { id: 'shard-signal', x: 26, y: 1.55, z: 36.5, color: '#ff9c42' },
    { id: 'shard-south', x: 0, y: 1.55, z: 37.5, color: '#ff3b5c' },
  ];

  const shardCoreGeo = new THREE.OctahedronGeometry(0.42, 0);
  const shardRingGeo = new THREE.TorusGeometry(0.68, 0.035, 8, 28);
  const shardBeamGeo = new THREE.CylinderGeometry(0.05, 0.22, 6.2, 8, 1, true);

  shardCoords.forEach((sc, idx) => {
    const sg = new THREE.Group();
    sg.name = `DataShard_${sc.id}`;
    sg.position.set(sc.x, sc.y, sc.z);

    const core = new THREE.Mesh(
      shardCoreGeo,
      new THREE.MeshBasicMaterial({ color: sc.color }),
    );
    const ring = new THREE.Mesh(
      shardRingGeo,
      new THREE.MeshBasicMaterial({ color: '#eef6ff' }),
    );
    const beam = new THREE.Mesh(
      shardBeamGeo,
      new THREE.MeshBasicMaterial({
        color: sc.color,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.y = 2.6;
    sg.add(core, ring, beam);
    group.add(sg);

    shards.push({
      id: sc.id,
      x: sc.x,
      y: sc.y,
      z: sc.z,
      group: sg,
      core,
      ring,
      collected: false,
      phase: idx * 0.85,
    });
  });

  let collectedCount = 0;

  return {
    group,
    colliders,
    kioskZones,
    shardTotal: shards.length,
    getCollectedCount(): number {
      return collectedCount;
    },
    triggerKiosk(id: string): string | null {
      const k = kiosks.find((item) => item.id === id);
      if (!k) {
        return null;
      }
      k.surge = 1.0;
      return k.label;
    },
    triggerSteamNear(x: number, z: number): boolean {
      let triggered = false;
      for (const vent of steamVents) {
        if (Math.hypot(x - vent.x, z - vent.z) <= 3.6) {
          vent.surge = 1.0;
          vent.cooldown = 1.6;
          triggered = true;
        }
      }
      return triggered;
    },
    update(dt, elapsed, playerX, playerY, playerZ, playerVx, playerVz, dashing) {
      let collectedShardCount: number | null = null;
      let bumpedProp = false;
      let steamTriggered = false;

      // Lantern gentle rain-wind sway
      for (const ln of lanterns) {
        ln.mesh.rotation.z = Math.sin(elapsed * 1.45 + ln.phase) * 0.12;
      }

      // Kiosk dispensing neon surge flash
      for (const k of kiosks) {
        if (k.surge > 0) {
          k.surge = Math.max(0, k.surge - dt * 1.8);
          k.accentMat.color.setHSL(0.08 + k.surge * 0.42, 0.9, 0.55 + k.surge * 0.3);
        }
      }

      // Steam vents rising + player proximity pressure burst
      for (const vent of steamVents) {
        vent.cooldown = Math.max(0, vent.cooldown - dt);
        const dist = Math.hypot(playerX - vent.x, playerZ - vent.z);
        if (dist < 1.35 && playerY < 1.2 && vent.cooldown <= 0) {
          vent.surge = 1.0;
          vent.cooldown = 2.4;
          steamTriggered = true;
        }
        vent.surge = Math.max(0, vent.surge - dt * 0.65);

        for (const puff of vent.puffs) {
          const cycle = (puff.phase + elapsed * puff.speed * (1 + vent.surge * 1.3)) % 1;
          const height = 0.28 + cycle * (2.5 + vent.surge * 2.2);
          puff.sprite.position.set(
            vent.x + puff.driftX * cycle,
            height,
            vent.z + puff.driftZ * cycle,
          );
          const scale = 1.15 + cycle * (2.15 + vent.surge * 1.2);
          puff.sprite.scale.set(scale, scale, 1);
          puff.sprite.material.opacity = Math.sin(cycle * Math.PI) * (0.16 + vent.surge * 0.16);
        }
      }

      // Kickable cones & barrels physics
      for (const p of kickProps) {
        const dx = p.x - playerX;
        const dz = p.z - playerZ;
        const dist = Math.hypot(dx, dz);
        const minDist = p.radius + 0.48;
        if (dist > 0.001 && dist < minDist && playerY < 1.1) {
          const nx = dx / dist;
          const nz = dz / dist;
          const kickPower = dashing ? 13.5 : 6.2;
          p.vx += nx * kickPower + playerVx * 0.55;
          p.vz += nz * kickPower + playerVz * 0.55;
          p.spin += (dashing ? 11 : 5) * (rand() > 0.5 ? 1 : -1);
          p.tiltX = nz * (dashing ? 0.5 : 0.24);
          p.tiltZ = -nx * (dashing ? 0.5 : 0.24);
          bumpedProp = true;
        }

        // Gentle spring tether keeps cones inside city lanes after rolling
        p.vx += (p.homeX - p.x) * 1.2 * dt;
        p.vz += (p.homeZ - p.z) * 1.2 * dt;
        const damp = Math.exp(-3.8 * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.spin *= Math.exp(-4.0 * dt);
        p.tiltX *= Math.exp(-5.0 * dt);
        p.tiltZ *= Math.exp(-5.0 * dt);

        p.mesh.position.set(p.x, 0, p.z);
        p.mesh.rotation.y += p.spin * dt;
        p.mesh.rotation.x = p.tiltX;
        p.mesh.rotation.z = p.tiltZ;
      }

      // Floating collectible Data Shards
      for (const s of shards) {
        if (s.collected) {
          continue;
        }
        s.core.rotation.y = elapsed * 2.2 + s.phase;
        s.core.rotation.x = elapsed * 1.2;
        s.ring.rotation.x = elapsed * 1.8 + s.phase;
        s.ring.rotation.y = -elapsed * 1.5;
        s.group.position.y = s.y + Math.sin(elapsed * 2.8 + s.phase) * 0.24;

        const dHoriz = Math.hypot(playerX - s.x, playerZ - s.z);
        if (dHoriz < 2.25 && Math.abs(playerY + 0.8 - s.group.position.y) < 2.4) {
          s.collected = true;
          s.group.visible = false;
          collectedCount += 1;
          collectedShardCount = collectedCount;
        }
      }

      return { collectedShardCount, bumpedProp, steamTriggered };
    },
  };
}
