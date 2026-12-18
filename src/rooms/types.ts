import type * as THREE from 'three';
import type { RoomId } from '../data/portfolio';
import type {
  AabbCollider,
  CircleCollider,
  RoomBounds,
  TriggerZone,
} from '../engine/collision';
import type { JumpPad, PlayerState } from '../engine/playerController';

export type QualityMode = 'high' | 'eco';

export type RoomParamValue = number | boolean | string;

export interface InspectCameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface CyberRoom {
  readonly id: RoomId;
  readonly spawn: { x: number; z: number; yaw: number };
  readonly bounds: RoomBounds;
  readonly colliders: (CircleCollider | AabbCollider)[];
  readonly portals: TriggerZone<RoomId>[];
  readonly jumpPads: JumpPad[];
  readonly inspectZone: TriggerZone<'inspect'> | null;
  readonly inspectCamera: InspectCameraPose | null;

  build(scene: THREE.Scene, quality: QualityMode): void;
  update(dt: number, elapsed: number, player: PlayerState, quality: QualityMode): void;
  setParam(key: string, value: RoomParamValue): void;
  getParams(): Record<string, RoomParamValue>;
  dispose(): void;
}
