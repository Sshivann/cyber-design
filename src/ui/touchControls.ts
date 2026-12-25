import type { WorldEngine, WorldSnapshot } from '../engine/worldEngine';
import { createEl, resolveHudMount } from './dom';

const DEFAULT_MAX_RADIUS = 44;
const DEADZONE = 0.06;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function bindTouchActionButton(
  button: HTMLButtonElement,
  action: () => void,
): () => void {
  let handledByPointerDown = false;

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== undefined && event.button !== 0) {
      return;
    }
    event.preventDefault();
    handledByPointerDown = true;
    action();
  };

  const clearHandled = () => {
    handledByPointerDown = false;
  };

  const onWindowPointerUp = (event: Event) => {
    const target = event.target;
    if (
      typeof Node === 'undefined' ||
      !(target instanceof Node) ||
      (target !== button && !button.contains(target))
    ) {
      handledByPointerDown = false;
    }
  };

  const onClick = (event: MouseEvent) => {
    if (event.detail !== 0 && handledByPointerDown) {
      handledByPointerDown = false;
      return;
    }
    handledByPointerDown = false;
    action();
  };

  button.addEventListener('pointerdown', onPointerDown);
  button.addEventListener('pointercancel', clearHandled);
  button.addEventListener('pointerleave', clearHandled);
  button.addEventListener('click', onClick);
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerup', onWindowPointerUp);
  }

  return () => {
    button.removeEventListener('pointerdown', onPointerDown);
    button.removeEventListener('pointercancel', clearHandled);
    button.removeEventListener('pointerleave', clearHandled);
    button.removeEventListener('click', onClick);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', onWindowPointerUp);
    }
  };
}

/**
 * Floating mobile virtual thumbstick (`nz = -1` forward/up) + `JUMP` and `USE`
 * buttons driving `WorldEngine` on coarse-pointer or narrow viewports.
 */
export class TouchControls {
  private readonly engine: WorldEngine;
  private readonly mountEl: HTMLElement;
  private readonly rootEl: HTMLDivElement;
  private readonly stickEl: HTMLDivElement;
  private readonly knobEl: HTMLDivElement;
  private readonly jumpBtn: HTMLButtonElement;
  private readonly useBtn: HTMLButtonElement;

  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private maxRadius = DEFAULT_MAX_RADIUS;
  private suppressed = false;
  private disposed = false;

  private readonly unsubscribe: () => void;
  private readonly cleanupListeners: Array<() => void> = [];

  constructor(engine: WorldEngine, mountEl?: HTMLElement | null) {
    this.engine = engine;
    this.mountEl = resolveHudMount(mountEl);

    this.rootEl = createEl('div', 'touch-controls');
    this.rootEl.dataset.role = 'touch-controls';

    this.stickEl = createEl('div', 'touch-stick');
    this.stickEl.dataset.role = 'touch-stick';
    this.stickEl.setAttribute('aria-label', 'Movement thumbstick');

    this.knobEl = createEl('div', 'touch-stick__knob');
    this.stickEl.appendChild(this.knobEl);

    const actionsEl = createEl('div', 'touch-actions');
    this.useBtn = createEl('button', 'touch-btn touch-btn--use', 'USE');
    this.useBtn.type = 'button';
    this.useBtn.dataset.action = 'touch-use';

    this.jumpBtn = createEl('button', 'touch-btn touch-btn--jump', 'JUMP');
    this.jumpBtn.type = 'button';
    this.jumpBtn.dataset.action = 'touch-jump';

    actionsEl.append(this.useBtn, this.jumpBtn);
    this.rootEl.append(this.stickEl, actionsEl);
    this.mountEl.appendChild(this.rootEl);

    this.cleanupListeners.push(
      bindTouchActionButton(this.jumpBtn, () => {
        this.engine.triggerJump();
      }),
      bindTouchActionButton(this.useBtn, () => {
        this.engine.triggerInteract();
      }),
    );

    this.attachStickListeners();

    this.unsubscribe = this.engine.subscribe((snapshot) => {
      this.render(snapshot);
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.resetStick();
    this.unsubscribe();
    for (const cleanup of this.cleanupListeners) {
      cleanup();
    }
    this.cleanupListeners.length = 0;
    this.rootEl.remove();
  }

  private render(snapshot: WorldSnapshot): void {
    if (this.disposed) {
      return;
    }
    const suppress = snapshot.inspecting || snapshot.showControlsHelp;
    this.suppressed = suppress;
    this.rootEl.classList.toggle('is-suppressed', suppress);
    this.rootEl.setAttribute('aria-hidden', String(suppress));
    if (suppress) {
      this.resetStick();
    }

    const canInteract =
      !snapshot.inspecting &&
      !snapshot.showControlsHelp &&
      (snapshot.nearPortal !== null || snapshot.nearInspect || Boolean(snapshot.nearKiosk));
    this.useBtn.classList.toggle('is-ready', canInteract);
  }

  private attachStickListeners(): void {
    const onPointerDown = (rawEvent: Event) => {
      if (this.disposed || this.suppressed || this.activePointerId !== null) {
        return;
      }
      const event = rawEvent as PointerEvent;
      if (event.button !== undefined && event.button !== 0) {
        return;
      }
      event.preventDefault();

      const pointerId = event.pointerId ?? 1;
      this.activePointerId = pointerId;

      const rect = this.stickEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.originX = rect.left + rect.width / 2;
        this.originY = rect.top + rect.height / 2;
        this.maxRadius = Math.max(16, Math.min(rect.width, rect.height) * 0.42);
      } else {
        this.originX = event.clientX;
        this.originY = event.clientY;
        this.maxRadius = DEFAULT_MAX_RADIUS;
      }

      try {
        this.stickEl.setPointerCapture?.(pointerId);
      } catch {
        // Synthetic events or non-captured pointers continue via window listeners.
      }

      this.stickEl.classList.add('is-active');
      this.updateStickFromPoint(event.clientX, event.clientY);
    };

    const onPointerMove = (rawEvent: Event) => {
      if (this.activePointerId === null || this.disposed) {
        return;
      }
      const event = rawEvent as PointerEvent;
      const pointerId = event.pointerId ?? 1;
      if (pointerId !== this.activePointerId) {
        return;
      }
      this.updateStickFromPoint(event.clientX, event.clientY);
    };

    const onPointerEnd = (rawEvent: Event) => {
      if (this.activePointerId === null) {
        return;
      }
      const event = rawEvent as PointerEvent;
      const pointerId = event.pointerId ?? 1;
      if (pointerId !== this.activePointerId) {
        return;
      }
      this.resetStick();
    };

    const onBlur = () => {
      this.resetStick();
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.resetStick();
      }
    };

    this.stickEl.addEventListener('pointerdown', onPointerDown);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
      window.addEventListener('blur', onBlur);
      this.cleanupListeners.push(
        () => window.removeEventListener('pointermove', onPointerMove),
        () => window.removeEventListener('pointerup', onPointerEnd),
        () => window.removeEventListener('pointercancel', onPointerEnd),
        () => window.removeEventListener('blur', onBlur),
      );
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
      this.cleanupListeners.push(() => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }
    this.cleanupListeners.push(() => {
      this.stickEl.removeEventListener('pointerdown', onPointerDown);
    });
  }

  private updateStickFromPoint(clientX: number, clientY: number): void {
    const rawDx = clientX - this.originX;
    const rawDy = clientY - this.originY;
    const dist = Math.hypot(rawDx, rawDy);
    const scale = dist > this.maxRadius && dist > 1e-6 ? this.maxRadius / dist : 1;
    const clampedDx = rawDx * scale;
    const clampedDy = rawDy * scale;

    this.knobEl.style.transform = `translate3d(${clampedDx.toFixed(1)}px, ${clampedDy.toFixed(1)}px, 0)`;

    const nx = clamp(clampedDx / this.maxRadius, -1, 1);
    const nz = clamp(clampedDy / this.maxRadius, -1, 1);

    if (Math.hypot(nx, nz) < DEADZONE) {
      this.engine.setTouchMove(0, 0);
      return;
    }

    this.engine.setTouchMove(nx, nz);
  }

  private resetStick(): void {
    if (this.activePointerId !== null) {
      try {
        if (this.stickEl.hasPointerCapture?.(this.activePointerId)) {
          this.stickEl.releasePointerCapture(this.activePointerId);
        }
      } catch {
        // Ignore release errors for synthetic pointer ids.
      }
      this.activePointerId = null;
    }

    this.stickEl.classList.remove('is-active');
    this.knobEl.style.transform = 'translate3d(0px, 0px, 0)';
    this.engine.setTouchMove(0, 0);
  }
}
