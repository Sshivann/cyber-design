import { describe, expect, it, vi } from 'vitest';
import { CyberAudioEngine } from '../src/engine/audio';

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

interface MockAudioNode {
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

interface MockOscillatorNode extends MockAudioNode {
  type: OscillatorType;
  frequency: MockAudioParam;
  detune: MockAudioParam;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
}

interface MockGainNode extends MockAudioNode {
  gain: MockAudioParam;
}

interface MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType;
  frequency: MockAudioParam;
  Q: MockAudioParam;
}

interface MockBufferSourceNode extends MockAudioNode {
  buffer: AudioBuffer | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
}

function createMockAudioParam(initial = 0): MockAudioParam {
  return {
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

function createMockAudioContext(initialState: AudioContextState = 'suspended') {
  const oscillators: MockOscillatorNode[] = [];
  const gains: MockGainNode[] = [];
  const filters: MockBiquadFilterNode[] = [];
  const bufferSources: MockBufferSourceNode[] = [];

  const ctx = {
    state: initialState,
    currentTime: 10,
    sampleRate: 44100,
    destination: { maxChannelCount: 2 } as unknown as AudioDestinationNode,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    close: vi.fn(async () => {
      ctx.state = 'closed';
    }),
    createOscillator: vi.fn(() => {
      const osc: MockOscillatorNode = {
        type: 'sine',
        frequency: createMockAudioParam(440),
        detune: createMockAudioParam(0),
        connect: vi.fn().mockReturnThis(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      oscillators.push(osc);
      return osc as unknown as OscillatorNode;
    }),
    createGain: vi.fn(() => {
      const gainNode: MockGainNode = {
        gain: createMockAudioParam(1),
        connect: vi.fn().mockReturnThis(),
        disconnect: vi.fn(),
      };
      gains.push(gainNode);
      return gainNode as unknown as GainNode;
    }),
    createBiquadFilter: vi.fn(() => {
      const filter: MockBiquadFilterNode = {
        type: 'lowpass',
        frequency: createMockAudioParam(350),
        Q: createMockAudioParam(1),
        connect: vi.fn().mockReturnThis(),
        disconnect: vi.fn(),
      };
      filters.push(filter);
      return filter as unknown as BiquadFilterNode;
    }),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => {
      const channelArrays = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: (idx: number) => channelArrays[idx],
      } as unknown as AudioBuffer;
    }),
    createBufferSource: vi.fn(() => {
      const source: MockBufferSourceNode = {
        buffer: null,
        connect: vi.fn().mockReturnThis(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      bufferSources.push(source);
      return source as unknown as AudioBufferSourceNode;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    mock: ctx,
    oscillators,
    gains,
    filters,
    bufferSources,
  };
}

describe('CyberAudioEngine', () => {
  it('never throws or leaves unhandled rejections when AudioContext is unavailable', async () => {
    const engine = new CyberAudioEngine(() => null);

    await expect(engine.unlock()).resolves.toBeUndefined();
    expect(() => {
      engine.playHover();
      engine.playClick();
      engine.playStep();
      engine.playJump();
      engine.playJump(true);
      engine.playLand(12);
      engine.playPortalWarp();
      engine.playJumpPad();
      engine.setEnabled(false);
      engine.setEnabled(true);
      engine.dispose();
    }).not.toThrow();
  });

  it('handles Node/headless default constructor without global AudioContext gracefully', async () => {
    const engine = new CyberAudioEngine();
    expect(engine.isEnabled()).toBe(true);
    await expect(engine.unlock()).resolves.toBeUndefined();
    expect(() => {
      engine.playHover();
      engine.playPortalWarp();
      engine.dispose();
    }).not.toThrow();
  });

  it('does not construct AudioContext inside the constructor', () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const engine = new CyberAudioEngine(factory);

    expect(factory).not.toHaveBeenCalled();
    expect(engine.isEnabled()).toBe(true);
  });

  it('does not create oscillators when setEnabled(false) is active', async () => {
    const { ctx, mock } = createMockAudioContext('running');
    const engine = new CyberAudioEngine(() => ctx);

    engine.setEnabled(false);
    expect(engine.isEnabled()).toBe(false);

    await engine.unlock();
    const oscCallsBeforeTriggers = mock.createOscillator.mock.calls.length;
    const bufferCallsBeforeTriggers = mock.createBufferSource.mock.calls.length;

    engine.playHover();
    engine.playClick();
    engine.playStep();
    engine.playJump();
    engine.playJump(true);
    engine.playLand(8);
    engine.playPortalWarp();
    engine.playJumpPad();

    expect(mock.createOscillator.mock.calls.length).toBe(oscCallsBeforeTriggers);
    expect(mock.createBufferSource.mock.calls.length).toBe(bufferCallsBeforeTriggers);
  });

  it('unlocks a suspended context, starts ambient pad only when enabled, and disposes cleanly', async () => {
    const { ctx, mock, oscillators } = createMockAudioContext('suspended');
    const engine = new CyberAudioEngine(() => ctx);

    await engine.unlock();

    expect(mock.resume).toHaveBeenCalledTimes(1);
    expect(mock.state).toBe('running');
    // Ambient cyber-bass drone oscillators started on unlock when enabled
    expect(oscillators.length).toBeGreaterThan(0);
    expect(oscillators.some((osc) => osc.start.mock.calls.length > 0)).toBe(true);

    // Toggling disabled mutes/stops ambient drone and blocks new SFX
    engine.setEnabled(false);
    const countWhileMuted = mock.createOscillator.mock.calls.length;
    engine.playClick();
    expect(mock.createOscillator.mock.calls.length).toBe(countWhileMuted);

    // Re-enabling restores SFX and ambient pad
    engine.setEnabled(true);
    engine.playHover();
    engine.playJump(true);
    engine.playLand(10);
    engine.playPortalWarp();
    engine.playJumpPad();
    expect(mock.createOscillator.mock.calls.length).toBeGreaterThan(countWhileMuted);

    engine.dispose();
    expect(mock.close).toHaveBeenCalledTimes(1);
    expect(mock.state).toBe('closed');

    // Post-dispose calls are safe no-ops
    const countAfterDispose = mock.createOscillator.mock.calls.length;
    engine.playHover();
    expect(mock.createOscillator.mock.calls.length).toBe(countAfterDispose);
  });

  it('does not start ambient pad on unlock when disabled, and starts it once enabled', async () => {
    const { ctx, mock, oscillators } = createMockAudioContext('suspended');
    const engine = new CyberAudioEngine(() => ctx);

    engine.setEnabled(false);
    await engine.unlock();

    expect(mock.resume).toHaveBeenCalledTimes(1);
    expect(oscillators.length).toBe(0);

    engine.setEnabled(true);
    expect(oscillators.length).toBeGreaterThan(0);
    expect(oscillators.some((osc) => osc.start.mock.calls.length > 0)).toBe(true);

    engine.dispose();
  });
});
