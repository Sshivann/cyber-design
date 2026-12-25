import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { describe, expect, it, vi } from 'vitest';
import {
  createCyberRain,
  createGantryAndCables,
  createHazardTrim,
  createInspectPedestal,
  createJumpPad,
  createMegacitySkyline,
  createPortalGate,
  disposeObject3D,
} from '../src/engine/environment';
import { CyberMascot } from '../src/engine/mascot';
import type { PlayerState } from '../src/engine/playerController';
import {
  createAkiraCoreShaderMaterial,
  createNeonGridFloorMaterial,
  createPortalShaderMaterial,
  WarpGlitchShader,
} from '../src/engine/shaders';

function makePlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    grounded: true,
    jumpCount: 0,
    blinkTimer: 2.5,
    lastPulseX: 0,
    lastPulseZ: 0,
    lastPulseAge: 10,
    expression: 'idle',
    waypoint: null,
    ...overrides,
  };
}

describe('Cyberpunk GLSL Shaders', () => {
  it('creates floor, portal, and Akira core ShaderMaterials with required uniforms', () => {
    const floorMat = createNeonGridFloorMaterial('#ff2a55', '#00f0ff');
    expect(floorMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(floorMat.uniforms.uTime.value).toBe(0);
    expect(floorMat.uniforms.uPulsePos.value).toBeInstanceOf(THREE.Vector2);
    expect(floorMat.uniforms.uPulseAge.value).toBeGreaterThanOrEqual(5);
    expect(floorMat.uniforms.uPrimary.value).toBeInstanceOf(THREE.Color);
    expect(floorMat.uniforms.uSecondary.value).toBeInstanceOf(THREE.Color);
    expect(floorMat.fragmentShader).toContain('fwidth');
    expect(floorMat.fragmentShader).toContain('1.0 - smoothstep(16.0, 46.0, radialDist)');
    expect(floorMat.fragmentShader).not.toContain('smoothstep(46.0, 16.0');

    const portalMat = createPortalShaderMaterial('#00f0ff');
    expect(portalMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(portalMat.uniforms.uTime.value).toBe(0);
    expect(portalMat.uniforms.uColor.value).toBeInstanceOf(THREE.Color);
    expect(portalMat.uniforms.uHighlight.value).toBe(0);
    expect(portalMat.transparent).toBe(true);

    const akiraMat = createAkiraCoreShaderMaterial('#ff2a55', '#00f0ff');
    expect(akiraMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(akiraMat.uniforms.uTime.value).toBe(0);
    expect(akiraMat.uniforms.uOverdrive.value).toBe(1.0);
    expect(akiraMat.uniforms.uGlitch.value).toBe(0.35);
    expect(akiraMat.uniforms.uPaletteMix.value).toBe(0);
    expect(akiraMat.uniforms.uPrimary.value).toBeInstanceOf(THREE.Color);
    expect(akiraMat.uniforms.uSecondary.value).toBeInstanceOf(THREE.Color);

    // Verify no GLSL smoothstep(edge0, edge1, ...) call has numeric edge0 >= edge1
    const numericSmoothstep = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
    for (const shaderSource of [
      floorMat.fragmentShader,
      portalMat.fragmentShader,
      akiraMat.fragmentShader,
      akiraMat.vertexShader,
      WarpGlitchShader.fragmentShader,
    ]) {
      for (const match of shaderSource.matchAll(numericSmoothstep)) {
        expect(Number(match[1])).toBeLessThan(Number(match[2]));
      }
    }

    floorMat.dispose();
    portalMat.dispose();
    akiraMat.dispose();
  });

  it('constructs a Three.js ShaderPass cleanly from WarpGlitchShader', () => {
    const pass = new ShaderPass(WarpGlitchShader);
    expect(pass.uniforms.tDiffuse.value).toBeNull();
    expect(pass.uniforms.uTime.value).toBe(0);
    expect(pass.uniforms.uWarp.value).toBe(0);
    expect(pass.uniforms.uAberration.value).toBe(0);
    expect(pass.uniforms.uScanlines.value).toBeCloseTo(0.12, 5);
    pass.dispose();
  });
});

describe('Environment Builders & Resource Disposal', () => {
  it('disposes geometries, materials (single & array), material textures, and ShaderMaterial texture uniforms while respecting shared textures', () => {
    const scene = new THREE.Scene();
    const root = new THREE.Group();
    scene.add(root);

    const geo1 = new THREE.BoxGeometry(1, 1, 1);
    const geo1Spy = vi.spyOn(geo1, 'dispose');

    const mapTex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    const emissiveTex = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 1, 1);
    const sharedTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    sharedTex.userData.shared = true;

    const mapSpy = vi.spyOn(mapTex, 'dispose');
    const emissiveSpy = vi.spyOn(emissiveTex, 'dispose');
    const sharedSpy = vi.spyOn(sharedTex, 'dispose');

    const stdMat = new THREE.MeshStandardMaterial({
      map: mapTex,
      emissiveMap: emissiveTex,
      alphaMap: sharedTex,
    });
    const stdMatSpy = vi.spyOn(stdMat, 'dispose');

    const uniformTex = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1);
    const uniformTexSpy = vi.spyOn(uniformTex, 'dispose');
    const shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: uniformTex },
      },
    });
    const shaderMatSpy = vi.spyOn(shaderMat, 'dispose');

    const meshA = new THREE.Mesh(geo1, [stdMat, shaderMat]);
    root.add(meshA);

    const instGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const instMat = new THREE.MeshBasicMaterial();
    const instanced = new THREE.InstancedMesh(instGeo, instMat, 4);
    const instSpy = vi.spyOn(instanced, 'dispose');
    root.add(instanced);

    disposeObject3D(root);

    expect(root.parent).toBeNull();
    expect(geo1Spy).toHaveBeenCalledTimes(1);
    expect(stdMatSpy).toHaveBeenCalledTimes(1);
    expect(shaderMatSpy).toHaveBeenCalledTimes(1);
    expect(mapSpy).toHaveBeenCalledTimes(1);
    expect(emissiveSpy).toHaveBeenCalledTimes(1);
    expect(uniformTexSpy).toHaveBeenCalledTimes(1);
    expect(sharedSpy).not.toHaveBeenCalled();
    expect(instSpy).toHaveBeenCalledTimes(1);
  });

  it('builds and animates skyline, cyber rain, gantry cables, portal gate, inspect pedestal, jump pad, and hazard trim', () => {
    const scene = new THREE.Scene();

    const skyline = createMegacitySkyline('#ff2a55', '#00f0ff', { buildingCount: 16 });
    const rain = createCyberRain(64, 18);
    const gantry = createGantryAndCables(
      [
        [8, 4.2, 0],
        [-8, 4.2, 0],
        [0, 4.2, -8],
      ],
      '#00f0ff',
    );
    const gate = createPortalGate({
      sectorCode: '01',
      title: 'AKIRA OVERDRIVE',
      subtitle: 'GLSL PLASMA CONTAINMENT',
      accent: '#ff2a55',
      position: [0, 0, -12],
      rotationY: 0,
      portalId: 'gate-akira',
    });
    const pedestal = createInspectPedestal('#00f0ff', 'AKIRA OVERDRIVE');
    const jumpPad = createJumpPad(4, -3, 1.4, '#10f5c4');
    const trim = createHazardTrim(10, 8, '#fcee0a');

    scene.add(
      skyline.group,
      rain.group,
      gantry,
      gate.group,
      pedestal.group,
      jumpPad.group,
      trim,
    );

    const posAttr = rain.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const beforeY = posAttr.getY(0);

    skyline.update(1.25);
    rain.update(0.05);
    gate.update(0.05, 1.25, 0.8);
    pedestal.update(0.05, 1.25, 0.6);
    jumpPad.update(0.05, 1.25);

    expect(posAttr.getY(0)).not.toBe(beforeY);
    expect(gate.ringMesh).toBeInstanceOf(THREE.Mesh);
    expect(gate.membraneMesh.userData.portalId).toBe('gate-akira');
    expect((gate.membraneMesh.material as THREE.ShaderMaterial).uniforms.uHighlight.value).toBeGreaterThan(0);
    expect(pedestal.beaconMesh.userData.interactKind).toBe('inspect');

    for (const child of [...scene.children]) {
      disposeObject3D(child);
    }
    expect(scene.children.length).toBe(0);
  });
});

describe('CyberMascot', () => {
  it('measures ~1.45m tall, reacts to player state & expressions, pools shockwave rings, and disposes cleanly', () => {
    const mascot = new CyberMascot();

    const bbox = new THREE.Box3().setFromObject(mascot.bodyRoot);
    const height = bbox.max.y - bbox.min.y;
    expect(height).toBeGreaterThan(1.3);
    expect(height).toBeLessThan(1.6);

    const idleState = makePlayerState({ x: 2, z: -3, yaw: Math.PI / 2, vx: 4.5, blinkTimer: 2.0 });
    mascot.update(0.016, 1.0, idleState);
    expect(mascot.bodyRoot.position.x).toBe(2);
    expect(mascot.bodyRoot.position.z).toBe(-3);
    expect(mascot.bodyRoot.rotation.order).toBe('YXZ');
    expect(mascot.bodyRoot.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    expect(mascot.bodyRoot.rotation.x).toBeGreaterThan(0);

    // Verify forward lean tilts the head along world facing direction (yaw = +PI/2 -> +X, yaw = PI -> -Z)
    mascot.bodyRoot.updateMatrixWorld(true);
    const upAtHalfPi = new THREE.Vector3(0, 1, 0)
      .applyMatrix4(mascot.bodyRoot.matrixWorld)
      .sub(mascot.bodyRoot.position);
    expect(upAtHalfPi.x).toBeGreaterThan(0.02);
    expect(Math.abs(upAtHalfPi.z)).toBeLessThan(1e-5);

    mascot.update(
      0.1,
      1.05,
      makePlayerState({ x: 2, z: -3, yaw: Math.PI, vz: -7.0, blinkTimer: 2.0 }),
    );
    mascot.bodyRoot.updateMatrixWorld(true);
    const upAtPi = new THREE.Vector3(0, 1, 0)
      .applyMatrix4(mascot.bodyRoot.matrixWorld)
      .sub(mascot.bodyRoot.position);
    expect(upAtPi.z).toBeLessThan(-0.02);
    expect(Math.abs(upAtPi.x)).toBeLessThan(1e-5);

    // Blink window swaps visor texture
    const visorMesh = mascot.bodyRoot.children[0].children.find(
      (c) => c.position.y > 1.0,
    )?.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry) as
      | THREE.Mesh
      | undefined;
    expect(visorMesh).toBeDefined();
    const visorMat = visorMesh!.material as THREE.MeshStandardMaterial;
    const idleTex = visorMat.map;

    mascot.update(0.016, 1.1, makePlayerState({ blinkTimer: 0.08 }));
    const blinkTex = visorMat.map;
    expect(blinkTex).not.toBe(idleTex);

    // Jump triggers wide expression + vertical stretch
    mascot.update(0.016, 1.2, makePlayerState({ grounded: false, jumpCount: 1, vy: 10, expression: 'jump' }));
    const wideTex = visorMat.map;
    expect(wideTex).not.toBe(blinkTex);
    expect(wideTex).not.toBe(idleTex);

    // Landing ring stays anchored at spawn (x, z) when mascot moves elsewhere
    mascot.spawnLandingRing(-4, 7, '#00f0ff');
    mascot.update(0.05, 1.25, makePlayerState({ x: 9, z: 9, grounded: true }));
    const activeRing = mascot.group
      .getObjectByName('CyberMascotShockwaves')
      ?.children.find((c) => c.visible) as THREE.Mesh | undefined;
    expect(activeRing).toBeDefined();
    expect(activeRing!.position.x).toBe(-4);
    expect(activeRing!.position.z).toBe(7);

    // Pool exhaustion wraps without adding extra ring meshes
    const ringContainer = mascot.group.getObjectByName('CyberMascotShockwaves')!;
    const initialPoolLen = ringContainer.children.length;
    for (let i = 0; i < 20; i += 1) {
      mascot.spawnLandingRing(i, -i, '#ff2a55');
    }
    expect(ringContainer.children.length).toBe(initialPoolLen);

    // Disposal cleans all textures and detaches safely
    const scene = new THREE.Scene();
    scene.add(mascot.group);
    mascot.dispose();
    expect(mascot.group.parent).toBeNull();
    // Safe no-op after dispose
    mascot.update(0.016, 2.0, idleState);
    mascot.spawnLandingRing(0, 0, '#00f0ff');
    mascot.dispose();
  });

  it('converges squash/stretch spring stably toward 1.0 even at dt = 0.1 (10 FPS)', () => {
    const mascot = new CyberMascot();
    const scalePivot = mascot.bodyRoot.children[0];

    // Trigger jump impulse then landing impulse
    mascot.update(0.1, 0.1, makePlayerState({ grounded: false, jumpCount: 1, vy: 12 }));
    mascot.update(0.1, 0.2, makePlayerState({ grounded: true, jumpCount: 0, vy: 0 }));

    let prevError = Infinity;
    for (let i = 0; i < 30; i += 1) {
      mascot.update(0.1, 0.3 + i * 0.1, makePlayerState({ grounded: true }));
      expect(Number.isFinite(scalePivot.scale.y)).toBe(true);
      expect(scalePivot.scale.y).toBeGreaterThanOrEqual(0.65);
      expect(scalePivot.scale.y).toBeLessThanOrEqual(1.38);
      if (i > 6) {
        const err = Math.abs(scalePivot.scale.y - 1);
        expect(err).toBeLessThanOrEqual(prevError + 0.05);
        prevError = err;
      }
    }

    expect(scalePivot.scale.y).toBeCloseTo(1.0, 2);
    expect(scalePivot.scale.x).toBeCloseTo(1.0, 2);
    mascot.dispose();
  });

  it('renders crisp CanvasTextures cleanly when a 2D canvas context is available and disposes all cached visor textures', () => {
    const fillRect = vi.fn();
    const fillText = vi.fn();
    const ellipse = vi.fn();
    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      lineCap: 'butt',
      lineJoin: 'miter',
      shadowColor: '',
      shadowBlur: 0,
      globalAlpha: 1,
      fillRect,
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText,
      ellipse,
      save: vi.fn(),
      restore: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx),
    };
    vi.stubGlobal('document', {
      createElement: vi.fn(() => fakeCanvas),
    });

    try {
      const gate = createPortalGate({
        sectorCode: '02',
        label: 'KATANA KINETIC TYPE',
        subtitle: 'HOLOGRAPHIC SIGNAGE',
        accent: '#00f0ff',
        portalId: 'gate-katana',
      });
      const skyline = createMegacitySkyline('#ff2a55', '#00f0ff', { buildingCount: 6 });
      const pedestal = createInspectPedestal('#ff7b54', 'SIGNAL UPLINK');
      const mascot = new CyberMascot();

      const visorMesh = mascot.bodyRoot.children[0].children
        .find((c) => c.position.y > 1.0)
        ?.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry) as
        | THREE.Mesh
        | undefined;
      const visorMat = visorMesh!.material as THREE.MeshStandardMaterial;
      expect(visorMat.map).toBeInstanceOf(THREE.CanvasTexture);

      expect(fillRect).toHaveBeenCalled();
      expect(fillText).toHaveBeenCalled();
      expect(ellipse).toHaveBeenCalled();

      const texDisposeSpy = vi.spyOn(visorMat.map!, 'dispose');
      mascot.dispose();
      expect(texDisposeSpy).toHaveBeenCalledTimes(1);

      disposeObject3D(gate.group);
      disposeObject3D(skyline.group);
      disposeObject3D(pedestal.group);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
