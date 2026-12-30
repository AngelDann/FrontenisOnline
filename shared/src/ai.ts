import { getBallPhysics, resolveBallType } from './balls.js';
import {
  COURT_WIDTH,
  DIVE_MAX_BALL_Y,
  DIVE_REACH_XZ,
  DIVE_STAMINA_COST,
  JUMP_SMASH_MAX_REL_Y,
  JUMP_SMASH_MIN_PLAYER_Y,
  JUMP_SMASH_MIN_REL_Y,
  JUMP_SMASH_REACH_XZ,
  JUMP_STAMINA_COST,
  PLAYER_HEIGHT,
  PLAYER_MAX_X,
  PLAYER_MAX_Z,
  PLAYER_MIN_X,
  PLAYER_MIN_Z,
} from './constants.js';
import { clamp } from './physics.js';
import { getServeLineZ } from './rules.js';
import type { BotDifficulty, MatchState, PlayerInput, PlayerState, ShotType } from './types.js';

interface DifficultyProfile {
  reactionBias: number;
  moveDeadzone: number;
  aimSpread: number;
  lobChance: number;
  effectChance: number;
  serveDelay: number;
}

const DIFFICULTY: Record<BotDifficulty, DifficultyProfile> = {
  facil: {
    reactionBias: 0.72,
    moveDeadzone: 0.48,
    aimSpread: 0.42,
    lobChance: 0.25,
    effectChance: 0.12,
    serveDelay: 1.05,
  },
  medio: {
    reactionBias: 0.9,
    moveDeadzone: 0.24,
    aimSpread: 0.65,
    lobChance: 0.34,
    effectChance: 0.32,
    serveDelay: 0.72,
  },
  dificil: {
    reactionBias: 1.0,
    moveDeadzone: 0.12,
    aimSpread: 0.88,
    lobChance: 0.4,
    effectChance: 0.56,
    serveDelay: 0.5,
  },
};

function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Determina si este bot debe atacar la bola (importante en 2v2 para que delantero y zaguero cooperen).
 */
function shouldBotChaseBall(state: MatchState, bot: PlayerState, predZ: number): boolean {
  const teamMates = state.players.filter((p) => p.team === bot.team);
  if (teamMates.length <= 1) return true;

  const partner = teamMates.find((p) => p.id !== bot.id);
  if (!partner) return true;

  // Separación natural de roles en Frontenis 2v2:
  // Delantero cubre cuadro 1..4.5, Zaguero cubre 4.5..rebote
  if (bot.role === 'delantero') {
    if (predZ < 15.2) return true;
    const myDist = Math.hypot(bot.x - state.ball.x, bot.z - predZ);
    const partnerDist = Math.hypot(partner.x - state.ball.x, partner.z - predZ);
    return myDist + 2.2 < partnerDist;
  }

  // Zaguero
  if (predZ >= 14.5) return true;
  const myDist = Math.hypot(bot.x - state.ball.x, bot.z - predZ);
  const partnerDist = Math.hypot(partner.x - state.ball.x, partner.z - predZ);
  return myDist + 2.2 < partnerDist;
}

export function computeBotInput(
  state: MatchState,
  bot: PlayerState,
  difficulty: BotDifficulty,
  serveTimer: number,
): PlayerInput {
  const prof = DIFFICULTY[difficulty];
  const ballType = resolveBallType(state.config.ballType);
  const ballPhys = getBallPhysics(ballType);
  const r1 = pseudoRand(state.tick * 0.13 + (bot.team === 'A' ? 1 : 7));
  const r2 = pseudoRand(state.tick * 0.29 + bot.x * 3.1);

  const defaultHomeX =
    bot.role === 'delantero' ? 3.5 : bot.role === 'zaguero' ? 6.2 : 5.0;
  const defaultHomeZ =
    bot.role === 'delantero' ? 12.5 : bot.role === 'zaguero' ? 24.5 : 19.0;

  // Caso 1: Saque del propio bot
  if (state.phase === 'serve_ready') {
    if (state.serverPlayerId === bot.id) {
      const serveZ = getServeLineZ(state.config.ruleSet) + 0.65;
      const targetX = bot.team === 'A' ? 3.8 : 6.2;
      const dx = targetX - bot.x;
      const dz = serveZ - bot.z;
      const ready = Math.abs(dx) < 0.8 && Math.abs(dz) < 0.8 && serveTimer >= prof.serveDelay;
      const aimX = (r1 * 2 - 1) * prof.aimSpread * 0.65;
      const servePower =
        difficulty === 'facil'
          ? 0.5 + r2 * 0.15
          : difficulty === 'medio'
            ? 0.58 + r2 * 0.18
            : 0.72 + r2 * 0.14;
      return {
        moveX: clamp(dx, -1, 1),
        moveZ: clamp(dz, -1, 1),
        aimX,
        aimY: 0,
        effectHeld: r2 < prof.effectChance * 0.5,
        shotRequest: ready ? (r2 < 0.25 ? 'alta' : 'rasante') : null,
        swingSide: ready ? (state.ball.x < bot.x ? 'backhand' : 'forehand') : undefined,
        servePower: ready ? servePower : undefined,
      };
    }

    // Resto del equipo espera en posición defensiva
    const restX = bot.role === 'delantero' ? 3.8 : 5.4;
    const restZ = bot.role === 'delantero' ? 12.8 : 20.2;
    return {
      moveX: clamp((restX - bot.x) * 0.8, -1, 1),
      moveZ: clamp((restZ - bot.z) * 0.8, -1, 1),
      aimX: 0,
      aimY: 0,
      effectHeld: false,
      shotRequest: null,
    };
  }

  // Caso 2: En rally
  const myTurn = state.phase === 'rally' && state.activeTeam === bot.team;
  let targetX = defaultHomeX;
  let targetZ = defaultHomeZ;
  let shotRequest: ShotType | null = null;
  let aimX = 0;
  let aimY = 0;
  let aimWall: 'frontis' | 'left_wall' = 'frontis';
  let aimWallZ = 0;
  let effectHeld = false;
  let jumpRequested = false;
  let diveRequested = false;

  if (myTurn) {
    const ball = state.ball;
    const pred = state.predictedBounce;
    const interceptX =
      pred && pred.valid && ball.hitFrontis
        ? clamp(pred.x, PLAYER_MIN_X + 0.3, COURT_WIDTH - 0.5)
        : clamp(ball.x, PLAYER_MIN_X + 0.3, COURT_WIDTH - 0.5);
    const interceptZ =
      pred && pred.valid && ball.hitFrontis
        ? clamp(pred.z + (ball.vz > 0 ? 1.1 : -0.4), PLAYER_MIN_Z + 1.0, PLAYER_MAX_Z - 1.0)
        : clamp(ball.z + 0.8, PLAYER_MIN_Z + 1.0, PLAYER_MAX_Z - 1.0);

    const chase = shouldBotChaseBall(state, bot, interceptZ);
    if (chase) {
      // Si la bola viene de regreso hacia nosotros, interceptamos por su línea
      if (ball.hitFrontis) {
        targetX = interceptX;
        targetZ = interceptZ;
      } else {
        targetX = clamp(ball.x, PLAYER_MIN_X + 0.4, COURT_WIDTH - 0.4);
        targetZ = clamp(ball.z + 0.9, PLAYER_MIN_Z + 1.2, PLAYER_MAX_Z - 1.2);
      }

      // Si estamos a distancia de golpe, ejecutamos el disparo (o saltamos primero para remate aéreo si la bola viene arriba de la cabeza)
      const distXZ = Math.hypot(ball.x - bot.x, ball.z - bot.z);
      if (
        difficulty !== 'facil' &&
        !bot.isJumping &&
        !bot.isDiving &&
        bot.landingRecoveryTimer <= 0 &&
        bot.diveRecoveryTimer <= 0 &&
        !bot.staminaExhausted &&
        bot.stamina >= DIVE_STAMINA_COST + 10 &&
        ball.hitFrontis &&
        ball.bouncesAfterFrontis >= 1 &&
        ball.y >= 0.04 &&
        ball.y <= DIVE_MAX_BALL_Y - 0.15 &&
        ball.vy < 1.2 &&
        distXZ > 2.25 &&
        distXZ <= DIVE_REACH_XZ + 0.5 &&
        r2 < (difficulty === 'dificil' ? 0.35 : 0.18)
      ) {
        diveRequested = true;
      }

      if (
        difficulty !== 'facil' &&
        !diveRequested &&
        !bot.isJumping &&
        !bot.isDiving &&
        bot.landingRecoveryTimer <= 0 &&
        bot.diveRecoveryTimer <= 0 &&
        !bot.staminaExhausted &&
        bot.stamina >= JUMP_STAMINA_COST + 15 &&
        ball.hitFrontis &&
        ball.y >= PLAYER_HEIGHT + 0.5 &&
        ball.y <= 4.1 &&
        distXZ < 2.6 &&
        bot.z <= 21.5 &&
        r2 < (difficulty === 'dificil' ? 0.28 : 0.12)
      ) {
        jumpRequested = true;
      }

      // Si el bot decidió saltar en este tick, NO golpea en el piso: primero sube de forma visible
      // En el aire solo golpea si la pelota está estrictamente por arriba de su cabeza
      const airSwingReady =
        bot.isJumping &&
        !bot.airSwingUsed &&
        (bot.y >= 0.52 || (bot.vy < 0 && bot.y >= JUMP_SMASH_MIN_PLAYER_Y)) &&
        ball.y > bot.y + JUMP_SMASH_MIN_REL_Y &&
        ball.y <= bot.y + JUMP_SMASH_MAX_REL_Y;
      const canHitHeight = bot.isJumping
        ? airSwingReady
        : !jumpRequested && !diveRequested && ball.y >= 0.08 && ball.y <= 3.15;
      const hitReach = bot.isJumping
        ? JUMP_SMASH_REACH_XZ * 0.94 + ballPhys.reachBonusXZ * 0.4
        : 2.2 + ballPhys.reachBonusXZ * 0.7;
      if (ball.hitFrontis && distXZ < hitReach && canHitHeight && bot.hitCooldown <= 0) {
        const ballLobBias =
          ballType === 'preolimpica' ? 0.12 : ballType === 'bicolor' ? -0.06 : 0;
        const ballEffectBias =
          ballType === 'bicolor' ? 0.18 : ballType === 'preolimpica' ? -0.08 : 0;
        shotRequest = bot.isJumping
          ? 'rasante'
          : r1 < clamp(prof.lobChance + ballLobBias, 0.1, 0.65)
            ? 'alta'
            : 'rasante';
        // En dificultades altas busca ángulos a la pared izquierda o contrarios al rival
        const opponents = state.players.filter((p) => p.team !== bot.team);
        const avgOppX = opponents.reduce((acc, p) => acc + p.x, 0) / Math.max(1, opponents.length);
        const openSide = avgOppX > 5.2 ? -0.78 : 0.72;
        aimX = clamp(openSide * prof.aimSpread + (r2 - 0.5) * 0.45, -0.95, 0.95);
        aimY = shotRequest === 'alta' ? 0.35 : -0.25 + r2 * 0.4;
        effectHeld = r2 < clamp(prof.effectChance + ballEffectBias, 0.05, 0.85);
        // En dificultades media/difícil, el bot busca ocasionalmente dos paredes táctico (más frecuente con Bicolor)
        const bankThreshold = ballType === 'bicolor' ? 0.68 : 0.78;
        if (
          difficulty !== 'facil' &&
          shotRequest === 'rasante' &&
          bot.x >= 2.4 &&
          bot.x <= 6.2 &&
          bot.z >= 10.5 &&
          bot.z <= 22.0 &&
          r1 > bankThreshold
        ) {
          aimWall = 'left_wall';
          aimWallZ = clamp(2.8 + r2 * 3.4, 2.2, bot.z - 4.0);
          aimX = -1;
          aimY = 0.05;
        }
      }
    } else {
      // Cobertura táctica del compañero
      targetX = bot.role === 'delantero' ? 3.2 : 6.4;
      targetZ = bot.role === 'delantero' ? 10.8 : 21.0;
    }
  } else {
    // Turno del rival: recolocarse con ligera lectura del juego
    const opponentCount = state.players.filter((p) => p.team !== bot.team).length;
    targetX = bot.role === 'delantero' ? 3.6 : opponentCount > 1 ? 6.0 : 5.0;
    targetZ = bot.role === 'delantero' ? 12.2 : 19.8;
    // Evitar estorbar exactamente en el mismo punto que el rival
    if (state.ball.z > 12 && bot.role === 'solo') {
      targetZ = clamp(state.ball.z - 2.0, 14.5, 20.5);
    }
  }

  targetX = clamp(targetX, PLAYER_MIN_X, PLAYER_MAX_X - 1.5);
  targetZ = clamp(targetZ, PLAYER_MIN_Z + 1.0, PLAYER_MAX_Z - 1.0);

  const dx = targetX - bot.x;
  const dz = targetZ - bot.z;
  const dist = Math.hypot(dx, dz);

  if (dist < prof.moveDeadzone) {
    return {
      moveX: 0,
      moveZ: 0,
      aimX,
      aimY,
      jumpRequested,
      diveRequested,
      effectHeld,
      shotRequest,
      swingSide: shotRequest ? (state.ball.x < bot.x ? 'backhand' : 'forehand') : undefined,
    };
  }

  const speedScale = myTurn ? prof.reactionBias : 0.72 * prof.reactionBias;
  const naturalSide = state.ball.x < bot.x ? 'backhand' : 'forehand';
  const botSide =
    difficulty === 'facil' && r2 > 0.8
      ? naturalSide === 'forehand'
        ? 'backhand'
        : 'forehand'
      : naturalSide;
  const botShotPower =
    difficulty === 'facil'
      ? 0.48 + r2 * 0.17
      : difficulty === 'medio'
        ? 0.58 + r2 * 0.22
        : 0.72 + r2 * 0.22;
  const botSprint =
    myTurn &&
    difficulty !== 'facil' &&
    dist > 4.2 &&
    bot.stamina > 25 &&
    !bot.staminaExhausted;
  return {
    moveX: clamp((dx / dist) * speedScale, -1, 1),
    moveZ: clamp((dz / dist) * speedScale, -1, 1),
    aimX,
    aimY,
    aimWall,
    aimWallZ,
    sprintHeld: botSprint,
    jumpRequested,
    diveRequested,
    effectHeld,
    shotRequest,
    swingSide: shotRequest ? botSide : undefined,
    shotPower: shotRequest ? botShotPower : undefined,
  };
}
