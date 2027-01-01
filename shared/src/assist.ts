import {
  COURT_LENGTH,
  COURT_WIDTH,
  PLAYER_MAX_X,
  PLAYER_MAX_Z,
  PLAYER_MIN_X,
  PLAYER_MIN_Z,
} from './constants.js';
import { clamp } from './physics.js';
import type { BouncePrediction, MatchState, PlayerInput, PlayerState } from './types.js';

export type PositioningAssistPhase =
  | 'off'
  | 'pre_frontis'
  | 'first_bounce'
  | 'back_wall_rebound';

export interface PositioningAssistResult {
  moveX: number;
  moveZ: number;
  active: boolean;
  /** Intensidad normalizada 0..1 del empuje aplicado (para feedback visual sutil). */
  strength: number;
  /** Dirección unitaria hacia el punto objetivo (útil para indicador en piso). */
  dirX: number;
  dirZ: number;
  targetX: number;
  targetZ: number;
  phase: PositioningAssistPhase;
}

export interface PositioningAssistParams {
  state: MatchState;
  player: PlayerState;
  input: PlayerInput;
  predictedBounce?: BouncePrediction | null;
  enabled: boolean;
  isCompetitive?: boolean;
}

const DEADZONE_M = 0.55;
const FULL_RAMP_M = 3.2;
const IDLE_MAX_MAG = 0.82; // Asistencia firme pero más suave que un COM Medio (0.90)
const PRE_FRONTIS_SCALE = 0.62;
const CLOSE_BALL_FADE_DIST = 2.05; // Dentro de alcance de golpeo se suelta para elegir derecha/revés
// Circunferencia de retención alrededor del punto de bote (manteniendo alcance de Derecha y Revés)
const HIT_ZONE_INNER_R = 3.45; // Zona amplia libre para cambiar de mano (Derecha <-> Revés)
const HIT_ZONE_OUTER_R = 6.2; // Circunferencia amplia de retención alrededor del bote

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-4, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function shouldAssistCoverBall(state: MatchState, player: PlayerState, predZ: number): boolean {
  const mates = state.players.filter((p) => p.team === player.team && !p.inactive);
  if (mates.length <= 1) return true;
  const partner = mates.find((p) => p.id !== player.id);
  if (!partner) return true;

  if (player.role === 'delantero') {
    if (predZ < 15.8) return true;
    const myDist = Math.hypot(player.x - state.ball.x, player.z - predZ);
    const partnerDist = Math.hypot(partner.x - state.ball.x, partner.z - predZ);
    return myDist + 2.0 < partnerDist;
  }

  if (predZ >= 14.2) return true;
  const myDist = Math.hypot(player.x - state.ball.x, player.z - predZ);
  const partnerDist = Math.hypot(partner.x - state.ball.x, partner.z - predZ);
  return myDist + 2.0 < partnerDist;
}

function inactiveResult(input: PlayerInput, player: PlayerState): PositioningAssistResult {
  return {
    moveX: input.moveX,
    moveZ: input.moveZ,
    active: false,
    strength: 0,
    dirX: 0,
    dirZ: -1,
    targetX: player.x,
    targetZ: player.z,
    phase: 'off',
  };
}

/**
 * Calcula y mezcla una asistencia suave de posicionamiento (estilo Smart Steering / "antenita"
 * de Mario Kart) sobre el vector de movimiento del jugador.
 */
export function computePositioningAssist(
  params: PositioningAssistParams,
): PositioningAssistResult {
  const { state, player, input, enabled, isCompetitive = false } = params;
  if (
    !enabled ||
    isCompetitive ||
    player.inactive ||
    state.phase !== 'rally' ||
    state.activeTeam !== player.team ||
    player.isJumping ||
    player.isDiving ||
    player.landingRecoveryTimer > 0.01 ||
    player.diveRecoveryTimer > 0.01 ||
    player.chargeActive ||
    input.chargeActive
  ) {
    return inactiveResult(input, player);
  }

  const ball = state.ball;
  const pred = params.predictedBounce ?? state.predictedBounce;
  const hasValidPred = Boolean(pred && Number.isFinite(pred.x) && Number.isFinite(pred.z) && pred.valid);

  let phase: PositioningAssistPhase;
  let targetX: number;
  let targetZ: number;
  let phaseScale = 1.0;

  if (!ball.hitFrontis) {
    // Pelota recién golpeada por el rival, rumbo al frontis: anticipación suave
    phase = 'pre_frontis';
    phaseScale = PRE_FRONTIS_SCALE;
    if (hasValidPred && pred) {
      targetX = clamp(pred.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      targetZ = clamp(pred.z + 0.9, PLAYER_MIN_Z + 1.4, PLAYER_MAX_Z - 1.6);
    } else {
      targetX = clamp(ball.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      targetZ = clamp(player.role === 'delantero' ? 12.8 : 19.2, PLAYER_MIN_Z + 1.4, PLAYER_MAX_Z - 1.6);
    }
  } else if (ball.bouncesAfterFrontis >= 1) {
    // Ya botó una vez: golpes potentes van hacia la pared trasera (rebote) o ya rebotan hacia delante.
    // `predictNextBounce` simula el choque en z=40 y devuelve la caída real del 2.º bote.
    phase = 'back_wall_rebound';
    const headingToBackWall = ball.vz > 0;
    const likelyRebound =
      ball.touchedBackWall ||
      (headingToBackWall && ball.z + ball.vz * 0.45 >= COURT_LENGTH - 1.5);

    if (hasValidPred && pred) {
      targetX = clamp(pred.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      if (ball.touchedBackWall || ball.vz < 0) {
        // Ya rebotó del fondo y vuelve hacia el frontis: adelantarse ligeramente para pegarle de frente
        targetZ = clamp(pred.z - 0.35, PLAYER_MIN_Z + 1.2, PLAYER_MAX_Z - 1.6);
      } else if (likelyRebound) {
        // Bola fuerte hacia el rebote: esperar con margen de seguridad frente a la pared trasera
        targetZ = clamp(Math.min(pred.z + 0.45, COURT_LENGTH - 2.6), PLAYER_MIN_Z + 1.2, PLAYER_MAX_Z - 1.6);
      } else {
        targetZ = clamp(pred.z + 0.7, PLAYER_MIN_Z + 1.2, PLAYER_MAX_Z - 1.6);
      }
    } else {
      targetX = clamp(ball.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      targetZ = clamp(
        ball.vz < 0 ? ball.z - 0.6 : ball.z + 0.7,
        PLAYER_MIN_Z + 1.2,
        PLAYER_MAX_Z - 1.6,
      );
    }
  } else {
    // Tras tocar frontis y antes del 1.er bote: colocarse detrás del bote en zona cómoda de impacto
    phase = 'first_bounce';
    if (hasValidPred && pred) {
      const backOffset = ball.vz > 0 ? clamp(0.85 + Math.min(0.45, ball.vz * 0.018), 0.75, 1.3) : -0.35;
      targetX = clamp(pred.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      targetZ = clamp(pred.z + backOffset, PLAYER_MIN_Z + 1.1, PLAYER_MAX_Z - 1.5);

      // Si la bola ya está muy próxima en el aire (< 0.28 s), mezclar hacia su posición actual
      if (pred.time > 0 && pred.time < 0.28) {
        const curBlend = clamp((0.28 - pred.time) / 0.28, 0, 0.55);
        targetX = targetX + (clamp(ball.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35) - targetX) * curBlend;
        targetZ = targetZ + (clamp(ball.z + 0.35, PLAYER_MIN_Z + 1.1, PLAYER_MAX_Z - 1.5) - targetZ) * curBlend;
      }
    } else {
      targetX = clamp(ball.x, PLAYER_MIN_X + 0.35, COURT_WIDTH - 0.35);
      targetZ = clamp(ball.z + 0.9, PLAYER_MIN_Z + 1.1, PLAYER_MAX_Z - 1.5);
    }
  }

  // Respetar límites físicos de cancha
  targetX = clamp(targetX, PLAYER_MIN_X, PLAYER_MAX_X - 0.8);
  targetZ = clamp(targetZ, PLAYER_MIN_Z + 0.8, PLAYER_MAX_Z - 1.2);

  // En 2v2 no arrastrar al compañero si la bola pertenece claramente a la zona del otro
  if (!shouldAssistCoverBall(state, player, targetZ)) {
    return inactiveResult(input, player);
  }

  const dx = targetX - player.x;
  const dz = targetZ - player.z;
  const dist = Math.hypot(dx, dz);

  // Retención circular tipo "borde invisible" de Mario Kart cuando ya está en zona de golpeo:
  // permite acomodarse libremente (Derecha <-> Revés) dentro del radio interno, pero frena/empuja
  // con fuerza creciente si intenta salirse de la circunferencia de alcance hacia afuera.
  const rawMag = Math.hypot(input.moveX, input.moveZ);
  const inputMag = Math.min(1, rawMag);
  if (
    ball.hitFrontis &&
    dist > HIT_ZONE_INNER_R * 0.5 &&
    dist <= HIT_ZONE_OUTER_R &&
    rawMag > 0.08
  ) {
    const outX = -dx / dist; // dirección radial hacia afuera del bote
    const outZ = -dz / dist;
    const radialOut = input.moveX * outX + input.moveZ * outZ; // > 0 si intenta salirse del círculo
    if (radialOut > 0.01) {
      const edgeT = smoothstep(HIT_ZONE_INNER_R, HIT_ZONE_OUTER_R, dist);
      // Fuerza creciente cerca del borde (de 0.35 hasta 0.96 para evitar salirse fácil del rango)
      const retain = 0.35 + edgeT * 0.61;
      const clampedX = input.moveX - outX * radialOut * retain;
      const clampedZ = input.moveZ - outZ * radialOut * retain;
      return {
        moveX: clamp(clampedX, -1, 1),
        moveZ: clamp(clampedZ, -1, 1),
        active: edgeT > 0.08,
        strength: clamp(0.28 + edgeT * 0.72, 0, 1),
        dirX: dx / dist,
        dirZ: dz / dist,
        targetX,
        targetZ,
        phase,
      };
    }
  }

  if (dist <= DEADZONE_M) {
    return {
      moveX: input.moveX,
      moveZ: input.moveZ,
      active: false,
      strength: 0,
      dirX: 0,
      dirZ: -1,
      targetX,
      targetZ,
      phase,
    };
  }

  const dirX = dx / dist;
  const dirZ = dz / dist;

  // Curva proporcional a la distancia (cuanto más lejos de la zona, mayor empuje)
  const distFactor = smoothstep(DEADZONE_M, FULL_RAMP_M, dist);

  // Modulación suave por tiempo restante (si es un globo muy lento no acelera brusco)
  const timeScale =
    hasValidPred && pred && pred.time > 1.45
      ? clamp(1.0 - (pred.time - 1.45) * 0.22, 0.72, 1.0)
      : 1.0;

  // Si la pelota ya está casi encima y baja, soltar gradualmente para dar libertad Derecha/Revés
  const ballDistXZ = Math.hypot(ball.x - player.x, ball.z - player.z);
  const closeFade =
    ball.hitFrontis && ball.y < 2.2 && ballDistXZ < CLOSE_BALL_FADE_DIST
      ? smoothstep(0.95, CLOSE_BALL_FADE_DIST, ballDistXZ)
      : 1.0;

  const baseStrength = distFactor * phaseScale * timeScale * closeFade;
  if (baseStrength <= 0.02) {
    return inactiveResult(input, player);
  }

  // Caso 1: Jugador inmóvil -> se acerca suavemente (como un COM más suave)
  if (inputMag < 0.08) {
    const assistMag = IDLE_MAX_MAG * baseStrength;
    return {
      moveX: clamp(dirX * assistMag, -1, 1),
      moveZ: clamp(dirZ * assistMag, -1, 1),
      active: assistMag > 0.06,
      strength: clamp(assistMag / IDLE_MAX_MAG, 0, 1),
      dirX,
      dirZ,
      targetX,
      targetZ,
      phase,
    };
  }

  // Caso 2: Jugador moviéndose -> Smart Steering proporcional que nunca pelea contra intención opuesta
  const inDirX = input.moveX / rawMag;
  const inDirZ = input.moveZ / rawMag;
  const dot = inDirX * dirX + inDirZ * dirZ;

  let steerWeight: number;
  if (dot >= 0) {
    // Moviéndose hacia la zona: guía angular marcada preservando velocidad manual y sprint
    steerWeight = 0.45 * baseStrength;
  } else if (dot >= -0.25) {
    // Ajuste lateral (ej. preparar Derecha o Revés): apoyo ligero
    steerWeight = 0.2 * baseStrength;
  } else {
    // Empujando en contra de la asistencia: se atenúa hasta 0 para no pelear con el jugador
    const fightFade = inputMag > 0.72 && dot < -0.58 ? 0 : smoothstep(-0.7, -0.25, dot);
    steerWeight = 0.06 * baseStrength * fightFade;
  }

  if (steerWeight <= 0.015) {
    return {
      moveX: input.moveX,
      moveZ: input.moveZ,
      active: false,
      strength: 0,
      dirX,
      dirZ,
      targetX,
      targetZ,
      phase,
    };
  }

  const blendX = inDirX * (1 - steerWeight) + dirX * steerWeight;
  const blendZ = inDirZ * (1 - steerWeight) + dirZ * steerWeight;
  const blendLen = Math.hypot(blendX, blendZ) || 1;
  // Conservar exactamente la magnitud de entrada del usuario (no frena ni cambia velocidad de sprint)
  const outMag = clamp(inputMag, 0, 1);

  return {
    moveX: clamp((blendX / blendLen) * outMag, -1, 1),
    moveZ: clamp((blendZ / blendLen) * outMag, -1, 1),
    active: steerWeight > 0.04,
    strength: clamp(steerWeight / 0.45, 0, 1),
    dirX,
    dirZ,
    targetX,
    targetZ,
    phase,
  };
}
