import { describe, expect, it, vi } from 'vitest';
import { RoomTransitionController } from '../src/engine/roomFlow';
import type { RoomId } from '../src/data/portfolio';

describe('RoomTransitionController', () => {
  it('starts idle and allows portal triggers', () => {
    const controller = new RoomTransitionController();

    expect(controller.isTransitioning()).toBe(false);
    expect(controller.getWarpProgress()).toBe(0);
    expect(controller.canTriggerPortal()).toBe(true);
  });

  it('blocks duplicate beginTransition calls while an active warp is in progress', () => {
    const controller = new RoomTransitionController();
    const firstSwap = vi.fn<(id: RoomId) => void>();
    const duplicateSwap = vi.fn<(id: RoomId) => void>();
    const forcedDuplicateSwap = vi.fn<(id: RoomId) => void>();

    expect(controller.beginTransition('akira', firstSwap)).toBe(true);
    expect(controller.isTransitioning()).toBe(true);
    expect(controller.canTriggerPortal()).toBe(false);

    // Both normal and HUD quick-jump calls must be ignored while mid-warp
    expect(controller.beginTransition('katana', duplicateSwap)).toBe(false);
    expect(controller.beginTransition('vortex', forcedDuplicateSwap, true)).toBe(false);

    controller.tick(0.45);
    expect(firstSwap).toHaveBeenCalledTimes(1);
    expect(firstSwap).toHaveBeenCalledWith('akira');
    expect(duplicateSwap).not.toHaveBeenCalled();
    expect(forcedDuplicateSwap).not.toHaveBeenCalled();
  });

  it('swaps once at midpoint (>= 0.225s) and completes at 0.45s', () => {
    const controller = new RoomTransitionController();
    const swapFn = vi.fn<(id: RoomId) => void>();

    expect(controller.beginTransition('katana', swapFn)).toBe(true);

    controller.tick(0.1);
    expect(swapFn).not.toHaveBeenCalled();
    expect(controller.isTransitioning()).toBe(true);
    expect(controller.getWarpProgress()).toBeCloseTo(0.1 / 0.45, 5);

    controller.tick(0.125); // 0.225s exact midpoint
    expect(swapFn).toHaveBeenCalledTimes(1);
    expect(swapFn).toHaveBeenCalledWith('katana');
    expect(controller.isTransitioning()).toBe(true);
    expect(controller.getWarpProgress()).toBeCloseTo(0.5, 5);

    controller.tick(0.1); // 0.325s
    expect(swapFn).toHaveBeenCalledTimes(1);
    expect(controller.isTransitioning()).toBe(true);

    controller.tick(0.125); // 0.45s total
    expect(swapFn).toHaveBeenCalledTimes(1);
    expect(controller.isTransitioning()).toBe(false);
    expect(controller.getWarpProgress()).toBe(0);
  });

  it('enforces a 0.9s post-spawn portal cooldown unless overridden by forceQuickJump', () => {
    const controller = new RoomTransitionController();
    const swap1 = vi.fn<(id: RoomId) => void>();
    const blockedSwap = vi.fn<(id: RoomId) => void>();
    const swap2 = vi.fn<(id: RoomId) => void>();

    expect(controller.beginTransition('cyberfix', swap1)).toBe(true);
    controller.tick(0.225);
    controller.tick(0.225);

    expect(controller.isTransitioning()).toBe(false);
    expect(controller.canTriggerPortal()).toBe(false);

    // Cooldown stays active for 0.9s after spawn/warp completion
    controller.tick(0.85);
    expect(controller.canTriggerPortal()).toBe(false);
    expect(controller.beginTransition('nexus', blockedSwap)).toBe(false);
    expect(blockedSwap).not.toHaveBeenCalled();

    // Remaining cooldown clears once full 0.9s has elapsed
    controller.tick(0.06);
    expect(controller.canTriggerPortal()).toBe(true);
    expect(controller.beginTransition('signal', swap2)).toBe(true);

    controller.tick(0.45);
    expect(swap2).toHaveBeenCalledTimes(1);
    expect(swap2).toHaveBeenCalledWith('signal');

    // Immediately after completing swap2, cooldown is active again, but forceQuickJump bypasses it
    expect(controller.canTriggerPortal()).toBe(false);
    const quickSwap = vi.fn<(id: RoomId) => void>();
    expect(controller.beginTransition('akira', quickSwap, true)).toBe(true);
    expect(controller.isTransitioning()).toBe(true);

    controller.tick(0.45);
    expect(quickSwap).toHaveBeenCalledTimes(1);
    expect(quickSwap).toHaveBeenCalledWith('akira');
  });

  it('handles a single large dt step across both midpoint and completion safely', () => {
    const controller = new RoomTransitionController();
    const swapFn = vi.fn<(id: RoomId) => void>();

    expect(controller.beginTransition('vortex', swapFn)).toBe(true);
    controller.tick(0.6);

    expect(swapFn).toHaveBeenCalledTimes(1);
    expect(swapFn).toHaveBeenCalledWith('vortex');
    expect(controller.isTransitioning()).toBe(false);
    expect(controller.getWarpProgress()).toBe(0);
    // 0.6 - 0.45 = 0.15s of the 0.9s cooldown has elapsed, so 0.75s remains
    expect(controller.canTriggerPortal()).toBe(false);

    controller.tick(0.76);
    expect(controller.canTriggerPortal()).toBe(true);
  });
});
