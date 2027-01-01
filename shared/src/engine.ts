import { getBallPhysics, resolveBallType } from './balls.js';
import { getEffectiveModifiers, resolveCharacterId, resolvePlayTier } from './characters.js';
import { resolveRacketId } from './rackets.js';
import { computeBotInput } from './ai.js';
import {
  CHARGE_MOVE_SPEED_MAX,
  CHARGE_MOVE_SPEED_MIN,
  COURT_WIDTH,
  CUADRO_3_Z,
  CUADRO_5_Z,
  DIVE_DURATION,
  DIVE_LAUNCH_SPEED,
  DIVE_MAX_BALL_Y,
  DIVE_MIN_BALL_Y,
  DIVE_REACH_XZ,
  DIVE_RECOVERY_DURATION,
  DIVE_RECOVERY_MIN_SPEED_MULT,
  DIVE_STAMINA_COST,
  DIVE_STAMINA_REGEN_DELAY,
  DIVE_SWING_CENTER_TOLERANCE,
  JUMP_AIR_ACCEL_MULT,
  JUMP_LANDING_MIN_SPEED_MULT,
  JUMP_LANDING_RECOVERY,
  JUMP_LANDING_RECOVERY_SMASH,
  JUMP_SMASH_BUFFER_SECONDS,
  JUMP_SMASH_CENTER_TOLERANCE,
  JUMP_SMASH_MAX_REL_Y,
  JUMP_SMASH_MIN_PLAYER_Y,
  JUMP_SMASH_MIN_REL_Y,
  JUMP_SMASH_REACH_XZ,
  JUMP_STAMINA_COST,
  JUMP_STAMINA_REGEN_DELAY,
  JUMP_VELOCITY,
  MATCH_INTRO_SECONDS,
  PASA_BANNER_SECONDS,
  PLAYER_ACCEL,
  PLAYER_GRAVITY,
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
  getPreferredSwingSide,
  getRequiredSwingSide,
  predictNextBounce,
  speedToKmh,
  stepBallPhysics,
} from './physics.js';
import {
  applyPasa,
  applyPoint,
  getServeLineZ,
  pickServerForTeam,
  getSetTarget,
  otherTeam,
} from './rules.js';
import {
  createEmptyPlayerMatchStats,
  type PlayerMatchStats,
} from './ranking.js';
import {
  resolveCourtThemeId,
  resolveLightingPreset,
  type MatchConfig,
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

function normalizeAimWall(raw: PlayerInput['aimWall']): 'frontis' | 'left_wall' | 'free' {
  if (raw === 'left_wall') return 'left_wall';
  if (raw === 'free') return 'free';
  return 'frontis';
}

function emptyInput(): PlayerInput {
  return {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    aimWall: 'frontis',
    aimWallZ: 0,
    aimDirX: 0,
    aimDirY: 0,
    aimDirZ: -1,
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
  airborne: boolean;
  dive?: boolean;
}

export class FrontenisMatchEngine {
  public state: MatchState;
  private inputs = new Map<string, PlayerInput>();
  private shotBuffers = new Map<string, ShotBufferEntry>();
  private jumpRequests = new Set<string>();
  private diveRequests = new Set<string>();
  private staminaRegenDelays = new Map<string, number>();
  private serveElapsed = 0;
  private rallyElapsed = 0;
  private pointFollowThrough = 0;
  private replayEnabled = false;
  private introEnabled = false;
  private introSkippedBy = new Set<string>();
  private replaySkippedBy = new Set<string>();
  private serverMode = false;
  private practiceMode = false;
  private practiceWallOnly = false;
  private tutorialShotLock = false;
  private lastBouncePredShotId = -1;
  private bouncePredAgeTicks = 0;
  private playerStats = new Map<string, PlayerMatchStats>();
  private teamTotalPoints: Record<Team, number> = { A: 0, B: 0 };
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
        characterId: resolveCharacterId(p.profile.characterId),
        racketId: resolveRacketId(p.profile.racketId),
        team: p.team,
        role: p.role,
        isBot: p.isBot,
        x: pos.x,
        y: 0,
        z: pos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        facingX: 0,
        facingZ: -1,
        isJumping: false,
        airSwingUsed: false,
        landingRecoveryTimer: 0,
        landingRecoveryDuration: 0,
        jumpDeniedTimer: 0,
        isDiving: false,
        diveTimer: 0,
        diveDuration: 0,
        diveDirX: 0,
        diveDirZ: -1,
        diveSwingUsed: false,
        diveRecoveryTimer: 0,
        diveRecoveryDuration: 0,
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
        aimDirX: 0,
        aimDirY: 0,
        aimDirZ: -1,
        effectActive: false,
        hitCooldown: 0,
      };
    });

    const firstServer =
      players.find((p) => p.team === 'A' && p.role !== 'zaguero') ?? players[0];

    for (const p of players) {
      this.playerStats.set(p.id, createEmptyPlayerMatchStats(p.id, p.team));
    }

    this.state = {
      tick: 0,
      config: {
        ...config,
        playTier: resolvePlayTier(config.playTier),
        ballType: resolveBallType(config.ballType),
        courtTheme: resolveCourtThemeId(config.courtTheme),
        ...(config.lightingPreset !== undefined
          ? { lightingPreset: resolveLightingPreset(config.lightingPreset) }
          : {}),
      },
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
      lastPointScorerId: null,
      lastPointReason: null,
      matchWinner: null,
      phaseTimer: 0,
      replayDuration: 0,
      statusBanner: 'Elige tu golpe para sacar',
      players,
      ball: createInitialBall(firstServer.x + 0.42, 0.92, firstServer.z - 0.5),
      predictedBounce: null,
      serveZoneWarning: 'ok',
      elapsedMatchSec: 0,
      suddenDeath: false,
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
      aimWall: normalizeAimWall(input.aimWall),
      aimWallZ: clamp(input.aimWallZ ?? 0, 0, 39),
      aimDirX: input.aimDirX !== undefined ? clamp(input.aimDirX, -1, 1) : undefined,
      aimDirY: input.aimDirY !== undefined ? clamp(input.aimDirY, -1, 1) : undefined,
      aimDirZ: input.aimDirZ !== undefined ? clamp(input.aimDirZ, -1, 1) : undefined,
      lookYaw:
        input.lookYaw !== undefined && Number.isFinite(input.lookYaw)
          ? clamp(input.lookYaw, -Math.PI * 2, Math.PI * 2)
          : undefined,
      sprintHeld: Boolean(input.sprintHeld),
      jumpRequested: false,
      diveRequested: false,
      effectHeld: Boolean(input.effectHeld),
      shotRequest: null,
      swingSide: input.swingSide,
      shotPower: resolvedPower,
      chargeActive: Boolean(input.chargeActive || input.serveCharging),
      chargeLevel: clamp(input.chargeLevel ?? 0, 0, 1),
      servePower: input.servePower,
      serveCharging: Boolean(input.serveCharging),
    });
    if (input.jumpRequested) {
      this.jumpRequests.add(playerId);
    }
    if (input.diveRequested) {
      this.diveRequests.add(playerId);
    }
    if (input.shotRequest && !this.tutorialShotLock) {
      const player = this.state.players.find((pl) => pl.id === playerId);
      const isAirborne = Boolean(player && player.isJumping);
      const isDiving = Boolean(player && player.isDiving);
      if (isDiving && player) {
        if (!player.diveSwingUsed && player.hitCooldown <= 0) {
          this.shotBuffers.set(playerId, {
            type: 'rasante',
            side: input.swingSide,
            shotPower: 0.25,
            timer: Math.max(0.18, player.diveTimer),
            initialTimer: Math.max(0.18, player.diveTimer),
            airborne: false,
            dive: true,
          });
        }
      } else if (isAirborne && player) {
        // Solo un intento de remate aéreo por salto para evitar spam en el aire
        if (!player.airSwingUsed && player.hitCooldown <= 0) {
          player.airSwingUsed = true;
          this.shotBuffers.set(playerId, {
            type: input.shotRequest,
            side: input.swingSide,
            shotPower: resolvedPower,
            timer: JUMP_SMASH_BUFFER_SECONDS,
            initialTimer: JUMP_SMASH_BUFFER_SECONDS,
            airborne: true,
          });
          if (this.state.phase === 'rally') {
            const effFx =
              input.lookYaw !== undefined && Number.isFinite(input.lookYaw)
                ? -Math.sin(input.lookYaw)
                : player.facingX;
            const effFz =
              input.lookYaw !== undefined && Number.isFinite(input.lookYaw)
                ? -Math.cos(input.lookYaw)
                : player.facingZ;
            player.swingTimer = SWING_ANIM_DURATION;
            player.swingSide =
              input.swingSide ??
              getPreferredSwingSide(
                this.state.ball.x,
                player.x,
                effFx,
                effFz,
                this.state.ball.z,
                player.z,
              );
            player.swingType = input.shotRequest;
            player.lastSwingQuality = 'remate';
            player.chargeActive = false;
            player.chargeLevel = 0;
          }
        }
      } else {
        this.shotBuffers.set(playerId, {
          type: input.shotRequest,
          side: input.swingSide,
          shotPower: resolvedPower,
          timer: SHOT_BUFFER_SECONDS,
          initialTimer: SHOT_BUFFER_SECONDS,
          airborne: false,
        });
        // Disparar la animación visual completa de Derecha/Revés al instante
        if (this.state.phase === 'rally') {
          if (player && player.hitCooldown <= 0) {
            const effFx =
              input.lookYaw !== undefined && Number.isFinite(input.lookYaw)
                ? -Math.sin(input.lookYaw)
                : player.facingX;
            const effFz =
              input.lookYaw !== undefined && Number.isFinite(input.lookYaw)
                ? -Math.cos(input.lookYaw)
                : player.facingZ;
            player.swingTimer = SWING_ANIM_DURATION;
            player.swingSide =
              input.swingSide ??
              getPreferredSwingSide(
                this.state.ball.x,
                player.x,
                effFx,
                effFz,
                this.state.ball.z,
                player.z,
              );
            player.swingType = input.shotRequest;
            player.chargeActive = false;
            player.chargeLevel = 0;
          }
        }
      }
    } else if (prev.shotRequest && !this.shotBuffers.has(playerId)) {
      this.shotBuffers.set(playerId, {
        type: prev.shotRequest,
        side: prev.swingSide,
        shotPower: prev.shotPower ?? prev.servePower,
        timer: SHOT_BUFFER_SECONDS,
        initialTimer: SHOT_BUFFER_SECONDS,
        airborne: false,
      });
    }
  }

  public convertPlayerToBot(playerId: string, botLabel?: string): void {
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (!p) return;
    p.isBot = true;
    p.inactive = false;
    if (botLabel) p.nickname = botLabel;
    if (this.state.phase === 'intro') {
      const remainingHumans = this.state.players.filter((pl) => !pl.isBot && !pl.inactive);
      if (
        remainingHumans.length === 0 ||
        remainingHumans.every((pl) => this.introSkippedBy.has(pl.id))
      ) {
        this.introSkippedBy.clear();
        this.resetForServe();
      }
    }
    if (this.state.phase === 'replay' || this.state.phase === 'point_over') {
      const remainingHumans = this.state.players.filter((pl) => !pl.isBot && !pl.inactive);
      if (
        remainingHumans.length === 0 ||
        remainingHumans.every((pl) => this.replaySkippedBy.has(pl.id))
      ) {
        this.replaySkippedBy.clear();
        this.resetForServe();
      }
    }
  }

  /** Devuelve el control de un jugador que estaba cubierto temporalmente por COM (reconexión). */
  public restorePlayerFromBot(playerId: string, nickname?: string): boolean {
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (!p) return false;
    p.isBot = false;
    p.inactive = false;
    if (nickname) p.nickname = nickname;
    this.inputs.delete(playerId);
    this.shotBuffers.delete(playerId);
    return true;
  }

  /**
   * Marca a un jugador como inactivo (abandonó en competitivo y su compañero sigue jugando solo).
   * No es un COM ni participa en física/colisiones ni en el orden de saque.
   */
  public markPlayerInactive(playerId: string, label?: string): boolean {
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (!p) return false;
    p.inactive = true;
    p.isBot = false;
    if (label) p.nickname = label;
    p.x = -12;
    p.y = 0;
    p.z = 18;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.isJumping = false;
    p.isDiving = false;
    p.swingTimer = 0;
    p.chargeActive = false;
    p.chargeLevel = 0;
    this.inputs.delete(playerId);
    this.shotBuffers.delete(playerId);
    this.jumpRequests.delete(playerId);
    this.diveRequests.delete(playerId);
    if (this.state.serverPlayerId === playerId) {
      this.state.serverPlayerId = pickServerForTeam(this.state, p.team);
    }
    const remainingHumans = this.state.players.filter((pl) => !pl.isBot && !pl.inactive);
    if (this.state.phase === 'intro') {
      if (
        remainingHumans.length === 0 ||
        remainingHumans.every((pl) => this.introSkippedBy.has(pl.id))
      ) {
        this.introSkippedBy.clear();
        this.resetForServe();
      }
    }
    if (this.state.phase === 'replay' || this.state.phase === 'point_over') {
      if (
        remainingHumans.length === 0 ||
        remainingHumans.every((pl) => this.replaySkippedBy.has(pl.id))
      ) {
        this.replaySkippedBy.clear();
        this.resetForServe();
      }
    }
    return true;
  }

  /**
   * Sustituye a un participante por otra persona (p. ej. alguien de la cola) a mitad de partida.
   * El nuevo jugador hereda posición y marcador del equipo, pero con estadísticas propias.
   */
  public replaceParticipant(oldId: string, profile: PlayerProfile): boolean {
    const p = this.state.players.find((pl) => pl.id === oldId);
    if (!p) return false;
    const s = this.state;
    p.id = profile.id;
    p.nickname = profile.nickname;
    p.avatarId = profile.avatarId;
    p.kitColor = profile.kitColor;
    p.characterId = resolveCharacterId(profile.characterId);
    p.racketId = resolveRacketId(profile.racketId);
    p.isBot = false;
    p.inactive = false;
    p.chargeActive = false;
    p.chargeLevel = 0;
    p.serveCharging = false;
    p.wrongSideTimer = 0;
    p.expectedSide = null;
    if (s.ball.lastHitterId === oldId) s.ball.lastHitterId = profile.id;
    if (s.serverPlayerId === oldId) s.serverPlayerId = profile.id;
    if (s.lastPointScorerId === oldId) s.lastPointScorerId = profile.id;
    this.inputs.delete(oldId);
    this.shotBuffers.delete(oldId);
    this.jumpRequests.delete(oldId);
    this.diveRequests.delete(oldId);
    this.staminaRegenDelays.delete(oldId);
    this.introSkippedBy.delete(oldId);
    this.replaySkippedBy.delete(oldId);
    // Las estadísticas del jugador saliente se conservan con una clave archivada
    const oldStats = this.playerStats.get(oldId);
    if (oldStats) {
      this.playerStats.delete(oldId);
      this.playerStats.set(`left:${oldId}`, oldStats);
    }
    this.playerStats.set(profile.id, createEmptyPlayerMatchStats(profile.id, p.team));
    return true;
  }

  /** Termina la partida por abandono (W.O.) o rendición: gana el equipo indicado. */
  public forfeitMatch(winner: Team, banner = 'VICTORIA POR ABANDONO'): void {
    const s = this.state;
    if (s.phase === 'match_over') return;
    s.matchWinner = winner;
    s.phase = 'match_over';
    s.phaseTimer = 0;
    s.statusBanner = banner;
    this.callbacks.onSfx?.({ kind: 'match_over' });
    this.callbacks.onMatchOver?.(winner, { ...s.setsWon });
  }

  /** Evalúa el límite de tiempo configurado. Si hay empate total, activa muerte súbita. */
  private resolveTimeLimit(): boolean {
    const s = this.state;
    const limit = s.config.timeLimitSec ?? 0;
    if (limit <= 0 || s.elapsedMatchSec < limit || s.phase === 'match_over') return false;
    let leader: Team | null = null;
    if (s.setsWon.A !== s.setsWon.B) leader = s.setsWon.A > s.setsWon.B ? 'A' : 'B';
    else if (s.scores.A !== s.scores.B) leader = s.scores.A > s.scores.B ? 'A' : 'B';
    if (leader) {
      s.matchWinner = leader;
      s.phase = 'match_over';
      s.phaseTimer = 0;
      s.statusBanner = 'TIEMPO AGOTADO';
      this.callbacks.onSfx?.({ kind: 'match_over' });
      this.callbacks.onMatchOver?.(leader, { ...s.setsWon });
      return true;
    }
    if (!s.suddenDeath) {
      s.suddenDeath = true;
      s.statusBanner = 'MUERTE SÚBITA · PRÓXIMO PUNTO GANA';
    }
    return false;
  }

  public setIntroEnabled(enabled: boolean): void {
    this.introEnabled = enabled;
    if (enabled && this.state.tick === 0 && this.state.phase === 'serve_ready') {
      this.introSkippedBy.clear();
      this.state.phase = 'intro';
      this.state.phaseTimer = MATCH_INTRO_SECONDS;
      this.state.statusBanner = 'PRESENTACIÓN';
    }
  }

  public isIntroActive(): boolean {
    return this.introEnabled && this.state.phase === 'intro';
  }

  public skipIntro(playerId?: string): boolean {
    if (this.state.phase !== 'intro') return false;
    if (!playerId) {
      this.introSkippedBy.clear();
      this.resetForServe();
      return true;
    }
    this.introSkippedBy.add(playerId);
    const humans = this.state.players.filter((p) => !p.isBot && !p.inactive);
    if (humans.length === 0 || humans.every((p) => this.introSkippedBy.has(p.id))) {
      this.introSkippedBy.clear();
      this.resetForServe();
      return true;
    }
    return false;
  }

  public setReplayEnabled(enabled: boolean): void {
    this.replayEnabled = enabled;
  }

  public setPracticeMode(enabled: boolean, wallOnly = false): void {
    this.practiceMode = enabled;
    this.practiceWallOnly = enabled && wallOnly;
    if (enabled) {
      this.replayEnabled = false;
      this.introEnabled = false;
    }
  }

  public setTutorialShotLock(locked: boolean): void {
    this.tutorialShotLock = locked;
    if (locked) {
      this.shotBuffers.clear();
      for (const p of this.state.players) {
        p.serveCharging = false;
        p.chargeActive = false;
        p.chargeLevel = 0;
      }
    }
  }

  public positionPlayer(playerId: string, x: number, z: number): void {
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (!p) return;
    p.x = clamp(x, PLAYER_MIN_X, PLAYER_MAX_X);
    p.y = 0;
    p.z = clamp(z, PLAYER_MIN_Z, PLAYER_MAX_Z);
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.isJumping = false;
    p.airSwingUsed = false;
    p.landingRecoveryTimer = 0;
    p.landingRecoveryDuration = 0;
    p.jumpDeniedTimer = 0;
    p.isDiving = false;
    p.diveTimer = 0;
    p.diveDuration = 0;
    p.diveSwingUsed = false;
    p.diveRecoveryTimer = 0;
    p.diveRecoveryDuration = 0;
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
    this.shotBuffers.delete(p.id);
    this.jumpRequests.delete(p.id);
    this.diveRequests.delete(p.id);
  }

  public resetPracticeServe(serverId?: string): void {
    const state = this.state;
    const target =
      (serverId ? state.players.find((p) => p.id === serverId) : undefined) ??
      state.players.find((p) => !p.isBot) ??
      state.players[0];
    if (target) {
      state.serverPlayerId = target.id;
      state.servingTeam = target.team;
    }
    state.lastPointReason = null;
    state.lastPointWinner = null;
    state.lastPointScorerId = null;
    state.servePasaCount = 0;
    this.resetForServe();
  }

  public launchPracticeBall(opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    spinX?: number;
    spinY?: number;
    spinZ?: number;
    hitFrontis?: boolean;
    label?: string;
    dir?: 'left' | 'center' | 'right' | 'down-left' | 'down-right';
  }): void {
    const state = this.state;
    const receiver = state.players.find((p) => !p.isBot) ?? state.players[0];
    const team: Team = receiver?.team ?? 'A';

    for (const p of state.players) {
      p.isDiving = false;
      p.diveTimer = 0;
      p.diveDuration = 0;
      p.diveRecoveryTimer = 0;
      p.diveRecoveryDuration = 0;
      p.diveSwingUsed = false;
      p.isJumping = false;
      p.vy = 0;
      p.y = 0;
      p.airSwingUsed = false;
      p.landingRecoveryTimer = 0;
      p.landingRecoveryDuration = 0;
      p.jumpDeniedTimer = 0;
      p.serveCharging = false;
      p.chargeActive = false;
      p.chargeLevel = 0;
      p.hitCooldown = 0;
      p.wrongSideTimer = 0;
      p.expectedSide = null;
      p.stamina = STAMINA_MAX;
      p.staminaExhausted = false;
      this.staminaRegenDelays.set(p.id, 0);
    }

    state.ball.x = opts.x;
    state.ball.y = opts.y;
    state.ball.z = opts.z;
    state.ball.vx = opts.vx;
    state.ball.vy = opts.vy;
    state.ball.vz = opts.vz;
    state.ball.spinX = opts.spinX ?? 0;
    state.ball.spinY = opts.spinY ?? 0;
    state.ball.spinZ = opts.spinZ ?? 0;
    state.ball.hitFrontis = opts.hitFrontis ?? true;
    state.ball.bouncesAfterFrontis = 0;
    state.ball.isServeBall = false;
    state.ball.speedKmh = speedToKmh(opts.vx, opts.vy, opts.vz);
    state.ball.lastHitterTeam = otherTeam(team);
    state.ball.lastHitterId = 'practice_machine';
    state.ball.lastShotLabel = opts.label ?? 'Lanzador';
    state.ball.lastShotDir = opts.dir ?? 'center';
    state.ball.lastShotQuality = 'bueno';
    state.ball.lastShotSide = 'forehand';
    state.ball.lastShotId += 1;
    state.ball.touchedSideWall = false;
    state.ball.touchedBackWall = false;

    state.activeTeam = team;
    state.phase = 'rally';
    state.phaseTimer = 0;
    state.replayDuration = 0;
    state.lastPointReason = null;
    state.statusBanner = opts.label ?? 'Lanzador';
    state.rallyCount = 0;
    state.predictedBounce = predictNextBounce(
      state.ball,
      state.config.ruleSet,
      state.config.ballType,
    );
    state.serveZoneWarning = 'ok';
    this.lastBouncePredShotId = state.ball.lastShotId;
    this.bouncePredAgeTicks = 0;
    this.rallyElapsed = 0;
    this.pointFollowThrough = 0;
    this.shotBuffers.clear();
    this.jumpRequests.clear();
    this.diveRequests.clear();
  }

  /**
   * Activa optimizaciones headless para servidor autoritativo:
   * si no hay bots en la sala, delega el cálculo puramente visual del aro
   * de predicción de bote (predictedBounce) al navegador del cliente.
   */
  public setServerMode(enabled: boolean): void {
    this.serverMode = enabled;
  }

  public getPlayerMatchStats(): Record<string, PlayerMatchStats> {
    const out: Record<string, PlayerMatchStats> = {};
    for (const [id, st] of this.playerStats.entries()) {
      if (id.startsWith('left:')) continue;
      out[id] = { ...st };
    }
    return out;
  }

  public getTeamTotalPoints(team: Team): number {
    return this.teamTotalPoints[team];
  }

  public canPlayerSkipReplay(playerId: string): boolean {
    const state = this.state;
    if (state.phase !== 'replay' && state.phase !== 'point_over') return false;
    const player = state.players.find((p) => p.id === playerId);
    if (!player || !state.lastPointWinner) return false;
    if (player.team !== state.lastPointWinner) return false;
    if (state.lastPointScorerId) {
      const scorer = state.players.find((p) => p.id === state.lastPointScorerId);
      if (scorer && !scorer.isBot && scorer.team === state.lastPointWinner) {
        return scorer.id === playerId;
      }
    }
    return true;
  }

  public skipReplay(playerId?: string): boolean {
    if (this.state.phase !== 'replay' && this.state.phase !== 'point_over') return false;
    if (!playerId) {
      this.replaySkippedBy.clear();
      this.resetForServe();
      return true;
    }
    this.replaySkippedBy.add(playerId);
    const humans = this.state.players.filter((p) => !p.isBot && !p.inactive);
    if (humans.length === 0 || humans.every((p) => this.replaySkippedBy.has(p.id))) {
      this.replaySkippedBy.clear();
      this.resetForServe();
      return true;
    }
    return false;
  }

  public resetForServe(): void {
    const state = this.state;
    const serveLineZ = getServeLineZ(state.config.ruleSet);

    for (const p of state.players) {
      const base = spawnPosition(p.team, p.role);
      p.x = base.x;
      p.y = 0;
      p.z = base.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.isJumping = false;
      p.airSwingUsed = false;
      p.landingRecoveryTimer = 0;
      p.landingRecoveryDuration = 0;
      p.jumpDeniedTimer = 0;
      p.isDiving = false;
      p.diveTimer = 0;
      p.diveDuration = 0;
      p.diveDirX = 0;
      p.diveDirZ = -1;
      p.diveSwingUsed = false;
      p.diveRecoveryTimer = 0;
      p.diveRecoveryDuration = 0;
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
      if (p.inactive) {
        p.x = -12;
        p.z = 18;
        continue;
      }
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

    if (this.practiceWallOnly) {
      const human = state.players.find((p) => !p.isBot) ?? state.players[0];
      if (human) {
        state.serverPlayerId = human.id;
        state.servingTeam = human.team;
      }
    }

    const currentServer = state.players.find((p) => p.id === state.serverPlayerId && !p.inactive);
    if (!currentServer) {
      state.serverPlayerId = pickServerForTeam(state, state.servingTeam);
    }
    const server =
      state.players.find((p) => p.id === state.serverPlayerId && !p.inactive) ??
      state.players.find((p) => !p.inactive) ??
      state.players[0];
    state.ball = createInitialBall(server.x + 0.42, 0.92, server.z - 0.5);
    state.ball.isServeBall = true;
    state.ball.hitFrontis = false;
    state.rallyCount = 0;
    state.lastShotSpeedKmh = 0;
    state.activeTeam = state.servingTeam;
    state.phase = 'serve_ready';
    state.phaseTimer = 0;
    state.replayDuration = 0;
    state.predictedBounce = null;
    state.serveZoneWarning = 'ok';
    state.statusBanner = state.suddenDeath
      ? 'MUERTE SÚBITA · PRÓXIMO PUNTO GANA'
      : `Saque de ${server.nickname}`;
    this.serveElapsed = 0;
    this.rallyElapsed = 0;
    this.pointFollowThrough = 0;
    this.shotBuffers.clear();
    this.jumpRequests.clear();
    this.diveRequests.clear();
    this.replaySkippedBy.clear();
  }

  public step(dt: number): void {
    const state = this.state;
    state.tick += 1;

    if (state.phase === 'match_over') {
      return;
    }

    if (state.phase === 'intro') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        this.introSkippedBy.clear();
        this.resetForServe();
      }
      return;
    }

    // Temporizadores de banner de punto, repetición o pasa
    if (state.phase === 'replay') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        this.resetForServe();
      }
      return;
    }

    if (state.phase === 'point_over' || state.phase === 'pasa_notice') {
      state.phaseTimer -= dt;
      // Seguimos actualizando brevemente la física para sensación natural
      if (state.phase === 'point_over') {
        this.pointFollowThrough += dt;
        const bp = getBallPhysics(state.config.ballType);
        if (state.ball.y > bp.radius + 0.03 || Math.abs(state.ball.vy) > 0.45) {
          stepBallPhysics(state.ball, dt * 0.85, state.config.ruleSet, state.config.ballType);
        }
      }
      if (state.phaseTimer <= 0) {
        if (state.phase === 'point_over' && this.replayEnabled) {
          const preImpactSec = Math.min(this.rallyElapsed, 4.65);
          const rawClipSec = clamp(preImpactSec + this.pointFollowThrough, 2.0, 5.5);
          // La cámara lenta (0.5×) arranca 0.9 s antes del detonante del fallo / salida de la pelota
          const slowClipSec = Math.min(rawClipSec, this.pointFollowThrough + 0.9);
          const playbackSec = clamp(rawClipSec + slowClipSec + 0.85, 4.0, 8.5);
          state.phase = 'replay';
          state.replayDuration = playbackSec;
          state.phaseTimer = playbackSec;
          state.statusBanner = 'REPETICIÓN';
          return;
        }
        this.resetForServe();
      }
      return;
    }

    if (state.phase === 'serve_ready') {
      this.serveElapsed += dt;
      if (!this.practiceMode) {
        state.elapsedMatchSec += dt;
        if (this.resolveTimeLimit()) return;
      }
    } else if (state.phase === 'rally') {
      this.rallyElapsed += dt;
      if (!this.practiceMode) {
        state.elapsedMatchSec += dt;
        if (!state.suddenDeath && (state.config.timeLimitSec ?? 0) > 0 && state.elapsedMatchSec >= (state.config.timeLimitSec ?? 0)) {
          // Si ya se alcanzó el tiempo límite durante un rally, el punto en juego se deja terminar
        }
      }
    }

    // 1. Obtener inputs (humanos + bots) y mover jugadores
    for (const player of state.players) {
      if (player.inactive) continue;
      if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
      if (player.hitCooldown > 0) player.hitCooldown = Math.max(0, player.hitCooldown - dt);
      if (player.landingRecoveryTimer > 0) {
        player.landingRecoveryTimer = Math.max(0, player.landingRecoveryTimer - dt);
        if (player.landingRecoveryTimer <= 0) player.landingRecoveryDuration = 0;
      }
      if (player.diveRecoveryTimer > 0) {
        player.diveRecoveryTimer = Math.max(0, player.diveRecoveryTimer - dt);
        if (player.diveRecoveryTimer <= 0) player.diveRecoveryDuration = 0;
      }
      if (player.jumpDeniedTimer > 0) {
        player.jumpDeniedTimer = Math.max(0, player.jumpDeniedTimer - dt);
      }
      if (player.wrongSideTimer > 0) {
        player.wrongSideTimer = Math.max(0, player.wrongSideTimer - dt);
        if (player.wrongSideTimer <= 0) player.expectedSide = null;
      }

      let input: PlayerInput;
      if (player.isBot) {
        input = computeBotInput(state, player, state.config.botDifficulty, this.serveElapsed);
        if (input.jumpRequested) {
          this.jumpRequests.add(player.id);
        }
        if (input.diveRequested) {
          this.diveRequests.add(player.id);
        }
        if (input.shotRequest && !this.tutorialShotLock) {
          const isAirborne = player.isJumping;
          const isDiving = player.isDiving;
          if (isDiving) {
            if (!player.diveSwingUsed && player.hitCooldown <= 0) {
              this.shotBuffers.set(player.id, {
                type: 'rasante',
                side: input.swingSide,
                shotPower: 0.25,
                timer: Math.max(0.18, player.diveTimer),
                initialTimer: Math.max(0.18, player.diveTimer),
                airborne: false,
                dive: true,
              });
            }
          } else if (!isAirborne || !player.airSwingUsed) {
            if (isAirborne) player.airSwingUsed = true;
            this.shotBuffers.set(player.id, {
              type: input.shotRequest,
              side: input.swingSide,
              shotPower: input.shotPower ?? input.servePower,
              timer: isAirborne ? JUMP_SMASH_BUFFER_SECONDS : SHOT_BUFFER_SECONDS,
              initialTimer: isAirborne ? JUMP_SMASH_BUFFER_SECONDS : SHOT_BUFFER_SECONDS,
              airborne: isAirborne,
            });
          }
        }
      } else {
        input = this.inputs.get(player.id) ?? emptyInput();
      }

      // Mecánica de Salvar la pelota (plancha/lanzarse al suelo): consume 50% estamina, mayor hitbox abajo, golpe débil, recuperación lenta
      const wantsDive = this.diveRequests.has(player.id);
      if (wantsDive) {
        this.diveRequests.delete(player.id);
        if (
          state.phase === 'rally' &&
          !player.isJumping &&
          !player.isDiving &&
          player.landingRecoveryTimer <= 0 &&
          player.diveRecoveryTimer <= 0
        ) {
          const wasSprinting = player.sprinting;
          const canDive =
            !player.staminaExhausted &&
            (wasSprinting ? player.stamina > 0.01 : player.stamina >= DIVE_STAMINA_COST - 0.01);
          if (canDive) {
            player.stamina = Math.max(0, player.stamina - DIVE_STAMINA_COST);
            this.staminaRegenDelays.set(player.id, DIVE_STAMINA_REGEN_DELAY);
            if (player.stamina <= 0.01) {
              player.stamina = 0;
              player.staminaExhausted = true;
            }
            let dirX = input.moveX;
            let dirZ = input.moveZ;
            const inputLen = Math.hypot(dirX, dirZ);
            if (inputLen > 0.15) {
              dirX /= inputLen;
              dirZ /= inputLen;
            } else {
              const bx = state.ball.x - player.x;
              const bz = state.ball.z - player.z;
              const bLen = Math.hypot(bx, bz);
              if (bLen > 0.15) {
                dirX = bx / bLen;
                dirZ = bz / bLen;
              } else {
                const fLen = Math.hypot(player.facingX, player.facingZ);
                if (fLen > 0.05) {
                  dirX = player.facingX / fLen;
                  dirZ = player.facingZ / fLen;
                } else {
                  dirX = 0;
                  dirZ = -1;
                }
              }
            }
            const currentSpeed = Math.hypot(player.vx, player.vz);
            const launchSpeed = wasSprinting
              ? clamp(Math.max(DIVE_LAUNCH_SPEED, currentSpeed), DIVE_LAUNCH_SPEED, PLAYER_SPRINT_SPEED)
              : DIVE_LAUNCH_SPEED;
            player.isDiving = true;
            player.diveTimer = DIVE_DURATION;
            player.diveDuration = DIVE_DURATION;
            player.diveDirX = dirX;
            player.diveDirZ = dirZ;
            player.diveSwingUsed = false;
            player.sprinting = false;
            player.chargeActive = false;
            player.chargeLevel = 0;
            player.swingSide = getPreferredSwingSide(
              state.ball.x,
              player.x,
              player.facingX,
              player.facingZ,
              state.ball.z,
              player.z,
            );
            player.vx = dirX * launchSpeed;
            player.vz = dirZ * launchSpeed;
            this.shotBuffers.delete(player.id);
            this.callbacks.onSfx?.({
              kind: 'dive_start',
              intensity: 0.95,
              hitterId: player.id,
              x: player.x,
              y: 0.08,
              z: player.z,
            });
          } else {
            player.jumpDeniedTimer = 0.45;
            this.callbacks.onSfx?.({
              kind: 'stamina_low',
              intensity: 0.6,
              hitterId: player.id,
              x: player.x,
              y: 0.8,
              z: player.z,
            });
          }
        }
      }

      // Mecánica de Salto (Espacio): consume 50% de estamina, habilita Remate Aéreo con ambas manos
      const wantsJump = this.jumpRequests.has(player.id);
      if (wantsJump) {
        this.jumpRequests.delete(player.id);
        if (
          state.phase === 'rally' &&
          !player.isJumping &&
          !player.isDiving &&
          player.landingRecoveryTimer <= 0 &&
          player.diveRecoveryTimer <= 0
        ) {
          if (!player.staminaExhausted && player.stamina >= JUMP_STAMINA_COST - 0.01) {
            player.stamina = Math.max(0, player.stamina - JUMP_STAMINA_COST);
            this.staminaRegenDelays.set(player.id, JUMP_STAMINA_REGEN_DELAY);
            if (player.stamina <= 0.01) {
              player.stamina = 0;
              player.staminaExhausted = true;
            }
            player.isJumping = true;
            player.vy = JUMP_VELOCITY;
            player.airSwingUsed = false;
            player.sprinting = false;
            player.chargeActive = false;
            player.chargeLevel = 0;
            this.callbacks.onSfx?.({
              kind: 'jump_takeoff',
              intensity: 0.9,
              hitterId: player.id,
              x: player.x,
              y: 0.05,
              z: player.z,
            });
          } else {
            player.jumpDeniedTimer = 0.45;
            this.callbacks.onSfx?.({
              kind: 'stamina_low',
              intensity: 0.6,
              hitterId: player.id,
              x: player.x,
              y: 0.8,
              z: player.z,
            });
          }
        }
      }

      // Integrar temporizador activo de plancha/salvada en el suelo
      if (player.isDiving) {
        player.diveTimer = Math.max(0, player.diveTimer - dt);
        this.staminaRegenDelays.set(
          player.id,
          Math.max(this.staminaRegenDelays.get(player.id) ?? 0, 0.45),
        );
        if (player.diveTimer <= 0) {
          player.isDiving = false;
          player.diveDuration = 0;
          player.diveRecoveryTimer = DIVE_RECOVERY_DURATION;
          player.diveRecoveryDuration = DIVE_RECOVERY_DURATION;
          player.diveSwingUsed = false;
          player.vx *= 0.3;
          player.vz *= 0.3;
        }
      }

      // Integrar física vertical del salto y recuperación lenta al aterrizar
      if (player.isJumping) {
        player.vy -= PLAYER_GRAVITY * dt;
        player.y += player.vy * dt;
        // Pausar regeneración mientras el jugador sigue en el aire
        this.staminaRegenDelays.set(
          player.id,
          Math.max(this.staminaRegenDelays.get(player.id) ?? 0, 0.35),
        );
        if (player.y <= 0) {
          player.y = 0;
          player.vy = 0;
          player.isJumping = false;
          const recoveryDur = player.airSwingUsed
            ? JUMP_LANDING_RECOVERY_SMASH
            : JUMP_LANDING_RECOVERY;
          player.landingRecoveryTimer = recoveryDur;
          player.landingRecoveryDuration = recoveryDur;
          player.airSwingUsed = false;
          // Impacto pesado al aterrizar: frena inercia horizontal y deja vulnerable brevemente
          player.vx *= 0.42;
          player.vz *= 0.42;
          this.callbacks.onSfx?.({
            kind: 'jump_land',
            intensity: recoveryDur === JUMP_LANDING_RECOVERY_SMASH ? 1.0 : 0.72,
            hitterId: player.id,
            x: player.x,
            y: 0.04,
            z: player.z,
          });
        }
      }

      player.aimX = input.aimX;
      player.aimY = input.aimY;
      player.aimWall = normalizeAimWall(input.aimWall);
      player.aimWallZ = clamp(input.aimWallZ ?? 0, 0, 39);
      if (player.aimWall === 'free') {
        player.aimDirX = input.aimDirX !== undefined ? clamp(input.aimDirX, -1, 1) : 0;
        player.aimDirY = input.aimDirY !== undefined ? clamp(input.aimDirY, -1, 1) : 0;
        player.aimDirZ = input.aimDirZ !== undefined ? clamp(input.aimDirZ, -1, 1) : -1;
      } else {
        player.aimDirX = undefined;
        player.aimDirY = undefined;
        player.aimDirZ = undefined;
      }
      player.effectActive = input.effectHeld;
      player.serveCharging =
        !this.tutorialShotLock &&
        state.phase === 'serve_ready' &&
        player.id === state.serverPlayerId &&
        Boolean(input.serveCharging || input.chargeActive);
      player.chargeActive =
        !this.tutorialShotLock &&
        !player.isJumping &&
        !player.isDiving &&
        player.diveRecoveryTimer <= 0 &&
        (player.serveCharging ||
          (state.phase === 'rally' &&
            player.team === state.activeTeam &&
            Boolean(input.chargeActive)));
      player.chargeLevel = player.chargeActive ? clamp(input.chargeLevel ?? 0.5, 0, 1) : 0;
      if (player.chargeActive && input.swingSide) {
        player.swingSide = input.swingSide;
      }

      // En serve_ready, mantener al sacador en su zona reglamentaria
      let len = Math.hypot(input.moveX, input.moveZ);
      const mx = len > 1 ? input.moveX / len : input.moveX;
      const mz = len > 1 ? input.moveZ / len : input.moveZ;

      // Modificadores de estadísticas del personaje/raqueta (neutrales 1.0× en modo competitivo)
      const mods = getEffectiveModifiers(player.characterId, player.racketId, state.config.playTier);
      // Mecánica de Sprint + Estamina (bloqueada en el aire, al lanzarse, cargar golpe y durante recuperación)
      const wantsSprint =
        Boolean(input.sprintHeld) &&
        len > 0.15 &&
        !player.chargeActive &&
        !player.isJumping &&
        !player.isDiving &&
        player.landingRecoveryTimer <= 0 &&
        player.diveRecoveryTimer <= 0;
      const canSprint = wantsSprint && !player.staminaExhausted && player.stamina > 0;
      if (canSprint) {
        player.sprinting = true;
        player.stamina = Math.max(0, player.stamina - STAMINA_DRAIN_PER_SEC * mods.staminaDrainMult * dt);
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
        if (delay <= 0 && !player.isJumping && !player.isDiving && player.stamina < STAMINA_MAX) {
          player.stamina = Math.min(STAMINA_MAX, player.stamina + STAMINA_REGEN_PER_SEC * mods.staminaRegenMult * dt);
        }
        if (player.staminaExhausted && player.stamina >= STAMINA_EXHAUST_RECOVERY) {
          player.staminaExhausted = false;
        }
      }

      // Modificadores de desplazamiento: plancha, recuperación tras plancha, salto, caída y carga
      let moveSpeed = (player.sprinting ? PLAYER_SPRINT_SPEED : PLAYER_SPEED) * mods.speedMult;
      let moveAccel = (player.sprinting ? PLAYER_SPRINT_ACCEL : PLAYER_ACCEL) * mods.accelMult;
      let targetVx = mx * moveSpeed;
      let targetVz = mz * moveSpeed;

      if (player.isDiving && player.diveDuration > 0) {
        // Deslizamiento comprometido hacia la dirección de lanzamiento (decae de 100% a ~22%)
        const p = clamp(1 - player.diveTimer / player.diveDuration, 0, 1);
        const slideFactor = Math.max(0.22, 1 - p * 0.78);
        targetVx = player.diveDirX * DIVE_LAUNCH_SPEED * slideFactor;
        targetVz = player.diveDirZ * DIVE_LAUNCH_SPEED * slideFactor;
        moveAccel = 18.0;
      } else if (player.diveRecoveryTimer > 0 && player.diveRecoveryDuration > 0) {
        // Recuperación lenta al levantarse del suelo (muy vulnerable)
        const progress = clamp(
          1 - player.diveRecoveryTimer / player.diveRecoveryDuration,
          0,
          1,
        );
        const recoverySpeedFactor =
          DIVE_RECOVERY_MIN_SPEED_MULT +
          (1 - DIVE_RECOVERY_MIN_SPEED_MULT) * (progress * progress);
        moveSpeed = PLAYER_SPEED * recoverySpeedFactor;
        moveAccel = PLAYER_ACCEL * (0.28 + progress * 0.72);
        targetVx = mx * moveSpeed;
        targetVz = mz * moveSpeed;
      } else if (player.isJumping) {
        moveSpeed = PLAYER_SPEED * 0.9;
        moveAccel = PLAYER_ACCEL * JUMP_AIR_ACCEL_MULT;
        targetVx = mx * moveSpeed;
        targetVz = mz * moveSpeed;
      } else if (player.landingRecoveryTimer > 0 && player.landingRecoveryDuration > 0) {
        const progress = clamp(
          1 - player.landingRecoveryTimer / player.landingRecoveryDuration,
          0,
          1,
        );
        // Curva cuadrática: muy lento al caer (22%), recuperando movilidad progresivamente
        const recoverySpeedFactor =
          JUMP_LANDING_MIN_SPEED_MULT +
          (1 - JUMP_LANDING_MIN_SPEED_MULT) * (progress * progress);
        moveSpeed = PLAYER_SPEED * recoverySpeedFactor;
        moveAccel = PLAYER_ACCEL * (0.38 + progress * 0.62);
        targetVx = mx * moveSpeed;
        targetVz = mz * moveSpeed;
      } else if (player.chargeActive && state.phase === 'rally') {
        const focusFactor =
          CHARGE_MOVE_SPEED_MAX -
          player.chargeLevel * (CHARGE_MOVE_SPEED_MAX - CHARGE_MOVE_SPEED_MIN);
        moveSpeed = PLAYER_SPEED * focusFactor;
        moveAccel = PLAYER_ACCEL * 0.85;
        targetVx = mx * moveSpeed;
        targetVz = mz * moveSpeed;
      }

      const blend = clamp(moveAccel * dt, 0, 1);
      player.vx += (targetVx - player.vx) * blend;
      player.vz += (targetVz - player.vz) * blend;

      player.x = clamp(player.x + player.vx * dt, PLAYER_MIN_X, PLAYER_MAX_X);
      player.z = clamp(player.z + player.vz * dt, PLAYER_MIN_Z, PLAYER_MAX_Z);

      // Si es sacador en serve_ready, impedir adelantarse de la línea de saque (salvo ejercicios libres de tutorial)
      if (!this.tutorialShotLock && state.phase === 'serve_ready' && player.id === state.serverPlayerId) {
        const minServeZ = getServeLineZ(state.config.ruleSet) + 0.15;
        if (player.z < minServeZ) player.z = minServeZ;
        if (player.x > COURT_WIDTH - 0.6) player.x = COURT_WIDTH - 0.6;
      }

      // Orientación del personaje: sigue la cámara al voltear/ver atrás, o mira al frontis con leve giro lateral
      if (input.lookYaw !== undefined && Number.isFinite(input.lookYaw)) {
        player.facingX = -Math.sin(input.lookYaw);
        player.facingZ = -Math.cos(input.lookYaw);
      } else {
        const fx = clamp(player.vx * 0.08, -0.45, 0.45);
        const fz = -1;
        const flen = Math.hypot(fx, fz);
        player.facingX = fx / flen;
        player.facingZ = fz / flen;
      }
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
      if (this.practiceWallOnly) {
      const human = state.players.find((p) => !p.isBot) ?? state.players[0];
      if (human) {
        state.serverPlayerId = human.id;
        state.servingTeam = human.team;
      }
    }

    const currentServer = state.players.find((p) => p.id === state.serverPlayerId && !p.inactive);
    if (!currentServer) {
      state.serverPlayerId = pickServerForTeam(state, state.servingTeam);
    }
    const server =
      state.players.find((p) => p.id === state.serverPlayerId && !p.inactive) ??
      state.players.find((p) => !p.inactive) ??
      state.players[0];
      // Animación suave de bote frente al sacador (o pelota apartada en ejercicios sin bola del tutorial)
      if (this.tutorialShotLock) {
        state.ball.x = 12.2;
        state.ball.y = 0.12;
        state.ball.z = 18.0;
        state.ball.vx = 0;
        state.ball.vy = 0;
        state.ball.vz = 0;
        state.ball.speedKmh = 0;
        state.predictedBounce = null;
        this.shotBuffers.delete(server.id);
      } else {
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
      }
    } else if (state.phase === 'rally') {
      // Procesar intentos de golpe y salvadas en plancha de jugadores del equipo activo
      const ballPhys = getBallPhysics(state.config.ballType);
      for (const player of state.players) {
        if (player.inactive) continue;
        // Salvada automática con la hitbox inferior ampliada mientras el jugador se lanza al suelo
        if (
          player.isDiving &&
          !player.diveSwingUsed &&
          player.team === state.activeTeam &&
          player.hitCooldown <= 0 &&
          state.ball.hitFrontis
        ) {
          const distXZ = Math.hypot(state.ball.x - player.x, state.ball.z - player.z);
          const inDiveLowHitbox =
            distXZ <= DIVE_REACH_XZ + ballPhys.reachBonusXZ * 0.7 &&
            state.ball.y >= DIVE_MIN_BALL_Y &&
            state.ball.y <= DIVE_MAX_BALL_Y + ballPhys.radius * 0.6;
          if (inDiveLowHitbox) {
            const diveSide: SwingSide = getPreferredSwingSide(
              state.ball.x,
              player.x,
              player.facingX,
              player.facingZ,
              state.ball.z,
              player.z,
            );
            player.diveSwingUsed = true;
            this.shotBuffers.delete(player.id);
            this.executeShot(
              player,
              'rasante',
              false,
              diveSide,
              0.25,
              1,
              false,
              true,
            );
            break;
          }
        }

        const buffered = this.shotBuffers.get(player.id);
        if (!buffered) continue;
        buffered.timer -= dt;
        if (buffered.timer <= 0) {
          this.shotBuffers.delete(player.id);
          continue;
        }
        if (player.team !== state.activeTeam || player.hitCooldown > 0) continue;

        const distXZ = Math.hypot(state.ball.x - player.x, state.ball.z - player.z);
        const isAerialAttempt = player.isJumping || buffered.airborne;
        const isDiveAttempt = player.isDiving || Boolean(buffered.dive);

        let inReach = false;
        if (isDiveAttempt) {
          inReach =
            player.isDiving &&
            !player.diveSwingUsed &&
            distXZ <= DIVE_REACH_XZ + ballPhys.reachBonusXZ * 0.7 &&
            state.ball.y >= DIVE_MIN_BALL_Y &&
            state.ball.y <= DIVE_MAX_BALL_Y + ballPhys.radius * 0.6;
        } else if (isAerialAttempt) {
          // Rango más estricto en el aire: solo permite rematar si la pelota está arriba de la cabeza del jugador
          const minAirBallY = player.y + JUMP_SMASH_MIN_REL_Y;
          const maxAirBallY = player.y + JUMP_SMASH_MAX_REL_Y;
          inReach =
            player.isJumping &&
            player.y >= JUMP_SMASH_MIN_PLAYER_Y &&
            distXZ <= JUMP_SMASH_REACH_XZ + ballPhys.reachBonusXZ * 0.5 &&
            state.ball.y > minAirBallY &&
            state.ball.y <= maxAirBallY;
        } else {
          const canHitY = state.ball.y >= 0.06 && state.ball.y <= PLAYER_REACH_Y + ballPhys.reachBonusXZ * 0.4;
          inReach = distXZ <= PLAYER_REACH_XZ + ballPhys.reachBonusXZ && canHitY;
        }

        if (state.ball.hitFrontis && inReach) {
          const defaultSide = getPreferredSwingSide(
            state.ball.x,
            player.x,
            player.facingX,
            player.facingZ,
            state.ball.z,
            player.z,
          );
          const requestedSide: SwingSide = isDiveAttempt
            ? defaultSide
            : buffered.side ?? defaultSide;
          const requiredSide = getRequiredSwingSide(
            state.ball.x,
            player.x,
            isDiveAttempt
              ? DIVE_SWING_CENTER_TOLERANCE
              : isAerialAttempt
                ? JUMP_SMASH_CENTER_TOLERANCE
                : undefined,
            player.facingX,
            player.facingZ,
            state.ball.z,
            player.z,
          );

          if (!isDiveAttempt && requiredSide !== 'either' && requestedSide !== requiredSide) {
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
              hitterId: player.id,
              x: player.x,
              y: state.ball.y,
              z: player.z,
            });
            continue;
          }

          if (isDiveAttempt) {
            player.diveSwingUsed = true;
          }
          const freshness = buffered.initialTimer > 0 ? buffered.timer / buffered.initialTimer : 1;
          this.shotBuffers.delete(player.id);
          this.executeShot(
            player,
            isDiveAttempt ? 'rasante' : buffered.type,
            false,
            requestedSide,
            buffered.shotPower,
            freshness,
            isAerialAttempt,
            isDiveAttempt,
          );
          break;
        }
      }

      // Integrar física de la pelota
      const res = stepBallPhysics(state.ball, dt, state.config.ruleSet, state.config.ballType);
      for (const ev of res.events) {
        this.callbacks.onSfx?.(ev);
      }

      if (res.pasa) {
        if (this.practiceMode) {
          state.phase = 'pasa_notice';
          state.phaseTimer = 0.85;
          state.statusBanner = '¡PASA! Repite el saque';
          this.callbacks.onSfx?.({ kind: 'pasa' });
          return;
        }
        const pasaRes = applyPasa(state);
        if (pasaRes.isDoublePasa && pasaRes.winner) {
          this.teamTotalPoints[pasaRes.winner] += 1;
          const faultPlayerId = state.ball.lastHitterId ?? state.serverPlayerId;
          const faultStats = faultPlayerId ? this.playerStats.get(faultPlayerId) : undefined;
          if (faultStats) {
            faultStats.unforcedErrors += 1;
          }
          state.lastPointScorerId = null;
          this.pointFollowThrough = 0;
          state.phaseTimer = this.replayEnabled ? 0.85 : POINT_BANNER_SECONDS;
          state.statusBanner = 'Doble pasa';
          this.callbacks.onSfx?.({ kind: 'chapa' });
          this.callbacks.onPoint?.(pasaRes.winner, 'doble_pasa', { ...state.scores });
          if (state.matchWinner) {
            this.callbacks.onMatchOver?.(state.matchWinner, { ...state.setsWon });
          } else if (state.suddenDeath) {
            state.matchWinner = pasaRes.winner;
            state.phase = 'match_over';
            state.phaseTimer = 0;
            state.statusBanner = 'MUERTE SÚBITA';
            this.callbacks.onSfx?.({ kind: 'match_over' });
            this.callbacks.onMatchOver?.(pasaRes.winner, { ...state.setsWon });
          } else {
            this.resolveTimeLimit();
          }
        } else {
          state.phaseTimer = PASA_BANNER_SECONDS;
          state.statusBanner = '¡PASA! Repite el saque';
          this.callbacks.onSfx?.({ kind: 'pasa' });
        }
        return;
      }

      if (res.fault) {
        if (this.practiceMode) {
          if (state.rallyCount > state.longestRally) {
            state.longestRally = state.rallyCount;
          }
          state.lastPointReason = res.fault;
          state.lastPointWinner = null;
          state.lastPointScorerId = null;
          this.pointFollowThrough = 0;
          state.phase = 'point_over';
          state.phaseTimer = 0.85;
          state.statusBanner =
            res.fault === 'chapa'
              ? 'Chapa'
              : res.fault === 'doble_bote'
                ? 'Doble bote'
                : res.fault === 'falta_saque'
                  ? 'Falta de saque'
                  : res.fault === 'fuera_frontis'
                    ? 'Fuera lateral'
                    : res.fault === 'fuera_arriba'
                      ? 'Sobre la pared'
                      : res.fault === 'fuera_contracancha'
                        ? 'Contracancha'
                        : res.fault === 'no_llego'
                          ? 'No llegó'
                          : 'Fuera';
          return;
        }
        // ¿Quién cometió la falta?
        const hitterTeam = state.ball.lastHitterTeam ?? state.activeTeam;
        const winner: Team =
          res.fault === 'doble_bote' || res.fault === 'salio_tras_bote'
            ? otherTeam(state.activeTeam)
            : otherTeam(hitterTeam);

        const scorerId =
          state.ball.lastHitterTeam === winner && state.ball.lastHitterId
            ? state.ball.lastHitterId
            : null;
        const outcome = applyPoint(state, winner, res.fault);
        this.teamTotalPoints[winner] += 1;
        if (res.fault === 'doble_bote' || res.fault === 'salio_tras_bote') {
          if (scorerId) {
            const scorerStats = this.playerStats.get(scorerId);
            if (scorerStats) scorerStats.winners += 1;
          }
        } else if (state.ball.lastHitterId) {
          const faultStats = this.playerStats.get(state.ball.lastHitterId);
          if (faultStats) faultStats.unforcedErrors += 1;
        }
        state.lastPointScorerId = scorerId;
        this.pointFollowThrough = 0;
        if (!outcome.matchEnded) {
          state.phaseTimer = this.replayEnabled ? 0.85 : POINT_BANNER_SECONDS;
        }
        this.callbacks.onPoint?.(winner, res.fault, { ...state.scores });
        if (outcome.matchEnded) {
          this.callbacks.onSfx?.({ kind: 'match_over' });
          this.callbacks.onMatchOver?.(winner, { ...state.setsWon });
        } else if (state.suddenDeath) {
          state.matchWinner = winner;
          state.phase = 'match_over';
          state.phaseTimer = 0;
          state.statusBanner = 'MUERTE SÚBITA';
          this.callbacks.onSfx?.({ kind: 'match_over' });
          this.callbacks.onMatchOver?.(winner, { ...state.setsWon });
        } else {
          this.resolveTimeLimit();
        }
        return;
      }

      // Predicción del próximo bote:
      // - En servidor sin bots, el cliente calcula este indicador visual localmente (0 carga en servidor).
      // - Cuando sí se necesita (local o con bots), se cachea y solo se recalcula al cambiar la trayectoria.
      const needsBouncePrediction =
        !this.serverMode || state.players.some((p) => p.isBot);

      if (!needsBouncePrediction) {
        state.predictedBounce = null;
        state.serveZoneWarning = 'ok';
      } else {
        this.bouncePredAgeTicks += 1;
        const trajectoryChanged =
          res.events.length > 0 ||
          state.ball.lastShotId !== this.lastBouncePredShotId ||
          state.predictedBounce === null ||
          state.predictedBounce.time <= dt ||
          this.bouncePredAgeTicks >= 15;

        if (trajectoryChanged) {
          this.lastBouncePredShotId = state.ball.lastShotId;
          this.bouncePredAgeTicks = 0;
          state.predictedBounce = predictNextBounce(
      state.ball,
      state.config.ruleSet,
      state.config.ballType,
    );
        } else if (state.predictedBounce) {
          state.predictedBounce.time = Math.max(0, state.predictedBounce.time - dt);
        }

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
    }

    // Limpiar buffers expirados en cualquier fase
    for (const [pid, buf] of this.shotBuffers.entries()) {
      if (state.phase === 'serve_ready' && pid !== state.serverPlayerId) {
        this.shotBuffers.delete(pid);
        continue;
      }
      buf.timer -= dt;
      if (buf.timer <= 0) {
        if (buf.airborne && state.phase === 'rally') {
          const pl = state.players.find((p) => p.id === pid);
          if (pl) {
            this.callbacks.onSfx?.({
              kind: 'swing_miss',
              intensity: 0.72,
              hitterId: pl.id,
              x: pl.x,
              y: pl.y + 1.4,
              z: pl.z,
            });
          }
        }
        this.shotBuffers.delete(pid);
      }
    }
  }

  public executeShot(
    player: PlayerState,
    shotType: ShotType,
    isServe: boolean,
    requestedSide?: SwingSide,
    shotPower?: number,
    bufferFreshness = 1,
    isAirborne = false,
    isDiveSave = false,
  ): void {
    const state = this.state;
    const mods = getEffectiveModifiers(player.characterId, player.racketId, state.config.playTier);
    const speedScale = (player.isBot
      ? state.config.botDifficulty === 'facil'
        ? 0.88
        : state.config.botDifficulty === 'medio'
          ? 0.98
          : 1.05
      : 1.0) * mods.powerMult;

    const swingSide: SwingSide =
      requestedSide ??
      getPreferredSwingSide(
        state.ball.x,
        player.x,
        player.facingX,
        player.facingZ,
        state.ball.z,
        player.z,
      );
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
      isAirborne: !isServe && isAirborne,
      isDiveSave: !isServe && isDiveSave,
      playerY: player.y,
    });

    const computed = computeShotVelocity({
      x: state.ball.x,
      y: Math.max(isDiveSave ? 0.45 : 0.75, state.ball.y),
      z: state.ball.z,
      shotType,
      aimX: player.aimX,
      aimY: player.aimY,
      aimWall: (isServe || isDiveSave) && player.aimWall !== 'free' ? 'frontis' : player.aimWall,
      aimWallZ: isServe || isDiveSave ? 0 : player.aimWallZ,
      aimDirX: player.aimWall === 'free' ? player.aimDirX : undefined,
      aimDirY: player.aimWall === 'free' ? player.aimDirY : undefined,
      aimDirZ: player.aimWall === 'free' ? player.aimDirZ : undefined,
      effectActive: isDiveSave ? false : player.effectActive,
      isServe,
      ruleSet: state.config.ruleSet,
      ballType: state.config.ballType,
      speedScale,
      spinScale: mods.spinMult,
      swingSide,
      quality,
      servePower: isServe ? shotPower : undefined,
      shotPower,
      isJumpSmash: !isServe && isAirborne,
      isDiveSave: !isServe && isDiveSave,
    });

    state.ball.vx = computed.vx;
    state.ball.vy = computed.vy;
    state.ball.vz = computed.vz;
    state.ball.spinX = computed.spinX;
    state.ball.spinY = computed.spinY;
    state.ball.spinZ = computed.spinZ;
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
    if (this.practiceMode && state.rallyCount > state.longestRally) {
      state.longestRally = state.rallyCount;
    }

    if (!this.practiceMode) {
      const pStats = this.playerStats.get(player.id);
      if (pStats) {
        pStats.shotsTotal += 1;
        if (quality === 'bueno' || quality === 'perfecto' || quality === 'remate') {
          pStats.shotsGood += 1;
        }
        if (quality === 'perfecto') {
          pStats.shotsPerfect += 1;
        }
        if (quality === 'remate') {
          pStats.shotsSmash += 1;
        }
        if (!isServe && isAirborne && quality === 'remate') {
          pStats.jumpSmashes += 1;
        }
        if (!isServe && isDiveSave) {
          pStats.diveSaves += 1;
        }
        const roundedKmh = Math.round(kmh);
        if (roundedKmh > pStats.maxSpeedKmh) {
          pStats.maxSpeedKmh = roundedKmh;
        }
        if (state.rallyCount > pStats.longestRally) {
          pStats.longestRally = state.rallyCount;
        }
      }
    }
    state.activeTeam = this.practiceWallOnly ? player.team : otherTeam(player.team);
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

    const sfxKind = isDiveSave
      ? 'dive_save'
      : isAirborne && quality === 'remate'
        ? 'jump_smash'
        : quality === 'remate'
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

    const effectivePower = isDiveSave
      ? 0.22
      : isAirborne && quality === 'remate'
        ? 1.0
        : clamp(shotPower ?? 0.62, 0, 1);

    // Rango dinámico realista: dejada (~60 km/h) -> 0.16, rasante media (~125 km/h) -> 0.42,
    // cargado (~165 km/h) -> 0.64, perfecto (~195 km/h) -> 0.81, remate aéreo (230+ km/h) -> 1.0
    const rawIntensity = clamp((kmh - 50) / 180, 0.16, 1);
    const qualityBoost =
      isDiveSave
        ? -0.06
        : quality === 'remate'
          ? 0.12
          : quality === 'perfecto'
            ? 0.06
            : quality === 'malo'
              ? -0.08
              : 0;
    const hitIntensity = clamp(rawIntensity + qualityBoost, 0.15, 1);

    this.callbacks.onSfx?.({
      kind: sfxKind,
      intensity: hitIntensity,
      x: player.x,
      y: state.ball.y,
      z: player.z,
      speedKmh: kmh,
      power: effectivePower,
      shotType,
      quality,
      swingSide,
      effect: !isDiveSave && player.effectActive,
      isServe,
      isAirborne: !isServe && isAirborne,
      isDiveSave: !isServe && isDiveSave,
      hitterId: player.id,
      ballType: resolveBallType(state.config.ballType),
    });
  }

  public restoreSnapshot(snapshot: MatchState): void {
    const clonedPlayers = snapshot.players.map((p) => ({ ...p }));
    this.state = {
      ...snapshot,
      config: { ...snapshot.config },
      scores: { ...snapshot.scores },
      setsWon: { ...snapshot.setsWon },
      players: clonedPlayers,
      ball: { ...snapshot.ball },
      predictedBounce: snapshot.predictedBounce ? { ...snapshot.predictedBounce } : null,
    };

    this.inputs.clear();
    this.shotBuffers.clear();
    this.jumpRequests.clear();
    this.diveRequests.clear();
    this.staminaRegenDelays.clear();
    this.playerStats.clear();
    this.serveElapsed = 0;
    this.rallyElapsed = 0;
    this.pointFollowThrough = 0;
    this.lastBouncePredShotId = -1;
    this.bouncePredAgeTicks = 0;

    for (const p of clonedPlayers) {
      this.inputs.set(p.id, emptyInput());
      const existing = snapshot.playerStats?.[p.id];
      this.playerStats.set(
        p.id,
        existing ? { ...existing } : createEmptyPlayerMatchStats(p.id, p.team),
      );
    }

    const totalA = snapshot.scores.A ?? 0;
    const totalB = snapshot.scores.B ?? 0;
    this.teamTotalPoints = { A: totalA, B: totalB };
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
      playerStats: this.getPlayerMatchStats(),
    };
  }

  /**
   * Snapshot cuantizado para transmisión por red (~35–45 % menos bytes JSON):
   * posiciones/velocidades a 1 mm (3 decimales) y temporizadores a 2 decimales.
   */
  public getNetworkSnapshot(): MatchState {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const s = this.state;
    const b = s.ball;
    const pb = s.predictedBounce;

    return {
      ...s,
      phaseTimer: r2(s.phaseTimer),
      elapsedMatchSec: r2(s.elapsedMatchSec),
      suddenDeath: Boolean(s.suddenDeath),
      maxSpeedKmh: r2(s.maxSpeedKmh),
      lastShotSpeedKmh: r2(s.lastShotSpeedKmh),
      config: { ...s.config },
      scores: { ...s.scores },
      setsWon: { ...s.setsWon },
      players: s.players.map((p) => ({
        ...p,
        x: r3(p.x),
        y: r3(p.y),
        z: r3(p.z),
        vx: r3(p.vx),
        vy: r3(p.vy),
        vz: r3(p.vz),
        facingX: r2(p.facingX),
        facingZ: r2(p.facingZ),
        landingRecoveryTimer: r2(p.landingRecoveryTimer),
        jumpDeniedTimer: r2(p.jumpDeniedTimer),
        diveTimer: r2(p.diveTimer),
        diveDirX: r2(p.diveDirX),
        diveDirZ: r2(p.diveDirZ),
        diveRecoveryTimer: r2(p.diveRecoveryTimer),
        swingTimer: r2(p.swingTimer),
        chargeLevel: r2(p.chargeLevel),
        stamina: r2(p.stamina),
        wrongSideTimer: r2(p.wrongSideTimer),
        aimX: r2(p.aimX),
        aimY: r2(p.aimY),
        aimWallZ: r2(p.aimWallZ),
        ...(p.aimWall === 'free'
          ? {
              aimDirX: r3(p.aimDirX ?? 0),
              aimDirY: r3(p.aimDirY ?? 0),
              aimDirZ: r3(p.aimDirZ ?? -1),
            }
          : {}),
        hitCooldown: r2(p.hitCooldown),
      })),
      ball: {
        ...b,
        x: r3(b.x),
        y: r3(b.y),
        z: r3(b.z),
        vx: r3(b.vx),
        vy: r3(b.vy),
        vz: r3(b.vz),
        spinX: r2(b.spinX),
        spinY: r2(b.spinY),
        spinZ: r2(b.spinZ ?? 0),
        speedKmh: r2(b.speedKmh),
      },
      predictedBounce: pb
        ? {
            ...pb,
            x: r2(pb.x),
            z: r2(pb.z),
            time: r2(pb.time),
          }
        : null,
      playerStats: this.getPlayerMatchStats(),
    };
  }
}

export { CUADRO_3_Z, CUADRO_5_Z };
