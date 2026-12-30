import { computeBotInput } from './ai.js';
import {
  CHARGE_MOVE_SPEED_MAX,
  CHARGE_MOVE_SPEED_MIN,
  COURT_WIDTH,
  CUADRO_3_Z,
  CUADRO_5_Z,
  PASA_BANNER_SECONDS,
  PLAYER_ACCEL,
  PLAYER_MAX_X,
  PLAYER_MAX_Z,
  PLAYER_MIN_X,
  PLAYER_MIN_Z,
  PLAYER_RADIUS,
  PLAYER_REACH_XZ,
  PLAYER_REACH_Y,
  PLAYER_SPEED,
  PLAYER_SPRINT_ACCEL,
  PLAYER_SPRINT_SPEED,
  POINT_BANNER_SECONDS,
  SHOT_BUFFER_SECONDS,
  STAMINA_DRAIN_PER_SEC,
  STAMINA_EXHAUST_RECOVERY,
  STAMINA_MAX,
  STAMINA_REGEN_DELAY,
  STAMINA_REGEN_PER_SEC,
  SWING_ANIM_DURATION,
} from './constants.js';
import {
  clamp,
  computeShotVelocity,
  createInitialBall,
  evaluateShotQuality,
  getRequiredSwingSide,
  predictNextBounce,
  speedToKmh,
  stepBallPhysics,
} from './physics.js';
import {
  applyPasa,
  applyPoint,
  getServeLineZ,
  getSetTarget,
  otherTeam,
} from './rules.js';
import type {
  MatchConfig,
  MatchState,
  PlayerInput,
  PlayerProfile,
  PlayerRole,
  PlayerState,
  PointReason,
  SfxEvent,
  ShotType,
  SwingSide,
  Team,
} from './types.js';

export interface EngineParticipant {
  profile: PlayerProfile;
  team: Team;
  role: PlayerRole;
  isBot: boolean;
}

export interface EngineCallbacks {
  onSfx?: (event: SfxEvent) => void;
  onPoint?: (winner: Team, reason: PointReason, scores: Record<Team, number>) => void;
  onMatchOver?: (winner: Team, setsWon: Record<Team, number>) => void;
}

function emptyInput(): PlayerInput {
  return {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    effectHeld: false,
    shotRequest: null,
  };
}

function spawnPosition(team: Team, role: PlayerRole): { x: number; z: number } {
  if (role === 'delantero') {
    return team === 'A' ? { x: 3.1, z: 12.2 } : { x: 6.4, z: 13.0 };
  }
  if (role === 'zaguero') {
    return team === 'A' ? { x: 6.1, z: 19.6 } : { x: 3.8, z: 20.4 };
  }
  return team === 'A' ? { x: 3.8, z: 16.5 } : { x: 6.6, z: 18.2 };
}

interface ShotBufferEntry {
  type: ShotType;
  side?: SwingSide;
  shotPower?: number;
  timer: number;
  initialTimer: number;
}

export class FrontenisMatchEngine {
  public state: MatchState;
  private inputs = new Map<string, PlayerInput>();
  private shotBuffers = new Map<string, ShotBufferEntry>();
  private staminaRegenDelays = new Map<string, number>();
  private serveElapsed = 0;
  private callbacks: EngineCallbacks;

  constructor(
    config: MatchConfig,
    participants: EngineParticipant[],
    callbacks: EngineCallbacks = {},
  ) {
    this.callbacks = callbacks;

    const players: PlayerState[] = participants.map((p) => {
      const pos = spawnPosition(p.team, p.role);
      return {
        id: p.profile.id,
        nickname: p.profile.nickname,
        avatarId: p.profile.avatarId,
        kitColor: p.profile.kitColor,
        team: p.team,
        role: p.role,
        isBot: p.isBot,
        x: pos.x,
        z: pos.z,
        vx: 0,
        vz: 0,
        facingX: 0,
        facingZ: -1,
        swingTimer: 0,
        swingType: 'rasante',
        swingSide: 'forehand',
        lastSwingQuality: 'bueno',
        serveCharging: false,
        chargeActive: false,
        chargeLevel: 0,
        stamina: STAMINA_MAX,
        sprinting: false,
        staminaExhausted: false,
        wrongSideTimer: 0,
        expectedSide: null,
        aimX: 0,
        aimY: 0,
        aimWall: 'frontis',
        aimWallZ: 0,
        effectActive: false,
        hitCooldown: 0,
      };
    });

    const firstServer =
      players.find((p) => p.team === 'A' && p.role !== 'zaguero') ?? players[0];

    this.state = {
      tick: 0,
      config: { ...config },
      phase: 'serve_ready',
      scores: { A: 0, B: 0 },
      setsWon: { A: 0, B: 0 },
      currentSet: 1,
      setTarget: getSetTarget(config.format, 1),
      rallyCount: 0,
      longestRally: 0,
      maxSpeedKmh: 0,
      lastShotSpeedKmh: 0,
      activeTeam: 'A',
      servingTeam: 'A',
      serverPlayerId: firstServer.id,
      servePasaCount: 0,
      lastPointWinner: null,
      lastPointReason: null,
      matchWinner: null,
      phaseTimer: 0,
      statusBanner: 'Elige tu golpe para sacar',
      players,
      ball: createInitialBall(firstServer.x + 0.42, 0.92, firstServer.z - 0.5),
      predictedBounce: null,
      serveZoneWarning: 'ok',
    };

    this.resetForServe();
  }

  public setPlayerInput(playerId: string, input: PlayerInput): void {
    const prev = this.inputs.get(playerId) ?? emptyInput();
    const resolvedPower = input.shotPower ?? input.servePower;
    this.inputs.set(playerId, {
      moveX: clamp(input.moveX, -1, 1),
      moveZ: clamp(input.moveZ, -1, 1),
      aimX: clamp(input.aimX, -1, 1),
      aimY: clamp(input.aimY, -1, 1),
      aimWall: input.aimWall === 'left_wall' ? 'left_wall' : 'frontis',
      aimWallZ: clamp(input.aimWallZ ?? 0, 0, 39),
      sprintHeld: Boolean(input.sprintHeld),
      effectHeld: Boolean(input.effectHeld),
      shotRequest: null,
      swingSide: input.swingSide,
      shotPower: resolvedPower,
      chargeActive: Boolean(input.chargeActive || input.serveCharging),
      chargeLevel: clamp(input.chargeLevel ?? 0, 0, 1),
      servePower: input.servePower,
      serveCharging: Boolean(input.serveCharging),
    });
    if (input.shotRequest) {
      this.shotBuffers.set(playerId, {
        type: input.shotRequest,
        side: input.swingSide,
        shotPower: resolvedPower,
        timer: SHOT_BUFFER_SECONDS,
        initialTimer: SHOT_BUFFER_SECONDS,
      });
      // Disparar la animación visual completa de Derecha/Revés al instante
      if (this.state.phase === 'rally') {
        const player = this.state.players.find((pl) => pl.id === playerId);
        if (player && player.hitCooldown <= 0) {
          player.swingTimer = SWING_ANIM_DURATION;
          player.swingSide =
            input.swingSide ?? (this.state.ball.x >= player.x ? 'forehand' : 'backhand');
          player.swingType = input.shotRequest;
          player.chargeActive = false;
          player.chargeLevel = 0;
        }
      }
    } else if (prev.shotRequest && !this.shotBuffers.has(playerId)) {
      this.shotBuffers.set(playerId, {
        type: prev.shotRequest,
        side: prev.swingSide,
        shotPower: prev.shotPower ?? prev.servePower,
        timer: SHOT_BUFFER_SECONDS,
        initialTimer: SHOT_BUFFER_SECONDS,
      });
    }
  }

  public convertPlayerToBot(playerId: string, botLabel?: string): void {
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (!p) return;
    p.isBot = true;
    if (botLabel) p.nickname = botLabel;
  }

  public resetForServe(): void {
    const state = this.state;
    const serveLineZ = getServeLineZ(state.config.ruleSet);

    for (const p of state.players) {
      const base = spawnPosition(p.team, p.role);
      p.x = base.x;
      p.z = base.z;
      p.vx = 0;
      p.vz = 0;
      p.swingTimer = 0;
      p.serveCharging = false;
      p.chargeActive = false;
      p.chargeLevel = 0;
      p.stamina = STAMINA_MAX;
      p.sprinting = false;
      p.staminaExhausted = false;
      p.wrongSideTimer = 0;
      p.expectedSide = null;
      p.hitCooldown = 0;
      this.staminaRegenDelays.set(p.id, 0);
      if (p.id === state.serverPlayerId) {
        p.x = p.team === 'A' ? 3.8 : 6.2;
        p.z = serveLineZ + 0.55;
      } else if (p.team === state.servingTeam) {
        p.x = p.team === 'A' ? 6.8 : 3.2;
        p.z = serveLineZ + 3.2;
      } else {
        p.x = p.role === 'delantero' ? 3.6 : 5.8;
        p.z = p.role === 'delantero' ? 12.6 : 20.6;
      }
    }

    const server = state.players.find((p) => p.id === state.serverPlayerId) ?? state.players[0];
    state.ball = createInitialBall(server.x + 0.42, 0.92, server.z - 0.5);
    state.ball.isServeBall = true;
    state.ball.hitFrontis = false;
    state.rallyCount = 0;
    state.lastShotSpeedKmh = 0;
    state.activeTeam = state.servingTeam;
    state.phase = 'serve_ready';
    state.phaseTimer = 0;
    state.predictedBounce = null;
    state.serveZoneWarning = 'ok';
    state.statusBanner = `Saque de ${server.nickname}`;
    this.serveElapsed = 0;
    this.shotBuffers.clear();
  }

  public step(dt: number): void {
    const state = this.state;
    state.tick += 1;

    if (state.phase === 'match_over') {
      return;
    }

    // Temporizadores de banner de punto o pasa
    if (state.phase === 'point_over' || state.phase === 'pasa_notice') {
      state.phaseTimer -= dt;
      // Seguimos actualizando brevemente la física para sensación natural
      if (state.phase === 'point_over' && state.ball.y > 0.14) {
        stepBallPhysics(state.ball, dt * 0.65, state.config.ruleSet);
      }
      if (state.phaseTimer <= 0) {
        this.resetForServe();
      }
      return;
    }

    if (state.phase === 'serve_ready') {
      this.serveElapsed += dt;
    }

    // 1. Obtener inputs (humanos + bots) y mover jugadores
    for (const player of state.players) {
      if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
      if (player.hitCooldown > 0) player.hitCooldown = Math.max(0, player.hitCooldown - dt);
      if (player.wrongSideTimer > 0) {
        player.wrongSideTimer = Math.max(0, player.wrongSideTimer - dt);
        if (player.wrongSideTimer <= 0) player.expectedSide = null;
      }

      let input: PlayerInput;
      if (player.isBot) {
        input = computeBotInput(state, player, state.config.botDifficulty, this.serveElapsed);
        if (input.shotRequest) {
          this.shotBuffers.set(player.id, {
            type: input.shotRequest,
            side: input.swingSide,
            shotPower: input.shotPower ?? input.servePower,
            timer: SHOT_BUFFER_SECONDS,
            initialTimer: SHOT_BUFFER_SECONDS,
          });
        }
      } else {
        input = this.inputs.get(player.id) ?? emptyInput();
      }

      player.aimX = input.aimX;
      player.aimY = input.aimY;
      player.aimWall = input.aimWall === 'left_wall' ? 'left_wall' : 'frontis';
      player.aimWallZ = clamp(input.aimWallZ ?? 0, 0, 39);
      player.effectActive = input.effectHeld;
      player.serveCharging =
        state.phase === 'serve_ready' &&
        player.id === state.serverPlayerId &&
        Boolean(input.serveCharging || input.chargeActive);
      player.chargeActive =
        player.serveCharging ||
        (state.phase === 'rally' &&
          player.team === state.activeTeam &&
          Boolean(input.chargeActive));
      player.chargeLevel = player.chargeActive ? clamp(input.chargeLevel ?? 0.5, 0, 1) : 0;
      if (player.chargeActive && input.swingSide) {
        player.swingSide = input.swingSide;
      }

      // En serve_ready, mantener al sacador en su zona reglamentaria
      let len = Math.hypot(input.moveX, input.moveZ);
      const mx = len > 1 ? input.moveX / len : input.moveX;
      const mz = len > 1 ? input.moveZ / len : input.moveZ;

      // Mecánica de Sprint + Estamina (no se puede correr mientras cargas un golpe)
      const wantsSprint = Boolean(input.sprintHeld) && len > 0.15 && !player.chargeActive;
      const canSprint = wantsSprint && !player.staminaExhausted && player.stamina > 0;
      if (canSprint) {
        player.sprinting = true;
        player.stamina = Math.max(0, player.stamina - STAMINA_DRAIN_PER_SEC * dt);
        this.staminaRegenDelays.set(player.id, STAMINA_REGEN_DELAY);
        if (player.stamina <= 0.01) {
          player.stamina = 0;
          player.staminaExhausted = true;
          player.sprinting = false;
        }
      } else {
        player.sprinting = false;
        const delay = Math.max(0, (this.staminaRegenDelays.get(player.id) ?? 0) - dt);
        this.staminaRegenDelays.set(player.id, delay);
        if (delay <= 0 && player.stamina < STAMINA_MAX) {
          player.stamina = Math.min(STAMINA_MAX, player.stamina + STAMINA_REGEN_PER_SEC * dt);
        }
        if (player.staminaExhausted && player.stamina >= STAMINA_EXHAUST_RECOVERY) {
          player.staminaExhausted = false;
        }
      }

      // Al cargar el golpe en rally, el personaje se planta y se mueve más lento progresivamente
      let moveSpeed = player.sprinting ? PLAYER_SPRINT_SPEED : PLAYER_SPEED;
      let moveAccel = player.sprinting ? PLAYER_SPRINT_ACCEL : PLAYER_ACCEL;
      if (player.chargeActive && state.phase === 'rally') {
        const focusFactor =
          CHARGE_MOVE_SPEED_MAX -
          player.chargeLevel * (CHARGE_MOVE_SPEED_MAX - CHARGE_MOVE_SPEED_MIN);
        moveSpeed = PLAYER_SPEED * focusFactor;
        moveAccel = PLAYER_ACCEL * 0.85;
      }

      const targetVx = mx * moveSpeed;
      const targetVz = mz * moveSpeed;
      const blend = clamp(moveAccel * dt, 0, 1);
      player.vx += (targetVx - player.vx) * blend;
      player.vz += (targetVz - player.vz) * blend;

      player.x = clamp(player.x + player.vx * dt, PLAYER_MIN_X, PLAYER_MAX_X);
      player.z = clamp(player.z + player.vz * dt, PLAYER_MIN_Z, PLAYER_MAX_Z);

      // Si es sacador en serve_ready, impedir adelantarse de la línea de saque
      if (state.phase === 'serve_ready' && player.id === state.serverPlayerId) {
        const minServeZ = getServeLineZ(state.config.ruleSet) + 0.15;
        if (player.z < minServeZ) player.z = minServeZ;
        if (player.x > COURT_WIDTH - 0.6) player.x = COURT_WIDTH - 0.6;
      }

      // Orientación mirando hacia el frontis ligeramente girada por desplazamiento
      const fx = clamp(player.vx * 0.08, -0.45, 0.45);
      const fz = -1;
      const flen = Math.hypot(fx, fz);
      player.facingX = fx / flen;
      player.facingZ = fz / flen;
    }

    // Separación suave entre jugadores para evitar superposiciones
    for (let i = 0; i < state.players.length; i++) {
      for (let j = i + 1; j < state.players.length; j++) {
        const a = state.players[i];
        const b = state.players[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const minDist = PLAYER_RADIUS * 2.15;
        if (d > 0.001 && d < minDist) {
          const push = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x = clamp(a.x - nx * push, PLAYER_MIN_X, PLAYER_MAX_X);
          a.z = clamp(a.z - nz * push, PLAYER_MIN_Z, PLAYER_MAX_Z);
          b.x = clamp(b.x + nx * push, PLAYER_MIN_X, PLAYER_MAX_X);
          b.z = clamp(b.z + nz * push, PLAYER_MIN_Z, PLAYER_MAX_Z);
        }
      }
    }

    // 2. Actualizar bola en serve_ready o en rally
    if (state.phase === 'serve_ready') {
      const server = state.players.find((p) => p.id === state.serverPlayerId) ?? state.players[0];
      // Animación suave de bote frente al sacador (escala jugador 1.65 m)
      const bouncePhase = Math.abs(Math.sin(this.serveElapsed * 4.2));
      const serveSideOffset =
        server.serveCharging && server.swingSide === 'backhand' ? -0.42 : 0.42;
      state.ball.x = server.x + serveSideOffset;
      state.ball.y = 0.22 + bouncePhase * 0.78;
      state.ball.z = server.z - 0.5;
      state.ball.vx = 0;
      state.ball.vy = 0;
      state.ball.vz = 0;
      state.ball.speedKmh = 0;
      state.predictedBounce = null;

      // Comprobar si el sacador solicitó el golpe
      const buffered = this.shotBuffers.get(server.id);
      if (buffered) {
        this.shotBuffers.delete(server.id);
        this.executeShot(server, buffered.type, true, buffered.side, buffered.shotPower, 1);
      }
    } else if (state.phase === 'rally') {
      // Procesar intentos de golpe de jugadores del equipo activo
      for (const player of state.players) {
        const buffered = this.shotBuffers.get(player.id);
        if (!buffered) continue;
        buffered.timer -= dt;
        if (buffered.timer <= 0) {
          this.shotBuffers.delete(player.id);
          continue;
        }
        if (player.team !== state.activeTeam || player.hitCooldown > 0) continue;

        const distXZ = Math.hypot(state.ball.x - player.x, state.ball.z - player.z);
        const canHitY = state.ball.y >= 0.06 && state.ball.y <= PLAYER_REACH_Y;
        if (state.ball.hitFrontis && distXZ <= PLAYER_REACH_XZ && canHitY) {
          const requestedSide: SwingSide =
            buffered.side ?? (state.ball.x >= player.x ? 'forehand' : 'backhand');
          const requiredSide = getRequiredSwingSide(state.ball.x, player.x);

          if (requiredSide !== 'either' && requestedSide !== requiredSide) {
            // Mecánica principal: golpear con el lado equivocado falla al aire
            this.shotBuffers.delete(player.id);
            player.swingTimer = SWING_ANIM_DURATION * 0.82;
            player.swingSide = requestedSide;
            player.swingType = buffered.type;
            player.lastSwingQuality = 'malo';
            player.chargeActive = false;
            player.chargeLevel = 0;
            player.wrongSideTimer = 0.85;
            player.expectedSide = requiredSide;
            player.hitCooldown = 0.16;
            this.callbacks.onSfx?.({
              kind: 'swing_miss',
              intensity: 0.85,
              x: player.x,
              y: state.ball.y,
              z: player.z,
            });
            continue;
          }

          const freshness = buffered.initialTimer > 0 ? buffered.timer / buffered.initialTimer : 1;
          this.shotBuffers.delete(player.id);
          this.executeShot(player, buffered.type, false, requestedSide, buffered.shotPower, freshness);
          break;
        }
      }

      // Integrar física de la pelota
      const res = stepBallPhysics(state.ball, dt, state.config.ruleSet);
      for (const ev of res.events) {
        this.callbacks.onSfx?.(ev);
      }

      if (res.pasa) {
        const pasaRes = applyPasa(state);
        if (pasaRes.isDoublePasa && pasaRes.winner) {
          state.phaseTimer = POINT_BANNER_SECONDS;
          state.statusBanner = 'Doble pasa';
          this.callbacks.onSfx?.({ kind: 'chapa' });
          this.callbacks.onPoint?.(pasaRes.winner, 'doble_pasa', { ...state.scores });
          if (state.matchWinner) {
            this.callbacks.onMatchOver?.(state.matchWinner, { ...state.setsWon });
          }
        } else {
          state.phaseTimer = PASA_BANNER_SECONDS;
          state.statusBanner = '¡PASA! Repite el saque';
          this.callbacks.onSfx?.({ kind: 'pasa' });
        }
        return;
      }

      if (res.fault) {
        // ¿Quién cometió la falta?
        const hitterTeam = state.ball.lastHitterTeam ?? state.activeTeam;
        const winner: Team =
          res.fault === 'doble_bote'
            ? otherTeam(state.activeTeam)
            : otherTeam(hitterTeam);

        const outcome = applyPoint(state, winner, res.fault);
        state.phaseTimer = POINT_BANNER_SECONDS;
        this.callbacks.onPoint?.(winner, res.fault, { ...state.scores });
        if (outcome.matchEnded) {
          this.callbacks.onSfx?.({ kind: 'match_over' });
          this.callbacks.onMatchOver?.(winner, { ...state.setsWon });
        }
        return;
      }

      // Predicción del próximo bote (solo útil cuando la bola ya tocó frontis)
      state.predictedBounce = predictNextBounce(state.ball, state.config.ruleSet);
      if (state.predictedBounce) {
        state.serveZoneWarning =
          state.predictedBounce.kind === 'falta'
            ? 'falta'
            : state.predictedBounce.kind === 'pasa'
              ? 'pasa'
              : 'ok';
      } else {
        state.serveZoneWarning = 'ok';
      }
    }

    // Limpiar buffers expirados en cualquier fase
    for (const [pid, buf] of this.shotBuffers.entries()) {
      if (state.phase === 'serve_ready' && pid !== state.serverPlayerId) {
        this.shotBuffers.delete(pid);
        continue;
      }
      buf.timer -= dt;
      if (buf.timer <= 0) this.shotBuffers.delete(pid);
    }
  }

  public executeShot(
    player: PlayerState,
    shotType: ShotType,
    isServe: boolean,
    requestedSide?: SwingSide,
    shotPower?: number,
    bufferFreshness = 1,
  ): void {
    const state = this.state;
    const speedScale = player.isBot
      ? state.config.botDifficulty === 'facil'
        ? 0.88
        : state.config.botDifficulty === 'medio'
          ? 0.98
          : 1.05
      : 1.0;

    const swingSide: SwingSide =
      requestedSide ?? (state.ball.x >= player.x ? 'forehand' : 'backhand');
    const distXZ = Math.hypot(state.ball.x - player.x, state.ball.z - player.z);
    const quality = evaluateShotQuality({
      isServe,
      servePower: isServe ? shotPower : undefined,
      shotPower,
      distXZ,
      ballX: state.ball.x,
      ballY: state.ball.y,
      ballZ: state.ball.z,
      playerX: player.x,
      playerZ: player.z,
      shotType,
      swingSide,
      bouncesAfterFrontis: state.ball.bouncesAfterFrontis,
      bufferFreshness,
    });

    const computed = computeShotVelocity({
      x: state.ball.x,
      y: Math.max(0.75, state.ball.y),
      z: state.ball.z,
      shotType,
      aimX: player.aimX,
      aimY: player.aimY,
      aimWall: isServe ? 'frontis' : player.aimWall,
      aimWallZ: isServe ? 0 : player.aimWallZ,
      effectActive: player.effectActive,
      isServe,
      ruleSet: state.config.ruleSet,
      speedScale,
      swingSide,
      quality,
      servePower: isServe ? shotPower : undefined,
      shotPower,
    });

    state.ball.vx = computed.vx;
    state.ball.vy = computed.vy;
    state.ball.vz = computed.vz;
    state.ball.spinX = computed.spinX;
    state.ball.spinY = computed.spinY;
    state.ball.hitFrontis = false;
    state.ball.bouncesAfterFrontis = 0;
    state.ball.isServeBall = isServe;
    state.ball.lastHitterTeam = player.team;
    state.ball.lastHitterId = player.id;
    state.ball.lastShotLabel = computed.label;
    state.ball.lastShotDir = computed.dir;
    state.ball.lastShotQuality = quality;
    state.ball.lastShotSide = swingSide;
    state.ball.lastShotId += 1;
    state.ball.touchedSideWall = false;
    state.ball.touchedBackWall = false;

    const kmh = speedToKmh(computed.vx, computed.vy, computed.vz);
    state.ball.speedKmh = kmh;
    state.lastShotSpeedKmh = kmh;
    if (kmh > state.maxSpeedKmh) state.maxSpeedKmh = kmh;

    state.rallyCount += 1;
    state.activeTeam = otherTeam(player.team);
    state.phase = 'rally';
    state.statusBanner = computed.label;

    player.swingTimer = SWING_ANIM_DURATION;
    player.swingType = shotType;
    player.swingSide = swingSide;
    player.lastSwingQuality = quality;
    player.serveCharging = false;
    player.chargeActive = false;
    player.chargeLevel = 0;
    player.wrongSideTimer = 0;
    player.expectedSide = null;
    player.hitCooldown = 0.32;

    const sfxKind =
      quality === 'remate'
        ? 'hit_smash'
        : quality === 'perfecto'
          ? 'hit_perfect'
          : quality === 'malo'
            ? 'hit_weak'
            : player.effectActive
              ? 'hit_effect'
              : shotType === 'alta'
                ? 'hit_alta'
                : 'hit_rasante';

    this.callbacks.onSfx?.({
      kind: sfxKind,
      intensity: clamp(kmh / 120, 0.45, 1),
      x: player.x,
      y: state.ball.y,
      z: player.z,
    });
  }

  public getSnapshot(): MatchState {
    return {
      ...this.state,
      config: { ...this.state.config },
      scores: { ...this.state.scores },
      setsWon: { ...this.state.setsWon },
      players: this.state.players.map((p) => ({ ...p })),
      ball: { ...this.state.ball },
      predictedBounce: this.state.predictedBounce ? { ...this.state.predictedBounce } : null,
    };
  }
}

export { CUADRO_3_Z, CUADRO_5_Z };
