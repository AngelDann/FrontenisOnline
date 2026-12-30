/**
 * Reproductor de efectos reales de público (MP3 de Mixkit en /audio/crowd/).
 * Decodifica los archivos a AudioBuffer en Web Audio API para reproducción instantánea,
 * control de volumen/fade-out, paneo estéreo hacia las gradas y reverb natural del frontón.
 */

type CrowdSampleKey =
  | 'applause_light'
  | 'applause_medium'
  | 'applause_strong'
  | 'cheer_short'
  | 'cheer_whistle'
  | 'cheer_victory'
  | 'crowd_ovation'
  | 'crowd_disappointed'
  | 'crowd_ambience';

const SAMPLE_URLS: Record<CrowdSampleKey, string> = {
  applause_light: '/audio/crowd/applause_light.mp3',
  applause_medium: '/audio/crowd/applause_medium.mp3',
  applause_strong: '/audio/crowd/applause_strong.mp3',
  cheer_short: '/audio/crowd/cheer_short.mp3',
  cheer_whistle: '/audio/crowd/cheer_whistle.mp3',
  cheer_victory: '/audio/crowd/cheer_victory.mp3',
  crowd_ovation: '/audio/crowd/crowd_ovation.mp3',
  crowd_disappointed: '/audio/crowd/crowd_disappointed.mp3',
  crowd_ambience: '/audio/crowd/crowd_ambience.mp3',
};

interface PlayOpts {
  volume: number;
  maxDuration?: number;
  fadeIn?: number;
  fadeOut?: number;
  playbackRate?: number;
  offset?: number;
  pan?: number;
  delay?: number;
}

export class CrowdAudio {
  private ctx: AudioContext | null = null;
  private crowdBus: GainNode | null = null;
  private buffers = new Map<CrowdSampleKey, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;

  // Ambiente continuo de estadio
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientInMatch = false;
  private ambientRallyCount = 0;

  // Anti-spam cooldowns (segundos de AudioContext)
  private lastHardHitAt = -10;
  private lastSmashAt = -10;
  private lastSaveAt = -10;
  private lastChapaAt = -10;

  public attach(ctx: AudioContext, out: AudioNode, reverbSend: AudioNode | null): void {
    this.ctx = ctx;

    const bus = ctx.createGain();
    bus.gain.value = this.muted ? 0 : 1;
    bus.connect(out);
    this.crowdBus = bus;

    // Envío sutil a la reverberación del frontón para integrar las gradas
    if (reverbSend) {
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      bus.connect(wet);
      wet.connect(reverbSend);
    }

    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll(ctx);
    }
  }

  private async preloadAll(ctx: AudioContext): Promise<void> {
    const entries = Object.entries(SAMPLE_URLS) as Array<[CrowdSampleKey, string]>;
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arrayBuf = await res.arrayBuffer();
          const audioBuf = await ctx.decodeAudioData(arrayBuf);
          this.buffers.set(key, audioBuf);
          if (key === 'crowd_ambience') {
            this.startAmbientLoop();
          }
        } catch {
          // Silencioso si un archivo no carga (p. ej. offline)
        }
      }),
    );
  }

  private startAmbientLoop(): void {
    const ctx = this.ctx;
    const bus = this.crowdBus;
    const buf = this.buffers.get('crowd_ambience');
    if (!ctx || !bus || !buf || this.ambientSource) return;

    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = 0.28;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(bus);
    } else {
      source.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
    }

    source.start(0);
    this.ambientSource = source;
    this.ambientFilter = filter;
    this.ambientGain = gain;
    this.syncAmbient();
  }

  private syncAmbient(): void {
    if (!this.ctx || !this.ambientGain || !this.ambientFilter) return;
    const now = this.ctx.currentTime;
    const tension = this.ambientInMatch ? Math.min(1, Math.max(0, (this.ambientRallyCount - 2) / 10)) : 0;
    const target = this.ambientInMatch && !this.muted ? 0.05 + tension * 0.09 : 0;
    this.ambientGain.gain.setTargetAtTime(target, now, 0.4);
    this.ambientFilter.frequency.setTargetAtTime(1400 + tension * 2200, now, 0.4);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.crowdBus) {
      this.crowdBus.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
    this.syncAmbient();
  }

  /**
   * Ajusta el ambiente del estadio según si estamos en partida y la duración del peloteo.
   */
  public setAmbientTension(inMatch: boolean, rallyCount: number): void {
    this.ambientInMatch = inMatch;
    this.ambientRallyCount = rallyCount;
    this.syncAmbient();
  }

  /**
   * Remate o remate aéreo: vítores + aplausos reales (y silbido en remate aéreo).
   */
  public playSmash(isJumpSmash: boolean, intensity = 0.9): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastSmashAt < 0.45) return;
    this.lastSmashAt = now;

    const k = Math.min(1, Math.max(0.5, intensity));
    if (isJumpSmash) {
      this.playSample('cheer_whistle', {
        volume: 0.42 * k,
        maxDuration: 2.9,
        fadeIn: 0.04,
        fadeOut: 0.85,
        pan: 0.28,
        delay: 0.04,
      });
      this.playSample('applause_medium', {
        volume: 0.34 * k,
        maxDuration: 2.6,
        fadeIn: 0.08,
        fadeOut: 0.9,
        pan: 0.18,
        delay: 0.1,
      });
    } else {
      this.playSample('cheer_short', {
        volume: 0.42 * k,
        maxDuration: 2.0,
        fadeIn: 0.03,
        fadeOut: 0.55,
        pan: 0.3,
        delay: 0.04,
      });
      this.playSample('applause_light', {
        volume: 0.3 * k,
        maxDuration: 2.1,
        fadeIn: 0.08,
        fadeOut: 0.75,
        pan: 0.2,
        delay: 0.08,
      });
    }
  }

  /**
   * Golpe fuerte / perfecto: aplauso ligero corto del estadio.
   */
  public playHardHit(intensity = 0.7): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastHardHitAt < 0.85 || now - this.lastSmashAt < 0.8) return;
    this.lastHardHitAt = now;

    const k = Math.min(1, Math.max(0.35, intensity));
    this.playSample('applause_light', {
      volume: 0.22 + k * 0.18,
      maxDuration: 1.8,
      fadeIn: 0.06,
      fadeOut: 0.65,
      playbackRate: 0.96 + Math.random() * 0.1,
      pan: 0.3,
      delay: 0.04,
    });
  }

  /**
   * Salvada (dive_save): vítor corto de asombro + aplauso real de reconocimiento.
   */
  public playSave(intensity = 0.85): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastSaveAt < 0.65) return;
    this.lastSaveAt = now;

    const k = Math.min(1, Math.max(0.55, intensity));
    this.playSample('cheer_short', {
      volume: 0.4 * k,
      maxDuration: 1.9,
      fadeIn: 0.03,
      fadeOut: 0.55,
      playbackRate: 1.06,
      pan: 0.26,
      delay: 0.02,
    });
    this.playSample('applause_light', {
      volume: 0.38 * k,
      maxDuration: 2.5,
      fadeIn: 0.08,
      fadeOut: 0.8,
      pan: 0.2,
      delay: 0.12,
    });
  }

  /**
   * Chapa: lamento corto del público.
   */
  public playChapa(intensity = 0.8): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastChapaAt < 0.7) return;
    this.lastChapaAt = now;

    const k = Math.min(1, Math.max(0.45, intensity));
    this.playSample('crowd_disappointed', {
      volume: 0.36 * k,
      maxDuration: 1.9,
      fadeIn: 0.08,
      fadeOut: 0.7,
      offset: 0.2,
      pan: 0.28,
      delay: 0.06,
    });
  }

  /**
   * Pasa: suspiro breve y suave de las gradas.
   */
  public playPasa(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    this.playSample('crowd_disappointed', {
      volume: 0.18,
      maxDuration: 1.15,
      fadeIn: 0.08,
      fadeOut: 0.5,
      offset: 0.4,
      pan: 0.3,
      delay: 0.05,
    });
  }

  /**
   * Punto ganado: aplausos reales potentes + vítores si el peloteo fue largo.
   */
  public playPointWin(rallyCount = 0): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;

    if (rallyCount >= 5) {
      this.playSample('applause_strong', {
        volume: 0.46,
        maxDuration: 4.2,
        fadeIn: 0.06,
        fadeOut: 1.1,
        pan: 0.22,
        delay: 0.05,
      });
      this.playSample('cheer_short', {
        volume: 0.32,
        maxDuration: 2.2,
        fadeIn: 0.04,
        fadeOut: 0.7,
        pan: 0.34,
        delay: 0.08,
      });
    } else {
      this.playSample('applause_medium', {
        volume: 0.44,
        maxDuration: 3.3,
        fadeIn: 0.06,
        fadeOut: 1.0,
        pan: 0.24,
        delay: 0.05,
      });
      this.playSample('crowd_ovation', {
        volume: 0.24,
        maxDuration: 2.8,
        fadeIn: 0.1,
        fadeOut: 0.9,
        pan: 0.32,
        delay: 0.1,
      });
    }
  }

  /**
   * Punto perdido: abucheo/lamento real del público seguido de un ligero aplauso.
   */
  public playPointLose(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;

    this.playSample('crowd_disappointed', {
      volume: 0.42,
      maxDuration: 2.6,
      fadeIn: 0.08,
      fadeOut: 0.85,
      offset: 0.15,
      pan: 0.28,
      delay: 0.05,
    });
    this.playSample('applause_light', {
      volume: 0.14,
      maxDuration: 1.8,
      fadeIn: 0.15,
      fadeOut: 0.7,
      pan: 0.2,
      delay: 0.65,
    });
  }

  /**
   * Final del partido: gran ovación y vítores de victoria (o aplauso respetuoso si se pierde).
   */
  public playMatchOver(won = true): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;

    if (won) {
      this.playSample('cheer_victory', {
        volume: 0.5,
        maxDuration: 5.0,
        fadeIn: 0.06,
        fadeOut: 1.4,
        pan: 0.22,
        delay: 0.05,
      });
      this.playSample('applause_strong', {
        volume: 0.45,
        maxDuration: 5.2,
        fadeIn: 0.12,
        fadeOut: 1.5,
        pan: 0.32,
        delay: 0.14,
      });
    } else {
      this.playSample('crowd_disappointed', {
        volume: 0.34,
        maxDuration: 2.2,
        fadeIn: 0.08,
        fadeOut: 0.8,
        pan: 0.28,
        delay: 0.04,
      });
      this.playSample('applause_medium', {
        volume: 0.32,
        maxDuration: 3.6,
        fadeIn: 0.25,
        fadeOut: 1.2,
        pan: 0.22,
        delay: 0.6,
      });
    }
  }

  private playSample(key: CrowdSampleKey, opts: PlayOpts): void {
    const ctx = this.ctx;
    const bus = this.crowdBus;
    const buf = this.buffers.get(key);
    if (!ctx || !bus || !buf) return;

    const offset = Math.min(Math.max(0, opts.offset ?? 0), Math.max(0, buf.duration - 0.1));
    const available = Math.max(0.05, buf.duration - offset);
    const duration = Math.min(available, opts.maxDuration ?? available);
    const rate = opts.playbackRate ?? 1.0;
    const playDur = duration / rate;
    const start = ctx.currentTime + (opts.delay ?? 0);
    const end = start + playDur;
    const fadeIn = Math.min(opts.fadeIn ?? 0.05, playDur * 0.3);
    const fadeOut = Math.min(opts.fadeOut ?? 0.5, playDur * 0.55);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0005, start);
    gain.gain.linearRampToValueAtTime(opts.volume, start + fadeIn);
    if (end - fadeOut > start + fadeIn) {
      gain.gain.setValueAtTime(opts.volume, end - fadeOut);
    }
    gain.gain.exponentialRampToValueAtTime(0.0005, end);

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = opts.pan ?? 0.25;
      src.connect(gain);
      gain.connect(panner);
      panner.connect(bus);
    } else {
      src.connect(gain);
      gain.connect(bus);
    }

    src.start(start, offset, duration + 0.05);
    src.stop(end + 0.08);
  }
}
