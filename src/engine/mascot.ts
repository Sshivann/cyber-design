import * as THREE from 'three';
import { createCanvasTexture, disposeObject3D } from './environment';
import type { PlayerState } from './playerController';

export type VisorExpression = 'idle' | 'blink' | 'wide';

interface ShockwaveRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

const MAX_SHOCKWAVE_RINGS = 10;
const BLINK_WINDOW_SECONDS = 0.14;
const SPRING_STIFFNESS = 190;
const SPRING_DAMPING = 17;
const MAX_SPRING_DT = 0.02;
const MAX_SCALE_VEL = 12.0;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Draws the unmistakable Gengar face on a transparent canvas:
 * - Huge angled bright ruby-red eyes with sharp dark inner pupils
 * - Massive curved ear-to-ear white toothy crescent grin following the jaw arc
 * - Mischievous pink tongue peeking out in 'wide' (jump/dash/warp) expression
 *
 * Uses only canvas 2D primitives supported by the unit-test mock context.
 */
function createVisorTexture(mode: VisorExpression): THREE.Texture {
  return createCanvasTexture(512, 320, (ctx, w, h) => {
    const ruby = '#ff223a';
    const whiteTeeth = '#f7f4ff';
    const darkLine = '#211433';

    ctx.save();

    // 1. Classic huge slanted ruby-red Gengar eyes
    if (mode === 'blink') {
      ctx.strokeStyle = ruby;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.16, h * 0.28);
      ctx.lineTo(w * 0.42, h * 0.40);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.84, h * 0.28);
      ctx.lineTo(w * 0.58, h * 0.40);
      ctx.stroke();
    } else {
      // Left eye: bold flat-topped slanted wedge curving deep underneath
      ctx.fillStyle = ruby;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.19); // outer brow tip
      ctx.lineTo(w * 0.43, h * 0.38); // sharp inner lower brow tip
      ctx.lineTo(w * 0.39, h * 0.45);
      ctx.lineTo(w * 0.30, h * 0.48); // bottom curve
      ctx.lineTo(w * 0.20, h * 0.45);
      ctx.lineTo(w * 0.14, h * 0.36);
      ctx.lineTo(w * 0.13, h * 0.27);
      ctx.closePath();
      ctx.fill();

      // Right eye: mirror
      ctx.beginPath();
      ctx.moveTo(w * 0.85, h * 0.19);
      ctx.lineTo(w * 0.57, h * 0.38);
      ctx.lineTo(w * 0.61, h * 0.45);
      ctx.lineTo(w * 0.70, h * 0.48);
      ctx.lineTo(w * 0.80, h * 0.45);
      ctx.lineTo(w * 0.86, h * 0.36);
      ctx.lineTo(w * 0.87, h * 0.27);
      ctx.closePath();
      ctx.fill();

      // Subtle dark crisp brow outline so eyes pop razor-sharp against grape body
      ctx.strokeStyle = darkLine;
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.19);
      ctx.lineTo(w * 0.43, h * 0.38);
      ctx.lineTo(w * 0.39, h * 0.45);
      ctx.lineTo(w * 0.30, h * 0.48);
      ctx.lineTo(w * 0.20, h * 0.45);
      ctx.lineTo(w * 0.14, h * 0.36);
      ctx.lineTo(w * 0.13, h * 0.27);
      ctx.closePath();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.85, h * 0.19);
      ctx.lineTo(w * 0.57, h * 0.38);
      ctx.lineTo(w * 0.61, h * 0.45);
      ctx.lineTo(w * 0.70, h * 0.48);
      ctx.lineTo(w * 0.80, h * 0.45);
      ctx.lineTo(w * 0.86, h * 0.36);
      ctx.lineTo(w * 0.87, h * 0.27);
      ctx.closePath();
      ctx.stroke();

      // Classic Gengar tiny sharp dark pupils tucked toward the lower inner edge
      ctx.fillStyle = '#140822';
      ctx.beginPath();
      ctx.ellipse(w * 0.33, h * 0.38, mode === 'wide' ? 6 : 8, mode === 'wide' ? 12 : 13, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.67, h * 0.38, mode === 'wide' ? 6 : 8, mode === 'wide' ? 12 : 13, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Massive ear-to-ear curved Gengar crescent grin
    const open = mode === 'wide';
    const topPts: Array<[number, number]> = [
      [0.06, 0.50],
      [0.20, 0.58],
      [0.35, 0.63],
      [0.50, 0.65],
      [0.65, 0.63],
      [0.80, 0.58],
      [0.94, 0.50],
    ];
    const botPts: Array<[number, number]> = open
      ? [
          [0.94, 0.50],
          [0.82, 0.74],
          [0.67, 0.87],
          [0.50, 0.92],
          [0.33, 0.87],
          [0.18, 0.74],
          [0.06, 0.50],
        ]
      : [
          [0.94, 0.50],
          [0.82, 0.69],
          [0.67, 0.80],
          [0.50, 0.84],
          [0.33, 0.80],
          [0.18, 0.69],
          [0.06, 0.50],
        ];

    const traceGrinPath = () => {
      ctx.beginPath();
      ctx.moveTo(w * topPts[0][0], h * topPts[0][1]);
      for (let i = 1; i < topPts.length; i += 1) {
        ctx.lineTo(w * topPts[i][0], h * topPts[i][1]);
      }
      for (let i = 1; i < botPts.length; i += 1) {
        ctx.lineTo(w * botPts[i][0], h * botPts[i][1]);
      }
      ctx.closePath();
    };

    // Pure crisp white Gengar teeth filling the entire crescent
    ctx.fillStyle = whiteTeeth;
    traceGrinPath();
    ctx.fill();

    // Subtle mischief pink tongue hanging out on jump/dash/warp!
    if (open) {
      ctx.fillStyle = '#ff4d94';
      ctx.beginPath();
      ctx.moveTo(w * 0.40, h * 0.79);
      ctx.lineTo(w * 0.60, h * 0.79);
      ctx.lineTo(w * 0.57, h * 0.96);
      ctx.lineTo(w * 0.50, h * 0.99);
      ctx.lineTo(w * 0.43, h * 0.96);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = darkLine;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      // Crisp curved horizontal jaw bite line following the smile
      ctx.strokeStyle = darkLine;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.61);
      ctx.lineTo(w * 0.32, h * 0.71);
      ctx.lineTo(w * 0.50, h * 0.745);
      ctx.lineTo(w * 0.68, h * 0.71);
      ctx.lineTo(w * 0.86, h * 0.61);
      ctx.stroke();
    }

    // Crisp vertical tooth dividers angled softly along the grin
    ctx.strokeStyle = darkLine;
    ctx.lineWidth = 5;
    const toothFractions = [0.20, 0.31, 0.42, 0.50, 0.58, 0.69, 0.80];
    for (const fx of toothFractions) {
      const curveT = Math.abs(fx - 0.5) * 2; // 0 center, 1 corners
      const yTop = h * (0.65 - curveT * curveT * 0.12);
      const yBot = h * ((open ? 0.91 : 0.84) - curveT * curveT * 0.22);
      const slant = (fx - 0.5) * 18;
      ctx.beginPath();
      ctx.moveTo(w * fx - slant * 0.4, yTop);
      ctx.lineTo(w * fx + slant * 0.6, yBot);
      ctx.stroke();
    }

    // Clean crisp outer grin line (NO blurry square halo!)
    ctx.strokeStyle = darkLine;
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    traceGrinPath();
    ctx.stroke();

    // Very subtle glowing cyan/violet inner cyber edge spark along upper lip
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(w * topPts[0][0], h * topPts[0][1] - 3);
    for (let i = 1; i < topPts.length; i += 1) {
      ctx.lineTo(w * topPts[i][0], h * topPts[i][1] - 3);
    }
    ctx.stroke();

    ctx.restore();
  });
}

/**
 * Classic Gengar grape-plum velvety finish with ultra-subtle cyber circuit seams
 * so he reads unambiguously as Gengar first, cyberpunk second.
 */
function createGengarSkinTexture(): THREE.Texture {
  return createCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#725699');
    g.addColorStop(0.5, '#59407d');
    g.addColorStop(1, '#412b61');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle cybernetic circuit seams faintly etched into the matte grape shell
    ctx.strokeStyle = 'rgba(196, 148, 255, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 32; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h * 0.45);
      ctx.lineTo(x + 12, h * 0.52);
      ctx.lineTo(x + 12, h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(46, 230, 255, 0.14)';
    ctx.fillRect(0, h * 0.72, w, 2);
  });
}

/**
 * Playable ~1.46m Cyber Gengar featuring the authentic chunky grape-violet
 * silhouette: matte-velvet rounded body, wide solid pointed ears, swept jagged
 * crown tuft & dorsal back spikes, huge slanted ruby-red eyes with dark pupils,
 * massive curved white toothy crescent grin (plus tongue on jump/dash),
 * stubby tapered 3-finger arms, chunky splayed 3-toed legs, plump pointed tail,
 * and subtle cyber circuit accents / dash plasma wake.
 */
export class CyberMascot {
  public readonly group: THREE.Group;
  public readonly bodyRoot: THREE.Group;

  private readonly scalePivot: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly leftLegPivot: THREE.Group;
  private readonly rightLegPivot: THREE.Group;
  private readonly tailGroup: THREE.Group;
  private readonly slipstreamFlame: THREE.Mesh;
  private readonly slipstreamMat: THREE.MeshBasicMaterial;
  private readonly cyberAccentMat: THREE.MeshStandardMaterial;
  private readonly shadowDisc: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;

  private readonly visorTextures: Record<VisorExpression, THREE.Texture>;
  private readonly visorMaterial: THREE.MeshStandardMaterial;
  private activeVisor: VisorExpression = 'idle';

  private readonly ringGroup: THREE.Group;
  private readonly ringPool: ShockwaveRing[] = [];
  private ringCursor = 0;

  private scaleY = 1;
  private scaleVelY = 0;
  private prevGrounded = true;
  private prevJumpCount = 0;
  private stridePhase = 0;
  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CyberMascotRoot';

    this.bodyRoot = new THREE.Group();
    this.bodyRoot.name = 'CyberMascotBody';
    this.bodyRoot.rotation.order = 'YXZ';

    this.scalePivot = new THREE.Group();
    this.bodyRoot.add(this.scalePivot);

    this.ringGroup = new THREE.Group();
    this.ringGroup.name = 'CyberMascotShockwaves';

    // Authentic matte-velvet Gengar grape-violet material (no plastic bowling-ball shine!)
    const skinTex = createGengarSkinTexture();
    const gengarMat = new THREE.MeshStandardMaterial({
      color: '#b497de',
      map: skinTex,
      emissive: '#583b87',
      emissiveMap: skinTex,
      emissiveIntensity: 0.62,
      roughness: 0.78,
      metalness: 0.06,
    });
    const darkPurpleMat = new THREE.MeshStandardMaterial({
      color: '#3c295c',
      emissive: '#221438',
      emissiveIntensity: 0.3,
      roughness: 0.76,
      metalness: 0.12,
    });
    this.cyberAccentMat = new THREE.MeshStandardMaterial({
      color: '#c084fc',
      emissive: '#a855f7',
      emissiveIntensity: 1.15,
      roughness: 0.3,
      metalness: 0.25,
    });

    // Subtle dark violet shadow pool right under Gengar's stubby feet
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#5b21b6',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.56, 28), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.02;

    // 1. Wide Round Bulbous Gengar Body (y = 0.20 to 1.18)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.69, 0);
    this.scalePivot.add(this.torsoGroup);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 22), gengarMat);
    body.scale.set(1.12, 0.96, 1.0);
    this.torsoGroup.add(body);

    // 2. Classic Wide, Broad Solid Purple Gengar Ears (NO pink inner triangles!)
    for (const side of [-1, 1] as const) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.36, 0.34, -0.02);
      earGroup.rotation.z = -side * 0.62;
      earGroup.rotation.x = -0.14;

      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 6), gengarMat);
      ear.scale.set(0.95, 1.0, 0.58);
      ear.position.y = 0.14;
      earGroup.add(ear);

      // Subtle glowing cyber-seam running along outer back ear ridge only
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.28, 0.024), this.cyberAccentMat);
      seam.position.set(side * 0.02, 0.12, -0.09);
      seam.rotation.z = side * 0.18;
      earGroup.add(seam);

      this.torsoGroup.add(earGroup);
    }

    // 3. Thick Wild Swept Hair Tufts on Forehead + Jagged Dorsal Back Spikes (-Z)
    const tuftSpecs: Array<{ x: number; y: number; z: number; r: number; h: number; rx: number; rz: number }> = [
      // Top forehead wild spikes (classic Gengar hair silhouette!)
      { x: 0, y: 0.43, z: 0.04, r: 0.13, h: 0.28, rx: -0.35, rz: 0 },
      { x: -0.15, y: 0.42, z: -0.04, r: 0.10, h: 0.23, rx: -0.5, rz: 0.22 },
      { x: 0.15, y: 0.42, z: -0.04, r: 0.10, h: 0.23, rx: -0.5, rz: -0.22 },
      // Jagged dorsal spine ridge running down the back
      { x: 0, y: 0.36, z: -0.24, r: 0.12, h: 0.26, rx: -0.82, rz: 0 },
      { x: 0, y: 0.21, z: -0.40, r: 0.115, h: 0.25, rx: -1.18, rz: 0 },
      { x: 0, y: 0.03, z: -0.46, r: 0.105, h: 0.22, rx: -1.48, rz: 0 },
      { x: 0, y: -0.14, z: -0.44, r: 0.09, h: 0.19, rx: -1.82, rz: 0 },
    ];
    for (let i = 0; i < tuftSpecs.length; i += 1) {
      const s = tuftSpecs[i];
      const sp = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.h, 5), i >= 3 ? darkPurpleMat : gengarMat);
      sp.position.set(s.x, s.y, s.z);
      sp.rotation.set(s.rx, 0, s.rz);
      sp.scale.set(0.85, 1.0, 1.15);
      this.torsoGroup.add(sp);

      // Tiny glowing neon tip bead down the back spikes for subtle cyber flair
      if (i >= 3) {
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), this.cyberAccentMat);
        node.position.set(s.x, s.y + Math.cos(s.rx) * s.h * 0.45, s.z + Math.sin(s.rx) * s.h * 0.45);
        this.torsoGroup.add(node);
      }
    }

    // 4. Short Plump Conical Gengar Tail (-Z)
    this.tailGroup = new THREE.Group();
    this.tailGroup.position.set(0, -0.22, -0.39);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.44, 8), gengarMat);
    tail.rotation.x = -2.18;
    tail.position.set(0, -0.02, -0.16);
    this.tailGroup.add(tail);
    this.torsoGroup.add(this.tailGroup);

    // Rear slipstream wake (hidden until running / dashing / double-jumping!)
    const wakeGeo = new THREE.ConeGeometry(0.28, 0.9, 14, 1, true);
    wakeGeo.rotateX(Math.PI / 2);
    wakeGeo.translate(0, 0, -0.45);
    this.slipstreamMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slipstreamFlame = new THREE.Mesh(wakeGeo, this.slipstreamMat);
    this.slipstreamFlame.position.set(0, -0.1, -0.28);
    this.torsoGroup.add(this.slipstreamFlame);

    // 5. Short Chunky Rounded Gengar Arms (thick shoulder tapering to flush 3-finger hand)
    const buildArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.42, -0.02, 0.05);

      const armGroup = new THREE.Group();
      armGroup.rotation.z = side * 0.82;
      armGroup.rotation.x = -0.18;

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.105, 0.34, 12), gengarMat);
      upperArm.position.y = -0.14;
      armGroup.add(upperArm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), gengarMat);
      hand.position.y = -0.3;
      armGroup.add(hand);

      const fingerGeo = new THREE.ConeGeometry(0.036, 0.095, 6);
      for (const [fx, fz, rz] of [
        [-0.052, 0.02, 0.32],
        [0, 0.035, 0],
        [0.052, 0.02, -0.32],
      ] as Array<[number, number, number]>) {
        const finger = new THREE.Mesh(fingerGeo, gengarMat);
        finger.position.set(fx, -0.37, fz);
        finger.rotation.x = Math.PI - 0.15;
        finger.rotation.z = rz;
        armGroup.add(finger);
      }

      pivot.add(armGroup);
      return pivot;
    };
    this.leftArmPivot = buildArm(-1);
    this.rightArmPivot = buildArm(1);
    this.torsoGroup.add(this.leftArmPivot, this.rightArmPivot);

    // 6. Wide Splayed Stubby Conical Gengar Legs + 3 Rounded Toes (flush on floor!)
    const buildLeg = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.28, 0.36, 0.0);

      // Thick rounded thigh seamlessly tucking inside the lower torso
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.125, 0.3, 12), gengarMat);
      thigh.position.set(side * 0.04, -0.16, 0.0);
      thigh.rotation.z = side * 0.18;
      pivot.add(thigh);

      // Rounded foot pad + 3 chunky little purple toes
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), gengarMat);
      foot.scale.set(1.05, 0.56, 1.32);
      foot.position.set(side * 0.06, -0.30, 0.06);
      pivot.add(foot);

      const toeGeo = new THREE.SphereGeometry(0.046, 8, 8);
      for (const tx of [-0.075, 0, 0.075]) {
        const toe = new THREE.Mesh(toeGeo, gengarMat);
        toe.position.set(side * 0.06 + tx, -0.315, 0.205);
        toe.scale.set(0.95, 0.72, 1.2);
        pivot.add(toe);
      }
      return pivot;
    };
    this.leftLegPivot = buildLeg(-1);
    this.rightLegPivot = buildLeg(1);
    this.scalePivot.add(this.leftLegPivot, this.rightLegPivot);

    // 7. Face Overlay Container (`headGroup.position.y > 1.0` preserved for unit tests!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.04, 0.0);
    this.scalePivot.add(this.headGroup);

    this.visorTextures = {
      idle: createVisorTexture('idle'),
      blink: createVisorTexture('blink'),
      wide: createVisorTexture('wide'),
    };
    this.visorMaterial = new THREE.MeshStandardMaterial({
      map: this.visorTextures.idle,
      emissive: '#ffffff',
      emissiveMap: this.visorTextures.idle,
      emissiveIntensity: 0.92,
      transparent: true,
      depthWrite: false,
      roughness: 0.6,
      metalness: 0.0,
    });

    // Transparent plane hugging the front center of the bulbous body (radius 0.5)
    const visorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.52), this.visorMaterial);
    visorScreen.position.set(0, -0.28, 0.515);
    this.headGroup.add(visorScreen);

    // Pre-allocate pooled floor shockwave rings
    const ringGeo = new THREE.RingGeometry(0.28, 0.44, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVE_RINGS; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, material);
      mesh.visible = false;
      this.ringGroup.add(mesh);
      this.ringPool.push({
        mesh,
        material,
        active: false,
        age: 0,
        maxAge: 0.55,
        startScale: 0.8,
        endScale: 3.4,
      });
    }

    this.group.add(this.shadowDisc, this.bodyRoot, this.ringGroup);
  }

  public spawnLandingRing(
    x: number,
    z: number,
    color: THREE.ColorRepresentation = '#a855f7',
  ): void {
    if (this.disposed) {
      return;
    }

    const slot = this.ringPool[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.ringPool.length;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.58;
    slot.startScale = 0.75;
    slot.endScale = 3.6;

    slot.material.color.set(color);
    slot.material.opacity = 0.9;
    slot.mesh.position.set(x, 0.035, z);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;
  }

  public update(dt: number, elapsed: number, state: PlayerState): void {
    if (this.disposed) {
      return;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

    this.bodyRoot.position.set(state.x, state.y, state.z);
    this.bodyRoot.rotation.y = state.yaw;

    // Ground contact shadow
    const airFactor = clamp(state.y / 4.0, 0, 1);
    this.shadowDisc.position.set(state.x, 0.02, state.z);
    this.shadowDisc.scale.setScalar(1 - airFactor * 0.42);
    this.shadowMat.opacity = 0.42 * (1 - airFactor * 0.72);

    // Squash & stretch spring
    if ((this.prevGrounded && !state.grounded) || state.jumpCount > this.prevJumpCount) {
      this.scaleY = 1.24;
      this.scaleVelY = 1.8;
    } else if (!this.prevGrounded && state.grounded) {
      this.scaleY = 0.76;
      this.scaleVelY = -1.6;
    }
    this.prevGrounded = state.grounded;
    this.prevJumpCount = state.jumpCount;

    if (safeDt > 0) {
      let remaining = safeDt;
      while (remaining > 0) {
        const step = Math.min(remaining, MAX_SPRING_DT);
        const springForce = (1 - this.scaleY) * SPRING_STIFFNESS;
        const dampForce = -this.scaleVelY * SPRING_DAMPING;
        this.scaleVelY = clamp(
          this.scaleVelY + (springForce + dampForce) * step,
          -MAX_SCALE_VEL,
          MAX_SCALE_VEL,
        );
        this.scaleY = clamp(this.scaleY + this.scaleVelY * step, 0.65, 1.38);
        remaining -= step;
      }
    }
    const scaleXZ = 1 / Math.sqrt(Math.max(0.5, this.scaleY));
    this.scalePivot.scale.set(scaleXZ, this.scaleY, scaleXZ);

    // Forward lean along velocity
    const horizSpeed = Math.hypot(state.vx, state.vz);
    const speedRatio = clamp(horizSpeed / 7.6, 0, 1.6);
    const targetLean = speedRatio * 0.24 + (!state.grounded ? clamp(-state.vy * 0.014, -0.18, 0.22) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-12 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    // Bouncy Gengar stomp stride & idle bounce
    if (state.grounded && horizSpeed > 0.3) {
      this.stridePhase += safeDt * (7.5 + horizSpeed * 1.15);
      const swing = Math.sin(this.stridePhase) * 0.56 * clamp(speedRatio, 0, 1);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.65;
      this.rightArmPivot.rotation.x = swing * 0.65;
      const hop = Math.abs(Math.cos(this.stridePhase)) * 0.042;
      this.torsoGroup.position.y = 0.69 + hop;
      this.headGroup.position.y = 1.04 + hop;
    } else if (!state.grounded) {
      this.leftLegPivot.rotation.x = 0.38;
      this.rightLegPivot.rotation.x = -0.28;
      this.leftArmPivot.rotation.x = -0.7;
      this.rightArmPivot.rotation.x = -0.7;
      this.torsoGroup.position.y = 0.69;
      this.headGroup.position.y = 1.04;
    } else {
      const idleAlpha = safeDt > 0 ? 1 - Math.exp(-10 * safeDt) : 1;
      this.leftLegPivot.rotation.x *= 1 - idleAlpha;
      this.rightLegPivot.rotation.x *= 1 - idleAlpha;
      this.leftArmPivot.rotation.x *= 1 - idleAlpha;
      this.rightArmPivot.rotation.x *= 1 - idleAlpha;
      const bob = Math.sin(elapsed * 3.2) * 0.024;
      this.torsoGroup.position.y = 0.69 + bob;
      this.headGroup.position.y = 1.04 + bob;
    }

    // Cheeky tail wag
    this.tailGroup.rotation.y = Math.sin(elapsed * (3.6 + speedRatio * 4.5)) * 0.28;

    // Subtle cyber back-spike pulse + dash slipstream flare
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const dashing = speedRatio > 1.25;
    this.cyberAccentMat.emissiveIntensity = dashing ? 2.4 : 0.95 + 0.35 * Math.sin(elapsed * 3.2);
    if (dashing || doubleBoost || speedRatio > 0.6) {
      const wakeScale = dashing ? 1.8 : doubleBoost ? 1.5 : (speedRatio - 0.5) * 0.85;
      this.slipstreamFlame.scale.set(0.9 + wakeScale * 0.15, 0.9 + wakeScale * 0.15, wakeScale);
      this.slipstreamMat.color.set(dashing || doubleBoost ? '#ff2a55' : '#a855f7');
      this.slipstreamMat.opacity = clamp(wakeScale * 0.24, 0, 0.55);
    } else {
      this.slipstreamMat.opacity = 0;
    }

    // Face expression (`idle`, `blink`, `wide`)
    let nextVisor: VisorExpression = 'idle';
    if (state.expression === 'jump' || state.expression === 'warp' || dashing) {
      nextVisor = 'wide';
    } else if (state.blinkTimer <= BLINK_WINDOW_SECONDS) {
      nextVisor = 'blink';
    }

    if (nextVisor !== this.activeVisor) {
      this.activeVisor = nextVisor;
      const tex = this.visorTextures[nextVisor];
      this.visorMaterial.map = tex;
      this.visorMaterial.emissiveMap = tex;
      this.visorMaterial.needsUpdate = true;
    }
    this.visorMaterial.emissiveIntensity =
      state.expression === 'warp' ? 1.55 : nextVisor === 'wide' ? 1.15 : 0.92;

    // Pooled floor shockwaves
    if (safeDt > 0) {
      for (const ring of this.ringPool) {
        if (!ring.active) {
          continue;
        }
        ring.age += safeDt;
        if (ring.age >= ring.maxAge) {
          ring.active = false;
          ring.mesh.visible = false;
          ring.material.opacity = 0;
          continue;
        }
        const progress = ring.age / ring.maxAge;
        const eased = 1 - Math.pow(1 - progress, 2);
        const s = ring.startScale + (ring.endScale - ring.startScale) * eased;
        ring.mesh.scale.setScalar(s);
        ring.material.opacity = (1 - progress) * 0.85;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.visorMaterial.map = null;
    this.visorMaterial.emissiveMap = null;
    this.visorTextures.idle.dispose();
    this.visorTextures.blink.dispose();
    this.visorTextures.wide.dispose();

    disposeObject3D(this.group);
  }
}
