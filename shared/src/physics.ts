import {
  getBallPhysics,
  resolveBallType,
  type BallPhysicsProfile,
  type BallType,
} from './balls.js';
import {
  CHAPA_HEIGHT,
  COURT_LENGTH,
  COURT_WIDTH,
  CUADRO_3_Z,
  CUADRO_5_Z,
  DIVE_MAX_LAUNCH_SPEED_Z,
  DIVE_POWER_MULT,
  JUMP_SMASH_APEX_PLAYER_Y,
  JUMP_SMASH_IDEAL_REL_Y,
  JUMP_SMASH_MIN_PLAYER_Y,
  JUMP_SMASH_MIN_REL_Y,
  JUMP_SMASH_REACH_XZ,
  JUMP_SMASH_SWEET_XZ,
  PHYSICS_SUBSTEPS,
  SWING_SIDE_CENTER_TOLERANCE,
  WALL_HEIGHT,
} from './constants.js';
import {
  SHOT_QUALITY_META,
  type AimWall,
  type BallState,
  type BouncePrediction,
  type PointReason,
  type RuleSet,
  type ShotQuality,
  type ShotType,
  type SfxEvent,
  type SwingSide,
} from './types.js';

export const FRONTIS_AIM_MIN_X = 0.45;
export const FRONTIS_AIM_MAX_X = 9.55;
export const FRONTIS_AIM_MIN_Y = 1.25;
export const FRONTIS_AIM_CENTER_Y = 2.6;
export const FRONTIS_AIM_MAX_Y = 8.6;

export interface PhysicsStepResult {
  fault: PointReason | null;
  pasa: boolean;
  events: SfxEvent[];
}

export function speedToKmh(vx: number, vy: number, vz: number): number {
  return Math.round(Math.hypot(vx, vy, vz) * 3.6);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Proyección canónica aim (-1..1) <-> coordenadas reales en el plano del frontis (z = 0).
 * Garantiza correspondencia exacta 1:1 entre cursor del mouse, mira 3D y punto de impacto.
 */
export function aimToFrontisPoint(aimX: number, aimY: number): { x: number; y: number } {
  const cx = clamp(aimX, -1, 1);
  const cy = clamp(aimY, -1, 1);
  const x = clamp(5.0 + cx * 4.55, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
  const y =
    cy <= 0
      ? clamp(
          FRONTIS_AIM_CENTER_Y + cy * (FRONTIS_AIM_CENTER_Y - FRONTIS_AIM_MIN_Y),
          FRONTIS_AIM_MIN_Y,
          FRONTIS_AIM_CENTER_Y,
        )
      : clamp(
          FRONTIS_AIM_CENTER_Y + cy * (FRONTIS_AIM_MAX_Y - FRONTIS_AIM_CENTER_Y),
          FRONTIS_AIM_CENTER_Y,
          FRONTIS_AIM_MAX_Y,
        );
  return { x, y };
}

export function frontisPointToAim(x: number, y: number): { aimX: number; aimY: number } {
  const aimX = clamp((x - 5.0) / 4.55, -1, 1);
  const aimY =
    y <= FRONTIS_AIM_CENTER_Y
      ? clamp((y - FRONTIS_AIM_CENTER_Y) / (FRONTIS_AIM_CENTER_Y - FRONTIS_AIM_MIN_Y), -1, 0)
      : clamp((y - FRONTIS_AIM_CENTER_Y) / (FRONTIS_AIM_MAX_Y - FRONTIS_AIM_CENTER_Y), 0, 1);
  return { aimX, aimY };
}

/**
 * Determina el lado obligatorio del golpe según la posición horizontal de la pelota respecto al jugador.
 * - Pelota a la derecha (> +0.28 m): Derecha ('forehand')
 * - Pelota a la izquierda (< -0.28 m): Revés ('backhand')
 * - Centro (±0.28 m): cualquiera ('either')
 */
export function getRequiredSwingSide(
  ballX: number,
  playerX: number,
  centerTolerance = SWING_SIDE_CENTER_TOLERANCE,
): SwingSide | 'either' {
  const relX = ballX - playerX;
  if (relX > centerTolerance) return 'forehand';
  if (relX < -centerTolerance) return 'backhand';
  return 'either';
}

export function createInitialBall(x: number, y: number, z: number): BallState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    spinX: 0,
    spinY: 0,
    hitFrontis: false,
    bouncesAfterFrontis: 0,
    isServeBall: true,
    speedKmh: 0,
    lastHitterTeam: null,
    lastHitterId: null,
    lastShotLabel: '',
    lastShotDir: 'center',
    lastShotQuality: 'bueno',
    lastShotSide: 'forehand',
    lastShotId: 0,
    touchedSideWall: false,
    touchedBackWall: false,
  };
}

/**
 * Integra la física de la pelota con arrastre aerodinámico cuadrático/no lineal
 * (muy rápido al salir de la raqueta, frenando progresivamente por aire, paredes y suelo),
 * adaptado al perfil físico de la pelota seleccionada (Olímpica, Preolímpica o Bicolor).
 */
export function stepBallPhysics(
  ball: BallState,
  dt: number,
  ruleSet: RuleSet,
  ballType?: BallType,
): PhysicsStepResult {
  const resolvedBallType = resolveBallType(ballType);
  const bp = getBallPhysics(resolvedBallType);
  const r = bp.radius;
  const events: SfxEvent[] = [];
  const subDt = dt / PHYSICS_SUBSTEPS;

  for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    // Arrastre no lineal (lineal + cuadrático proporcional a |v|^2)
    const dragCoeff = bp.airDragLinear + bp.airDragQuadratic * speed;
    const magnusX = ball.spinX * Math.abs(ball.vz) * 0.08 * bp.magnusMult;
    const magnusY = ball.spinY * Math.abs(ball.vz) * 0.045 * bp.magnusMult;

    ball.vx += (magnusX - ball.vx * dragCoeff) * subDt;
    ball.vy += (-bp.gravity + magnusY - ball.vy * dragCoeff * 0.85) * subDt;
    ball.vz += -ball.vz * dragCoeff * subDt;

    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;
    ball.z += ball.vz * subDt;

    // Decaimiento gradual del giro por resistencia del aire
    ball.spinX *= Math.pow(0.84, subDt);
    ball.spinY *= Math.pow(0.86, subDt);

    // Colisión con FRONTIS (z <= r)
    if (ball.z <= r && ball.vz < 0) {
      if (ball.y > WALL_HEIGHT) {
        return {
          fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_arriba',
          pasa: false,
          events,
        };
      }

      ball.z = r;

      if (ball.x > COURT_WIDTH + r * 0.4) {
        events.push({ kind: 'chapa', x: ball.x, y: ball.y, z: 0, ballType: resolvedBallType });
        return { fault: 'fuera_frontis', pasa: false, events };
      }
      if (ball.y < CHAPA_HEIGHT) {
        const chapaSpeed = speedToKmh(ball.vx, ball.vy, ball.vz);
        events.push({
          kind: 'chapa',
          intensity: clamp((chapaSpeed - 35) / 145, 0.35, 1),
          x: ball.x,
          y: ball.y,
          z: 0,
          speedKmh: chapaSpeed,
          ballType: resolvedBallType,
        });
        ball.vz = -ball.vz * 0.35;
        return { fault: 'chapa', pasa: false, events };
      }

      // Rebote válido en frontis con fricción tangencial real y respuesta al spin
      const impactSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      ball.vz = -ball.vz * bp.frontisRestitution;
      ball.vx = ball.vx * bp.frontisTangentialFriction + ball.spinX * 0.42 * bp.wallSpinMult;
      if (ball.spinY < 0) {
        ball.vy = ball.vy * 0.8 - Math.abs(ball.spinY) * 0.16 * bp.wallSpinMult;
      } else {
        ball.vy *= 0.9;
      }
      ball.hitFrontis = true;
      ball.bouncesAfterFrontis = 0;
      ball.speedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      events.push({
        kind: 'wall_frontis',
        intensity: clamp((impactSpeedKmh - 35) / 145, 0.16, 1),
        x: ball.x,
        y: ball.y,
        z: 0,
        speedKmh: impactSpeedKmh,
        ballType: resolvedBallType,
      });
    }

    // Colisión con PARED IZQUIERDA (x <= r)
    if (ball.x <= r && ball.vx < 0) {
      if (ball.y > WALL_HEIGHT) {
        return {
          fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_arriba',
          pasa: false,
          events,
        };
      }
      ball.x = r;
      const sideImpactSpeed = Math.abs(ball.vx);
      const sideSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      ball.vx = -ball.vx * bp.sideWallRestitution;
      ball.vz *= 0.91;
      ball.vy *= 0.94;
      ball.touchedSideWall = true;
      events.push({
        kind: 'wall_side',
        intensity: clamp((sideImpactSpeed - 1.5) / 20, 0.16, 1),
        x: 0,
        y: ball.y,
        z: ball.z,
        speedKmh: sideSpeedKmh,
        ballType: resolvedBallType,
      });
    }

    // Colisión con REBOTE TRASERO (z >= COURT_LENGTH - r)
    if (ball.z >= COURT_LENGTH - r && ball.vz > 0) {
      if (ball.y > WALL_HEIGHT) {
        return {
          fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_arriba',
          pasa: false,
          events,
        };
      }
      ball.z = COURT_LENGTH - r;
      if (!ball.hitFrontis) {
        return { fault: 'no_llego', pasa: false, events };
      }
      const backImpactSpeed = Math.abs(ball.vz);
      const backSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      ball.vz = -ball.vz * bp.backWallRestitution;
      ball.vx *= 0.9;
      ball.vy *= 0.92;
      ball.touchedBackWall = true;
      events.push({
        kind: 'wall_back',
        intensity: clamp((backImpactSpeed - 2) / 24, 0.16, 1),
        x: ball.x,
        y: ball.y,
        z: COURT_LENGTH,
        speedKmh: backSpeedKmh,
        ballType: resolvedBallType,
      });
    }

    // Si se sale demasiado a la contracancha y cae o sigue de largo
    if (ball.x > COURT_WIDTH + 6.5) {
      return {
        fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_contracancha',
        pasa: false,
        events,
      };
    }

    // Colisión con PISO (y <= r)
    if (ball.y <= r && ball.vy < 0) {
      ball.y = r;

      if (!ball.hitFrontis) {
        events.push({ kind: 'bounce', intensity: 0.7, x: ball.x, y: 0, z: ball.z, ballType: resolvedBallType });
        return { fault: 'no_llego', pasa: false, events };
      }

      // Si ya dio un primer bote válido en cancha, un segundo bote (incluso en contracancha) es doble bote
      // Aun así reflejamos la velocidad con restitución elástica para que los botes siguientes sigan naturales en el follow-through
      if (ball.bouncesAfterFrontis >= 1) {
        ball.bouncesAfterFrontis += 1;
        const bounceImpactVy = Math.abs(ball.vy);
        ball.vy = bounceImpactVy * bp.floorRestitution;
        ball.vx *= bp.floorFriction;
        ball.vz *= bp.floorFriction;
        events.push({
          kind: 'bounce',
          intensity: clamp((bounceImpactVy - 1.2) / 14, 0.14, 0.8),
          x: ball.x,
          y: 0,
          z: ball.z,
          ballType: resolvedBallType,
        });
        return { fault: 'doble_bote', pasa: false, events };
      }

      if (ball.x > COURT_WIDTH + 0.08) {
        events.push({ kind: 'bounce', intensity: 0.8, x: ball.x, y: 0, z: ball.z, ballType: resolvedBallType });
        return { fault: 'fuera_contracancha', pasa: false, events };
      }

      // Primer bote tras saque: revisar falta (Cuadro 3) y pasa (Cuadro 5 en Olímpico)
      if (ball.isServeBall && ball.bouncesAfterFrontis === 0) {
        if (ball.z < CUADRO_3_Z - 0.05) {
          events.push({ kind: 'bounce', intensity: 0.9, x: ball.x, y: 0, z: ball.z, ballType: resolvedBallType });
          return { fault: 'falta_saque', pasa: false, events };
        }
        if (ruleSet === 'olimpico' && ball.z > CUADRO_5_Z + 0.05) {
          events.push({ kind: 'pasa', intensity: 1, x: ball.x, y: 0, z: ball.z, ballType: resolvedBallType });
          return { fault: null, pasa: true, events };
        }
        ball.isServeBall = false;
      }

      ball.bouncesAfterFrontis += 1;

      // Rebote en piso con pérdida realista por fricción y efecto
      const bounceImpactVy = Math.abs(ball.vy);
      const bounceSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      const sliceBounceMod = clamp(1 - 0.38 * bp.wallSpinMult, 0.42, 0.72);
      const topspinBounceMod = 1 + 0.05 * bp.wallSpinMult;
      const bounceMod =
        ball.spinY < 0 ? sliceBounceMod : ball.spinY > 0 ? topspinBounceMod : 1.0;
      ball.vy = Math.abs(ball.vy) * bp.floorRestitution * bounceMod;
      ball.vx = ball.vx * bp.floorFriction + ball.spinX * 0.22 * (bp.wallSpinMult - 0.65);
      ball.vz *= bp.floorFriction;
      if (ball.spinY < 0) {
        ball.vz *= clamp(0.86 - (bp.wallSpinMult - 1) * 0.06, 0.78, 0.9);
      }
      events.push({
        kind: 'bounce',
        intensity: clamp((bounceImpactVy - 1.2) / 14, 0.14, 1),
        x: ball.x,
        y: 0,
        z: ball.z,
        speedKmh: bounceSpeedKmh,
        ballType: resolvedBallType,
      });
    }
  }

  ball.speedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
  return { fault: null, pasa: false, events };
}

/**
 * Resuelve la velocidad inicial (vx, vy, vz) compensando exactamente el arrastre cuadrático
 * del aire, la gravedad y el efecto Magnus para que la pelota impacte el punto objetivo en el frontis.
 */
function solveDragCompensatedVelocity(params: {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  launchSpeedZ: number;
  spinX: number;
  spinY: number;
  bp: BallPhysicsProfile;
}): { vx: number; vy: number; vz: number } {
  const { x, y, z, targetX, targetY, launchSpeedZ, spinX, spinY, bp } = params;
  const r = bp.radius;
  const vz = -launchSpeedZ;
  const distZ = Math.max(2.0, z - r);

  // Estimación analítica inicial con tiempo inflado por el arrastre
  const avgDrag = bp.airDragLinear + bp.airDragQuadratic * launchSpeedZ * 0.72;
  const estT = (distZ / launchSpeedZ) * (1 + 0.5 * avgDrag * (distZ / launchSpeedZ));
  let vx = (targetX - x) / Math.max(0.08, estT);
  let vy = (targetY - y + 0.5 * bp.gravity * estT * estT) / Math.max(0.08, estT);

  const subDt = 1 / 120;
  for (let iter = 0; iter < 4; iter++) {
    let sx = x;
    let sy = y;
    let sz = z;
    let svx = vx;
    let svy = vy;
    let svz = vz;
    let spX = spinX;
    let spY = spinY;
    let t = 0;

    for (let step = 0; step < 260; step++) {
      const spd = Math.hypot(svx, svy, svz);
      const drag = bp.airDragLinear + bp.airDragQuadratic * spd;
      const mX = spX * Math.abs(svz) * 0.08 * bp.magnusMult;
      const mY = spY * Math.abs(svz) * 0.045 * bp.magnusMult;
      svx += (mX - svx * drag) * subDt;
      svy += (-bp.gravity + mY - svy * drag * 0.85) * subDt;
      svz += -svz * drag * subDt;
      sx += svx * subDt;
      sy += svy * subDt;
      sz += svz * subDt;
      spX *= Math.pow(0.84, subDt);
      spY *= Math.pow(0.86, subDt);
      t += subDt;
      if (sz <= r || svz >= -0.4) break;
    }

    const safeT = Math.max(0.12, t);
    const errX = targetX - sx;
    const errY = targetY - sy;
    vx += (errX / safeT) * 1.05;
    vy += (errY / safeT) * 1.08;
    // Mantener ángulos de lanzamiento físicamente realistas
    vy = clamp(vy, -4.0, 26.0);
    vx = clamp(vx, -28.0, 28.0);
    if (Math.abs(errX) < 0.03 && Math.abs(errY) < 0.03) break;
  }

  return { vx, vy, vz };
}

/**
 * Resuelve la velocidad inicial (vx, vy, vz) hacia un punto en la PARED IZQUIERDA (x = r, y = targetY, z = targetZ)
 * compensando el arrastre cuadrático, la gravedad y el efecto Magnus para tiros de "dos paredes" (pared lateral -> frontis).
 */
function solveDragCompensatedVelocityToLeftWall(params: {
  x: number;
  y: number;
  z: number;
  targetY: number;
  targetZ: number;
  launchSpeedXZ: number;
  spinX: number;
  spinY: number;
  bp: BallPhysicsProfile;
}): { vx: number; vy: number; vz: number } {
  const { x, y, z, targetY, targetZ, launchSpeedXZ, spinX, spinY, bp } = params;
  const r = bp.radius;
  const dx = r - x;
  const dz = targetZ - z;
  const horizDist = Math.max(0.8, Math.hypot(dx, dz));
  const dirX = dx / horizDist;
  const dirZ = dz / horizDist;

  let vx = dirX * launchSpeedXZ;
  let vz = dirZ * launchSpeedXZ;

  const avgDrag = bp.airDragLinear + bp.airDragQuadratic * launchSpeedXZ * 0.72;
  const estT = (horizDist / launchSpeedXZ) * (1 + 0.5 * avgDrag * (horizDist / launchSpeedXZ));
  let vy = (targetY - y + 0.5 * bp.gravity * estT * estT) / Math.max(0.06, estT);

  const subDt = 1 / 120;
  for (let iter = 0; iter < 4; iter++) {
    let sx = x;
    let sy = y;
    let sz = z;
    let svx = vx;
    let svy = vy;
    let svz = vz;
    let spX = spinX;
    let spY = spinY;
    let t = 0;

    for (let step = 0; step < 240; step++) {
      const spd = Math.hypot(svx, svy, svz);
      const drag = bp.airDragLinear + bp.airDragQuadratic * spd;
      const mX = spX * Math.abs(svz) * 0.08 * bp.magnusMult;
      const mY = spY * Math.abs(svz) * 0.045 * bp.magnusMult;
      svx += (mX - svx * drag) * subDt;
      svy += (-bp.gravity + mY - svy * drag * 0.85) * subDt;
      svz += -svz * drag * subDt;
      sx += svx * subDt;
      sy += svy * subDt;
      sz += svz * subDt;
      spX *= Math.pow(0.84, subDt);
      spY *= Math.pow(0.86, subDt);
      t += subDt;
      if (sx <= r || sz <= r || svx >= -0.25) break;
    }

    const safeT = Math.max(0.08, t);
    const errZ = targetZ - sz;
    const errY = targetY - sy;
    vz += (errZ / safeT) * 0.95;
    vy += (errY / safeT) * 1.05;
    // Mantener la rapidez horizontal objetivo sin romper la geometría del rebote
    const curHoriz = Math.hypot(vx, vz);
    if (curHoriz > 1) {
      const scale = launchSpeedXZ / curHoriz;
      vx *= scale;
      vz *= scale;
    }
    vy = clamp(vy, -3.0, 24.0);
    if (Math.abs(errZ) < 0.05 && Math.abs(errY) < 0.04) break;
  }

  return { vx, vy, vz };
}

/**
 * Estima en qué coordenada X del frontis (z = 0) impactará un tiro a la pared izquierda
 * lanzado desde (playerX, playerZ) hacia (0, wallZ). Útil para la vista previa de "dos paredes".
 */
export function estimateLeftWallBankFrontisX(
  playerX: number,
  playerZ: number,
  wallZ: number,
  ballType?: BallType,
): number {
  const bp = getBallPhysics(ballType);
  const dx = Math.max(0.15, playerX - bp.radius);
  const dz = Math.max(0.25, playerZ - wallZ);
  // Tras el rebote: |vx_after / vz_after| ≈ (sideWallRestitution / 0.91) * (dx / dz)
  return (bp.sideWallRestitution / 0.91) * (dx / dz) * Math.max(0.1, wallZ);
}

export interface EvaluateShotQualityParams {
  isServe: boolean;
  servePower?: number;
  shotPower?: number;
  distXZ: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  playerX: number;
  playerZ: number;
  shotType: ShotType;
  swingSide: SwingSide;
  bouncesAfterFrontis: number;
  bufferFreshness?: number;
  isAirborne?: boolean;
  isDiveSave?: boolean;
  playerY?: number;
}

/**
 * Evalúa la calidad del golpe estilo Nintendo Sports:
 * débil ('malo'), regular, bueno, perfecto o remate.
 */
export function evaluateShotQuality(params: EvaluateShotQualityParams): ShotQuality {
  const {
    isServe,
    servePower,
    shotPower,
    distXZ,
    ballX,
    ballY,
    ballZ,
    playerX,
    playerZ,
    shotType,
    swingSide,
    bouncesAfterFrontis,
    bufferFreshness = 1,
    isAirborne = false,
    isDiveSave = false,
    playerY = 0,
  } = params;

  if (isDiveSave) {
    // Golpe defensivo al lanzarse al suelo: siempre débil para mantener el equilibrio riesgo/recompensa
    return 'malo';
  }

  if (isServe) {
    const p = clamp(shotPower ?? servePower ?? 0.62, 0, 1);
    if (p < 0.25) return 'malo';
    if (p < 0.5) return 'regular';
    if (p < 0.72) return 'bueno';
    if (p <= 0.9) return 'perfecto';
    return 'remate';
  }

  // Evaluación estricta para Remate Aéreo (Salto + Golpe con Derecha o Revés)
  // Solo puede ser remate si la pelota está estrictamente por arriba de la cabeza del jugador
  if (isAirborne) {
    if (ballY <= playerY + JUMP_SMASH_MIN_REL_Y) {
      return 'regular';
    }

    let airDistScore: number;
    if (distXZ >= 0.2 && distXZ <= JUMP_SMASH_SWEET_XZ) {
      airDistScore = 1.0;
    } else if (distXZ < 0.2) {
      airDistScore = 0.78 + (distXZ / 0.2) * 0.22;
    } else {
      airDistScore = clamp(
        1.0 - ((distXZ - JUMP_SMASH_SWEET_XZ) / Math.max(0.1, JUMP_SMASH_REACH_XZ - JUMP_SMASH_SWEET_XZ)) * 0.78,
        0.22,
        1.0,
      );
    }

    const apexScore = clamp(
      0.42 +
        ((playerY - JUMP_SMASH_MIN_PLAYER_Y) /
          Math.max(0.1, JUMP_SMASH_APEX_PLAYER_Y - JUMP_SMASH_MIN_PLAYER_Y)) *
          0.58,
      0.42,
      1.0,
    );

    const idealBallY = playerY + JUMP_SMASH_IDEAL_REL_Y;
    const heightErr = Math.abs(ballY - idealBallY);
    const heightAlignScore =
      heightErr <= 0.75
        ? 1.0
        : clamp(1.0 - ((heightErr - 0.75) / 0.95) * 0.6, 0.4, 1.0);

    let airTimingScore =
      ballZ <= playerZ + 0.35
        ? 1.0
        : clamp(1.0 - ((ballZ - (playerZ + 0.35)) / 0.6) * 0.5, 0.5, 1.0);
    airTimingScore = clamp(airTimingScore + clamp(bufferFreshness, 0, 1) * 0.1, 0, 1.1);

    const airScore =
      airDistScore * 0.36 +
      apexScore * 0.24 +
      heightAlignScore * 0.24 +
      airTimingScore * 0.16;

    if (airScore >= 0.66) return 'remate';
    if (airScore >= 0.52) return 'perfecto';
    if (airScore >= 0.4) return 'bueno';
    return 'regular';
  }

  let distScore: number;
  if (distXZ >= 0.42 && distXZ <= 1.42) {
    distScore = 1.0;
  } else if (distXZ < 0.42) {
    distScore = 0.58 + (distXZ / 0.42) * 0.42;
  } else {
    distScore = clamp(1.0 - ((distXZ - 1.42) / (2.3 - 1.42)) * 0.76, 0.24, 1.0);
  }

  let heightScore: number;
  if (ballY >= 1.65 && shotType === 'rasante') {
    heightScore = 1.0;
  } else if (ballY >= 0.68 && ballY <= 1.85) {
    heightScore = 1.0;
  } else if (ballY < 0.68) {
    heightScore = clamp(0.32 + ((ballY - 0.15) / (0.68 - 0.15)) * 0.68, 0.32, 1.0);
  } else {
    heightScore = clamp(1.0 - ((ballY - 1.85) / 1.35) * 0.35, 0.65, 1.0);
  }

  let timingScore: number;
  if (ballZ <= playerZ + 0.32) {
    timingScore = 1.0;
  } else {
    timingScore = clamp(1.0 - ((ballZ - (playerZ + 0.32)) / 0.53) * 0.6, 0.4, 1.0);
  }
  if (bouncesAfterFrontis === 0 && ballZ < 19) {
    timingScore += 0.08;
  }
  timingScore += clamp(bufferFreshness, 0, 1) * 0.08;

  const relX = ballX - playerX;
  let sideMod = 0;
  if (swingSide === 'forehand') {
    if (relX >= -0.15) sideMod = 0.18;
    else if (relX < -0.35) sideMod = -0.28;
  } else {
    if (relX <= 0.15) sideMod = 0.18;
    else if (relX > 0.35) sideMod = -0.28;
  }

  // Bono por barra de carga en rally
  const pwr = shotPower !== undefined ? clamp(shotPower, 0, 1) : 0.62;
  const powerMod = pwr >= 0.78 ? ((pwr - 0.78) / 0.22) * 0.16 : 0;

  const score = clamp(
    distScore * 0.44 + heightScore * 0.28 + timingScore * 0.28 + sideMod + powerMod,
    0,
    1.3,
  );

  // Toque muy suave (<30% carga): dejada controlada, nunca remate
  if (shotPower !== undefined && pwr < 0.3) {
    if (score >= 0.62) return 'bueno';
    if (score >= 0.42) return 'regular';
    return 'malo';
  }

  // En el suelo el máximo es 'perfecto': el 'remate' en rally es exclusivo del Salto + Remate Aéreo
  if (score >= 0.84) return 'perfecto';
  if (score >= 0.62) return 'bueno';
  if (score >= 0.42) return 'regular';
  return 'malo';
}

export interface ComputedShot {
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  label: string;
  dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right';
  targetX: number;
  targetY: number;
  quality: ShotQuality;
  swingSide: SwingSide;
}

/**
 * Calcula la velocidad balística inicial (compensada por arrastre cuadrático) para impactar el frontis.
 */
export function computeShotVelocity(params: {
  x: number;
  y: number;
  z: number;
  shotType: ShotType;
  aimX: number;
  aimY: number;
  aimWall?: AimWall;
  aimWallZ?: number;
  effectActive: boolean;
  isServe: boolean;
  ruleSet: RuleSet;
  ballType?: BallType;
  speedScale?: number;
  spinScale?: number;
  swingSide?: SwingSide;
  quality?: ShotQuality;
  servePower?: number;
  shotPower?: number;
  isJumpSmash?: boolean;
  isDiveSave?: boolean;
}): ComputedShot {
  const {
    x,
    y,
    z,
    shotType,
    aimX,
    aimY,
    aimWall = 'frontis',
    aimWallZ = 0,
    effectActive,
    isServe,
    ruleSet,
    ballType,
    speedScale = 1,
    spinScale = 1,
    swingSide = 'forehand',
    quality,
    servePower,
    shotPower,
    isJumpSmash = false,
    isDiveSave = false,
  } = params;

  const bp = getBallPhysics(ballType);
  const clampedAimX = clamp(aimX, -1, 1);
  const clampedAimY = clamp(aimY, -1, 1);
  const sideLabel = swingSide === 'backhand' ? 'Revés' : 'Derecha';

  if (isServe) {
    const rawPower = shotPower ?? servePower;
    const power = clamp(rawPower ?? 0.62, 0, 1);
    const resolvedQuality: ShotQuality =
      quality ??
      evaluateShotQuality({
        isServe: true,
        servePower: power,
        shotPower: power,
        distXZ: 0.6,
        ballX: x,
        ballY: y,
        ballZ: z,
        playerX: x,
        playerZ: z,
        shotType,
        swingSide,
        bouncesAfterFrontis: 0,
      });

    // Saque calibrado para el arrastre aerodinámico cuadrático:
    // - Baja (0.08): falta_saque (<10.5m)
    // - Media (0.62) y Óptima (0.78): salen rápidos y botan válidos entre Cuadro 3 y Cuadro 5
    // - Sobrepotencia (0.98): rebasan Cuadro 5 (pasa en Olímpico)
    const targetX = clamp(5.0 + clampedAimX * 3.8, 0.9, 9.1);
    const baseTargetY =
      shotType === 'alta'
        ? clamp(5.2 + clampedAimY * 0.6, 4.5, 6.0)
        : clamp(4.25 + clampedAimY * 0.45, 3.7, 4.8);

    let speedOffset: number;
    let yOffset: number;
    if (power < 0.25) {
      const t = power / 0.25;
      speedOffset = -14.5 + t * 6.0;
      yOffset = -1.6 + t * 0.85;
    } else if (power < 0.62) {
      const t = (power - 0.25) / (0.62 - 0.25);
      speedOffset = -8.5 + t * 8.5;
      yOffset = -0.75 + t * 0.75;
    } else if (power <= 0.88) {
      const t = (power - 0.62) / (0.88 - 0.62);
      speedOffset = t * 4.2;
      yOffset = -t * 0.78;
    } else {
      const t = (power - 0.88) / (1.0 - 0.88);
      speedOffset = 4.2 + t * 12.0;
      yOffset = -0.78 + t * 1.55;
    }

    const targetY = clamp(baseTargetY + yOffset, 2.15, 6.4);
    const baseSpeedZ =
      ruleSet === 'olimpico'
        ? shotType === 'alta'
          ? 33.5
          : 36.6
        : shotType === 'alta'
          ? 37.0
          : 40.0;

    const sideSpeedMod = swingSide === 'forehand' ? 1.02 : 0.99;
    const isNeutralCalibrated = rawPower === undefined;
    const launchSpeedZ =
      Math.max(
        18.0,
        (baseSpeedZ + speedOffset + (effectActive ? -1.4 : 0)) *
          (isNeutralCalibrated ? 1.0 : sideSpeedMod),
      ) *
      speedScale *
      bp.serveSpeedMult;

    const spinX =
      (effectActive
        ? swingSide === 'backhand'
          ? -2.8
          : 2.8
        : swingSide === 'backhand' && !isNeutralCalibrated
          ? -0.9
          : 0) * bp.spinGenerationMult;
    const spinY =
      (effectActive
        ? -2.4
        : swingSide === 'forehand' && !isNeutralCalibrated
          ? 0.45
          : -0.25) * bp.spinGenerationMult;

    const { vx, vy, vz } = solveDragCompensatedVelocity({
      x,
      y,
      z,
      targetX,
      targetY,
      launchSpeedZ,
      spinX,
      spinY,
      bp,
    });

    let label: string;
    if (power < 0.25) {
      label = `Saque corto · ${sideLabel}`;
    } else if (power > 0.9) {
      label = `Saque potente · ${sideLabel}`;
    } else if (power >= 0.72) {
      label = `Saque perfecto · ${sideLabel}`;
    } else if (effectActive) {
      label = `Saque Efecto+ · ${sideLabel}`;
    } else if (shotType === 'alta') {
      label = `Saque alto · ${sideLabel}`;
    } else {
      label = `Saque · ${sideLabel}`;
    }

    return {
      vx,
      vy,
      vz,
      spinX,
      spinY,
      label,
      dir: effectActive
        ? swingSide === 'backhand'
          ? 'down-left'
          : 'down-right'
        : clampedAimX < -0.25
          ? 'left'
          : clampedAimX > 0.25
            ? 'right'
            : 'center',
      targetX,
      targetY,
      quality: resolvedQuality,
      swingSide,
    };
  }

  // Golpes durante el rally: combinan dirección exacta + barra de carga + calidad + lado
  const aimPt = aimToFrontisPoint(clampedAimX, clampedAimY);

  // Salvada lanzándose al suelo: golpe débil, trayectoria defensiva segura sobre la chapa
  if (isDiveSave) {
    const diveTargetX = clamp(aimPt.x, FRONTIS_AIM_MIN_X + 0.35, FRONTIS_AIM_MAX_X - 0.35);
    const diveTargetY = clamp(Math.max(aimPt.y, 3.1), 2.8, 5.2);
    const depthBoost = clamp((z - 14) * 0.48, 0, 11.5);
    const launchSpeedZ = clamp(
      ((27.5 + depthBoost) * DIVE_POWER_MULT * speedScale + Math.max(0, (z - 18) * 0.45)) *
        Math.max(0.92, bp.shotSpeedMult),
      15.5,
      DIVE_MAX_LAUNCH_SPEED_Z,
    );
    const spinX = (swingSide === 'backhand' ? -0.35 : 0.25) * bp.spinGenerationMult;
    const spinY = 0.25 * bp.spinGenerationMult;

    const { vx, vy, vz } = solveDragCompensatedVelocity({
      x,
      y: Math.max(0.45, y),
      z,
      targetX: diveTargetX,
      targetY: diveTargetY,
      launchSpeedZ,
      spinX,
      spinY,
      bp,
    });

    const dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right' =
      clampedAimX < -0.25 ? 'left' : clampedAimX > 0.25 ? 'right' : 'center';

    return {
      vx,
      vy,
      vz,
      spinX,
      spinY,
      label: `¡Salvada! · ${sideLabel}`,
      dir,
      targetX: diveTargetX,
      targetY: diveTargetY,
      quality: 'malo',
      swingSide,
    };
  }

  const resolvedQuality: ShotQuality = quality ?? 'bueno';
  const power = clamp(shotPower ?? 0.62, 0, 1);
  // Multiplicador por barra de carga de golpe (0.70x dejada suave -> 1.28x cañonazo cargado)
  // En Remate Aéreo bien ejecutado, el salto inyecta fuerza explosiva con ambas manos
  const isCleanJumpSmash = isJumpSmash && resolvedQuality === 'remate';
  const isGoodJumpHit = isJumpSmash && resolvedQuality === 'perfecto';
  const powerMod = isCleanJumpSmash
    ? 1.3
    : isGoodJumpHit
      ? 1.12
      : isJumpSmash
        ? 0.92
        : 0.6 + power * 0.68;
  const jumpSmashBoost = isCleanJumpSmash ? 1.14 : isGoodJumpHit ? 1.04 : 1.0;

  const qualityCfg: Record<
    ShotQuality,
    { qSpeed: number; yBias: number; spinMult: number; drift: number }
  > = {
    remate: { qSpeed: 1.26, yBias: -0.55, spinMult: 1.35, drift: 0 },
    perfecto: { qSpeed: 1.14, yBias: 0, spinMult: 1.25, drift: 0 },
    bueno: { qSpeed: 1.02, yBias: 0, spinMult: 1.0, drift: 0 },
    regular: { qSpeed: 0.87, yBias: 0.55, spinMult: 0.7, drift: 0.25 },
    malo: { qSpeed: 0.74, yBias: 1.3, spinMult: 0.4, drift: 0.55 },
  };

  const qc = qualityCfg[resolvedQuality];
  const sideSpeed = isJumpSmash
    ? swingSide === 'forehand'
      ? 1.04
      : 1.02
    : swingSide === 'forehand'
      ? 1.04
      : 0.98;
  const effectiveDrift = swingSide === 'backhand' ? qc.drift * 0.65 : qc.drift;
  const driftOffsetX =
    effectiveDrift > 0 ? Math.sin(x * 3.7 + y * 5.3 + z * 1.9) * effectiveDrift : 0;

  const targetX = clamp(aimPt.x + driftOffsetX, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
  let targetY: number;
  let launchSpeedZ: number;
  let spinX = 0;
  let spinY = 0;

  if (shotType === 'rasante' || isCleanJumpSmash) {
    targetY = clamp(
      aimPt.y + qc.yBias + (isCleanJumpSmash ? -0.25 : 0),
      isCleanJumpSmash ? 1.24 : 1.28,
      isCleanJumpSmash ? 2.45 : resolvedQuality === 'remate' ? 2.75 : 8.5,
    );
    const heightSpeedMod = targetY > 5.0 ? clamp(1.0 - (targetY - 5.0) * 0.04, 0.82, 1.0) : 1.0;
    const depthBoost = clamp((z - 14) * 0.52, 0, 12.5);
    launchSpeedZ =
      (31.5 + depthBoost + (effectActive ? -2.0 : 0)) *
      heightSpeedMod *
      powerMod *
      jumpSmashBoost *
      qc.qSpeed *
      sideSpeed *
      speedScale;
    if (effectActive) {
      spinY = (isCleanJumpSmash ? -6.4 : -5.4) * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -3.6 : 3.6) * qc.spinMult;
    } else if (isCleanJumpSmash) {
      spinY = 2.4 * qc.spinMult;
    } else {
      spinY = (swingSide === 'forehand' ? 1.1 : 0.2) * qc.spinMult;
    }
  } else {
    targetY = clamp(Math.max(aimPt.y, 4.7) + qc.yBias * 0.4, 4.5, FRONTIS_AIM_MAX_Y);
    const depthBoost = clamp((z - 16) * 0.42, 0, 10.0);
    launchSpeedZ =
      (26.5 + depthBoost + (effectActive ? -1.8 : 0)) *
      powerMod *
      jumpSmashBoost *
      qc.qSpeed *
      sideSpeed *
      speedScale;
    if (effectActive) {
      spinY = -6.0 * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -3.2 : 3.2) * qc.spinMult;
    } else {
      spinY = -0.5 * qc.spinMult;
    }
  }

  if (effectActive) {
    // Efecto lateral simétrico según el lado del golpe:
    // Revés (izquierda) curva a la izquierda (-); Derecha curva a la derecha (+)
    spinX = swingSide === 'backhand' ? spinX * 1.25 - 0.7 * qc.spinMult : spinX * 1.25 + 0.7 * qc.spinMult;
  } else if (swingSide === 'backhand') {
    spinX = spinX * 1.25 - 0.7 * qc.spinMult;
  }

  // Modificador de Control del personaje + perfil de giro de la pelota (Bicolor brilla con efectos)
  spinX *= spinScale * bp.spinGenerationMult;
  spinY *= spinScale * bp.spinGenerationMult;

  launchSpeedZ = clamp(
    launchSpeedZ * bp.shotSpeedMult,
    15.0,
    isCleanJumpSmash ? bp.maxSmashSpeed : bp.maxLaunchSpeed,
  );

  // Tiro a PARED IZQUIERDA ("Dos paredes" / carambola hacia el frontis)
  if (aimWall === 'left_wall' && x > bp.radius + 0.25 && z > 1.2) {
    const clampedWallZ = clamp(aimWallZ, 0.45, Math.max(0.8, z - 0.55));
    const bankTargetY = clamp(
      shotType === 'alta' && !isCleanJumpSmash
        ? Math.max(aimPt.y, 4.6) + qc.yBias * 0.35
        : aimPt.y + qc.yBias * 0.55 + (isCleanJumpSmash ? 0.2 : 0.45),
      1.65,
      8.6,
    );
    // Velocidad diagonal ligeramente reforzada para cubrir pared izquierda + tramo al frontis
    const bankSpeed = clamp(
      launchSpeedZ * 1.12,
      17.0,
      isCleanJumpSmash ? bp.maxSmashSpeed + 2.0 : bp.maxLaunchSpeed + 2.0,
    );
    const { vx, vy, vz } = solveDragCompensatedVelocityToLeftWall({
      x,
      y,
      z,
      targetY: bankTargetY,
      targetZ: clampedWallZ,
      launchSpeedXZ: bankSpeed,
      spinX,
      spinY,
      bp,
    });

    const touchTag = !isJumpSmash && shotPower !== undefined && power < 0.3 ? 'Dejada · ' : '';
    const qualityTag = isCleanJumpSmash
      ? 'Remate Aéreo'
      : isJumpSmash
        ? `Aéreo · ${SHOT_QUALITY_META[resolvedQuality].short}`
        : SHOT_QUALITY_META[resolvedQuality].short;
    const label = `Dos paredes · ${touchTag}${qualityTag} · ${sideLabel}`;

    return {
      vx,
      vy,
      vz,
      spinX,
      spinY,
      label,
      dir: effectActive ? (swingSide === 'backhand' ? 'down-left' : 'down-right') : 'left',
      targetX: bp.radius,
      targetY: bankTargetY,
      quality: resolvedQuality,
      swingSide,
    };
  }

  const { vx, vy, vz } = solveDragCompensatedVelocity({
    x,
    y,
    z,
    targetX,
    targetY,
    launchSpeedZ,
    spinX,
    spinY,
    bp,
  });

  let dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right' = 'center';
  if (effectActive) {
    dir = swingSide === 'backhand' ? 'down-left' : 'down-right';
  } else if (clampedAimX < -0.25) {
    dir = 'left';
  } else if (clampedAimX > 0.25) {
    dir = 'right';
  }

  const touchTag = !isJumpSmash && shotPower !== undefined && power < 0.3 ? 'Dejada · ' : '';
  const qualityTag = isCleanJumpSmash
    ? 'Remate Aéreo'
    : isJumpSmash
      ? `Aéreo · ${SHOT_QUALITY_META[resolvedQuality].short}`
      : SHOT_QUALITY_META[resolvedQuality].short;
  const label = `${touchTag}${qualityTag} · ${sideLabel}${effectActive ? ' · Efecto' : ''}`;

  return {
    vx,
    vy,
    vz,
    spinX,
    spinY,
    label,
    dir,
    targetX,
    targetY,
    quality: resolvedQuality,
    swingSide,
  };
}

/**
 * Predice dónde botará la pelota la próxima vez usando el mismo modelo de arrastre cuadrático y perfil de pelota.
 */
export function predictNextBounce(
  ball: BallState,
  ruleSet: RuleSet,
  ballType?: BallType,
): BouncePrediction | null {
  if (speedToKmh(ball.vx, ball.vy, ball.vz) < 4) return null;

  const bp = getBallPhysics(ballType);
  const r = bp.radius;
  const sim: BallState = { ...ball };
  const dt = 1 / 60;
  const maxSteps = 260; // hasta ~4.3 s para cancha de 11 cuadros (40 m)

  for (let step = 1; step <= maxSteps; step++) {
    const subDt = dt / 2;
    for (let s = 0; s < 2; s++) {
      const speed = Math.hypot(sim.vx, sim.vy, sim.vz);
      const dragCoeff = bp.airDragLinear + bp.airDragQuadratic * speed;
      const magnusX = sim.spinX * Math.abs(sim.vz) * 0.08 * bp.magnusMult;
      const magnusY = sim.spinY * Math.abs(sim.vz) * 0.045 * bp.magnusMult;
      sim.vx += (magnusX - sim.vx * dragCoeff) * subDt;
      sim.vy += (-bp.gravity + magnusY - sim.vy * dragCoeff * 0.85) * subDt;
      sim.vz += -sim.vz * dragCoeff * subDt;

      sim.x += sim.vx * subDt;
      sim.y += sim.vy * subDt;
      sim.z += sim.vz * subDt;

      sim.spinX *= Math.pow(0.84, subDt);
      sim.spinY *= Math.pow(0.86, subDt);

      if (sim.z <= r && sim.vz < 0) {
        sim.z = r;
        if (sim.x > COURT_WIDTH + r || sim.y < CHAPA_HEIGHT || sim.y > WALL_HEIGHT) {
          return { x: clamp(sim.x, 0.2, 13), z: 0.4, time: step * dt, valid: false, kind: 'out' };
        }
        sim.vz = -sim.vz * bp.frontisRestitution;
        sim.vx = sim.vx * bp.frontisTangentialFriction + sim.spinX * 0.42 * bp.wallSpinMult;
        sim.vy =
          sim.spinY < 0
            ? sim.vy * 0.8 - Math.abs(sim.spinY) * 0.16 * bp.wallSpinMult
            : sim.vy * 0.9;
        sim.hitFrontis = true;
        sim.bouncesAfterFrontis = 0;
      }

      if (sim.x <= r && sim.vx < 0) {
        if (sim.y > WALL_HEIGHT) {
          return {
            x: 0.2,
            z: clamp(sim.z, 0.3, COURT_LENGTH - 0.3),
            time: step * dt,
            valid: false,
            kind: 'out',
          };
        }
        sim.x = r;
        sim.vx = -sim.vx * bp.sideWallRestitution;
        sim.vz *= 0.91;
        sim.vy *= 0.94;
      }

      if (sim.z >= COURT_LENGTH - r && sim.vz > 0) {
        if (sim.y > WALL_HEIGHT) {
          return {
            x: clamp(sim.x, 0.2, COURT_WIDTH),
            z: COURT_LENGTH - 0.3,
            time: step * dt,
            valid: false,
            kind: 'out',
          };
        }
        sim.z = COURT_LENGTH - r;
        sim.vz = -sim.vz * bp.backWallRestitution;
        sim.vx *= 0.9;
        sim.vy *= 0.92;
      }

      if (sim.y <= r && sim.vy < 0) {
        const bx = clamp(sim.x, 0.15, COURT_WIDTH + 3.5);
        const bz = clamp(sim.z, 0.3, COURT_LENGTH - 0.3);
        if (!sim.hitFrontis || (sim.bouncesAfterFrontis === 0 && sim.x > COURT_WIDTH + 0.08)) {
          return { x: bx, z: bz, time: step * dt, valid: false, kind: 'out' };
        }
        if (sim.isServeBall && sim.bouncesAfterFrontis === 0) {
          if (sim.z < CUADRO_3_Z - 0.05) {
            return { x: bx, z: bz, time: step * dt, valid: false, kind: 'falta' };
          }
          if (ruleSet === 'olimpico' && sim.z > CUADRO_5_Z + 0.05) {
            return { x: bx, z: bz, time: step * dt, valid: false, kind: 'pasa' };
          }
        }
        return { x: bx, z: bz, time: step * dt, valid: true, kind: 'normal' };
      }
    }
  }

  return null;
}
