import * as THREE from 'three';

export interface WarpGlitchShaderUniforms {
  tDiffuse: { value: THREE.Texture | null };
  uTime: { value: number };
  uWarp: { value: number };
  uAberration: { value: number };
  uScanlines: { value: number };
}

export interface WarpGlitchShaderDefinition {
  name: string;
  uniforms: WarpGlitchShaderUniforms;
  vertexShader: string;
  fragmentShader: string;
}

const NOISE_GLSL = /* glsl */ `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

/**
 * Gritty wet Tokyo asphalt street shader with concrete expansion seams,
 * rain-puddle specular reflections of warm sodium/scarlet/cyan neon lights,
 * animated raindrop ripples, and restrained reactive footstep/dash pulses.
 */
export function createNeonGridFloorMaterial(
  primaryHex: THREE.ColorRepresentation,
  secondaryHex: THREE.ColorRepresentation,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'CyberNeonGridFloor',
    uniforms: {
      uTime: { value: 0 },
      uPulsePos: { value: new THREE.Vector2(0, 0) },
      uPulseAge: { value: 10 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uWarmAccent: { value: new THREE.Color('#ff9c42') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uPulsePos;
      uniform float uPulseAge;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uWarmAccent;

      varying vec3 vWorldPos;

      ${NOISE_GLSL}

      float gridFactor(vec2 coord, float lineWidth) {
        vec2 deriv = max(fwidth(coord), vec2(0.0005));
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / deriv;
        float dist = min(grid.x, grid.y);
        return 1.0 - min(dist / lineWidth, 1.0);
      }

      float rainRipple(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 f = fract(p) - 0.5;
        float seed = hash21(cell);
        float phase = fract(t * (0.65 + seed * 0.45) + seed * 6.2831);
        float d = length(f - (vec2(hash21(cell + 13.7), hash21(cell + 29.3)) - 0.5) * 0.35);
        float ring = exp(-pow((d - phase * 0.24) * 44.0, 2.0));
        return ring * (1.0 - phase) * step(0.58, seed);
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float radialDist = length(xz);

        // Multi-octave asphalt aggregate + broad rain puddles
        float macro = valueNoise2D(xz * 0.14 + vec2(3.1, 7.4));
        float mid = valueNoise2D(xz * 0.48 + vec2(-5.2, 11.1));
        float grain = valueNoise2D(xz * 4.8);
        float micro = valueNoise2D(xz * 14.5);
        float puddle = smoothstep(0.44, 0.72, macro * 0.68 + mid * 0.32);

        // Subtle concrete slab expansion joints (no plastic rainbow grid)
        float slabJoint = gridFactor(xz * 0.25, 1.05);
        float subTile = gridFactor(xz * 0.5, 0.75);
        float oilSheen = valueNoise2D(xz * 0.85 - vec2(uTime * 0.015, -uTime * 0.01));

        // Gritty dark wet slate asphalt base
        vec3 dryAsphalt = vec3(0.026, 0.031, 0.038) * (0.76 + 0.36 * grain + 0.14 * micro);
        vec3 wetAsphalt = vec3(0.012, 0.016, 0.022) * (0.85 + 0.2 * oilSheen);
        vec3 baseDeck = mix(dryAsphalt, wetAsphalt, puddle);

        // Worn dark concrete joints & subtle drainage channel lines
        baseDeck *= 1.0 - slabJoint * 0.42;
        baseDeck += vec3(0.018, 0.022, 0.028) * subTile * 0.22 * (1.0 - puddle);

        // Animated delicate raindrop concentric ripple rings inside puddles
        float r1 = rainRipple(xz * 1.95, uTime * 1.2);
        float r2 = rainRipple(xz * 2.85 + vec2(4.7, 9.2), uTime * 1.35);
        float ripple = (r1 + r2 * 0.55) * puddle;

        // Wet puddle reflection streaks stretching toward camera from neon signage + sodium lamps
        vec3 toCam = cameraPosition - vWorldPos;
        float toCamLen = length(toCam);
        vec3 viewDir = toCamLen > 0.0001 ? toCam / toCamLen : vec3(0.0, 1.0, 0.0);
        vec3 rippleNormal = normalize(vec3(
          (grain - 0.5) * 0.09 * (1.0 - puddle * 0.65) + (r1 - r2) * 0.18 * puddle,
          1.0,
          (micro - 0.5) * 0.09 * (1.0 - puddle * 0.65) + (r2 - r1) * 0.18 * puddle
        ));
        float fresnel = pow(max(1.0 - clamp(dot(rippleNormal, viewDir), 0.0, 1.0), 0.0001), 3.1);
        vec3 reflectDir = reflect(-viewDir, rippleNormal);

        // Broken shimmering vertical neon reflections across puddles (warm sodium, scarlet, cyan)
        float streakCoord = xz.x * 0.34 + reflectDir.x * 5.2;
        float bandWarm = smoothstep(0.62, 0.95, 0.5 + 0.5 * sin(streakCoord * 1.85 + 0.8));
        float bandScarlet = smoothstep(0.66, 0.96, 0.5 + 0.5 * sin(streakCoord * 2.4 - 1.9 + sin(xz.y * 0.25)));
        float bandCyan = smoothstep(0.64, 0.96, 0.5 + 0.5 * cos(streakCoord * 1.4 + 2.2));
        float shimmer = 0.72 + 0.28 * sin(xz.y * 2.2 + uTime * 1.1 + grain * 5.0);

        vec3 envRefl =
          uWarmAccent * bandWarm * 0.52 +
          uPrimary * bandScarlet * 0.48 +
          uSecondary * bandCyan * 0.40;
        vec3 specularSheen = envRefl * shimmer * fresnel * (0.16 + 0.88 * puddle);
        specularSheen += (uSecondary * 0.22 + uWarmAccent * 0.16) * ripple * 0.22;

        // Restrained glowing hairline only on every 4m seam near footstep/ambient pulse
        float subtleSeam = slabJoint * (0.045 + 0.04 * puddle);
        vec3 gridColor = mix(uSecondary, uWarmAccent, 0.4) * subtleSeam;

        // Reactive footstep/jump/dash electromagnetic ring (tight & crisp, not gaudy)
        float pulseAlive = step(0.0, uPulseAge) * step(uPulseAge, 1.9) * exp(-uPulseAge * 2.3);
        float pulseDist = length(xz - uPulsePos);
        float ringRadius = max(0.0, uPulseAge) * 9.5;
        float mainBand = (pulseDist - ringRadius) * 3.4;
        float echoBand = (pulseDist - ringRadius * 0.65) * 4.2;
        float mainWave = exp(-(mainBand * mainBand));
        float echoWave = exp(-(echoBand * echoBand)) * 0.38;
        float pulseEnergy = (mainWave + echoWave) * pulseAlive;
        vec3 pulseColor = mix(uSecondary, uPrimary, 0.38) * pulseEnergy * (0.36 + 0.75 * puddle + 0.65 * slabJoint);

        // Smooth atmospheric dissolve into deep slate rain fog
        vec3 fogTint = vec3(0.024, 0.032, 0.048);
        vec3 color = baseDeck + specularSheen + gridColor + pulseColor;
        color = mix(fogTint, color, 0.42 + 0.58 * (1.0 - smoothstep(16.0, 46.0, radialDist)));

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * Swirling portal membrane shader with radial energy spiral, jagged cyber
 * interference bands, and proximity highlight reactivity.
 */
export function createPortalShaderMaterial(
  hex: THREE.ColorRepresentation,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'CyberPortalEnergy',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hex) },
      uHighlight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uHighlight;

      varying vec2 vUv;

      ${NOISE_GLSL}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = r > 0.0001 ? atan(p.y, p.x) : 0.0;
        float hi = clamp(uHighlight, 0.0, 1.0);
        float speed = 2.6 + hi * 2.8;

        // Swirling spiral arms + inner harmonic vortex
        float spiralA = sin(angle * 4.0 - r * 13.0 + uTime * speed);
        float spiralB = cos(angle * 6.0 + r * 18.0 - uTime * (speed * 0.72));
        float vortex = 0.5 + 0.5 * (spiralA * 0.62 + spiralB * 0.38);

        // Jagged cyber interference scan bands
        float bandRow = floor(vUv.y * 48.0);
        float bandTick = floor(uTime * (12.0 + hi * 10.0));
        float bandRand = hash11(bandRow * 17.3 + bandTick * 3.7);
        float glitchBand = smoothstep(0.84 - hi * 0.14, 0.99, bandRand) * (0.65 + 0.35 * sin(vUv.x * 45.0 + uTime * 22.0));

        // Subtle scanlines
        float scan = 0.88 + 0.12 * sin(vUv.y * 190.0 - uTime * 14.0);

        float coreGlow = exp(-r * 2.8) * (0.55 + 0.55 * hi);
        float rimGlow = smoothstep(0.55, 0.86, r) * (1.0 - smoothstep(0.86, 1.0, r));
        float mask = 1.0 - smoothstep(0.82, 0.99, r);

        vec3 hotCore = mix(uColor, vec3(0.92, 0.98, 1.0), 0.58 + hi * 0.25);
        vec3 color =
          uColor * (0.45 + 0.95 * vortex + 0.9 * rimGlow) +
          hotCore * (coreGlow + glitchBand * (0.65 + 0.55 * hi));

        color *= scan * (1.0 + hi * 0.45);
        float alpha = clamp((0.44 + 0.42 * vortex + coreGlow * 0.55 + rimGlow * 0.5 + glitchBand * 0.3) * mask, 0.0, 0.95);

        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

/**
 * Vertex-displaced iridescent plasma containment core shader for Room 01 (AKIRA OVERDRIVE).
 */
export function createAkiraCoreShaderMaterial(
  primaryHex: THREE.ColorRepresentation,
  secondaryHex: THREE.ColorRepresentation,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'CyberAkiraPlasmaCore',
    uniforms: {
      uTime: { value: 0 },
      uOverdrive: { value: 1.0 },
      uGlitch: { value: 0.35 },
      uPaletteMix: { value: 0.0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uOverdrive;
      uniform float uGlitch;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying float vDisp;
      varying float vGlitchBand;

      float hash1(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      void main() {
        float t = uTime * (1.4 + uOverdrive * 1.15);

        // Multi-harmonic 3D spherical plasma displacement
        float waveA = sin(position.x * 3.1 + t) * cos(position.y * 2.8 - t * 0.85) * sin(position.z * 3.4 + t * 0.6);
        float waveB = sin(position.y * 6.5 - t * 1.7 + position.x * 4.2) * 0.5;
        float disp = (waveA * 0.16 + waveB * 0.08) * clamp(uOverdrive, 0.1, 3.0);

        // Quantized glitch slice shear
        float sliceId = floor(position.y * 10.0 + uTime * 9.0);
        float sliceRand = hash1(sliceId);
        float glitchMask = smoothstep(0.76, 0.99, sliceRand) * clamp(uGlitch, 0.0, 2.0);
        vec3 glitchOffset = vec3(
          (hash1(sliceId + 19.1) - 0.5) * 0.28 * glitchMask,
          0.0,
          (hash1(sliceId + 43.7) - 0.5) * 0.28 * glitchMask
        );

        vec3 displaced = position + normal * disp + glitchOffset;
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);

        vDisp = disp;
        vGlitchBand = glitchMask;
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOverdrive;
      uniform float uGlitch;
      uniform float uPaletteMix;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying float vDisp;
      varying float vGlitchBand;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 toCam = cameraPosition - vWorldPos;
        float toCamLen = length(toCam);
        vec3 V = toCamLen > 0.0001 ? toCam / toCamLen : vec3(0.0, 1.0, 0.0);
        float fresnel = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0001), 2.1);

        // Iridescent phase modulation across surface normal & uPaletteMix
        float phase = dot(N, V) * 2.8 + vDisp * 6.5 + uTime * 0.9 + uPaletteMix * 3.14159;
        vec3 irid = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.094, 4.188));
        vec3 basePair = mix(uPrimary, uSecondary, clamp(0.5 + 0.5 * sin(vDisp * 9.0 + uPaletteMix * 2.0), 0.0, 1.0));
        vec3 plasmaTint = mix(basePair, irid * max(uPrimary, uSecondary) * 1.35, 0.34 + 0.22 * clamp(uPaletteMix, 0.0, 1.0));

        float crest = smoothstep(-0.08, 0.22, vDisp);
        vec3 darkCore = vec3(0.04, 0.015, 0.05);
        vec3 color = mix(darkCore, plasmaTint * (0.8 + 0.55 * uOverdrive), 0.38 + 0.62 * crest);

        // High-energy Fresnel containment shell & glitch slice spark
        color += mix(uSecondary, vec3(1.0, 0.95, 0.98), 0.35) * fresnel * (0.85 + 0.45 * uOverdrive);
        color += uSecondary * vGlitchBand * (0.9 + 0.6 * uGlitch);

        // Faint containment scanlines
        float scan = 0.9 + 0.1 * sin(vWorldPos.y * 42.0 - uTime * 12.0);
        color *= scan;

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * Full-screen EffectComposer ShaderPass combining radial chromatic warp during
 * portal transitions (`uWarp`), subtle edge chromatic aberration (`uAberration`),
 * faint CRT scanlines (`uScanlines`), and clean dark corner vignette.
 */
export const WarpGlitchShader: WarpGlitchShaderDefinition = {
  name: 'WarpGlitchShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uWarp: { value: 0 },
    uAberration: { value: 0 },
    uScanlines: { value: 0.12 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uWarp;
    uniform float uAberration;
    uniform float uScanlines;

    varying vec2 vUv;

    float hash1(float n) {
      return fract(sin(n) * 43758.5453123);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      float warp = clamp(uWarp, 0.0, 1.5);
      float aber = clamp(uAberration, 0.0, 1.5);

      // Horizontal slice tear during active portal warp
      float slice = floor(vUv.y * 34.0);
      float tick = floor(uTime * 28.0);
      float tearSeed = hash1(slice * 13.7 + tick * 5.3);
      float tearOffset = (tearSeed - 0.5) * 0.09 * warp * step(0.68, tearSeed);

      // Slight radial pinch zoom on portal warp
      vec2 sampleUv = vUv - centered * (warp * 0.12 * dist);
      sampleUv.x += tearOffset;

      // Edge-weighted chromatic aberration + strong warp RGB split
      float edgeWeight = smoothstep(0.12, 0.78, dist);
      float shift = warp * (0.018 + 0.036 * dist) + aber * 0.014 * edgeWeight;
      vec2 rgbOffset = dir * shift + vec2(tearOffset * 0.35, 0.0);

      vec2 uvR = clamp(sampleUv + rgbOffset, vec2(0.001), vec2(0.999));
      vec2 uvG = clamp(sampleUv, vec2(0.001), vec2(0.999));
      vec2 uvB = clamp(sampleUv - rgbOffset, vec2(0.001), vec2(0.999));

      float r = texture2D(tDiffuse, uvR).r;
      vec4 gSample = texture2D(tDiffuse, uvG);
      float b = texture2D(tDiffuse, uvB).b;
      vec3 color = vec3(r, gSample.g, b);

      // Subtle CRT scanlines
      float scanAmp = clamp(uScanlines, 0.0, 0.5);
      float scan = 1.0 - scanAmp * (0.5 + 0.5 * sin(vUv.y * 920.0 + uTime * 4.0));
      color *= scan;

      // Dark vignette preserving bright center clarity
      float vignette = 1.0 - smoothstep(0.42, 0.96, dist) * (0.24 + warp * 0.25);
      color *= vignette;

      // Brief neon flash rim at peak portal warp
      if (warp > 0.01) {
        vec3 cyberFlash = mix(vec3(1.0, 0.16, 0.34), vec3(0.0, 0.94, 1.0), smoothstep(0.25, 0.75, vUv.x));
        color += cyberFlash * warp * 0.22 * (0.35 + 0.65 * dist);
      }

      gl_FragColor = vec4(color, gSample.a);
    }
  `,
};
