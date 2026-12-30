import {
  AIR_DRAG,
  BACK_WALL_RESTITUTION,
  BALL_RADIUS,
  CHAPA_HEIGHT,
  COURT_LENGTH,
  COURT_WIDTH,
  CUADRO_3_Z,
  CUADRO_5_Z,
  FLOOR_FRICTION,
  FLOOR_RESTITUTION,
  FRONTIS_RESTITUTION,
  GRAVITY,
  PHYSICS_SUBSTEPS,
  SIDE_WALL_RESTITUTION,
  SWING_SIDE_CENTER_TOLERANCE,
  WALL_HEIGHT,
} from './constants.js';
import {
  SHOT_QUALITY_META,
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
export function getRequiredSwingSide(ballX: number, playerX: number): SwingSide | 'either' {
  const relX = ballX - playerX;
  if (relX > SWING_SIDE_CENTER_TOLERANCE) return 'forehand';
  if (relX < -SWING_SIDE_CENTER_TOLERANCE) return 'backhand';
  return 'either';
}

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
 * Integra la física de la pelota con sub-pasos para evitar tunneling a alta velocidad.
 */
export function stepBallPhysics(
  ball: BallState,
  dt: number,
  ruleSet: RuleSet,
): PhysicsStepResult {
  const events: SfxEvent[] = [];
  const subDt = dt / PHYSICS_SUBSTEPS;

  for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
    // Gravedad + efecto Magnus ligero + arrastre
    const magnusX = ball.spinX * Math.abs(ball.vz) * 0.08;
    const magnusY = ball.spinY * Math.abs(ball.vz) * 0.045;

    ball.vx += (magnusX - ball.vx * AIR_DRAG) * subDt;
    ball.vy += (-GRAVITY + magnusY - ball.vy * AIR_DRAG * 0.5) * subDt;
    ball.vz += -ball.vz * AIR_DRAG * subDt;

    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;
    ball.z += ball.vz * subDt;

    // Decaimiento gradual del giro
    ball.spinX *= Math.pow(0.86, subDt);
    ball.spinY *= Math.pow(0.88, subDt);

    // Colisión con FRONTIS (z <= r)
    if (ball.z <= BALL_RADIUS && ball.vz < 0) {
      ball.z = BALL_RADIUS;

      if (ball.x > COURT_WIDTH + BALL_RADIUS * 0.4) {
        events.push({ kind: 'chapa', x: ball.x, y: ball.y, z: 0 });
        return { fault: 'fuera_frontis', pasa: false, events };
      }
      if (ball.y > WALL_HEIGHT) {
        events.push({ kind: 'wall_frontis', x: ball.x, y: ball.y, z: 0 });
        return { fault: 'fuera_techo', pasa: false, events };
      }
      if (ball.y < CHAPA_HEIGHT) {
        events.push({ kind: 'chapa', intensity: 1, x: ball.x, y: ball.y, z: 0 });
        ball.vz = -ball.vz * 0.35;
        return { fault: 'chapa', pasa: false, events };
      }

      // Rebote válido en frontis
      ball.vz = -ball.vz * FRONTIS_RESTITUTION;
      ball.vx += ball.spinX * 0.42;
      if (ball.spinY < 0) {
        // Efecto cortado / bote bajo
        ball.vy = ball.vy * 0.84 - Math.abs(ball.spinY) * 0.16;
      } else {
        ball.vy *= 0.94;
      }
      ball.hitFrontis = true;
      ball.bouncesAfterFrontis = 0;
      ball.speedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      events.push({
        kind: 'wall_frontis',
        intensity: clamp(ball.speedKmh / 120, 0.35, 1),
        x: ball.x,
        y: ball.y,
        z: 0,
      });
    }

    // Colisión con PARED IZQUIERDA (x <= r)
    if (ball.x <= BALL_RADIUS && ball.vx < 0) {
      ball.x = BALL_RADIUS;
      if (ball.y > WALL_HEIGHT) {
        return { fault: 'fuera_techo', pasa: false, events };
      }
      ball.vx = -ball.vx * SIDE_WALL_RESTITUTION;
      ball.vz *= 0.96;
      ball.touchedSideWall = true;
      events.push({
        kind: 'wall_side',
        intensity: clamp(Math.abs(ball.vx) / 14, 0.3, 1),
        x: 0,
        y: ball.y,
        z: ball.z,
      });
    }

    // Colisión con REBOTE TRASERO (z >= COURT_LENGTH - r)
    if (ball.z >= COURT_LENGTH - BALL_RADIUS && ball.vz > 0) {
      ball.z = COURT_LENGTH - BALL_RADIUS;
      if (ball.y > WALL_HEIGHT) {
        return { fault: 'fuera_techo', pasa: false, events };
      }
      if (!ball.hitFrontis) {
        return { fault: 'no_llego', pasa: false, events };
      }
      ball.vz = -ball.vz * BACK_WALL_RESTITUTION;
      ball.vx *= 0.95;
      ball.touchedBackWall = true;
      events.push({
        kind: 'wall_back',
        intensity: clamp(Math.abs(ball.vz) / 18, 0.3, 1),
        x: ball.x,
        y: ball.y,
        z: COURT_LENGTH,
      });
    }

    // Si se sale demasiado a la contracancha y cae o sigue de largo
    if (ball.x > COURT_WIDTH + 6.5) {
      return { fault: 'fuera_contracancha', pasa: false, events };
    }

    // Colisión con PISO (y <= r)
    if (ball.y <= BALL_RADIUS && ball.vy < 0) {
      ball.y = BALL_RADIUS;

      if (!ball.hitFrontis) {
        events.push({ kind: 'bounce', intensity: 0.7, x: ball.x, y: 0, z: ball.z });
        return { fault: 'no_llego', pasa: false, events };
      }

      if (ball.x > COURT_WIDTH + 0.08) {
        events.push({ kind: 'bounce', intensity: 0.8, x: ball.x, y: 0, z: ball.z });
        return { fault: 'fuera_contracancha', pasa: false, events };
      }

      // Primer bote tras saque: revisar falta (Cuadro 3) y pasa (Cuadro 5 en Olímpico)
      if (ball.isServeBall && ball.bouncesAfterFrontis === 0) {
        if (ball.z < CUADRO_3_Z - 0.05) {
          events.push({ kind: 'bounce', intensity: 0.9, x: ball.x, y: 0, z: ball.z });
          return { fault: 'falta_saque', pasa: false, events };
        }
        if (ruleSet === 'olimpico' && ball.z > CUADRO_5_Z + 0.05) {
          events.push({ kind: 'pasa', intensity: 1, x: ball.x, y: 0, z: ball.z });
          return { fault: null, pasa: true, events };
        }
        ball.isServeBall = false;
      }

      ball.bouncesAfterFrontis += 1;

      if (ball.bouncesAfterFrontis >= 2) {
        events.push({ kind: 'bounce', intensity: 0.55, x: ball.x, y: 0, z: ball.z });
        return { fault: 'doble_bote', pasa: false, events };
      }

      // Rebote en piso influenciado por spinY (slice -> bote bajo!)
      const bounceMod = ball.spinY < 0 ? 0.62 : ball.spinY > 0 ? 1.06 : 1.0;
      ball.vy = Math.abs(ball.vy) * FLOOR_RESTITUTION * bounceMod;
      ball.vx *= FLOOR_FRICTION;
      ball.vz *= FLOOR_FRICTION;
      if (ball.spinY < 0) {
        // Cortada frena un poco más al botar
        ball.vz *= 0.88;
      }
      events.push({
        kind: 'bounce',
        intensity: clamp(Math.abs(ball.vy) / 10, 0.3, 1),
        x: ball.x,
        y: 0,
        z: ball.z,
      });
    }
  }

  ball.speedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
  return { fault: null, pasa: false, events };
}

export interface EvaluateShotQualityParams {
  isServe: boolean;
  servePower?: number;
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
}

/**
 * Evalúa la calidad del golpe estilo Nintendo Sports:
 * débil ('malo'), regular, bueno, perfecto o remate.
 */
export function evaluateShotQuality(params: EvaluateShotQualityParams): ShotQuality {
  const {
    isServe,
    servePower,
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
  } = params;

  if (isServe) {
    const p = clamp(servePower ?? 0.62, 0, 1);
    if (p < 0.25) return 'malo';
    if (p < 0.5) return 'regular';
    if (p < 0.72) return 'bueno';
    if (p <= 0.9) return 'perfecto';
    return 'remate';
  }

  // Distancia ideal respecto a la pelota (zona cómoda de golpe)
  let distScore: number;
  if (distXZ >= 0.42 && distXZ <= 1.42) {
    distScore = 1.0;
  } else if (distXZ < 0.42) {
    distScore = 0.58 + (distXZ / 0.42) * 0.42;
  } else {
    distScore = clamp(1.0 - ((distXZ - 1.42) / (2.3 - 1.42)) * 0.76, 0.24, 1.0);
  }

  // Altura óptima (pelota alta con golpe rasante favorece el remate)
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

  // Timing (golpear por delante del cuerpo + bono de volea + frescura de pulsación)
  let timingScore: number;
  if (ballZ <= playerZ + 0.32) {
    timingScore = 1.0;
  } else {
    timingScore = clamp(1.0 - ((ballZ - (playerZ + 0.32)) / 0.53) * 0.6, 0.4, 1.0);
  }
  if (bouncesAfterFrontis === 0 && ballZ < 17) {
    timingScore += 0.08;
  }
  timingScore += clamp(bufferFreshness, 0, 1) * 0.08;

  // Coincidencia Derecha (forehand) vs Revés (backhand) con el lado real de la pelota
  const relX = ballX - playerX;
  let sideMod = 0;
  if (swingSide === 'forehand') {
    if (relX >= -0.15) sideMod = 0.18;
    else if (relX < -0.35) sideMod = -0.28;
  } else {
    if (relX <= 0.15) sideMod = 0.18;
    else if (relX > 0.35) sideMod = -0.28;
  }

  const score = clamp(distScore * 0.44 + heightScore * 0.28 + timingScore * 0.28 + sideMod, 0, 1.25);

  if (
    shotType === 'rasante' &&
    ((ballY >= 1.65 && score >= 0.7) || (score >= 0.98 && ballZ <= 16.5 && ballY >= 1.15))
  ) {
    return 'remate';
  }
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
  dir: 'left' | 'center' | 'right' | 'down-left';
  targetX: number;
  targetY: number;
  quality: ShotQuality;
  swingSide: SwingSide;
}

/**
 * Calcula la velocidad balística exacta para impactar un objetivo (targetX, targetY) en el frontis.
 */
export function computeShotVelocity(params: {
  x: number;
  y: number;
  z: number;
  shotType: ShotType;
  aimX: number;
  aimY: number;
  effectActive: boolean;
  isServe: boolean;
  ruleSet: RuleSet;
  speedScale?: number;
  swingSide?: SwingSide;
  quality?: ShotQuality;
  servePower?: number;
}): ComputedShot {
  const {
    x,
    y,
    z,
    shotType,
    aimX,
    aimY,
    effectActive,
    isServe,
    ruleSet,
    speedScale = 1,
    swingSide = 'forehand',
    quality,
    servePower,
  } = params;

  const clampedAimX = clamp(aimX, -1, 1);
  const clampedAimY = clamp(aimY, -1, 1);
  const sideLabel = swingSide === 'backhand' ? 'Revés' : 'Derecha';

  if (isServe) {
    const power = clamp(servePower ?? 0.62, 0, 1);
    const resolvedQuality: ShotQuality =
      quality ??
      evaluateShotQuality({
        isServe: true,
        servePower: power,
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

    // Saque con barra de potencia real:
    // - Baja (<0.25): cae corto antes de Cuadro 3 (falta_saque)
    // - Media (0.62): calibrada al centro de la zona válida (Cuadro 3..5)
    // - Óptima (0.72..0.90): potente y profunda cerca de Cuadro 5
    // - Sobrepotencia (>0.90): en Olímpico se pasa de Cuadro 5 (pasa)
    const targetX = clamp(5.0 + clampedAimX * 3.8, 0.9, 9.1);
    const baseTargetY =
      shotType === 'alta'
        ? clamp(5.0 + clampedAimY * 0.7, 4.3, 5.9)
        : clamp(4.15 + clampedAimY * 0.5, 3.6, 4.7);

    let speedOffset: number;
    let yOffset: number;
    if (power < 0.25) {
      // Débil -> falta de saque genuina
      const t = power / 0.25;
      speedOffset = -10.2 + t * 4.5;
      yOffset = -1.35 + t * 0.7;
    } else if (power < 0.62) {
      const t = (power - 0.25) / (0.62 - 0.25);
      speedOffset = -5.7 + t * 5.7;
      yOffset = -0.65 + t * 0.65;
    } else if (power <= 0.88) {
      const t = (power - 0.62) / (0.88 - 0.62);
      speedOffset = t * 3.5;
      yOffset = -t * 0.52;
    } else {
      const t = (power - 0.88) / (1.0 - 0.88);
      speedOffset = 3.5 + t * 5.4;
      yOffset = -0.52 + t * 1.18;
    }

    const targetY = clamp(baseTargetY + yOffset, 2.25, 6.2);
    const baseSpeedZ =
      ruleSet === 'olimpico'
        ? shotType === 'alta'
          ? 24.5
          : 27.0
        : shotType === 'alta'
          ? 26.5
          : 28.5;

    const sideSpeedMod = swingSide === 'forehand' ? 1.03 : 0.99;
    const isNeutralCalibrated = servePower === undefined;
    const desiredSpeedZ =
      Math.max(
        14.0,
        (baseSpeedZ + speedOffset + (effectActive ? -1.1 : 0)) *
          (isNeutralCalibrated ? 1.0 : sideSpeedMod),
      ) * speedScale;

    const vz = -desiredSpeedZ;
    const distZ = Math.max(2.0, z - BALL_RADIUS);
    const t = distZ / desiredSpeedZ;
    const vx = (targetX - x) / t;
    const vy = (targetY - y + 0.5 * GRAVITY * t * t) / t;

    const spinX = effectActive
      ? swingSide === 'backhand'
        ? -2.8
        : clampedAimX <= 0
          ? -2.2
          : 2.2
      : swingSide === 'backhand' && !isNeutralCalibrated
        ? -0.9
        : 0;
    const spinY = effectActive
      ? -2.4
      : swingSide === 'forehand' && !isNeutralCalibrated
        ? 0.45
        : -0.25;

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
        ? 'down-left'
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

  // Golpes durante el rally: parte exactamente del punto de la mira en el frontis
  const aimPt = aimToFrontisPoint(clampedAimX, clampedAimY);
  const resolvedQuality: ShotQuality = quality ?? 'bueno';

  const qualityCfg: Record<
    ShotQuality,
    { qSpeed: number; yBias: number; spinMult: number; drift: number }
  > = {
    remate: { qSpeed: 1.3, yBias: -0.55, spinMult: 1.35, drift: 0 },
    perfecto: { qSpeed: 1.16, yBias: 0, spinMult: 1.25, drift: 0 },
    bueno: { qSpeed: 1.02, yBias: 0, spinMult: 1.0, drift: 0 },
    regular: { qSpeed: 0.86, yBias: 0.55, spinMult: 0.7, drift: 0.25 },
    malo: { qSpeed: 0.72, yBias: 1.35, spinMult: 0.4, drift: 0.55 },
  };

  const qc = qualityCfg[resolvedQuality];
  const sideSpeed = swingSide === 'forehand' ? 1.04 : 0.98;
  const effectiveDrift = swingSide === 'backhand' ? qc.drift * 0.65 : qc.drift;
  const driftOffsetX =
    effectiveDrift > 0 ? Math.sin(x * 3.7 + y * 5.3 + z * 1.9) * effectiveDrift : 0;

  const targetX = clamp(aimPt.x + driftOffsetX, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
  let targetY: number;
  let desiredSpeedZ: number;
  let spinX = 0;
  let spinY = 0;

  if (shotType === 'rasante') {
    targetY = clamp(
      aimPt.y + qc.yBias,
      1.28,
      resolvedQuality === 'remate' ? 2.75 : 8.5,
    );
    const heightSpeedMod = targetY > 5.0 ? clamp(1.0 - (targetY - 5.0) * 0.045, 0.8, 1.0) : 1.0;
    desiredSpeedZ =
      (27.0 + (z > 18 ? 3.5 : 0) + (effectActive ? -1.8 : 0)) *
      heightSpeedMod *
      qc.qSpeed *
      sideSpeed *
      speedScale;
    if (effectActive) {
      spinY = -5.4 * qc.spinMult; // Bote bajo / cortado
      spinX = (clampedAimX < -0.15 ? -3.6 : clampedAimX > 0.15 ? 2.8 : -2.6) * qc.spinMult;
    } else {
      spinY = (swingSide === 'forehand' ? 1.1 : 0.2) * qc.spinMult;
    }
  } else {
    // Golpe 2: Alta / Globo defensivo u ofensivo al rebote
    targetY = clamp(Math.max(aimPt.y, 4.7) + qc.yBias * 0.4, 4.5, FRONTIS_AIM_MAX_Y);
    desiredSpeedZ =
      (22.5 + (z > 20 ? 3.0 : 0) + (effectActive ? -1.6 : 0)) *
      qc.qSpeed *
      sideSpeed *
      speedScale;
    if (effectActive) {
      spinY = -6.0 * qc.spinMult;
      spinX = (clampedAimX < 0 ? -3.2 : 2.2) * qc.spinMult;
    } else {
      spinY = -0.5 * qc.spinMult;
    }
  }

  // Revés añade mayor efecto lateral y ángulo hacia la pared izquierda
  if (swingSide === 'backhand') {
    spinX = spinX * 1.25 - 0.7 * qc.spinMult;
  }

  const vz = -desiredSpeedZ;
  const distZ = Math.max(2.0, z - BALL_RADIUS);
  const t = distZ / desiredSpeedZ;

  // Compensación leve por Magnus
  const magnusShiftX = spinX * desiredSpeedZ * 0.08 * 0.5 * t * t;
  const magnusShiftY = spinY * desiredSpeedZ * 0.045 * 0.5 * t * t;

  const vx = (targetX - x - magnusShiftX) / t;
  const vy = (targetY - y - magnusShiftY + 0.5 * GRAVITY * t * t) / t;

  let dir: 'left' | 'center' | 'right' | 'down-left' = 'center';
  if (effectActive) {
    dir = 'down-left';
  } else if (clampedAimX < -0.25) {
    dir = 'left';
  } else if (clampedAimX > 0.25) {
    dir = 'right';
  }

  const label = `${SHOT_QUALITY_META[resolvedQuality].short} · ${sideLabel}${effectActive ? ' · Efecto' : ''}`;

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
 * Predice dónde botará la pelota la próxima vez para el doble aro verde en el piso y la IA.
 */
export function predictNextBounce(ball: BallState, ruleSet: RuleSet): BouncePrediction | null {
  if (speedToKmh(ball.vx, ball.vy, ball.vz) < 4) return null;

  const sim: BallState = { ...ball };
  const dt = 1 / 60;
  const maxSteps = 210; // hasta 3.5 s

  for (let step = 1; step <= maxSteps; step++) {
    const subDt = dt / 2;
    for (let s = 0; s < 2; s++) {
      const magnusX = sim.spinX * Math.abs(sim.vz) * 0.08;
      const magnusY = sim.spinY * Math.abs(sim.vz) * 0.045;
      sim.vx += (magnusX - sim.vx * AIR_DRAG) * subDt;
      sim.vy += (-GRAVITY + magnusY - sim.vy * AIR_DRAG * 0.5) * subDt;
      sim.vz += -sim.vz * AIR_DRAG * subDt;

      sim.x += sim.vx * subDt;
      sim.y += sim.vy * subDt;
      sim.z += sim.vz * subDt;

      if (sim.z <= BALL_RADIUS && sim.vz < 0) {
        sim.z = BALL_RADIUS;
        if (sim.x > COURT_WIDTH + BALL_RADIUS || sim.y < CHAPA_HEIGHT || sim.y > WALL_HEIGHT) {
          return { x: clamp(sim.x, 0.2, 13), z: 0.4, time: step * dt, valid: false, kind: 'out' };
        }
        sim.vz = -sim.vz * FRONTIS_RESTITUTION;
        sim.vx += sim.spinX * 0.42;
        sim.vy = sim.spinY < 0 ? sim.vy * 0.84 - Math.abs(sim.spinY) * 0.16 : sim.vy * 0.94;
        sim.hitFrontis = true;
        sim.bouncesAfterFrontis = 0;
      }

      if (sim.x <= BALL_RADIUS && sim.vx < 0) {
        sim.x = BALL_RADIUS;
        sim.vx = -sim.vx * SIDE_WALL_RESTITUTION;
      }

      if (sim.z >= COURT_LENGTH - BALL_RADIUS && sim.vz > 0) {
        sim.z = COURT_LENGTH - BALL_RADIUS;
        sim.vz = -sim.vz * BACK_WALL_RESTITUTION;
      }

      if (sim.y <= BALL_RADIUS && sim.vy < 0) {
        const bx = clamp(sim.x, 0.15, COURT_WIDTH + 3.5);
        const bz = clamp(sim.z, 0.3, COURT_LENGTH - 0.3);
        if (!sim.hitFrontis || sim.x > COURT_WIDTH + 0.08) {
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
