import * as THREE from 'three';
import { createCanvasTexture, disposeObject3D } from './environment';
import { buildConformedFacePlane, buildSculptedGengarGeometry } from './gengarSdf';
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
 * Draws the authentic Gengar face on a transparent canvas conformed directly
 * onto the smooth sculpted SDF head:
 * - Huge angled bright ruby-red eyes with tiny dark inner pupils
 * - Wide ear-to-ear white curved toothy grin (plus pink tongue on jump/dash/warp)
 *
 * Uses only canvas 2D primitives supported by the unit-test mock context.
 */
function createVisorTexture(mode: VisorExpression): THREE.Texture {
  return createCanvasTexture(512, 320, (ctx, w, h) => {
    const ruby = '#ff2236';
    const whiteTeeth = '#f8f5ff';
    const darkLine = '#231338';

    ctx.save();

    if (mode === 'blink') {
      ctx.strokeStyle = ruby;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.25);
      ctx.lineTo(w * 0.42, h * 0.37);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.82, h * 0.25);
      ctx.lineTo(w * 0.58, h * 0.37);
      ctx.stroke();
    } else {
      const traceLeftEye = () => {
        ctx.beginPath();
        ctx.moveTo(w * 0.16, h * 0.16);
        ctx.lineTo(w * 0.43, h * 0.36);
        ctx.lineTo(w * 0.39, h * 0.43);
        ctx.lineTo(w * 0.30, h * 0.46);
        ctx.lineTo(w * 0.20, h * 0.42);
        ctx.lineTo(w * 0.14, h * 0.32);
        ctx.lineTo(w * 0.14, h * 0.23);
        ctx.closePath();
      };
      const traceRightEye = () => {
        ctx.beginPath();
        ctx.moveTo(w * 0.84, h * 0.16);
        ctx.lineTo(w * 0.57, h * 0.36);
        ctx.lineTo(w * 0.61, h * 0.43);
        ctx.lineTo(w * 0.70, h * 0.46);
        ctx.lineTo(w * 0.80, h * 0.42);
        ctx.lineTo(w * 0.86, h * 0.32);
        ctx.lineTo(w * 0.86, h * 0.23);
        ctx.closePath();
      };

      ctx.fillStyle = ruby;
      traceLeftEye();
      ctx.fill();
      traceRightEye();
      ctx.fill();

      ctx.strokeStyle = darkLine;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      traceLeftEye();
      ctx.stroke();
      traceRightEye();
      ctx.stroke();

      // Classic sharp dark Gengar slit pupils tucked toward inner brow
      ctx.fillStyle = '#140822';
      ctx.beginPath();
      ctx.ellipse(w * 0.32, h * 0.35, mode === 'wide' ? 6 : 8, mode === 'wide' ? 12 : 13, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.68, h * 0.35, mode === 'wide' ? 6 : 8, mode === 'wide' ? 12 : 13, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wide authentic curved Gengar crescent grin
    const open = mode === 'wide';
    const topPts: Array<[number, number]> = [
      [0.06, 0.48],
      [0.20, 0.57],
      [0.35, 0.625],
      [0.50, 0.645],
      [0.65, 0.625],
      [0.80, 0.57],
      [0.94, 0.48],
    ];
    const botPts: Array<[number, number]> = open
      ? [
          [0.94, 0.48],
          [0.82, 0.74],
          [0.67, 0.875],
          [0.50, 0.925],
          [0.33, 0.875],
          [0.18, 0.74],
          [0.06, 0.48],
        ]
      : [
          [0.94, 0.48],
          [0.82, 0.695],
          [0.67, 0.805],
          [0.50, 0.84],
          [0.33, 0.805],
          [0.18, 0.695],
          [0.06, 0.48],
        ];

    const traceGrin = () => {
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

    ctx.fillStyle = whiteTeeth;
    traceGrin();
    ctx.fill();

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
      ctx.strokeStyle = darkLine;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.60);
      ctx.lineTo(w * 0.32, h * 0.71);
      ctx.lineTo(w * 0.50, h * 0.745);
      ctx.lineTo(w * 0.68, h * 0.71);
      ctx.lineTo(w * 0.86, h * 0.60);
      ctx.stroke();
    }

    ctx.strokeStyle = darkLine;
    ctx.lineWidth = 4.5;
    for (const fx of [0.20, 0.31, 0.42, 0.50, 0.58, 0.69, 0.80]) {
      const curveT = Math.abs(fx - 0.5) * 2;
      const yTop = h * (0.64 - curveT * curveT * 0.13);
      const yBot = h * ((open ? 0.91 : 0.84) - curveT * curveT * 0.23);
      const slant = (fx - 0.5) * 16;
      ctx.beginPath();
      ctx.moveTo(w * fx - slant * 0.4, yTop);
      ctx.lineTo(w * fx + slant * 0.55, yBot);
      ctx.stroke();
    }

    ctx.strokeStyle = darkLine;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    traceGrin();
    ctx.stroke();

    ctx.restore();
  });
}

function createGhostMistTexture(): THREE.Texture {
  return createCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.48);
    g.addColorStop(0, 'rgba(192, 132, 252, 0.85)');
    g.addColorStop(0.5, 'rgba(109, 40, 217, 0.38)');
    g.addColorStop(1, 'rgba(59, 7, 100, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/**
 * Playable ~1.43m seamless organic sculpted Gengar Ghost Pokémon built with a
 * smooth Surface-Nets SDF mesh (zero glued primitive seams!), vertex-baked
 * crease ambient occlusion, velvety grape-plum shading with spectral Fresnel
 * ghost rim-glow, curved face overlay conformed directly onto the sculpted body,
 * and drifting ghostly shadow mist around its feet.
 */
export class CyberMascot {
  public readonly group: THREE.Group;
  public readonly bodyRoot: THREE.Group;

  private readonly scalePivot: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly sculptedMesh: THREE.Mesh;
  private readonly mistSprites: Array<{
    sprite: THREE.Sprite;
    phase: number;
    angle: number;
    radius: number;
    speed: number;
  }> = [];
  private readonly slipstreamFlame: THREE.Mesh;
  private readonly slipstreamMat: THREE.MeshBasicMaterial;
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

    // 1. Seamless organic sculpted Gengar body (Surface Nets SDF + baked AO)
    const sculptedGeo = buildSculptedGengarGeometry();
    const gengarMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#ffffff',
      emissive: '#3e2366',
      emissiveIntensity: 0.48,
      roughness: 0.72,
      metalness: 0.08,
    });
    // Subtle velvety ghostly Fresnel rim sheen so silhouette pops cleanly at night
    gengarMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float gengarFresnel = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.4);
        totalEmissiveRadiance += vec3(0.46, 0.24, 0.78) * gengarFresnel * 0.95;`,
      );
    };

    this.sculptedMesh = new THREE.Mesh(sculptedGeo, gengarMat);
    this.sculptedMesh.name = 'SculptedGengarBody';
    this.scalePivot.add(this.sculptedMesh);

    // 2. Curved Face Overlay (`headGroup.position.y > 1.0` preserved for tests!)
    const headPivotY = 1.06;
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, headPivotY, 0);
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
      emissiveIntensity: 0.88,
      transparent: true,
      depthWrite: false,
      roughness: 0.65,
      metalness: 0.0,
    });

    const conformedFaceGeo = buildConformedFacePlane(headPivotY, 0.76, 0.48);
    const visorScreen = new THREE.Mesh(conformedFaceGeo, this.visorMaterial);
    this.headGroup.add(visorScreen);

    // 3. Soft purple ghostly shadow pool underneath Gengar
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#4c1d95',
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.02;

    // 4. Drifting ghostly shadow-mist wisps billowing around Gengar's lower body
    const mistTex = createGhostMistTexture();
    for (let i = 0; i < 6; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(0, 0.36, 0);
      sprite.scale.set(0.36, 0.36, 1);
      this.scalePivot.add(sprite);
      this.mistSprites.push({
        sprite,
        phase: i / 6,
        angle: (i / 6) * Math.PI * 2,
        radius: 0.34 + (i % 2) * 0.14,
        speed: 0.4 + (i % 3) * 0.08,
      });
    }

    // Rear slipstream wake (hidden until sprinting / dashing / double-jumping)
    const wakeGeo = new THREE.ConeGeometry(0.3, 0.92, 14, 1, true);
    wakeGeo.rotateX(Math.PI / 2);
    wakeGeo.translate(0, 0, -0.46);
    this.slipstreamMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slipstreamFlame = new THREE.Mesh(wakeGeo, this.slipstreamMat);
    this.slipstreamFlame.position.set(0, 0.56, -0.35);
    this.scalePivot.add(this.slipstreamFlame);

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

    // Ground shadow tracks altitude
    const airFactor = clamp(state.y / 4.0, 0, 1);
    this.shadowDisc.position.set(state.x, 0.02, state.z);
    this.shadowDisc.scale.setScalar(1 - airFactor * 0.42);
    this.shadowMat.opacity = 0.48 * (1 - airFactor * 0.7);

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

    // Smooth forward lean along heading & bouncy ghost waddle
    const horizSpeed = Math.hypot(state.vx, state.vz);
    const speedRatio = clamp(horizSpeed / 7.6, 0, 1.6);
    const targetLean = speedRatio * 0.24 + (!state.grounded ? clamp(-state.vy * 0.014, -0.18, 0.22) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-12 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    if (state.grounded && horizSpeed > 0.3) {
      this.stridePhase += safeDt * (7.5 + horizSpeed * 1.15);
      const hop = Math.abs(Math.sin(this.stridePhase)) * 0.075;
      const sway = Math.cos(this.stridePhase) * 0.085;
      this.sculptedMesh.position.y = hop;
      this.sculptedMesh.rotation.z = sway;
      this.headGroup.position.y = 1.06 + hop;
      this.headGroup.rotation.z = sway;
    } else if (!state.grounded) {
      this.sculptedMesh.position.y = 0;
      this.sculptedMesh.rotation.z *= 0.85;
      this.headGroup.position.y = 1.06;
      this.headGroup.rotation.z *= 0.85;
    } else {
      const bob = Math.sin(elapsed * 2.8) * 0.032;
      this.sculptedMesh.position.y = bob;
      this.sculptedMesh.rotation.z = Math.sin(elapsed * 1.4) * 0.03;
      this.headGroup.position.y = 1.06 + bob;
      this.headGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.03;
    }

    // Drifting ghostly shadow-mist sprites swirling softly around feet
    for (const m of this.mistSprites) {
      const cycle = (m.phase + elapsed * m.speed) % 1;
      const a = m.angle + elapsed * 0.75;
      m.sprite.position.set(
        Math.cos(a) * (m.radius + cycle * 0.16),
        0.16 + cycle * 0.56,
        Math.sin(a) * (m.radius + cycle * 0.16) - speedRatio * cycle * 0.3,
      );
      const s = 0.36 + cycle * 0.48;
      m.sprite.scale.set(s, s, 1);
      m.sprite.material.opacity = Math.sin(cycle * Math.PI) * (0.26 + speedRatio * 0.12);
    }

    // Rear slipstream wake flare during dash / double-jump / fast sprint
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const dashing = speedRatio > 1.25;
    if (dashing || doubleBoost || speedRatio > 0.65) {
      const wakeScale = dashing ? 1.85 : doubleBoost ? 1.55 : (speedRatio - 0.55) * 0.85;
      this.slipstreamFlame.scale.set(0.9 + wakeScale * 0.16, 0.9 + wakeScale * 0.16, wakeScale);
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
      state.expression === 'warp' ? 1.4 : nextVisor === 'wide' ? 1.12 : 0.88;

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
