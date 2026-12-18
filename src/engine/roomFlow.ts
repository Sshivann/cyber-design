import type { RoomId } from '../data/portfolio';

export const WARP_DURATION_SECONDS = 0.45;
export const SWAP_MIDPOINT_SECONDS = 0.225;
export const PORTAL_SPAWN_COOLDOWN_SECONDS = 0.9;

/**
 * Coordinates the 450ms portal warp transition, single midpoint room swap at 225ms,
 * and 0.9s post-spawn portal cooldown so spawning near a return gate never loops.
 */
export class RoomTransitionController {
  private active = false;
  private elapsed = 0;
  private swapped = false;
  private cooldown = 0;
  private targetRoom: RoomId | null = null;
  private onSwap: ((id: RoomId) => void) | null = null;

  public canTriggerPortal(): boolean {
    return !this.active && this.cooldown <= 0;
  }

  public isTransitioning(): boolean {
    return this.active;
  }

  public getWarpProgress(): number {
    if (!this.active) {
      return 0;
    }
    return Math.min(1, Math.max(0, this.elapsed / WARP_DURATION_SECONDS));
  }

  public getTargetRoom(): RoomId | null {
    return this.targetRoom;
  }

  public beginTransition(
    target: RoomId,
    onSwap: (id: RoomId) => void,
    forceQuickJump = false,
  ): boolean {
    if (this.active) {
      return false;
    }
    if (!forceQuickJump && this.cooldown > 0) {
      return false;
    }

    this.active = true;
    this.elapsed = 0;
    this.swapped = false;
    this.cooldown = 0;
    this.targetRoom = target;
    this.onSwap = onSwap;
    return true;
  }

  public tick(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    if (!this.active) {
      if (this.cooldown > 0) {
        this.cooldown = Math.max(0, this.cooldown - dt);
      }
      return;
    }

    this.elapsed += dt;

    if (!this.swapped && this.elapsed >= SWAP_MIDPOINT_SECONDS) {
      this.swapped = true;
      const swapCallback = this.onSwap;
      const target = this.targetRoom;
      if (swapCallback && target) {
        swapCallback(target);
      }
    }

    if (this.elapsed >= WARP_DURATION_SECONDS) {
      const overflow = this.elapsed - WARP_DURATION_SECONDS;
      this.active = false;
      this.elapsed = 0;
      this.swapped = false;
      this.targetRoom = null;
      this.onSwap = null;
      this.cooldown = Math.max(0, PORTAL_SPAWN_COOLDOWN_SECONDS - overflow);
    }
  }
}
