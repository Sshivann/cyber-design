import type { RoomId } from '../data/portfolio';

export const ROOM_ORDER: readonly RoomId[] = [
  'nexus',
  'akira',
  'katana',
  'vortex',
  'cyberfix',
  'signal',
];

export const ROOM_SHORT_LABELS: Record<RoomId, string> = {
  nexus: 'NEXUS',
  akira: 'AKIRA',
  katana: 'KATANA',
  vortex: 'VORTEX',
  cyberfix: 'CYBERFIX',
  signal: 'SIGNAL',
};

export function getAdjacentRoomId(current: RoomId, delta: -1 | 1): RoomId {
  const idx = ROOM_ORDER.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx = (safeIdx + delta + ROOM_ORDER.length) % ROOM_ORDER.length;
  return ROOM_ORDER[nextIdx];
}

export function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

export function resolveHudMount(mountEl?: HTMLElement | null): HTMLElement {
  if (mountEl) {
    return mountEl;
  }
  return document.getElementById('hud-root') ?? document.body;
}
