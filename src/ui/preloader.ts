export interface PreloaderOptions {
  root?: HTMLElement | null;
  canvas?: HTMLCanvasElement | null;
  statusEl?: HTMLElement | null;
  minDurationMs?: number;
  fadeDurationMs?: number;
  autoStart?: boolean;
}

const DEFAULT_MIN_DURATION_MS = 750;
const DEFAULT_FADE_DURATION_MS = 480;
const BLINK_CYCLE_SEC = 2.75;
const BLINK_DURATION_SEC = 0.13;
const CORAL_CRIMSON = '#ff2a55';
const HOT_CORE = '#ffd6e2';
const CYBER_CYAN = '#00f0ff';

/**
 * Animates the centered `#preloader-canvas` glowing coral-crimson `o w o` emblem
 * and dissolves `#preloader` cleanly after the >= 750ms minimum beat completes.
 */
export class PreloaderController {
  private readonly root: HTMLElement | null;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly statusEl: HTMLElement | null;
  private readonly minDurationMs: number;
  private readonly fadeDurationMs: number;

  private rafId: number | null = null;
  private minBeatTimerId: ReturnType<typeof setTimeout> | null = null;
  private fadeTimerId: ReturnType<typeof setTimeout> | null = null;
  private transitionCleanup: (() => void) | null = null;

  private startedAt: number | null = null;
  private running = false;
  private hiding = false;
  private dismissed = false;
  private disposed = false;
  private customStatusSet = false;
  private dismissPromise: Promise<void> | null = null;
  private resolveDismiss: (() => void) | null = null;

  constructor(options: PreloaderOptions = {}) {
    const doc = typeof document !== 'undefined' ? document : null;
    this.root =
      options.root !== undefined
        ? options.root
        : (doc?.getElementById('preloader') ?? null);
    this.canvas =
      options.canvas !== undefined
        ? options.canvas
        : ((doc?.getElementById('preloader-canvas') as HTMLCanvasElement | null) ??
          null);
    this.statusEl =
      options.statusEl !== undefined
        ? options.statusEl
        : (doc?.getElementById('preloader-status') ?? null);

    this.minDurationMs = Math.max(
      0,
      options.minDurationMs ?? DEFAULT_MIN_DURATION_MS,
    );
    this.fadeDurationMs = Math.max(
      0,
      options.fadeDurationMs ?? DEFAULT_FADE_DURATION_MS,
    );

    if (this.canvas) {
      if (this.canvas.width <= 0) this.canvas.width = 128;
      if (this.canvas.height <= 0) this.canvas.height = 128;
      try {
        this.ctx = this.canvas.getContext('2d');
      } catch {
        this.ctx = null;
      }
    } else {
      this.ctx = null;
    }

    if (options.autoStart !== false) {
      this.start();
    }
  }

  public start(): void {
    if (this.disposed || this.dismissed || this.running) {
      return;
    }

    this.running = true;
    this.startedAt = this.now();
    this.drawFrame(0);

    if (typeof requestAnimationFrame === 'function') {
      const tick = () => {
        if (!this.running || this.disposed) {
          return;
        }
        const elapsedSec = Math.max(0, (this.now() - (this.startedAt ?? 0)) / 1000);
        this.drawFrame(elapsedSec);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  public setStatus(text: string): void {
    if (this.disposed || !this.statusEl) {
      return;
    }
    this.customStatusSet = true;
    this.statusEl.textContent = text;
  }

  public isDismissed(): boolean {
    return this.dismissed;
  }

  public dismiss(): Promise<void> {
    if (this.dismissed || this.disposed) {
      return Promise.resolve();
    }
    if (this.dismissPromise) {
      return this.dismissPromise;
    }

    if (this.startedAt === null) {
      this.start();
    }

    if (!this.root) {
      this.completeHide();
      return Promise.resolve();
    }

    this.dismissPromise = new Promise<void>((resolve) => {
      this.resolveDismiss = resolve;

      const elapsedMs = Math.max(0, this.now() - (this.startedAt ?? this.now()));
      const remainingMs = Math.max(0, this.minDurationMs - elapsedMs);

      if (remainingMs <= 0) {
        this.beginFadeOut();
        return;
      }

      this.minBeatTimerId = setTimeout(() => {
        this.minBeatTimerId = null;
        this.beginFadeOut();
      }, remainingMs);
    });

    return this.dismissPromise;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopLoop();
    this.clearTimers();
    this.transitionCleanup?.();
    this.transitionCleanup = null;

    if (this.resolveDismiss) {
      const resolve = this.resolveDismiss;
      this.resolveDismiss = null;
      resolve();
    }
  }

  private beginFadeOut(): void {
    if (this.disposed || this.dismissed || this.hiding) {
      return;
    }
    if (!this.root) {
      this.completeHide();
      return;
    }

    this.hiding = true;
    if (this.statusEl && !this.customStatusSet) {
      this.statusEl.textContent = 'LINK ESTABLISHED // SECTOR-00';
    }

    this.root.style.pointerEvents = 'none';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.classList.add('is-hidden');

    const rootEl = this.root;
    const onTransitionEnd = (event: Event) => {
      if (event.target === rootEl) {
        this.completeHide();
      }
    };

    rootEl.addEventListener('transitionend', onTransitionEnd);
    this.transitionCleanup = () => {
      rootEl.removeEventListener('transitionend', onTransitionEnd);
    };

    this.fadeTimerId = setTimeout(() => {
      this.fadeTimerId = null;
      this.completeHide();
    }, this.fadeDurationMs);
  }

  private completeHide(): void {
    if (this.dismissed) {
      return;
    }
    this.dismissed = true;
    this.hiding = false;
    this.stopLoop();
    this.clearTimers();
    this.transitionCleanup?.();
    this.transitionCleanup = null;

    if (this.root) {
      this.root.classList.add('is-hidden');
      this.root.setAttribute('aria-hidden', 'true');
      this.root.style.pointerEvents = 'none';
      this.root.style.display = 'none';
      this.root.dataset.state = 'hidden';
    }

    if (this.resolveDismiss) {
      const resolve = this.resolveDismiss;
      this.resolveDismiss = null;
      resolve();
    }
  }

  private stopLoop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private clearTimers(): void {
    if (this.minBeatTimerId !== null) {
      clearTimeout(this.minBeatTimerId);
      this.minBeatTimerId = null;
    }
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId);
      this.fadeTimerId = null;
    }
  }

  private now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  private drawFrame(elapsedSec: number): void {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas) {
      return;
    }

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / 128;
    const sy = h / 128;

    ctx.save();

    // Pure black background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Subtle CRT scanline strata
    ctx.fillStyle = 'rgba(255, 42, 85, 0.045)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Periodic natural blink + micro-glitch burst
    const cyclePos = elapsedSec % BLINK_CYCLE_SEC;
    const isBlinking = cyclePos >= BLINK_CYCLE_SEC - BLINK_DURATION_SEC;
    const glitchWindow = elapsedSec % 1.92;
    const isGlitching = glitchWindow > 1.82 && glitchWindow < 1.9;
    const glitchOffsetX = isGlitching ? Math.sin(elapsedSec * 170) * 3.2 * sx : 0;
    const flickerAlpha = isGlitching ? 0.78 : 0.94 + 0.06 * Math.sin(elapsedSec * 5.2);

    const eyeY = 53 * sy;
    const leftEyeX = 35 * sx;
    const rightEyeX = 93 * sx;
    const rx = 12.5 * sx;
    const ry = 13.5 * sy;
    const mouthY = 83 * sy;
    const mouthHalfW = 14 * sx;

    const drawFace = (
      color: string,
      offsetX: number,
      alpha: number,
      blur: number,
      drawCoreGlint: boolean,
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isBlinking) {
        ctx.lineWidth = 4.6 * sx;
        for (const ex of [leftEyeX, rightEyeX]) {
          ctx.beginPath();
          ctx.moveTo(ex - rx + offsetX, eyeY + 1.5 * sy);
          ctx.lineTo(ex + rx + offsetX, eyeY + 1.5 * sy);
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = 4.2 * sx;
        for (const ex of [leftEyeX, rightEyeX]) {
          ctx.beginPath();
          ctx.ellipse(ex + offsetX, eyeY, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (drawCoreGlint) {
            ctx.save();
            ctx.fillStyle = HOT_CORE;
            ctx.shadowBlur = 4;
            ctx.beginPath();
            ctx.ellipse(
              ex - 3.2 * sx + offsetX,
              eyeY - 3.8 * sy,
              2.4 * sx,
              2.4 * sy,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Glowing 'w' cyber mouth
      ctx.lineWidth = 3.8 * sx;
      const cx = w * 0.5 + offsetX;
      ctx.beginPath();
      ctx.moveTo(cx - mouthHalfW, mouthY - 3 * sy);
      ctx.lineTo(cx - mouthHalfW * 0.45, mouthY + 5.5 * sy);
      ctx.lineTo(cx, mouthY - 1.2 * sy);
      ctx.lineTo(cx + mouthHalfW * 0.45, mouthY + 5.5 * sy);
      ctx.lineTo(cx + mouthHalfW, mouthY - 3 * sy);
      ctx.stroke();

      ctx.restore();
    };

    // Cyan chromatic micro-glitch echo during brief interference pulse
    if (isGlitching) {
      drawFace(CYBER_CYAN, -glitchOffsetX * 1.15, 0.48, 8, false);
    }

    // Primary glowing coral-crimson 'o w o' face
    drawFace(CORAL_CRIMSON, glitchOffsetX * 0.45, flickerAlpha, 14, true);

    // Subtle horizontal tear slice during glitch burst
    if (isGlitching) {
      const sliceY = (36 + ((Math.floor(elapsedSec * 60) * 19) % 52)) * sy;
      ctx.fillStyle = 'rgba(0, 240, 255, 0.18)';
      ctx.fillRect(10 * sx, sliceY, w - 20 * sx, 2.5 * sy);
    }

    ctx.restore();
  }
}
