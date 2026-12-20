import * as THREE from 'three';
import type { CyberBillboardConfig, CyberReelKind } from '../data/portfolio';
import { createCanvasTexture, createHazardStripeTexture } from './environment';

const REEL_TO_INDEX: Record<CyberReelKind, number> = {
  'cyber-tunnel': 0,
  'mecha-hud': 1,
  'neural-matrix': 2,
  'akira-pulse': 3,
  'audio-wave': 4,
};

export const BILLBOARD_VIDEO_CHANNELS: ReadonlyArray<{
  reel: CyberReelKind;
  videoUrl: string;
  label: string;
}> = [
  { reel: 'cyber-tunnel', videoUrl: '/videos/cyber-city-drive.mp4', label: 'HYPERWAY DRIVE' },
  { reel: 'mecha-hud', videoUrl: '/videos/cyber-mecha-optic.mp4', label: 'OPTIC // O-W-O' },
  { reel: 'neural-matrix', videoUrl: '/videos/neural-data-rain.mp4', label: 'NEURAL MATRIX' },
  { reel: 'akira-pulse', videoUrl: '/videos/akira-light-trails.mp4', label: 'AKIRA OVERDRIVE' },
  { reel: 'audio-wave', videoUrl: '/videos/cyber-synth-pulse.mp4', label: 'SYNTH SPECTRUM' },
];

export interface VideoBillboardHandle {
  group: THREE.Group;
  screenMaterial: THREE.ShaderMaterial;
  usingRealVideo(): boolean;
  cycleChannel(): { label: string; videoUrl: string };
  update(elapsed: number): void;
  dispose(): void;
}

const BILLBOARD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BILLBOARD_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uReel;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform sampler2D uVideoTex;
uniform float uUseVideo;
uniform float uAspect;
uniform float uPhase;
uniform float uGlitchBurst;

varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float boxMask(vec2 uv, vec2 lo, vec2 hi, float feather) {
  vec2 a = smoothstep(lo, lo + vec2(feather), uv);
  vec2 b = 1.0 - smoothstep(hi - vec2(feather), hi, uv);
  return a.x * a.y * b.x * b.y;
}

// Reel 0: Infinite receding neon wireframe street/tunnel flythrough
vec3 reelCyberTunnel(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  float horizon = -0.02 + sin(t * 0.65) * 0.04;
  vec3 col = mix(vec3(0.03, 0.01, 0.08), vec3(0.08, 0.02, 0.16), smoothstep(0.0, 1.0, uv.y));

  // Synthwave cyber sun disc sliced with scan bars
  vec2 sunPos = vec2(0.0, horizon + 0.19);
  float sunDist = length(p - sunPos);
  float sun = 1.0 - smoothstep(0.18, 0.20, sunDist);
  float stripe = step(0.18, fract((p.y - sunPos.y) * 26.0 - t * 0.5));
  vec3 sunCol = mix(uSecondary, uPrimary, smoothstep(-0.2, 0.2, p.y - sunPos.y));
  col += sunCol * sun * mix(1.0, stripe, smoothstep(0.0, 0.35, sunPos.y + 0.12 - p.y)) * 1.45;

  // Perspective floor & ceiling grid corridor
  float py = p.y - horizon;
  float depth = 0.22 / max(abs(py), 0.022);
  float gridX = abs(fract(p.x * depth * 1.15 - 0.5) - 0.5);
  float gridZ = abs(fract(depth * 0.65 - t * 1.85) - 0.5);
  float lineX = 1.0 - smoothstep(0.02, 0.08, gridX);
  float lineZ = 1.0 - smoothstep(0.03, 0.09, gridZ);
  float fade = 1.0 - smoothstep(1.2, 8.5, depth);
  float corridor = smoothstep(0.018, 0.06, abs(py));

  vec3 gridCol = py < 0.0 ? uPrimary : uSecondary;
  col += gridCol * max(lineX, lineZ) * fade * corridor * 1.35;

  // Horizon laser beam
  float beam = 1.0 - smoothstep(0.0, 0.022, abs(py));
  col += mix(uPrimary, uSecondary, 0.5) * beam * 1.6;
  return col;
}

// Reel 1: Cybernetic optic / mecha targeting HUD & blinking o w o feed
vec3 reelMechaHud(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  vec3 col = vec3(0.02, 0.02, 0.06);

  // Subtle polar diagnostic grid
  float r = length(p);
  float ang = (r > 0.001) ? atan(p.y, p.x) : 0.0;
  float ring1 = 1.0 - smoothstep(0.004, 0.013, abs(r - 0.28));
  float ring2 = 1.0 - smoothstep(0.004, 0.016, abs(r - 0.39));
  float ticks = step(0.84, fract((ang / 6.28318 + t * 0.18) * 18.0)) * boxMask(vec2(r, 0.5), vec2(0.31, 0.0), vec2(0.36, 1.0), 0.005);
  float sweep = pow(max(0.0, cos(ang - t * 2.2)), 14.0) * (1.0 - smoothstep(0.0, 0.42, r));

  col += uSecondary * (ring1 * 0.9 + ticks * 1.2 + sweep * 0.65);
  col += uPrimary * ring2 * 0.8;

  // Blinking glowing cyber o w o eyes inside the reticle
  float blinkPhase = mod(t * 0.55 + uPhase, 3.0);
  float blink = (blinkPhase > 2.86) ? 0.16 : 1.0;
  vec2 leftEye = (p - vec2(-0.11, 0.04)) * vec2(1.0, 1.0 / max(blink, 0.15));
  vec2 rightEye = (p - vec2(0.11, 0.04)) * vec2(1.0, 1.0 / max(blink, 0.15));
  float eyes = (1.0 - smoothstep(0.042, 0.062, length(leftEye))) + (1.0 - smoothstep(0.042, 0.062, length(rightEye)));
  col += uPrimary * eyes * 1.85;
  col += vec3(1.0, 0.88, 0.94) * eyes * 0.45;

  // Zigzag w mouth
  float mx = p.x;
  float mouthZone = 1.0 - smoothstep(0.065, 0.08, abs(mx));
  float wY = -0.075 + abs(fract(mx * 16.0 + 0.5) - 0.5) * 0.06;
  float mouth = (1.0 - smoothstep(0.006, 0.015, abs(p.y - wY))) * mouthZone;
  col += uPrimary * mouth * 1.7;

  // Side telemetry equalizer bars
  float sideBars = boxMask(uv, vec2(0.04, 0.18), vec2(0.16, 0.82), 0.005)
                 + boxMask(uv, vec2(0.84, 0.18), vec2(0.96, 0.82), 0.005);
  float rowIdx = floor(uv.y * 18.0);
  float barFill = step(0.28, fract(uv.y * 18.0));
  float wave = 0.5 + 0.5 * sin(t * 4.5 + rowIdx * 0.7);
  col += uSecondary * sideBars * barFill * step(wave * 0.12, abs(uv.x - 0.5) * 0.25) * 0.95;
  return col;
}

// Reel 2: Cascading cyber data-rain & glitch blocks
vec3 reelNeuralMatrix(vec2 uv, float t) {
  vec3 col = vec3(0.015, 0.02, 0.05);
  float cols = 38.0;
  float rows = 20.0;
  vec2 cell = vec2(floor(uv.x * cols), floor(uv.y * rows));
  float colSeed = hash12(vec2(cell.x, 7.1));
  float speed = 0.65 + colSeed * 1.45;
  float head = fract(1.0 - (uv.y + t * speed * 0.45 + colSeed));
  float trail = pow(max(0.0, 1.0 - head), 3.4);
  float headBright = 1.0 - smoothstep(0.0, 0.08, head);

  vec2 sub = fract(vec2(uv.x * cols, uv.y * rows));
  float glyph = step(0.18, sub.x) * step(sub.x, 0.82) * step(0.22, sub.y) * step(sub.y, 0.78);
  float flicker = step(0.32, hash12(vec2(cell.x, floor(t * 6.0 + cell.y))));

  vec3 streamCol = mix(uPrimary, uSecondary, step(0.66, colSeed));
  col += streamCol * glyph * trail * flicker * 1.2;
  col += vec3(0.92, 0.98, 1.0) * glyph * headBright * 1.5;

  // Big diagonal cyber hazard stripe flash
  float band = 1.0 - smoothstep(0.05, 0.11, abs(uv.y - 0.5 - sin(t * 1.4) * 0.12));
  float chev = step(0.5, fract((uv.x * 12.0 + uv.y * 2.0) - t * 0.9));
  col += uSecondary * band * chev * 0.25;
  return col;
}

// Reel 3: Overdrive plasma city pulse & expanding shock rings
vec3 reelAkiraPulse(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  float r = length(p);
  float ang = (r > 0.001) ? atan(p.y, p.x) : 0.0;

  float waves = sin(r * 22.0 - t * 5.2) * 0.5 + 0.5;
  float twist = sin(ang * 6.0 + t * 2.6 + r * 6.0) * 0.5 + 0.5;
  float core = 1.0 - smoothstep(0.06, 0.28, r + sin(ang * 8.0 - t * 4.0) * 0.028);
  float shock1 = 1.0 - smoothstep(0.0, 0.04, abs(r - fract(t * 0.55) * 0.95));
  float shock2 = 1.0 - smoothstep(0.0, 0.035, abs(r - fract(t * 0.55 + 0.5) * 0.95));

  vec3 col = mix(vec3(0.04, 0.01, 0.04), uPrimary * 0.55, waves * twist);
  col += mix(uPrimary, uSecondary, twist) * (shock1 + shock2) * 1.25;
  col += mix(uSecondary, vec3(1.0, 0.94, 0.96), 0.5) * core * 1.45;
  return col;
}

// Reel 4: Cyberwave audio spectrum & dual neon ribbons
vec3 reelAudioWave(vec2 uv, float t) {
  vec3 col = vec3(0.02, 0.015, 0.06);

  // Equalizer columns
  float barCount = 26.0;
  float bx = floor(uv.x * barCount);
  float bxFrac = fract(uv.x * barCount);
  float amp = 0.14 + 0.34 * abs(sin(t * 3.8 + bx * 0.58)) * (0.55 + 0.45 * cos(t * 1.7 + bx * 0.24));
  float barGap = step(0.16, bxFrac) * step(bxFrac, 0.84);
  float barBody = step(uv.y, amp + 0.08) * step(0.08, uv.y) * barGap;
  float seg = step(0.24, fract(uv.y * 28.0));
  vec3 barCol = mix(uPrimary, uSecondary, smoothstep(0.08, 0.52, uv.y));
  col += barCol * barBody * seg * 1.3;

  // Dual glowing Lissajous waveform ribbons
  float w1 = 0.68 + sin(uv.x * 16.0 - t * 4.4) * 0.10 + cos(uv.x * 7.0 + t * 2.1) * 0.05;
  float w2 = 0.68 + sin(uv.x * 13.0 + t * 3.6 + 1.2) * 0.09 - cos(uv.x * 9.0 - t * 2.8) * 0.04;
  float l1 = 1.0 - smoothstep(0.0, 0.024, abs(uv.y - w1));
  float l2 = 1.0 - smoothstep(0.0, 0.024, abs(uv.y - w2));
  col += uSecondary * l1 * 1.55;
  col += uPrimary * l2 * 1.35;
  return col;
}

vec3 sampleProcedural(vec2 uv, float t) {
  if (uReel < 0.5) return reelCyberTunnel(uv, t);
  if (uReel < 1.5) return reelMechaHud(uv, t);
  if (uReel < 2.5) return reelNeuralMatrix(uv, t);
  if (uReel < 3.5) return reelAkiraPulse(uv, t);
  return reelAudioWave(uv, t);
}

void main() {
  float t = uTime + uPhase * 7.0;

  // Periodic horizontal VHS tracking tear glitch + click-to-hack burst
  float glitchWindow = max(
    step(0.965, sin(t * 1.35 + uPhase * 3.1) * 0.5 + 0.5),
    clamp(uGlitchBurst, 0.0, 1.0)
  );
  float bandNoise = hash12(vec2(floor(vUv.y * 24.0), floor(t * 14.0)));
  float tear = (bandNoise - 0.5) * (0.026 + uGlitchBurst * 0.065) * glitchWindow;
  vec2 gUv = vec2(fract(vUv.x + tear), vUv.y);

  // Subtle RGB chromatic split on edges and during glitch bursts
  float split = 0.0016 + glitchWindow * (0.0065 + uGlitchBurst * 0.018);
  vec3 col;
  if (uUseVideo > 0.5) {
    float r = texture2D(uVideoTex, clamp(gUv + vec2(split, 0.0), 0.0, 1.0)).r;
    float g = texture2D(uVideoTex, clamp(gUv, 0.0, 1.0)).g;
    float b = texture2D(uVideoTex, clamp(gUv - vec2(split, 0.0), 0.0, 1.0)).b;
    col = vec3(r, g, b) * 1.05;
  } else {
    float r = sampleProcedural(gUv + vec2(split, 0.0), t).r;
    float g = sampleProcedural(gUv, t).g;
    float b = sampleProcedural(gUv - vec2(split, 0.0), t).b;
    col = vec3(r, g, b);
  }

  // Rolling LED refresh bar & dot-matrix screen scanlines
  float scanline = 0.89 + 0.11 * sin(vUv.y * 260.0);
  float refresh = 1.0 + 0.14 * (1.0 - smoothstep(0.0, 0.08, abs(vUv.y - fract(t * 0.24))));
  col *= scanline * refresh;
  col += vec3(0.18, 0.28, 0.34) * bandNoise * uGlitchBurst * 0.5;

  // Restrained inner LED border frame + LIVE indicator pip
  float frameOuter = 1.0 - boxMask(vUv, vec2(0.02, 0.032), vec2(0.98, 0.968), 0.004);
  col += mix(uPrimary, uSecondary, 0.35) * frameOuter * 0.42;

  float liveBlink = step(0.35, fract(t * 0.9));
  float pip = 1.0 - smoothstep(0.018, 0.028, length((vUv - vec2(0.07, 0.895)) * vec2(uAspect, 1.0)));
  col += vec3(1.0, 0.18, 0.32) * pip * mix(0.35, 1.65, liveBlink);

  // Subtle corner vignette so center reels pop against obsidian night sky
  float vig = 1.0 - smoothstep(0.45, 0.92, length(vUv - 0.5) * 1.25);
  col *= (0.72 + 0.28 * vig);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createCyberReelShaderMaterial(
  reel: CyberReelKind,
  accentHex: THREE.ColorRepresentation,
  secondaryHex: THREE.ColorRepresentation,
  aspect: number,
  phase = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReel: { value: REEL_TO_INDEX[reel] },
      uPrimary: { value: new THREE.Color(accentHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uVideoTex: { value: null },
      uUseVideo: { value: 0 },
      uAspect: { value: Math.max(0.5, aspect) },
      uPhase: { value: phase },
      uGlitchBurst: { value: 0 },
    },
    vertexShader: BILLBOARD_VERTEX,
    fragmentShader: BILLBOARD_FRAGMENT,
    toneMapped: false,
  });
}

function createBillboardHeaderTexture(
  title: string,
  subtitle: string,
  accent: string,
): THREE.Texture {
  return createCanvasTexture(
    768,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#070a14';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 14, h);
      ctx.fillRect(w - 14, 0, 14, h);
      ctx.fillRect(0, h - 5, w, 5);

      ctx.fillStyle = '#f4f6ff';
      ctx.font = '700 42px "Space Grotesk", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 34, 50, w - 180);

      ctx.fillStyle = accent;
      ctx.font = '600 22px "JetBrains Mono", monospace';
      ctx.fillText(subtitle, 36, 94, w - 180);

      // Live badge box
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 3;
      ctx.strokeRect(w - 138, 34, 104, 48);
      ctx.fillStyle = '#ff2a55';
      ctx.beginPath();
      ctx.arc(w - 114, 58, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd6e2';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText('LIVE', w - 98, 59);
    },
  );
}

/**
 * Builds a physical towering cyberpunk LED video billboard with steel truss legs,
 * hazard-trimmed bezel, header plaque, animated procedural GLSL video reel, and
 * optional local `<video>` `THREE.VideoTexture` playback with automatic fallback.
 */
export function createVideoBillboard(
  config: CyberBillboardConfig,
  phase = 0,
): VideoBillboardHandle {
  const group = new THREE.Group();
  group.name = `VideoBillboard_${config.id}`;
  group.position.set(config.position[0], config.position[1], config.position[2]);
  group.rotation.y = config.rotationY;

  const { width, height, screenCenterY, accent, secondary } = config;
  const frameDepth = 0.72;
  const bezelPad = 0.36;

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#0d111d',
    roughness: 0.45,
    metalness: 0.78,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.2,
  });
  const secNeonMat = new THREE.MeshStandardMaterial({
    color: secondary,
    emissive: secondary,
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Heavy twin support pylons grounded cleanly at y = 0
  const mastHeight = Math.max(2, screenCenterY - height * 0.5 + 0.35);
  const mastSpan = Math.max(2.2, width * 0.34);
  const mastGeo = new THREE.BoxGeometry(0.55, mastHeight, 0.55);
  const basePlateGeo = new THREE.BoxGeometry(1.15, 0.38, 1.15);

  for (const sx of [-1, 1] as const) {
    const mast = new THREE.Mesh(mastGeo, steelMat);
    mast.position.set(sx * mastSpan, mastHeight * 0.5, -frameDepth * 0.35);
    group.add(mast);

    const base = new THREE.Mesh(basePlateGeo, steelMat);
    base.position.set(sx * mastSpan, 0.19, -frameDepth * 0.35);
    group.add(base);

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, mastHeight * 0.85, 0.08),
      neonMat,
    );
    rail.position.set(sx * mastSpan, mastHeight * 0.45, -frameDepth * 0.35 + 0.3);
    group.add(rail);
  }

  // Cross-brace girder behind screen
  const brace = new THREE.Mesh(
    new THREE.BoxGeometry(mastSpan * 2 + 0.8, 0.34, 0.34),
    steelMat,
  );
  brace.position.set(0, mastHeight * 0.62, -frameDepth * 0.35);
  group.add(brace);

  // Armored housing box & hazard bottom trim
  const casing = new THREE.Mesh(
    new THREE.BoxGeometry(width + bezelPad * 2, height + bezelPad * 2, frameDepth),
    steelMat,
  );
  casing.position.set(0, screenCenterY, -frameDepth * 0.5);
  group.add(casing);

  const hazardTex = createHazardStripeTexture(accent, 8, 1);
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.48,
    metalness: 0.35,
  });
  const bottomTrim = new THREE.Mesh(
    new THREE.BoxGeometry(width + bezelPad * 2 + 0.1, 0.34, 0.84),
    hazardMat,
  );
  bottomTrim.position.set(0, screenCenterY - height * 0.5 - bezelPad - 0.12, -0.25);
  group.add(bottomTrim);

  // Glowing corner brackets
  const bracketGeoH = new THREE.BoxGeometry(1.15, 0.14, 0.14);
  const bracketGeoV = new THREE.BoxGeometry(0.14, 1.15, 0.14);
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const bx = sx * (width * 0.5 + bezelPad + 0.04);
      const by = screenCenterY + sy * (height * 0.5 + bezelPad + 0.04);
      const bh = new THREE.Mesh(bracketGeoH, sy > 0 ? neonMat : secNeonMat);
      bh.position.set(bx - sx * 0.5, by, 0.08);
      const bv = new THREE.Mesh(bracketGeoV, sy > 0 ? neonMat : secNeonMat);
      bv.position.set(bx, by - sy * 0.5, 0.08);
      group.add(bh, bv);
    }
  }

  // Title header plaque above screen
  const headerTex = createBillboardHeaderTexture(config.title, config.subtitle, accent);
  const headerHeight = Math.max(0.85, height * 0.18);
  const headerMat = new THREE.MeshBasicMaterial({ map: headerTex });
  const headerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width + bezelPad * 1.4, headerHeight),
    headerMat,
  );
  headerMesh.position.set(
    0,
    screenCenterY + height * 0.5 + bezelPad + headerHeight * 0.55 + 0.12,
    0.06,
  );
  group.add(headerMesh);

  // Main playing video screen (procedural GLSL reel by default, optional local <video> override)
  const screenMaterial = createCyberReelShaderMaterial(
    config.reel,
    accent,
    secondary,
    width / Math.max(0.5, height),
    phase,
  );
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), screenMaterial);
  screenMesh.position.set(0, screenCenterY, 0.04);
  screenMesh.userData.interactKind = 'billboard';
  screenMesh.userData.billboardId = config.id;
  group.add(screenMesh);

  // Optional hybrid VideoTexture loader (never blocks or throws when unavailable)
  let videoEl: HTMLVideoElement | null = null;
  let videoTex: THREE.VideoTexture | null = null;
  let cleanupVideoListeners: (() => void) | null = null;
  let realVideoReady = false;
  let glitchBurst = 0;
  let lastElapsed = 0;
  let channelIndex = Math.max(
    0,
    BILLBOARD_VIDEO_CHANNELS.findIndex(
      (ch) => ch.videoUrl === config.videoUrl || ch.reel === config.reel,
    ),
  );
  let disposed = false;

  const attachVideoSource = (url: string) => {
    cleanupVideoListeners?.();
    cleanupVideoListeners = null;
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
      videoEl = null;
    }
    if (videoTex) {
      screenMaterial.uniforms.uVideoTex.value = null;
      screenMaterial.uniforms.uUseVideo.value = 0;
      videoTex.dispose();
      videoTex = null;
    }
    realVideoReady = false;

    if (!url || typeof document === 'undefined') {
      return;
    }
    try {
      const el = document.createElement('video');
      el.src = url;
      el.muted = true;
      el.defaultMuted = true;
      el.loop = true;
      el.playsInline = true;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.setAttribute('muted', '');
      el.setAttribute('playsinline', '');

      const tex = new THREE.VideoTexture(el);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;

      const onReady = () => {
        if (disposed || videoEl !== el || el.videoWidth <= 0) {
          return;
        }
        realVideoReady = true;
        screenMaterial.uniforms.uVideoTex.value = tex;
        screenMaterial.uniforms.uUseVideo.value = 1.0;
      };
      const onError = () => {
        if (disposed || videoEl !== el) {
          return;
        }
        realVideoReady = false;
        screenMaterial.uniforms.uVideoTex.value = null;
        screenMaterial.uniforms.uUseVideo.value = 0.0;
      };

      el.addEventListener('loadeddata', onReady);
      el.addEventListener('playing', onReady);
      el.addEventListener('error', onError);
      if (el.readyState >= 2) {
        onReady();
      }
      cleanupVideoListeners = () => {
        el.removeEventListener('loadeddata', onReady);
        el.removeEventListener('playing', onReady);
        el.removeEventListener('error', onError);
      };

      videoEl = el;
      videoTex = tex;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked or missing local file — procedural reel remains active.
        });
      }
    } catch {
      videoEl = null;
      videoTex = null;
    }
  };

  if (config.videoUrl) {
    attachVideoSource(config.videoUrl);
  }

  return {
    group,
    screenMaterial,
    usingRealVideo(): boolean {
      return realVideoReady;
    },
    cycleChannel(): { label: string; videoUrl: string } {
      channelIndex = (channelIndex + 1) % BILLBOARD_VIDEO_CHANNELS.length;
      const next = BILLBOARD_VIDEO_CHANNELS[channelIndex];
      screenMaterial.uniforms.uReel.value = REEL_TO_INDEX[next.reel];
      glitchBurst = 1.0;
      screenMaterial.uniforms.uGlitchBurst.value = glitchBurst;
      attachVideoSource(next.videoUrl);
      return { label: next.label, videoUrl: next.videoUrl };
    },
    update(elapsed: number): void {
      if (disposed) {
        return;
      }
      const dt = Math.min(0.1, Math.max(0, elapsed - lastElapsed));
      lastElapsed = elapsed;
      if (glitchBurst > 0) {
        glitchBurst = Math.max(0, glitchBurst - dt * 2.8);
        screenMaterial.uniforms.uGlitchBurst.value = glitchBurst;
      }
      screenMaterial.uniforms.uTime.value = elapsed;
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      cleanupVideoListeners?.();
      cleanupVideoListeners = null;
      if (videoEl) {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
        videoEl = null;
      }
      if (videoTex) {
        screenMaterial.uniforms.uVideoTex.value = null;
        screenMaterial.uniforms.uUseVideo.value = 0;
        videoTex.dispose();
        videoTex = null;
      }
      realVideoReady = false;
    },
  };
}
