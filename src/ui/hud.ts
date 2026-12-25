import { PORTFOLIO_CONFIG, type RoomId } from '../data/portfolio';
import { DISTRICT_LAYOUTS, DISTRICT_ORDER } from '../engine/cityLayout';
import type { WorldEngine, WorldSnapshot } from '../engine/worldEngine';
import { createEl, resolveHudMount, ROOM_ORDER, ROOM_SHORT_LABELS } from './dom';

const LEGEND_DIM_DELAY_MS = 4500;
const RADAR_SIZE = 128;
const RADAR_WORLD_SPAN = 108;

const MODAL_KEYBINDS: ReadonlyArray<readonly [string, string]> = [
  ['[WASD / ARROWS]', 'ROAM CITY'],
  ['[SHIFT]', 'CYBER DASH'],
  ['[SPACE]', 'JUMP / DOUBLE BOOST'],
  ['[DRAG / SCROLL]', 'ORBIT / ZOOM'],
  ['[CLICK FLOOR]', 'WALK'],
  ['[CLICK SCREEN]', 'HACK BILLBOARD'],
  ['[E / CLICK]', 'USE KIOSK / INSPECT'],
  ['[N]', 'ATMOSPHERE MOOD'],
  ['[00–05]', 'FAST TRAVEL'],
  ['[M]', 'SFX'],
  ['[ESC]', 'CLOSE'],
];

const LEGEND_ITEMS: ReadonlyArray<readonly [string, string]> = [
  ['[WASD]', 'MOVE'],
  ['[SHIFT]', 'DASH'],
  ['[SPACE]', 'JUMP'],
  ['[CLICK SCREEN]', 'HACK'],
  ['[N]', 'MOOD'],
  ['[E]', 'USE'],
];

/**
 * Renders the non-intrusive chamfered cyber HUD: identity & sector quick-jump bar,
 * audio/quality/help toggles, controls overlay modal, contextual action prompt, and
 * auto-dimming keycap legend.
 */
export class HudController {
  private readonly engine: WorldEngine;
  private readonly mountEl: HTMLElement;
  private readonly shellEl: HTMLDivElement;

  private readonly sectorTitleEl: HTMLSpanElement;
  private readonly sectorSubEl: HTMLSpanElement;
  private readonly sectorButtons = new Map<RoomId, HTMLButtonElement>();

  private readonly sfxBtn: HTMLButtonElement;
  private readonly qualityBtn: HTMLButtonElement;
  private readonly moodBtn: HTMLButtonElement;
  private readonly shardPillEl: HTMLDivElement;
  private readonly shardValueEl: HTMLSpanElement;
  private readonly statusToastEl: HTMLDivElement;
  private readonly helpBtn: HTMLButtonElement;

  private readonly bottomCenterEl: HTMLDivElement;
  private readonly promptBtn: HTMLButtonElement;
  private readonly legendEl: HTMLDivElement;
  private readonly radarEl: HTMLDivElement;
  private readonly radarCanvas: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D | null;

  private modalBackdropEl: HTMLDivElement | null = null;
  private modalKeydownCleanup: (() => void) | null = null;
  private snapshot: WorldSnapshot;
  private legendDimTimer: ReturnType<typeof setTimeout> | null = null;
  private radarRafId: number | null = null;
  private legendDimmed = false;
  private disposed = false;

  private readonly unsubscribe: () => void;
  private readonly cleanupActivityListeners: Array<() => void> = [];

  constructor(engine: WorldEngine, mountEl?: HTMLElement | null) {
    this.engine = engine;
    this.mountEl = resolveHudMount(mountEl);
    this.snapshot = this.engine.getSnapshot();

    this.shellEl = createEl('div', 'hud-shell');
    this.shellEl.dataset.role = 'hud-shell';

    const topBar = createEl('div', 'hud-top');
    const topLeft = createEl('div', 'hud-top-left');
    const identityRow = createEl('div', 'hud-identity-row');

    const identityPanel = createEl('div', 'cyber-panel identity-badge');
    const pip = createEl('span', 'identity-pip');
    pip.setAttribute('aria-hidden', 'true');
    const handleEl = createEl('span', 'identity-handle', PORTFOLIO_CONFIG.identity.handle);
    identityPanel.append(pip, handleEl);

    const sectorPanel = createEl('div', 'cyber-panel sector-badge');
    this.sectorTitleEl = createEl('span', 'sector-badge__title');
    this.sectorSubEl = createEl('span', 'sector-badge__sub');
    sectorPanel.append(this.sectorTitleEl, this.sectorSubEl);

    this.shardPillEl = createEl('div', 'cyber-panel shard-pill');
    this.shardPillEl.dataset.role = 'shard-counter';
    this.shardValueEl = createEl('span', 'shard-pill__value', '0 / 8');
    this.shardPillEl.append(
      createEl('span', 'shard-pill__label', 'SHARDS'),
      this.shardValueEl,
    );

    identityRow.append(identityPanel, sectorPanel, this.shardPillEl);

    const sectorNav = createEl('nav', 'sector-bar');
    sectorNav.setAttribute('aria-label', 'Sector quick-jump');
    for (const id of ROOM_ORDER) {
      const room = PORTFOLIO_CONFIG.rooms[id];
      const chip = createEl('button', 'sector-chip');
      chip.type = 'button';
      chip.dataset.roomId = id;
      chip.title = room.title;
      chip.setAttribute('aria-label', room.title);

      const idxSpan = createEl('span', 'sector-chip__idx', room.index);
      const labelSpan = createEl('span', 'sector-chip__label', ROOM_SHORT_LABELS[id]);
      chip.append(idxSpan, document.createTextNode(' '), labelSpan);
      chip.addEventListener('click', () => {
        this.engine.requestRoomChange(id, true);
      });

      this.sectorButtons.set(id, chip);
      sectorNav.appendChild(chip);
    }

    topLeft.append(identityRow);

    const topRight = createEl('div', 'hud-top-right');

    this.sfxBtn = createEl('button', 'hud-btn');
    this.sfxBtn.type = 'button';
    this.sfxBtn.dataset.action = 'toggle-sfx';
    this.sfxBtn.addEventListener('click', () => {
      this.engine.toggleSfx();
    });

    this.qualityBtn = createEl('button', 'hud-btn');
    this.qualityBtn.type = 'button';
    this.qualityBtn.dataset.action = 'toggle-quality';
    this.qualityBtn.setAttribute('aria-label', 'Toggle render quality');
    this.qualityBtn.addEventListener('click', () => {
      const next = this.snapshot.quality === 'high' ? 'eco' : 'high';
      this.engine.setQuality(next);
    });

    this.moodBtn = createEl('button', 'hud-btn', 'NOIR');
    this.moodBtn.type = 'button';
    this.moodBtn.dataset.action = 'cycle-mood';
    this.moodBtn.setAttribute('aria-label', 'Switch atmosphere mood');
    this.moodBtn.addEventListener('click', () => {
      this.engine.cycleAtmosphereMood?.();
    });

    this.helpBtn = createEl('button', 'hud-btn hud-btn--icon', '?');
    this.helpBtn.type = 'button';
    this.helpBtn.dataset.action = 'toggle-help';
    this.helpBtn.setAttribute('aria-label', 'Controls help');
    this.helpBtn.addEventListener('click', () => {
      this.engine.toggleControlsHelp();
    });

    topRight.append(this.moodBtn, this.sfxBtn, this.qualityBtn, this.helpBtn);
    topBar.append(topLeft, sectorNav, topRight);

    this.bottomCenterEl = createEl('div', 'hud-bottom-center');

    this.promptBtn = createEl('button', 'context-prompt');
    this.promptBtn.type = 'button';
    this.promptBtn.dataset.role = 'context-prompt';
    this.promptBtn.addEventListener('click', () => {
      this.engine.triggerInteract();
    });

    this.legendEl = createEl('div', 'controls-legend');
    this.legendEl.dataset.role = 'controls-legend';
    for (const [keyText, actionText] of LEGEND_ITEMS) {
      const item = createEl('span', 'legend-item');
      item.append(
        createEl('span', 'legend-key', keyText),
        document.createTextNode(` ${actionText}`),
      );
      this.legendEl.appendChild(item);
    }

    this.bottomCenterEl.appendChild(this.legendEl);

    this.radarEl = createEl('div', 'city-radar cyber-panel');
    this.radarEl.dataset.role = 'city-radar';
    this.radarEl.setAttribute('aria-hidden', 'true');
    const radarLabel = createEl('span', 'city-radar__label', 'RADAR // 100M');
    this.radarCanvas = createEl('canvas', 'city-radar__canvas');
    this.radarCanvas.width = RADAR_SIZE;
    this.radarCanvas.height = RADAR_SIZE;
    this.radarCtx = this.radarCanvas.getContext?.('2d') ?? null;
    this.radarEl.append(this.radarCanvas, radarLabel);

    this.statusToastEl = createEl('div', 'hud-toast');
    this.statusToastEl.dataset.role = 'hud-toast';
    this.statusToastEl.setAttribute('role', 'status');
    this.statusToastEl.setAttribute('aria-live', 'polite');

    this.shellEl.append(topBar, this.statusToastEl, this.bottomCenterEl, this.radarEl);
    this.mountEl.appendChild(this.shellEl);

    this.setupLegendAutoDim();
    this.startRadarLoop();

    this.unsubscribe = this.engine.subscribe((snapshot) => {
      this.render(snapshot);
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.unsubscribe();
    if (this.radarRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.radarRafId);
      this.radarRafId = null;
    }
    if (this.legendDimTimer !== null) {
      clearTimeout(this.legendDimTimer);
      this.legendDimTimer = null;
    }
    for (const cleanup of this.cleanupActivityListeners) {
      cleanup();
    }
    this.cleanupActivityListeners.length = 0;
    this.unmountControlsModal();
    this.shellEl.remove();
  }

  private render(snapshot: WorldSnapshot): void {
    if (this.disposed) {
      return;
    }
    this.snapshot = snapshot;
    const room = PORTFOLIO_CONFIG.rooms[snapshot.roomId];

    this.mountEl.style.setProperty('--room-accent', room.accent);
    this.mountEl.style.setProperty('--room-secondary', room.secondary);

    this.sectorTitleEl.textContent = room.title;
    this.sectorSubEl.textContent = room.subtitle;

    for (const [id, chip] of this.sectorButtons) {
      const active = id === snapshot.roomId;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-current', active ? 'page' : 'false');
    }

    this.sfxBtn.textContent = snapshot.sfxEnabled ? 'SFX: ON' : 'SFX: OFF';
    this.sfxBtn.setAttribute('aria-pressed', String(snapshot.sfxEnabled));
    this.sfxBtn.classList.toggle('is-active', snapshot.sfxEnabled);
    this.sfxBtn.classList.toggle('hud-btn--muted', !snapshot.sfxEnabled);

    this.qualityBtn.textContent =
      snapshot.quality === 'high' ? 'QUALITY: HIGH' : 'QUALITY: ECO';
    this.qualityBtn.setAttribute(
      'aria-label',
      `Render quality ${snapshot.quality.toUpperCase()}`,
    );
    this.qualityBtn.classList.toggle('is-active', snapshot.quality === 'high');

    this.helpBtn.setAttribute('aria-expanded', String(snapshot.showControlsHelp));
    this.helpBtn.classList.toggle('is-active', snapshot.showControlsHelp);

    if (snapshot.atmosphereMood) {
      this.moodBtn.hidden = false;
      this.moodBtn.textContent = `ATMOS: ${snapshot.atmosphereMood.toUpperCase()}`;
    } else {
      this.moodBtn.hidden = true;
    }

    if ((snapshot.shardsTotal ?? 0) > 0) {
      this.shardPillEl.hidden = false;
      const got = snapshot.shardsCollected ?? 0;
      const tot = snapshot.shardsTotal ?? 0;
      this.shardValueEl.textContent = `${got} / ${tot}`;
      this.shardPillEl.classList.toggle('is-complete', got >= tot && tot > 0);
    } else {
      this.shardPillEl.hidden = true;
    }

    if (snapshot.statusMessage) {
      this.statusToastEl.textContent = snapshot.statusMessage;
      this.statusToastEl.classList.add('is-visible');
    } else {
      this.statusToastEl.classList.remove('is-visible');
    }

    this.renderContextualPrompt(snapshot, room.title);
    this.legendEl.classList.toggle(
      'is-hidden',
      snapshot.inspecting || snapshot.showControlsHelp,
    );
    this.radarEl.classList.toggle(
      'is-hidden',
      snapshot.inspecting || snapshot.showControlsHelp,
    );

    if (snapshot.showControlsHelp) {
      this.mountControlsModal();
    } else {
      this.unmountControlsModal();
    }
  }

  private renderContextualPrompt(snapshot: WorldSnapshot, roomTitle: string): void {
    let promptLabel: string | null = null;
    if (!snapshot.inspecting) {
      if (snapshot.nearPortal) {
        promptLabel = `[E] JACK IN // ${snapshot.nearPortal.label}`;
      } else if (snapshot.nearKiosk) {
        promptLabel = `[E] USE // ${snapshot.nearKiosk.label}`;
      } else if (snapshot.nearInspect) {
        const inspectTitle = snapshot.nearInspectRoom
          ? PORTFOLIO_CONFIG.rooms[snapshot.nearInspectRoom].title
          : roomTitle;
        promptLabel = `[E] INSPECT // ${inspectTitle}`;
      }
    }

    if (promptLabel) {
      this.promptBtn.textContent = promptLabel;
      if (!this.promptBtn.parentElement) {
        this.bottomCenterEl.insertBefore(this.promptBtn, this.legendEl);
      }
    } else if (this.promptBtn.parentElement) {
      this.promptBtn.remove();
    }
  }

  private mountControlsModal(): void {
    if (this.modalBackdropEl) {
      return;
    }

    const backdrop = createEl('div', 'controls-modal-backdrop');
    backdrop.dataset.role = 'controls-modal-backdrop';
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        this.engine.toggleControlsHelp();
      }
    });

    const modal = createEl('div', 'controls-modal');
    modal.dataset.role = 'controls-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Controls reference');

    const header = createEl('div', 'controls-modal__header');
    const title = createEl('h2', 'controls-modal__title', 'SYSTEM CONTROLS // INPUTS');
    const closeBtn = createEl('button', 'hud-btn', 'CLOSE');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close-help';
    closeBtn.setAttribute('aria-label', 'Close controls help');
    closeBtn.addEventListener('click', () => {
      this.engine.toggleControlsHelp();
    });
    header.append(title, closeBtn);

    const list = createEl('ul', 'controls-modal__list');
    for (const [keys, action] of MODAL_KEYBINDS) {
      const row = createEl('li', 'controls-modal__row');
      row.append(
        createEl('span', 'legend-key', keys),
        document.createTextNode(' '),
        createEl('span', undefined, action),
      );
      list.appendChild(row);
    }

    modal.append(header, list);
    backdrop.appendChild(modal);
    this.shellEl.appendChild(backdrop);
    this.modalBackdropEl = backdrop;

    const getFocusable = () =>
      Array.from(
        modal.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

    const onModalKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') {
        return;
      }
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !modal.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !modal.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onModalKeyDown);
    this.modalKeydownCleanup = () => {
      document.removeEventListener('keydown', onModalKeyDown);
    };

    closeBtn.focus();
  }

  private unmountControlsModal(): void {
    if (!this.modalBackdropEl) {
      return;
    }
    this.modalKeydownCleanup?.();
    this.modalKeydownCleanup = null;
    this.modalBackdropEl.remove();
    this.modalBackdropEl = null;
    if (!this.disposed && this.helpBtn.isConnected) {
      this.helpBtn.focus();
    }
  }

  private setupLegendAutoDim(): void {
    if (typeof window === 'undefined') {
      return;
    }

    const dimNow = () => {
      if (this.disposed || this.legendDimmed) {
        return;
      }
      this.legendDimmed = true;
      this.legendEl.classList.add('is-dimmed');
      if (this.legendDimTimer !== null) {
        clearTimeout(this.legendDimTimer);
        this.legendDimTimer = null;
      }
    };

    this.legendDimTimer = setTimeout(dimNow, LEGEND_DIM_DELAY_MS);

    const onActivity = () => {
      dimNow();
    };
    window.addEventListener('keydown', onActivity, { once: true });
    window.addEventListener('pointerdown', onActivity, { once: true, passive: true });
    this.cleanupActivityListeners.push(
      () => window.removeEventListener('keydown', onActivity),
      () => window.removeEventListener('pointerdown', onActivity),
    );
  }

  private startRadarLoop(): void {
    if (
      !this.radarCtx ||
      typeof requestAnimationFrame !== 'function' ||
      typeof this.engine.getPlayerPosition !== 'function'
    ) {
      return;
    }

    const drawFrame = () => {
      if (this.disposed) {
        return;
      }
      this.drawRadar();
      this.radarRafId = requestAnimationFrame(drawFrame);
    };

    this.drawRadar();
    this.radarRafId = requestAnimationFrame(drawFrame);
  }

  private drawRadar(): void {
    const ctx = this.radarCtx;
    if (!ctx || typeof this.engine.getPlayerPosition !== 'function') {
      return;
    }
    const size = RADAR_SIZE;
    const half = size * 0.5;
    const scale = size / RADAR_WORLD_SPAN;
    const toX = (wx: number) => half + wx * scale;
    const toY = (wz: number) => half + wz * scale;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(4, 6, 15, 0.88)';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(154, 165, 202, 0.34)';
    ctx.lineWidth = 2;
    for (const id of DISTRICT_ORDER) {
      if (id === 'nexus') continue;
      const d = DISTRICT_LAYOUTS[id];
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(0));
      ctx.lineTo(toX(d.centerX), toY(d.centerZ));
      ctx.stroke();
    }

    for (const id of DISTRICT_ORDER) {
      const d = DISTRICT_LAYOUTS[id];
      const meta = PORTFOLIO_CONFIG.rooms[id];
      const active = id === this.snapshot.roomId;
      const dx = toX(d.centerX);
      const dy = toY(d.centerZ);
      ctx.fillStyle = meta.accent;
      ctx.beginPath();
      ctx.arc(dx, dy, active ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    const pos = this.engine.getPlayerPosition();
    const px = toX(pos.x);
    const py = toY(pos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-pos.yaw + Math.PI);
    ctx.fillStyle = '#00f0ff';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
