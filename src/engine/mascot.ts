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

function createVisorTexture(mode: VisorExpression): THREE.Texture {
  return createCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#05060d';
    ctx.fillRect(0, 0, w, h);

    // Subtle glass grid & scanline sheen
    ctx.fillStyle = 'rgba(0, 240, 255, 0.05)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }

    const eyeY = 54;
    const leftEyeX = 68;
    const rightEyeX = w - 68;
    const coral = mode === 'wide' ? '#ff3b6b' : '#ff2a55';
    const hotCore = '#ffd6e2';

    ctx.save();
    ctx.shadowColor = coral;
    ctx.shadowBlur = mode === 'wide' ? 18 : 12;
    ctx.strokeStyle = coral;
    ctx.fillStyle = coral;

    if (mode === 'blink') {
      // Crisp cyber blink slits (- w -)
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.beginPath();
        ctx.moveTo(ex - 22, eyeY + 2);
        ctx.lineTo(ex + 22, eyeY + 2);
        ctx.stroke();
      }
    } else {
      const rx = mode === 'wide' ? 25 : 21;
      const ry = mode === 'wide' ? 27 : 22;

      for (const ex of [leftEyeX, rightEyeX]) {
        // Outer glowing 'o' ring
        ctx.lineWidth = mode === 'wide' ? 8 : 7;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Inner neon core highlight
        ctx.fillStyle = hotCore;
        ctx.beginPath();
        ctx.ellipse(ex - 5, eyeY - 6, 4.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (mode === 'wide') {
          ctx.strokeStyle = '#00f0ff';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(ex, eyeY, rx + 7, ry + 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = coral;
        }
      }
    }

    // Glowing coral-crimson 'w' cyber mouth
    ctx.strokeStyle = coral;
    ctx.lineWidth = mode === 'wide' ? 7 : 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const mw = mode === 'wide' ? 28 : 24;
    const my = 92;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - mw, my - 5);
    ctx.lineTo(w * 0.5 - mw * 0.45, my + 8);
    ctx.lineTo(w * 0.5, my - 2);
    ctx.lineTo(w * 0.5 + mw * 0.45, my + 8);
    ctx.lineTo(w * 0.5 + mw, my - 5);
    ctx.stroke();

    ctx.restore();
  });
}

/**
 * Stylized ~1.45m cyber-runner mascot featuring a matte dark-graphite chassis,
 * chamfered visor with procedural `o w o` coral-crimson optic textures,
 * twin rear thruster nozzles, squash-stretch landing springs, and pooled floor shockwaves.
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
  private readonly thrusterFlames: THREE.Mesh[] = [];
  private readonly thrusterNozzleMat: THREE.MeshStandardMaterial;
  private readonly chestCoreMat: THREE.MeshStandardMaterial;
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

    // Materials
    const armorMat = new THREE.MeshStandardMaterial({
      color: '#11131f',
      roughness: 0.42,
      metalness: 0.48,
    });
    const darkJointMat = new THREE.MeshStandardMaterial({
      color: '#090b13',
      roughness: 0.62,
      metalness: 0.35,
    });
    const trimCyanMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.chestCoreMat = new THREE.MeshStandardMaterial({
      color: '#ff2a55',
      emissive: '#ff2a55',
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.15,
    });
    this.thrusterNozzleMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00f0ff',
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.2,
    });

    // Contact shadow halo on floor (y = 0.02)
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.02;

    // Legs (y = 0.0 to 0.56)
    const legGeo = new THREE.CapsuleGeometry(0.08, 0.24, 4, 10);
    const bootGeo = new THREE.BoxGeometry(0.18, 0.12, 0.28);
    const soleStripGeo = new THREE.BoxGeometry(0.19, 0.03, 0.29);

    const buildLeg = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.145, 0.56, 0);

      const thigh = new THREE.Mesh(legGeo, armorMat);
      thigh.position.y = -0.22;
      pivot.add(thigh);

      const boot = new THREE.Mesh(bootGeo, darkJointMat);
      boot.position.set(0, -0.49, 0.03);
      pivot.add(boot);

      const sole = new THREE.Mesh(soleStripGeo, trimCyanMat);
      sole.position.set(0, -0.545, 0.03);
      pivot.add(sole);

      return pivot;
    };

    this.leftLegPivot = buildLeg(-1);
    this.rightLegPivot = buildLeg(1);
    this.scalePivot.add(this.leftLegPivot, this.rightLegPivot);

    // Armored Torso (y = 0.56 to 0.98)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.76, 0);
    this.scalePivot.add(this.torsoGroup);

    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.18, 6, 14), armorMat);
    chest.scale.set(1.08, 1.0, 0.88);
    this.torsoGroup.add(chest);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.26), armorMat);
    chestPlate.position.set(0, 0.04, 0.08);
    this.torsoGroup.add(chestPlate);

    const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.05), this.chestCoreMat);
    chestCore.position.set(0, 0.06, 0.21);
    this.torsoGroup.add(chestCore);

    const waistBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.08, 12), darkJointMat);
    waistBelt.position.set(0, -0.15, 0);
    this.torsoGroup.add(waistBelt);

    // Shoulder pauldrons & articulated arms
    const pauldronGeo = new THREE.BoxGeometry(0.14, 0.11, 0.2);
    const armGeo = new THREE.CapsuleGeometry(0.062, 0.22, 4, 8);
    const cuffGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.04, 10);

    const buildArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.28, 0.13, 0);

      const pauldron = new THREE.Mesh(pauldronGeo, armorMat);
      pauldron.rotation.z = -side * 0.24;
      pivot.add(pauldron);

      const arm = new THREE.Mesh(armGeo, darkJointMat);
      arm.position.set(side * 0.02, -0.18, 0);
      pivot.add(arm);

      const cuff = new THREE.Mesh(cuffGeo, trimCyanMat);
      cuff.position.set(side * 0.02, -0.3, 0);
      pivot.add(cuff);

      return pivot;
    };

    this.leftArmPivot = buildArm(-1);
    this.rightArmPivot = buildArm(1);
    this.torsoGroup.add(this.leftArmPivot, this.rightArmPivot);

    // Twin Rear Thruster Pack (faces -Z)
    const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 0.16), darkJointMat);
    packBody.position.set(0, 0.04, -0.2);
    this.torsoGroup.add(packBody);

    const nozzleGeo = new THREE.CylinderGeometry(0.052, 0.068, 0.1, 12);
    const flameGeo = new THREE.ConeGeometry(0.058, 0.34, 12);
    // Translate flame geometry so tip scales downward from the nozzle exit cleanly
    flameGeo.translate(0, -0.17, 0);

    for (const side of [-1, 1] as const) {
      const nozzle = new THREE.Mesh(nozzleGeo, armorMat);
      nozzle.position.set(side * 0.088, -0.07, -0.24);
      nozzle.rotation.x = -0.34;
      this.torsoGroup.add(nozzle);

      const nozzleGlow = new THREE.Mesh(
        new THREE.TorusGeometry(0.05, 0.014, 8, 16),
        this.thrusterNozzleMat,
      );
      nozzleGlow.rotation.x = Math.PI / 2 - 0.34;
      nozzleGlow.position.set(side * 0.088, -0.11, -0.255);
      this.torsoGroup.add(nozzleGlow);

      const flameMat = new THREE.MeshBasicMaterial({
        color: side === -1 ? '#00f0ff' : '#ff2a55',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(side * 0.088, -0.11, -0.255);
      flame.rotation.x = -0.34;
      this.torsoGroup.add(flame);
      this.thrusterFlames.push(flame);
    }

    // Chamfered Head & Visor (`~y = 0.96 to 1.45m`)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.15, 0.02);
    this.scalePivot.add(this.headGroup);

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.42), armorMat);
    this.headGroup.add(helmet);

    const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.44), darkJointMat);
    crownTrim.position.set(0, 0.17, 0);
    this.headGroup.add(crownTrim);

    // Visor bezel + recessed curved/chamfered `o w o` screen facing +Z
    const visorBezel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.06), darkJointMat);
    visorBezel.position.set(0, -0.01, 0.2);
    this.headGroup.add(visorBezel);

    this.visorTextures = {
      idle: createVisorTexture('idle'),
      blink: createVisorTexture('blink'),
      wide: createVisorTexture('wide'),
    };
    this.visorMaterial = new THREE.MeshStandardMaterial({
      map: this.visorTextures.idle,
      emissive: '#ffffff',
      emissiveMap: this.visorTextures.idle,
      emissiveIntensity: 1.25,
      roughness: 0.15,
      metalness: 0.1,
    });

    const visorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.19), this.visorMaterial);
    visorScreen.position.set(0, -0.01, 0.233);
    this.headGroup.add(visorScreen);

    // Swept-back cyber ear/antenna fins bringing top height to ~1.45m
    const finGeo = new THREE.BoxGeometry(0.05, 0.2, 0.12);
    const finTipGeo = new THREE.BoxGeometry(0.055, 0.05, 0.125);
    for (const side of [-1, 1] as const) {
      const fin = new THREE.Mesh(finGeo, armorMat);
      fin.position.set(side * 0.24, 0.19, -0.04);
      fin.rotation.x = -0.25;
      fin.rotation.z = -side * 0.14;
      this.headGroup.add(fin);

      const tip = new THREE.Mesh(finTipGeo, trimCyanMat);
      tip.position.set(side * 0.252, 0.275, -0.06);
      tip.rotation.x = -0.25;
      tip.rotation.z = -side * 0.14;
      this.headGroup.add(tip);
    }

    // Pre-allocate pooled floor shockwave rings
    const ringGeo = new THREE.RingGeometry(0.26, 0.42, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVE_RINGS; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: '#00f0ff',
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

  /**
   * Spawns a pooled expanding cyber shockwave ring on the deck at `(x, z)`.
   */
  public spawnLandingRing(
    x: number,
    z: number,
    color: THREE.ColorRepresentation = '#00f0ff',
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
    slot.material.opacity = 0.92;
    slot.mesh.position.set(x, 0.035, z);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;
  }

  /**
   * Updates mascot transform, squash/stretch spring, thruster flare,
   * procedural `o w o` visor expression, limb stride, and pooled shockwave rings.
   */
  public update(dt: number, elapsed: number, state: PlayerState): void {
    if (this.disposed) {
      return;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

    // Position & heading
    this.bodyRoot.position.set(state.x, state.y, state.z);
    this.bodyRoot.rotation.y = state.yaw;

    // Track contact shadow on y = 0
    const airFactor = clamp(state.y / 4.0, 0, 1);
    this.shadowDisc.position.set(state.x, 0.02, state.z);
    this.shadowDisc.scale.setScalar(1 - airFactor * 0.45);
    this.shadowMat.opacity = 0.28 * (1 - airFactor * 0.72);

    // Squash & stretch triggers on jump/double-jump/land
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

    // Velocity-driven forward lean & subtle idle bob
    const horizSpeed = Math.hypot(state.vx, state.vz);
    const speedRatio = clamp(horizSpeed / 7.6, 0, 1.2);
    const targetLean = speedRatio * 0.26 + (!state.grounded ? clamp(-state.vy * 0.014, -0.18, 0.22) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-12 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    // Stride limb animation
    if (state.grounded && horizSpeed > 0.3) {
      this.stridePhase += safeDt * (6.5 + horizSpeed * 1.15);
      const swing = Math.sin(this.stridePhase) * 0.68 * clamp(speedRatio, 0, 1);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.85;
      this.rightArmPivot.rotation.x = swing * 0.85;
      this.torsoGroup.position.y = 0.76 + Math.abs(Math.cos(this.stridePhase)) * 0.035;
    } else if (!state.grounded) {
      this.leftLegPivot.rotation.x = 0.38;
      this.rightLegPivot.rotation.x = -0.28;
      this.leftArmPivot.rotation.x = -0.65;
      this.rightArmPivot.rotation.x = -0.65;
      this.torsoGroup.position.y = 0.76;
    } else {
      const idleAlpha = safeDt > 0 ? 1 - Math.exp(-10 * safeDt) : 1;
      this.leftLegPivot.rotation.x *= 1 - idleAlpha;
      this.rightLegPivot.rotation.x *= 1 - idleAlpha;
      this.leftArmPivot.rotation.x *= 1 - idleAlpha;
      this.rightArmPivot.rotation.x *= 1 - idleAlpha;
      this.torsoGroup.position.y = 0.76 + Math.sin(elapsed * 3.1) * 0.018;
    }

    // Twin rear thruster flare on jump/double-jump
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const baseFlame = state.grounded
      ? 0.38 + speedRatio * 0.45
      : doubleBoost
        ? 1.75
        : 1.2;
    const flicker = 0.85 + 0.22 * Math.sin(elapsed * 42.0);
    for (let i = 0; i < this.thrusterFlames.length; i += 1) {
      const flame = this.thrusterFlames[i];
      const fScale = baseFlame * (0.9 + 0.15 * Math.sin(elapsed * 37.0 + i * 2.1));
      flame.scale.set(0.85 + fScale * 0.28, fScale * flicker, 0.85 + fScale * 0.28);
      const flameMat = flame.material as THREE.MeshBasicMaterial;
      flameMat.opacity = clamp(0.45 + baseFlame * 0.32, 0.35, 0.96);
    }
    this.thrusterNozzleMat.emissiveIntensity = doubleBoost ? 2.8 : !state.grounded ? 2.1 : 1.3;
    this.chestCoreMat.emissiveIntensity = state.expression === 'warp' ? 2.6 : 1.35 + 0.2 * Math.sin(elapsed * 4);

    // Visor expression (`idle`, `blink`, `wide`)
    let nextVisor: VisorExpression = 'idle';
    if (state.expression === 'jump' || state.expression === 'warp') {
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
      state.expression === 'warp' ? 1.9 + 0.4 * Math.sin(elapsed * 40) : nextVisor === 'wide' ? 1.55 : 1.25;

    // Advance pooled shockwave rings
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

  /**
   * Releases all GPU geometries, materials, and visor CanvasTextures owned by the mascot.
   */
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
