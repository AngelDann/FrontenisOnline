import {
  getBallPhysics,
  resolveBallType,
  type BallPhysicsProfile,
  type BallType,
  type SurfaceMaterialProfile,
} from './balls.js';
import {
  AIR_DENSITY,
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
 * Determina el lado obligatorio del golpe según la posición relativa de la pelota
 * respecto a la orientación actual del jugador.
 * - Pelota a la derecha (> +centerTolerance): Derecha ('forehand')
 * - Pelota a la izquierda (< -centerTolerance): Revés ('backhand')
 * - Centro (±centerTolerance): cualquiera ('either')
 */
export function getRequiredSwingSide(
  ballX: number,
  playerX: number,
  centerTolerance = SWING_SIDE_CENTER_TOLERANCE,
  facingX = 0,
  facingZ = -1,
  ballZ = 0,
  playerZ = 0,
): SwingSide | 'either' {
  const fLen = Math.hypot(facingX, facingZ);
  let rightX = 1;
  let rightZ = 0;
  if (fLen > 1e-4) {
    const nx = facingX / fLen;
    const nz = facingZ / fLen;
    // En postura normal hacia el frontis (solo inclinación leve por strafe ≤ ~25°), mantener eje horizontal puro
    if (nz > -0.85) {
      rightX = -nz;
      rightZ = nx;
    }
  }
  const relRight = (ballX - playerX) * rightX + (ballZ - playerZ) * rightZ;
  if (relRight > centerTolerance) return 'forehand';
  if (relRight < -centerTolerance) return 'backhand';
  return 'either';
}

/**
 * Devuelve el lado natural (sin zona neutral central) respecto a la orientación del jugador.
 */
export function getPreferredSwingSide(
  ballX: number,
  playerX: number,
  facingX = 0,
  facingZ = -1,
  ballZ = 0,
  playerZ = 0,
): SwingSide {
  return getRequiredSwingSide(ballX, playerX, 0, facingX, facingZ, ballZ, playerZ) === 'backhand'
    ? 'backhand'
    : 'forehand';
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
    spinZ: 0,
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
 * Integración aerodinámica 3D por sub-paso:
 * - Gravedad universal (g = 9.81 m/s²)
 * - Arrastre cuadrático isótropo en régimen subcrítico de esfera lisa
 * - Fuerza Magnus 3D real mediante producto vectorial ω × v
 * - Decaimiento gradual de giro en los 3 ejes
 *
 * Convención de ejes de giro en BallState (rad/s):
 *   ω_x = -ball.spinY  (spinY > 0 topspin/liftada; spinY < 0 cortada/backspin)
 *   ω_y =  ball.spinX  (spinX > 0 efecto derecha; spinX < 0 efecto revés)
 *   ω_z =  ball.spinZ  (roll lateral sobre el pavimento)
 */
function integrateBallAeroSubstep(
  ball: BallState,
  bp: BallPhysicsProfile,
  subDt: number,
): void {
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  const dragCoeff = bp.airDragLinear + bp.airDragQuadratic * speed;

  const wx = -ball.spinY;
  const wy = ball.spinX;
  const wz = ball.spinZ;
  const wMag = Math.hypot(wx, wy, wz);

  let magX = 0;
  let magY = 0;
  let magZ = 0;
  if (speed > 0.3 && wMag > 0.1) {
    const cx = wy * ball.vz - wz * ball.vy;
    const cy = wz * ball.vx - wx * ball.vz;
    const cz = wx * ball.vy - wy * ball.vx;
    const cMag = Math.hypot(cx, cy, cz);
    if (cMag > 1e-5) {
      const spinRatio = Math.min(2.0, (bp.radius * wMag) / speed);
      const cl = ((bp.magnusClMax * spinRatio) / (bp.magnusS0 + spinRatio)) * bp.magnusMult;
      const area = Math.PI * bp.radius * bp.radius;
      const magAccel = (0.5 * AIR_DENSITY * cl * area * speed * speed) / bp.massKg;
      const invC = magAccel / cMag;
      magX = cx * invC;
      magY = cy * invC;
      magZ = cz * invC;
    }
  }

  ball.vx += (magX - ball.vx * dragCoeff) * subDt;
  ball.vy += (-bp.gravity + magY - ball.vy * dragCoeff) * subDt;
  ball.vz += (magZ - ball.vz * dragCoeff) * subDt;

  ball.x += ball.vx * subDt;
  ball.y += ball.vy * subDt;
  ball.z += ball.vz * subDt;

  const spinDecayFactor = Math.exp(-bp.spinAirDecay * speed * subDt);
  ball.spinX *= spinDecayFactor;
  ball.spinY *= spinDecayFactor;
  ball.spinZ *= spinDecayFactor;
}

/**
 * Rebote 3D unificado de cuerpo rígido con caucho hueco (modelo Rod Cross / Garwin):
 * - COR normal dependiente de la velocidad de impacto (histéresis viscoelástica)
 * - Transición agarre (grip) con restitución tangencial e_t vs deslizamiento (Coulomb μ)
 * - Acoplamiento completo traslación <-> rotación en los 3 ejes usando α = I / (m·R²)
 */
function resolvePlaneBounce3D(
  ball: BallState,
  nx: number,
  ny: number,
  nz: number,
  bp: BallPhysicsProfile,
  surf: SurfaceMaterialProfile,
): void {
  const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  if (vn >= 0) return;

  const r = bp.radius;
  const vin = -vn;
  const en = Math.max(surf.emin, surf.e0 - surf.ev * vin);
  const jn = (1 + en) * vin;

  const rcx = -r * nx;
  const rcy = -r * ny;
  const rcz = -r * nz;

  const wx = -ball.spinY;
  const wy = ball.spinX;
  const wz = ball.spinZ;

  // Velocidad del punto de contacto: v_c = v + ω × r_c
  const vcx = ball.vx + (wy * rcz - wz * rcy);
  const vcy = ball.vy + (wz * rcx - wx * rcz);
  const vcz = ball.vz + (wx * rcy - wy * rcx);

  const vcn = vcx * nx + vcy * ny + vcz * nz;
  const vtx = vcx - vcn * nx;
  const vty = vcy - vcn * ny;
  const vtz = vcz - vcn * nz;
  const vtMag = Math.hypot(vtx, vty, vtz);

  const kGrip = (bp.inertiaAlpha / (1 + bp.inertiaAlpha)) * (1 + surf.et);
  const jtGripMag = kGrip * vtMag;
  const jtMaxSlide = surf.mu * jn;

  let jtx = 0;
  let jty = 0;
  let jtz = 0;
  if (vtMag > 1e-6) {
    if (jtGripMag <= jtMaxSlide) {
      jtx = -kGrip * vtx;
      jty = -kGrip * vty;
      jtz = -kGrip * vtz;
    } else {
      const s = -jtMaxSlide / vtMag;
      jtx = s * vtx;
      jty = s * vty;
      jtz = s * vtz;
    }
  }

  const jx = jtx + jn * nx;
  const jy = jty + jn * ny;
  const jz = jtz + jn * nz;

  ball.vx += jx;
  ball.vy += jy;
  ball.vz += jz;

  const invAlphaR2 = 1 / (bp.inertiaAlpha * r * r);
  const dwx = (rcy * jz - rcz * jy) * invAlphaR2;
  const dwy = (rcz * jx - rcx * jz) * invAlphaR2;
  const dwz = (rcx * jy - rcy * jx) * invAlphaR2;

  const newWx = wx + dwx;
  const newWy = wy + dwy;
  const newWz = wz + dwz;

  ball.spinX = newWy;
  ball.spinY = -newWx;
  ball.spinZ = newWz;
}

/**
 * Integra la física 3D real de la pelota (gravedad universal, arrastre cuadrático,
 * Magnus vectorial ω × v y rebotes Rod Cross contra concreto y pavimento),
 * adaptado al perfil material de la pelota seleccionada (Olímpica, Preolímpica o Bicolor).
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
    integrateBallAeroSubstep(ball, bp, subDt);

    // Colisión con FRONTIS (z <= r, concreto)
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

      // Rebote 3D Rod Cross en frontis de concreto (fricción μ + COR dependiente de velocidad + giro)
      const impactSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      resolvePlaneBounce3D(ball, 0, 0, 1, bp, bp.concrete);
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

    // Colisión con PARED IZQUIERDA (x <= r, concreto)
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
      resolvePlaneBounce3D(ball, 1, 0, 0, bp, bp.concrete);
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

    // Colisión con REBOTE TRASERO (z >= COURT_LENGTH - r, concreto)
    if (ball.z >= COURT_LENGTH - r && ball.vz > 0) {
      if (ball.y > WALL_HEIGHT) {
        return {
          fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_arriba',
          pasa: false,
          events,
        };
      }
      ball.z = COURT_LENGTH - r;
      const backImpactSpeed = Math.abs(ball.vz);
      const backSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      resolvePlaneBounce3D(ball, 0, 0, -1, bp, bp.concrete);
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
      if (!ball.hitFrontis) {
        return { fault: 'no_llego', pasa: false, events };
      }
    }

    // Si se sale demasiado a la contracancha y cae o sigue de largo
    if (ball.x > COURT_WIDTH + 6.5) {
      return {
        fault: ball.hitFrontis && ball.bouncesAfterFrontis >= 1 ? 'salio_tras_bote' : 'fuera_contracancha',
        pasa: false,
        events,
      };
    }

    // Colisión con PISO (y <= r, pavimento/asfalto)
    if (ball.y <= r && ball.vy < 0) {
      ball.y = r;

      if (!ball.hitFrontis) {
        events.push({ kind: 'bounce', intensity: 0.7, x: ball.x, y: 0, z: ball.z, ballType: resolvedBallType });
        return { fault: 'no_llego', pasa: false, events };
      }

      // Si ya dio un primer bote válido en cancha, un segundo bote (incluso en contracancha) es doble bote
      // Aun así resolvemos el rebote Rod Cross para que los botes siguientes sigan naturales en el follow-through
      if (ball.bouncesAfterFrontis >= 1) {
        ball.bouncesAfterFrontis += 1;
        const bounceImpactVy = Math.abs(ball.vy);
        resolvePlaneBounce3D(ball, 0, 1, 0, bp, bp.asphalt);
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

      // Rebote 3D Rod Cross en pavimento/asfalto (continuo, sin escalones artificiales)
      const bounceImpactVy = Math.abs(ball.vy);
      const bounceSpeedKmh = speedToKmh(ball.vx, ball.vy, ball.vz);
      resolvePlaneBounce3D(ball, 0, 1, 0, bp, bp.asphalt);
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
 * del aire, la gravedad y el efecto Magnus 3D para que la pelota impacte el punto objetivo en el frontis.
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
  spinZ?: number;
  bp: BallPhysicsProfile;
}): { vx: number; vy: number; vz: number } {
  const { x, y, z, targetX, targetY, launchSpeedZ, spinX, spinY, spinZ = 0, bp } = params;
  const r = bp.radius;
  const vz = -launchSpeedZ;
  const distZ = Math.max(2.0, z - r);

  // Estimación analítica inicial con tiempo inflado por el arrastre
  const avgDrag = bp.airDragLinear + bp.airDragQuadratic * launchSpeedZ * 0.72;
  const estT = (distZ / launchSpeedZ) * (1 + 0.5 * avgDrag * (distZ / launchSpeedZ));
  let vx = (targetX - x) / Math.max(0.08, estT);
  let vy = (targetY - y + 0.5 * bp.gravity * estT * estT) / Math.max(0.08, estT);

  const subDt = 1 / 120;
  for (let iter = 0; iter < 6; iter++) {
    const sim = createInitialBall(x, y, z);
    sim.vx = vx;
    sim.vy = vy;
    sim.vz = vz;
    sim.spinX = spinX;
    sim.spinY = spinY;
    sim.spinZ = spinZ;
    let t = 0;

    for (let step = 0; step < 360; step++) {
      integrateBallAeroSubstep(sim, bp, subDt);
      t += subDt;
      if (sim.z <= r || sim.vz >= -0.4) break;
    }

    const safeT = Math.max(0.1, t);
    const errX = targetX - sim.x;
    const errY = targetY - sim.y;
    vx += (errX / safeT) * 1.05;
    vy += (errY / safeT) * 1.05;
    // Mantener ángulos de lanzamiento físicamente realistas
    vy = clamp(vy, -4.0, 26.0);
    vx = clamp(vx, -28.0, 28.0);
    if (Math.abs(errX) < 0.02 && Math.abs(errY) < 0.02) break;
  }

  return { vx, vy, vz };
}

/**
 * Resuelve la velocidad inicial (vx, vy, vz) hacia un punto en la PARED IZQUIERDA (x = r, y = targetY, z = targetZ)
 * compensando el arrastre cuadrático, la gravedad y el efecto Magnus 3D para tiros de "dos paredes".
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
  spinZ?: number;
  bp: BallPhysicsProfile;
}): { vx: number; vy: number; vz: number } {
  const { x, y, z, targetY, targetZ, launchSpeedXZ, spinX, spinY, spinZ = 0, bp } = params;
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
  for (let iter = 0; iter < 6; iter++) {
    const sim = createInitialBall(x, y, z);
    sim.vx = vx;
    sim.vy = vy;
    sim.vz = vz;
    sim.spinX = spinX;
    sim.spinY = spinY;
    sim.spinZ = spinZ;
    let t = 0;

    for (let step = 0; step < 360; step++) {
      integrateBallAeroSubstep(sim, bp, subDt);
      t += subDt;
      if (sim.x <= r || sim.z <= r || sim.vx >= -0.25) break;
    }

    const safeT = Math.max(0.08, t);
    const errZ = targetZ - sim.z;
    const errY = targetY - sim.y;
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
    if (Math.abs(errZ) < 0.03 && Math.abs(errY) < 0.02) break;
  }

  return { vx, vy, vz };
}

/**
 * Estima en qué coordenada X del frontis (z = 0) impactará un tiro a la pared izquierda
 * lanzado desde (playerX, playerZ) hacia (0, wallZ) usando el modelo Rod Cross en concreto.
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
  const dist = Math.hypot(dx, dz);
  const nomSpeed = 36.0;
  const probe = createInitialBall(bp.radius, 2.0, wallZ);
  probe.vx = -(dx / dist) * nomSpeed;
  probe.vy = 0;
  probe.vz = -(dz / dist) * nomSpeed;
  resolvePlaneBounce3D(probe, 1, 0, 0, bp, bp.concrete);
  const ratio = probe.vx / Math.max(0.5, Math.abs(probe.vz));
  return ratio * Math.max(0.1, wallZ);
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
  spinZ: number;
  label: string;
  dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right';
  targetX: number;
  targetY: number;
  quality: ShotQuality;
  swingSide: SwingSide;
}

function computeFreeDirectionVelocity(
  aimDirX: number | undefined,
  aimDirY: number | undefined,
  aimDirZ: number | undefined,
  launchSpeed: number,
): { vx: number; vy: number; vz: number; ndx: number; ndy: number; ndz: number } | null {
  if (aimDirX === undefined || aimDirY === undefined || aimDirZ === undefined) return null;
  const len = Math.hypot(aimDirX, aimDirY, aimDirZ);
  if (!Number.isFinite(len) || len < 1e-4) return null;
  const ndx = aimDirX / len;
  const ndy = aimDirY / len;
  const ndz = aimDirZ / len;
  return {
    vx: ndx * launchSpeed,
    vy: ndy * launchSpeed,
    vz: ndz * launchSpeed,
    ndx,
    ndy,
    ndz,
  };
}

/**
 * Calcula la velocidad balística inicial (compensada por arrastre cuadrático) para impactar el frontis,
 * la pared izquierda o una dirección 3D libre.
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
  aimDirX?: number;
  aimDirY?: number;
  aimDirZ?: number;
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
    aimDirX,
    aimDirY,
    aimDirZ,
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

    // Saque recalibrado para gravedad real (9.81 m/s²), arrastre cuadrático puro y concreto:
    // - Baja (0.08): falta_saque (<10.5m)
    // - Media (0.62) y Óptima (0.78): botan válidos entre Cuadro 3 y Cuadro 5 para las 3 pelotas
    // - Sobrepotencia (0.98): rebasan Cuadro 5 (pasa en Olímpico)
    const targetX = clamp(5.0 + clampedAimX * 3.8, 0.9, 9.1);
    const baseTargetY =
      shotType === 'alta'
        ? clamp(3.85 + clampedAimY * 0.55, 3.2, 4.8)
        : clamp(3.45 + clampedAimY * 0.45, 2.8, 4.2);

    let speedOffset: number;
    let yOffset: number;
    if (power < 0.25) {
      const t = power / 0.25;
      speedOffset = -11.5 + t * 5.0;
      yOffset = -1.2 + t * 0.65;
    } else if (power < 0.62) {
      const t = (power - 0.25) / (0.62 - 0.25);
      speedOffset = -6.5 + t * 6.5;
      yOffset = -0.55 + t * 0.55;
    } else if (power <= 0.88) {
      const t = (power - 0.62) / (0.88 - 0.62);
      speedOffset = t * 4.0;
      yOffset = -t * 0.45;
    } else {
      const t = (power - 0.88) / (1.0 - 0.88);
      speedOffset = 4.0 + t * 11.5;
      yOffset = -0.45 + t * 1.45;
    }

    const targetY = clamp(baseTargetY + yOffset, 1.85, 6.4);
    const baseSpeedZ =
      ruleSet === 'olimpico'
        ? shotType === 'alta'
          ? 28.0
          : 30.5
        : shotType === 'alta'
          ? 31.5
          : 34.0;

    const sideSpeedMod = swingSide === 'forehand' ? 1.02 : 0.99;
    const isNeutralCalibrated = rawPower === undefined;
    const launchSpeedZ =
      Math.max(
        14.0,
        (baseSpeedZ + speedOffset + (effectActive ? -1.0 : 0)) *
          (isNeutralCalibrated ? 1.0 : sideSpeedMod),
      ) *
      speedScale *
      bp.serveSpeedMult;

    const spinX =
      (effectActive
        ? swingSide === 'backhand'
          ? -175
          : 175
        : swingSide === 'backhand' && !isNeutralCalibrated
          ? -45
          : 0) * bp.spinGenerationMult;
    const spinY =
      (effectActive
        ? -210
        : swingSide === 'forehand' && !isNeutralCalibrated
          ? 45
          : 0) * bp.spinGenerationMult;
    const spinZ =
      (effectActive ? (swingSide === 'backhand' ? 120 : -120) : 0) * bp.spinGenerationMult;

    const freeVel =
      aimWall === 'free'
        ? computeFreeDirectionVelocity(aimDirX, aimDirY, aimDirZ, launchSpeedZ)
        : null;
    const { vx, vy, vz } =
      freeVel ??
      solveDragCompensatedVelocity({
        x,
        y,
        z,
        targetX,
        targetY,
        launchSpeedZ,
        spinX,
        spinY,
        spinZ,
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

    const serveDirX = freeVel ? freeVel.ndx : clampedAimX;
    return {
      vx,
      vy,
      vz,
      spinX,
      spinY,
      spinZ,
      label,
      dir: effectActive
        ? swingSide === 'backhand'
          ? 'down-left'
          : 'down-right'
        : serveDirX < -0.25
          ? 'left'
          : serveDirX > 0.25
            ? 'right'
            : 'center',
      targetX: freeVel ? x + freeVel.ndx * 12 : targetX,
      targetY: freeVel ? Math.max(0, y + freeVel.ndy * 12) : targetY,
      quality: resolvedQuality,
      swingSide,
    };
  }

  // Golpes durante el rally: combinan dirección exacta + barra de carga + calidad + lado
  const aimPt = aimToFrontisPoint(clampedAimX, clampedAimY);

  // Salvada lanzándose al suelo: golpe débil, trayectoria defensiva segura sobre la chapa
  if (isDiveSave) {
    const diveTargetX = clamp(aimPt.x, FRONTIS_AIM_MIN_X + 0.35, FRONTIS_AIM_MAX_X - 0.35);
    const diveTargetY = clamp(Math.max(aimPt.y, 2.7), 2.4, 4.6);
    const depthBoost = clamp((z - 14) * 0.45, 0, 10.5);
    const launchSpeedZ = clamp(
      ((26.0 + depthBoost) * DIVE_POWER_MULT * speedScale + Math.max(0, (z - 18) * 0.4)) *
        Math.max(0.92, bp.shotSpeedMult),
      14.0,
      DIVE_MAX_LAUNCH_SPEED_Z,
    );
    const spinX = (swingSide === 'backhand' ? -25 : 25) * bp.spinGenerationMult;
    const spinY = 25 * bp.spinGenerationMult;
    const spinZ = 0;

    const freeVel =
      aimWall === 'free'
        ? computeFreeDirectionVelocity(aimDirX, aimDirY, aimDirZ, launchSpeedZ)
        : null;
    const { vx, vy, vz } =
      freeVel ??
      solveDragCompensatedVelocity({
        x,
        y: Math.max(0.45, y),
        z,
        targetX: diveTargetX,
        targetY: diveTargetY,
        launchSpeedZ,
        spinX,
        spinY,
        spinZ,
        bp,
      });

    const diveDirX = freeVel ? freeVel.ndx : clampedAimX;
    const dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right' =
      diveDirX < -0.25 ? 'left' : diveDirX > 0.25 ? 'right' : 'center';

    return {
      vx,
      vy,
      vz,
      spinX,
      spinY,
      spinZ,
      label: `¡Salvada! · ${sideLabel}`,
      dir,
      targetX: freeVel ? x + freeVel.ndx * 10 : diveTargetX,
      targetY: freeVel ? Math.max(0, y + freeVel.ndy * 10) : diveTargetY,
      quality: 'malo',
      swingSide,
    };
  }

  const resolvedQuality: ShotQuality = quality ?? 'bueno';
  const power = clamp(shotPower ?? 0.62, 0, 1);
  const isDropTouch = !isJumpSmash && shotPower !== undefined && power < 0.3;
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
    remate: { qSpeed: 1.26, yBias: -0.55, spinMult: 1.28, drift: 0 },
    perfecto: { qSpeed: 1.14, yBias: 0, spinMult: 1.18, drift: 0 },
    bueno: { qSpeed: 1.02, yBias: 0, spinMult: 1.0, drift: 0 },
    regular: { qSpeed: 0.87, yBias: 0.55, spinMult: 0.72, drift: 0.25 },
    malo: { qSpeed: 0.74, yBias: 1.3, spinMult: 0.45, drift: 0.55 },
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
  let spinZ = 0;

  if (shotType === 'rasante' || isCleanJumpSmash) {
    targetY = clamp(
      aimPt.y + qc.yBias + (isCleanJumpSmash ? -0.25 : 0),
      isCleanJumpSmash ? 1.24 : 1.28,
      isCleanJumpSmash ? 2.45 : resolvedQuality === 'remate' ? 2.75 : 8.5,
    );
    const heightSpeedMod =
      aimWall === 'free'
        ? 1.0
        : targetY > 5.0
          ? clamp(1.0 - (targetY - 5.0) * 0.04, 0.82, 1.0)
          : 1.0;
    const depthBoost = clamp((z - 14) * 0.48, 0, 11.5);
    launchSpeedZ =
      (31.0 + depthBoost + (effectActive ? -1.8 : 0)) *
      heightSpeedMod *
      powerMod *
      jumpSmashBoost *
      qc.qSpeed *
      sideSpeed *
      speedScale;

    if (effectActive) {
      // Cortada / Dejada cortada: backspin agresivo + giro lateral simétrico + alabeo (roll)
      spinY = (isCleanJumpSmash ? -340 : isDropTouch ? -310 : -290) * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -195 : 195) * qc.spinMult;
      spinZ = (swingSide === 'backhand' ? 145 : -145) * qc.spinMult;
    } else if (isCleanJumpSmash) {
      // Remate liftado: cae en arco y acelera tras tocar el pavimento
      spinY = 240 * qc.spinMult;
      spinX = 0;
      spinZ = 0;
    } else if (isDropTouch) {
      // Dejada suave: ligero backspin para frenar cerca del cuadro 2
      spinY = -120 * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -45 : 45) * qc.spinMult;
      spinZ = (swingSide === 'backhand' ? 35 : -35) * qc.spinMult;
    } else {
      // Plana / Liftada (Topspin): progresa con la barra de carga
      spinY =
        (swingSide === 'forehand' ? 110 + power * 130 : 60 + power * 100) * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -35 : 20) * qc.spinMult;
      spinZ = 0;
    }
  } else {
    targetY = clamp(Math.max(aimPt.y, 4.7) + qc.yBias * 0.4, 4.5, FRONTIS_AIM_MAX_Y);
    const depthBoost = clamp((z - 16) * 0.36, 0, 8.0);
    launchSpeedZ =
      (23.5 + depthBoost + (effectActive ? -1.4 : 0)) *
      powerMod *
      jumpSmashBoost *
      qc.qSpeed *
      sideSpeed *
      speedScale;

    if (effectActive) {
      // Globo cortado: cae más vertical tras morder la parte alta del frontis
      spinY = -240 * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -165 : 165) * qc.spinMult;
      spinZ = (swingSide === 'backhand' ? 115 : -115) * qc.spinMult;
    } else {
      // Globo defensivo: leve topspin/plano para conservar un bote vivo y profundo
      spinY = 35 * qc.spinMult;
      spinX = (swingSide === 'backhand' ? -30 : 0) * qc.spinMult;
      spinZ = 0;
    }
  }

  // Modificador de Control del personaje + perfil de giro de la pelota (Bicolor brilla con efectos)
  spinX *= spinScale * bp.spinGenerationMult;
  spinY *= spinScale * bp.spinGenerationMult;
  spinZ *= spinScale * bp.spinGenerationMult;

  launchSpeedZ = clamp(
    launchSpeedZ * bp.shotSpeedMult,
    14.0,
    isCleanJumpSmash ? bp.maxSmashSpeed : bp.maxLaunchSpeed,
  );

  // Tiro libre en la dirección 3D exacta a la que apunta el jugador (cámara libre)
  if (aimWall === 'free') {
    const freeVel = computeFreeDirectionVelocity(aimDirX, aimDirY, aimDirZ, launchSpeedZ);
    if (freeVel) {
      let dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right' = 'center';
      if (effectActive) {
        dir = swingSide === 'backhand' ? 'down-left' : 'down-right';
      } else if (freeVel.ndx < -0.25) {
        dir = 'left';
      } else if (freeVel.ndx > 0.25) {
        dir = 'right';
      }

      const touchTag = isDropTouch ? 'Dejada · ' : '';
      const qualityTag = isCleanJumpSmash
        ? 'Remate Aéreo'
        : isJumpSmash
          ? `Aéreo · ${SHOT_QUALITY_META[resolvedQuality].short}`
          : SHOT_QUALITY_META[resolvedQuality].short;
      const spinTag = effectActive ? ' · Efecto' : '';
      const label = `Libre · ${touchTag}${qualityTag} · ${sideLabel}${spinTag}`;

      return {
        vx: freeVel.vx,
        vy: freeVel.vy,
        vz: freeVel.vz,
        spinX,
        spinY,
        spinZ,
        label,
        dir,
        targetX: x + freeVel.ndx * 12,
        targetY: Math.max(0, y + freeVel.ndy * 12),
        quality: resolvedQuality,
        swingSide,
      };
    }
  }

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
      16.0,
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
      spinZ,
      bp,
    });

    const touchTag = isDropTouch ? 'Dejada · ' : '';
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
      spinZ,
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
    spinZ,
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

  const touchTag = isDropTouch ? 'Dejada · ' : '';
  const qualityTag = isCleanJumpSmash
    ? 'Remate Aéreo'
    : isJumpSmash
      ? `Aéreo · ${SHOT_QUALITY_META[resolvedQuality].short}`
      : SHOT_QUALITY_META[resolvedQuality].short;
  const spinTag = effectActive
    ? ' · Efecto'
    : !isJumpSmash && shotType === 'rasante' && !isDropTouch && power >= 0.72
      ? ' · Liftada'
      : '';
  const label = `${touchTag}${qualityTag} · ${sideLabel}${spinTag}`;

  return {
    vx,
    vy,
    vz,
    spinX,
    spinY,
    spinZ,
    label,
    dir,
    targetX,
    targetY,
    quality: resolvedQuality,
    swingSide,
  };
}

/**
 * Predice dónde botará la pelota la próxima vez usando exactamente el mismo integrador 3D y rebotes Rod Cross.
 */
export function predictNextBounce(
  ball: BallState,
  ruleSet: RuleSet,
  ballType?: BallType,
): BouncePrediction | null {
  if (speedToKmh(ball.vx, ball.vy, ball.vz) < 4) return null;

  const bp = getBallPhysics(ballType);
  const r = bp.radius;
  const sim: BallState = { ...ball, spinZ: ball.spinZ ?? 0 };
  const dt = 1 / 60;
  const maxSteps = 280; // hasta ~4.7 s para cancha de 11 cuadros (40 m)

  for (let step = 1; step <= maxSteps; step++) {
    const subDt = dt / 2;
    for (let s = 0; s < 2; s++) {
      integrateBallAeroSubstep(sim, bp, subDt);

      if (sim.z <= r && sim.vz < 0) {
        sim.z = r;
        if (sim.x > COURT_WIDTH + r || sim.y < CHAPA_HEIGHT || sim.y > WALL_HEIGHT) {
          return { x: clamp(sim.x, 0.2, 13), z: 0.4, time: step * dt, valid: false, kind: 'out' };
        }
        resolvePlaneBounce3D(sim, 0, 0, 1, bp, bp.concrete);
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
        resolvePlaneBounce3D(sim, 1, 0, 0, bp, bp.concrete);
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
        resolvePlaneBounce3D(sim, 0, 0, -1, bp, bp.concrete);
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
