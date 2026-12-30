import type { SfxEvent, SfxKind } from '@frontenis/shared';
import { MusicEngine, type MusicIntensity, type MusicTrack } from './musicEngine';

export type { MusicIntensity };

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private music = new MusicEngine();

  private muted = false;
  private musicEnabled = true;
  private musicVolume = 0.45;
  private sfxVolume = 0.85;
  private desiredTrack: MusicTrack = 'menu';
  private songListeners = new Set<(info: { name: string; intensity: MusicIntensity }) => void>();
  private chargeOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private chargeFilter: BiquadFilterNode | null = null;
  private chargePeakPlayed = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
    if (muted) {
      this.music.setEnabled(false);
    } else if (this.musicEnabled && this.ctx?.state === 'running') {
      this.music.setEnabled(true);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.syncGains();
    this.music.setEnabled(enabled && !this.muted);
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = Math.min(1, Math.max(0, volume));
    this.syncGains();
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = Math.min(1, Math.max(0, volume));
    this.syncGains();
  }

  public setMusicTrack(track: MusicTrack): void {
    this.desiredTrack = track;
    this.music.setTrack(track);
  }

  public randomizeMatchSong(excludeCurrent = true, intensity?: MusicIntensity): string {
    const song = this.music.selectRandomMatchSong(excludeCurrent, intensity);
    const activeIntensity = this.music.getMatchIntensity();
    for (const listener of this.songListeners) {
      listener({ name: song.name, intensity: activeIntensity });
    }
    return song.name;
  }

  public setMatchIntensity(intensity: MusicIntensity): void {
    const res = this.music.setMatchIntensity(intensity);
    for (const listener of this.songListeners) {
      listener({ name: res.song.name, intensity });
    }
  }

  public getCurrentMatchSongName(): string {
    return this.music.getCurrentMatchSong().name;
  }

  public getMatchIntensity(): MusicIntensity {
    return this.music.getMatchIntensity();
  }

  public subscribeMatchSong(
    listener: (info: { name: string; intensity: MusicIntensity }) => void,
  ): () => void {
    this.songListeners.add(listener);
    listener({ name: this.getCurrentMatchSongName(), intensity: this.getMatchIntensity() });
    return () => {
      this.songListeners.delete(listener);
    };
  }

  /**
   * Zumbido sutil ascendente al cargar un golpe + destello sonoro al llegar a potencia máxima (>=88%).
   */
  public setChargeAudio(active: boolean, level: number): void {
    if (!active || this.muted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') {
      if (this.chargeGain && this.ctx) {
        this.chargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      this.chargePeakPlayed = false;
      return;
    }

    const now = this.ctx.currentTime;
    if (!this.chargeOsc || !this.chargeGain || !this.chargeFilter) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(200, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(750, now);
      gain.gain.setValueAtTime(0, now);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      this.chargeOsc = osc;
      this.chargeFilter = filter;
      this.chargeGain = gain;
    }

    const clamped = Math.min(1, Math.max(0, level));
    this.chargeOsc.frequency.setTargetAtTime(190 + clamped * 340, now, 0.04);
    this.chargeFilter.frequency.setTargetAtTime(520 + clamped * 1300, now, 0.04);
    this.chargeGain.gain.setTargetAtTime(0.035 + clamped * 0.045, now, 0.03);

    if (clamped >= 0.88 && !this.chargePeakPlayed) {
      this.chargePeakPlayed = true;
      this.tone(this.ctx, this.sfxGain, 987.77, now, 0.09, 0.08, 'triangle');
      this.tone(this.ctx, this.sfxGain, 1318.5, now + 0.04, 0.12, 0.075, 'triangle');
    } else if (clamped < 0.72) {
      this.chargePeakPlayed = false;
    }
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.02);
    this.musicGain.gain.setTargetAtTime(
      this.musicEnabled && !this.muted ? this.musicVolume * 0.65 : 0,
      now,
      0.04,
    );
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if (!allowWhenMuted && this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.12;

        const masterGain = ctx.createGain();
        const sfxGain = ctx.createGain();
        const musicGain = ctx.createGain();

        sfxGain.connect(compressor);
        musicGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.sfxGain = sfxGain;
        this.musicGain = musicGain;

        this.music.attach(ctx, musicGain);
        this.music.setTrack(this.desiredTrack);
        this.syncGains();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.musicEnabled && !this.muted && this.desiredTrack !== 'none') {
            this.music.setEnabled(true);
            this.music.start();
          }
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    this.syncGains();
    this.music.setTrack(this.desiredTrack);
    if (ctx.state === 'running' && this.musicEnabled && !this.muted && this.desiredTrack !== 'none') {
      this.music.setEnabled(true);
      this.music.start();
    }
  }

  public play(event: SfxEvent | SfxKind): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const kind = typeof event === 'string' ? event : event.kind;
    const intensity =
      typeof event === 'string' ? 0.8 : Math.min(1, Math.max(0.2, event.intensity ?? 0.8));
    const now = ctx.currentTime;

    switch (kind) {
      case 'hit_smash': {
        // Remate explosivo: golpe profundo + chasquido agudo + brillo armónico
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
        gain.gain.setValueAtTime(0.42 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2200, now);
        lp.frequency.exponentialRampToValueAtTime(260, now + 0.15);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.17);
        this.noiseBurst(ctx, out, now, 0.065, 2400, 0.32 * intensity);
        this.tone(ctx, out, 1046.5, now + 0.015, 0.12, 0.14, 'triangle');
        this.tone(ctx, out, 1567.98, now + 0.045, 0.16, 0.12, 'triangle');
        break;
      }

      case 'hit_perfect': {
        // Golpe perfecto: cuerda tensa + campanilla de quinta estilo Nintendo Sports
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(78, now + 0.09);
        gain.gain.setValueAtTime(0.38 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.11);
        this.noiseBurst(ctx, out, now, 0.045, 1900, 0.24 * intensity);
        this.tone(ctx, out, 880, now + 0.01, 0.1, 0.12, 'triangle');
        this.tone(ctx, out, 1320, now + 0.04, 0.14, 0.1, 'triangle');
        break;
      }

      case 'hit_weak': {
        // Golpe débil: impacto sordo y suave
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(56, now + 0.08);
        gain.gain.setValueAtTime(0.22 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }

      case 'swing_miss': {
        // Abanico al aire por lado incorrecto (Derecha / Revés)
        this.noiseBurst(ctx, out, now, 0.11, 950, 0.18 * intensity);
        this.tone(ctx, out, 210, now, 0.09, 0.11, 'triangle');
        this.tone(ctx, out, 150, now + 0.06, 0.09, 0.1, 'sine');
        break;
      }

      case 'hit_rasante':
      case 'hit_alta':
      case 'hit_effect': {
        // Golpe seco de cuerda/raqueta de frontenis
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'hit_effect' ? 'triangle' : 'sine';
        const base = kind === 'hit_alta' ? 240 : kind === 'hit_effect' ? 320 : 195;
        osc.frequency.setValueAtTime(base * (0.95 + intensity * 0.2), now);
        osc.frequency.exponentialRampToValueAtTime(68, now + 0.085);
        gain.gain.setValueAtTime(0.36 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.1);
        this.noiseBurst(ctx, out, now, 0.04, 1500, 0.2 * intensity);
        break;
      }

      case 'wall_frontis':
      case 'wall_side':
      case 'wall_back': {
        // Sonido hueco y nítido de pelota golpeando pared de cemento
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const freq = kind === 'wall_frontis' ? 165 : kind === 'wall_side' ? 195 : 140;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
        gain.gain.setValueAtTime(0.28 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }

      case 'chapa': {
        // Resonancia metálica de la chapa amarilla
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sawtooth';
        osc2.type = 'square';
        osc1.frequency.setValueAtTime(520, now);
        osc1.frequency.exponentialRampToValueAtTime(280, now + 0.28);
        osc2.frequency.setValueAtTime(780, now);
        osc2.frequency.exponentialRampToValueAtTime(410, now + 0.28);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 640;
        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.32);
        osc2.stop(now + 0.32);
        break;
      }

      case 'bounce': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(44, now + 0.06);
        gain.gain.setValueAtTime(0.18 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.07);
        break;
      }

      case 'pasa': {
        this.tone(ctx, out, 520, now, 0.14, 0.15, 'triangle');
        this.tone(ctx, out, 440, now + 0.15, 0.18, 0.15, 'triangle');
        break;
      }

      case 'point_win': {
        this.tone(ctx, out, 523.25, now, 0.11, 0.18, 'triangle');
        this.tone(ctx, out, 659.25, now + 0.09, 0.11, 0.18, 'triangle');
        this.tone(ctx, out, 783.99, now + 0.18, 0.24, 0.2, 'triangle');
        this.playApplause(ctx, out, now + 0.08, 0.65, 0.09);
        break;
      }

      case 'point_lose': {
        this.tone(ctx, out, 311.13, now, 0.14, 0.16, 'sine');
        this.tone(ctx, out, 246.94, now + 0.14, 0.24, 0.16, 'sine');
        break;
      }

      case 'match_over': {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(ctx, out, f, now + idx * 0.11, 0.26, 0.18, 'triangle');
        });
        this.playApplause(ctx, out, now + 0.12, 1.35, 0.13);
        break;
      }
    }
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    this.tone(ctx, this.sfxGain, 640, ctx.currentTime, 0.045, 0.065, 'sine');
  }

  private playApplause(
    ctx: AudioContext,
    out: AudioNode,
    start: number,
    duration: number,
    volume: number,
  ): void {
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      const env = Math.min(1, t * 8) * Math.pow(1 - t, 1.6);
      // Modulación granular ligera para simular palmas de público
      const mod = 0.65 + 0.35 * Math.sin(i * 0.015) * Math.sin(i * 0.0043);
      data[i] = (Math.random() * 2 - 1) * env * mod;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, start);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(start);
  }

  private tone(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    start: number,
    duration: number,
    volume: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  private noiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    start: number,
    duration: number,
    filterFreq: number,
    volume: number,
  ): void {
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(start);
  }
}

export const soundEngine = new SoundEngine();
