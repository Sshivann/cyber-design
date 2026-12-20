export type AudioContextFactory = () => AudioContext | null;

const AMBIENT_GAIN_LINEAR = Math.pow(10, -28 / 20); // ~ -28 dB
const MASTER_GAIN_DEFAULT = 0.85;

function defaultAudioContextFactory(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const AudioCtx =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return null;
  }

  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function safeDisconnect(node: AudioNode | null | undefined): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // Ignore disconnect errors on already-disposed nodes
  }
}

interface AmbientNodes {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

export class CyberAudioEngine {
  private readonly ctxFactory: AudioContextFactory;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientNodes: AmbientNodes | null = null;

  private enabled = true;
  private unlocked = false;
  private disposed = false;

  constructor(ctxFactory?: AudioContextFactory) {
    this.ctxFactory = ctxFactory ?? defaultAudioContextFactory;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;

    if (this.disposed || !this.ctx || !this.masterGain) {
      return;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(
      enabled ? MASTER_GAIN_DEFAULT : 0,
      now + 0.04,
    );

    if (!enabled) {
      this.stopAmbientPad();
    } else if (this.unlocked && this.ctx.state === 'running') {
      this.startAmbientPad();
    }
  }

  public async unlock(): Promise<void> {
    if (this.disposed) {
      return;
    }

    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    if (this.disposed || !this.enabled || ctx.state !== 'running') {
      return;
    }

    this.startAmbientPad();
  }

  public playHover(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'sine',
      startFreq: 860,
      endFreq: 1320,
      startTime: now,
      duration: 0.048,
      peakGain: 0.045,
      exponentialFreq: true,
    });
  }

  public playClick(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: 1180,
      endFreq: 380,
      startTime: now,
      duration: 0.065,
      peakGain: 0.085,
      exponentialFreq: true,
    });

    this.triggerTone({
      ctx,
      destination,
      type: 'sine',
      startFreq: 2200,
      endFreq: 1650,
      startTime: now,
      duration: 0.025,
      peakGain: 0.035,
      exponentialFreq: true,
    });
  }

  public playStep(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: 120 * jitter,
      endFreq: 52,
      startTime: now,
      duration: 0.055,
      peakGain: 0.06,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.045,
      peakGain: 0.045,
      filterType: 'bandpass',
      startFreq: 950 * jitter,
      endFreq: 520,
      q: 2.0,
    });
  }

  public playJump(isDoubleJump = false): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    if (isDoubleJump) {
      this.triggerTone({
        ctx,
        destination,
        type: 'sawtooth',
        startFreq: 340,
        endFreq: 920,
        startTime: now,
        duration: 0.18,
        peakGain: 0.075,
        filterFreqStart: 1100,
        filterFreqEnd: 3000,
        exponentialFreq: true,
      });

      this.triggerNoiseBurst({
        ctx,
        destination,
        startTime: now,
        duration: 0.19,
        peakGain: 0.085,
        filterType: 'bandpass',
        startFreq: 1100,
        endFreq: 2600,
        q: 1.6,
      });
      return;
    }

    this.triggerTone({
      ctx,
      destination,
      type: 'sawtooth',
      startFreq: 210,
      endFreq: 540,
      startTime: now,
      duration: 0.15,
      peakGain: 0.07,
      filterFreqStart: 700,
      filterFreqEnd: 1800,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.11,
      peakGain: 0.04,
      filterType: 'lowpass',
      startFreq: 1200,
      endFreq: 550,
      q: 1.0,
    });
  }

  public playLand(impactSpeed: number): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    const intensity = clamp(Math.abs(impactSpeed) / 18, 0.2, 1.0);

    this.triggerTone({
      ctx,
      destination,
      type: 'sine',
      startFreq: 110 + intensity * 35,
      endFreq: 38,
      startTime: now,
      duration: 0.11 + intensity * 0.04,
      peakGain: 0.08 + intensity * 0.08,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.08 + intensity * 0.05,
      peakGain: 0.045 + intensity * 0.065,
      filterType: 'lowpass',
      startFreq: 520 + intensity * 480,
      endFreq: 180,
      q: 1.1,
    });
  }

  public playPortalWarp(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'sawtooth',
      startFreq: 180,
      endFreq: 740,
      startTime: now,
      duration: 0.42,
      peakGain: 0.085,
      filterFreqStart: 380,
      filterFreqEnd: 2600,
      exponentialFreq: true,
    });

    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: 270,
      endFreq: 1110,
      startTime: now + 0.03,
      duration: 0.39,
      peakGain: 0.06,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.42,
      peakGain: 0.075,
      filterType: 'bandpass',
      startFreq: 420,
      endFreq: 2400,
      q: 2.2,
    });
  }

  public playJumpPad(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'sawtooth',
      startFreq: 165,
      endFreq: 1080,
      startTime: now,
      duration: 0.28,
      peakGain: 0.095,
      filterFreqStart: 620,
      filterFreqEnd: 3200,
      exponentialFreq: true,
    });

    this.triggerTone({
      ctx,
      destination,
      type: 'square',
      startFreq: 330,
      endFreq: 1320,
      startTime: now + 0.02,
      duration: 0.22,
      peakGain: 0.04,
      filterFreqStart: 900,
      filterFreqEnd: 2800,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.25,
      peakGain: 0.09,
      filterType: 'bandpass',
      startFreq: 750,
      endFreq: 2900,
      q: 1.5,
    });
  }

  public playDash(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'sawtooth',
      startFreq: 190,
      endFreq: 68,
      startTime: now,
      duration: 0.22,
      peakGain: 0.095,
      filterFreqStart: 1800,
      filterFreqEnd: 280,
      exponentialFreq: true,
    });

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.22,
      peakGain: 0.11,
      filterType: 'bandpass',
      startFreq: 2400,
      endFreq: 520,
      q: 1.4,
    });
  }

  public playCollectShard(index = 1): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;
    const base = 523.25 * Math.pow(1.06, Math.min(8, Math.max(0, index - 1)));

    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: base,
      endFreq: base * 1.5,
      startTime: now,
      duration: 0.18,
      peakGain: 0.09,
      exponentialFreq: true,
    });
    this.triggerTone({
      ctx,
      destination,
      type: 'sine',
      startFreq: base * 2,
      endFreq: base * 2.5,
      startTime: now + 0.06,
      duration: 0.26,
      peakGain: 0.065,
      exponentialFreq: true,
    });
  }

  public playHackScreen(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.12,
      peakGain: 0.075,
      filterType: 'bandpass',
      startFreq: 3200,
      endFreq: 980,
      q: 2.2,
    });
    this.triggerTone({
      ctx,
      destination,
      type: 'square',
      startFreq: 880,
      endFreq: 440,
      startTime: now + 0.03,
      duration: 0.09,
      peakGain: 0.04,
      exponentialFreq: true,
    });
  }

  public playVending(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'sine',
      startFreq: 660,
      endFreq: 990,
      startTime: now,
      duration: 0.1,
      peakGain: 0.07,
      exponentialFreq: true,
    });
    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: 990,
      endFreq: 1320,
      startTime: now + 0.09,
      duration: 0.16,
      peakGain: 0.06,
      exponentialFreq: true,
    });
  }

  public playSteam(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerNoiseBurst({
      ctx,
      destination,
      startTime: now,
      duration: 0.42,
      peakGain: 0.065,
      filterType: 'highpass',
      startFreq: 1400,
      endFreq: 2600,
      q: 0.8,
    });
  }

  public playPropBump(): void {
    const ready = this.getReadyGraph();
    if (!ready) return;
    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    this.triggerTone({
      ctx,
      destination,
      type: 'triangle',
      startFreq: 175,
      endFreq: 62,
      startTime: now,
      duration: 0.08,
      peakGain: 0.055,
      exponentialFreq: true,
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.stopAmbientPad();
    safeDisconnect(this.masterGain);
    this.masterGain = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignore close errors in headless/restricted environments
        });
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) {
      return null;
    }

    if (this.ctx) {
      return this.ctx;
    }

    try {
      const created = this.ctxFactory();
      if (!created) {
        return null;
      }

      this.ctx = created;
      this.masterGain = created.createGain();
      this.masterGain.gain.value = this.enabled ? MASTER_GAIN_DEFAULT : 0;
      this.masterGain.connect(created.destination);
      return this.ctx;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return null;
    }
  }

  private getReadyGraph(): { ctx: AudioContext; destination: GainNode } | null {
    if (this.disposed || !this.enabled || !this.unlocked) {
      return null;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') {
      return null;
    }

    return { ctx, destination: this.masterGain };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }

    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private startAmbientPad(): void {
    if (this.disposed || !this.enabled || this.ambientNodes) {
      return;
    }

    const ready = this.getReadyGraph();
    if (!ready) {
      return;
    }

    const { ctx, destination } = ready;
    const now = ctx.currentTime;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(55, now); // A1 cyber bass fundamental

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(82.41, now); // E2 fifth harmonic
    oscB.detune.setValueAtTime(4, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(185, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(AMBIENT_GAIN_LINEAR, now + 0.6);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    oscA.start(now);
    oscB.start(now);

    this.ambientNodes = { oscA, oscB, filter, gain };
  }

  private stopAmbientPad(): void {
    const nodes = this.ambientNodes;
    if (!nodes) {
      return;
    }
    this.ambientNodes = null;

    const ctx = this.ctx;
    const stopAt = ctx && ctx.state !== 'closed' ? ctx.currentTime + 0.05 : 0;

    if (ctx && ctx.state !== 'closed') {
      try {
        nodes.gain.gain.cancelScheduledValues(ctx.currentTime);
        nodes.gain.gain.setValueAtTime(nodes.gain.gain.value, ctx.currentTime);
        nodes.gain.gain.linearRampToValueAtTime(0.0001, stopAt);
      } catch {
        // Ignore scheduling errors during teardown
      }
    }

    for (const osc of [nodes.oscA, nodes.oscB]) {
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(nodes.filter);
        safeDisconnect(nodes.gain);
      };
      try {
        osc.stop(stopAt);
      } catch {
        safeDisconnect(osc);
      }
    }
  }

  private triggerTone(options: {
    ctx: AudioContext;
    destination: GainNode;
    type: OscillatorType;
    startFreq: number;
    endFreq: number;
    startTime: number;
    duration: number;
    peakGain: number;
    filterFreqStart?: number;
    filterFreqEnd?: number;
    exponentialFreq?: boolean;
  }): void {
    const {
      ctx,
      destination,
      type,
      startFreq,
      endFreq,
      startTime,
      duration,
      peakGain,
      filterFreqStart,
      filterFreqEnd,
      exponentialFreq = false,
    } = options;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (exponentialFreq && startFreq > 0 && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    } else {
      osc.frequency.linearRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    const gain = ctx.createGain();
    const attack = Math.min(0.012, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    let filter: BiquadFilterNode | null = null;
    if (filterFreqStart !== undefined) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(40, filterFreqStart), startTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, filterFreqEnd ?? filterFreqStart),
        startTime + duration,
      );
      filter.Q.setValueAtTime(1.2, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(destination);

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(filter);
      safeDisconnect(gain);
    };

    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private triggerNoiseBurst(options: {
    ctx: AudioContext;
    destination: GainNode;
    startTime: number;
    duration: number;
    peakGain: number;
    filterType: BiquadFilterType;
    startFreq: number;
    endFreq: number;
    q: number;
  }): void {
    const {
      ctx,
      destination,
      startTime,
      duration,
      peakGain,
      filterType,
      startFreq,
      endFreq,
      q,
    } = options;

    const source = ctx.createBufferSource();
    source.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreq),
      startTime + duration,
    );

    const gain = ctx.createGain();
    const attack = Math.min(0.015, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    source.onended = () => {
      safeDisconnect(source);
      safeDisconnect(filter);
      safeDisconnect(gain);
    };

    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}
