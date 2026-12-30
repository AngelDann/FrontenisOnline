import {
  SOUNDTRACK_TRACKS,
  type SoundtrackTrack,
  type TrackMood,
} from './soundtrack';
import type { MusicPlaybackSnapshot } from '../components/SoundtrackModal';

export type ContextMode = 'menu' | 'match' | 'none';

/**
 * Reproductor de banda sonora real (MP3 sin copyright) con estilo FIFA / Rocket League:
 * - Reproducción perezosa (solo carga el MP3 activo para no retrasar el inicio del juego).
 * - Transiciones suaves de volumen (fade in/out).
 * - Lista por estado de ánimo (menú / partido / intenso / clutch) o selección manual.
 * - Siguiente / Anterior con historial, aleatorio (shuffle), barra de progreso (seek).
 * - Notifica fallback si el archivo no se puede reproducir para activar el synth procedural.
 */
export class AudioTrackPlayer {
  private audio: HTMLAudioElement | null = null;
  private tracks: SoundtrackTrack[] = SOUNDTRACK_TRACKS;
  private durationsById: Record<string, number> = {};

  private contextMode: ContextMode = 'none';
  private matchMood: Exclude<TrackMood, 'menu'> = 'normal';
  private currentTrack: SoundtrackTrack = SOUNDTRACK_TRACKS[0];
  private history: string[] = [];

  private enabled = true;
  private muted = false;
  private userPaused = false;
  private volume = 0.45;
  private shuffle = true;
  private adaptiveMode = false;
  private manualOverride = false;

  private isPlaying = false;
  private isLoading = false;
  private currentTime = 0;
  private duration = 0;
  private usingFallback = false;

  private listeners = new Set<(snap: MusicPlaybackSnapshot) => void>();
  private onFallbackChange?: (useFallback: boolean) => void;
  private fadeTimer: number | null = null;
  private loadedTrackId: string | null = null;
  private lastEmitTime = 0;

  constructor(onFallbackChange?: (useFallback: boolean) => void) {
    this.onFallbackChange = onFallbackChange;
    if (typeof window !== 'undefined') {
      // Escoger una pista inicial de la playlist al azar
      this.currentTrack = this.tracks[Math.floor(Math.random() * this.tracks.length)] ?? SOUNDTRACK_TRACKS[0];
      this.ensureAudio();
    }
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.audio) return this.audio;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.crossOrigin = 'anonymous';
    audio.volume = 0;

    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.duration = audio.duration;
        this.durationsById[this.currentTrack.id] = audio.duration;
      }
      this.isLoading = false;
      this.emit(true);
    });

    audio.addEventListener('canplay', () => {
      this.isLoading = false;
      if (this.usingFallback) {
        this.usingFallback = false;
        this.onFallbackChange?.(false);
      }
      this.emit(true);
    });

    audio.addEventListener('timeupdate', () => {
      this.currentTime = audio.currentTime;
      const now = performance.now();
      if (now - this.lastEmitTime >= 220) {
        this.lastEmitTime = now;
        this.emit(false);
      }
    });

    audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.isLoading = false;
      this.emit(true);
    });

    audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.emit(true);
    });

    audio.addEventListener('ended', () => {
      this.advanceTrack(true);
    });

    audio.addEventListener('error', () => {
      // Si el MP3 falla (red/archivo faltante), activamos el synth procedural de respaldo
      this.isLoading = false;
      this.isPlaying = false;
      if (!this.usingFallback) {
        this.usingFallback = true;
        this.onFallbackChange?.(true);
      }
      this.emit(true);
    });

    this.audio = audio;
    return audio;
  }

  private getTargetVolume(): number {
    if (!this.enabled || this.muted || this.userPaused || this.contextMode === 'none') {
      return 0;
    }
    return Math.min(1, Math.max(0, this.volume * 0.72));
  }

  private fadeVolumeTo(target: number, durationMs = 260, onDone?: () => void): void {
    const audio = this.audio;
    if (!audio) {
      onDone?.();
      return;
    }
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const start = audio.volume;
    const delta = target - start;
    if (Math.abs(delta) < 0.01 || durationMs <= 0) {
      audio.volume = target;
      onDone?.();
      return;
    }
    const stepMs = 25;
    const steps = Math.max(1, Math.round(durationMs / stepMs));
    let i = 0;
    this.fadeTimer = window.setInterval(() => {
      i += 1;
      const t = Math.min(1, i / steps);
      audio.volume = Math.min(1, Math.max(0, start + delta * t));
      if (t >= 1) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        onDone?.();
      }
    }, stepMs);
  }

  private getPool(mood?: TrackMood): SoundtrackTrack[] {
    if (!mood) return this.tracks;
    if (mood === 'menu') {
      return this.tracks.filter((t) => t.mood === 'menu');
    }
    if (mood === 'clutch') {
      return this.tracks.filter((t) => t.mood === 'clutch' || t.mood === 'intense');
    }
    if (mood === 'intense') {
      return this.tracks.filter((t) => t.mood === 'intense' || t.mood === 'clutch');
    }
    return this.tracks.filter((t) => t.mood === 'normal');
  }

  private pickFromPool(pool: SoundtrackTrack[], excludeId?: string): SoundtrackTrack {
    const list = pool.length > 0 ? pool : this.tracks;
    if (list.length === 1) return list[0];
    if (this.shuffle) {
      const filtered = excludeId ? list.filter((t) => t.id !== excludeId) : list;
      const pick = filtered.length > 0 ? filtered : list;
      return pick[Math.floor(Math.random() * pick.length)];
    }
    const curIdx = list.findIndex((t) => t.id === excludeId);
    return list[(curIdx + 1) % list.length];
  }

  private loadTrack(track: SoundtrackTrack, shouldPlay: boolean, pushHistory = true): void {
    if (pushHistory && this.currentTrack && this.currentTrack.id !== track.id) {
      this.history.push(this.currentTrack.id);
      if (this.history.length > 25) this.history.shift();
    }

    this.currentTrack = track;
    this.currentTime = 0;
    this.duration = this.durationsById[track.id] ?? track.durationSec ?? 0;

    const audio = this.ensureAudio();
    if (!audio) return;

    if (this.loadedTrackId !== track.id) {
      this.loadedTrackId = track.id;
      this.isLoading = true;
      audio.src = track.src;
      audio.currentTime = 0;
      audio.load();
    } else if (shouldPlay && audio.ended) {
      audio.currentTime = 0;
    }

    if (this.usingFallback) {
      this.usingFallback = false;
      this.onFallbackChange?.(false);
    }

    this.emit(true);

    if (shouldPlay && this.enabled && !this.muted && !this.userPaused) {
      this.attemptPlay();
    }
  }

  private attemptPlay(): void {
    const audio = this.ensureAudio();
    if (!audio) return;
    if (this.loadedTrackId !== this.currentTrack.id) {
      this.loadedTrackId = this.currentTrack.id;
      this.isLoading = true;
      audio.src = this.currentTrack.src;
      audio.load();
    }
    const targetVol = this.getTargetVolume();
    audio.volume = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this.isPlaying = true;
          this.isLoading = false;
          this.fadeVolumeTo(targetVol, 320);
          this.emit(true);
        })
        .catch((err: unknown) => {
          const name = (err as { name?: string })?.name;
          // Autoplay bloqueado antes de interacción: no activar fallback, esperar unlock()
          if (name === 'NotAllowedError' || name === 'AbortError') {
            this.isPlaying = false;
            this.emit(true);
          } else {
            this.isPlaying = false;
            this.isLoading = false;
            if (!this.usingFallback) {
              this.usingFallback = true;
              this.onFallbackChange?.(true);
            }
            this.emit(true);
          }
        });
    }
  }

  public unlock(): void {
    if (!this.enabled || this.muted || this.userPaused || this.contextMode === 'none') return;
    if (this.usingFallback) return;
    if (!this.isPlaying) {
      this.attemptPlay();
    } else {
      this.fadeVolumeTo(this.getTargetVolume(), 180);
    }
  }

  public setContextMode(mode: ContextMode): void {
    if (this.contextMode === mode) return;
    const prev = this.contextMode;
    this.contextMode = mode;

    if (mode === 'none') {
      this.fadeVolumeTo(0, 200, () => this.audio?.pause());
      this.emit(true);
      return;
    }

    // Si el usuario eligió una canción manualmente, la respetamos al entrar a menú/partido
    if (this.manualOverride && !this.adaptiveMode) {
      if (this.enabled && !this.muted && !this.userPaused && !this.isPlaying) {
        this.attemptPlay();
      }
      return;
    }

    // Al cambiar entre menú y partido con modo adaptativo, elegir pista acorde al contexto
    if (prev !== 'none' && this.adaptiveMode) {
      this.manualOverride = false;
      const desiredMood: TrackMood = mode === 'menu' ? 'menu' : this.matchMood;
      const pool = this.getPool(desiredMood);
      if (!pool.some((t) => t.id === this.currentTrack.id)) {
        const next = this.pickFromPool(pool, this.currentTrack.id);
        this.loadTrack(next, this.enabled && !this.muted && !this.userPaused);
        return;
      }
    }

    if (this.enabled && !this.muted && !this.userPaused && !this.isPlaying) {
      this.attemptPlay();
    }
    this.emit(true);
  }

  public setMatchMood(mood: Exclude<TrackMood, 'menu'>): { changed: boolean; track: SoundtrackTrack } {
    this.matchMood = mood;
    if (!this.adaptiveMode || this.manualOverride || this.contextMode !== 'match') {
      return { changed: false, track: this.currentTrack };
    }
    const pool = this.getPool(mood);
    if (!pool.some((t) => t.id === this.currentTrack.id)) {
      const next = this.pickFromPool(pool, this.currentTrack.id);
      this.loadTrack(next, this.enabled && !this.muted && !this.userPaused);
      return { changed: true, track: next };
    }
    return { changed: false, track: this.currentTrack };
  }

  public randomizeForMatch(excludeCurrent = true, moodOverride?: Exclude<TrackMood, 'menu'>): SoundtrackTrack {
    if (moodOverride) this.matchMood = moodOverride;
    if (this.manualOverride && !this.adaptiveMode) {
      return this.currentTrack;
    }
    const pool = this.getPool(this.matchMood);
    const next = this.pickFromPool(pool, excludeCurrent ? this.currentTrack.id : undefined);
    this.manualOverride = false;
    this.loadTrack(next, this.enabled && !this.muted && !this.userPaused);
    return next;
  }

  public selectTrack(trackId: string, autoPlay = true): SoundtrackTrack | null {
    const found = this.tracks.find((t) => t.id === trackId);
    if (!found) return null;
    this.manualOverride = true;
    this.userPaused = !autoPlay;
    this.loadTrack(found, autoPlay && this.enabled && !this.muted);
    return found;
  }

  public setPreferredInitialTrack(trackId: string | null): void {
    if (!trackId) return;
    const found = this.tracks.find((t) => t.id === trackId);
    if (found) {
      this.currentTrack = found;
      this.manualOverride = true;
      this.emit(true);
    }
  }

  public advanceTrack(autoFromEnd = false): SoundtrackTrack {
    const pool = this.adaptiveMode && !this.manualOverride
      ? this.getPool(this.contextMode === 'menu' ? 'menu' : this.matchMood)
      : this.tracks;
    // Al pulsar "siguiente" manualmente o cuando termina una canción, recorrer todo el catálogo si solo hay 1
    const candidates = autoFromEnd && this.adaptiveMode && !this.manualOverride ? pool : this.tracks;
    const next = this.pickFromPool(candidates, this.currentTrack.id);
    if (!autoFromEnd) {
      this.userPaused = false;
    }
    this.loadTrack(next, this.enabled && !this.muted && !this.userPaused);
    return next;
  }

  public previousTrack(): SoundtrackTrack {
    const audio = this.audio;
    // Como en FIFA / Spotify: si llevas más de 3s, reinicia la canción actual
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      this.currentTime = 0;
      this.emit(true);
      return this.currentTrack;
    }

    const prevId = this.history.pop();
    if (prevId) {
      const prev = this.tracks.find((t) => t.id === prevId);
      if (prev) {
        this.userPaused = false;
        this.loadTrack(prev, this.enabled && !this.muted, false);
        return prev;
      }
    }

    const curIdx = this.tracks.findIndex((t) => t.id === this.currentTrack.id);
    const prev = this.tracks[(curIdx - 1 + this.tracks.length) % this.tracks.length];
    this.userPaused = false;
    this.loadTrack(prev, this.enabled && !this.muted, false);
    return prev;
  }

  public togglePlayPause(): boolean {
    if (!this.enabled || this.muted) {
      this.userPaused = false;
      this.enabled = true;
      this.attemptPlay();
      return true;
    }
    if (this.isPlaying) {
      this.userPaused = true;
      this.fadeVolumeTo(0, 180, () => this.audio?.pause());
      this.emit(true);
      return false;
    }
    this.userPaused = false;
    this.attemptPlay();
    return true;
  }

  public seek(seconds: number): void {
    const audio = this.audio;
    if (!audio || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(this.duration || seconds, seconds));
    audio.currentTime = clamped;
    this.currentTime = clamped;
    this.emit(true);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.fadeVolumeTo(0, 180, () => this.audio?.pause());
    } else if (!this.muted && !this.userPaused && this.contextMode !== 'none') {
      this.attemptPlay();
    }
    this.emit(true);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.fadeVolumeTo(0, 120);
    } else if (this.enabled && !this.userPaused && this.contextMode !== 'none') {
      if (!this.isPlaying) {
        this.attemptPlay();
      } else {
        this.fadeVolumeTo(this.getTargetVolume(), 180);
      }
    }
    this.emit(true);
  }

  public setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.audio && this.isPlaying) {
      this.audio.volume = this.getTargetVolume();
    }
    this.emit(true);
  }

  public setShuffle(shuffle: boolean): void {
    this.shuffle = shuffle;
    this.emit(true);
  }

  public setAdaptiveMode(adaptive: boolean): void {
    this.adaptiveMode = adaptive;
    if (adaptive) {
      this.manualOverride = false;
    }
    this.emit(true);
  }

  public getCurrentTrack(): SoundtrackTrack {
    return this.currentTrack;
  }

  public getMatchMood(): Exclude<TrackMood, 'menu'> {
    return this.matchMood;
  }

  public getSnapshot(): MusicPlaybackSnapshot {
    return {
      track: this.currentTrack,
      isPlaying: this.isPlaying,
      currentTime: this.currentTime,
      duration: this.duration || this.durationsById[this.currentTrack.id] || 0,
      shuffle: this.shuffle,
      adaptiveMode: this.adaptiveMode,
      isLoading: this.isLoading,
      usingFallback: this.usingFallback,
      durationsById: { ...this.durationsById },
    };
  }

  public subscribe(listener: (snap: MusicPlaybackSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(force: boolean): void {
    if (force) this.lastEmitTime = performance.now();
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
