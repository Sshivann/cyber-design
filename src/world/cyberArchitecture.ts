import * as THREE from 'three';
import { createCanvasTexture, createSeededRandom } from '../engine/environment';

export interface CyberArchitectureHandle {
  group: THREE.Group;
  update(elapsed: number): void;
}

interface MegabuildingSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  accentA: string;
  accentB: string;
  jpSign: string;
  enSign: string;
  shopSign: string;
  facadeVariant: number;
  heroRing?: boolean;
  secondaryBlade?: { jp: string; en: string; color: string; side: -1 | 1 };
}

interface TrafficCraft {
  group: THREE.Group;
  axis: 'x' | 'z';
  lanePos: number;
  y: number;
  speed: number;
  span: number;
  offset: number;
  bobPhase: number;
}

interface BeaconOrb {
  mesh: THREE.Mesh;
  speed: number;
  phase: number;
}

const MEGABUILDINGS: readonly MegabuildingSpec[] = [
  // North horizon wall (behind Katana district & bb-katana-crown at z=-47.5)
  {
    id: 'nw-corner',
    x: -42,
    z: -59,
    width: 12.5,
    depth: 12.5,
    height: 46,
    rotationY: 0.14,
    accentA: '#ff2a55',
    accentB: '#00f0ff',
    jpSign: '電脳都市',
    enSign: 'CYBER // LAB',
    shopSign: 'SYNTH // OPTICS 24H',
    facadeVariant: 0,
    heroRing: true,
    secondaryBlade: { jp: '未来街', en: 'NEO BAY', color: '#00f0ff', side: 1 },
  },
  {
    id: 'n-west',
    x: -22,
    z: -58,
    width: 11.4,
    depth: 10.6,
    height: 36,
    rotationY: 0,
    accentA: '#fcee0a',
    accentB: '#ff2a55',
    jpSign: 'サイバー麺',
    enSign: 'RAMEN 24H',
    shopSign: 'NOODLE // BAR 09',
    facadeVariant: 1,
  },
  {
    id: 'n-center-arcology',
    x: 0,
    z: -64,
    width: 17.5,
    depth: 13.0,
    height: 62,
    rotationY: 0,
    accentA: '#00f0ff',
    accentB: '#ff2a55',
    jpSign: '零式 // 02',
    enSign: 'NEXUS CORP',
    shopSign: 'ARCOLOGY // SECTOR 02',
    facadeVariant: 2,
    secondaryBlade: { jp: '電脳中枢', en: 'GEN-02', color: '#fcee0a', side: -1 },
  },
  {
    id: 'n-east',
    x: 22,
    z: -58,
    width: 11.4,
    depth: 10.6,
    height: 38,
    rotationY: 0,
    accentA: '#a855f7',
    accentB: '#00f0ff',
    jpSign: 'ネオン街',
    enSign: 'SYNTH BAR',
    shopSign: 'PULSE // LOUNGE',
    facadeVariant: 0,
  },
  {
    id: 'ne-corner',
    x: 42,
    z: -59,
    width: 12.5,
    depth: 12.5,
    height: 49,
    rotationY: -0.14,
    accentA: '#00f0ff',
    accentB: '#fcee0a',
    jpSign: '未来工業',
    enSign: 'FUTURE // X',
    shopSign: 'CHROME // PARTS',
    facadeVariant: 1,
    heroRing: true,
    secondaryBlade: { jp: '光子網', en: 'LIGHT GRID', color: '#ff2a55', side: -1 },
  },

  // West wall (behind Akira district & bb-akira-west at x=-47.5)
  {
    id: 'w-north',
    x: -59,
    z: -34,
    width: 11.8,
    depth: 10.6,
    height: 42,
    rotationY: Math.PI / 2,
    accentA: '#ff2a55',
    accentB: '#fcee0a',
    jpSign: '暴走動力',
    enSign: 'AKIRA // 01',
    shopSign: 'TURBO // MODS',
    facadeVariant: 1,
  },
  {
    id: 'w-center',
    x: -64,
    z: 0,
    width: 15.6,
    depth: 12.4,
    height: 56,
    rotationY: Math.PI / 2,
    accentA: '#ff2a55',
    accentB: '#00f0ff',
    jpSign: '超電導炉',
    enSign: 'OVERDRIVE',
    shopSign: 'PLASMA // FOUNDRY',
    facadeVariant: 2,
    secondaryBlade: { jp: '紅蓮', en: 'REACTOR', color: '#ff2a55', side: 1 },
  },
  {
    id: 'w-south',
    x: -59,
    z: 30,
    width: 11.6,
    depth: 10.4,
    height: 39,
    rotationY: Math.PI / 2,
    accentA: '#10f5c4',
    accentB: '#ff2a55',
    jpSign: '義体修理',
    enSign: 'CHROME BAY',
    shopSign: 'RIPPER // DOC 24H',
    facadeVariant: 0,
  },

  // East wall (behind Vortex district & bb-vortex-east at x=47.5)
  {
    id: 'e-north',
    x: 59,
    z: -34,
    width: 11.8,
    depth: 10.6,
    height: 44,
    rotationY: -Math.PI / 2,
    accentA: '#a855f7',
    accentB: '#00f0ff',
    jpSign: 'データ網',
    enSign: 'DATA VAULT',
    shopSign: 'ENCRYPT // NODE',
    facadeVariant: 2,
  },
  {
    id: 'e-center',
    x: 64,
    z: 0,
    width: 15.6,
    depth: 12.4,
    height: 58,
    rotationY: -Math.PI / 2,
    accentA: '#a855f7',
    accentB: '#ff2a85',
    jpSign: '電脳神経',
    enSign: 'NETRUNNER',
    shopSign: 'DEEP // NET HUB',
    facadeVariant: 0,
    secondaryBlade: { jp: '神経網', en: 'SWARM', color: '#00f0ff', side: -1 },
  },
  {
    id: 'e-south',
    x: 59,
    z: 30,
    width: 11.6,
    depth: 10.4,
    height: 40,
    rotationY: -Math.PI / 2,
    accentA: '#ff7b54',
    accentB: '#ff2a55',
    jpSign: '通信局',
    enSign: 'SIGNAL 05',
    shopSign: 'CRT // ARCHIVE',
    facadeVariant: 1,
  },

  // South wall (behind bb-south-hero at z=44)
  {
    id: 's-west',
    x: -24,
    z: 58,
    width: 11.6,
    depth: 10.4,
    height: 36,
    rotationY: Math.PI,
    accentA: '#10f5c4',
    accentB: '#fcee0a',
    jpSign: '零式工房',
    enSign: 'CYBERFIX',
    shopSign: 'HARDWARE // LAB',
    facadeVariant: 1,
  },
  {
    id: 's-center',
    x: 0,
    z: 62,
    width: 16.4,
    depth: 12.2,
    height: 54,
    rotationY: Math.PI,
    accentA: '#ff2a55',
    accentB: '#fcee0a',
    jpSign: '夜光都市',
    enSign: 'NIGHT GRID',
    shopSign: 'MAIN // TRANSIT 02',
    facadeVariant: 2,
    secondaryBlade: { jp: '夜光', en: 'ARCADE', color: '#fcee0a', side: 1 },
  },
  {
    id: 's-east',
    x: 24,
    z: 58,
    width: 11.6,
    depth: 10.4,
    height: 38,
    rotationY: Math.PI,
    accentA: '#ff7b54',
    accentB: '#00f0ff',
    jpSign: '音響実験',
    enSign: 'PULSE LAB',
    shopSign: 'WAVE // SYNTH',
    facadeVariant: 0,
  },

  // SW & SE hero corner towers (behind Cyberfix & Signal billboards)
  {
    id: 'sw-corner',
    x: -58,
    z: 58,
    width: 13.0,
    depth: 13.0,
    height: 48,
    rotationY: (3 * Math.PI) / 4,
    accentA: '#10f5c4',
    accentB: '#00f0ff',
    jpSign: '改造基盤',
    enSign: 'MOD // DECK',
    shopSign: 'CYBER // GARAGE',
    facadeVariant: 2,
    heroRing: true,
  },
  {
    id: 'se-corner',
    x: 58,
    z: 58,
    width: 13.0,
    depth: 13.0,
    height: 47,
    rotationY: -(3 * Math.PI) / 4,
    accentA: '#ff7b54',
    accentB: '#a855f7',
    jpSign: '送信中枢',
    enSign: 'UPLINK // HQ',
    shopSign: 'RELAY // TOWER',
    facadeVariant: 0,
    heroRing: true,
  },
];

function createDetailedFacadeTexture(
  accentA: string,
  accentB: string,
  variant: number,
): THREE.Texture {
  const rand = createSeededRandom(44201 + variant * 11939);
  return createCanvasTexture(
    512,
    1024,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0a1024');
      grad.addColorStop(0.55, '#070b18');
      grad.addColorStop(1, '#04060d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Brushed metal architectural column pilasters
      ctx.fillStyle = 'rgba(130, 165, 220, 0.08)';
      for (let x = 0; x < w; x += 64) {
        ctx.fillRect(x, 0, 8, h);
      }

      const cols = 16;
      const rows = 44;
      const cw = w / cols;
      const ch = h / rows;

      for (let r = 0; r < rows; r += 1) {
        const y = r * ch;
        const mech = r % 11 === 0;
        const neonRow = r === 6 || r === 22 || (variant === 1 && r === 34);
        const litBand = rand() > 0.45;

        ctx.fillStyle = 'rgba(2, 3, 8, 0.9)';
        ctx.fillRect(0, y, w, 4);

        if (mech) {
          ctx.fillStyle = '#0d1426';
          ctx.fillRect(0, y + 4, w, ch - 5);
          ctx.fillStyle = 'rgba(3, 5, 10, 0.92)';
          for (let lx = 6; lx < w - 6; lx += 14) {
            ctx.fillRect(lx, y + 7, 7, ch - 11);
          }
          continue;
        }

        if (neonRow) {
          ctx.fillStyle = r % 22 === 6 ? accentA : accentB;
          ctx.globalAlpha = 0.88;
          ctx.fillRect(14, y + 6, w - 28, ch - 11);
          ctx.fillStyle = '#050812';
          for (let gx = 40; gx < w - 40; gx += 62) {
            ctx.fillRect(gx, y + 6, 12, ch - 11);
          }
          ctx.globalAlpha = 1;
          continue;
        }

        for (let c = 0; c < cols; c += 1) {
          if (rand() < (litBand ? 0.28 : 0.68)) {
            continue;
          }
          const roll = rand();
          if (roll > 0.88) {
            ctx.fillStyle = accentA;
          } else if (roll > 0.77) {
            ctx.fillStyle = accentB;
          } else if (roll > 0.56) {
            ctx.fillStyle = 'rgba(255, 204, 120, 0.76)';
          } else {
            ctx.fillStyle = 'rgba(148, 212, 255, 0.62)';
          }
          ctx.globalAlpha = 0.55 + rand() * 0.42;
          ctx.fillRect(c * cw + 3, y + 5, cw - 6, ch - 8);
          ctx.fillStyle = 'rgba(4, 7, 16, 0.45)';
          ctx.fillRect(c * cw + cw * 0.48, y + 5, 2, ch - 8);
          ctx.globalAlpha = 1;
        }
      }

      // Diagonal exoskeleton bracing
      ctx.strokeStyle = 'rgba(16, 26, 48, 0.82)';
      ctx.lineWidth = 10;
      for (let b = 0; b < 3; b += 1) {
        const y0 = b * (h / 3);
        const y1 = y0 + h / 3;
        ctx.beginPath();
        ctx.moveTo(12, y0);
        ctx.lineTo(w - 12, y1);
        ctx.moveTo(w - 12, y0);
        ctx.lineTo(12, y1);
        ctx.stroke();
      }
    },
    { repeatX: 1, repeatY: 1 },
  );
}

function createVerticalNeonBladeTexture(
  jpText: string,
  enText: string,
  accent: string,
  secondary: string,
): THREE.Texture {
  return createCanvasTexture(192, 640, (ctx, w, h) => {
    ctx.fillStyle = '#070412';
    ctx.fillRect(0, 0, w, h);

    // Subtle scanline matrix
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }

    // Thick glowing neon border tube
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Top hazard status block
    ctx.fillStyle = secondary;
    ctx.fillRect(22, 24, w - 44, 34);
    ctx.fillStyle = '#05070e';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIVE // 24H', w / 2, 41);

    // Vertical Japanese katakana / kanji characters stacked top-to-bottom
    const chars = Array.from(jpText.replace(/\s+/g, ''));
    const startY = 108;
    const endY = h - 150;
    const step = chars.length > 1 ? (endY - startY) / (chars.length - 1) : 0;

    ctx.font = '700 66px "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif';
    chars.forEach((ch, idx) => {
      const cy = chars.length === 1 ? (startY + endY) * 0.5 : startY + idx * step;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ch, w / 2, cy);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.strokeText(ch, w / 2, cy);
    });
    ctx.shadowBlur = 0;

    // English bottom badge bar rotated sideways or stacked compactly
    ctx.fillStyle = accent;
    ctx.fillRect(20, h - 104, w - 40, 74);
    ctx.fillStyle = '#05070e';
    ctx.font = '700 23px "Space Grotesk", "JetBrains Mono", sans-serif';
    ctx.fillText(enText, w / 2, h - 67, w - 52);
  });
}

function createStorefrontTexture(
  shopSign: string,
  accentA: string,
  accentB: string,
): THREE.Texture {
  return createCanvasTexture(512, 192, (ctx, w, h) => {
    ctx.fillStyle = '#050812';
    ctx.fillRect(0, 0, w, h);

    // Illuminated cyber storefront signage fascia
    ctx.fillStyle = accentA;
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = '#04060d';
    ctx.font = '700 25px "JetBrains Mono", "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shopSign, w / 2, 30, w - 76);

    // Glowing glass shop bays & shutter mullions
    for (let i = 0; i < 4; i += 1) {
      const bx = 18 + i * 122;
      const g = ctx.createLinearGradient(bx, 74, bx, h - 12);
      if (i % 2 === 0) {
        g.addColorStop(0, accentB);
        g.addColorStop(0.55, 'rgba(18, 34, 62, 0.92)');
        g.addColorStop(1, '#050712');
      } else {
        g.addColorStop(0, 'rgba(255, 190, 108, 0.85)');
        g.addColorStop(0.5, 'rgba(54, 24, 38, 0.9)');
        g.addColorStop(1, '#050712');
      }
      ctx.fillStyle = g;
      ctx.fillRect(bx, 76, 104, h - 88);

      // Dark shutter bars + sill highlight
      ctx.fillStyle = 'rgba(4, 6, 12, 0.42)';
      ctx.fillRect(bx, 118, 104, 6);
      ctx.fillRect(bx, 150, 104, 6);
      ctx.strokeStyle = i % 2 === 0 ? accentB : accentA;
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, 76, 104, h - 88);
    }
  });
}

function addNeonBlade(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  height: number,
  depth: number,
  jpText: string,
  enText: string,
  accent: string,
  secondary: string,
  side: -1 | 1,
): void {
  const blade = new THREE.Group();
  blade.position.set(x, y, z);

  const bracketMat = new THREE.MeshStandardMaterial({
    color: '#121829',
    metalness: 0.82,
    roughness: 0.35,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, height, depth), bracketMat);
  blade.add(body);

  // Steel cantilever arms connecting blade back to tower shaft
  for (const by of [-height * 0.34, height * 0.34]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 1.4), bracketMat);
    arm.position.set(0, by, -depth * 0.5 - 0.65);
    blade.add(arm);
  }

  const tex = createVerticalNeonBladeTexture(jpText, enText, accent, secondary);
  const faceMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const faceGeo = new THREE.PlaneGeometry(depth - 0.14, height - 0.2);

  // Dual outward FrontSide planes so text reads cleanly from BOTH sides
  const faceRight = new THREE.Mesh(faceGeo, faceMat);
  faceRight.position.x = 0.18;
  faceRight.rotation.y = Math.PI / 2;

  const faceLeft = new THREE.Mesh(faceGeo, faceMat);
  faceLeft.position.x = -0.18;
  faceLeft.rotation.y = -Math.PI / 2;

  // Vertical glowing edge cap facing toward the plaza
  const edgeMat = new THREE.MeshBasicMaterial({ color: accent });
  const edgeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.14), edgeMat);
  edgeStrip.position.z = depth * 0.5 + 0.06;

  // Slight inward angle hint based on side
  blade.rotation.y = side * -0.06;
  blade.add(faceRight, faceLeft, edgeStrip);
  parent.add(blade);
}

/**
 * Builds dense Night-City perimeter megabuildings (podiums, glowing storefronts,
 * rain awnings, vertical katakana/English neon blades, ziggurat crowns, spires,
 * rooftop holo rings), overhead cyber skybridges, and animated flying Spinner traffic.
 */
export function createCyberCityArchitecture(): CyberArchitectureHandle {
  const group = new THREE.Group();
  group.name = 'CyberCityArchitecture';

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#0b1020',
    roughness: 0.42,
    metalness: 0.78,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#070a14',
    roughness: 0.55,
    metalness: 0.68,
  });

  // Shared 3-variant facade pool keeps GPU texture count small
  const facadePool = [
    createDetailedFacadeTexture('#ff2a55', '#00f0ff', 0),
    createDetailedFacadeTexture('#fcee0a', '#ff2a55', 1),
    createDetailedFacadeTexture('#a855f7', '#00f0ff', 2),
  ];

  const facadeMats = facadePool.map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        color: '#0e1428',
        map: tex,
        emissive: '#ffffff',
        emissiveMap: tex,
        emissiveIntensity: 1.02,
        roughness: 0.48,
        metalness: 0.46,
      }),
  );

  const holoRings: { mesh: THREE.Object3D; speed: number; tilt: number }[] = [];
  const beacons: BeaconOrb[] = [];
  const rand = createSeededRandom(77319);

  for (const spec of MEGABUILDINGS) {
    const tower = new THREE.Group();
    tower.name = `CyberBuilding_${spec.id}`;
    tower.position.set(spec.x, 0, spec.z);
    tower.rotation.y = spec.rotationY;

    const podiumH = 7.4;
    const podiumW = spec.width * 1.18;
    const podiumD = spec.depth * 1.14;

    // 1. Ground-level brutalist podium base
    const podium = new THREE.Mesh(new THREE.BoxGeometry(podiumW, podiumH, podiumD), darkMetalMat);
    podium.position.y = podiumH * 0.5;
    tower.add(podium);

    // Illuminated cyber storefront strip facing inward (+Z local)
    const shopTex = createStorefrontTexture(spec.shopSign, spec.accentA, spec.accentB);
    const shopMat = new THREE.MeshBasicMaterial({ map: shopTex });
    const shopPlane = new THREE.Mesh(new THREE.PlaneGeometry(podiumW - 1.2, 4.4), shopMat);
    shopPlane.position.set(0, 2.7, podiumD * 0.5 + 0.08);
    tower.add(shopPlane);

    // Slanted neon cyber rain awning overhanging the sidewalk edge
    const awning = new THREE.Mesh(new THREE.BoxGeometry(podiumW + 0.4, 0.24, 2.2), steelMat);
    awning.position.set(0, 5.25, podiumD * 0.5 + 0.95);
    awning.rotation.x = 0.24;
    tower.add(awning);

    const awningGlow = new THREE.Mesh(
      new THREE.BoxGeometry(podiumW + 0.42, 0.16, 0.18),
      new THREE.MeshBasicMaterial({ color: spec.accentA }),
    );
    awningGlow.position.set(0, 4.98, podiumD * 0.5 + 2.02);
    tower.add(awningGlow);

    // Podium neon belt collar
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(podiumW + 0.22, 0.28, podiumD + 0.22),
      new THREE.MeshBasicMaterial({ color: spec.accentB }),
    );
    belt.position.y = podiumH + 0.12;
    tower.add(belt);

    // 2. Main skyscraper shaft
    const shaftH = spec.height - podiumH;
    const shaftMat = facadeMats[spec.facadeVariant % facadeMats.length];
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(spec.width, shaftH, spec.depth), shaftMat);
    shaft.position.y = podiumH + shaftH * 0.5;
    tower.add(shaft);

    // Full-height vertical corner neon light-pipes (front two corners)
    const pipeGeo = new THREE.BoxGeometry(0.28, shaftH + podiumH * 0.4, 0.28);
    const pipeMatA = new THREE.MeshBasicMaterial({ color: spec.accentA });
    const pipeMatB = new THREE.MeshBasicMaterial({ color: spec.accentB });
    for (const sx of [-1, 1] as const) {
      const pipe = new THREE.Mesh(pipeGeo, sx < 0 ? pipeMatA : pipeMatB);
      pipe.position.set(
        sx * (spec.width * 0.5 + 0.08),
        podiumH * 0.6 + shaftH * 0.5,
        spec.depth * 0.5 + 0.08,
      );
      tower.add(pipe);
    }

    // Horizontal mid-tower neon belt trim
    const midBand = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + 0.34, 0.42, spec.depth + 0.34),
      pipeMatA,
    );
    midBand.position.y = podiumH + shaftH * 0.52;
    tower.add(midBand);

    // 3. Stepped brutalist ziggurat upper tier + rooftop penthouse
    const crownW = spec.width * 0.72;
    const crownD = spec.depth * 0.72;
    const crownH = 6.2 + rand() * 4.0;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(crownW, crownH, crownD), shaftMat);
    crown.position.y = spec.height + crownH * 0.5;
    tower.add(crown);

    const crownHalo = new THREE.Mesh(
      new THREE.BoxGeometry(crownW + 0.42, 0.48, crownD + 0.42),
      pipeMatB,
    );
    crownHalo.position.y = spec.height + crownH - 0.35;
    tower.add(crownHalo);

    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(crownW * 0.58, 3.2, crownD * 0.58),
      steelMat,
    );
    topCap.position.y = spec.height + crownH + 1.6;
    tower.add(topCap);

    // 4. Rooftop antenna spire & blinking aviation beacon
    const spireH = 9.0 + rand() * 10.0;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, spireH, 6), steelMat);
    spire.position.set(0, spec.height + crownH + 3.2 + spireH * 0.5, 0);
    tower.add(spire);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 8),
      new THREE.MeshBasicMaterial({ color: spec.accentA }),
    );
    beacon.position.set(0, spec.height + crownH + 3.2 + spireH, 0);
    tower.add(beacon);
    beacons.push({ mesh: beacon, speed: 2.2 + rand() * 2.2, phase: rand() * Math.PI * 2 });

    // 5. Protruding vertical katakana + English neon signage blades
    const bladeSide: -1 | 1 = spec.x < 0 ? 1 : -1;
    const bladeH = Math.min(18, Math.max(11.5, shaftH * 0.48));
    addNeonBlade(
      tower,
      bladeSide * (spec.width * 0.5 - 1.2),
      podiumH + shaftH * 0.54,
      spec.depth * 0.5 + 2.6,
      bladeH,
      3.1,
      spec.jpSign,
      spec.enSign,
      spec.accentA,
      spec.accentB,
      bladeSide,
    );

    if (spec.secondaryBlade) {
      addNeonBlade(
        tower,
        spec.secondaryBlade.side * (spec.width * 0.5 - 1.4),
        podiumH + shaftH * 0.34,
        spec.depth * 0.5 + 2.3,
        10.5,
        2.6,
        spec.secondaryBlade.jp,
        spec.secondaryBlade.en,
        spec.secondaryBlade.color,
        spec.accentA,
        spec.secondaryBlade.side,
      );
    }

    // 6. Optional rooftop spinning holographic gyro ring on corner hero towers
    if (spec.heroRing) {
      const holoGroup = new THREE.Group();
      holoGroup.position.set(0, spec.height + crownH + 5.8, 0);
      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(4.2, 0.2, 10, 48),
        new THREE.MeshBasicMaterial({ color: spec.accentA }),
      );
      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(2.9, 0.12, 8, 36),
        new THREE.MeshBasicMaterial({ color: spec.accentB }),
      );
      inner.rotation.x = Math.PI * 0.35;
      holoGroup.add(outer, inner);
      tower.add(holoGroup);
      holoRings.push({
        mesh: holoGroup,
        speed: 0.45 + rand() * 0.3,
        tilt: 0.25 + rand() * 0.2,
      });
    }

    group.add(tower);
  }

  // 7. Elevated cyber skybridges behind the perimeter wall (well above all billboards)
  const skybridges: Array<{
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
    accent: string;
  }> = [
    { x1: -42, z1: -58.5, x2: -22, z2: -58, y: 18, accent: '#00f0ff' },
    { x1: 22, z1: -58, x2: 42, z2: -58.5, y: 19.5, accent: '#ff2a55' },
    { x1: -22, z1: -59, x2: 0, z2: -60, y: 24, accent: '#fcee0a' },
    { x1: 0, z1: -60, x2: 22, z2: -59, y: 24, accent: '#00f0ff' },
    { x1: -56, z1: 56, x2: -24, z2: 57, y: 17.5, accent: '#10f5c4' },
    { x1: 24, z1: 57, x2: 56, z2: 56, y: 18.5, accent: '#ff7b54' },
  ];

  for (const br of skybridges) {
    const dx = br.x2 - br.x1;
    const dz = br.z2 - br.z1;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);

    const bGroup = new THREE.Group();
    bGroup.position.set((br.x1 + br.x2) * 0.5, br.y, (br.z1 + br.z2) * 0.5);
    bGroup.rotation.y = yaw;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, len), steelMat);
    bGroup.add(deck);

    // Glowing horizontal transit windows + under-bridge neon strip
    const neonMat = new THREE.MeshBasicMaterial({ color: br.accent });
    const underStrip = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.24, len), neonMat);
    underStrip.position.y = -1.16;
    bGroup.add(underStrip);

    for (const sx of [-1.34, 1.34]) {
      const sideGlow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, len - 1.4), neonMat);
      sideGlow.position.set(sx, 0.12, 0);
      bGroup.add(sideGlow);
    }

    group.add(bGroup);
  }

  // 8. Flying cyber-traffic (Spinner light-pods cruising elevated sky-lanes)
  const trafficCrafts: TrafficCraft[] = [];
  const headMat = new THREE.MeshBasicMaterial({ color: '#c8f6ff' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2455' });
  const bodyGeo = new THREE.BoxGeometry(0.9, 0.32, 2.1);
  const headGeo = new THREE.BoxGeometry(0.76, 0.12, 0.18);
  const tailGeo = new THREE.BoxGeometry(0.84, 0.14, 0.18);
  const trailGeo = new THREE.PlaneGeometry(0.68, 6.2);
  const headGlowGeo = new THREE.PlaneGeometry(0.95, 2.2);
  const headTrailMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tailTrailMat = new THREE.MeshBasicMaterial({
    color: '#ff2a55',
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const lanes: Array<{
    axis: 'x' | 'z';
    lanePos: number;
    y: number;
    speed: number;
    count: number;
  }> = [
    { axis: 'x', lanePos: -24, y: 13.8, speed: 22, count: 3 },
    { axis: 'x', lanePos: -32, y: 16.2, speed: -25, count: 3 },
    { axis: 'x', lanePos: -46, y: 20.5, speed: 24, count: 4 },
    { axis: 'x', lanePos: -50, y: 26.5, speed: -28, count: 4 },
    { axis: 'x', lanePos: 22, y: 15.0, speed: 21, count: 3 },
    { axis: 'x', lanePos: 47, y: 22.0, speed: -22, count: 3 },
    { axis: 'x', lanePos: 0, y: 30.0, speed: 30, count: 3 },
    { axis: 'z', lanePos: -46, y: 22.5, speed: -25, count: 4 },
    { axis: 'z', lanePos: 46, y: 21.5, speed: 26, count: 4 },
    { axis: 'z', lanePos: -12, y: 17.5, speed: 27, count: 2 },
  ];

  const span = 128;
  for (const lane of lanes) {
    for (let i = 0; i < lane.count; i += 1) {
      const pod = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, darkMetalMat);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(0, 0.02, 1.08);
      const tail = new THREE.Mesh(tailGeo, tailMat);
      tail.position.set(0, 0.02, -1.08);

      const tailTrail = new THREE.Mesh(trailGeo, tailTrailMat);
      tailTrail.rotation.x = -Math.PI / 2;
      tailTrail.position.set(0, 0, -4.1);

      const headGlow = new THREE.Mesh(headGlowGeo, headTrailMat);
      headGlow.rotation.x = -Math.PI / 2;
      headGlow.position.set(0, 0, 2.1);

      pod.add(body, head, tail, tailTrail, headGlow);

      const dir = lane.speed >= 0 ? 1 : -1;
      if (lane.axis === 'x') {
        pod.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        pod.rotation.y = dir > 0 ? 0 : Math.PI;
      }

      const offset = (i / lane.count) * span + rand() * 8;
      group.add(pod);
      trafficCrafts.push({
        group: pod,
        axis: lane.axis,
        lanePos: lane.lanePos + (rand() - 0.5) * 3.0,
        y: lane.y + (rand() - 0.5) * 1.4,
        speed: lane.speed * (0.9 + rand() * 0.2),
        span,
        offset,
        bobPhase: rand() * Math.PI * 2,
      });
    }
  }

  const update = (elapsed: number): void => {
    for (const r of holoRings) {
      r.mesh.rotation.y = elapsed * r.speed;
      r.mesh.rotation.z = Math.sin(elapsed * r.speed * 0.7) * r.tilt;
    }

    for (const b of beacons) {
      const pulse = Math.sin(elapsed * b.speed + b.phase) > 0.15 ? 1.25 : 0.25;
      b.mesh.scale.setScalar(pulse);
    }

    for (const craft of trafficCrafts) {
      const half = craft.span * 0.5;
      const travel = (((craft.offset + elapsed * craft.speed) % craft.span) + craft.span) % craft.span - half;
      const bob = Math.sin(elapsed * 2.2 + craft.bobPhase) * 0.28;
      if (craft.axis === 'x') {
        craft.group.position.set(travel, craft.y + bob, craft.lanePos);
      } else {
        craft.group.position.set(craft.lanePos, craft.y + bob, travel);
      }
    }
  };

  update(0);
  return { group, update };
}
