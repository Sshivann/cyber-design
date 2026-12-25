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
    // Deep smoked-void glass behind the spectral hood
    ctx.fillStyle = '#03080e';
    ctx.fillRect(0, 0, w, h);

    // Fine CRT scanlines
    ctx.fillStyle = 'rgba(46, 230, 255, 0.06)';
    for (let y = 0; y < h; y += 5) {
      ctx.fillRect(0, y, w, 2);
    }

    const eyeY = 56;
    const leftEyeX = 72;
    const rightEyeX = w - 72;
    const ghostCyan = mode === 'wide' ? '#ff3b6b' : '#2ee6ff';
    const hotCore = '#e8fcff';

    ctx.save();
    ctx.shadowColor = ghostCyan;
    ctx.shadowBlur = mode === 'wide' ? 22 : 14;
    ctx.strokeStyle = ghostCyan;
    ctx.fillStyle = ghostCyan;

    if (mode === 'blink') {
      // Narrow spectral scan-slits
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.beginPath();
        ctx.moveTo(ex - 26, eyeY + 2);
        ctx.lineTo(ex + 26, eyeY + 2);
        ctx.stroke();
      }
    } else {
      const rx = mode === 'wide' ? 28 : 22;
      const ry = mode === 'wide' ? 30 : 24;

      for (const ex of [leftEyeX, rightEyeX]) {
        // Hollow spectral ghost eyes
        ctx.fillStyle = ghostCyan;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sharp inner iris glint
        ctx.fillStyle = '#03080e';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY + 2, rx * 0.42, ry * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = hotCore;
        ctx.beginPath();
        ctx.ellipse(ex - 6, eyeY - 7, 5, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (mode === 'wide') {
          ctx.strokeStyle = '#2ee6ff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(ex, eyeY, rx + 7, ry + 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = ghostCyan;
        }
      }
    }

    // Subtle spectral chevron glitch mouth rune
    ctx.strokeStyle = mode === 'wide' ? '#ff3b6b' : '#2ee6ff';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const my = 97;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 20, my);
    ctx.lineTo(w * 0.5 - 8, my + (mode === 'wide' ? 9 : 5));
    ctx.lineTo(w * 0.5, my - 3);
    ctx.lineTo(w * 0.5 + 8, my + (mode === 'wide' ? 9 : 5));
    ctx.lineTo(w * 0.5 + 20, my);
    ctx.stroke();

    ctx.restore();
  });
}

function createGhostShroudTexture(): THREE.Texture {
  return createCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#102433');
    g.addColorStop(0.55, '#0b1824');
    g.addColorStop(0.85, '#133142');
    g.addColorStop(1, '#2ee6ff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle cybernetic circuit seams running down the shroud
    ctx.strokeStyle = 'rgba(46, 230, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 24; x < w; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 62, 108, 0.22)';
    ctx.fillRect(0, h - 18, w, 6);
    ctx.fillStyle = 'rgba(46, 230, 255, 0.55)';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

function buildFlutedShroudGeometry(): THREE.BufferGeometry {
  // Fluted spectral cloak flaring gracefully from shoulders (y=0.92) to jagged hem (y=0.20)
  const geo = new THREE.CylinderGeometry(0.24, 0.44, 0.78, 28, 8, true);
  geo.translate(0, 0.58, 0);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp((0.97 - y) / 0.78, 0, 1); // 0 top, 1 hem
    const ang = Math.atan2(z, x);
    // Undulating ghostly pleats + jagged hem points
    const ripple = Math.sin(ang * 5) * 0.045 * t;
    const scale = 1 + ripple;
    const jag = Math.abs(Math.sin(ang * 2.5)) * 0.095 * Math.pow(t, 2);
    pos.setXYZ(i, x * scale, y - jag, z * scale * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Floating ~1.48m holographic Cyber Ghost featuring a translucent fluted spectral
 * shroud, glowing spine core, hooded dark visor with animated spirit eyes,
 * detached floating clawed hands, tilted neon halo ring, orbiting spirit wisps,
 * rippling cloak tail tendrils, and pooled floor shockwave rings.
 */
export class CyberMascot {
  public readonly group: THREE.Group;
  public readonly bodyRoot: THREE.Group;

  private readonly scalePivot: THREE.Group;
  private readonly shroudGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly tailTendrils: THREE.Mesh[] = [];
  private readonly haloGroup: THREE.Group;
  private readonly wispGroup: THREE.Group;
  private readonly wisps: Array<{ mesh: THREE.Mesh; phase: number; radius: number }> = [];
  private readonly slipstreamFlame: THREE.Mesh;
  private readonly slipstreamMat: THREE.MeshBasicMaterial;
  private readonly soulCoreMat: THREE.MeshStandardMaterial;
  private readonly spineMat: THREE.MeshBasicMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly shroudMat: THREE.MeshStandardMaterial;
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

    // Spectral materials
    const shroudTex = createGhostShroudTexture();
    this.shroudMat = new THREE.MeshStandardMaterial({
      color: '#183042',
      map: shroudTex,
      emissive: '#144c63',
      emissiveMap: shroudTex,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.55,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });
    const darkCowlMat = new THREE.MeshStandardMaterial({
      color: '#0a121b',
      roughness: 0.36,
      metalness: 0.65,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: '#2ee6ff',
      emissive: '#2ee6ff',
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.25,
    });
    this.soulCoreMat = new THREE.MeshStandardMaterial({
      color: '#ff3b6b',
      emissive: '#ff2a55',
      emissiveIntensity: 1.8,
      roughness: 0.15,
    });
    this.spineMat = new THREE.MeshBasicMaterial({
      color: '#2ee6ff',
      transparent: true,
      opacity: 0.9,
    });

    // Ethereal hover halo on deck (y = 0.025)
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#2ee6ff',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.44, 28), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.025;

    // 1. Floating fluted spectral cloak & glowing inner soul core
    this.shroudGroup = new THREE.Group();
    this.scalePivot.add(this.shroudGroup);

    const cloak = new THREE.Mesh(buildFlutedShroudGeometry(), this.shroudMat);
    this.shroudGroup.add(cloak);

    // Shoulder mantle collar hugging upper cloak
    const mantle = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 10, 24), darkCowlMat);
    mantle.rotation.x = Math.PI / 2;
    mantle.position.y = 0.93;
    this.shroudGroup.add(mantle);

    const collarGlow = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.015, 8, 28), this.trimMat);
    collarGlow.rotation.x = Math.PI / 2;
    collarGlow.position.y = 0.95;
    this.shroudGroup.add(collarGlow);

    // Inner floating soul-core heart visible under the translucent mantle
    const soulCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), this.soulCoreMat);
    soulCore.position.set(0, 0.68, 0.04);
    this.shroudGroup.add(soulCore);

    // Vertical cyber-spine rune bars down the back (-Z) so rear view reads unmistakable
    for (let i = 0; i < 4; i += 1) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.055 - i * 0.008, 0.085, 0.025),
        this.spineMat,
      );
      seg.position.set(0, 0.84 - i * 0.13, -0.26 - i * 0.032);
      this.shroudGroup.add(seg);
    }

    // 5 rippling spectral cloak tail tendrils around lower hem (hover cleanly above asphalt)
    const tailGeo = new THREE.ConeGeometry(0.085, 0.28, 6);
    tailGeo.rotateX(Math.PI);
    tailGeo.translate(0, -0.1, 0);
    for (let i = 0; i < 5; i += 1) {
      const ang = (i / 5) * Math.PI * 2 + Math.PI * 0.1;
      const tailMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#2ee6ff' : '#124a5e',
        transparent: true,
        opacity: i % 2 === 0 ? 0.56 : 0.72,
        depthWrite: false,
      });
      const tail = new THREE.Mesh(tailGeo, tailMat);
      tail.position.set(Math.sin(ang) * 0.3, 0.3, Math.cos(ang) * 0.28);
      this.shroudGroup.add(tail);
      this.tailTendrils.push(tail);
    }

    // Rear spectral slipstream wake flaring behind when gliding / dashing
    const wakeGeo = new THREE.ConeGeometry(0.24, 0.85, 14, 1, true);
    wakeGeo.rotateX(Math.PI / 2);
    wakeGeo.translate(0, 0, -0.44);
    this.slipstreamMat = new THREE.MeshBasicMaterial({
      color: '#2ee6ff',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slipstreamFlame = new THREE.Mesh(wakeGeo, this.slipstreamMat);
    this.slipstreamFlame.position.set(0, 0.62, -0.16);
    this.shroudGroup.add(this.slipstreamFlame);

    // 2. Detached Floating Spectral Hands (hover beside the cloak)
    const buildHand = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.44, 0.72, 0.08);

      const palm = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), darkCowlMat);
      palm.scale.set(0.85, 1.15, 0.7);
      pivot.add(palm);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 18), this.trimMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.02;
      pivot.add(ring);

      // 3 floating spectral claw tips
      const clawGeo = new THREE.ConeGeometry(0.018, 0.11, 5);
      for (const f of [-1, 0, 1]) {
        const claw = new THREE.Mesh(clawGeo, this.spineMat);
        claw.position.set(f * 0.036, -0.09, 0.035);
        claw.rotation.x = 2.6;
        pivot.add(claw);
      }
      return pivot;
    };

    this.leftArmPivot = buildHand(-1);
    this.rightArmPivot = buildHand(1);
    this.shroudGroup.add(this.leftArmPivot, this.rightArmPivot);

    // 3. Hooded Spectral Head & Smoked Glass Visor (position.y > 1.0 preserved for tests!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.14, 0.02);
    this.scalePivot.add(this.headGroup);

    // Outer pointed cyber-ronin hood shell
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.46, 10), darkCowlMat);
    hood.position.set(0, 0.04, -0.05);
    hood.rotation.x = -0.34;
    this.headGroup.add(hood);

    const hoodBase = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), darkCowlMat);
    hoodBase.scale.set(1.04, 0.94, 0.92);
    hoodBase.position.set(0, 0.0, -0.02);
    this.headGroup.add(hoodBase);

    // Glowing hood edge rim framing the dark visor opening
    const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.014, 8, 28), this.trimMat);
    hoodRim.position.set(0, -0.01, 0.19);
    this.headGroup.add(hoodRim);

    // Recessed visor PlaneGeometry (keeps exact contract for visor CanvasTexture tests)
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
      roughness: 0.12,
      metalness: 0.15,
    });

    const visorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.17), this.visorMaterial);
    visorScreen.position.set(0, -0.01, 0.212);
    this.headGroup.add(visorScreen);

    // Twin swept spectral wisp horns rising cleanly to ~1.48m total height
    const hornGeo = new THREE.ConeGeometry(0.03, 0.18, 6);
    for (const side of [-1, 1] as const) {
      const horn = new THREE.Mesh(hornGeo, this.trimMat);
      horn.position.set(side * 0.18, 0.16, -0.06);
      horn.rotation.x = -0.52;
      horn.rotation.z = -side * 0.34;
      this.headGroup.add(horn);
    }

    // 4. Tilted broken neon Ghost Halo hovering behind hood
    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, 1.22, -0.15);
    this.haloGroup.rotation.x = 0.56;
    const haloArcA = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.016, 8, 28, Math.PI * 1.45),
      this.trimMat,
    );
    const haloArcB = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.01, 8, 24, Math.PI * 1.1),
      this.soulCoreMat,
    );
    haloArcB.rotation.z = Math.PI;
    this.haloGroup.add(haloArcA, haloArcB);
    this.scalePivot.add(this.haloGroup);

    // 5. Two tiny orbiting spirit wisps / data motes around the cloak
    this.wispGroup = new THREE.Group();
    this.scalePivot.add(this.wispGroup);
    const wispGeo = new THREE.OctahedronGeometry(0.048, 0);
    for (let i = 0; i < 2; i += 1) {
      const mesh = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#2ee6ff' : '#ff3b6b',
        }),
      );
      this.wispGroup.add(mesh);
      this.wisps.push({ mesh, phase: i * Math.PI, radius: 0.56 + i * 0.08 });
    }

    // Pre-allocate pooled floor shockwave rings
    const ringGeo = new THREE.RingGeometry(0.26, 0.42, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVE_RINGS; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: '#2ee6ff',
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
   * Spawns a pooled expanding spectral shockwave ring on the deck at `(x, z)`.
   */
  public spawnLandingRing(
    x: number,
    z: number,
    color: THREE.ColorRepresentation = '#2ee6ff',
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

  /**
   * Updates Cyber Ghost hover glide, squash/stretch spring, cloak ripples,
   * floating hands, halo rotation, spirit wisps, visor expression, and shockwaves.
   */
  public update(dt: number, elapsed: number, state: PlayerState): void {
    if (this.disposed) {
      return;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

    // Position & heading
    this.bodyRoot.position.set(state.x, state.y, state.z);
    this.bodyRoot.rotation.y = state.yaw;

    // Hover contact ring halo on y = 0
    const airFactor = clamp(state.y / 4.0, 0, 1);
    this.shadowDisc.position.set(state.x, 0.025, state.z);
    this.shadowDisc.scale.setScalar(1 + Math.sin(elapsed * 3.5) * 0.06 - airFactor * 0.38);
    this.shadowMat.opacity = (0.28 + Math.sin(elapsed * 4.2) * 0.06) * (1 - airFactor * 0.7);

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

    // Velocity-driven ethereal glide lean + bob
    const horizSpeed = Math.hypot(state.vx, state.vz);
    const speedRatio = clamp(horizSpeed / 7.6, 0, 1.6);
    const targetLean = speedRatio * 0.28 + (!state.grounded ? clamp(-state.vy * 0.015, -0.18, 0.24) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-12 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    // Gentle weightless levitation bob for the shroud & head
    const hoverBob = Math.sin(elapsed * 3.1) * 0.055;
    this.shroudGroup.position.y = hoverBob;
    this.headGroup.position.y = 1.14 + hoverBob * 1.15;

    // Detached spectral hands glide back when moving fast, flare open airborne
    const handSweep = state.grounded ? -speedRatio * 0.35 : -0.7;
    this.leftArmPivot.position.y = 0.72 + Math.sin(elapsed * 3.4 + 0.6) * 0.045;
    this.rightArmPivot.position.y = 0.72 + Math.sin(elapsed * 3.4 + 2.2) * 0.045;
    this.leftArmPivot.rotation.x = handSweep + Math.sin(elapsed * 2.5) * 0.08;
    this.rightArmPivot.rotation.x = handSweep - Math.sin(elapsed * 2.5) * 0.08;
    this.leftArmPivot.rotation.z = 0.14 + (state.grounded ? 0 : 0.28);
    this.rightArmPivot.rotation.z = -0.14 - (state.grounded ? 0 : 0.28);

    // Undulating spectral cloak tails stream backward with speed
    for (let i = 0; i < this.tailTendrils.length; i += 1) {
      const t = this.tailTendrils[i];
      t.rotation.x = 0.15 + speedRatio * 0.42 + Math.sin(elapsed * 6.0 + i * 1.4) * 0.18;
      t.rotation.z = Math.cos(elapsed * 4.5 + i * 1.9) * 0.14;
    }

    // Halo counter-rotation & subtle pulse
    this.haloGroup.position.y = 1.22 + hoverBob * 1.2;
    this.haloGroup.rotation.z = elapsed * 0.9;

    // Orbiting spirit wisps
    for (const w of this.wisps) {
      const a = elapsed * 1.9 + w.phase;
      w.mesh.position.set(
        Math.cos(a) * w.radius,
        0.78 + Math.sin(a * 2.0) * 0.24,
        Math.sin(a) * (w.radius * 0.85),
      );
      w.mesh.rotation.y = elapsed * 3.5;
    }

    // Rear slipstream wake flares on high-speed glide / dash / jump
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const dashing = speedRatio > 1.25;
    const wakeScale = dashing ? 1.85 : doubleBoost ? 1.55 : 0.35 + speedRatio * 0.85;
    this.slipstreamFlame.scale.set(0.85 + wakeScale * 0.18, 0.85 + wakeScale * 0.18, wakeScale);
    this.slipstreamMat.color.set(dashing || doubleBoost ? '#ff3b6b' : '#2ee6ff');
    this.slipstreamMat.opacity = clamp(0.14 + wakeScale * 0.24, 0.12, 0.65);

    this.soulCoreMat.emissiveIntensity =
      state.expression === 'warp' ? 3.0 : dashing ? 2.6 : 1.5 + 0.3 * Math.sin(elapsed * 4.2);
    this.trimMat.emissiveIntensity = dashing ? 2.2 : 1.4 + 0.25 * Math.sin(elapsed * 3.6);
    this.shroudMat.opacity = state.expression === 'warp' ? 0.55 : dashing ? 0.66 : 0.84;

    // Visor expression (`idle`, `blink`, `wide`)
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
      state.expression === 'warp' ? 2.1 + 0.4 * Math.sin(elapsed * 40) : nextVisor === 'wide' ? 1.75 : 1.45;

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
   * Releases all GPU geometries, materials, and visor CanvasTextures owned by the Cyber Ghost.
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
