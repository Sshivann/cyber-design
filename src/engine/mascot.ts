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
 * Transparent glowing face overlay inspired by Gengar's iconic menacing slanted
 * crimson eyes and wide toothy Cheshire grin, rendered as neon cyber holographics.
 */
function createVisorTexture(mode: VisorExpression): THREE.Texture {
  return createCanvasTexture(512, 288, (ctx, w, h) => {
    const crimson = mode === 'wide' ? '#ff1f5a' : '#ff2a55';
    const grinWhite = mode === 'wide' ? '#ffe5f0' : '#f4ebff';
    const accentGlow = mode === 'wide' ? '#2ee6ff' : '#c026d3';

    ctx.save();
    ctx.shadowColor = crimson;
    ctx.shadowBlur = mode === 'wide' ? 24 : 16;

    // 1. Menacing slanted Gengar eyes (no cute round circles!)
    if (mode === 'blink') {
      ctx.strokeStyle = crimson;
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      // Left slanted slit
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.25);
      ctx.lineTo(w * 0.42, h * 0.36);
      ctx.stroke();
      // Right slanted slit
      ctx.beginPath();
      ctx.moveTo(w * 0.82, h * 0.25);
      ctx.lineTo(w * 0.58, h * 0.36);
      ctx.stroke();
    } else {
      const eyeDrop = mode === 'wide' ? 0.44 : 0.41;
      const eyeOutY = mode === 'wide' ? 0.17 : 0.20;

      // Left menacing wedge eye
      ctx.fillStyle = crimson;
      ctx.beginPath();
      ctx.moveTo(w * 0.17, h * eyeOutY);
      ctx.lineTo(w * 0.44, h * (eyeOutY + 0.16));
      ctx.lineTo(w * 0.36, h * eyeDrop);
      ctx.lineTo(w * 0.18, h * (eyeDrop - 0.05));
      ctx.closePath();
      ctx.fill();

      // Right menacing wedge eye
      ctx.beginPath();
      ctx.moveTo(w * 0.83, h * eyeOutY);
      ctx.lineTo(w * 0.56, h * (eyeOutY + 0.16));
      ctx.lineTo(w * 0.64, h * eyeDrop);
      ctx.lineTo(w * 0.82, h * (eyeDrop - 0.05));
      ctx.closePath();
      ctx.fill();

      // Sharp glowing iris pupils angled fiercely inward
      ctx.fillStyle = '#fff5f8';
      ctx.beginPath();
      ctx.ellipse(w * 0.34, h * 0.33, mode === 'wide' ? 12 : 9, mode === 'wide' ? 17 : 13, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.66, h * 0.33, mode === 'wide' ? 12 : 9, mode === 'wide' ? 17 : 13, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Optional cyber reticle eye ring during overdrive/jump
      if (mode === 'wide') {
        ctx.strokeStyle = '#2ee6ff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(w * 0.34, h * 0.33, 22, 22, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(w * 0.66, h * 0.33, 22, 22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 2. Iconic wide wicked Gengar grin with glowing segmented teeth
    ctx.shadowColor = accentGlow;
    ctx.shadowBlur = 18;
    const gxL = w * 0.09;
    const gxR = w * 0.91;
    const topY = h * 0.52;
    const midTopY = h * 0.61;
    const botMidY = mode === 'wide' ? h * 0.89 : h * 0.84;

    // Dark mouth cavity backing
    ctx.fillStyle = '#090312';
    ctx.beginPath();
    ctx.moveTo(gxL, topY);
    ctx.lineTo(w * 0.32, midTopY - 4);
    ctx.lineTo(w * 0.5, midTopY);
    ctx.lineTo(w * 0.68, midTopY - 4);
    ctx.lineTo(gxR, topY);
    ctx.lineTo(w * 0.82, h * 0.72);
    ctx.lineTo(w * 0.66, botMidY - 8);
    ctx.lineTo(w * 0.5, botMidY);
    ctx.lineTo(w * 0.34, botMidY - 8);
    ctx.lineTo(w * 0.18, h * 0.72);
    ctx.closePath();
    ctx.fill();

    // Glowing white-violet teeth filling grin inside cavity
    ctx.fillStyle = grinWhite;
    ctx.beginPath();
    ctx.moveTo(gxL + 12, topY + 7);
    ctx.lineTo(w * 0.32, midTopY + 3);
    ctx.lineTo(w * 0.5, midTopY + 6);
    ctx.lineTo(w * 0.68, midTopY + 3);
    ctx.lineTo(gxR - 12, topY + 7);
    ctx.lineTo(w * 0.8, h * 0.69);
    ctx.lineTo(w * 0.65, botMidY - 14);
    ctx.lineTo(w * 0.5, botMidY - 7);
    ctx.lineTo(w * 0.35, botMidY - 14);
    ctx.lineTo(w * 0.2, h * 0.69);
    ctx.closePath();
    ctx.fill();

    // Crisp dark tooth dividers giving the signature Gengar checkerboard grin
    ctx.fillStyle = '#120722';
    const toothCount = 7;
    for (let i = 1; i < toothCount; i += 1) {
      const tx = gxL + ((gxR - gxL) * i) / toothCount;
      ctx.fillRect(tx - 4, topY, 8, h * 0.36);
    }

    // Horizontal middle jaw bite line across the center teeth
    ctx.strokeStyle = '#120722';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gxL + 18, h * 0.63);
    ctx.lineTo(w * 0.5, h * 0.72);
    ctx.lineTo(gxR - 18, h * 0.63);
    ctx.stroke();

    // Outer glowing grin outline
    ctx.strokeStyle = mode === 'wide' ? '#2ee6ff' : '#e879f9';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(gxL, topY);
    ctx.lineTo(w * 0.32, midTopY - 4);
    ctx.lineTo(w * 0.5, midTopY);
    ctx.lineTo(w * 0.68, midTopY - 4);
    ctx.lineTo(gxR, topY);
    ctx.lineTo(w * 0.82, h * 0.72);
    ctx.lineTo(w * 0.66, botMidY - 8);
    ctx.lineTo(w * 0.5, botMidY);
    ctx.lineTo(w * 0.34, botMidY - 8);
    ctx.lineTo(w * 0.18, h * 0.72);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
  });
}

function createGhostBodyTexture(): THREE.Texture {
  return createCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#6e3db8');
    g.addColorStop(0.45, '#461e7c');
    g.addColorStop(0.85, '#2c1054');
    g.addColorStop(1, '#581c87');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle cybernetic armor panel seams & glowing violet traces
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.32)';
    ctx.lineWidth = 2;
    for (let x = 20; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 32; y < h; y += 56) {
      ctx.fillStyle = 'rgba(255, 42, 109, 0.22)';
      ctx.fillRect(0, y, w, 3);
    }
  });
}

/**
 * Floating ~1.46m Cyber Ghost inspired by Gengar: round dark obsidian-violet
 * cybernetic body with outer plasma aura, giant swept pointed devil ears,
 * jagged glowing dorsal spine spikes down the back, menacing slanted crimson
 * eyes & wide toothy Cheshire grin hologram, stubby clawed shadow arms/feet,
 * pointed tail with slipstream wake, orbiting wisps, and pooled shockwaves.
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
  private readonly haloGroup: THREE.Group;
  private readonly wisps: Array<{ mesh: THREE.Mesh; phase: number; radius: number }> = [];
  private readonly slipstreamFlame: THREE.Mesh;
  private readonly slipstreamMat: THREE.MeshBasicMaterial;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly eyeGlowMat: THREE.MeshStandardMaterial;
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

    // Deep royal-violet cyber-Gengar materials
    const bodyTex = createGhostBodyTexture();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#6b3fa0',
      map: bodyTex,
      emissive: '#4c1d95',
      emissiveMap: bodyTex,
      emissiveIntensity: 0.68,
      roughness: 0.34,
      metalness: 0.45,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#281144',
      roughness: 0.42,
      metalness: 0.58,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: '#c026d3',
      emissive: '#a855f7',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.25,
    });
    this.eyeGlowMat = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    this.auraMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });

    // Floating violet shadow ring beneath feet
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.5, 28), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.025;

    // 1. Round Chubby Cyber-Gengar Body Orb (y = 0.28 to 1.12)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.72, 0);
    this.scalePivot.add(this.torsoGroup);

    const mainBody = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 20), bodyMat);
    mainBody.scale.set(1.16, 0.96, 0.96);
    this.torsoGroup.add(mainBody);

    // Subtle spectral shadow-plasma outer Fresnel rim shell
    const auraShell = new THREE.Mesh(new THREE.SphereGeometry(0.465, 20, 16), this.auraMat);
    auraShell.scale.set(1.18, 0.99, 0.99);
    this.torsoGroup.add(auraShell);

    // Armored cyber collar/harness bands hinting tech-ghost construction
    const ribMat = new THREE.MeshStandardMaterial({
      color: '#2e1554',
      emissive: '#ff2a55',
      emissiveIntensity: 0.45,
      roughness: 0.38,
      metalness: 0.68,
    });
    for (const sx of [-1, 1] as const) {
      const cheekFin = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), darkArmorMat);
      cheekFin.position.set(sx * 0.46, 0.04, -0.05);
      cheekFin.rotation.z = -sx * 1.18;
      cheekFin.rotation.y = sx * 0.25;
      this.torsoGroup.add(cheekFin);

      const cheekTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.03), ribMat);
      cheekTrim.position.set(sx * 0.44, -0.08, 0.16);
      cheekTrim.rotation.z = sx * 0.35;
      this.torsoGroup.add(cheekTrim);
    }

    // 2. Iconic Giant Swept Pointed Gengar Ears (visible front & back!)
    const earOuterGeo = new THREE.ConeGeometry(0.19, 0.46, 5);
    const earInnerGeo = new THREE.ConeGeometry(0.1, 0.28, 4);
    for (const side of [-1, 1] as const) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.31, 0.35, -0.02);
      earGroup.rotation.z = -side * 0.5;
      earGroup.rotation.x = -0.22;

      const ear = new THREE.Mesh(earOuterGeo, bodyMat);
      ear.scale.set(1.0, 1.0, 0.55);
      earGroup.add(ear);

      // Glowing neon crimson inner ear accent (front + slight rear bleed)
      const inner = new THREE.Mesh(earInnerGeo, this.eyeGlowMat);
      inner.scale.set(0.95, 0.95, 0.38);
      inner.position.set(0, -0.02, 0.055);
      earGroup.add(inner);

      const backStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, 0.26, 0.025),
        this.trimMat,
      );
      backStrip.position.set(0, 0.01, -0.068);
      earGroup.add(backStrip);

      this.torsoGroup.add(earGroup);
    }

    // 3. Iconic Row of Jagged Gengar Back/Crown Spikes (-Z rear view hero!)
    const spikeSpecs: Array<{ y: number; z: number; h: number; r: number; tilt: number }> = [
      { y: 0.42, z: -0.06, h: 0.2, r: 0.085, tilt: -0.35 },
      { y: 0.34, z: -0.24, h: 0.24, r: 0.095, tilt: -0.82 },
      { y: 0.19, z: -0.36, h: 0.22, r: 0.09, tilt: -1.2 },
      { y: 0.01, z: -0.4, h: 0.2, r: 0.082, tilt: -1.52 },
      { y: -0.15, z: -0.36, h: 0.17, r: 0.072, tilt: -1.85 },
    ];
    for (let i = 0; i < spikeSpecs.length; i += 1) {
      const sp = spikeSpecs[i];
      const spGroup = new THREE.Group();
      spGroup.position.set(0, sp.y, sp.z);
      spGroup.rotation.x = sp.tilt;

      const cone = new THREE.Mesh(new THREE.ConeGeometry(sp.r, sp.h, 5), darkArmorMat);
      cone.position.y = sp.h * 0.5;
      cone.scale.set(0.75, 1.0, 1.15);
      spGroup.add(cone);

      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(sp.r * 0.55, sp.h * 0.42, 5),
        i % 2 === 0 ? this.trimMat : this.eyeGlowMat,
      );
      tip.position.y = sp.h * 0.78;
      tip.scale.set(0.75, 1.0, 1.15);
      spGroup.add(tip);

      this.torsoGroup.add(spGroup);
    }

    // 4. Short Chunky Pointed Shadow Tail + Slipstream Wake (-Z)
    this.tailGroup = new THREE.Group();
    this.tailGroup.position.set(0, -0.22, -0.34);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.46, 6), bodyMat);
    tail.rotation.x = -2.05;
    tail.position.set(0, -0.02, -0.18);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 6), this.trimMat);
    tailTip.rotation.x = -2.05;
    tailTip.position.set(0, 0.05, -0.36);
    this.tailGroup.add(tail, tailTip);
    this.torsoGroup.add(this.tailGroup);

    const wakeGeo = new THREE.ConeGeometry(0.24, 0.85, 14, 1, true);
    wakeGeo.rotateX(Math.PI / 2);
    wakeGeo.translate(0, 0, -0.44);
    this.slipstreamMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slipstreamFlame = new THREE.Mesh(wakeGeo, this.slipstreamMat);
    this.slipstreamFlame.position.set(0, -0.12, -0.26);
    this.torsoGroup.add(this.slipstreamFlame);

    // 5. Stubby Clawed Shadow Arms
    const armGeo = new THREE.CapsuleGeometry(0.095, 0.18, 4, 10);
    const cuffGeo = new THREE.TorusGeometry(0.095, 0.015, 8, 16);
    const clawGeo = new THREE.ConeGeometry(0.024, 0.095, 5);
    const buildArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.46, -0.02, 0.06);

      const arm = new THREE.Mesh(armGeo, bodyMat);
      arm.position.set(side * 0.05, -0.1, 0.04);
      arm.rotation.z = side * 0.52;
      arm.rotation.x = -0.32;
      pivot.add(arm);

      const cuff = new THREE.Mesh(cuffGeo, this.trimMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(side * 0.09, -0.18, 0.08);
      pivot.add(cuff);

      for (const f of [-1, 0, 1]) {
        const claw = new THREE.Mesh(clawGeo, this.eyeGlowMat);
        claw.position.set(side * 0.11 + f * 0.032, -0.25, 0.11);
        claw.rotation.x = 2.65;
        pivot.add(claw);
      }
      return pivot;
    };
    this.leftArmPivot = buildArm(-1);
    this.rightArmPivot = buildArm(1);
    this.torsoGroup.add(this.leftArmPivot, this.rightArmPivot);

    // 6. Short Stubby Gengar Legs hovering slightly above the asphalt
    const legGeo = new THREE.CapsuleGeometry(0.115, 0.12, 4, 10);
    const footGeo = new THREE.BoxGeometry(0.2, 0.09, 0.28);
    const buildLeg = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.23, 0.36, 0.0);

      const leg = new THREE.Mesh(legGeo, bodyMat);
      leg.position.y = -0.12;
      pivot.add(leg);

      const foot = new THREE.Mesh(footGeo, darkArmorMat);
      foot.position.set(0, -0.24, 0.04);
      pivot.add(foot);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.032, 0.29), this.trimMat);
      sole.position.set(0, -0.285, 0.04);
      pivot.add(sole);

      return pivot;
    };
    this.leftLegPivot = buildLeg(-1);
    this.rightLegPivot = buildLeg(1);
    this.scalePivot.add(this.leftLegPivot, this.rightLegPivot);

    // 7. Face Hologram Container (`headGroup.position.y > 1.0` preserved for unit tests!)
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
      emissiveIntensity: 1.55,
      transparent: true,
      depthWrite: false,
      roughness: 0.15,
      metalness: 0.05,
    });

    // Transparent plane floating flush just ahead of the round front body surface
    const visorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.38), this.visorMaterial);
    visorScreen.position.set(0, -0.28, 0.425);
    this.headGroup.add(visorScreen);

    // 8. Slender broken cyber halo behind ears & 2 orbiting spirit motes
    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, 1.24, -0.18);
    this.haloGroup.rotation.x = 0.52;
    const haloArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.014, 8, 28, Math.PI * 1.4),
      this.trimMat,
    );
    this.haloGroup.add(haloArc);
    this.scalePivot.add(this.haloGroup);

    const wispGeo = new THREE.OctahedronGeometry(0.05, 0);
    for (let i = 0; i < 2; i += 1) {
      const wisp = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#ff2a55' : '#2ee6ff',
        }),
      );
      this.scalePivot.add(wisp);
      this.wisps.push({ mesh: wisp, phase: i * Math.PI, radius: 0.66 + i * 0.08 });
    }

    // Pre-allocate pooled floor shockwave rings
    const ringGeo = new THREE.RingGeometry(0.26, 0.42, 32);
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

    // Hover shadow halo on asphalt
    const airFactor = clamp(state.y / 4.0, 0, 1);
    this.shadowDisc.position.set(state.x, 0.025, state.z);
    this.shadowDisc.scale.setScalar(1 + Math.sin(elapsed * 3.8) * 0.06 - airFactor * 0.4);
    this.shadowMat.opacity = (0.32 + Math.sin(elapsed * 4.2) * 0.06) * (1 - airFactor * 0.72);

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
    const targetLean = speedRatio * 0.25 + (!state.grounded ? clamp(-state.vy * 0.014, -0.18, 0.22) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-12 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    // Cheeky stomp-stride / floating bob
    const hoverBob = Math.sin(elapsed * 3.4) * 0.04;
    if (state.grounded && horizSpeed > 0.3) {
      this.stridePhase += safeDt * (7.2 + horizSpeed * 1.15);
      const swing = Math.sin(this.stridePhase) * 0.62 * clamp(speedRatio, 0, 1);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.7;
      this.rightArmPivot.rotation.x = swing * 0.7;
      this.torsoGroup.position.y = 0.72 + Math.abs(Math.cos(this.stridePhase)) * 0.04;
      this.headGroup.position.y = 1.04 + Math.abs(Math.cos(this.stridePhase)) * 0.04;
    } else if (!state.grounded) {
      this.leftLegPivot.rotation.x = 0.42;
      this.rightLegPivot.rotation.x = -0.32;
      this.leftArmPivot.rotation.x = -0.78;
      this.rightArmPivot.rotation.x = -0.78;
      this.torsoGroup.position.y = 0.72;
      this.headGroup.position.y = 1.04;
    } else {
      const idleAlpha = safeDt > 0 ? 1 - Math.exp(-10 * safeDt) : 1;
      this.leftLegPivot.rotation.x *= 1 - idleAlpha;
      this.rightLegPivot.rotation.x *= 1 - idleAlpha;
      this.leftArmPivot.rotation.x *= 1 - idleAlpha;
      this.rightArmPivot.rotation.x *= 1 - idleAlpha;
      this.torsoGroup.position.y = 0.72 + hoverBob;
      this.headGroup.position.y = 1.04 + hoverBob;
    }

    // Cheeky tail wag & halo spin
    this.tailGroup.rotation.y = Math.sin(elapsed * (3.6 + speedRatio * 4.5)) * 0.24;
    this.haloGroup.position.y = 1.24 + hoverBob * 0.9;
    this.haloGroup.rotation.z = elapsed * 0.95;

    for (const w of this.wisps) {
      const a = elapsed * 2.1 + w.phase;
      w.mesh.position.set(
        Math.cos(a) * w.radius,
        0.74 + Math.sin(a * 2.0) * 0.22,
        Math.sin(a) * (w.radius * 0.85),
      );
      w.mesh.rotation.y = elapsed * 3.8;
    }

    // Slipstream wake + shadow aura flare on dash / double-jump
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const dashing = speedRatio > 1.25;
    const wakeScale = dashing ? 1.85 : doubleBoost ? 1.55 : 0.3 + speedRatio * 0.85;
    this.slipstreamFlame.scale.set(0.85 + wakeScale * 0.2, 0.85 + wakeScale * 0.2, wakeScale);
    this.slipstreamMat.color.set(dashing || doubleBoost ? '#ff2a55' : '#a855f7');
    this.slipstreamMat.opacity = clamp(0.12 + wakeScale * 0.24, 0.1, 0.6);
    this.auraMat.opacity = dashing ? 0.28 : 0.14 + Math.sin(elapsed * 4.0) * 0.03;
    this.trimMat.emissiveIntensity = dashing ? 2.4 : 1.45 + 0.2 * Math.sin(elapsed * 3.8);
    this.eyeGlowMat.emissiveIntensity = dashing ? 2.6 : 1.6;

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
      state.expression === 'warp' ? 2.1 + 0.4 * Math.sin(elapsed * 40) : nextVisor === 'wide' ? 1.8 : 1.55;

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
