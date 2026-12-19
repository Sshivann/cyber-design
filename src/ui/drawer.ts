import {
  PORTFOLIO_CONFIG,
  type ExhibitControlSpec,
  type RoomId,
  type RoomMeta,
} from '../data/portfolio';
import type {
  RoomParamValue,
  WorldEngine,
  WorldSnapshot,
} from '../engine/worldEngine';
import { createEl, getAdjacentRoomId, resolveHudMount } from './dom';

const TOAST_DURATION_MS = 2200;

function formatParamValue(value: number, step: number): string {
  const stepStr = String(step);
  const dotIdx = stepStr.indexOf('.');
  const decimals = dotIdx >= 0 ? Math.min(3, stepStr.length - dotIdx - 1) : 0;
  return value.toFixed(decimals);
}

/**
 * Chamfered obsidian-glass slide-over drawer displaying active exhibit metadata,
 * live interactive room parameter controls, Prev/Next sector travel, and the
 * Netrunner Signal bio, capability badges, email copy uplink, and social links.
 */
export class InspectDrawer {
  private readonly engine: WorldEngine;
  private readonly mountEl: HTMLElement;
  private readonly drawerEl: HTMLElement;
  private readonly toastEl: HTMLDivElement;

  private renderedRoomId: RoomId | null = null;
  private renderedOpen = false;
  private prevFocusEl: HTMLElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  private readonly unsubscribe: () => void;

  constructor(engine: WorldEngine, mountEl?: HTMLElement | null) {
    this.engine = engine;
    this.mountEl = resolveHudMount(mountEl);

    this.drawerEl = createEl('aside', 'glass-drawer');
    this.drawerEl.dataset.role = 'inspect-drawer';
    this.drawerEl.setAttribute('aria-label', 'Exhibit inspector');
    this.drawerEl.setAttribute('aria-hidden', 'true');
    this.drawerEl.inert = true;
    this.drawerEl.toggleAttribute('inert', true);

    this.toastEl = createEl('div', 'copy-toast');
    this.toastEl.dataset.role = 'copy-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');

    this.mountEl.append(this.drawerEl, this.toastEl);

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
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.drawerEl.remove();
    this.toastEl.remove();
  }

  private render(snapshot: WorldSnapshot): void {
    if (this.disposed) {
      return;
    }

    const room = PORTFOLIO_CONFIG.rooms[snapshot.roomId];
    this.drawerEl.style.setProperty('--room-accent', room.accent);
    this.drawerEl.style.setProperty('--room-secondary', room.secondary);
    this.drawerEl.classList.toggle('is-open', snapshot.inspecting);
    this.drawerEl.setAttribute('aria-hidden', String(!snapshot.inspecting));
    this.drawerEl.inert = !snapshot.inspecting;
    this.drawerEl.toggleAttribute('inert', !snapshot.inspecting);

    if (!snapshot.inspecting) {
      const wasOpen = this.renderedOpen;
      this.renderedOpen = false;
      if (wasOpen && this.prevFocusEl) {
        const target = this.prevFocusEl;
        this.prevFocusEl = null;
        if (target.isConnected && !this.drawerEl.contains(target)) {
          target.focus();
        }
      }
      return;
    }

    const opening = !this.renderedOpen;
    if (opening && typeof document !== 'undefined') {
      const active = document.activeElement;
      this.prevFocusEl =
        active instanceof HTMLElement && !this.drawerEl.contains(active)
          ? active
          : null;
    }

    if (opening || this.renderedRoomId !== room.id) {
      const closeBtn = this.rebuildContent(room);
      this.renderedRoomId = room.id;
      this.renderedOpen = true;
      if (opening) {
        closeBtn.focus();
      }
    }
  }

  private rebuildContent(room: RoomMeta): HTMLButtonElement {
    this.drawerEl.replaceChildren();

    const inner = createEl('div', 'glass-drawer__inner');
    const scroll = createEl('div', 'glass-drawer__scroll');

    // Header
    const header = createEl('header', 'drawer-header');
    header.append(
      createEl('span', 'drawer-index', `SECTOR // ${room.index}`),
      createEl('h2', 'drawer-title', room.title),
      createEl('span', 'drawer-subtitle', room.subtitle),
    );

    // Thesis + tags
    const thesis = createEl('p', 'drawer-thesis', room.thesis);
    const tagsEl = createEl('div', 'drawer-tags');
    for (const tag of room.tags) {
      tagsEl.appendChild(createEl('span', 'drawer-tag', tag));
    }

    scroll.append(header, thesis, tagsEl);

    // Live interactive room controls
    if (room.controls.length > 0) {
      const controlsSection = createEl('section', 'drawer-section');
      controlsSection.appendChild(
        createEl('span', 'drawer-section__label', 'LIVE PARAMETERS'),
      );

      const controlsList = createEl('div', 'drawer-controls');
      const liveParams = this.engine.getRoomParams();
      for (const spec of room.controls) {
        controlsList.appendChild(this.buildControlRow(spec, liveParams[spec.key]));
      }
      controlsSection.appendChild(controlsList);
      scroll.appendChild(controlsSection);
    }

    // Netrunner Signal bio, capability badges, copy email & social links
    if (room.id === 'signal') {
      scroll.appendChild(this.buildSignalProfileSection(room));
      scroll.appendChild(this.buildSignalUplinkSection());
    }

    // Footer: Prev/Next Sector + Close
    const footer = createEl('footer', 'drawer-footer');
    const navRow = createEl('div', 'drawer-nav-row');

    const prevId = getAdjacentRoomId(room.id, -1);
    const nextId = getAdjacentRoomId(room.id, 1);

    const prevBtn = createEl('button', 'hud-btn', '← PREV SECTOR');
    prevBtn.type = 'button';
    prevBtn.dataset.action = 'prev-sector';
    prevBtn.addEventListener('click', () => {
      this.engine.requestRoomChange(prevId, true);
    });

    const nextBtn = createEl('button', 'hud-btn', 'NEXT SECTOR →');
    nextBtn.type = 'button';
    nextBtn.dataset.action = 'next-sector';
    nextBtn.addEventListener('click', () => {
      this.engine.requestRoomChange(nextId, true);
    });

    navRow.append(prevBtn, nextBtn);

    const closeBtn = createEl(
      'button',
      'hud-btn drawer-close-btn',
      'ESC / RETURN TO WORLD',
    );
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close-inspect';
    closeBtn.addEventListener('click', () => {
      this.engine.closeInspect();
    });

    footer.append(navRow, closeBtn);
    inner.append(scroll, footer);
    this.drawerEl.appendChild(inner);
    return closeBtn;
  }

  private buildControlRow(
    spec: ExhibitControlSpec,
    initialRaw: RoomParamValue | undefined,
  ): HTMLDivElement {
    const row = createEl('div', 'control-row');
    row.dataset.controlKey = spec.key;

    if (spec.type === 'range') {
      const initial =
        typeof initialRaw === 'number' && Number.isFinite(initialRaw)
          ? initialRaw
          : spec.defaultValue;

      const head = createEl('div', 'control-row__head');
      const labelEl = createEl('label', undefined, spec.label);
      const inputId = `ctrl-${spec.key}`;
      labelEl.htmlFor = inputId;
      const valueEl = createEl(
        'span',
        'control-row__value',
        formatParamValue(initial, spec.step),
      );
      head.append(labelEl, valueEl);

      const input = createEl('input', 'control-range');
      input.id = inputId;
      input.type = 'range';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(initial);
      input.dataset.paramKey = spec.key;

      const onRangeChange = () => {
        const numeric = Number(input.value);
        if (!Number.isFinite(numeric)) {
          return;
        }
        valueEl.textContent = formatParamValue(numeric, spec.step);
        this.engine.setRoomParam(spec.key, numeric);
      };
      input.addEventListener('input', onRangeChange);
      input.addEventListener('change', onRangeChange);

      row.append(head, input);
      return row;
    }

    if (spec.type === 'toggle') {
      const initial =
        typeof initialRaw === 'boolean' ? initialRaw : spec.defaultValue;
      const inputId = `ctrl-${spec.key}`;

      const wrap = createEl('div', 'control-toggle-wrap');
      const head = createEl('div', 'control-row__head');
      const labelEl = createEl('label', undefined, spec.label);
      labelEl.htmlFor = inputId;
      head.append(labelEl);

      const statusEl = createEl(
        'span',
        'control-row__value',
        initial ? 'ON' : 'OFF',
      );

      const checkbox = createEl('input', 'control-checkbox');
      checkbox.id = inputId;
      checkbox.type = 'checkbox';
      checkbox.checked = initial;
      checkbox.dataset.paramKey = spec.key;
      checkbox.setAttribute('role', 'switch');

      checkbox.addEventListener('change', () => {
        statusEl.textContent = checkbox.checked ? 'ON' : 'OFF';
        this.engine.setRoomParam(spec.key, checkbox.checked);
      });

      const rightSide = createEl('span', 'control-toggle-right');
      rightSide.append(statusEl, checkbox);

      wrap.append(head, rightSide);
      row.appendChild(wrap);
      return row;
    }

    const initial =
      typeof initialRaw === 'string' && spec.options.includes(initialRaw)
        ? initialRaw
        : spec.defaultValue;

    const head = createEl('div', 'control-row__head');
    const selectId = `ctrl-${spec.key}`;
    const labelEl = createEl('label', undefined, spec.label);
    labelEl.htmlFor = selectId;
    head.appendChild(labelEl);

    const select = createEl('select', 'control-select');
    select.id = selectId;
    select.dataset.paramKey = spec.key;
    for (const option of spec.options) {
      const optEl = createEl('option', undefined, option);
      optEl.value = option;
      select.appendChild(optEl);
    }
    select.value = initial;
    select.addEventListener('change', () => {
      this.engine.setRoomParam(spec.key, select.value);
    });

    row.append(head, select);
    return row;
  }

  private buildSignalProfileSection(room: RoomMeta): HTMLElement {
    const section = createEl('section', 'drawer-section');
    section.appendChild(
      createEl('span', 'drawer-section__label', 'NETRUNNER PROFILE'),
    );

    if (room.bio) {
      section.appendChild(createEl('p', 'signal-bio', room.bio));
    }

    if (room.capabilities && room.capabilities.length > 0) {
      const caps = createEl('div', 'signal-capabilities');
      for (const cap of room.capabilities) {
        caps.appendChild(createEl('span', 'capability-pill', cap));
      }
      section.appendChild(caps);
    }

    return section;
  }

  private buildSignalUplinkSection(): HTMLElement {
    const section = createEl('section', 'drawer-section');
    section.appendChild(
      createEl('span', 'drawer-section__label', 'DIRECT SIGNAL // UPLINK'),
    );

    const card = createEl('div', 'signal-uplink-card');
    card.appendChild(
      createEl(
        'span',
        'signal-availability',
        PORTFOLIO_CONFIG.contact.availability,
      ),
    );

    const emailRow = createEl('div', 'signal-email-row');
    const emailEl = createEl(
      'span',
      'signal-email',
      PORTFOLIO_CONFIG.contact.email,
    );
    const copyBtn = createEl(
      'button',
      'hud-btn copy-signal-btn',
      'COPY SIGNAL',
    );
    copyBtn.type = 'button';
    copyBtn.dataset.action = 'copy-signal';
    copyBtn.addEventListener('click', () => {
      void this.copySignalEmail(PORTFOLIO_CONFIG.contact.email);
    });

    emailRow.append(emailEl, copyBtn);
    card.appendChild(emailRow);
    section.appendChild(card);

    const socialsGrid = createEl('div', 'signal-socials');
    for (const social of PORTFOLIO_CONFIG.contact.socials) {
      const link = createEl('a', 'social-link');
      link.href = social.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.append(
        createEl('span', 'social-link__label', social.label),
        createEl('span', 'social-link__handle', social.handle),
      );
      socialsGrid.appendChild(link);
    }
    section.appendChild(socialsGrid);

    return section;
  }

  private async copySignalEmail(email: string): Promise<void> {
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(email);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      copied = this.fallbackCopyText(email);
    }

    if (copied) {
      this.showCopyToast('SIGNAL COPIED');
    } else {
      this.showCopyToast(`SIGNAL: ${email}`);
    }
  }

  private fallbackCopyText(text: string): boolean {
    if (typeof document === 'undefined' || !document.body) {
      return false;
    }
    const execCommand = (
      document as Document & {
        execCommand?: (commandId: string) => boolean;
      }
    ).execCommand;
    if (typeof execCommand !== 'function') {
      return false;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);

    let ok = false;
    try {
      textarea.select();
      ok = Boolean(execCommand.call(document, 'copy'));
    } catch {
      ok = false;
    } finally {
      textarea.remove();
    }
    return ok;
  }

  private showCopyToast(message: string): void {
    if (this.disposed) {
      return;
    }
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastTimer = null;
      this.toastEl.classList.remove('is-visible');
    }, TOAST_DURATION_MS);
  }
}
