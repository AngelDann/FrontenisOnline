import {
  CHARGE_MOVE_SPEED_MAX,
  CHARGE_MOVE_SPEED_MIN,
  COURT_LENGTH,
  PLAYER_GRAVITY,
  PLAYER_MAX_X,
  PLAYER_MAX_Z,
  PLAYER_MIN_X,
  PLAYER_MIN_Z,
  PLAYER_SPEED,
  PLAYER_SPRINT_SPEED,
  clamp,
  getBallPhysics,
  getEffectiveModifiers,
  predictNextBounce,
  type BouncePrediction,
  type MatchPhase,
  type MatchState,
  type PlayerInput,
} from '@frontenis/shared';

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/**
 * Cuantiza los floats de un PlayerInput para reducir tamaño de paquetes por red.
 */
export function quantizePlayerInput(input: PlayerInput): PlayerInput {
  return {
    moveX: r3(input.moveX),
    moveZ: r3(input.moveZ),
    aimX: r3(input.aimX),
    aimY: r3(input.aimY),
    aimWall: input.aimWall,
    aimWallZ: input.aimWallZ !== undefined ? r3(input.aimWallZ) : undefined,
    ...(input.aimWall === 'free'
      ? {
          aimDirX: input.aimDirX !== undefined ? r3(input.aimDirX) : 0,
          aimDirY: input.aimDirY !== undefined ? r3(input.aimDirY) : 0,
          aimDirZ: input.aimDirZ !== undefined ? r3(input.aimDirZ) : -1,
        }
      : {}),
    ...(input.lookYaw !== undefined ? { lookYaw: r3(input.lookYaw) } : {}),
    sprintHeld: input.sprintHeld,
    jumpRequested: input.jumpRequested,
    diveRequested: input.diveRequested,
    effectHeld: input.effectHeld,
    shotRequest: input.shotRequest,
    swingSide: input.swingSide,
    shotPower: input.shotPower !== undefined ? r3(input.shotPower) : undefined,
    chargeActive: input.chargeActive,
    chargeLevel: input.chargeLevel !== undefined ? r3(input.chargeLevel) : undefined,
    servePower: input.servePower !== undefined ? r3(input.servePower) : undefined,
    serveCharging: input.serveCharging,
  };
}

/**
 * Decide si un input debe enviarse de inmediato al servidor (0 ms de espera)
 * ante cambios de movimiento/acción, o si basta con el heartbeat periódico.
 */
export function shouldSendInputNow(
  next: PlayerInput,
  prev: PlayerInput | null,
  elapsedSec: number,
): boolean {
  if (next.shotRequest || next.jumpRequested || next.diveRequested) return true;
  if (!prev) return true;

  // Cambios discretos de movimiento o estado -> envío inmediato (elimina hasta 33 ms de lag percibido)
  if (
    Math.abs(next.moveX - prev.moveX) > 0.05 ||
    Math.abs(next.moveZ - prev.moveZ) > 0.05 ||
    Boolean(next.sprintHeld) !== Boolean(prev.sprintHeld) ||
    Boolean(next.effectHeld) !== Boolean(prev.effectHeld) ||
    Boolean(next.chargeActive) !== Boolean(prev.chargeActive) ||
    Boolean(next.serveCharging) !== Boolean(prev.serveCharging) ||
    (next.lookYaw !== undefined) !== (prev.lookYaw !== undefined) ||
    next.aimWall !== prev.aimWall ||
    next.swingSide !== prev.swingSide
  ) {
    return true;
  }

  // Mientras se mueve la mira o sube la barra de carga -> hasta 30 Hz
  const aimMoved =
    Math.abs(next.aimX - prev.aimX) > 0.025 ||
    Math.abs(next.aimY - prev.aimY) > 0.025 ||
    Math.abs((next.aimWallZ ?? 0) - (prev.aimWallZ ?? 0)) > 0.08 ||
    Math.abs((next.aimDirX ?? 0) - (prev.aimDirX ?? 0)) > 0.02 ||
    Math.abs((next.aimDirY ?? 0) - (prev.aimDirY ?? 0)) > 0.02 ||
    Math.abs((next.aimDirZ ?? -1) - (prev.aimDirZ ?? -1)) > 0.02 ||
    Math.abs((next.lookYaw ?? 0) - (prev.lookYaw ?? 0)) > 0.08 ||
    Math.abs((next.chargeLevel ?? 0) - (prev.chargeLevel ?? 0)) > 0.04;

  if (aimMoved && elapsedSec >= 0.033) return true;

  // Heartbeat ligero en reposo (12.5 Hz) para mantener vivo el estado sin saturar la red
  return elapsedSec >= 0.08;
}

/**
 * Suavizador y predictor de estado online ejecutado 100 % en el cliente:
 * 1) Predicción local del movimiento del jugador (0 ms de retraso al pulsar WASD/Shift) + reconciliación suave.
 * 2) Dead-reckoning físico de la pelota y jugadores remotos entre snapshots de 30 Hz -> 60–144 FPS fluidos.
 * 3) Cálculo local del indicador visual `predictedBounce` cuando el servidor lo omite (descarga al servidor).
 */
export class OnlineStatePredictor {
  private latestServerState: MatchState | null = null;
  private renderState: MatchState | null = null;
  private lastSnapshotTimeMs = 0;
  private lastPhase: MatchPhase | null = null;

  // Predicción local del jugador
  private localPredX = 0;
  private localPredZ = 0;
  private localPredInitialized = false;

  // Caché local de predicción de bote visual (cuando el servidor no la envía)
  private clientBouncePred: BouncePrediction | null = null;
  private lastBounceBallShotId = -1;
  private lastBounceVxSign = 0;
  private lastBounceVySign = 0;
  private lastBounceVzSign = 0;
  private bounceRefreshAccum = 0;

  public reset(): void {
    this.latestServerState = null;
    this.renderState = null;
    this.lastSnapshotTimeMs = 0;
    this.lastPhase = null;
    this.localPredInitialized = false;
    this.clientBouncePred = null;
    this.lastBounceBallShotId = -1;
    this.bounceRefreshAccum = 0;
  }

  public onServerState(state: MatchState, localPlayerId: string | null): void {
    const prevPhase = this.lastPhase;
    this.lastPhase = state.phase;
    this.latestServerState = state;
    this.lastSnapshotTimeMs = performance.now();

    // Sincronizar o reconciliar posición del jugador local
    const localPlayer = localPlayerId
      ? state.players.find((p) => p.id === localPlayerId)
      : undefined;
    if (localPlayer) {
      const phaseReset =
        prevPhase !== null &&
        prevPhase !== state.phase &&
        (state.phase === 'serve_ready' || state.phase === 'intro');
      const errDist = this.localPredInitialized
        ? Math.hypot(localPlayer.x - this.localPredX, localPlayer.z - this.localPredZ)
        : Infinity;

      if (!this.localPredInitialized || phaseReset || errDist > 2.2 || localPlayer.isDiving) {
        this.localPredX = localPlayer.x;
        this.localPredZ = localPlayer.z;
        this.localPredInitialized = true;
      } else if (errDist > 0.02) {
        // Reconciliación suave: corrige desfase sin teletransportes molestos
        const corr = errDist > 0.65 ? 0.42 : 0.22;
        this.localPredX += (localPlayer.x - this.localPredX) * corr;
        this.localPredZ += (localPlayer.z - this.localPredZ) * corr;
      }
    }

    // Si el servidor delegó el aro visual de bote (predictedBounce === null en rally), calcularlo en el cliente
    if (state.phase === 'rally') {
      if (state.predictedBounce) {
        this.clientBouncePred = state.predictedBounce;
      } else {
        const b = state.ball;
        const sx = Math.sign(b.vx);
        const sy = Math.sign(b.vy);
        const sz = Math.sign(b.vz);
        const bouncedOrHit =
          b.lastShotId !== this.lastBounceBallShotId ||
          sx !== this.lastBounceVxSign ||
          sz !== this.lastBounceVzSign ||
          (this.lastBounceVySign < 0 && sy > 0) ||
          !this.clientBouncePred ||
          this.clientBouncePred.time <= 0.04 ||
          this.bounceRefreshAccum >= 0.25;

        if (bouncedOrHit) {
          this.lastBounceBallShotId = b.lastShotId;
          this.lastBounceVxSign = sx;
          this.lastBounceVySign = sy;
          this.lastBounceVzSign = sz;
          this.bounceRefreshAccum = 0;
          this.clientBouncePred = predictNextBounce(b, state.config.ruleSet, state.config.ballType);
        }
      }
    } else {
      this.clientBouncePred = null;
      this.lastBounceBallShotId = -1;
    }
  }

  public getLatestServerState(): MatchState | null {
    return this.latestServerState;
  }

  public getPredictedBounce(): BouncePrediction | null {
    return this.latestServerState?.predictedBounce ?? this.clientBouncePred;
  }

  /**
   * Genera un estado suave a 60–144 FPS extrapolando desde el último snapshot autoritativo
   * y aplicando predicción local para el movimiento del jugador.
   */
  public sampleRenderState(
    dt: number,
    localPlayerId: string | null,
    localInput: PlayerInput,
  ): MatchState | null {
    const src = this.latestServerState;
    if (!src) return null;

    this.bounceRefreshAccum += dt;
    if (this.clientBouncePred && src.phase === 'rally') {
      this.clientBouncePred.time = Math.max(0, this.clientBouncePred.time - dt);
    }

    // Reutilizar estructura de renderState para minimizar GC por frame
    if (!this.renderState || this.renderState.players.length !== src.players.length) {
      this.renderState = {
        ...src,
        config: { ...src.config },
        scores: { ...src.scores },
        setsWon: { ...src.setsWon },
        players: src.players.map((p) => ({ ...p })),
        ball: { ...src.ball },
        predictedBounce: this.clientBouncePred ? { ...this.clientBouncePred } : null,
      };
    }

    const dst = this.renderState;
    dst.tick = src.tick;
    dst.phase = src.phase;
    dst.currentSet = src.currentSet;
    dst.setTarget = src.setTarget;
    dst.rallyCount = src.rallyCount;
    dst.longestRally = src.longestRally;
    dst.maxSpeedKmh = src.maxSpeedKmh;
    dst.lastShotSpeedKmh = src.lastShotSpeedKmh;
    dst.activeTeam = src.activeTeam;
    dst.servingTeam = src.servingTeam;
    dst.serverPlayerId = src.serverPlayerId;
    dst.servePasaCount = src.servePasaCount;
    dst.lastPointWinner = src.lastPointWinner;
    dst.lastPointScorerId = src.lastPointScorerId;
    dst.lastPointReason = src.lastPointReason;
    dst.matchWinner = src.matchWinner;
    dst.phaseTimer = src.phaseTimer;
    dst.replayDuration = src.replayDuration;
    dst.statusBanner = src.statusBanner;
    dst.scores.A = src.scores.A;
    dst.scores.B = src.scores.B;
    dst.setsWon.A = src.setsWon.A;
    dst.setsWon.B = src.setsWon.B;
    dst.predictedBounce = src.predictedBounce ?? this.clientBouncePred;
    dst.serveZoneWarning =
      dst.predictedBounce?.kind === 'falta'
        ? 'falta'
        : dst.predictedBounce?.kind === 'pasa'
          ? 'pasa'
          : src.serveZoneWarning;

    const nowMs = performance.now();
    // Acotar extrapolación a 65 ms (~2 intervalos de 30 Hz) para no sobrepasar paredes ni provocar goma elástica
    const extrapSec = clamp((nowMs - this.lastSnapshotTimeMs) / 1000, 0, 0.065);

    // 1) Pelota: dead-reckoning suave durante rally usando el perfil de la pelota activa
    Object.assign(dst.ball, src.ball);
    if (src.phase === 'rally' && extrapSec > 0.0005) {
      const b = src.ball;
      const bp = getBallPhysics(src.config.ballType);
      const speed = Math.hypot(b.vx, b.vy, b.vz);
      const damp = Math.max(
        0.75,
        1 - (bp.airDragLinear + bp.airDragQuadratic * speed) * extrapSec,
      );
      const px = b.x + b.vx * damp * extrapSec;
      const py = b.y + b.vy * extrapSec - 0.5 * bp.gravity * extrapSec * extrapSec;
      const pz = b.z + b.vz * damp * extrapSec;

      dst.ball.x = Math.max(bp.radius, px);
      dst.ball.y = Math.max(bp.radius, py);
      dst.ball.z = clamp(pz, bp.radius, COURT_LENGTH - bp.radius);
    }

    // 2) Jugadores: predicción local para el jugador propio, extrapolación corta para remotos
    const activePlay = src.phase === 'rally' || src.phase === 'serve_ready';
    const remoteExtrap = Math.min(extrapSec, 0.05);

    for (let i = 0; i < src.players.length; i++) {
      const sp = src.players[i];
      const dp = dst.players[i];
      Object.assign(dp, sp);

      if (sp.id === localPlayerId && activePlay && this.localPredInitialized) {
        if (!sp.isDiving) {
          const speedMult = getEffectiveModifiers(sp.characterId, sp.racketId, src.config.playTier).speedMult;
          let maxSpeed =
            localInput.sprintHeld && !sp.staminaExhausted && sp.stamina > 2 && !sp.chargeActive
              ? PLAYER_SPRINT_SPEED * speedMult
              : PLAYER_SPEED * speedMult;

          if (sp.chargeActive || localInput.chargeActive) {
            const c = clamp(localInput.chargeLevel ?? sp.chargeLevel, 0, 1);
            const chargeMult = CHARGE_MOVE_SPEED_MAX - (CHARGE_MOVE_SPEED_MAX - CHARGE_MOVE_SPEED_MIN) * c;
            maxSpeed = PLAYER_SPEED * speedMult * chargeMult;
          }
          if (sp.landingRecoveryTimer > 0.01 || sp.diveRecoveryTimer > 0.01) {
            maxSpeed *= 0.45;
          }

          let mx = localInput.moveX;
          let mz = localInput.moveZ;
          const mLen = Math.hypot(mx, mz);
          if (mLen > 1) {
            mx /= mLen;
            mz /= mLen;
          }

          if (mLen > 0.02) {
            this.localPredX = clamp(this.localPredX + mx * maxSpeed * dt, PLAYER_MIN_X, PLAYER_MAX_X);
            this.localPredZ = clamp(this.localPredZ + mz * maxSpeed * dt, PLAYER_MIN_Z, PLAYER_MAX_Z);
            dp.vx = mx * maxSpeed;
            dp.vz = mz * maxSpeed;
          } else {
            // Deslizar suavemente hacia la posición autoritativa cuando no hay input activo
            this.localPredX += (sp.x - this.localPredX) * Math.min(1, dt * 14);
            this.localPredZ += (sp.z - this.localPredZ) * Math.min(1, dt * 14);
          }

          // Mantener acotada la divergencia máxima frente al servidor autoritativo
          const dx = this.localPredX - sp.x;
          const dz = this.localPredZ - sp.z;
          const div = Math.hypot(dx, dz);
          if (div > 1.35) {
            const k = 1.35 / div;
            this.localPredX = sp.x + dx * k;
            this.localPredZ = sp.z + dz * k;
          }

          dp.x = this.localPredX;
          dp.z = this.localPredZ;
        }

        if (localInput.lookYaw !== undefined && Number.isFinite(localInput.lookYaw)) {
          dp.facingX = -Math.sin(localInput.lookYaw);
          dp.facingZ = -Math.cos(localInput.lookYaw);
        }

        if (sp.isJumping && extrapSec > 0) {
          dp.y = Math.max(0, sp.y + sp.vy * extrapSec - 0.5 * PLAYER_GRAVITY * extrapSec * extrapSec);
        }
      } else if (activePlay && remoteExtrap > 0.0005) {
        dp.x = clamp(sp.x + sp.vx * remoteExtrap, PLAYER_MIN_X, PLAYER_MAX_X);
        dp.z = clamp(sp.z + sp.vz * remoteExtrap, PLAYER_MIN_Z, PLAYER_MAX_Z);
        if (sp.isJumping) {
          dp.y = Math.max(0, sp.y + sp.vy * remoteExtrap - 0.5 * PLAYER_GRAVITY * remoteExtrap * remoteExtrap);
        }
      }
    }

    return dst;
  }
}
