import * as THREE from 'three';
import type { CharacterRig } from './CharacterModels';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Claves escalares de una pose completa del rig articulado.
 * Mantener sincronizado con Pose en CharacterAnimator.ts.
 */
export const POSE_KEYS = [
  'bodyX',
  'bodyY',
  'bodyZ',
  'bodyRotX',
  'bodyRotY',
  'bodyRotZ',
  'uRotX',
  'uRotY',
  'uRotZ',
  'hRotX',
  'hRotY',
  'hRotZ',
  'rShX',
  'rShY',
  'rShZ',
  'rElX',
  'rElY',
  'rElZ',
  'rWrX',
  'rWrY',
  'rWrZ',
  'lShX',
  'lShY',
  'lShZ',
  'lElX',
  'lElY',
  'lElZ',
  'lWrX',
  'lWrY',
  'lWrZ',
  'rHipX',
  'rHipY',
  'rHipZ',
  'rKneeX',
  'rAnkX',
  'lHipX',
  'lHipY',
  'lHipZ',
  'lKneeX',
  'lAnkX',
  'flapFlare',
] as const;

export type PoseKey = (typeof POSE_KEYS)[number];
export type PoseMap = Partial<Record<PoseKey, number>>;

export const POSE_DEFAULTS: Record<PoseKey, number> = {
  bodyX: 0,
  bodyY: 0,
  bodyZ: 0,
  bodyRotX: 0,
  bodyRotY: 0,
  bodyRotZ: 0,
  uRotX: 0,
  uRotY: 0,
  uRotZ: 0,
  hRotX: 0,
  hRotY: 0,
  hRotZ: 0,
  rShX: 0,
  rShY: 0,
  rShZ: -0.22,
  rElX: 0,
  rElY: 0,
  rElZ: 0.3,
  rWrX: 0,
  rWrY: 0,
  rWrZ: 0.1,
  lShX: 0,
  lShY: 0,
  lShZ: 0.22,
  lElX: 0,
  lElY: 0,
  lElZ: -0.3,
  lWrX: 0,
  lWrY: 0,
  lWrZ: -0.1,
  rHipX: 0,
  rHipY: 0,
  rHipZ: -0.1,
  rKneeX: 0,
  rAnkX: 0,
  lHipX: 0,
  lHipY: 0,
  lHipZ: 0.1,
  lKneeX: 0,
  lAnkX: 0,
  flapFlare: 0,
};

/**
 * 13. INERTIALIZATION ("One move melts into the next")
 * Implementa inercialización críticamente amortiguada por canal (inspirada en Bollo / GDC):
 * al cambiar de animación, captura el salto de posición (x0) y velocidad angular (v0)
 * y lo decae suavemente sin cortes ni pérdida de inercia (continuidad C1/C2).
 */
export class RigInertializer {
  private readonly count = POSE_KEYS.length;
  private readonly current = new Float32Array(this.count);
  private readonly velocity = new Float32Array(this.count);
  private readonly offset = new Float32Array(this.count);
  private readonly offsetVel = new Float32Array(this.count);
  private readonly prevTarget = new Float32Array(this.count);
  private initialized = false;
  private lastStateTag = '';
  private blendHalfLife = 0.1;

  public reset(pose?: PoseMap): void {
    for (let i = 0; i < this.count; i++) {
      const k = POSE_KEYS[i];
      const v = pose?.[k] ?? POSE_DEFAULTS[k];
      this.current[i] = v;
      this.prevTarget[i] = v;
      this.velocity[i] = 0;
      this.offset[i] = 0;
      this.offsetVel[i] = 0;
    }
    this.initialized = true;
    this.lastStateTag = '';
  }

  /**
   * Avanza la inercialización hacia `targetPose`.
   * Cuando `stateTag` cambia, transfiere la discontinuidad y velocidad actual a un offset
   * inercial que se disuelve con un resorte críticamente amortiguado (cero sobreimpulso brusco).
   */
  public evaluate(
    targetPose: PoseMap,
    dt: number,
    stateTag: string,
    transitionDuration = 0.18,
    out: PoseMap = {},
  ): PoseMap {
    const safeDt = clamp(dt, 1 / 240, 0.08);
    if (!this.initialized) {
      this.reset(targetPose);
      this.lastStateTag = stateTag;
      for (let i = 0; i < this.count; i++) {
        out[POSE_KEYS[i]] = this.current[i];
      }
      return out;
    }

    const transitioned = stateTag !== this.lastStateTag;
    if (transitioned) {
      this.lastStateTag = stateTag;
      this.blendHalfLife = clamp(transitionDuration * 0.48, 0.04, 0.22);
    }

    // Frecuencia natural para resorte críticamente amortiguado: ω = ln(2) / halfLife * 2.2
    const omega = 2.4 / Math.max(0.035, this.blendHalfLife);
    const exp = Math.exp(-omega * safeDt);
    // Suavizado fino intra-estado para evitar jitter de red sin perder respuesta
    const trackAlpha = 1 - Math.exp(-26 * safeDt);

    for (let i = 0; i < this.count; i++) {
      const k = POSE_KEYS[i];
      const target = targetPose[k] ?? POSE_DEFAULTS[k];
      const targetVel = (target - this.prevTarget[i]) / safeDt;

      if (transitioned) {
        // Transferir diferencia exacta y continuidad de velocidad al offset inercial
        const prevOut = this.current[i];
        const prevVel = this.velocity[i];
        this.offset[i] = clamp(prevOut - target, -2.6, 2.6);
        this.offsetVel[i] = clamp(prevVel - clamp(targetVel, -14, 14), -18, 18);
      }

      // Solución analítica exacta del resorte críticamente amortiguado hacia 0:
      // x(t) = (x0 + (v0 + ω x0) t) * e^(-ωt)
      const x0 = this.offset[i];
      const v0 = this.offsetVel[i];
      const c1 = x0;
      const c2 = v0 + omega * x0;
      const nextOffset = (c1 + c2 * safeDt) * exp;
      const nextOffsetVel = (c2 - omega * (c1 + c2 * safeDt)) * exp;

      this.offset[i] = Math.abs(nextOffset) < 1e-4 && Math.abs(nextOffsetVel) < 1e-3 ? 0 : nextOffset;
      this.offsetVel[i] = this.offset[i] === 0 ? 0 : nextOffsetVel;

      const desired = target + this.offset[i];
      const prevCur = this.current[i];
      const nextCur = prevCur + (desired - prevCur) * trackAlpha;
      this.velocity[i] = clamp((nextCur - prevCur) / safeDt, -24, 24);
      this.current[i] = nextCur;
      this.prevTarget[i] = target;

      out[k] = nextCur;
    }

    return out;
  }
}

/**
 * 4. OVERLAPPING ACTION ("Feathers and cape arrive late")
 * Resorte 2.º orden para elementos secundarios (coleta de Alba, faldones de Pelotari,
 * inercia tardía de cabeza y muñeca) impulsados por aceleración real y velocidad angular.
 */
interface ScalarSpring {
  pos: number;
  vel: number;
}

function stepSpring(s: ScalarSpring, target: number, stiffness: number, damping: number, dt: number): number {
  const force = (target - s.pos) * stiffness - s.vel * damping;
  s.vel += force * dt;
  s.pos += s.vel * dt;
  return s.pos;
}

export interface SecondaryMotionInput {
  localVelFwd: number;
  localVelRight: number;
  velY: number;
  localAccelFwd: number;
  localAccelRight: number;
  accelY: number;
  yawVel: number;
  torsoTwistVel: number;
  baseFlapFlare: number;
  isDiving: boolean;
}

export class SecondarySpringSystem {
  private readonly ponyX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly ponyY: ScalarSpring = { pos: 0, vel: 0 };
  private readonly ponyZ: ScalarSpring = { pos: 0, vel: 0 };
  private readonly flapR: ScalarSpring = { pos: 0, vel: 0 };
  private readonly flapL: ScalarSpring = { pos: 0, vel: 0 };
  private readonly headLagY: ScalarSpring = { pos: 0, vel: 0 };
  private readonly headLagX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly wristLagX: ScalarSpring = { pos: 0, vel: 0 };

  public reset(): void {
    this.ponyX.pos = this.ponyX.vel = 0;
    this.ponyY.pos = this.ponyY.vel = 0;
    this.ponyZ.pos = this.ponyZ.vel = 0;
    this.flapR.pos = this.flapR.vel = 0;
    this.flapL.pos = this.flapL.vel = 0;
    this.headLagY.pos = this.headLagY.vel = 0;
    this.headLagX.pos = this.headLagX.vel = 0;
    this.wristLagX.pos = this.wristLagX.vel = 0;
  }

  public update(
    rig: CharacterRig,
    input: SecondaryMotionInput,
    dt: number,
  ): { headLagX: number; headLagY: number; wristLagX: number } {
    const safeDt = clamp(dt, 1 / 240, 0.05);

    // Coleta: arrastre aerodinámico por velocidad + latigazo retardado por aceleración y giro de torso
    const speedMag = Math.hypot(input.localVelFwd, input.localVelRight);
    const targetPonyX = clamp(
      0.06 +
        Math.max(0, input.localVelFwd) * 0.042 +
        input.localAccelFwd * 0.014 -
        input.velY * 0.075 -
        input.accelY * 0.012 +
        (input.isDiving ? 0.34 : 0),
      -0.42,
      0.95,
    );
    const targetPonyY = clamp(
      -input.yawVel * 0.12 - input.torsoTwistVel * 0.11 - input.localVelRight * 0.045,
      -0.78,
      0.78,
    );
    const targetPonyZ = clamp(
      -input.localAccelRight * 0.018 - input.localVelRight * 0.032,
      -0.55,
      0.55,
    );

    const px = stepSpring(this.ponyX, targetPonyX, 78, 7.2, safeDt);
    const py = stepSpring(this.ponyY, targetPonyY, 64, 6.4, safeDt);
    const pz = stepSpring(this.ponyZ, targetPonyZ, 70, 6.8, safeDt);

    if (rig.ponytail) {
      rig.ponytail.rotation.set(px, py, pz);
    }

    // Faldones de chaqueta (Pelotari): ondean con retraso ante zancadas, giros y saltos
    const airBillow = Math.max(0, -input.velY) * 0.05 + speedMag * 0.022;
    const turnSplay = clamp(input.yawVel * 0.04 + input.localAccelRight * 0.012, -0.22, 0.22);
    const targetFlapR = clamp(input.baseFlapFlare + airBillow + Math.max(0, turnSplay), -0.06, 0.72);
    const targetFlapL = clamp(input.baseFlapFlare + airBillow + Math.max(0, -turnSplay), -0.06, 0.72);

    const fr = stepSpring(this.flapR, targetFlapR, 88, 8.2, safeDt);
    const fl = stepSpring(this.flapL, targetFlapL, 88, 8.2, safeDt);

    if (rig.rightHipFlap) {
      rig.rightHipFlap.rotation.z = -0.44 - fr;
      rig.rightHipFlap.rotation.x = clamp(input.localVelFwd * 0.025 + input.localAccelFwd * 0.006, -0.18, 0.35);
    }
    if (rig.leftHipFlap) {
      rig.leftHipFlap.rotation.z = 0.44 + fl;
      rig.leftHipFlap.rotation.x = clamp(input.localVelFwd * 0.025 + input.localAccelFwd * 0.006, -0.18, 0.35);
    }

    // Retraso sutil de seguimiento en cabeza y muñeca (follow-through orgánico)
    const hLagY = stepSpring(this.headLagY, clamp(-input.torsoTwistVel * 0.035, -0.18, 0.18), 95, 11.5, safeDt);
    const hLagX = stepSpring(
      this.headLagX,
      clamp(-input.accelY * 0.006 - input.localAccelFwd * 0.004, -0.16, 0.18),
      100,
      12.0,
      safeDt,
    );
    const wLagX = stepSpring(
      this.wristLagX,
      clamp(-input.torsoTwistVel * 0.03, -0.22, 0.22),
      120,
      10.5,
      safeDt,
    );

    return { headLagX: hLagX, headLagY: hLagY, wristLagX: wLagX };
  }
}

/**
 * 15. ACTIVE RAGDOLL ("The body folds around the blow")
 * Capa aditiva física con resortes PD (proporcional-derivativos) que hace que el torso,
 * cabeza y hombros se plieguen físicamente alrededor de impactos (golpes potentes, remates,
 * fallos de lado, choque contra el piso en plancha, aterrizajes bruscos y choques de pared).
 */
export interface RagdollOffsets {
  uRotX: number;
  uRotY: number;
  uRotZ: number;
  hRotX: number;
  hRotY: number;
  hRotZ: number;
  rShX: number;
  rShZ: number;
  lShX: number;
  lShZ: number;
}

export class ActiveRagdollLayer {
  private readonly torsoX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly torsoY: ScalarSpring = { pos: 0, vel: 0 };
  private readonly torsoZ: ScalarSpring = { pos: 0, vel: 0 };
  private readonly headX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly headY: ScalarSpring = { pos: 0, vel: 0 };
  private readonly headZ: ScalarSpring = { pos: 0, vel: 0 };
  private readonly rArmX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly rArmZ: ScalarSpring = { pos: 0, vel: 0 };
  private readonly lArmX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly lArmZ: ScalarSpring = { pos: 0, vel: 0 };

  public reset(): void {
    const all = [
      this.torsoX, this.torsoY, this.torsoZ,
      this.headX, this.headY, this.headZ,
      this.rArmX, this.rArmZ, this.lArmX, this.lArmZ,
    ];
    for (const s of all) {
      s.pos = 0;
      s.vel = 0;
    }
  }

  /**
   * Aplica un impulso de impacto físico (ej. remate, golpe, fallo, aterrizaje o contacto en pared/piso).
   * Los signos siguen el sistema local del rig (+X izq, +Y arriba, +Z frente).
   */
  public applyImpulse(impulse: {
    torsoPitch?: number;
    torsoYaw?: number;
    torsoRoll?: number;
    headPitch?: number;
    headYaw?: number;
    headRoll?: number;
    rArmPitch?: number;
    rArmRoll?: number;
    lArmPitch?: number;
    lArmRoll?: number;
  }): void {
    if (impulse.torsoPitch) this.torsoX.vel += impulse.torsoPitch;
    if (impulse.torsoYaw) this.torsoY.vel += impulse.torsoYaw;
    if (impulse.torsoRoll) this.torsoZ.vel += impulse.torsoRoll;
    if (impulse.headPitch) this.headX.vel += impulse.headPitch;
    if (impulse.headYaw) this.headY.vel += impulse.headYaw;
    if (impulse.headRoll) this.headZ.vel += impulse.headRoll;
    if (impulse.rArmPitch) this.rArmX.vel += impulse.rArmPitch;
    if (impulse.rArmRoll) this.rArmZ.vel += impulse.rArmRoll;
    if (impulse.lArmPitch) this.lArmX.vel += impulse.lArmPitch;
    if (impulse.lArmRoll) this.lArmZ.vel += impulse.lArmRoll;
  }

  public step(dt: number): RagdollOffsets {
    const safeDt = clamp(dt, 1 / 240, 0.05);
    // Resortes PD activos: alta rigidez muscular con amortiguación orgánica (active ragdoll)
    const uX = clamp(stepSpring(this.torsoX, 0, 115, 13.5, safeDt), -0.45, 0.45);
    const uY = clamp(stepSpring(this.torsoY, 0, 105, 12.5, safeDt), -0.45, 0.45);
    const uZ = clamp(stepSpring(this.torsoZ, 0, 115, 13.5, safeDt), -0.42, 0.42);

    // La cabeza responde más suelta y tarda ligeramente más en estabilizarse
    const hX = clamp(stepSpring(this.headX, -uX * 0.28, 86, 10.2, safeDt), -0.42, 0.42);
    const hY = clamp(stepSpring(this.headY, -uY * 0.22, 82, 9.8, safeDt), -0.4, 0.4);
    const hZ = clamp(stepSpring(this.headZ, -uZ * 0.25, 86, 10.2, safeDt), -0.38, 0.38);

    const rX = clamp(stepSpring(this.rArmX, 0, 130, 14.0, safeDt), -0.5, 0.5);
    const rZ = clamp(stepSpring(this.rArmZ, 0, 130, 14.0, safeDt), -0.45, 0.45);
    const lX = clamp(stepSpring(this.lArmX, 0, 120, 13.0, safeDt), -0.5, 0.5);
    const lZ = clamp(stepSpring(this.lArmZ, 0, 120, 13.0, safeDt), -0.45, 0.45);

    return {
      uRotX: uX,
      uRotY: uY,
      uRotZ: uZ,
      hRotX: hX,
      hRotY: hY,
      hRotZ: hZ,
      rShX: rX,
      rShZ: rZ,
      lShX: lX,
      lShZ: lZ,
    };
  }
}

/**
 * 2. FOOT LOCKING ("Every foot stays where it lands")
 * Calcula la cinemática directa exacta de ambos pies en espacio del rig
 * (cadera en y = 0.72, muslo L1 = 0.265, espinilla L2 = 0.355, zapato = 0.10)
 * para devolver la altura del pie más bajo y ajustar el bodyOffsetY para que
 * el pie de apoyo quede clavado exactamente en y = 0 sin hundirse ni flotar.
 */
const HIP_Y = 0.72;
const THIGH_LEN = 0.265;
const SHIN_LEN = 0.355;
const SHOE_DROP = 0.1;

function computeFootSoleY(
  hipX: number,
  hipZ: number,
  kneeX: number,
  ankX: number,
  bodyRotX: number,
  bodyRotZ: number,
): number {
  // Rotación acumulada sagital en plano YZ (rotX > 0 gira -Y hacia -Z)
  const aThigh = bodyRotX + hipX;
  const aShin = aThigh + kneeX;
  const aFoot = aShin + ankX;
  // Factor coseno lateral (abducción + roll corporal)
  const cosSide = Math.cos(bodyRotZ + hipZ);

  const yKnee = HIP_Y - THIGH_LEN * Math.cos(aThigh) * cosSide;
  const yAnkle = yKnee - SHIN_LEN * Math.cos(aShin) * cosSide;
  // El zapato tiene suela plana con talón (-0.118) y punta (+0.168)
  const ySoleCenter = yAnkle - SHOE_DROP * Math.cos(aFoot) * cosSide;
  // Considerar inclinación del pie (talón o punta bajando hacia el suelo)
  const heelDrop = -0.11 * Math.sin(aFoot);
  const toeDrop = 0.145 * Math.sin(aFoot);
  return ySoleCenter + Math.min(heelDrop, toeDrop, 0);
}

export function computeFootLockBodyOffsetY(pose: PoseMap): number {
  const bX = pose.bodyRotX ?? 0;
  const bZ = pose.bodyRotZ ?? 0;
  const rY = computeFootSoleY(
    pose.rHipX ?? 0,
    pose.rHipZ ?? -0.1,
    pose.rKneeX ?? 0,
    pose.rAnkX ?? 0,
    bX,
    bZ,
  );
  const lY = computeFootSoleY(
    pose.lHipX ?? 0,
    pose.lHipZ ?? 0.1,
    pose.lKneeX ?? 0,
    pose.lAnkX ?? 0,
    bX,
    bZ,
  );
  const lowestFootY = Math.min(rY, lY);
  // Si el pie más bajo está en y = +0.04 (por flexión de rodillas), bajar la pelvis -0.04 para plantar la suela en y = 0
  return clamp(-lowestFootY, -0.34, 0.16);
}

/**
 * 12. HAND IK ("His palms reach the ground")
 * Resuelve IK analítico de 2 huesos para el brazo izquierdo (brazo libre sin raqueta)
 * en el espacio local de `upperBody`, de modo que la palma toque limpiamente el suelo
 * (en plancha / recuperación de plancha) o se apoye suavemente hacia la pared izquierda.
 */
const ARM_L1 = 0.195;
const ARM_L2 = 0.232;
const PALM_REACH = 0.085;

const tmpWorldTarget = new THREE.Vector3();
const tmpLocalTarget = new THREE.Vector3();
const tmpShoulderPos = new THREE.Vector3();
const tmpToTarget = new THREE.Vector3();
const tmpUpperInv = new THREE.Matrix4();

export function solveLeftHandWorldIK(
  rig: CharacterRig,
  worldTargetX: number,
  worldTargetY: number,
  worldTargetZ: number,
  weight: number,
): void {
  if (weight <= 0.001) return;
  const w = clamp(weight, 0, 1);

  // Actualizar matrices hasta upperBody para transformar el objetivo mundial a espacio local de upperBody
  rig.root.updateMatrixWorld(true);
  tmpUpperInv.copy(rig.upperBody.matrixWorld).invert();
  tmpWorldTarget.set(worldTargetX, worldTargetY, worldTargetZ);
  tmpLocalTarget.copy(tmpWorldTarget).applyMatrix4(tmpUpperInv);

  tmpShoulderPos.copy(rig.joints.leftShoulder.position);
  tmpToTarget.subVectors(tmpLocalTarget, tmpShoulderPos);

  const rawDist = tmpToTarget.length();
  if (rawDist < 0.02) return;

  // Longitud efectiva desde el hombro hasta la palma
  const effL2 = ARM_L2 + PALM_REACH;
  const minDist = Math.abs(effL2 - ARM_L1) + 0.03;
  const maxDist = ARM_L1 + effL2 - 0.015;
  const d = clamp(rawDist, minDist, maxDist);

  // Ley de cosenos para el ángulo del codo (flexión anatómica negativa en X)
  const cosElbow = clamp((ARM_L1 * ARM_L1 + effL2 * effL2 - d * d) / (2 * ARM_L1 * effL2), -1, 1);
  const elbowBend = -(Math.PI - Math.acos(cosElbow)); // <= 0, dobla hacia adelante (+Z)

  // Ley de cosenos para el desvío del hombro respecto a la línea hombro->objetivo
  const cosShoulderOffset = clamp((ARM_L1 * ARM_L1 + d * d - effL2 * effL2) / (2 * ARM_L1 * d), -1, 1);
  const shoulderOffset = Math.acos(cosShoulderOffset);

  // Dirección base desde -Y (brazo colgando en reposo) hacia tmpToTarget:
  // En Three.js: rotX negativa levanta -Y hacia +Z (adelante); rotZ positiva levanta -Y hacia +X (izquierda)
  const dirX = tmpToTarget.x / rawDist;
  const dirY = tmpToTarget.y / rawDist;
  const dirZ = tmpToTarget.z / rawDist;

  // Ángulo en plano YZ y desviación lateral en X
  const pitchToTarget = Math.atan2(dirZ, -dirY); // > 0 cuando apunta hacia +Z
  const horizYZ = Math.hypot(dirY, dirZ);
  const rollToTarget = Math.atan2(dirX, Math.max(0.05, horizYZ));

  // El codo dobla hacia adelante/afuera, por eso compensamos el pitch con +shoulderOffset
  const targetShX = clamp(-(pitchToTarget - shoulderOffset * 0.65), -2.95, 1.35);
  const targetShZ = clamp(rollToTarget + 0.14, -0.65, 1.55);
  const targetShY = clamp(-dirX * 0.35, -0.6, 0.6);
  const targetElX = clamp(elbowBend, -2.15, -0.06);
  const targetElZ = -0.14;
  // Extender la muñeca para apoyar la palma plana sobre el suelo/pared
  const targetWrX = clamp(0.65 - elbowBend * 0.25, -0.4, 1.15);

  const sh = rig.joints.leftShoulder.rotation;
  const el = rig.joints.leftElbow.rotation;
  const wr = rig.joints.leftWrist.rotation;

  sh.x = sh.x + (targetShX - sh.x) * w;
  sh.y = sh.y + (targetShY - sh.y) * w;
  sh.z = sh.z + (targetShZ - sh.z) * w;
  el.x = el.x + (targetElX - el.x) * w;
  el.z = el.z + (targetElZ - el.z) * w;
  wr.x = wr.x + (targetWrX - wr.x) * w;
}

/**
 * 5. ADDITIVE LEAN & 11. SURFACE NORMAL
 * Calcula inclinación aditiva por aceleración/curva (Additive Lean) y alineación/empuje
 * respecto a las normales de las paredes del frontón (Surface Normal).
 */
export interface LeanAndSurfaceResult {
  bodyRotX: number;
  bodyRotZ: number;
  uRotX: number;
  uRotZ: number;
  hRotX: number;
  hRotZ: number;
  wallBraceWeight: number;
  wallContactX: number;
  wallContactY: number;
  wallContactZ: number;
}

export function computeAdditiveLeanAndSurface(params: {
  localVelFwd: number;
  localVelRight: number;
  localAccelFwd: number;
  localAccelRight: number;
  yawVel: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  isAirborne: boolean;
  isDiving: boolean;
  isSwinging: boolean;
}): LeanAndSurfaceResult {
  const {
    localVelFwd,
    localVelRight,
    localAccelFwd,
    localAccelRight,
    yawVel,
    playerX,
    playerY,
    playerZ,
    isAirborne,
    isDiving,
    isSwinging,
  } = params;

  if (isDiving) {
    return {
      bodyRotX: 0,
      bodyRotZ: 0,
      uRotX: 0,
      uRotZ: 0,
      hRotX: 0,
      hRotZ: 0,
      wallBraceWeight: 0,
      wallContactX: playerX,
      wallContactY: playerY,
      wallContactZ: playerZ,
    };
  }

  const airScale = isAirborne ? 0.35 : 1.0;
  const swingScale = isSwinging ? 0.45 : 1.0;

  // 5. Additive Lean:
  // En espacio local del rig: bodyRotZ > 0 inclina hacia la derecha del jugador (+X mundo),
  // bodyRotX > 0 inclina hacia adelante (+Z local / -Z mundo).
  const turnCentripetal = clamp(localVelFwd * yawVel * 0.045, -0.22, 0.22);
  const lateralLean = clamp(
    (localAccelRight * 0.011 + localVelRight * 0.014 + turnCentripetal) * airScale * swingScale,
    -0.28,
    0.28,
  );
  const forwardLean = clamp(
    (localAccelFwd * 0.0085 + localVelFwd * 0.006) * airScale * swingScale,
    -0.18,
    0.24,
  );

  // 11. Surface Normal (pared izquierda x = 0, frontis z = 0, rebote z = 40):
  // Cuando el jugador corre/corta muy pegado a una pared, la normal de la pared empuja el cuerpo
  // en un apoyo atlético y ofrece un objetivo para que la mano libre se apoye/equilibre.
  let wallRoll = 0;
  let wallPitch = 0;
  let wallBraceWeight = 0;
  let wallContactX = 0.04;
  let wallContactY = playerY + 1.08;
  let wallContactZ = playerZ - 0.12;

  const distLeftWall = playerX; // pared izquierda en x = 0 (PLAYER_MIN_X = 0.55)
  const speed = Math.hypot(localVelFwd, localVelRight);
  if (distLeftWall < 1.18 && !isSwinging) {
    const prox = clamp((1.18 - distLeftWall) / 0.63, 0, 1);
    const dynamicFactor = clamp(0.35 + speed * 0.08, 0.35, 1.0);
    // Inclinarse ligeramente hacia la pared izquierda (bodyRotZ negativo) para empujar contra su normal (+X)
    wallRoll = -prox * 0.18 * dynamicFactor;
    wallBraceWeight = prox * (isAirborne ? 0.55 : 0.85);
    wallContactX = 0.04;
    wallContactY = clamp(playerY + 1.06, 0.85, 2.2);
    wallContactZ = playerZ - clamp(localVelFwd * 0.04, -0.25, 0.25);
  } else if (playerZ < 2.55 && !isSwinging) {
    // Proximidad al frontis (z = 0, normal +Z): frenado contra pared frontal
    const prox = clamp((2.55 - playerZ) / 0.65, 0, 1);
    wallPitch = -prox * 0.14;
  } else if (playerZ > 38.2 && !isSwinging) {
    // Proximidad a pared de rebote (z = 40, normal -Z)
    const prox = clamp((playerZ - 38.2) / 0.8, 0, 1);
    wallPitch = prox * 0.14;
  }

  const totalRoll = clamp(lateralLean + wallRoll, -0.34, 0.34);
  const totalPitch = clamp(forwardLean + wallPitch, -0.22, 0.28);

  return {
    bodyRotX: totalPitch * 0.55,
    bodyRotZ: totalRoll * 0.62,
    uRotX: totalPitch * 0.45,
    uRotZ: totalRoll * 0.38,
    // La cabeza contrarresta el roll/pitch para mantener el horizonte visual estable
    hRotX: -totalPitch * 0.52,
    hRotZ: -totalRoll * 0.72,
    wallBraceWeight,
    wallContactX,
    wallContactY,
    wallContactZ,
  };
}
