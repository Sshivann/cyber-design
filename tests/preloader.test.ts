// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreloaderController } from '../src/ui/preloader';

function setupPreloaderDom(withMockCanvas = true) {
  document.body.innerHTML = `
    <div id="preloader">
      <canvas id="preloader-canvas" width="128" height="128"></canvas>
      <div id="preloader-status">BOOTING SHADERS // SECTOR-00</div>
    </div>
  `;

  const root = document.getElementById('preloader') as HTMLDivElement;
  const canvas = document.getElementById('preloader-canvas') as HTMLCanvasElement;
  const statusEl = document.getElementById('preloader-status') as HTMLDivElement;

  const drawSpies = {
    fillRect: vi.fn(),
    ellipse: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
  };

  if (withMockCanvas) {
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      shadowColor: '',
      shadowBlur: 0,
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      strokeRect: vi.fn(),
      ...drawSpies,
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(canvas, 'getContext').mockReturnValue(mockCtx);
  } else {
    vi.spyOn(canvas, 'getContext').mockReturnValue(null);
  }

  return { root, canvas, statusEl, drawSpies };
}

describe('PreloaderController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('draws the coral-crimson o w o emblem immediately and animates blinks without throwing', () => {
    const { drawSpies } = setupPreloaderDom(true);
    const controller = new PreloaderController();

    expect(drawSpies.fillRect).toHaveBeenCalled();
    expect(drawSpies.ellipse).toHaveBeenCalled();
    expect(drawSpies.stroke).toHaveBeenCalled();

    // Advance across a full blink cycle (~2.8s)
    const callsBefore = drawSpies.lineTo.mock.calls.length;
    vi.advanceTimersByTime(2900);
    expect(drawSpies.lineTo.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(controller.isDismissed()).toBe(false);

    controller.dispose();
  });

  it('obeys the >= 750ms minimum beat before adding .is-hidden and cleans up on transitionend', async () => {
    const { root, statusEl } = setupPreloaderDom(false);
    const controller = new PreloaderController({ fadeDurationMs: 500 });

    vi.advanceTimersByTime(200);
    let resolved = false;
    const dismissPromise = controller.dismiss().then(() => {
      resolved = true;
    });

    // Still inside 750ms beat at 600ms total
    vi.advanceTimersByTime(400);
    await Promise.resolve();
    expect(root.classList.contains('is-hidden')).toBe(false);
    expect(resolved).toBe(false);

    // Reaching 750ms triggers .is-hidden and disables pointer events
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('is-hidden')).toBe(true);
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.style.pointerEvents).toBe('none');
    expect(statusEl.textContent).toContain('SECTOR-00');
    expect(resolved).toBe(false);

    // Dispatch transitionend targeting #preloader
    root.dispatchEvent(new Event('transitionend'));
    await dismissPromise;

    expect(resolved).toBe(true);
    expect(controller.isDismissed()).toBe(true);
    expect(root.style.display).toBe('none');

    controller.dispose();
  });

  it('resolves dismissal via fallback timeout when CSS transitionend does not fire', async () => {
    const { root } = setupPreloaderDom(false);
    const controller = new PreloaderController({ fadeDurationMs: 400 });

    // Simulate slow engine init (> 750ms)
    vi.advanceTimersByTime(900);

    let resolved = false;
    const dismissPromise = controller.dismiss().then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(root.classList.contains('is-hidden')).toBe(true);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(400);
    await dismissPromise;

    expect(resolved).toBe(true);
    expect(controller.isDismissed()).toBe(true);
    expect(root.style.display).toBe('none');

    controller.dispose();
  });

  it('handles missing DOM elements and duplicate dismiss/dispose calls gracefully', async () => {
    document.body.innerHTML = '';
    const controller = new PreloaderController();
    controller.setStatus('TEST');

    await expect(controller.dismiss()).resolves.toBeUndefined();
    await expect(controller.dismiss()).resolves.toBeUndefined();
    expect(controller.isDismissed()).toBe(true);

    expect(() => controller.dispose()).not.toThrow();
  });

  it('preserves a custom status string set before dismiss()', async () => {
    const { root, statusEl } = setupPreloaderDom(false);
    const controller = new PreloaderController({ minDurationMs: 0, fadeDurationMs: 100 });
    controller.setStatus('NEON NEXUS READY // JACKING IN');

    const dismissPromise = controller.dismiss();
    await Promise.resolve();
    expect(statusEl.textContent).toBe('NEON NEXUS READY // JACKING IN');
    root.dispatchEvent(new Event('transitionend'));
    await dismissPromise;
    controller.dispose();
  });
});
