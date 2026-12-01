import {EnemyState, Vec3} from '../game/types';

interface SpatialHumSlot {
  enemyId: number;
  osc: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: PannerNode;
}

export class SoundEffects {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  // Active charge hum nodes
  private chargeOscA: OscillatorNode | null = null;
  private chargeOscB: OscillatorNode | null = null;
  private chargeFilter: BiquadFilterNode | null = null;
  private chargeGain: GainNode | null = null;

  // Active two-hand EMP harmonic charge hum nodes
  private empOscRoot: OscillatorNode | null = null;
  private empOscFifth: OscillatorNode | null = null;
  private empOscOctave: OscillatorNode | null = null;
  private empFilter: BiquadFilterNode | null = null;
  private empGain: GainNode | null = null;

  // Pooled 3D HRTF spatial drone movement hums (up to 3 nearest active drones)
  private droneHumSlots: SpatialHumSlot[] = [];

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopChargeHum();
      this.stopEmpChargeHum();
      this.stopAllDroneHums();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopChargeHum();
      this.stopEmpChargeHum();
      this.stopAllDroneHums();
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private pitchJitter(): number {
    return 0.93 + Math.random() * 0.14;
  }

  updateListenerPose(pos: Vec3, forward: Vec3, up: Vec3): void {
    if (!this.ctx || this.muted) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    if ('positionX' in listener && listener.positionX) {
      listener.positionX.setValueAtTime(pos.x, now);
      listener.positionY.setValueAtTime(pos.y, now);
      listener.positionZ.setValueAtTime(pos.z, now);
      listener.forwardX.setValueAtTime(forward.x, now);
      listener.forwardY.setValueAtTime(forward.y, now);
      listener.forwardZ.setValueAtTime(forward.z, now);
      listener.upX.setValueAtTime(up.x, now);
      listener.upY.setValueAtTime(up.y, now);
      listener.upZ.setValueAtTime(up.z, now);
    } else if (
      typeof (listener as unknown as {setPosition?: (...a: number[]) => void})
        .setPosition === 'function'
    ) {
      const legacy = listener as unknown as {
        setPosition: (x: number, y: number, z: number) => void;
        setOrientation: (
          fx: number,
          fy: number,
          fz: number,
          ux: number,
          uy: number,
          uz: number
        ) => void;
      };
      legacy.setPosition(pos.x, pos.y, pos.z);
      legacy.setOrientation(
        forward.x,
        forward.y,
        forward.z,
        up.x,
        up.y,
        up.z
      );
    }
  }

  private createSpatialPanner(ctx: AudioContext, pos: Vec3): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.25;
    panner.maxDistance = 18;
    panner.rolloffFactor = 1.15;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 0;
    const now = ctx.currentTime;
    if ('positionX' in panner && panner.positionX) {
      panner.positionX.setValueAtTime(pos.x, now);
      panner.positionY.setValueAtTime(pos.y, now);
      panner.positionZ.setValueAtTime(pos.z, now);
    } else if (
      typeof (panner as unknown as {setPosition?: (...a: number[]) => void})
        .setPosition === 'function'
    ) {
      (
        panner as unknown as {
          setPosition: (x: number, y: number, z: number) => void;
        }
      ).setPosition(pos.x, pos.y, pos.z);
    }
    panner.connect(ctx.destination);
    return panner;
  }

  private getOutputNode(ctx: AudioContext, pos?: Vec3): AudioNode {
    if (!pos) return ctx.destination;
    return this.createSpatialPanner(ctx, pos);
  }

  playShot(hand: 'left' | 'right'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = hand === 'left' ? 760 : 840;
    const pitch = base * this.pitchJitter();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.09);

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(pitch * 0.5, now);
    sub.frequency.exponentialRampToValueAtTime(75, now + 0.08);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    sub.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.1);
    sub.stop(now + 0.1);
  }

  startChargeHum(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.chargeOscA) return;
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(110, now);
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(165, now);

    filter.type = 'bandpass';
    filter.Q.setValueAtTime(4.5, now);
    filter.frequency.setValueAtTime(260, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.08);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    oscA.start(now);
    oscB.start(now);

    this.chargeOscA = oscA;
    this.chargeOscB = oscB;
    this.chargeFilter = filter;
    this.chargeGain = gain;
  }

  updateChargeHum(progress: number): void {
    if (!this.ctx || !this.chargeOscA || !this.chargeOscB || !this.chargeFilter || !this.chargeGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    this.chargeOscA.frequency.setTargetAtTime(110 + p * 340, now, 0.03);
    this.chargeOscB.frequency.setTargetAtTime(165 + p * 510, now, 0.03);
    this.chargeFilter.frequency.setTargetAtTime(260 + p * 1800, now, 0.03);
    this.chargeGain.gain.setTargetAtTime(0.04 + p * 0.065, now, 0.03);
  }

  stopChargeHum(): void {
    if (!this.chargeOscA) return;
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    try {
      if (this.chargeGain && ctx) {
        this.chargeGain.gain.setTargetAtTime(0.0001, now, 0.02);
      }
      this.chargeOscA.stop(now + 0.06);
      this.chargeOscB?.stop(now + 0.06);
    } catch {
      // Ignore already stopped
    }
    this.chargeOscA = null;
    this.chargeOscB = null;
    this.chargeFilter = null;
    this.chargeGain = null;
  }

  playChargedBlast(): void {
    this.stopChargeHum();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.24);

    sub.type = 'sine';
    sub.frequency.setValueAtTime(220, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.26);

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    osc.connect(gain);
    sub.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.28);
    sub.stop(now + 0.28);
  }

  playHit(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320 * this.pitchJitter(), now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playArmorShatter(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.Q.setValueAtTime(2.5, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.2);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.16);
    oGain.gain.setValueAtTime(0.1, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(oGain);
    oGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playExplosionBoom(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);

    // Deep sub-bass punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125 * this.pitchJitter(), now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    subGain.gain.setValueAtTime(0.24, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.4);

    // Filtered debris boom noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(780, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.34);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.17, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.38);
  }

  playShieldPing(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);
    const partials = [740, 1180, 1620];
    partials.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.14);
      gain.gain.setValueAtTime(0.085 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.23);
    });
  }

  playPortalOpen(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.34);
    oscGain.gain.setValueAtTime(0.002, now);
    oscGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.37);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(3.2, now);
    bp.frequency.setValueAtTime(480, now);
    bp.frequency.exponentialRampToValueAtTime(1850, now + 0.28);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.09, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.31);
  }

  playEnemyTelegraph(pos?: Vec3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.12);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playEnemyShot(pos?: Vec3, charged = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx, pos);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = charged ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(charged ? 420 : 580, now);
    osc.frequency.exponentialRampToValueAtTime(charged ? 95 : 175, now + 0.18);
    gain.gain.setValueAtTime(charged ? 0.13 : 0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playDodge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.13);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.setValueAtTime(520, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPlayerHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  playDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [330, 261.63, 196];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  startEmpChargeHum(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.empOscRoot) return;
    const now = ctx.currentTime;
    const oscRoot = ctx.createOscillator();
    const oscFifth = ctx.createOscillator();
    const oscOctave = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscRoot.type = 'sawtooth';
    oscRoot.frequency.setValueAtTime(146.83, now);
    oscFifth.type = 'triangle';
    oscFifth.frequency.setValueAtTime(220.0, now);
    oscOctave.type = 'sine';
    oscOctave.frequency.setValueAtTime(293.66, now);

    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, now);
    filter.frequency.setValueAtTime(340, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.08);

    oscRoot.connect(filter);
    oscFifth.connect(filter);
    oscOctave.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    oscRoot.start(now);
    oscFifth.start(now);
    oscOctave.start(now);

    this.empOscRoot = oscRoot;
    this.empOscFifth = oscFifth;
    this.empOscOctave = oscOctave;
    this.empFilter = filter;
    this.empGain = gain;
  }

  updateEmpChargeHum(progress: number): void {
    if (
      !this.ctx ||
      !this.empOscRoot ||
      !this.empOscFifth ||
      !this.empOscOctave ||
      !this.empFilter ||
      !this.empGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    const rootFreq = 146.83 + p * 180;
    this.empOscRoot.frequency.setTargetAtTime(rootFreq, now, 0.03);
    this.empOscFifth.frequency.setTargetAtTime(rootFreq * 1.498, now, 0.03);
    this.empOscOctave.frequency.setTargetAtTime(rootFreq * 2.0, now, 0.03);
    this.empFilter.frequency.setTargetAtTime(340 + p * 2200, now, 0.03);
    this.empGain.gain.setTargetAtTime(0.045 + p * 0.08, now, 0.03);
  }

  stopEmpChargeHum(): void {
    if (!this.empOscRoot) return;
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    try {
      if (this.empGain && ctx) {
        this.empGain.gain.setTargetAtTime(0.0001, now, 0.02);
      }
      this.empOscRoot.stop(now + 0.06);
      this.empOscFifth?.stop(now + 0.06);
      this.empOscOctave?.stop(now + 0.06);
    } catch {
      // Ignore already stopped
    }
    this.empOscRoot = null;
    this.empOscFifth = null;
    this.empOscOctave = null;
    this.empFilter = null;
    this.empGain = null;
  }

  playEmpShockwaveBoom(): void {
    this.stopEmpChargeHum();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep sub-bass EMP drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.55);
    subGain.gain.setValueAtTime(0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.6);

    // Swept EMP electromagnetic pulse burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.0, now);
    bp.frequency.setValueAtTime(3200, now);
    bp.frequency.exponentialRampToValueAtTime(140, now + 0.42);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.46);

    // Harmonic repulsor ring shimmer
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.4);
      gain.gain.setValueAtTime(0.065 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.43);
    });
  }

  playGestureLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1380, now + 0.055);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  syncSpatialDroneHums(
    enemies: ReadonlyArray<EnemyState>,
    playerPos: Vec3,
    active: boolean
  ): void {
    if (!active || this.muted || !this.ctx) {
      this.stopAllDroneHums();
      return;
    }

    const living = enemies
      .filter((e) => e.aiState !== 'ko' && e.stunTimer <= 0)
      .map((e) => {
        const dx = e.position.x - playerPos.x;
        const dy = e.position.y - playerPos.y;
        const dz = e.position.z - playerPos.z;
        return {e, distSq: dx * dx + dy * dy + dz * dz};
      })
      .sort((a, b) => a.distSq - b.distSq)
      .slice(0, 3);

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const desiredIds = new Set(living.map((item) => item.e.id));

    // Remove hum slots for drones no longer in top 3
    for (let i = this.droneHumSlots.length - 1; i >= 0; i--) {
      const slot = this.droneHumSlots[i];
      if (!desiredIds.has(slot.enemyId)) {
        try {
          slot.gain.gain.setTargetAtTime(0.0001, now, 0.04);
          slot.osc.stop(now + 0.08);
        } catch {
          // Ignore
        }
        this.droneHumSlots.splice(i, 1);
      }
    }

    for (const {e} of living) {
      let slot = this.droneHumSlots.find((s) => s.enemyId === e.id);
      if (!slot) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const panner = this.createSpatialPanner(ctx, e.position);
        osc.type = e.archetype === 'swarmer' ? 'sawtooth' : 'triangle';
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(e.archetype === 'swarmer' ? 360 : 210, now);
        gain.gain.setValueAtTime(0.001, now);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(panner);
        osc.start(now);
        slot = {enemyId: e.id, osc, filter, gain, panner};
        this.droneHumSlots.push(slot);
      }

      const baseFreq = e.archetype === 'swarmer' ? 115 : 74;
      const freqShift = e.aiState === 'windup' ? 1.38 : 1.0;
      slot.osc.frequency.setTargetAtTime(baseFreq * freqShift, now, 0.08);
      slot.gain.gain.setTargetAtTime(
        e.aiState === 'windup' ? 0.026 : 0.016,
        now,
        0.08
      );
      if ('positionX' in slot.panner && slot.panner.positionX) {
        slot.panner.positionX.setTargetAtTime(e.position.x, now, 0.04);
        slot.panner.positionY.setTargetAtTime(e.position.y, now, 0.04);
        slot.panner.positionZ.setTargetAtTime(e.position.z, now, 0.04);
      }
    }
  }

  stopAllDroneHums(): void {
    if (this.droneHumSlots.length === 0) return;
    const now = this.ctx ? this.ctx.currentTime : 0;
    for (const slot of this.droneHumSlots) {
      try {
        if (this.ctx) {
          slot.gain.gain.setTargetAtTime(0.0001, now, 0.02);
        }
        slot.osc.stop(now + 0.05);
      } catch {
        // Ignore already stopped
      }
    }
    this.droneHumSlots = [];
  }

  dispose(): void {
    this.stopChargeHum();
    this.stopEmpChargeHum();
    this.stopAllDroneHums();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
