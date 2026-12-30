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
  WALL_HEIGHT,
} from './constants.js';
import type {
  BallState,
  BouncePrediction,
  PointReason,
  RuleSet,
  ShotType,
  SfxEvent,
} from './types.js';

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
}): ComputedShot {
  const { x, y, z, shotType, aimX, aimY, effectActive, isServe, ruleSet, speedScale = 1 } = params;

  // Permitir apuntar con precisión al frontis o ligeramente a la pared izquierda (dos paredes)
  const clampedAimX = clamp(aimX, -1, 1);
  const clampedAimY = clamp(aimY, -1, 1);

  if (isServe) {
    // Saque reglamentario calibrado: siempre cae cómodo entre Cuadro 3 (10.5m) y Cuadro 5 (17.5m)
    const targetX = clamp(4.8 + clampedAimX * 3.1, 1.3, 8.7);
    const targetY =
      shotType === 'alta'
        ? clamp(5.1 + clampedAimY * 0.7, 4.4, 5.9)
        : clamp(4.15 + clampedAimY * 0.5, 3.6, 4.7);
    const baseSpeedZ =
      ruleSet === 'olimpico'
        ? shotType === 'alta'
          ? 24.5
          : 27.2
        : shotType === 'alta'
          ? 26.5
          : 28.5;
    const desiredSpeedZ = (baseSpeedZ + (effectActive ? -1.2 : 0)) * speedScale;
    const vz = -desiredSpeedZ;
    const distZ = Math.max(2.0, z - BALL_RADIUS);
    const t = distZ / desiredSpeedZ;
    const vx = (targetX - x) / t;
    const vy = (targetY - y + 0.5 * GRAVITY * t * t) / t;
    return {
      vx,
      vy,
      vz,
      spinX: effectActive ? (clampedAimX <= 0 ? -2.2 : 2.2) : 0,
      spinY: effectActive ? -2.4 : 0,
      label: effectActive ? 'Saque · Efecto +' : shotType === 'alta' ? 'Saque alto' : 'Saque',
      dir: effectActive ? 'down-left' : clampedAimX < -0.25 ? 'left' : clampedAimX > 0.25 ? 'right' : 'center',
      targetX,
      targetY,
    };
  }

  // Golpes durante el rally
  const targetX = clamp(5.0 + clampedAimX * 4.4, 0.55, 9.35);
  let targetY: number;
  let desiredSpeedZ: number;
  let spinX = 0;
  let spinY = 0;

  if (shotType === 'rasante') {
    // Golpe 1: rápido, bajo y agresivo (1.5m - 3.6m en frontis)
    targetY = clamp(2.4 + clampedAimY * 1.15, 1.32, 3.85);
    desiredSpeedZ = (27.5 + (z > 18 ? 3.5 : 0) + (effectActive ? -1.8 : 0)) * speedScale;
    if (effectActive) {
      spinY = -5.4; // Bote bajo / cortado
      spinX = clampedAimX < -0.15 ? -3.6 : clampedAimX > 0.15 ? 2.8 : -2.6;
    } else {
      spinY = 0.8;
    }
  } else {
    // Golpe 2: Alta / Globo defensivo u ofensivo al rebote (4.6m - 8.2m en frontis)
    targetY = clamp(5.8 + clampedAimY * 1.85, 4.4, 8.4);
    desiredSpeedZ = (22.5 + (z > 20 ? 3.0 : 0) + (effectActive ? -1.6 : 0)) * speedScale;
    if (effectActive) {
      spinY = -6.0; // Alta con bote bajo ("Alta · ↙ Bote bajo")
      spinX = clampedAimX < 0 ? -3.2 : 2.2;
    } else {
      spinY = -0.5;
    }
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

  const baseName = shotType === 'rasante' ? 'Rasante' : 'Alta';
  const label = effectActive ? `${baseName} · Bote bajo` : baseName;

  return { vx, vy, vz, spinX, spinY, label, dir, targetX, targetY };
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
