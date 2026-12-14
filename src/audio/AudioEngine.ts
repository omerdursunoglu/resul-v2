import { BiomeId } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private envGain: GainNode | null = null;
  private lavaGain: GainNode | null = null;
  private coreHumGain: GainNode | null = null;

  private muted = false;
  private musicStarted = false;
  private bossMode = false;
  private ambientOsc1: OscillatorNode | null = null;
  private ambientOsc2: OscillatorNode | null = null;
  private bossInterval: number | null = null;
  private volume = 0.45;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.22;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.72;
    this.sfxGain.connect(this.masterGain);

    this.envGain = this.ctx.createGain();
    this.envGain.gain.value = 0.18;
    this.envGain.connect(this.masterGain);

    this.startAmbientMusic();
    this.startEnvironmentalBeds();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateSpatialEnvironment(biomeId: BiomeId, distToCore: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.coreHumGain) {
      const coreMix = Math.max(0, 1 - distToCore / 38) * 0.24;
      this.coreHumGain.gain.setTargetAtTime(coreMix, now, 0.3);
    }
    if (this.lavaGain) {
      const lavaMix = biomeId === 'infernal_lands' || biomeId === 'dragon_valley' ? 0.35 : 0.03;
      this.lavaGain.gain.setTargetAtTime(lavaMix, now, 0.4);
    }
  }

  public setBossMusic(active: boolean): void {
    if (this.bossMode === active) return;
    this.bossMode = active;
    if (!this.ctx || !this.musicGain) return;

    if (active) {
      this.musicGain.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.5);
      if (this.ambientOsc2) {
        this.ambientOsc2.frequency.setTargetAtTime(82.41, this.ctx.currentTime, 0.4);
      }
      if (!this.bossInterval) {
        this.bossInterval = window.setInterval(() => {
          if (this.bossMode && !this.muted) {
            this.playWarDrum();
          }
        }, 620);
      }
    } else {
      this.musicGain.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.8);
      if (this.ambientOsc2) {
        this.ambientOsc2.frequency.setTargetAtTime(73.42, this.ctx.currentTime, 0.6);
      }
      if (this.bossInterval) {
        clearInterval(this.bossInterval);
        this.bossInterval = null;
      }
    }
  }

  private startAmbientMusic(): void {
    if (!this.ctx || !this.musicGain || this.musicStarted) return;
    this.musicStarted = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.connect(this.musicGain);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 55.0;
    const g1 = this.ctx.createGain();
    g1.gain.value = 0.24;
    osc1.connect(g1).connect(filter);
    osc1.start();

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 73.42;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.34;
    osc2.connect(g2).connect(filter);
    osc2.start();

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.14;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    this.ambientOsc1 = osc1;
    this.ambientOsc2 = osc2;
  }

  private startEnvironmentalBeds(): void {
    if (!this.ctx || !this.envGain) return;

    // Loopable pink-ish wind + volcanic noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.5;
    }

    // Wind stream
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.8;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.16;
    windSrc.connect(windFilter).connect(windGain).connect(this.envGain);
    windSrc.start();

    // Volcanic lava rumble
    const lavaSrc = this.ctx.createBufferSource();
    lavaSrc.buffer = buf;
    lavaSrc.loop = true;
    const lavaFilter = this.ctx.createBiquadFilter();
    lavaFilter.type = 'lowpass';
    lavaFilter.frequency.value = 180;
    this.lavaGain = this.ctx.createGain();
    this.lavaGain.gain.value = 0.04;
    lavaSrc.connect(lavaFilter).connect(this.lavaGain).connect(this.envGain);
    lavaSrc.start();

    // Sanctuary Core crystalline harmonic hum
    const coreOsc = this.ctx.createOscillator();
    coreOsc.type = 'sine';
    coreOsc.frequency.value = 220;
    this.coreHumGain = this.ctx.createGain();
    this.coreHumGain.gain.value = 0.12;
    coreOsc.connect(this.coreHumGain).connect(this.envGain);
    coreOsc.start();
  }

  private playWarDrum(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.25);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain).connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playFootstep(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    this.playNoiseBurst(0.055, 320 + Math.random() * 140, 0.065);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.05);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playSpell(element: string): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (element === 'arcane' || element === 'chrono') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(element === 'chrono' ? 880 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.24);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.27);
    } else if (element === 'lightning') {
      this.playNoiseBurst(0.18, 2200, 0.22);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1100, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (element === 'frost') {
      this.playNoiseBurst(0.28, 3600, 0.18);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.32);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (element === 'fire') {
      this.playNoiseBurst(0.36, 480, 0.32);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.38);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.41);
    } else if (element === 'divine') {
      const freqs = [220, 330, 440, 660];
      freqs.forEach((f, idx) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.5, now + 0.9);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
        osc.connect(g).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 1.15);
      });
      this.playNoiseBurst(0.8, 900, 0.3);
    } else {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.35);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.37);
    }
  }

  public playHit(isCrit = false): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isCrit ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(isCrit ? 320 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.1);
    g.gain.setValueAtTime(isCrit ? 0.16 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playDragonRoar(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.linearRampToValueAtTime(72, now + 0.4);
    osc.frequency.exponentialRampToValueAtTime(42, now + 1.1);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.2);
    this.playNoiseBurst(0.95, 620, 0.24);
  }

  public playLevelUp(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [293.66, 369.99, 440, 587.33].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playLoot(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  private playNoiseBurst(duration: number, cutoff: number, volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start();
  }

  public dispose(): void {
    if (this.bossInterval) clearInterval(this.bossInterval);
    this.ambientOsc1?.stop();
    this.ambientOsc2?.stop();
    void this.ctx?.close();
  }
}
