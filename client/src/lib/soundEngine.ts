import { getBallPhysics, type LightingPreset, type SfxEvent, type SfxKind } from '@frontenis/shared';
import type { MusicPlaybackSnapshot } from '../components/SoundtrackModal';
import { gamepadManager } from '../game/GamepadManager';
import { AudioTrackPlayer } from './audioTrackPlayer';
import { CrowdAudio } from './crowdAudio';
import { MusicEngine, type MusicIntensity, type MusicTrack } from './musicEngine';

export type { MusicIntensity };

interface ListenerPos {
  x: number;
  y: number;
  z: number;
}

interface EventBus {
  target: AudioNode;
  disposeAt: (time: number) => void;
  distFactor: number;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private slapbackSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private music = new MusicEngine();
  private crowd = new CrowdAudio();
  private trackPlayer: AudioTrackPlayer;
  private useSynthFallback = false;
  private lastRallyCount = 0;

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
  private weatherPreset: LightingPreset = 'golden';
  private weatherSource: AudioBufferSourceNode | null = null;
  private weatherHp: BiquadFilterNode | null = null;
  private weatherLp: BiquadFilterNode | null = null;
  private weatherGain: GainNode | null = null;
  private listener: ListenerPos = { x: 5.0, y: 2.2, z: 22.0 };

  constructor() {
    this.trackPlayer = new AudioTrackPlayer((useFallback) => {
      this.useSynthFallback = useFallback;
      this.music.setEnabled(useFallback && this.musicEnabled && !this.muted);
      if (useFallback && this.musicEnabled && !this.muted && this.ctx?.state === 'running') {
        this.music.setTrack(this.desiredTrack);
        this.music.start();
      } else {
        this.music.stop();
      }
      this.notifySongListeners();
    });
    this.trackPlayer.subscribe(() => {
      this.notifySongListeners();
    });
  }

  public setListenerPosition(x: number, y: number, z: number): void {
    this.listener.x = x;
    this.listener.y = y;
    this.listener.z = z;
  }

  private notifySongListeners(): void {
    const name = this.getCurrentMatchSongName();
    const intensity = this.getMatchIntensity();
    for (const listener of this.songListeners) {
      listener({ name, intensity });
    }
  }

  public setCrowdTension(rallyCount: number, inMatch: boolean): void {
    this.lastRallyCount = rallyCount;
    this.crowd.setAmbientTension(inMatch && !this.muted, rallyCount);
  }

  public setWeatherAmbience(preset: LightingPreset): void {
    this.weatherPreset = preset;
    this.syncWeatherAmbience();
  }

  private buildPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 3.0);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
      }
      // Crossfade suave en bordes para bucle sin clic
      const fade = Math.min(2048, Math.floor(length * 0.05));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        const tailIdx = length - fade + i;
        const blended = data[i] * t + data[tailIdx] * (1 - t);
        data[i] = blended;
        data[tailIdx] = blended;
      }
    }
    return buffer;
  }

  private syncWeatherAmbience(): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const wantRain = this.weatherPreset === 'rain' && !this.muted;
    const wantSnow = this.weatherPreset === 'snow' && !this.muted;
    const needSound = wantRain || wantSnow;

    if (needSound && !this.weatherSource) {
      const source = ctx.createBufferSource();
      source.buffer = this.buildPinkNoiseBuffer(ctx);
      source.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 340;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1650;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      source.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      source.start();

      this.weatherSource = source;
      this.weatherHp = hp;
      this.weatherLp = lp;
      this.weatherGain = gain;
    }

    if (!this.weatherGain || !this.weatherHp || !this.weatherLp) return;
    const now = ctx.currentTime;
    if (wantRain) {
      this.weatherHp.frequency.setTargetAtTime(340, now, 0.18);
      this.weatherLp.frequency.setTargetAtTime(1750, now, 0.18);
      this.weatherGain.gain.setTargetAtTime(0.085, now, 0.28);
    } else if (wantSnow) {
      this.weatherHp.frequency.setTargetAtTime(150, now, 0.22);
      this.weatherLp.frequency.setTargetAtTime(480, now, 0.22);
      this.weatherGain.gain.setTargetAtTime(0.048, now, 0.35);
    } else {
      this.weatherGain.gain.setTargetAtTime(0, now, 0.22);
    }
  }

  public playMatchOver(won: boolean): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13, 261.63];
    notes.forEach((f, idx) => {
      this.tone(ctx, out, f, now + idx * 0.11, 0.26, 0.18, 'triangle');
    });
    this.crowd.playMatchOver(won);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
    this.syncWeatherAmbience();
    this.trackPlayer.setMuted(muted);
    this.crowd.setMuted(muted);
    if (muted || !this.useSynthFallback) {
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
    this.trackPlayer.setEnabled(enabled);
    this.music.setEnabled(this.useSynthFallback && enabled && !this.muted);
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = Math.min(1, Math.max(0, volume));
    this.syncGains();
    this.trackPlayer.setVolume(this.musicVolume);
  }

  public setMusicShuffle(shuffle: boolean): void {
    this.trackPlayer.setShuffle(shuffle);
  }

  public setMusicAdaptive(adaptive: boolean): void {
    this.trackPlayer.setAdaptiveMode(adaptive);
  }

  public setPreferredInitialTrack(trackId: string | null): void {
    this.trackPlayer.setPreferredInitialTrack(trackId);
  }

  public playNextTrack(): void {
    this.trackPlayer.advanceTrack(false);
  }

  public playPrevTrack(): void {
    this.trackPlayer.previousTrack();
  }

  public selectTrackById(trackId: string): void {
    this.trackPlayer.selectTrack(trackId, true);
  }

  public toggleMusicPlayPause(): boolean {
    return this.trackPlayer.togglePlayPause();
  }

  public seekMusic(seconds: number): void {
    this.trackPlayer.seek(seconds);
  }

  public getMusicPlaybackSnapshot(): MusicPlaybackSnapshot {
    return this.trackPlayer.getSnapshot();
  }

  public subscribeMusicPlayback(listener: (snap: MusicPlaybackSnapshot) => void): () => void {
    return this.trackPlayer.subscribe(listener);
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = Math.min(1, Math.max(0, volume));
    this.syncGains();
  }

  public setMusicTrack(track: MusicTrack): void {
    this.desiredTrack = track;
    this.trackPlayer.setContextMode(track);
    this.music.setTrack(track);
    if (!this.useSynthFallback) {
      this.music.stop();
    }
  }

  public randomizeMatchSong(excludeCurrent = true, intensity?: MusicIntensity): string {
    const mp3Track = this.trackPlayer.randomizeForMatch(excludeCurrent, intensity);
    this.music.selectRandomMatchSong(excludeCurrent, intensity);
    this.notifySongListeners();
    return this.useSynthFallback ? this.music.getCurrentMatchSong().name : mp3Track.title;
  }

  public setMatchIntensity(intensity: MusicIntensity): void {
    this.trackPlayer.setMatchMood(intensity);
    this.music.setMatchIntensity(intensity);
    this.notifySongListeners();
  }

  public getCurrentMatchSongName(): string {
    if (this.useSynthFallback) {
      return this.music.getCurrentMatchSong().name;
    }
    return this.trackPlayer.getCurrentTrack().title;
  }

  public getMatchIntensity(): MusicIntensity {
    if (this.useSynthFallback) {
      return this.music.getMatchIntensity();
    }
    return this.trackPlayer.getMatchMood();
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
      osc.frequency.setValueAtTime(190, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(680, now);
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
    this.chargeOsc.frequency.setTargetAtTime(175 + clamped * 390, now, 0.035);
    this.chargeFilter.frequency.setTargetAtTime(480 + clamped * 1600, now, 0.035);
    this.chargeGain.gain.setTargetAtTime(0.03 + clamped * 0.055, now, 0.03);

    if (clamped >= 0.88 && !this.chargePeakPlayed) {
      this.chargePeakPlayed = true;
      this.tone(this.ctx, this.sfxGain, 987.77, now, 0.09, 0.085, 'triangle');
      this.tone(this.ctx, this.sfxGain, 1318.5, now + 0.038, 0.12, 0.08, 'triangle');
      if (this.reverbSend) {
        this.tone(this.ctx, this.reverbSend, 1318.5, now + 0.038, 0.12, 0.04, 'sine');
      }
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

  /**
   * Genera una respuesta al impulso estéreo procedural modelando un frontón de concreto real:
   * - Reflexiones tempranas marcadas (frontis + pared izquierda de concreto).
   * - Mayor energía temprana en el canal izquierdo (pared lateral sólida) y cola más aireada a la derecha (abierto).
   * - Decaimiento con absorción progresiva de agudos (~1.85 s).
   */
  private buildCourtImpulseResponse(ctx: AudioContext): AudioBuffer {
    const duration = 1.85;
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const buffer = ctx.createBuffer(2, length, rate);

    const earlyReflections: Array<{ t: number; ampL: number; ampR: number }> = [
      { t: 0.018, ampL: 0.72, ampR: 0.34 }, // pared izquierda cercana
      { t: 0.031, ampL: 0.48, ampR: 0.42 }, // suelo + pared
      { t: 0.048, ampL: 0.62, ampR: 0.56 }, // frontis temprano
      { t: 0.068, ampL: 0.44, ampR: 0.30 }, // rebote esquina izquierda-frontis
      { t: 0.096, ampL: 0.38, ampR: 0.34 }, // primer eco frontón
      { t: 0.132, ampL: 0.30, ampR: 0.24 }, // rebote pared lateral secundario
      { t: 0.175, ampL: 0.26, ampR: 0.22 }, // rebote trasero lejano
      { t: 0.228, ampL: 0.20, ampR: 0.18 }, // flutter suave entre frontis y rebote
      { t: 0.285, ampL: 0.14, ampR: 0.13 },
    ];

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      const isLeft = ch === 0;
      const tailBias = isLeft ? 1.0 : 0.88;

      for (let i = 0; i < length; i++) {
        const t = i / rate;
        // Envolvente de concreto: ataque rápido, cola larga con caída natural
        const env = Math.pow(1 - t / duration, 2.35) * Math.exp(-t * 1.65);
        // Ruido difuso filtrado (más cálido conforme pasa el tiempo)
        const white = Math.random() * 2 - 1;
        const dampAlpha = 0.28 + 0.55 * Math.exp(-t * 2.2);
        lp += (white - lp) * dampAlpha;
        // Pequeña modulación orgánica para evitar resonancia metálica estática
        const flutter = 0.86 + 0.14 * Math.sin(t * 78.0 + (isLeft ? 0 : 1.7));
        data[i] = lp * env * flutter * 0.42 * tailBias;
      }

      // Inyectar reflexiones discretas de concreto
      for (const ref of earlyReflections) {
        const idx = Math.floor(ref.t * rate);
        const amp = (isLeft ? ref.ampL : ref.ampR) * 0.72;
        if (idx < length) {
          data[idx] += amp;
          if (idx + 1 < length) data[idx + 1] += amp * 0.45;
          if (idx + 2 < length) data[idx + 2] -= amp * 0.22;
        }
      }
    }
    return buffer;
  }

  private buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupCourtAcoustics(ctx: AudioContext, sfxGain: GainNode, compressor: DynamicsCompressorNode): void {
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;

    const preDelay = ctx.createDelay(0.1);
    preDelay.delayTime.value = 0.022;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.buildCourtImpulseResponse(ctx);

    const reverbHp = ctx.createBiquadFilter();
    reverbHp.type = 'highpass';
    reverbHp.frequency.value = 160;

    const reverbLp = ctx.createBiquadFilter();
    reverbLp.type = 'lowpass';
    reverbLp.frequency.value = 3900;

    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.56;

    reverbSend.connect(preDelay);
    preDelay.connect(convolver);
    convolver.connect(reverbHp);
    reverbHp.connect(reverbLp);
    reverbLp.connect(reverbReturn);
    reverbReturn.connect(sfxGain);

    // Ecos slapback discretos (pared izquierda / frontis + pared trasera de rebote)
    const slapbackSend = ctx.createGain();
    slapbackSend.gain.value = 1.0;

    const makeEchoTap = (
      delaySec: number,
      feedbackAmt: number,
      lpFreq: number,
      panVal: number,
      outGain: number,
    ) => {
      const delay = ctx.createDelay(0.6);
      delay.delayTime.value = delaySec;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 210;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lpFreq;
      const fb = ctx.createGain();
      fb.gain.value = feedbackAmt;
      const tapGain = ctx.createGain();
      tapGain.gain.value = outGain;

      slapbackSend.connect(delay);
      delay.connect(hp);
      hp.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(tapGain);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = panVal;
        tapGain.connect(panner);
        panner.connect(sfxGain);
      } else {
        tapGain.connect(sfxGain);
      }
    };

    // Eco corto metálico-concreto (pared izquierda + frontis)
    makeEchoTap(0.098, 0.24, 3100, -0.38, 0.34);
    // Eco largo del frontón de 40 m (pared de rebote trasera)
    makeEchoTap(0.215, 0.19, 2300, 0.26, 0.24);

    // Asegurar que todo salga controlado por el compresor
    void compressor;
    this.reverbSend = reverbSend;
    this.slapbackSend = slapbackSend;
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
        compressor.threshold.value = -13;
        compressor.knee.value = 14;
        compressor.ratio.value = 4.5;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.14;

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
        this.noiseBuffer = this.buildWhiteNoiseBuffer(ctx);
        this.setupCourtAcoustics(ctx, sfxGain, compressor);

        this.music.attach(ctx, musicGain);
        this.crowd.attach(ctx, sfxGain, this.reverbSend);
        this.music.setTrack(this.desiredTrack);
        this.syncGains();
        this.syncWeatherAmbience();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.useSynthFallback && this.musicEnabled && !this.muted && this.desiredTrack !== 'none') {
            this.music.setEnabled(true);
            this.music.start();
          }
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Crea un bus espacial por evento: paneo estéreo + atenuación por distancia +
   * envíos dinámicos a reverb de cancha y eco slapback de frontón.
   */
  private createEventBus(
    ctx: AudioContext,
    ev: SfxEvent,
    reverbLevel: number,
    echoLevel: number,
    extraPan = 0,
  ): EventBus {
    const out = this.sfxGain!;
    const hasPos = ev.x !== undefined && ev.z !== undefined;
    const dx = hasPos ? ev.x! - this.listener.x : 0;
    const dy = ev.y !== undefined ? ev.y - this.listener.y : 0;
    const dz = hasPos ? ev.z! - this.listener.z : -8;
    const dist = Math.hypot(dx, dy, dz);

    // Atenuación realista pero manteniendo presencia audible en toda la cancha (0.62..1.0)
    const distNorm = Math.min(1, Math.max(0, (dist - 3) / 30));
    const distFactor = hasPos ? 1 - distNorm * 0.36 : 0.92;

    const input = ctx.createGain();
    input.gain.value = 1;

    const distFilter = ctx.createBiquadFilter();
    distFilter.type = 'lowpass';
    distFilter.frequency.value = hasPos ? 11500 - distNorm * 5800 : 10500;

    const dryGain = ctx.createGain();
    dryGain.gain.value = distFactor;

    input.connect(distFilter);
    distFilter.connect(dryGain);

    let panNode: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      const panFromPos = hasPos ? Math.max(-0.72, Math.min(0.72, dx / 9.5)) : 0;
      const finalPan = Math.max(-0.82, Math.min(0.82, panFromPos + extraPan));
      panNode = ctx.createStereoPanner();
      panNode.pan.value = finalPan;
      dryGain.connect(panNode);
      panNode.connect(out);
    } else {
      dryGain.connect(out);
    }

    // Más distancia -> mayor proporción de reverberación natural de la cancha
    const wetGain = this.reverbSend ? ctx.createGain() : null;
    if (wetGain && this.reverbSend) {
      wetGain.gain.value = Math.max(0, Math.min(1.4, reverbLevel * (0.85 + distNorm * 0.55)));
      distFilter.connect(wetGain);
      wetGain.connect(this.reverbSend);
    }

    const slapGain = this.slapbackSend ? ctx.createGain() : null;
    if (slapGain && this.slapbackSend) {
      slapGain.gain.value = Math.max(0, Math.min(1.2, echoLevel * (0.82 + distNorm * 0.45)));
      distFilter.connect(slapGain);
      slapGain.connect(this.slapbackSend);
    }

    return {
      target: input,
      distFactor,
      disposeAt: (time: number) => {
        const delayMs = Math.max(120, Math.ceil((time - ctx.currentTime) * 1000) + 120);
        window.setTimeout(() => {
          try {
            input.disconnect();
            distFilter.disconnect();
            dryGain.disconnect();
            panNode?.disconnect();
            wetGain?.disconnect();
            slapGain?.disconnect();
          } catch {
            // ya desconectado
          }
        }, delayMs);
      },
    };
  }

  public unlock(): void {
    const ctx = this.ensureContext(true);
    this.syncGains();
    this.trackPlayer.setVolume(this.musicVolume);
    this.trackPlayer.setMuted(this.muted);
    this.trackPlayer.setEnabled(this.musicEnabled);
    this.trackPlayer.setContextMode(this.desiredTrack);
    this.trackPlayer.unlock();
    if (!ctx) return;
    this.music.setTrack(this.desiredTrack);
    if (
      this.useSynthFallback &&
      ctx.state === 'running' &&
      this.musicEnabled &&
      !this.muted &&
      this.desiredTrack !== 'none'
    ) {
      this.music.setEnabled(true);
      this.music.start();
    } else {
      this.music.setEnabled(false);
    }
  }

  public play(event: SfxEvent | SfxKind): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const ev: SfxEvent = typeof event === 'string' ? { kind: event } : event;
    const kind = ev.kind;
    const rawIntensity = ev.intensity ?? 0.72;
    const intensity = Math.min(1, Math.max(0.14, rawIntensity));
    // Curva perceptual para separar claramente toques suaves vs cañonazos
    const dyn = Math.pow(intensity, 1.32);
    const power = Math.min(1, Math.max(0, ev.power ?? intensity));
    const isBackhand = ev.swingSide === 'backhand';
    const sidePan = isBackhand ? -0.14 : ev.swingSide === 'forehand' ? 0.14 : 0;
    const ballPitch = ev.ballType ? getBallPhysics(ev.ballType).audioPitchMult : 1.0;
    const sidePitch = (isBackhand ? 1.1 : 0.96) * ballPitch;
    const now = ctx.currentTime;

    switch (kind) {
      case 'jump_takeoff': {
        const bus = this.createEventBus(ctx, ev, 0.28, 0.08);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(380, now + 0.12);
        gain.gain.setValueAtTime(0.17 * intensity, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain);
        gain.connect(bus.target);
        osc.start(now);
        osc.stop(now + 0.16);
        this.noiseBurst(ctx, bus.target, now, 0.09, 2700, 0.14 * intensity, 2.2);
        bus.disposeAt(now + 0.35);
        break;
      }

      case 'jump_land': {
        const bus = this.createEventBus(ctx, ev, 0.36 + dyn * 0.22, 0.18 * dyn);
        this.punchBody(ctx, bus.target, now, 130, 38, 0.15, 0.38 * (0.45 + dyn * 0.55), 'triangle');
        this.noiseBurst(ctx, bus.target, now, 0.08, 680, 0.2 * (0.4 + dyn * 0.6), 0.9);
        bus.disposeAt(now + 0.45);
        break;
      }

      case 'dive_start': {
        const bus = this.createEventBus(ctx, ev, 0.32, 0.14);
        this.punchBody(ctx, bus.target, now, 190, 48, 0.2, 0.32 * intensity, 'triangle');
        this.noiseSweep(ctx, bus.target, now + 0.02, 0.28, 1350, 480, 0.24 * intensity, 1.1);
        bus.disposeAt(now + 0.55);
        break;
      }

      case 'dive_save': {
        const bus = this.createEventBus(ctx, ev, 0.38, 0.2, sidePan);
        this.punchBody(ctx, bus.target, now, 210, 74, 0.11, 0.24 + dyn * 0.12, 'sine');
        this.noiseBurst(ctx, bus.target, now, 0.055, 1650, 0.18 + dyn * 0.12, 1.3);
        this.tone(ctx, bus.target, 587.33, now + 0.02, 0.09, 0.11, 'triangle');
        this.tone(ctx, bus.target, 880.0, now + 0.06, 0.13, 0.09, 'triangle');
        this.crowd.playSave(Math.max(0.7, intensity));
        bus.disposeAt(now + 0.5);
        break;
      }

      case 'stamina_low': {
        this.tone(ctx, out, 185, now, 0.06, 0.08, 'triangle');
        this.tone(ctx, out, 140, now + 0.065, 0.07, 0.07, 'triangle');
        break;
      }

      case 'jump_smash': {
        // Remate aéreo devastador: cañonazo sub-grave + latigazo supersónico + eco enorme del frontón
        const bus = this.createEventBus(ctx, ev, 0.92 + dyn * 0.32, 0.85 + dyn * 0.25, sidePan);
        const vol = 0.72 + dyn * 0.42;

        // Sub-impacto de pecho
        this.punchBody(ctx, bus.target, now, 135 * sidePitch, 32, 0.24, 0.62 * vol, 'sine');
        // Cuerpo agresivo filtrado
        this.filteredOsc(ctx, bus.target, now, 430 * sidePitch, 44, 0.2, 3400, 200, 0.48 * vol, 'sawtooth');
        // Chasquido explosivo de cuerda
        this.noiseBurst(ctx, bus.target, now, 0.06, 3600, 0.52 * vol, 1.4);
        this.noiseBurst(ctx, bus.target, now, 0.02, 5200, 0.34 * vol, 0.9);
        // Latigazo de aire por velocidad extrema
        this.noiseSweep(ctx, bus.target, now + 0.008, 0.22, 3200, 620, 0.34 * vol, 1.3);
        // Brillo armónico triunfal
        this.tone(ctx, bus.target, 1174.66, now + 0.015, 0.16, 0.15 * vol, 'triangle');
        this.tone(ctx, bus.target, 1760.0, now + 0.048, 0.22, 0.13 * vol, 'triangle');
        // Reacción del público ante remate aéreo
        this.crowd.playSmash(true, Math.max(0.85, intensity));
        bus.disposeAt(now + 0.85);
        break;
      }

      case 'hit_smash': {
        // Remate explosivo (saque / golpe máximo): sub profundo + latigazo + eco fuerte
        const bus = this.createEventBus(ctx, ev, 0.8 + dyn * 0.28, 0.68 + dyn * 0.24, sidePan);
        const vol = 0.58 + dyn * 0.38;

        this.punchBody(ctx, bus.target, now, 125 * sidePitch, 38, 0.19, 0.52 * vol, 'sine');
        this.filteredOsc(ctx, bus.target, now, 350 * sidePitch, 50, 0.16, 2600, 220, 0.42 * vol, 'sawtooth');
        this.noiseBurst(ctx, bus.target, now, 0.055, 2900, 0.42 * vol, 1.5);
        this.noiseSweep(ctx, bus.target, now + 0.006, 0.16, 2600, 560, 0.26 * vol, 1.4);
        this.tone(ctx, bus.target, 1046.5, now + 0.014, 0.13, 0.12 * vol, 'triangle');
        this.tone(ctx, bus.target, 1567.98, now + 0.042, 0.18, 0.1 * vol, 'triangle');
        this.crowd.playSmash(false, Math.max(0.75, intensity));
        bus.disposeAt(now + 0.72);
        break;
      }

      case 'hit_perfect': {
        // Golpe perfecto: punto dulce nítido + golpe lleno + eco claro en el frontón
        const bus = this.createEventBus(ctx, ev, 0.58 + dyn * 0.32, 0.42 + dyn * 0.3, sidePan);
        const vol = 0.42 + dyn * 0.52;

        this.punchBody(ctx, bus.target, now, 140 * sidePitch, 48, 0.13, 0.4 * vol, 'sine');
        this.filteredOsc(ctx, bus.target, now, 285 * sidePitch, 74, 0.11, 1800 + dyn * 1400, 320, 0.34 * vol, 'triangle');
        this.noiseBurst(ctx, bus.target, now, 0.042, 2100 + dyn * 1300, 0.32 * vol, 1.7);
        if (dyn > 0.38) {
          this.noiseSweep(ctx, bus.target, now + 0.005, 0.13, 2100, 620, 0.18 * vol, 1.5);
        }
        this.tone(ctx, bus.target, 880, now + 0.01, 0.1, 0.1 * (0.65 + dyn * 0.4), 'triangle');
        this.tone(ctx, bus.target, 1320, now + 0.036, 0.15, 0.09 * (0.65 + dyn * 0.4), 'triangle');
        this.crowd.playHardHit(Math.max(0.6, intensity));
        bus.disposeAt(now + 0.6);
        break;
      }

      case 'hit_weak': {
        // Golpe débil / dejada: impacto hueco, suave, casi sin eco ni chasquido agudo
        const bus = this.createEventBus(ctx, ev, 0.18 + dyn * 0.16, 0.06 + dyn * 0.1, sidePan);
        const vol = 0.16 + dyn * 0.24;

        this.punchBody(ctx, bus.target, now, 148 * sidePitch, 62, 0.075, 0.28 * vol, 'sine');
        this.noiseBurst(ctx, bus.target, now, 0.035, 760 + dyn * 400, 0.16 * vol, 1.1);
        bus.disposeAt(now + 0.3);
        break;
      }

      case 'swing_miss': {
        // Abanico al aire: silbido seco de raqueta
        const bus = this.createEventBus(ctx, ev, 0.22, 0.05, sidePan);
        this.noiseSweep(ctx, bus.target, now, 0.14, 1500, 480, 0.22 * intensity, 1.6);
        this.tone(ctx, bus.target, 200, now, 0.08, 0.08 * intensity, 'triangle');
        this.tone(ctx, bus.target, 142, now + 0.06, 0.08, 0.07 * intensity, 'sine');
        bus.disposeAt(now + 0.32);
        break;
      }

      case 'hit_rasante':
      case 'hit_alta':
      case 'hit_effect': {
        // Golpes estándar diferenciados por tipo, carga (power), intensidad, efecto y lado
        const isSoftTouch = power < 0.3 || intensity < 0.24;
        const isAlta = kind === 'hit_alta' || ev.shotType === 'alta';
        const isEffect = kind === 'hit_effect' || Boolean(ev.effect);

        const reverbAmt = isSoftTouch
          ? 0.2
          : (isAlta ? 0.44 : 0.32) + dyn * 0.56 + (ev.isServe ? 0.12 : 0);
        const echoAmt = isSoftTouch ? 0.06 : 0.14 + dyn * 0.56 + (ev.isServe ? 0.14 : 0);
        const bus = this.createEventBus(ctx, ev, reverbAmt, echoAmt, sidePan);

        // Rango dinámico muy marcado: dejada suave ~0.2 vs drive cargado ~0.95
        const vol = 0.2 + dyn * 0.78;
        const bodyFreqStart = (isAlta ? 235 : isEffect ? 295 : 195) * sidePitch * (0.86 + power * 0.42);
        const bodyFreqEnd = isAlta ? 86 : 48;
        const bodyDur = isAlta ? 0.115 : 0.085 + dyn * 0.055;

        // Cuerpo de raqueta
        this.filteredOsc(
          ctx,
          bus.target,
          now,
          bodyFreqStart,
          bodyFreqEnd,
          bodyDur,
          isSoftTouch ? 680 : 900 + dyn * 2200,
          240,
          (isAlta ? 0.34 : 0.42) * vol,
          isEffect ? 'triangle' : isAlta ? 'sine' : dyn > 0.58 ? 'sawtooth' : 'triangle',
        );

        // Sub-grave extra en golpes fuertes y rasantes cargados
        if (dyn > 0.32 && !isSoftTouch) {
          this.punchBody(ctx, bus.target, now, 118 * sidePitch, 42, 0.12 + dyn * 0.05, 0.32 * dyn, 'sine');
        }

        // Chasquido de cuerdas (brillo y duración proporcionales a la fuerza)
        const crackFreq = (isEffect ? 2250 : isAlta ? 1280 : 1450) * (isBackhand ? 1.08 : 0.96) + dyn * 1550;
        const crackVol = (isSoftTouch ? 0.08 : 0.18 + dyn * 0.32) * (isAlta ? 0.75 : 1.0);
        this.noiseBurst(ctx, bus.target, now, 0.032 + dyn * 0.032, crackFreq, crackVol, isEffect ? 2.1 : 1.5);

        // Rasgado de cuerdas para Efecto+ (slice/spin)
        if (isEffect) {
          this.noiseSweep(ctx, bus.target, now, 0.11 + dyn * 0.05, 1900, 4600, 0.16 + dyn * 0.18, 2.4);
        }

        // Aire / latigazo en tiros potentes (>50% intensidad) o globo amplio
        if (dyn > 0.48) {
          const whipVol = ((dyn - 0.48) / 0.52) * (isAlta ? 0.18 : 0.28);
          this.noiseSweep(ctx, bus.target, now + 0.008, isAlta ? 0.18 : 0.14, 2000, 520, whipVol, 1.3);
        } else if (isAlta && !isSoftTouch) {
          // Globo suave: soplo aéreo redondeado
          this.noiseSweep(ctx, bus.target, now + 0.01, 0.15, 950, 420, 0.11 + dyn * 0.08, 0.9);
        }

        // Reacción del público ante golpes muy fuertes
        if (intensity >= 0.72 || (ev.speedKmh ?? 0) >= 150 || power >= 0.86) {
          const hype = Math.min(0.95, Math.max(0.35, Math.max(intensity, (ev.speedKmh ?? 0) / 195)));
          this.crowd.playHardHit(hype);
        }

        bus.disposeAt(now + 0.58);
        break;
      }

      case 'wall_frontis':
      case 'wall_side':
      case 'wall_back': {
        // Impacto contra pared de concreto con eco REAL de frontón proporcional a la velocidad
        const isFrontis = kind === 'wall_frontis';
        const isSide = kind === 'wall_side';
        const baseFreq = isFrontis ? 158 : isSide ? 205 : 132;
        const panHint = isSide ? -0.35 : 0;
        const reverbAmt = (isFrontis ? 0.55 : isSide ? 0.46 : 0.62) + dyn * 0.65;
        const echoAmt = (isFrontis ? 0.42 : isSide ? 0.28 : 0.34) + dyn * 0.62;
        const bus = this.createEventBus(ctx, ev, reverbAmt, echoAmt, panHint);

        const vol = 0.18 + dyn * 0.78;
        // Golpe hueco en losa de concreto (timbre ajustado al tipo de pelota)
        this.punchBody(
          ctx,
          bus.target,
          now,
          baseFreq * ballPitch * (0.9 + dyn * 0.32),
          (isFrontis ? 40 : 48) * Math.max(0.85, ballPitch),
          0.075 + dyn * 0.065,
          0.42 * vol,
          'sine',
        );
        // Sub-retumbo de pared en cañonazos
        if (dyn > 0.42 && (isFrontis || !isSide)) {
          this.punchBody(ctx, bus.target, now, 92, 34, 0.14 + dyn * 0.07, 0.32 * dyn, 'triangle');
        }
        // Impacto seco de pelota de goma contra cemento pintado
        this.noiseBurst(
          ctx,
          bus.target,
          now,
          0.025 + dyn * 0.028,
          (isSide ? 1650 : 1100) + dyn * 1400,
          0.14 + dyn * 0.34,
          1.6,
        );
        bus.disposeAt(now + 0.65);
        break;
      }

      case 'chapa': {
        // Resonancia metálica de la chapa amarilla con cola metálica y eco de frontón
        const bus = this.createEventBus(ctx, ev, 0.78, 0.62);
        const vol = 0.65 + dyn * 0.35;

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const osc3 = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc1.type = 'sawtooth';
        osc2.type = 'square';
        osc3.type = 'triangle';
        osc1.frequency.setValueAtTime(510, now);
        osc1.frequency.exponentialRampToValueAtTime(275, now + 0.34);
        osc2.frequency.setValueAtTime(775, now);
        osc2.frequency.exponentialRampToValueAtTime(415, now + 0.3);
        osc3.frequency.setValueAtTime(1180, now);
        osc3.frequency.exponentialRampToValueAtTime(640, now + 0.24);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(760, now);
        filter.Q.value = 1.4;

        gain.gain.setValueAtTime(0.18 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc1.connect(filter);
        osc2.connect(filter);
        osc3.connect(filter);
        filter.connect(gain);
        gain.connect(bus.target);

        osc1.start(now);
        osc2.start(now);
        osc3.start(now);
        osc1.stop(now + 0.38);
        osc2.stop(now + 0.38);
        osc3.stop(now + 0.38);

        this.noiseBurst(ctx, bus.target, now, 0.05, 1900, 0.24 * vol, 1.3);
        this.punchBody(ctx, bus.target, now, 145, 42, 0.14, 0.32 * vol, 'sine');
        this.crowd.playChapa(Math.max(0.7, intensity));
        bus.disposeAt(now + 0.72);
        break;
      }

      case 'bounce': {
        // Bote elástico de pelota de frontenis en el suelo de concreto
        const bus = this.createEventBus(ctx, ev, 0.22 + dyn * 0.28, 0.1 + dyn * 0.22);
        const vol = 0.14 + dyn * 0.42;

        this.punchBody(
          ctx,
          bus.target,
          now,
          (108 + dyn * 46) * ballPitch,
          40 * Math.max(0.85, ballPitch),
          0.055 + dyn * 0.03,
          vol,
          'sine',
        );
        this.noiseBurst(
          ctx,
          bus.target,
          now,
          0.022,
          (950 + dyn * 900) * ballPitch,
          0.08 + dyn * 0.14,
          1.5,
        );
        bus.disposeAt(now + 0.36);
        break;
      }

      case 'pasa': {
        const bus = this.createEventBus(ctx, ev, 0.45, 0.18);
        this.tone(ctx, bus.target, 520, now, 0.14, 0.15, 'triangle');
        this.tone(ctx, bus.target, 440, now + 0.15, 0.18, 0.15, 'triangle');
        this.crowd.playPasa();
        bus.disposeAt(now + 0.55);
        break;
      }

      case 'point_win': {
        this.tone(ctx, out, 523.25, now, 0.11, 0.18, 'triangle');
        this.tone(ctx, out, 659.25, now + 0.09, 0.11, 0.18, 'triangle');
        this.tone(ctx, out, 783.99, now + 0.18, 0.24, 0.2, 'triangle');
        this.crowd.playPointWin(this.lastRallyCount);
        break;
      }

      case 'point_lose': {
        this.tone(ctx, out, 311.13, now, 0.14, 0.16, 'sine');
        this.tone(ctx, out, 246.94, now + 0.14, 0.24, 0.16, 'sine');
        this.crowd.playPointLose();
        break;
      }

      case 'match_over': {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(ctx, out, f, now + idx * 0.11, 0.26, 0.18, 'triangle');
        });
        this.crowd.playMatchOver(true);
        break;
      }
    }
  }

  public playUiClick(): void {
    gamepadManager.rumbleUi('click');
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    this.tone(ctx, this.sfxGain, 640, ctx.currentTime, 0.045, 0.065, 'sine');
  }

  /**
   * Stinger sonoro estilo transmisión deportiva (EA FC / Need for Speed) sincronizado con el barrido de pantalla.
   */
  public playTransition(
    kind: 'wipe' | 'replay' | 'match' | 'save' | 'victory' | 'defeat' | 'silent',
    direction: 'ltr' | 'rtl' = 'ltr',
  ): void {
    if (kind === 'silent') return;
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const startPan = direction === 'ltr' ? -0.68 : 0.68;
    const endPan = -startPan;

    // Bus con paneo dinámico que acompaña el barrido visual de lado a lado
    let target: AudioNode = out;
    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(startPan, now);
      panner.pan.linearRampToValueAtTime(endPan, now + 0.62);
      panner.connect(out);
      target = panner;
    }

    const cleanupMs = 1350;
    if (panner) {
      const p = panner;
      window.setTimeout(() => {
        try {
          p.disconnect();
        } catch {
          // ya desconectado
        }
      }, cleanupMs);
    }

    switch (kind) {
      case 'wipe': {
        // Barrido aerodinámico limpio y acompasado para menús y cambios de cámara
        this.noiseSweep(ctx, target, now, 0.38, 1750, 420, 0.14, 1.45);
        this.punchBody(ctx, target, now + 0.05, 130, 52, 0.16, 0.11, 'sine');
        break;
      }

      case 'replay': {
        // Stinger televisivo tipo EA Sports: swoosh + impacto grave + doble destello digital
        this.noiseSweep(ctx, target, now, 0.48, 2500, 390, 0.21, 1.5);
        this.punchBody(ctx, target, now + 0.09, 155, 42, 0.22, 0.22, 'sine');
        this.tone(ctx, out, 880, now + 0.13, 0.11, 0.06, 'triangle');
        this.tone(ctx, out, 1318.5, now + 0.21, 0.17, 0.065, 'triangle');
        break;
      }

      case 'match': {
        // Energía de inicio de partido: turbo swoosh + golpe estadio + acorde ascendente
        this.noiseSweep(ctx, target, now, 0.56, 2200, 340, 0.24, 1.3);
        this.punchBody(ctx, target, now + 0.08, 145, 36, 0.28, 0.28, 'sine');
        this.tone(ctx, out, 523.25, now + 0.12, 0.15, 0.065, 'triangle');
        this.tone(ctx, out, 783.99, now + 0.21, 0.2, 0.075, 'triangle');
        this.tone(ctx, out, 1046.5, now + 0.31, 0.26, 0.065, 'sine');
        break;
      }

      case 'save': {
        // Confirmación nítida de personalización guardada: swoosh suave + chime brillante
        this.noiseSweep(ctx, target, now, 0.42, 1850, 520, 0.16, 1.6);
        this.punchBody(ctx, target, now + 0.06, 140, 56, 0.16, 0.12, 'sine');
        this.tone(ctx, out, 659.25, now + 0.11, 0.13, 0.085, 'triangle');
        this.tone(ctx, out, 987.77, now + 0.21, 0.22, 0.09, 'triangle');
        break;
      }

      case 'victory': {
        // Barrido amplio luminoso (acompaña la fanfarria de playMatchOver sin saturarla)
        this.noiseSweep(ctx, target, now, 0.62, 2400, 480, 0.22, 1.25);
        this.punchBody(ctx, target, now + 0.1, 130, 38, 0.3, 0.24, 'sine');
        break;
      }

      case 'defeat': {
        // Barrido grave cinematográfico
        this.noiseSweep(ctx, target, now, 0.62, 1280, 240, 0.22, 1.15);
        this.punchBody(ctx, target, now + 0.1, 110, 32, 0.32, 0.25, 'triangle');
        break;
      }
    }
  }

  private punchBody(
    ctx: AudioContext,
    out: AudioNode,
    start: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.015);
  }

  private filteredOsc(
    ctx: AudioContext,
    out: AudioNode,
    start: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    lpStart: number,
    lpEnd: number,
    volume: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), start + duration);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(lpStart, start);
    lp.frequency.exponentialRampToValueAtTime(Math.max(80, lpEnd), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.015);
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
    q = 1.2,
  ): void {
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer ?? this.buildWhiteNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(start);
    source.stop(start + duration + 0.01);
  }

  private noiseSweep(
    ctx: AudioContext,
    out: AudioNode,
    start: number,
    duration: number,
    freqStart: number,
    freqEnd: number,
    volume: number,
    q = 1.2,
  ): void {
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer ?? this.buildWhiteNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), start + duration);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.02, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(start);
    source.stop(start + duration + 0.015);
  }
}

export const soundEngine = new SoundEngine();
