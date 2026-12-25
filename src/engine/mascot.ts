import * as THREE from 'three';
import { createCanvasTexture, disposeObject3D } from './environment';
import {
  buildConformedBodyTube,
  buildConformedFacePlane,
  buildConformedArcTube,
  buildConformedVisorGeometry,
  buildSculptedGengarGeometry,
  estimateGengarNormal,
  marchGengarRadial,
  marchGengarSurfaceZ,
} from './gengarSdf';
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
const HOVER_BASE_Y = 0.44;
const HEAD_PIVOT_Y = 1.06;
const Y_UP = new THREE.Vector3(0, 1, 0);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Draws a Cyber-Gengar face on a transparent canvas conformed directly onto
 * the smooth sculpted SDF head:
 * - Fierce angled neon crimson-magenta cyber-eyes with glowing targeting pupils
 * - Wide ear-to-ear cool-white cyber-tooth grin (with neon pink tongue on jump/dash/warp)
 *
 * Uses only canvas 2D primitives supported by the unit-test mock context.
 */
function createVisorTexture(mode: VisorExpression): THREE.Texture {
  return createCanvasTexture(512, 320, (ctx, w, h) => {
    const crimson = '#ff1a4b';
    const whiteTeeth = '#eef6ff';
    const cyanAccent = '#00f0ff';
    const darkLine = '#130b24';

    ctx.save();

    if (mode === 'blink') {
      ctx.strokeStyle = cyanAccent;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.17, h * 0.25);
      ctx.lineTo(w * 0.42, h * 0.37);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.83, h * 0.25);
      ctx.lineTo(w * 0.58, h * 0.37);
      ctx.stroke();

      ctx.strokeStyle = crimson;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.25);
      ctx.lineTo(w * 0.41, h * 0.365);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.82, h * 0.25);
      ctx.lineTo(w * 0.59, h * 0.365);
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

      const eyeGrad = ctx.createLinearGradient(0, h * 0.16, 0, h * 0.46);
      eyeGrad.addColorStop(0, '#ff175c');
      eyeGrad.addColorStop(0.55, crimson);
      eyeGrad.addColorStop(1, '#ff6a88');
      ctx.fillStyle = eyeGrad;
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

      // Cybernetic iris reticle rings + sharp slit pupils
      const pupilRx = mode === 'wide' ? 6 : 8;
      const pupilRy = mode === 'wide' ? 12 : 14;
      for (const [px, tilt] of [
        [0.32, -0.08],
        [0.68, 0.08],
      ] as const) {
        ctx.strokeStyle = cyanAccent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(w * px, h * 0.35, pupilRx + 7, pupilRy + 4, tilt, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#0d061a';
        ctx.beginPath();
        ctx.ellipse(w * px, h * 0.35, pupilRx, pupilRy, tilt, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#7efcff';
        ctx.beginPath();
        ctx.ellipse(w * (px - 0.008), h * 0.325, 2.5, 4, tilt, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Wide authentic curved Gengar crescent grin with crisp cyber-tooth sheen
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

    const teethGrad = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.9);
    teethGrad.addColorStop(0, whiteTeeth);
    teethGrad.addColorStop(0.82, '#dfefff');
    teethGrad.addColorStop(1, '#bfe9ff');
    ctx.fillStyle = teethGrad;
    traceGrin();
    ctx.fill();

    if (open) {
      ctx.fillStyle = '#ff2e88';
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

    ctx.strokeStyle = cyanAccent;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.65;
    traceGrin();
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = darkLine;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    traceGrin();
    ctx.stroke();

    ctx.restore();
  });
}

/**
 * Translucent cyan AR mono-visor lens texture with subtle horizontal scanlines
 * and minimalist HUD corner ticks so Gengar's eyes blaze clearly through it.
 */
function createArLensTexture(): THREE.Texture {
  return createCanvasTexture(512, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(0, 240, 255, 0.30)');
    grad.addColorStop(0.5, 'rgba(18, 12, 46, 0.12)');
    grad.addColorStop(1, 'rgba(255, 46, 136, 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fine scanlines
    ctx.fillStyle = 'rgba(0, 240, 255, 0.10)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }

    // Diagonal glass sheen streak
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(w * 0.22, 0);
    ctx.lineTo(w * 0.30, 0);
    ctx.lineTo(w * 0.19, h);
    ctx.lineTo(w * 0.11, h);
    ctx.closePath();
    ctx.fill();

    // Minimalist HUD side corner brackets
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.26);
    ctx.lineTo(w * 0.08, h * 0.18);
    ctx.lineTo(w * 0.15, h * 0.18);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 46, 136, 0.85)';
    ctx.beginPath();
    ctx.moveTo(w * 0.96, h * 0.26);
    ctx.lineTo(w * 0.92, h * 0.18);
    ctx.lineTo(w * 0.85, h * 0.18);
    ctx.stroke();

    // Thin top/bottom rim highlights
    ctx.fillStyle = 'rgba(0, 240, 255, 0.55)';
    ctx.fillRect(0, 0, w, 4);
    ctx.fillStyle = 'rgba(255, 46, 136, 0.45)';
    ctx.fillRect(0, h - 4, w, 4);
  });
}

function createGhostMistTexture(): THREE.Texture {
  return createCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.48);
    g.addColorStop(0, 'rgba(56, 232, 255, 0.72)');
    g.addColorStop(0.45, 'rgba(139, 92, 246, 0.45)');
    g.addColorStop(1, 'rgba(59, 7, 100, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/**
 * Playable ~1.43m floating Cyberpunk Gengar built with a seamless Surface-Nets
 * SDF chassis, animated cyber-circuit & dual-tone cyan/magenta Fresnel shader,
 * translucent AR mono-visor with temple arms, ear & wrist cyber-cuffs,
 * comms micro-antenna, rear anti-grav twin thruster pack with live plasma cones,
 * and a rotating under-foot holographic levitation ring amidst ghostly mist.
 */
export class CyberMascot {
  public readonly group: THREE.Group;
  public readonly bodyRoot: THREE.Group;

  private readonly scalePivot: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly cyberRigGroup: THREE.Group;
  private readonly sculptedMesh: THREE.Mesh;
  private readonly cyberUniforms = {
    uCyberTime: { value: 0 },
    uCyberSurge: { value: 0 },
  };
  private readonly thrusterFlames: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly holoRingOuter: THREE.Mesh;
  private readonly holoRingOuterMat: THREE.MeshBasicMaterial;
  private readonly holoRingInner: THREE.Mesh;
  private readonly holoRingInnerMat: THREE.MeshBasicMaterial;
  private readonly antennaTipMat: THREE.MeshBasicMaterial;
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

    // Shared cyberware palette materials (unique per role for clean disposal)
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: '#1e2036',
      metalness: 0.78,
      roughness: 0.28,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#141526',
      metalness: 0.68,
      roughness: 0.34,
    });
    const neonCyanMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
    const neonMagentaMat = new THREE.MeshBasicMaterial({ color: '#ff2e88' });
    this.antennaTipMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });

    // 1. Seamless organic sculpted Gengar body upgraded into cyber-synth carbon shell
    const sculptedGeo = buildSculptedGengarGeometry();
    const gengarMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#cab8ff',
      emissive: '#2d1b58',
      emissiveIntensity: 0.42,
      roughness: 0.44,
      metalness: 0.32,
    });
    gengarMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCyberTime = this.cyberUniforms.uCyberTime;
      shader.uniforms.uCyberSurge = this.cyberUniforms.uCyberSurge;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vCyberLocalPos;
          varying vec3 vCyberLocalNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vCyberLocalPos = position;
          vCyberLocalNormal = normalize(normal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uCyberTime;
          uniform float uCyberSurge;
          varying vec3 vCyberLocalPos;
          varying vec3 vCyberLocalNormal;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Subtle synthetic carbon-weave micro-grid across cyber-Gengar chassis
          float wx = sin(vCyberLocalPos.x * 78.0 + vCyberLocalPos.y * 44.0);
          float wz = sin(vCyberLocalPos.z * 78.0 - vCyberLocalPos.y * 44.0);
          float weave = 0.94 + 0.06 * smoothstep(0.15, 0.85, abs(wx * wz));
          diffuseColor.rgb *= weave;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 nV = normalize(normal);
          vec3 vV = normalize(vViewPosition);
          float cyberFresnel = pow(max(1.0 - abs(dot(nV, vV)), 0.0), 2.15);
          // Dual-tone cyberpunk rim: electric cyan on right edge, hot magenta on left edge
          float sideSplit = smoothstep(-0.35, 0.35, nV.x);
          vec3 rimCol = mix(vec3(1.0, 0.14, 0.56), vec3(0.0, 0.94, 1.0), sideSplit);
          totalEmissiveRadiance += rimCol * cyberFresnel * (0.92 + uCyberSurge * 0.65);

          float ax = abs(vCyberLocalPos.x);
          float py = vCyberLocalPos.y;
          float pz = vCyberLocalPos.z;

          // Symmetrical glowing cyan cyberware panel seams along cheeks, flanks & forearms
          float cheekSeam = exp(-pow((py - (0.64 - (ax - 0.25) * 0.35)) / 0.011, 2.0))
            * smoothstep(0.18, 0.24, ax) * (1.0 - smoothstep(0.46, 0.52, ax))
            * smoothstep(0.05, 0.22, pz);
          float flankSeam = exp(-pow((ax - (0.37 + (py - 0.55) * 0.12)) / 0.010, 2.0))
            * smoothstep(0.24, 0.34, py) * (1.0 - smoothstep(0.84, 0.92, py))
            * (1.0 - smoothstep(-0.08, 0.18, pz));
          float armGlow = exp(-pow((ax - 0.52) / 0.010, 2.0)) * smoothstep(0.42, 0.50, py) * (1.0 - smoothstep(0.68, 0.74, py));
          float cyanSeams = clamp(cheekSeam + flankSeam * 0.85 + armGlow, 0.0, 1.0);

          // Hot magenta energy veins pulsing up ear tips, crown tufts, dorsal spikes & tail tip
          float pulse = 0.78 + 0.22 * sin(uCyberTime * 3.8 - py * 5.0);
          float earTip = smoothstep(1.16, 1.36, py) * smoothstep(0.32, 0.48, ax);
          float crownTip = smoothstep(1.18, 1.33, py) * (1.0 - smoothstep(0.16, 0.26, ax));
          float spineGlow = exp(-pow(ax / 0.032, 2.0)) * smoothstep(-0.18, -0.34, pz) * smoothstep(0.46, 0.62, py);
          float tailTip = smoothstep(-0.50, -0.72, pz) * (1.0 - smoothstep(0.48, 0.62, py));
          float magentaVeins = clamp(earTip * 0.95 + crownTip * 0.72 + spineGlow * 0.9 + tailTip * 0.85, 0.0, 1.0) * pulse;

          // Subtle vertical cyber-scan sweep
          float scanBand = exp(-pow((fract(py * 0.72 - uCyberTime * 0.36) - 0.5) / 0.035, 2.0)) * 0.16;

          totalEmissiveRadiance += vec3(0.0, 0.94, 1.0) * (cyanSeams * (1.15 + uCyberSurge * 0.5) + scanBand);
          totalEmissiveRadiance += vec3(1.0, 0.18, 0.55) * magentaVeins * (1.05 + uCyberSurge * 0.55);`,
        );
    };

    this.sculptedMesh = new THREE.Mesh(sculptedGeo, gengarMat);
    this.sculptedMesh.name = 'SculptedGengarBody';
    this.sculptedMesh.position.y = HOVER_BASE_Y;
    this.scalePivot.add(this.sculptedMesh);

    // 2. Head Group: Face Overlay + Conformed AR Cyber-Visor (`headGroup.position.y > 1.0` preserved!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, HEAD_PIVOT_Y + HOVER_BASE_Y, 0);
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
      emissiveIntensity: 0.94,
      transparent: true,
      depthWrite: false,
      roughness: 0.5,
      metalness: 0.05,
    });

    const conformedFaceGeo = buildConformedFacePlane(HEAD_PIVOT_Y, 0.76, 0.48);
    const visorScreen = new THREE.Mesh(conformedFaceGeo, this.visorMaterial);
    this.headGroup.add(visorScreen);

    // Sleek rimless translucent AR mono-visor curving over Gengar's fierce cyber-eyes
    const arLensTex = createArLensTexture();
    const arGlassMat = new THREE.MeshStandardMaterial({
      map: arLensTex,
      emissive: '#00f0ff',
      emissiveMap: arLensTex,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.56,
      roughness: 0.14,
      metalness: 0.35,
      depthWrite: false,
    });
    const arVisorGeo = buildConformedVisorGeometry(HEAD_PIVOT_Y, 0.84, 0.835, 0.168, 0.036);
    const arVisorMesh = new THREE.Mesh(arVisorGeo, arGlassMat);
    arVisorMesh.name = 'CyberArVisorLens';
    this.headGroup.add(arVisorMesh);

    // Top cyan neon brow rail + bottom slim obsidian bridge rail + side temple arms
    const topRailPts: Array<{ angle: number; y: number; offset: number }> = [];
    const botRailPts: Array<{ angle: number; y: number; offset: number }> = [];
    for (let i = -8; i <= 8; i += 1) {
      const u = i / 8;
      const angle = u * 0.85;
      const slant = (1 - u * u) * -0.018;
      const halfH = 0.084 * (1 - Math.pow(Math.abs(u), 2.4) * 0.36);
      const off = 0.044 + (1 - Math.abs(u) * 0.25) * 0.008;
      topRailPts.push({ angle, y: 0.835 + slant + halfH, offset: off });
      botRailPts.push({ angle, y: 0.835 + slant - halfH, offset: off });
    }
    const topRail = new THREE.Mesh(
      buildConformedArcTube(HEAD_PIVOT_Y, topRailPts, 0.011, 28),
      neonCyanMat,
    );
    const botRail = new THREE.Mesh(
      buildConformedArcTube(HEAD_PIVOT_Y, botRailPts, 0.008, 28),
      titaniumMat,
    );
    this.headGroup.add(topRail, botRail);

    // Neural-link temple arms wrapping from visor corners back toward both ears
    for (const side of [-1, 1] as const) {
      const templeArm = new THREE.Mesh(
        buildConformedArcTube(
          HEAD_PIVOT_Y,
          [
            { angle: side * 0.83, y: 0.835, offset: 0.036 },
            { angle: side * 1.12, y: 0.865, offset: 0.026 },
            { angle: side * 1.44, y: 0.895, offset: 0.022 },
          ],
          0.017,
          14,
        ),
        darkArmorMat,
      );
      const templeNode = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.052, 0.068),
        side === 1 ? neonCyanMat : neonMagentaMat,
      );
      const [tnx, tny, tnz] = marchGengarRadial(side * 0.96, 0.852);
      const [nnx, nny, nnz] = estimateGengarNormal(tnx, tny, tnz);
      templeNode.position.set(
        tnx + nnx * 0.034,
        tny - HEAD_PIVOT_Y + nny * 0.034,
        tnz + nnz * 0.034,
      );
      templeNode.rotation.y = side * 0.96 - Math.PI / 2;
      this.headGroup.add(templeArm, templeNode);
    }

    // 3. Synchronized cyber-hardware rig (ears, wrists, anti-grav back pack & harness)
    this.cyberRigGroup = new THREE.Group();
    this.cyberRigGroup.name = 'CyberHardwareRig';
    this.cyberRigGroup.position.y = HOVER_BASE_Y;
    this.scalePivot.add(this.cyberRigGroup);

    // 3a. Twin Ear Cyber-Cuffs + Left-Ear Swept Comms Micro-Antenna (kept <= 1.38m local)
    const earDirR = new THREE.Vector3(0.32, 0.44, -0.07).normalize();
    for (const side of [-1, 1] as const) {
      const cuffGroup = new THREE.Group();
      const earDir = new THREE.Vector3(earDirR.x * side, earDirR.y, earDirR.z).normalize();
      cuffGroup.position.set(side * 0.456, 1.21, -0.063);
      cuffGroup.quaternion.setFromUnitVectors(Y_UP, earDir);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.104, 0.052, 16),
        titaniumMat,
      );
      const glowRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.098, 0.011, 8, 24),
        side === -1 ? neonCyanMat : neonMagentaMat,
      );
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = 0.008;
      cuffGroup.add(band, glowRing);
      this.cyberRigGroup.add(cuffGroup);
    }

    // Sleek backward-swept comms antenna anchored on left ear cuff (max y ~1.36 < 1.42)
    const antennaBase = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.048), darkArmorMat);
    antennaBase.position.set(-0.54, 1.22, -0.09);
    const antennaBlade = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.012, 0.24, 8), titaniumMat);
    antennaBlade.position.set(-0.575, 1.28, -0.19);
    antennaBlade.rotation.x = -0.95;
    antennaBlade.rotation.z = 0.28;
    const antennaTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), this.antennaTipMat);
    antennaTip.position.set(-0.60, 1.345, -0.285);
    this.cyberRigGroup.add(antennaBase, antennaBlade, antennaTip);

    // 3b. Twin Forearm/Wrist Cyber-Cuffs hugging both stubby arms cleanly
    const armDirR = new THREE.Vector3(0.30, -0.19, 0.10).normalize();
    for (const side of [-1, 1] as const) {
      const wristGroup = new THREE.Group();
      const armDir = new THREE.Vector3(armDirR.x * side, armDirR.y, armDirR.z).normalize();
      wristGroup.position.set(side * 0.575, 0.526, 0.085);
      wristGroup.quaternion.setFromUnitVectors(Y_UP, armDir);

      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.112, 0.128, 0.068, 16),
        darkArmorMat,
      );
      const ledBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.124, 0.012, 8, 24),
        neonCyanMat,
      );
      ledBand.rotation.x = Math.PI / 2;
      cuff.add(ledBand);
      wristGroup.add(cuff);
      this.cyberRigGroup.add(wristGroup);
    }

    // 3c. Rear Anti-Grav Cyber-Pack (Twin Angled Thruster Pods + Conformed Harness Yoke)
    for (const side of [-1, 1] as const) {
      const anchorX = side * 0.29;
      const anchorY = 0.62;
      const surfaceZ = marchGengarSurfaceZ(anchorX, anchorY, -0.95, 1, -0.37);

      const pod = new THREE.Group();
      pod.position.set(anchorX, anchorY, surfaceZ - 0.085);
      pod.rotation.x = 0.28;
      pod.rotation.z = side * -0.18;

      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.108, 0.28, 12),
        darkArmorMat,
      );
      const collarRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.10, 0.042, 12),
        titaniumMat,
      );
      collarRing.position.y = 0.08;

      const powerCell = new THREE.Mesh(
        new THREE.BoxGeometry(0.046, 0.14, 0.042),
        neonMagentaMat,
      );
      powerCell.position.set(side * -0.02, 0.01, -0.095);

      const nozzleRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.092, 0.015, 8, 20),
        neonCyanMat,
      );
      nozzleRim.rotation.x = Math.PI / 2;
      nozzleRim.position.y = -0.135;

      const flameMat = new THREE.MeshBasicMaterial({
        color: '#00f0ff',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flameGeo = new THREE.ConeGeometry(0.082, 0.32, 12, 1, true);
      flameGeo.rotateX(Math.PI);
      flameGeo.translate(0, -0.16, 0);
      const flameMesh = new THREE.Mesh(flameGeo, flameMat);
      flameMesh.position.y = -0.135;
      this.thrusterFlames.push({ mesh: flameMesh, mat: flameMat });

      pod.add(casing, collarRing, powerCell, nozzleRim, flameMesh);
      this.cyberRigGroup.add(pod);

      // Conformed shoulder harness strap sweeping outward from each thruster pod toward side torso
      const strap = new THREE.Mesh(
        buildConformedBodyTube(
          [
            { angle: side * 2.52, y: 0.68, offset: 0.026 },
            { angle: side * 2.08, y: 0.72, offset: 0.022 },
            { angle: side * 1.66, y: 0.74, offset: 0.02 },
            { angle: side * 1.38, y: 0.78, offset: 0.02 },
          ],
          0.022,
          18,
        ),
        titaniumMat,
      );
      const strapGlow = new THREE.Mesh(
        buildConformedBodyTube(
          [
            { angle: side * 2.50, y: 0.685, offset: 0.044 },
            { angle: side * 2.08, y: 0.725, offset: 0.04 },
            { angle: side * 1.72, y: 0.745, offset: 0.036 },
          ],
          0.008,
          14,
        ),
        neonCyanMat,
      );
      this.cyberRigGroup.add(strap, strapGlow);
    }

    // Glowing curved spine energy brace connecting the left & right anti-grav pods
    const spineBridge = new THREE.Mesh(
      buildConformedBodyTube(
        [
          { angle: -2.45, y: 0.63, offset: 0.085 },
          { angle: -2.80, y: 0.66, offset: 0.125 },
          { angle: Math.PI, y: 0.67, offset: 0.145 },
          { angle: 2.80, y: 0.66, offset: 0.125 },
          { angle: 2.45, y: 0.63, offset: 0.085 },
        ],
        0.015,
        20,
      ),
      neonCyanMat,
    );
    this.cyberRigGroup.add(spineBridge);

    // 4. Soft purple-indigo ground shadow pool + rotating Anti-Grav Holo-Rings beneath Gengar
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#2e1065',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.64, 32), this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.02;

    this.holoRingOuterMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outerRingGeo = new THREE.RingGeometry(0.46, 0.51, 36, 1, 0, Math.PI * 1.45);
    outerRingGeo.rotateX(-Math.PI / 2);
    this.holoRingOuter = new THREE.Mesh(outerRingGeo, this.holoRingOuterMat);
    this.holoRingOuter.position.y = 0.038;

    this.holoRingInnerMat = new THREE.MeshBasicMaterial({
      color: '#ff2e88',
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerRingGeo = new THREE.RingGeometry(0.28, 0.32, 32, 1, 0, Math.PI * 1.65);
    innerRingGeo.rotateX(-Math.PI / 2);
    this.holoRingInner = new THREE.Mesh(innerRingGeo, this.holoRingInnerMat);
    this.holoRingInner.position.y = 0.044;

    // 5. Drifting ghostly cyber-mist wisps swirling directly beneath floating feet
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
      sprite.position.set(0, 0.25, 0);
      sprite.scale.set(0.36, 0.36, 1);
      this.group.add(sprite);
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
      color: '#00f0ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slipstreamFlame = new THREE.Mesh(wakeGeo, this.slipstreamMat);
    this.slipstreamFlame.position.set(0, 0.56 + HOVER_BASE_Y, -0.35);
    this.scalePivot.add(this.slipstreamFlame);

    // Pre-allocate pooled floor shockwave rings
    const ringGeo = new THREE.RingGeometry(0.28, 0.44, 32);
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

    this.group.add(
      this.shadowDisc,
      this.holoRingOuter,
      this.holoRingInner,
      this.bodyRoot,
      this.ringGroup,
    );
  }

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

    // Ground shadow & anti-grav holo-rings track altitude & hover bob
    const floatBob = Math.sin(elapsed * 2.5) * 0.11;
    const floatY = HOVER_BASE_Y + floatBob;
    const totalAltitude = state.y + floatY;
    const airFactor = clamp(totalAltitude / 4.2, 0, 1);

    const horizSpeed = Math.hypot(state.vx, state.vz);
    const speedRatio = clamp(horizSpeed / 7.6, 0, 1.6);
    const doubleBoost = !state.grounded && state.jumpCount >= 2;
    const dashing = speedRatio > 1.25;
    const surge = dashing || state.expression === 'warp' ? 1.0 : doubleBoost ? 0.75 : speedRatio * 0.35;

    this.cyberUniforms.uCyberTime.value = elapsed;
    this.cyberUniforms.uCyberSurge.value = surge;

    this.shadowDisc.position.set(state.x, 0.02, state.z);
    this.shadowDisc.scale.setScalar(0.86 - airFactor * 0.34);
    this.shadowMat.opacity = 0.48 * (1 - airFactor * 0.65);

    this.holoRingOuter.position.set(state.x, 0.038, state.z);
    this.holoRingOuter.rotation.y = elapsed * (1.2 + speedRatio * 1.4);
    this.holoRingOuter.scale.setScalar(0.95 + Math.sin(elapsed * 3.0) * 0.04 - airFactor * 0.28);
    this.holoRingOuterMat.opacity = (0.68 + surge * 0.24) * (1 - airFactor * 0.62);

    this.holoRingInner.position.set(state.x, 0.044, state.z);
    this.holoRingInner.rotation.y = -elapsed * (1.9 + speedRatio * 1.8);
    this.holoRingInner.scale.setScalar(0.95 - airFactor * 0.26);
    this.holoRingInnerMat.opacity = (0.62 + surge * 0.28) * (1 - airFactor * 0.62);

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

    // Weightless forward cyber-hover lean
    const targetLean = speedRatio * 0.30 + (!state.grounded ? clamp(-state.vy * 0.014, -0.18, 0.24) : 0);
    const leanLerp = safeDt > 0 ? 1 - Math.exp(-10 * safeDt) : 1;
    this.bodyRoot.rotation.x += (targetLean - this.bodyRoot.rotation.x) * leanLerp;

    const sway = Math.sin(elapsed * 1.55) * (0.045 + speedRatio * 0.035);
    this.sculptedMesh.position.y = floatY;
    this.sculptedMesh.rotation.z = sway;
    this.cyberRigGroup.position.y = floatY;
    this.cyberRigGroup.rotation.z = sway;
    this.headGroup.position.y = HEAD_PIVOT_Y + floatY;
    this.headGroup.rotation.z = sway;
    this.slipstreamFlame.position.y = 0.56 + floatY;

    // Flickering twin anti-grav jet thruster cones + antenna beacon pulse
    const flicker = 0.88 + 0.16 * Math.sin(elapsed * 26.0);
    for (const flame of this.thrusterFlames) {
      const lengthScale = (0.85 + surge * 1.15) * flicker;
      flame.mesh.scale.set(0.92 + surge * 0.25, lengthScale, 0.92 + surge * 0.25);
      flame.mat.color.set(dashing || doubleBoost ? '#ff2e88' : '#00f0ff');
      flame.mat.opacity = clamp((0.36 + surge * 0.42) * flicker, 0.2, 0.85);
    }
    this.antennaTipMat.color.set(Math.sin(elapsed * 5.0) > 0.2 ? '#00f0ff' : '#ff2e88');

    // Drifting ghostly cyber-mist swirling directly in the air gap under floating feet
    for (const m of this.mistSprites) {
      const cycle = (m.phase + elapsed * m.speed) % 1;
      const a = m.angle + elapsed * 0.85;
      m.sprite.position.set(
        state.x + Math.cos(a) * (m.radius * 0.85 + cycle * 0.22),
        0.08 + cycle * (HOVER_BASE_Y + 0.16),
        state.z + Math.sin(a) * (m.radius * 0.85 + cycle * 0.22) - speedRatio * cycle * 0.35,
      );
      const s = 0.32 + cycle * 0.42;
      m.sprite.scale.set(s, s, 1);
      m.sprite.material.opacity = Math.sin(cycle * Math.PI) * (0.28 + speedRatio * 0.12);
    }

    // Rear slipstream wake flare during dash / double-jump / fast sprint
    if (dashing || doubleBoost || speedRatio > 0.65) {
      const wakeScale = dashing ? 1.85 : doubleBoost ? 1.55 : (speedRatio - 0.55) * 0.85;
      this.slipstreamFlame.scale.set(0.9 + wakeScale * 0.16, 0.9 + wakeScale * 0.16, wakeScale);
      this.slipstreamMat.color.set(dashing || doubleBoost ? '#ff2e88' : '#00f0ff');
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
      state.expression === 'warp' ? 1.45 : nextVisor === 'wide' ? 1.18 : 0.94;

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
