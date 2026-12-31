import {
  clamp,
  type BallState,
  type MatchState,
  type PlayerState,
  type PointReason,
  type ReplayCameraAngle,
  type ReplaySpeed,
  type SfxEvent,
  type Team,
} from '@frontenis/shared';

export interface ReplaySfxEntry {
  t: number;
  event: SfxEvent;
}

export interface ReplayFrame {
  t: number;
  ball: BallState;
  players: PlayerState[];
  lastShotSpeedKmh: number;
  rallyCount: number;
}

export interface PointReplayClip {
  id: number;
  pointNumber: number;
  winner: Team;
  scorerId: string | null;
  scorerName: string;
  reason: PointReason;
  scoresAfter: Record<Team, number>;
  rallyCount: number;
  maxSpeedKmh: number;
  duration: number;
  impactTime: number; // momento aproximado del fallo / punto
  frames: ReplayFrame[];
  sfxEvents: ReplaySfxEntry[];
  baseState: MatchState;
}

export interface ReplayCameraPresetMeta {
  id: ReplayCameraAngle;
  label: string;
  short: string;
  camNumber: string;
  keyHint: string;
}

export const REPLAY_CAMERA_PRESETS: ReplayCameraPresetMeta[] = [
  { id: 'auto', label: 'Director en vivo', short: 'AUTO', camNumber: 'LIVE', keyHint: '1' },
  { id: 'tv', label: 'Cámara Televisión', short: 'TV', camNumber: 'CAM 1', keyHint: '2' },
  { id: 'frontis', label: 'Ángulo Frontis', short: 'Frontis', camNumber: 'CAM 2', keyHint: '3' },
  { id: 'ball', label: 'Seguimiento Bola', short: 'Bola', camNumber: 'CAM 3', keyHint: '4' },
  { id: 'aerial', label: 'Cámara Aérea', short: 'Aérea', camNumber: 'CAM 4', keyHint: '5' },
  { id: 'player', label: 'Enfoque Jugador', short: 'Jugador', camNumber: 'CAM 5', keyHint: '6' },
];

const MAX_RECORDED_POINTS = 20;
const MAX_CLIP_DURATION_SEC = 5.5;
const MIN_SAMPLE_INTERVAL = 1 / 32;
const PRE_SERVE_BUFFER_SEC = 0.55;

function clonePlayer(p: PlayerState): PlayerState {
  return { ...p };
}

function cloneBall(b: BallState): BallState {
  return { ...b };
}

function cloneMatchState(s: MatchState): MatchState {
  return {
    ...s,
    config: { ...s.config },
    scores: { ...s.scores },
    setsWon: { ...s.setsWon },
    players: s.players.map(clonePlayer),
    ball: cloneBall(s.ball),
    predictedBounce: null,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Graba los movimientos de la partida (jugadores, pelota y eventos SFX) para
 * poder replicarlos fielmente como una cámara de televisión en repetición.
 */
export class ReplayRecorder {
  private clips: PointReplayClip[] = [];
  private activeFrames: ReplayFrame[] = [];
  private activeSfx: ReplaySfxEntry[] = [];
  private preServeFrames: ReplayFrame[] = [];
  private recordingClock = 0;
  private isRecordingRally = false;
  private lastSampleTime = -1;
  private lastShotIdRecorded = -1;
  private impactTime = 0;
  private peakSpeed = 0;
  private lastPhase: MatchState['phase'] = 'serve_ready';
  private nextClipId = 1;
  private pointCounter = 0;

  public resetAll(): void {
    this.clips = [];
    this.activeFrames = [];
    this.activeSfx = [];
    this.preServeFrames = [];
    this.recordingClock = 0;
    this.isRecordingRally = false;
    this.lastSampleTime = -1;
    this.lastShotIdRecorded = -1;
    this.impactTime = 0;
    this.peakSpeed = 0;
    this.lastPhase = 'serve_ready';
    this.nextClipId = 1;
    this.pointCounter = 0;
  }

  public getClips(): PointReplayClip[] {
    return this.clips;
  }

  public getLatestClip(): PointReplayClip | null {
    return this.clips.length > 0 ? this.clips[this.clips.length - 1] : null;
  }

  public recordSfx(event: SfxEvent): void {
    if (!this.isRecordingRally) return;
    if (
      event.kind === 'point_win' ||
      event.kind === 'point_lose' ||
      event.kind === 'match_over'
    ) {
      return;
    }
    this.activeSfx.push({ t: this.recordingClock, event: { ...event } });
  }

  public recordState(state: MatchState, dt: number): PointReplayClip | null {
    const safeDt = clamp(dt, 0, 0.08);
    const prevPhase = this.lastPhase;
    this.lastPhase = state.phase;

    // 1) En serve_ready guardamos un pequeño buffer previo al golpe de saque
    if (state.phase === 'serve_ready' || state.phase === 'pasa_notice') {
      if (this.isRecordingRally) {
        this.activeFrames = [];
        this.activeSfx = [];
        this.isRecordingRally = false;
        this.recordingClock = 0;
        this.lastSampleTime = -1;
        this.lastShotIdRecorded = -1;
        this.peakSpeed = 0;
      }

      this.recordingClock += safeDt;
      if (
        this.preServeFrames.length === 0 ||
        this.recordingClock - this.preServeFrames[this.preServeFrames.length - 1].t >=
          MIN_SAMPLE_INTERVAL
      ) {
        this.preServeFrames.push({
          t: this.recordingClock,
          ball: cloneBall(state.ball),
          players: state.players.map(clonePlayer),
          lastShotSpeedKmh: state.lastShotSpeedKmh,
          rallyCount: state.rallyCount,
        });
        const cutoff = this.recordingClock - PRE_SERVE_BUFFER_SEC;
        while (this.preServeFrames.length > 2 && this.preServeFrames[0].t < cutoff) {
          this.preServeFrames.shift();
        }
      }
      return null;
    }

    // 2) Al pasar de serve_ready -> rally iniciamos el clip incluyendo el buffer previo
    if (state.phase === 'rally' && !this.isRecordingRally) {
      this.isRecordingRally = true;
      this.activeSfx = [];
      this.peakSpeed = state.lastShotSpeedKmh;
      this.impactTime = 0;

      if (this.preServeFrames.length > 0) {
        const startOffset = this.preServeFrames[0].t;
        this.activeFrames = this.preServeFrames.map((f) => ({
          ...f,
          t: Math.max(0, f.t - startOffset),
        }));
        this.recordingClock =
          this.activeFrames[this.activeFrames.length - 1].t + safeDt;
      } else {
        this.activeFrames = [];
        this.recordingClock = 0;
      }
      this.preServeFrames = [];
      this.lastSampleTime = -1;
      this.lastShotIdRecorded = state.ball.lastShotId;
    }

    // 3) Grabar fotogramas durante rally y el seguimiento breve en point_over
    if (
      (state.phase === 'rally' || state.phase === 'point_over') &&
      this.isRecordingRally
    ) {
      if (prevPhase !== 'point_over' && state.phase === 'point_over') {
        this.impactTime = this.recordingClock;
      }

      this.recordingClock += safeDt;
      if (state.lastShotSpeedKmh > this.peakSpeed) {
        this.peakSpeed = state.lastShotSpeedKmh;
      }

      const shotChanged = state.ball.lastShotId !== this.lastShotIdRecorded;
      const shouldSample =
        shotChanged ||
        this.lastSampleTime < 0 ||
        this.recordingClock - this.lastSampleTime >= MIN_SAMPLE_INTERVAL;

      if (shouldSample) {
        this.lastSampleTime = this.recordingClock;
        this.lastShotIdRecorded = state.ball.lastShotId;
        this.activeFrames.push({
          t: this.recordingClock,
          ball: cloneBall(state.ball),
          players: state.players.map(clonePlayer),
          lastShotSpeedKmh: state.lastShotSpeedKmh,
          rallyCount: state.rallyCount,
        });

        // Recortar ventana deslizante si un punto dura demasiado
        const cutoff = this.recordingClock - MAX_CLIP_DURATION_SEC;
        if (this.activeFrames.length > 60 && this.activeFrames[0].t < cutoff) {
          let dropCount = 0;
          while (
            dropCount < this.activeFrames.length - 10 &&
            this.activeFrames[dropCount].t < cutoff
          ) {
            dropCount += 1;
          }
          if (dropCount > 0) {
            const shiftT = this.activeFrames[dropCount].t;
            this.activeFrames = this.activeFrames
              .slice(dropCount)
              .map((f) => ({ ...f, t: f.t - shiftT }));
            this.activeSfx = this.activeSfx
              .filter((s) => s.t >= shiftT)
              .map((s) => ({ ...s, t: s.t - shiftT }));
            this.recordingClock = Math.max(0, this.recordingClock - shiftT);
            this.lastSampleTime = Math.max(0, this.lastSampleTime - shiftT);
            this.impactTime = Math.max(0, this.impactTime - shiftT);
          }
        }
      }
    }

    // 4) Cuando entramos en replay (o match_over), consolidar y archivar el clip del punto
    if (
      (state.phase === 'replay' || (state.phase === 'match_over' && prevPhase !== 'match_over')) &&
      this.isRecordingRally &&
      this.activeFrames.length >= 2 &&
      state.lastPointWinner &&
      state.lastPointReason
    ) {
      return this.finalizeClip(state);
    }

    return null;
  }

  public finalizeClip(state: MatchState): PointReplayClip | null {
    if (!this.isRecordingRally || this.activeFrames.length < 2) return null;
    if (!state.lastPointWinner || !state.lastPointReason) return null;

    const winner = state.lastPointWinner;
    const scorerId = state.lastPointScorerId;
    const scorerObj =
      (scorerId ? state.players.find((p) => p.id === scorerId) : null) ??
      state.players.find((p) => p.team === winner) ??
      state.players[0];

    const duration = Math.max(0.5, this.activeFrames[this.activeFrames.length - 1].t);
    const impactTime =
      this.impactTime > 0 ? Math.min(this.impactTime, duration) : Math.max(0.2, duration - 0.9);

    this.pointCounter += 1;
    const clip: PointReplayClip = {
      id: this.nextClipId++,
      pointNumber: this.pointCounter,
      winner,
      scorerId,
      scorerName: scorerObj?.nickname ?? (winner === 'A' ? 'Equipo A' : 'Equipo B'),
      reason: state.lastPointReason,
      scoresAfter: { ...state.scores },
      rallyCount: this.activeFrames[this.activeFrames.length - 1].rallyCount,
      maxSpeedKmh: Math.round(this.peakSpeed),
      duration,
      impactTime,
      frames: this.activeFrames,
      sfxEvents: this.activeSfx,
      baseState: cloneMatchState(state),
    };

    this.clips.push(clip);
    if (this.clips.length > MAX_RECORDED_POINTS) {
      this.clips.shift();
    }

    this.activeFrames = [];
    this.activeSfx = [];
    this.preServeFrames = [];
    this.isRecordingRally = false;
    this.recordingClock = 0;
    this.lastSampleTime = -1;
    this.lastShotIdRecorded = -1;
    this.impactTime = 0;
    this.peakSpeed = 0;

    return clip;
  }
}

/**
 * Calcula la velocidad efectiva de reproducción (con cámara lenta automática en el desenlace).
 */
export function resolveReplaySpeed(
  clip: PointReplayClip,
  time: number,
  speedSetting: ReplaySpeed,
): number {
  if (speedSetting !== 'auto') return speedSetting;
  // Cámara lenta 0.9 s antes del detonante para ver venir el fallo / salida de la pelota
  const slowStart = Math.max(0, clip.impactTime - 0.9);
  if (time >= slowStart && time <= clip.duration) {
    return 0.5;
  }
  return 1.0;
}

/**
 * Director de cámara automático: realiza cortes televisivos en vivo según el ritmo del punto.
 */
export function resolveDirectorCamera(
  clip: PointReplayClip,
  time: number,
): Exclude<ReplayCameraAngle, 'auto'> {
  const duration = Math.max(0.5, clip.duration);
  const p = clamp(time / duration, 0, 1);

  if (duration < 3.6) {
    if (p < 0.48) return 'tv';
    if (p < 0.82) return 'frontis';
    return 'player';
  }

  // Arranque desde atrás del sacador -> corte rápido a panorámica TV
  if (time < 1.15) return 'player';
  if (p >= 0.72) {
    return p >= 0.9 ? 'player' : 'ball';
  }

  // Durante el peloteo, alternar cada ~2.6 s entre TV, Frontis y Aérea/Bola
  const segment = Math.floor((time - 1.15) / 2.6);
  const cycle: Array<Exclude<ReplayCameraAngle, 'auto'>> = ['tv', 'frontis', 'ball', 'aerial'];
  return cycle[Math.abs(segment) % cycle.length];
}

/**
 * Interpola un estado de partida completo a partir de la grabación para un tiempo dado.
 */
export function sampleReplayState(clip: PointReplayClip, time: number): MatchState {
  const frames = clip.frames;
  const clampedT = clamp(time, 0, clip.duration);

  if (frames.length === 1) {
    return {
      ...clip.baseState,
      phase: 'replay',
      ball: cloneBall(frames[0].ball),
      players: frames[0].players.map(clonePlayer),
      lastShotSpeedKmh: frames[0].lastShotSpeedKmh,
      rallyCount: frames[0].rallyCount,
      predictedBounce: null,
    };
  }

  // Búsqueda binaria rápida del intervalo [lo, hi]
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= clampedT) lo = mid;
    else hi = mid;
  }

  const f0 = frames[lo];
  const f1 = frames[hi];
  const span = Math.max(0.0001, f1.t - f0.t);
  const alpha = clamp((clampedT - f0.t) / span, 0, 1);

  const b0 = f0.ball;
  const b1 = f1.ball;
  const ballJumpDist = Math.hypot(b1.x - b0.x, b1.y - b0.y, b1.z - b0.z);
  const snapBall = ballJumpDist > 3.5;
  const ballSrc = alpha >= 0.5 ? b1 : b0;

  const ball: BallState = snapBall
    ? cloneBall(ballSrc)
    : {
        ...ballSrc,
        x: lerp(b0.x, b1.x, alpha),
        y: lerp(b0.y, b1.y, alpha),
        z: lerp(b0.z, b1.z, alpha),
        vx: lerp(b0.vx, b1.vx, alpha),
        vy: lerp(b0.vy, b1.vy, alpha),
        vz: lerp(b0.vz, b1.vz, alpha),
        spinX: lerp(b0.spinX, b1.spinX, alpha),
        spinY: lerp(b0.spinY, b1.spinY, alpha),
        spinZ: lerp(b0.spinZ ?? 0, b1.spinZ ?? 0, alpha),
        speedKmh: Math.round(lerp(b0.speedKmh, b1.speedKmh, alpha)),
      };

  const players: PlayerState[] = f0.players.map((p0, idx) => {
    const p1 = f1.players[idx] ?? p0;
    const src = alpha >= 0.5 ? p1 : p0;
    return {
      ...src,
      x: lerp(p0.x, p1.x, alpha),
      y: lerp(p0.y ?? 0, p1.y ?? 0, alpha),
      z: lerp(p0.z, p1.z, alpha),
      vx: lerp(p0.vx, p1.vx, alpha),
      vy: lerp(p0.vy ?? 0, p1.vy ?? 0, alpha),
      vz: lerp(p0.vz, p1.vz, alpha),
      facingX: lerp(p0.facingX, p1.facingX, alpha),
      facingZ: lerp(p0.facingZ, p1.facingZ, alpha),
      landingRecoveryTimer: lerp(p0.landingRecoveryTimer ?? 0, p1.landingRecoveryTimer ?? 0, alpha),
      diveTimer: lerp(p0.diveTimer ?? 0, p1.diveTimer ?? 0, alpha),
      diveRecoveryTimer: lerp(p0.diveRecoveryTimer ?? 0, p1.diveRecoveryTimer ?? 0, alpha),
      swingTimer: lerp(p0.swingTimer, p1.swingTimer, alpha),
      chargeLevel: lerp(p0.chargeLevel, p1.chargeLevel, alpha),
    };
  });

  return {
    ...clip.baseState,
    phase: 'replay',
    ball,
    players,
    lastShotSpeedKmh: Math.round(lerp(f0.lastShotSpeedKmh, f1.lastShotSpeedKmh, alpha)),
    rallyCount: ballSrc === b1 ? f1.rallyCount : f0.rallyCount,
    predictedBounce: null,
  };
}

/**
 * Extrae los eventos SFX grabados ocurridos en el intervalo (prevT, nextT].
 */
export function collectReplaySfx(
  clip: PointReplayClip,
  prevT: number,
  nextT: number,
): SfxEvent[] {
  if (nextT <= prevT) return [];
  const out: SfxEvent[] = [];
  for (const entry of clip.sfxEvents) {
    if (entry.t > prevT && entry.t <= nextT) {
      out.push(entry.event);
    }
  }
  return out;
}
