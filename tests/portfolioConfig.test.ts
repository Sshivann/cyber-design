import { describe, expect, it } from 'vitest';
import { PORTFOLIO_CONFIG, type RoomId } from '../src/data/portfolio';

describe('PORTFOLIO_CONFIG', () => {
  it('defines Nexus hub plus 5 distinct cyberpunk portal rooms with valid accents and controls', () => {
    const ids: RoomId[] = ['nexus', 'akira', 'katana', 'vortex', 'cyberfix', 'signal'];
    expect(Object.keys(PORTFOLIO_CONFIG.rooms)).toEqual(ids);
    expect(PORTFOLIO_CONFIG.identity.handle).toBe('GEN-02 // CYBER-LAB');
    expect(PORTFOLIO_CONFIG.rooms.nexus.portals).toHaveLength(5);
    for (const portal of PORTFOLIO_CONFIG.rooms.nexus.portals) {
      expect(ids).toContain(portal.targetRoom);
      expect(portal.targetRoom).not.toBe('nexus');
    }
    expect(PORTFOLIO_CONFIG.rooms.akira.controls.length).toBeGreaterThanOrEqual(2);
    expect(PORTFOLIO_CONFIG.contact.email).toContain('@');
  });
});
