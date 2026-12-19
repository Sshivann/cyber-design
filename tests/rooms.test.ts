import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PORTFOLIO_CONFIG, type RoomId } from '../src/data/portfolio';
import {
  findNearestTrigger,
  resolveHorizontalMovement,
} from '../src/engine/collision';
import { PLAYER_RADIUS, type PlayerState } from '../src/engine/playerController';
import { createRoom } from '../src/rooms/roomRegistry';

const ALL_ROOM_IDS: RoomId[] = [
  'nexus',
  'akira',
  'katana',
  'vortex',
  'cyberfix',
  'signal',
];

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

describe('Modular Cyberpunk Rooms & Registry', () => {
  it('instantiates all 6 rooms cleanly and keeps every spawn clear of bounds, colliders, jump pads, and trigger zones', () => {
    for (const id of ALL_ROOM_IDS) {
      const room = createRoom(id);
      expect(room.id).toBe(id);

      // Spawn strictly inside bounds with PLAYER_RADIUS margin
      if (room.bounds.kind === 'circle') {
        expect(Math.hypot(room.spawn.x, room.spawn.z)).toBeLessThanOrEqual(
          room.bounds.radius - PLAYER_RADIUS,
        );
      } else {
        expect(Math.abs(room.spawn.x)).toBeLessThanOrEqual(
          room.bounds.halfWidth - PLAYER_RADIUS,
        );
        expect(Math.abs(room.spawn.z)).toBeLessThanOrEqual(
          room.bounds.halfDepth - PLAYER_RADIUS,
        );
      }

      // Spawn is unobstructed by any static collider
      const resolvedSpawn = resolveHorizontalMovement(
        room.spawn.x,
        room.spawn.z,
        PLAYER_RADIUS,
        room.colliders,
        room.bounds,
      );
      expect(resolvedSpawn.x).toBeCloseTo(room.spawn.x, 5);
      expect(resolvedSpawn.z).toBeCloseTo(room.spawn.z, 5);

      // Spawn is outside all portal trigger zones and jump pads
      expect(
        findNearestTrigger(room.spawn.x, room.spawn.z, room.portals),
      ).toBeNull();
      for (const portal of room.portals) {
        const dist = Math.hypot(
          room.spawn.x - portal.x,
          room.spawn.z - portal.z,
        );
        expect(dist).toBeGreaterThan(portal.radius + PLAYER_RADIUS);

        // Portal center itself is reachable inside its trigger zone
        const resolvedPortal = resolveHorizontalMovement(
          portal.x,
          portal.z,
          PLAYER_RADIUS,
          room.colliders,
          room.bounds,
        );
        expect(
          Math.hypot(resolvedPortal.x - portal.x, resolvedPortal.z - portal.z),
        ).toBeLessThanOrEqual(portal.radius);
      }

      for (const pad of room.jumpPads) {
        const dist = Math.hypot(room.spawn.x - pad.x, room.spawn.z - pad.z);
        expect(dist).toBeGreaterThan(pad.radius + PLAYER_RADIUS);
      }

      if (room.inspectZone) {
        const dist = Math.hypot(
          room.spawn.x - room.inspectZone.x,
          room.spawn.z - room.inspectZone.z,
        );
        expect(dist).toBeGreaterThan(room.inspectZone.radius + PLAYER_RADIUS);
        expect(room.inspectCamera).not.toBeNull();
      }
    }
  });

  it('matches PORTFOLIO_CONFIG control keys and default values on every room', () => {
    for (const id of ALL_ROOM_IDS) {
      const room = createRoom(id);
      const params = room.getParams();
      const specs = PORTFOLIO_CONFIG.rooms[id].controls;

      expect(Object.keys(params).sort()).toEqual(
        specs.map((c) => c.key).sort(),
      );
      for (const spec of specs) {
        expect(params[spec.key]).toBe(spec.defaultValue);
      }
    }
  });

  it('builds, updates floor pulses, tags raycast targets, and disposes cleanly across all 6 rooms', () => {
    for (const id of ALL_ROOM_IDS) {
      const room = createRoom(id);
      const scene = new THREE.Scene();
      const originalBg = new THREE.Color('#123456');
      const originalFog = new THREE.FogExp2(0x112233, 0.01);
      scene.background = originalBg;
      scene.fog = originalFog;

      // Disposal before build is a safe no-op
      room.dispose();
      expect(scene.background).toBe(originalBg);
      expect(scene.fog).toBe(originalFog);

      room.build(scene, 'high');
      const roomRoot = scene.getObjectByName(`Room_${id}`);
      expect(roomRoot).toBeDefined();

      // Verify portal raycast tags match TriggerZone ids / targetRooms
      const taggedPortalTargets = new Set<string>();
      let inspectTaggedCount = 0;
      roomRoot!.traverse((obj) => {
        if (obj.userData.interactKind === 'portal' && obj.userData.portalTarget) {
          taggedPortalTargets.add(String(obj.userData.portalTarget));
        }
        if (obj.userData.interactKind === 'inspect') {
          inspectTaggedCount += 1;
        }
      });

      for (const portal of room.portals) {
        expect(taggedPortalTargets.has(portal.id)).toBe(true);
        expect(taggedPortalTargets.has(portal.kind)).toBe(true);
      }
      if (room.inspectZone) {
        expect(inspectTaggedCount).toBeGreaterThan(0);
      }

      if (id === 'nexus') {
        expect(room.portals.map((p) => p.kind).sort()).toEqual([
          'akira',
          'cyberfix',
          'katana',
          'signal',
          'vortex',
        ]);
        expect(room.jumpPads).toHaveLength(4);
      } else {
        expect(room.portals).toHaveLength(1);
        expect(room.portals[0].kind).toBe('nexus');
      }

      // Run updates with moving & pulsing player state
      const player = makePlayerState({
        x: room.spawn.x,
        z: room.spawn.z,
        vx: 3.2,
        lastPulseX: 1.5,
        lastPulseZ: -2.5,
        lastPulseAge: 0.12,
      });
      room.update(0.016, 1.0, player, 'high');
      room.update(0.016, 1.016, player, 'eco');

      const floorMesh = roomRoot!.getObjectByName('CyberDeckFloor') as THREE.Mesh;
      const floorMat = floorMesh.material as THREE.ShaderMaterial;
      expect(floorMat.uniforms.uTime.value).toBeCloseTo(1.016, 5);
      expect(floorMat.uniforms.uPulsePos.value.x).toBeCloseTo(1.5, 5);
      expect(floorMat.uniforms.uPulsePos.value.y).toBeCloseTo(-2.5, 5);
      expect(floorMat.uniforms.uPulseAge.value).toBeCloseTo(0.12, 5);

      // Spy on unique geometries & materials to confirm disposeObject3D frees GPU resources
      const seenGeos = new Set<THREE.BufferGeometry>();
      const seenMats = new Set<THREE.Material>();
      const disposedGeos: Array<ReturnType<typeof vi.spyOn>> = [];
      const disposedMats: Array<ReturnType<typeof vi.spyOn>> = [];
      roomRoot!.traverse((obj) => {
        const maybeMesh = obj as THREE.Mesh;
        if (maybeMesh.geometry && !seenGeos.has(maybeMesh.geometry)) {
          seenGeos.add(maybeMesh.geometry);
          disposedGeos.push(vi.spyOn(maybeMesh.geometry, 'dispose'));
        }
        if (
          maybeMesh.material &&
          !Array.isArray(maybeMesh.material) &&
          !seenMats.has(maybeMesh.material)
        ) {
          seenMats.add(maybeMesh.material);
          disposedMats.push(vi.spyOn(maybeMesh.material, 'dispose'));
        }
      });

      room.dispose();

      expect(scene.getObjectByName(`Room_${id}`)).toBeUndefined();
      expect(roomRoot!.children).toHaveLength(0);
      expect(scene.background).toBe(originalBg);
      expect(scene.fog).toBe(originalFog);
      for (const spy of disposedGeos) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
      for (const spy of disposedMats) {
        expect(spy).toHaveBeenCalledTimes(1);
      }

      // Safe no-ops after disposal (including idempotent double-dispose) and safe rebuild
      room.update(0.016, 2.0, player, 'high');
      room.dispose();
      for (const spy of disposedGeos) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
      for (const spy of disposedMats) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
      room.build(scene, 'eco');
      expect(scene.getObjectByName(`Room_${id}`)).toBeDefined();
      room.dispose();
    }
  });

  it('binds AkiraOverdriveRoom shader overdrive, glitchWarp, and palette parameters', () => {
    const room = createRoom('akira');
    const scene = new THREE.Scene();
    room.build(scene, 'high');

    const coreMesh = scene.getObjectByName('AkiraPlasmaCore') as THREE.Mesh;
    const coreMat = coreMesh.material as THREE.ShaderMaterial;

    room.setParam('overdrive', 2.2);
    room.setParam('glitchWarp', 1.1);
    room.setParam('palette', 'ACID-VIOLET');
    room.setParam('palette', 'toString');
    room.setParam('palette', 'constructor');
    room.setParam('overdrive', Number.NaN);

    expect(room.getParams()).toEqual({
      overdrive: 2.2,
      glitchWarp: 1.1,
      palette: 'ACID-VIOLET',
    });
    expect(coreMat.uniforms.uOverdrive.value).toBeCloseTo(2.2, 5);
    expect(coreMat.uniforms.uGlitch.value).toBeCloseTo(1.1, 5);
    expect(coreMat.uniforms.uPaletteMix.value).toBeCloseTo(1.0, 5);

    room.dispose();
  });

  it('binds KatanaTypeRoom scrollSpeed, glitchFlicker, wireframe, and floor tempo plates', () => {
    const room = createRoom('katana');
    const scene = new THREE.Scene();
    room.build(scene, 'high');

    room.setParam('scrollSpeed', -1.5);
    room.setParam('glitchFlicker', false);
    room.setParam('wireframe', true);

    expect(room.getParams()).toEqual({
      scrollSpeed: -1.5,
      glitchFlicker: false,
      wireframe: true,
    });

    // Collect scrolling billboard textures and verify UV scroll & tempo plate boost
    const scrollingTexs: THREE.Texture[] = [];
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial && obj.material.map) {
        if (obj.material.map.wrapS === THREE.RepeatWrapping && obj.material.map.wrapT === THREE.RepeatWrapping) {
          scrollingTexs.push(obj.material.map);
        }
      }
    });
    expect(scrollingTexs.length).toBeGreaterThan(0);
    const beforeOffsetX = scrollingTexs[0].offset.x;
    const beforeOffsetY = scrollingTexs[0].offset.y;

    // Step onto tempo trigger plate at (-2.8, 2.5) and verify update scrolls textures & runs smoothly
    const onPlatePlayer = makePlayerState({ x: -2.8, z: 2.5, y: 0 });
    room.update(0.05, 1.0, onPlatePlayer, 'high');
    const moved = scrollingTexs.some(
      (t, i) => i === 0 && (t.offset.x !== beforeOffsetX || t.offset.y !== beforeOffsetY),
    );
    expect(moved).toBe(true);

    let wireframeCount = 0;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.material.wireframe) wireframeCount += 1;
      }
    });
    expect(wireframeCount).toBeGreaterThan(0);

    room.dispose();
  });

  it('keeps KatanaTypeRoom curved ticker ribbons clear of north hero wall/monoliths and oriented left-to-right', () => {
    const room = createRoom('katana');
    const scene = new THREE.Scene();
    room.build(scene, 'high');
    scene.updateMatrixWorld(true);

    const heroWall = scene.getObjectByName('KatanaHeroWall') as THREE.Mesh;
    const heroBanner = scene.getObjectByName('KatanaHeroBanner') as THREE.Mesh;
    expect(heroWall).toBeDefined();
    expect(heroBanner).toBeDefined();

    const heroWallBox = new THREE.Box3().setFromObject(heroWall);
    const heroBannerBox = new THREE.Box3().setFromObject(heroBanner);
    const northClearanceLimitZ = Math.max(heroWallBox.max.z, heroBannerBox.max.z);
    const sideMonolithInnerX = 6.86;

    const vertex = new THREE.Vector3();
    for (const i of [0, 1]) {
      const ribbon = scene.getObjectByName(`KatanaTickerRibbon_${i}`) as THREE.Mesh;
      const cage = scene.getObjectByName(`KatanaTickerCage_${i}`) as THREE.Mesh;
      expect(ribbon).toBeDefined();
      expect(cage).toBeDefined();

      // Verify full world-space clearance for both ribbon and wireframe cage
      let minRibbonY = Infinity;
      for (const mesh of [ribbon, cage]) {
        const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        let minZ = Infinity;
        let maxAbsX = 0;
        for (let v = 0; v < pos.count; v += 1) {
          vertex.fromBufferAttribute(pos, v).applyMatrix4(mesh.matrixWorld);
          minZ = Math.min(minZ, vertex.z);
          maxAbsX = Math.max(maxAbsX, Math.abs(vertex.x));
          minRibbonY = Math.min(minRibbonY, vertex.y);
        }
        expect(minZ).toBeGreaterThan(northClearanceLimitZ + 1.0);
        expect(maxAbsX).toBeLessThan(sideMonolithInnerX - 0.5);
      }
      // Both curved ticker ribbons clear above north hero wall banner top (y = 8.9)
      expect(minRibbonY).toBeGreaterThanOrEqual(heroBannerBox.max.y);

      // Verify concave inside-view horizontal UV flip (left-most X maps to smaller U than right-most X)
      const mat = ribbon.material as THREE.MeshBasicMaterial;
      const tex = mat.map!;
      expect(tex.repeat.x).toBe(-1);
      expect(tex.offset.x).toBe(1);

      const pos = ribbon.geometry.getAttribute('position') as THREE.BufferAttribute;
      const uvAttr = ribbon.geometry.getAttribute('uv') as THREE.BufferAttribute;
      let leftIdx = 0;
      let rightIdx = 0;
      let minX = Infinity;
      let maxX = -Infinity;
      for (let v = 0; v < pos.count; v += 1) {
        vertex.fromBufferAttribute(pos, v).applyMatrix4(ribbon.matrixWorld);
        if (vertex.x < minX) {
          minX = vertex.x;
          leftIdx = v;
        }
        if (vertex.x > maxX) {
          maxX = vertex.x;
          rightIdx = v;
        }
      }

      tex.updateMatrix();
      const leftUv = tex.transformUv(
        new THREE.Vector2(uvAttr.getX(leftIdx), uvAttr.getY(leftIdx)),
      );
      const rightUv = tex.transformUv(
        new THREE.Vector2(uvAttr.getX(rightIdx), uvAttr.getY(rightIdx)),
      );
      expect(leftUv.x).toBeCloseTo(0, 5);
      expect(rightUv.x).toBeCloseTo(1, 5);
      expect(leftUv.x).toBeLessThan(rightUv.x);
    }

    room.dispose();
  });

  it('scales NeuralVortexRoom particles (3,000 eco vs 6,000 high) including live eco <-> high switches and shockwaves', () => {
    const ecoRoom = createRoom('vortex');
    const ecoScene = new THREE.Scene();
    ecoRoom.build(ecoScene, 'eco');
    const ecoPoints = ecoScene.getObjectByName(
      'NeuralVortexParticles',
    ) as THREE.Points;
    const ecoPosAttr = ecoPoints.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    expect(ecoPosAttr.count).toBe(6000);
    expect(ecoPoints.geometry.drawRange.count).toBe(3000);

    const offRangeInitialX = ecoPosAttr.getX(4500);
    ecoRoom.update(0.016, 0.5, makePlayerState({ x: 3, z: 0 }), 'eco');
    expect(ecoPoints.geometry.drawRange.count).toBe(3000);
    expect(ecoPosAttr.getX(4500)).toBe(offRangeInitialX);

    // Live eco -> high switch expands drawRange to 6,000 and simulates upper-half particles
    ecoRoom.update(0.016, 0.516, makePlayerState({ x: 3, z: 0 }), 'high');
    expect(ecoPoints.geometry.drawRange.count).toBe(6000);
    expect(ecoPosAttr.getX(4500)).not.toBe(offRangeInitialX);

    // Live high -> eco switch drops drawRange back to 3,000
    ecoRoom.update(0.016, 0.532, makePlayerState({ x: 3, z: 0 }), 'eco');
    expect(ecoPoints.geometry.drawRange.count).toBe(3000);
    ecoRoom.dispose();

    const highRoom = createRoom('vortex');
    const highScene = new THREE.Scene();
    highRoom.build(highScene, 'high');
    const highPoints = highScene.getObjectByName(
      'NeuralVortexParticles',
    ) as THREE.Points;
    const posAttr = highPoints.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    expect(posAttr.count).toBe(6000);
    expect(highPoints.geometry.drawRange.count).toBe(6000);

    highRoom.setParam('swarmMode', 'NET BURST');
    highRoom.setParam('turbulence', 1.6);
    expect(highRoom.getParams()).toEqual({
      swarmMode: 'NET BURST',
      turbulence: 1.6,
    });

    // Baseline frame without pulse
    highRoom.update(0.016, 1.0, makePlayerState({ x: 3, z: 0, lastPulseAge: 10 }), 'high');
    const beforeX = posAttr.getX(0);

    // Inject radial electromagnetic shockwave from mascot jump near particles
    highRoom.update(
      0.016,
      1.016,
      makePlayerState({ x: 3, y: 0.4, z: 0, vx: 6, lastPulseX: 3, lastPulseZ: 0, lastPulseAge: 0.01 }),
      'high',
    );
    expect(posAttr.getX(0)).not.toBe(beforeX);

    highRoom.dispose();
  });

  it('explodes CyberfixRigRoom sub-parts along local normals and bounces spring crates on mascot bump', () => {
    const room = createRoom('cyberfix');
    const scene = new THREE.Scene();
    room.build(scene, 'high');

    const rigPivot = scene.getObjectByName('CyberfixVisorRig')!;
    const firstChild = rigPivot.children[2]; // first explodable sub-part
    const restDist = firstChild.position.length();

    room.setParam('explodeAssembly', 1.0);
    room.setParam('wireframe', true);
    room.update(0.25, 0.5, makePlayerState({ x: 0, z: 7.8 }), 'high');

    expect(room.getParams()).toEqual({
      explodeAssembly: 1.0,
      wireframe: true,
    });
    expect(firstChild.position.length()).toBeGreaterThan(restDist + 0.5);

    // Bump crate 0 anchored at (-5.6, -2.8)
    const crate = scene.getObjectByName('SpringCrate_0')!;
    const homeX = crate.position.x;
    const homeZ = crate.position.z;

    room.update(
      0.016,
      0.55,
      makePlayerState({ x: -5.3, z: -2.8, vx: -5.0 }),
      'high',
    );
    room.update(0.05, 0.6, makePlayerState({ x: -5.3, z: -2.8 }), 'high');

    const displaced = Math.hypot(crate.position.x - homeX, crate.position.z - homeZ);
    expect(displaced).toBeGreaterThan(0.1);

    // Step away and let damped spring pull crate back toward home anchor
    const farPlayer = makePlayerState({ x: 0, z: 7.8 });
    for (let i = 0; i < 40; i += 1) {
      room.update(0.05, 0.65 + i * 0.05, farPlayer, 'high');
    }
    const settledDist = Math.hypot(crate.position.x - homeX, crate.position.z - homeZ);
    expect(settledDist).toBeLessThan(0.15);

    room.dispose();
  });

  it('animates NetrunnerSignalRoom CRT waveforms and orbiting capability badges', () => {
    const room = createRoom('signal');
    const scene = new THREE.Scene();
    room.build(scene, 'high');

    const badge = scene.getObjectByName('CapabilityBadge_GLSL')!;
    const initialX = badge.position.x;

    const crt = scene.getObjectByName('CrtMonitor_0')!;
    const waveLine = crt.children.find((c) => c instanceof THREE.Line) as THREE.Line;
    const waveAttr = waveLine.geometry.getAttribute('position') as THREE.BufferAttribute;

    room.update(0.016, 0.0, makePlayerState({ x: 0, z: 7.5 }), 'high');
    const waveY0 = waveAttr.getY(6);

    room.update(0.016, 1.4, makePlayerState({ x: 0, z: 7.5 }), 'high');
    expect(badge.position.x).not.toBe(initialX);
    expect(waveAttr.getY(6)).not.toBe(waveY0);

    room.dispose();
  });

  it('keeps return gates clear of spawn camera sightlines across all 5 exhibit rooms and keeps NexusHub gantry clear of portal signage', () => {
    const exhibitRooms: RoomId[] = ['akira', 'katana', 'vortex', 'cyberfix', 'signal'];
    const raycaster = new THREE.Raycaster();

    for (const id of exhibitRooms) {
      const room = createRoom(id);
      const scene = new THREE.Scene();
      room.build(scene, 'high');
      scene.updateMatrixWorld(true);

      const gate = scene.getObjectByName('PortalGate_00');
      expect(gate).toBeDefined();

      // Default spawn camera from CameraRig: yaw=0 behind mascot facing -Z
      const camPos = new THREE.Vector3(
        room.spawn.x,
        1.15 + Math.sin(0.42) * 8.5,
        room.spawn.z + Math.cos(0.42) * 8.5,
      );
      const mascotTarget = new THREE.Vector3(room.spawn.x, 0.9, room.spawn.z);
      const centerpieceTarget = new THREE.Vector3(0, 2.4, 0);

      for (const target of [mascotTarget, centerpieceTarget]) {
        const dir = target.clone().sub(camPos).normalize();
        const maxDist = camPos.distanceTo(target);
        raycaster.set(camPos, dir);
        raycaster.far = maxDist;
        const hits = raycaster.intersectObject(gate!, true);
        expect(hits).toHaveLength(0);
      }

      // Return gate pillars and trigger zone remain inside room bounds
      for (const portal of room.portals) {
        if (room.bounds.kind === 'circle') {
          expect(Math.hypot(portal.x, portal.z)).toBeLessThanOrEqual(
            room.bounds.radius - PLAYER_RADIUS,
          );
        } else {
          expect(Math.abs(portal.x)).toBeLessThanOrEqual(
            room.bounds.halfWidth - PLAYER_RADIUS,
          );
          expect(Math.abs(portal.z)).toBeLessThanOrEqual(
            room.bounds.halfDepth - PLAYER_RADIUS,
          );
        }
      }

      room.dispose();
    }

    // Verify NexusHub gantry struts, collars, and cables clear every portal sign & opening
    const nexus = createRoom('nexus');
    const nexusScene = new THREE.Scene();
    nexus.build(nexusScene, 'high');
    nexusScene.updateMatrixWorld(true);

    const gantry = nexusScene.getObjectByName('GantryAndCables')!;
    expect(gantry).toBeDefined();
    const gantryBox = new THREE.Box3();
    const portalBox = new THREE.Box3();
    const gantryMeshes: THREE.Mesh[] = [];
    gantry.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        gantryMeshes.push(obj);
      }
    });
    expect(gantryMeshes.length).toBeGreaterThan(0);

    for (const code of ['01', '02', '03', '04', '05']) {
      const gate = nexusScene.getObjectByName(`PortalGate_${code}`)!;
      expect(gate).toBeDefined();
      portalBox.setFromObject(gate);
      for (const gm of gantryMeshes) {
        gantryBox.setFromObject(gm);
        expect(gantryBox.intersectsBox(portalBox)).toBe(false);
      }
    }

    nexus.dispose();
  });

  it('keeps NetrunnerSignalRoom CRT casings/bezels separated via 2D SAT and orbiting badges clear of gantry', () => {
    const room = createRoom('signal');
    const scene = new THREE.Scene();
    room.build(scene, 'high');
    scene.updateMatrixWorld(true);

    type Rect2D = { cx: number; cz: number; ux: number; uz: number; vx: number; vz: number; hw: number; hd: number };
    const satOverlaps = (a: Rect2D, b: Rect2D): boolean => {
      const axes = [
        [a.ux, a.uz],
        [a.vx, a.vz],
        [b.ux, b.uz],
        [b.vx, b.vz],
      ];
      const dx = b.cx - a.cx;
      const dz = b.cz - a.cz;
      for (const [ax, az] of axes) {
        const dist = Math.abs(dx * ax + dz * az);
        const rA = a.hw * Math.abs(a.ux * ax + a.uz * az) + a.hd * Math.abs(a.vx * ax + a.vz * az);
        const rB = b.hw * Math.abs(b.ux * ax + b.uz * az) + b.hd * Math.abs(b.vx * ax + b.vz * az);
        if (dist >= rA + rB) {
          return false;
        }
      }
      return true;
    };

    const monitorRects: Rect2D[] = [];
    for (let i = 0; i < 5; i += 1) {
      const crt = scene.getObjectByName(`CrtMonitor_${i}`)!;
      expect(crt).toBeDefined();
      const yaw = crt.rotation.y;
      const ux = Math.cos(yaw);
      const uz = -Math.sin(yaw);
      const vx = Math.sin(yaw);
      const vz = Math.cos(yaw);
      // Full outer envelope covering bezel width (2.18) and rear casing-to-bezel depth (0.74)
      monitorRects.push({
        cx: crt.position.x,
        cz: crt.position.z,
        ux,
        uz,
        vx,
        vz,
        hw: 1.09,
        hd: 0.38,
      });

      // Verify waveform peak stays inside oscilloscope frame (1.91..2.49) and EQ bars stay below frame (<= 1.88)
      const waveLine = crt.children.find((c) => c instanceof THREE.Line) as THREE.Line;
      expect(waveLine.position.y).toBeCloseTo(2.2, 3);
      const eqHolder = crt.children.find((c) => c instanceof THREE.Group) as THREE.Group;
      expect(eqHolder.position.y).toBeCloseTo(1.66, 3);
    }

    for (let i = 0; i < monitorRects.length; i += 1) {
      for (let j = i + 1; j < monitorRects.length; j += 1) {
        expect(satOverlaps(monitorRects[i], monitorRects[j])).toBe(false);
      }
    }

    // Check orbiting CapabilityBadges stay clear of all GantryAndCables geometry across full orbit
    const gantry = scene.getObjectByName('GantryAndCables')!;
    const gantryBoxes: THREE.Box3[] = [];
    gantry.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        gantryBoxes.push(new THREE.Box3().setFromObject(obj));
      }
    });

    const badgeNames = ['THREE.JS', 'GLSL', 'CYBER UI', 'MOTION', '3D SYSTEMS'].map(
      (l) => `CapabilityBadge_${l}`,
    );
    const badgeBox = new THREE.Box3();
    for (let step = 0; step < 24; step += 1) {
      room.update(0.05, (step / 24) * ((Math.PI * 2) / 0.28), makePlayerState({ x: 0, z: 7.5 }), 'high');
      scene.updateMatrixWorld(true);
      for (const name of badgeNames) {
        const badge = scene.getObjectByName(name)!;
        expect(badge.position.y).toBeGreaterThanOrEqual(5.9 - 0.19);
        badgeBox.setFromObject(badge);
        for (const gb of gantryBoxes) {
          expect(badgeBox.intersectsBox(gb)).toBe(false);
        }
      }
    }

    room.dispose();
  });

  it('scales CyberRain drawRange dynamically on live eco <-> high toggles', () => {
    const room = createRoom('nexus');
    const scene = new THREE.Scene();
    room.build(scene, 'eco');

    const rainLines = scene
      .getObjectByName('CyberRain')!
      .children.find((c) => c instanceof THREE.LineSegments) as THREE.LineSegments;
    const ecoDrawCount = rainLines.geometry.drawRange.count;
    expect(ecoDrawCount).toBe(180 * 2);

    room.update(0.016, 0.1, makePlayerState(), 'high');
    expect(rainLines.geometry.drawRange.count).toBe(420 * 2);

    room.update(0.016, 0.2, makePlayerState(), 'eco');
    expect(rainLines.geometry.drawRange.count).toBe(180 * 2);

    room.dispose();
  });

  it('tags flat floor pads, tempo plates, hazard trim, and conduit strips as walkableFloor for click-to-move', () => {
    const nexus = createRoom('nexus');
    const nexusScene = new THREE.Scene();
    nexus.build(nexusScene, 'high');

    const jumpPad = nexusScene.getObjectByName('CyberJumpPad')!;
    let jumpPadMeshes = 0;
    jumpPad.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        jumpPadMeshes += 1;
        expect(obj.userData.walkableFloor).toBe(true);
      }
    });
    expect(jumpPadMeshes).toBeGreaterThan(0);

    const conduitStrips: THREE.Mesh[] = [];
    nexusScene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh &&
        obj.geometry instanceof THREE.PlaneGeometry &&
        Math.abs(obj.position.y - 0.014) < 0.002
      ) {
        conduitStrips.push(obj);
      }
    });
    expect(conduitStrips.length).toBeGreaterThan(0);
    for (const strip of conduitStrips) {
      expect(strip.userData.walkableFloor).toBe(true);
    }

    const hazardTrim = nexusScene.getObjectByName('HazardTrim');
    if (hazardTrim) {
      hazardTrim.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          expect(obj.userData.walkableFloor).toBe(true);
        }
      });
    }
    nexus.dispose();

    const katana = createRoom('katana');
    const katanaScene = new THREE.Scene();
    katana.build(katanaScene, 'high');
    const tempoMeshes: THREE.Mesh[] = [];
    katanaScene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh &&
        ((obj.geometry instanceof THREE.CylinderGeometry && Math.abs(obj.position.y - 0.04) < 0.002) ||
          (obj.geometry instanceof THREE.TorusGeometry && Math.abs(obj.position.y - 0.09) < 0.002))
      ) {
        tempoMeshes.push(obj);
      }
    });
    expect(tempoMeshes.length).toBeGreaterThan(0);
    for (const mesh of tempoMeshes) {
      expect(mesh.userData.walkableFloor).toBe(true);
    }
    katana.dispose();

    const signal = createRoom('signal');
    const signalScene = new THREE.Scene();
    signal.build(signalScene, 'high');
    const signalTrim = signalScene.getObjectByName('HazardTrim')!;
    expect(signalTrim).toBeDefined();
    signalTrim.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        expect(obj.userData.walkableFloor).toBe(true);
      }
    });
    signal.dispose();
  });
});
