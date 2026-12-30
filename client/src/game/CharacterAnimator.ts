import type { CharacterId, SwingSide } from '@frontenis/shared';
import type { CharacterRig, FaceExpression } from './CharacterModels';

export type CharacterAnimId =
  | 'standby'
  | 'walk'
  | 'run'
  | 'shuffle'
  | 'bounce'
  | 'forehand'
  | 'backhand'
  | 'jump'
  | 'smash'
  | 'save'
  | 'dive_recovery'
  | 'intro'
  | 'victory'
  | 'defeat';

export interface Pose {
  bodyX?: number;
  bodyY?: number;
  bodyZ?: number;
  bodyRotX?: number;
  bodyRotY?: number;
  bodyRotZ?: number;
  uRotX?: number;
  uRotY?: number;
  uRotZ?: number;
  hRotX?: number;
  hRotY?: number;
  hRotZ?: number;
  rShX?: number;
  rShY?: number;
  rShZ?: number;
  rElX?: number;
  rElY?: number;
  rElZ?: number;
  rWrX?: number;
  rWrY?: number;
  rWrZ?: number;
  lShX?: number;
  lShY?: number;
  lShZ?: number;
  lElX?: number;
  lElY?: number;
  lElZ?: number;
  lWrX?: number;
  lWrY?: number;
  lWrZ?: number;
  rHipX?: number;
  rHipY?: number;
  rHipZ?: number;
  rKneeX?: number;
  rAnkX?: number;
  lHipX?: number;
  lHipY?: number;
  lHipZ?: number;
  lKneeX?: number;
  lAnkX?: number;
  flapFlare?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const u = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return u * u * (3 - 2 * u);
};
const easeInOutCubic = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

type Keyframe = Pose & { t: number };

function sampleKeyframes(keys: Keyframe[], t: number): Pose {
  if (t <= keys[0].t) return { ...keys[0] };
  if (t >= keys[keys.length - 1].t) return { ...keys[keys.length - 1] };
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = easeInOutCubic((t - k0.t) / Math.max(0.0001, k1.t - k0.t));
  const out: Partial<Record<keyof Pose, number>> = {};
  const all = new Set([...Object.keys(k0), ...Object.keys(k1)]);
  for (const k of all) {
    if (k === 't') continue;
    const key = k as keyof Pose;
    const v0 = k0[key] ?? 0;
    const v1 = k1[key] ?? 0;
    out[key] = lerp(v0, v1, u);
  }
  return out as Pose;
}

function sampleSingleKey(keys: Keyframe[], key: keyof Pose, t: number): number {
  if (t <= keys[0].t) return keys[0][key] ?? 0;
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1][key] ?? 0;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = easeInOutCubic((t - k0.t) / Math.max(0.0001, k1.t - k0.t));
  return lerp(k0[key] ?? 0, k1[key] ?? 0, u);
}

export const READY: Pose = {
  bodyX: 0, bodyY: 0, bodyZ: 0,
  bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0,
  uRotX: 0.14, uRotY: 0, uRotZ: 0,
  hRotX: -0.1, hRotY: 0, hRotZ: 0,
  rShX: -0.34, rShY: 0.34, rShZ: -0.22,
  rElX: -1.16, rElY: 0, rElZ: 0.38,
  rWrX: 0.04, rWrY: 0.06, rWrZ: 0.18,
  lShX: -0.46, lShY: -0.38, lShZ: 0.22,
  lElX: -1.18, lElY: 0, lElZ: -0.46,
  lWrX: 0.06, lWrY: 0, lWrZ: -0.12,
  rHipX: -0.18, rHipY: 0, rHipZ: -0.14, rKneeX: 0.34, rAnkX: -0.16,
  lHipX: -0.18, lHipY: 0, lHipZ: 0.14, lKneeX: 0.34, lAnkX: -0.16,
  flapFlare: 0,
};

/**
 * 1. GAIT ("A real stride: heel, then toe")
 * Curva biomecánica de una sola pierna a lo largo de un ciclo [0..1):
 *   0.00: Contacto de talón (heel strike) -> cadera adelantada, rodilla casi extendida, tobillo dorsiflexionado (-)
 *   0.14: Respuesta a carga (loading)     -> rodilla absorbe impacto, planta se asienta
 *   0.30: Apoyo medio (mid-stance)        -> cadera pasa sobre el pie, pierna firme
 *   0.48: Despegue de punta (toe-off)     -> cadera extendida atrás, tobillo en flexión plantar fuerte (+)
 *   0.72: Oscilación media (mid-swing)    -> rodilla sube alto para librar el suelo, tobillo dorsiflexionado
 *   0.92: Oscilación terminal             -> espinilla se extiende preparando el siguiente talón
 */
interface LegGaitKeyframe {
  t: number;
  hipX: number;
  kneeX: number;
  ankX: number;
}

const WALK_LEG_KEYS: LegGaitKeyframe[] = [
  { t: 0.0, hipX: -0.44, kneeX: 0.1, ankX: -0.28 },   // Heel strike (talón primero)
  { t: 0.12, hipX: -0.28, kneeX: 0.38, ankX: -0.05 }, // Loading response (amortigua rodilla)
  { t: 0.28, hipX: -0.02, kneeX: 0.18, ankX: -0.12 }, // Mid-stance (tibia avanza)
  { t: 0.46, hipX: 0.34, kneeX: 0.14, ankX: 0.34 },   // Toe-off (empuje de punta)
  { t: 0.58, hipX: 0.22, kneeX: 0.62, ankX: 0.16 },   // Pre-swing (despegue)
  { t: 0.74, hipX: -0.22, kneeX: 0.82, ankX: -0.1 },  // Mid-swing (rodilla alta)
  { t: 0.9, hipX: -0.46, kneeX: 0.24, ankX: -0.22 },  // Terminal swing (prepara talón)
  { t: 1.0, hipX: -0.44, kneeX: 0.1, ankX: -0.28 },
];

const SPRINT_LEG_KEYS: LegGaitKeyframe[] = [
  { t: 0.0, hipX: -0.82, kneeX: 0.22, ankX: -0.34 },  // Forefoot/heel aggressive strike
  { t: 0.12, hipX: -0.46, kneeX: 0.58, ankX: -0.12 }, // Impact absorption
  { t: 0.26, hipX: 0.06, kneeX: 0.34, ankX: -0.04 },  // Drive mid-stance
  { t: 0.42, hipX: 0.76, kneeX: 0.18, ankX: 0.52 },   // Explosive toe-off extension
  { t: 0.56, hipX: 0.52, kneeX: 1.18, ankX: 0.26 },   // Heel recovery fold
  { t: 0.74, hipX: -0.48, kneeX: 1.42, ankX: -0.18 }, // High-knee sprint drive
  { t: 0.9, hipX: -0.94, kneeX: 0.52, ankX: -0.3 },   // Reach extension
  { t: 1.0, hipX: -0.82, kneeX: 0.22, ankX: -0.34 },
];

function sampleLegCurve(keys: LegGaitKeyframe[], phase: number): { hipX: number; kneeX: number; ankX: number } {
  const t = ((phase % 1) + 1) % 1;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = easeInOutCubic((t - k0.t) / Math.max(0.0001, k1.t - k0.t));
  return {
    hipX: lerp(k0.hipX, k1.hipX, u),
    kneeX: lerp(k0.kneeX, k1.kneeX, u),
    ankX: lerp(k0.ankX, k1.ankX, u),
  };
}

/**
 * 14. KINETIC CHAIN ("The swing starts at his foot")
 * Keyframes diseñados con secuencia pies -> caderas (bodyRotY) -> torso (uRotY) -> hombro/codo -> muñeca.
 */
const FOREHAND_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  // 0.24: Carga profunda (pie plantado, cadera girada a derecha, hombro aún más girado, muñeca armada)
  { t: 0.24, ...READY, bodyRotX: 0.06, bodyRotY: -0.66, uRotX: 0.16, uRotY: -0.86, uRotZ: 0.07, hRotX: -0.08, hRotY: 1.44, rShX: 0.42, rShY: -0.34, rShZ: -1.08, rElX: -0.58, rElZ: 0.14, rWrX: 0.22, rWrZ: -0.2, lShX: -1.16, lShY: 0.2, lShZ: 0.26, lElX: -0.18, lElZ: -0.06, rHipX: -0.4, rHipZ: -0.18, rKneeX: 0.68, rAnkX: -0.26, lHipX: -0.18, lHipZ: 0.18, lKneeX: 0.36, lAnkX: -0.18, flapFlare: 0.24 },
  // 0.37: Empuje desde el pie trasero y desbloqueo de cadera mientras brazo y muñeca se retrasan (lag elástico)
  { t: 0.37, ...READY, bodyRotX: 0.08, bodyRotY: 0.04, uRotX: 0.18, uRotY: -0.48, uRotZ: 0.05, hRotX: -0.08, hRotY: 0.48, rShX: 0.48, rShY: -0.16, rShZ: -1.26, rElX: -0.22, rElZ: 0.06, rWrX: 0.44, rWrZ: -0.28, lShX: -0.82, lShY: 0.28, lShZ: 0.56, lElX: -0.82, lElZ: -0.18, rHipX: -0.26, rHipZ: -0.14, rKneeX: 0.46, rAnkX: 0.14, lHipX: -0.34, lHipZ: 0.14, lKneeX: 0.54, lAnkX: -0.2, flapFlare: 0.38 },
  // 0.50: Contacto explosivo (cadera ya abierta, torso acelerando, brazo y muñeca en latigazo frontal)
  { t: 0.5, ...READY, bodyRotX: 0.06, bodyRotY: 0.26, uRotX: 0.16, uRotY: 0.32, uRotZ: -0.07, hRotX: -0.08, hRotY: -0.48, rShX: -1.22, rShY: 0.14, rShZ: -0.42, rElX: -0.24, rElZ: 0.1, rWrX: -0.12, rWrZ: 0.08, lShX: -0.34, lShY: 0.24, lShZ: 0.58, lElX: -1.26, lElZ: -0.26, rHipX: -0.06, rHipZ: -0.12, rKneeX: 0.24, rAnkX: 0.34, lHipX: -0.44, lHipZ: 0.14, lKneeX: 0.62, lAnkX: -0.18, flapFlare: 0.46 },
  // 0.70: Terminación envolvente alta sobre el hombro izquierdo
  { t: 0.7, ...READY, bodyRotX: 0.02, bodyRotY: 0.38, uRotX: 0.06, uRotY: 0.82, uRotZ: -0.12, hRotX: -0.04, hRotY: -1.02, rShX: -2.18, rShY: 0.58, rShZ: 0.76, rElX: -1.28, rElZ: 0.38, rWrX: -0.34, rWrY: 0.22, rWrZ: 0.32, lShX: 0.16, lShZ: 0.42, lElX: -1.14, rHipX: 0.02, rHipZ: -0.1, rKneeX: 0.22, rAnkX: 0.42, lHipX: -0.42, lHipZ: 0.14, lKneeX: 0.54, lAnkX: -0.14, flapFlare: 0.32 },
  { t: 1.0, ...READY },
];

const BACKHAND_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  // 0.24: Armado de revés con paso cruzado y rotación de cadera + hombros
  { t: 0.24, ...READY, bodyRotX: 0.08, bodyRotY: 0.64, uRotX: 0.2, uRotY: 1.04, uRotZ: -0.07, hRotX: -0.1, hRotY: -1.52, rShX: -0.58, rShY: 0.66, rShZ: 0.96, rElX: -0.92, rElZ: 0.2, rWrX: 0.2, rWrZ: -0.18, lShX: -0.86, lShY: -0.26, lShZ: -0.18, lElX: -0.98, lElZ: -0.22, rHipX: -0.5, rHipY: -0.24, rHipZ: 0.1, rKneeX: 0.74, rAnkX: -0.24, lHipX: -0.18, lHipZ: 0.16, lKneeX: 0.44, lAnkX: -0.22, flapFlare: 0.26 },
  // 0.38: Pie delantero se clava y la cadera inicia el desenrosque mientras el brazo izquierdo contrapesa
  { t: 0.38, ...READY, bodyRotX: 0.08, bodyRotY: 0.24, uRotX: 0.17, uRotY: 0.58, uRotZ: -0.04, hRotX: -0.08, hRotY: -0.78, rShX: -1.0, rShY: 0.34, rShZ: 0.54, rElX: -0.34, rElZ: 0.1, rWrX: 0.24, rWrZ: -0.14, lShX: -0.28, lShZ: 0.38, lElX: -0.56, rHipX: -0.52, rHipY: -0.16, rHipZ: 0.06, rKneeX: 0.68, rAnkX: -0.18, lHipX: -0.16, lHipZ: 0.16, lKneeX: 0.34, lAnkX: 0.06, flapFlare: 0.38 },
  // 0.51: Contacto al frente con extensión completa y brazo libre abriéndose atrás para equilibrio
  { t: 0.51, ...READY, bodyRotX: 0.04, bodyRotY: -0.1, uRotX: 0.14, uRotY: -0.14, uRotZ: 0.05, hRotX: -0.08, hRotY: 0.22, rShX: -1.2, rShY: -0.16, rShZ: -0.04, rElX: -0.04, rElZ: 0.02, rWrX: -0.12, rWrY: -0.12, rWrZ: 0.08, lShX: 0.74, lShY: -0.24, lShZ: 0.6, lElX: -0.2, lElZ: -0.08, rHipX: -0.5, rHipY: -0.08, rHipZ: 0.02, rKneeX: 0.58, rAnkX: -0.12, lHipX: -0.04, lHipZ: 0.14, lKneeX: 0.26, lAnkX: 0.28, flapFlare: 0.46 },
  // 0.71: Terminación alta y extendida a la derecha
  { t: 0.71, ...READY, bodyRotX: 0.01, bodyRotY: -0.24, uRotX: 0.03, uRotY: -0.5, uRotZ: 0.09, hRotX: -0.04, hRotY: 0.68, rShX: -2.08, rShY: -0.5, rShZ: -0.82, rElX: -0.16, rElZ: 0.06, rWrX: -0.16, rWrZ: 0.22, lShX: 0.92, lShY: -0.3, lShZ: 0.66, lElX: -0.18, rHipX: -0.42, rHipZ: -0.06, rKneeX: 0.48, rAnkX: -0.1, lHipX: 0.02, lHipZ: 0.14, lKneeX: 0.22, lAnkX: 0.36, flapFlare: 0.32 },
  { t: 1.0, ...READY },
];

const SMASH_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  // 0.26: Arco trofeo — pecho arqueado atrás, brazo libre apuntando arriba, raqueta cargada detrás
  { t: 0.26, ...READY, bodyRotX: -0.06, bodyRotY: -0.86, uRotX: -0.26, uRotY: -0.5, uRotZ: 0.2, hRotX: -0.56, hRotY: 0.96, rShX: -1.92, rShY: -0.54, rShZ: -1.28, rElX: -1.58, rElY: 0.24, rElZ: 0.32, rWrX: 0.34, rWrZ: -0.22, lShX: -2.76, lShY: -0.1, lShZ: 0.18, lElX: -0.08, lElZ: -0.04, rHipX: -0.38, rHipZ: -0.14, rKneeX: 0.68, rAnkX: -0.28, lHipX: -0.14, lHipZ: 0.16, lKneeX: 0.28, lAnkX: -0.12, flapFlare: 0.3 },
  // 0.48: Extensión máxima sobre la cabeza y latigazo de muñeca hacia abajo (pronación)
  { t: 0.48, ...READY, bodyRotX: 0.12, bodyRotY: -0.08, uRotX: 0.22, uRotY: 0.2, uRotZ: -0.12, hRotX: -0.28, hRotY: -0.22, rShX: -2.32, rShY: 0.18, rShZ: -0.12, rElX: -0.04, rElZ: 0.04, rWrX: -0.46, rWrY: 0.58, rWrZ: 0.24, lShX: -0.3, lShY: 0.14, lShZ: 0.56, lElX: -1.06, rHipX: -0.2, rKneeX: 0.3, rAnkX: 0.42, lHipX: -0.32, lKneeX: 0.44, lAnkX: 0.34, flapFlare: 0.56 },
  // 0.72: Descarga total cruzando hacia la cadera izquierda
  { t: 0.72, ...READY, bodyRotX: 0.16, bodyRotY: 0.42, uRotX: 0.46, uRotY: 0.72, uRotZ: -0.18, hRotX: -0.34, hRotY: -0.82, rShX: -0.02, rShY: 0.6, rShZ: 0.76, rElX: -0.8, rElZ: 0.36, rWrX: -0.32, rWrY: 0.38, rWrZ: 0.26, lShX: 0.62, lShZ: 0.5, lElX: -0.44, rHipX: -0.64, rHipZ: -0.08, rKneeX: 0.78, rAnkX: -0.14, lHipX: 0.14, lHipZ: 0.14, lKneeX: 0.34, lAnkX: 0.24, flapFlare: 0.44 },
  { t: 1.0, ...READY },
];

const LEG_KEYS: (keyof Pose)[] = ['rHipX', 'rHipY', 'rHipZ', 'rKneeX', 'rAnkX', 'lHipX', 'lHipY', 'lHipZ', 'lKneeX', 'lAnkX'];
const HIP_KEYS: (keyof Pose)[] = ['bodyRotX', 'bodyRotY', 'bodyRotZ'];
const TORSO_KEYS: (keyof Pose)[] = ['uRotX', 'uRotY', 'uRotZ', 'hRotX', 'hRotY', 'hRotZ', 'lShX', 'lShY', 'lShZ', 'lElX', 'lElY', 'lElZ', 'lWrX', 'lWrY', 'lWrZ', 'flapFlare'];
const ARM_KEYS: (keyof Pose)[] = ['rShX', 'rShY', 'rShZ', 'rElX', 'rElY', 'rElZ'];
const WRIST_KEYS: (keyof Pose)[] = ['rWrX', 'rWrY', 'rWrZ'];

/**
 * 14. KINETIC CHAIN + 10. MOTION WARPING para golpes (derecha, revés y remate):
 * Desfasa la fase de cada eslabón de la cadena cinética (pies -> cadera -> torso -> brazo -> muñeca)
 * para que la fuerza nazca visiblemente del suelo y remate en el látigo de la muñeca,
 * y adapta el plano de golpeo a `aimY` y `powerScale`.
 */
export function sampleKineticSwingPose(
  kind: 'forehand' | 'backhand' | 'smash',
  phase: number,
  powerScale = 1,
  aimY = 0,
): { pose: Pose; expr: FaceExpression } {
  const t = clamp(phase, 0, 1);
  const keys = kind === 'smash' ? SMASH_KEYS : kind === 'backhand' ? BACKHAND_KEYS : FOREHAND_KEYS;

  // Envolvente que aplica el desfase cinético durante el armado/impacto y converge limpio en t=0 y t=1
  const whipEnv = Math.sin(t * Math.PI) * clamp(powerScale, 0.72, 1.25);
  const tLeg = clamp(t + 0.048 * whipEnv, 0, 1);
  const tHip = clamp(t + 0.03 * whipEnv, 0, 1);
  const tTorso = t;
  const tArm = clamp(t - 0.024 * whipEnv, 0, 1);
  const tWrist = clamp(t - 0.046 * whipEnv, 0, 1);

  const pose: Pose = { ...READY };
  for (const k of LEG_KEYS) pose[k] = sampleSingleKey(keys, k, tLeg);
  for (const k of HIP_KEYS) pose[k] = sampleSingleKey(keys, k, tHip);
  for (const k of TORSO_KEYS) pose[k] = sampleSingleKey(keys, k, tTorso);
  for (const k of ARM_KEYS) pose[k] = sampleSingleKey(keys, k, tArm);
  for (const k of WRIST_KEYS) pose[k] = sampleSingleKey(keys, k, tWrist);

  // 10. Motion Warping según altura objetivo (aimY: -1 rasante bajo, +1 globo/alta)
  const aimClamped = clamp(aimY, -1, 1);
  const contactEnv = Math.sin(clamp((t - 0.16) / 0.68, 0, 1) * Math.PI);
  if (kind !== 'smash') {
    // Pelota baja -> más flexión de rodillas e inclinación; pelota alta -> plano de hombro más elevado
    const lowBend = Math.max(0, -aimClamped) * contactEnv;
    pose.uRotX = (pose.uRotX ?? 0) + lowBend * 0.16 - Math.max(0, aimClamped) * contactEnv * 0.12;
    pose.rKneeX = (pose.rKneeX ?? 0) + lowBend * 0.22;
    pose.lKneeX = (pose.lKneeX ?? 0) + lowBend * 0.22;
    pose.rHipX = (pose.rHipX ?? 0) - lowBend * 0.14;
    pose.lHipX = (pose.lHipX ?? 0) - lowBend * 0.14;
    pose.rShX = (pose.rShX ?? 0) - aimClamped * contactEnv * 0.24;
  }

  // Potenciar torsión de cadera y látigo de muñeca en golpes fuertes (perfecto/remate)
  const amp = clamp(powerScale, 0.78, 1.2);
  pose.bodyRotY = (pose.bodyRotY ?? 0) * amp;
  pose.uRotY = (pose.uRotY ?? 0) * amp;
  pose.rWrX = (pose.rWrX ?? 0) * (0.85 + amp * 0.2);

  const expr: FaceExpression =
    kind === 'smash'
      ? t >= 0.34 && t <= 0.68
        ? 'shout'
        : 'focus'
      : t >= 0.32 && t <= 0.68
        ? 'effort'
        : 'focus';

  return { pose, expr };
}

/**
 * 1. GAIT + 3. COUNTER-ROTATION + 6. STRIDE WARPING
 * Locomoción continua desde caminata hasta sprint explosivo:
 * - Zancada biomecánica real talón -> planta -> punta (Gait)
 * - Estiramiento dinámico de zancada, rodillas, brazos e inclinación con la velocidad (Stride Warping)
 * - Contrarrotación pelvis vs hombros con cabeza estable (Counter-Rotation)
 * - Mezcla lateral atlética cuando hay desplazamiento diagonal/lateral
 */
export function sampleLocomotionPose(params: {
  phase: number;
  speedNorm: number; // 0 = parado, 0.45 = trote, 1.0 = sprint máximo
  localVelFwd: number;
  localVelRight: number;
  sprinting: boolean;
}): { pose: Pose; expr: FaceExpression; bodyOffsetY: number } {
  const { phase, speedNorm, localVelFwd, localVelRight, sprinting } = params;
  const speed = Math.hypot(localVelFwd, localVelRight);
  const lateralRatio = speed > 0.25 ? clamp(Math.abs(localVelRight) / speed, 0, 1) : 0;
  const isBackward = localVelFwd < -0.55 && lateralRatio < 0.7;

  // Factor de estiramiento de zancada (Stride Warping): suave de 0 (walk) a 1 (full sprint)
  const warp = clamp(smoothstep(0.18, 0.92, speedNorm) + (sprinting ? 0.14 : 0), 0, 1);
  const strideAmp = lerp(0.76, 1.12, warp);

  // Al retroceder invertimos el sentido del ciclo para que los pasos no patinen hacia atrás
  const effPhase = isBackward ? 1 - (((phase % 1) + 1) % 1) : ((phase % 1) + 1) % 1;
  const w = effPhase * Math.PI * 2;

  const rWalk = sampleLegCurve(WALK_LEG_KEYS, effPhase);
  const lWalk = sampleLegCurve(WALK_LEG_KEYS, effPhase + 0.5);
  const rSprint = sampleLegCurve(SPRINT_LEG_KEYS, effPhase);
  const lSprint = sampleLegCurve(SPRINT_LEG_KEYS, effPhase + 0.5);

  const rHipX = lerp(rWalk.hipX, rSprint.hipX, warp) * strideAmp;
  const rKneeX = lerp(rWalk.kneeX, rSprint.kneeX, warp);
  const rAnkX = lerp(rWalk.ankX, rSprint.ankX, warp);

  const lHipX = lerp(lWalk.hipX, lSprint.hipX, warp) * strideAmp;
  const lKneeX = lerp(lWalk.kneeX, lSprint.kneeX, warp);
  const lAnkX = lerp(lWalk.ankX, lSprint.ankX, warp);

  // 3. COUNTER-ROTATION ("Shoulders twist against hips"):
  // Cuando la pierna derecha avanza (rHipX < 0), la cadera derecha gira hacia adelante (bodyRotY > 0)
  // y los hombros contrarrotan fuertemente en dirección contraria (uRotY < 0), con la cabeza estabilizando.
  const hipLead = clamp((lHipX - rHipX) * 0.5, -1, 1); // + cuando pierna derecha está adelante
  const pelvisYaw = hipLead * lerp(0.085, 0.19, warp);
  const shoulderYaw = -hipLead * lerp(0.16, 0.38, warp);
  const headCounterYaw = -(pelvisYaw + shoulderYaw) * 0.85;

  // Balanceo pélvico sutil (Trendelenburg / hip drop sobre la pierna de apoyo)
  const pelvisRoll = Math.sin(w) * lerp(0.022, 0.048, warp);
  const torsoCounterRoll = -pelvisRoll * 1.15;

  // Inclinación frontal progresiva con la velocidad (Stride Warping), más erguido si retrocede
  const fwdLeanBody = isBackward ? -0.04 : lerp(0.03, 0.24, warp);
  const fwdLeanUpper = isBackward ? 0.12 : lerp(0.08, 0.15, warp) + Math.abs(Math.cos(w)) * 0.03 * warp;

  // Brazos contralaterales (brazo izquierdo libre bombea con amplitud según velocidad; brazo derecho mantiene raqueta lista)
  const lArmSwing = -hipLead * lerp(0.36, 0.96, warp);
  const rArmSwing = hipLead * lerp(0.14, 0.36, warp);

  // Mezcla de abducción lateral cuando corre en diagonal/lateral (shuffle fusionado)
  const latWave = Math.sin(w);
  const latBlend = smoothstep(0.45, 0.92, lateralRatio) * (sprinting ? 0.45 : 0.9);
  const stepR = Math.max(0, latWave);
  const stepL = Math.max(0, -latWave);
  const rHipZ = lerp(-0.07, -0.15 - stepR * 0.22 + stepL * 0.04, latBlend);
  const lHipZ = lerp(0.07, 0.15 + stepL * 0.22 - stepR * 0.04, latBlend);

  // Elevación de vuelo en carrera rápida (en walk la altura sale del foot-locking, en sprint hay fase aérea ligera)
  const flightBounce = Math.pow(Math.abs(Math.sin(w - 0.35)), 1.7) * lerp(0.012, 0.085, warp);

  const pose: Pose = {
    bodyRotX: fwdLeanBody,
    bodyRotY: pelvisYaw,
    bodyRotZ: pelvisRoll,
    uRotX: fwdLeanUpper,
    uRotY: shoulderYaw,
    uRotZ: torsoCounterRoll,
    hRotX: -(fwdLeanBody + fwdLeanUpper) * 0.78,
    hRotY: headCounterYaw,
    hRotZ: -torsoCounterRoll * 0.5,
    // Brazo derecho (raqueta): compacto y equilibrado al trotar, más dinámico al esprintar
    rShX: lerp(-0.34, -0.22, warp) + rArmSwing,
    rShY: lerp(0.28, -0.12, warp),
    rShZ: lerp(-0.25, -0.36, warp),
    rElX: lerp(-1.04, -0.98, warp) - Math.max(0, -hipLead) * 0.22 * warp,
    rElZ: lerp(0.28, -0.02, warp),
    rWrX: lerp(0.02, 0.18, warp),
    rWrY: lerp(0.04, 0.12, warp),
    rWrZ: lerp(0.14, -0.14, warp),
    // Brazo izquierdo (contralateral): bombea fuerte al esprintar
    lShX: lerp(-0.14, -0.24, warp) + lArmSwing,
    lShY: -hipLead * 0.16 * warp,
    lShZ: lerp(0.22, 0.24, warp),
    lElX: lerp(-0.54, -1.36, warp) - Math.max(0, hipLead) * 0.24 * warp,
    lElZ: lerp(-0.14, -0.12, warp),
    lWrX: 0.06,
    lWrZ: -0.1,
    rHipX: lerp(rHipX, -0.3, latBlend * 0.6),
    rHipZ,
    rKneeX: lerp(rKneeX, 0.52, latBlend * 0.55),
    rAnkX: lerp(rAnkX, -0.22, latBlend * 0.6),
    lHipX: lerp(lHipX, -0.3, latBlend * 0.6),
    lHipZ,
    lKneeX: lerp(lKneeX, 0.52, latBlend * 0.55),
    lAnkX: lerp(lAnkX, -0.22, latBlend * 0.6),
    flapFlare: lerp(0.07, 0.22, warp) + Math.abs(hipLead) * lerp(0.06, 0.24, warp),
  };

  const expr: FaceExpression =
    warp > 0.58 || sprinting
      ? 'effort'
      : latBlend > 0.55
        ? 'focus'
        : effPhase >= 0.42 && effPhase <= 0.48
          ? 'blink'
          : 'normal';

  return { pose, expr, bodyOffsetY: flightBounce };
}

/**
 * 7. ANTICIPATION ("He crouches before he jumps / swings")
 * Agachamiento y enrollamiento elástico al cargar un golpe o saque.
 */
export function sampleAnticipationChargePose(
  side: SwingSide,
  chargeLevel: number,
  aimY = 0,
): { pose: Pose; expr: FaceExpression } {
  const c = clamp(chargeLevel, 0, 1);
  // Progresa hacia el pico de carga del swing (t = 0.08 .. 0.25) con compresión extra de rodillas
  const swingPhase = 0.08 + c * 0.17;
  const base = sampleKineticSwingPose(side, swingPhase, 0.88 + c * 0.26, aimY);
  const crouch = smoothstep(0, 1, c);

  base.pose.rKneeX = (base.pose.rKneeX ?? 0.34) + crouch * 0.26;
  base.pose.lKneeX = (base.pose.lKneeX ?? 0.34) + crouch * 0.26;
  base.pose.rHipX = (base.pose.rHipX ?? -0.18) - crouch * 0.18;
  base.pose.lHipX = (base.pose.lHipX ?? -0.18) - crouch * 0.18;
  base.pose.rAnkX = (base.pose.rAnkX ?? -0.16) - crouch * 0.12;
  base.pose.lAnkX = (base.pose.lAnkX ?? -0.16) - crouch * 0.12;
  base.pose.uRotX = (base.pose.uRotX ?? 0.14) + crouch * 0.08;

  return {
    pose: base.pose,
    expr: c > 0.72 ? 'effort' : 'focus',
  };
}

/**
 * 7. ANTICIPATION (despegue explosivo) + 8. HANG TIME ("He floats at the top")
 * Animación de salto gobernada por velocidad vertical `vy` y altura `heightY`:
 *   - Despegue / Ascenso (vy > 1.8): triple extensión hacia arriba, tobillos en punta, raqueta subiendo
 *   - Hang Time / Ápice (|vy| <= 1.8): flotación suspendida en el pico, rodillas recogidas, torso listo para rematar
 *   - Descenso (vy < -1.8): piernas buscando el suelo para aterrizar con elasticidad
 */
export function sampleJumpPose(
  vy: number,
  heightY: number,
  expectedSide: SwingSide | 'either' = 'either',
): { pose: Pose; expr: FaceExpression } {
  // Pesos suaves entre las 3 fases aéreas
  const takeoffBurst = vy > 3.6 && heightY < 0.32 ? smoothstep(0.32, 0.02, heightY) : 0;
  const ascentW = smoothstep(0.8, 4.4, vy);
  const descentW = smoothstep(-0.8, -4.4, vy);
  const apexW = clamp(1 - ascentW - descentW, 0, 1);

  // Fase 1: Despegue / Ascenso (extensión explosiva)
  const ascentPose: Pose = {
    bodyRotX: -0.06,
    bodyRotY: expectedSide === 'backhand' ? 0.18 : -0.22,
    bodyRotZ: 0,
    uRotX: -0.08,
    uRotY: expectedSide === 'backhand' ? 0.22 : -0.28,
    uRotZ: 0.06,
    hRotX: -0.22,
    hRotY: 0,
    rShX: -2.18,
    rShY: -0.18,
    rShZ: -0.52,
    rElX: -0.92,
    rElZ: 0.22,
    rWrX: 0.18,
    rWrZ: 0.08,
    lShX: -2.28,
    lShY: -0.1,
    lShZ: 0.34,
    lElX: -0.34,
    lElZ: -0.18,
    // Piernas extendiéndose en el empuje (triple extensión)
    rHipX: 0.14 - takeoffBurst * 0.28,
    rHipZ: -0.1,
    rKneeX: 0.22 + takeoffBurst * 0.56,
    rAnkX: 0.44 - takeoffBurst * 0.32,
    lHipX: -0.34,
    lHipZ: 0.1,
    lKneeX: 0.72 + takeoffBurst * 0.28,
    lAnkX: 0.36,
    flapFlare: 0.46,
  };

  // Fase 2: Hang Time en el ápice (flotación atlética con rodillas recogidas y torso abierto)
  const apexPose: Pose = {
    bodyRotX: -0.02,
    bodyRotY: expectedSide === 'backhand' ? 0.26 : -0.34,
    bodyRotZ: 0.03,
    uRotX: -0.12,
    uRotY: expectedSide === 'backhand' ? 0.34 : -0.4,
    uRotZ: 0.1,
    hRotX: -0.26,
    hRotY: expectedSide === 'backhand' ? -0.34 : 0.4,
    rShX: -2.35,
    rShY: -0.32,
    rShZ: -0.82,
    rElX: -1.18,
    rElZ: 0.26,
    rWrX: 0.24,
    rWrZ: -0.08,
    lShX: -2.42,
    lShY: -0.12,
    lShZ: 0.26,
    lElX: -0.28,
    lElZ: -0.14,
    rHipX: -0.56,
    rHipZ: -0.14,
    rKneeX: 1.12,
    rAnkX: 0.38,
    lHipX: -0.48,
    lHipZ: 0.14,
    lKneeX: 0.98,
    lAnkX: 0.34,
    flapFlare: 0.52,
  };

  // Fase 3: Descenso (piernas alcanzan el piso preparando la amortiguación de rodillas)
  const descentPose: Pose = {
    bodyRotX: 0.12,
    bodyRotY: 0,
    bodyRotZ: 0,
    uRotX: 0.14,
    uRotY: 0,
    uRotZ: 0,
    hRotX: -0.12,
    hRotY: 0,
    rShX: -0.88,
    rShY: 0.18,
    rShZ: -0.44,
    rElX: -0.96,
    rElZ: 0.28,
    rWrX: 0.06,
    rWrZ: 0.12,
    lShX: -0.78,
    lShY: -0.18,
    lShZ: 0.48,
    lElX: -0.84,
    lElZ: -0.28,
    rHipX: -0.26,
    rHipZ: -0.16,
    rKneeX: 0.34,
    rAnkX: 0.16, // Puntas preparadas para recibir el impacto
    lHipX: -0.22,
    lHipZ: 0.16,
    lKneeX: 0.3,
    lAnkX: 0.16,
    flapFlare: 0.48,
  };

  const out: Pose = { ...READY };
  const keys = Object.keys(apexPose) as (keyof Pose)[];
  for (const k of keys) {
    out[k] =
      (ascentPose[k] ?? 0) * ascentW +
      (apexPose[k] ?? 0) * apexW +
      (descentPose[k] ?? 0) * descentW;
  }

  return {
    pose: out,
    expr: apexW > 0.45 ? 'focus' : 'effort',
  };
}

/**
 * 9. LANDING RECOVERY ("His knees take the landing")
 * Aplica compresión elástica de rodillas, caderas y tobillos al aterrizar.
 * Al combinarse con Foot Locking, los pies quedan pegados al suelo mientras la pelvis baja y rebota.
 */
export function applyLandingRecoveryOverlay(
  pose: Pose,
  recoveryRatio: number, // 1 en el instante de tocar el piso -> 0 al recuperarse
  impactStrength = 1,
): void {
  if (recoveryRatio <= 0.001) return;
  // Pico rápido de absorción en los primeros instantes (ratio 0.72..0.95) y recuperación gradual
  const elapsed = 1 - clamp(recoveryRatio, 0, 1);
  const compress =
    elapsed < 0.22
      ? smoothstep(0, 0.22, elapsed)
      : Math.pow(clamp(1 - (elapsed - 0.22) / 0.78, 0, 1), 1.45);
  const amt = compress * clamp(impactStrength, 0.45, 1.35);

  pose.bodyRotX = (pose.bodyRotX ?? 0) + amt * 0.12;
  pose.uRotX = (pose.uRotX ?? 0) + amt * 0.24;
  pose.hRotX = (pose.hRotX ?? 0) - amt * 0.22;

  // Rodillas absorben el impacto, caderas y tobillos compensan en cadena
  pose.rHipX = (pose.rHipX ?? 0) - amt * 0.46;
  pose.lHipX = (pose.lHipX ?? 0) - amt * 0.46;
  pose.rKneeX = (pose.rKneeX ?? 0) + amt * 0.84;
  pose.lKneeX = (pose.lKneeX ?? 0) + amt * 0.84;
  pose.rAnkX = (pose.rAnkX ?? 0) - amt * 0.36;
  pose.lAnkX = (pose.lAnkX ?? 0) - amt * 0.36;

  // Base ligeramente más ancha y brazos hacia afuera para equilibrar el aterrizaje
  pose.rHipZ = (pose.rHipZ ?? -0.14) - amt * 0.08;
  pose.lHipZ = (pose.lHipZ ?? 0.14) + amt * 0.08;
  pose.lShZ = (pose.lShZ ?? 0.22) + amt * 0.26;
  pose.rShZ = (pose.rShZ ?? -0.22) - amt * 0.12;
  pose.flapFlare = (pose.flapFlare ?? 0) + amt * 0.24;
}

/**
 * 10. MOTION WARPING + 11. SURFACE NORMAL (plancha alineada al suelo y trayectoria)
 * Reemplaza la pose congelada por una secuencia dinámica en 3 fases:
 *   0.00..0.18: Lanzamiento explosivo
 *   0.18..0.70: Extensión aerodinámica con raqueta estirada según lado y altura
 *   0.70..1.00: Deslizamiento rasante al piso preparando el empuje de la mano libre (Hand IK)
 */
const DIVE_KEYS: Keyframe[] = [
  // 0.00: Impulso de lanzamiento
  {
    t: 0.0, ...READY,
    bodyRotX: 0.62, bodyRotY: 0, bodyRotZ: 0,
    uRotX: 0.24, hRotX: -0.58,
    rShX: -2.1, rShY: 0.1, rShZ: -0.18, rElX: -0.45, rElZ: 0.35, rWrX: 0.65, rWrY: -0.4,
    lShX: -1.65, lShY: -0.1, lShZ: 0.36, lElX: -0.52, lElZ: -0.35,
    rHipX: -0.38, rHipZ: -0.12, rKneeX: 0.72, rAnkX: 0.28,
    lHipX: 0.28, lHipZ: 0.12, lKneeX: 0.24, lAnkX: 0.48,
    flapFlare: 0.36,
  },
  // 0.26: Máxima extensión horizontal en vuelo rasante
  {
    t: 0.26, ...READY,
    bodyRotX: 1.38, bodyRotY: 0, bodyRotZ: 0,
    uRotX: 0.04, hRotX: -1.14,
    rShX: -3.02, rShY: 0, rShZ: 0.02, rElX: -0.04, rElZ: 0.68, rWrX: 1.48, rWrY: -0.74, rWrZ: 0,
    lShX: -2.52, lShY: -0.18, lShZ: 0.26, lElX: -0.32, lElZ: -0.42, lWrX: 0.4,
    rHipX: 0.14, rHipZ: -0.08, rKneeX: 0.14, rAnkX: 0.62,
    lHipX: 0.18, lHipZ: 0.08, lKneeX: 0.18, lAnkX: 0.64,
    flapFlare: 0.56,
  },
  // 0.68: Contacto y deslizamiento flush con la normal del suelo
  {
    t: 0.68, ...READY,
    bodyRotX: 1.44, bodyRotY: 0, bodyRotZ: 0,
    uRotX: -0.06, hRotX: -1.1,
    rShX: -2.86, rShY: 0.1, rShZ: -0.08, rElX: -0.12, rElZ: 0.6, rWrX: 1.35, rWrY: -0.68, rWrZ: 0.06,
    lShX: -1.78, lShY: -0.12, lShZ: 0.34, lElX: -0.68, lElZ: -0.26, lWrX: 0.85,
    rHipX: 0.06, rHipZ: -0.1, rKneeX: 0.24, rAnkX: 0.52,
    lHipX: 0.12, lHipZ: 0.1, lKneeX: 0.3, lAnkX: 0.54,
    flapFlare: 0.42,
  },
  // 1.00: Frenado en el suelo con palma izquierda lista para empujar (Hand IK)
  {
    t: 1.0, ...READY,
    bodyRotX: 1.34, bodyRotY: 0, bodyRotZ: 0,
    uRotX: -0.14, hRotX: -0.96,
    rShX: -2.42, rShY: 0.18, rShZ: -0.22, rElX: -0.42, rElZ: 0.46, rWrX: 0.96, rWrY: -0.42, rWrZ: 0.12,
    lShX: -1.32, lShY: -0.08, lShZ: 0.38, lElX: -0.84, lElZ: -0.18, lWrX: 0.95,
    rHipX: -0.18, rHipZ: -0.12, rKneeX: 0.52, rAnkX: 0.32,
    lHipX: 0.04, lHipZ: 0.12, lKneeX: 0.38, lAnkX: 0.44,
    flapFlare: 0.3,
  },
];

export function sampleDivePose(
  diveProg: number,
  swingSide: SwingSide,
  aimY = 0,
): { pose: Pose; expr: FaceExpression; bodyOffsetY: number; handIkWeight: number } {
  const t = clamp(diveProg, 0, 1);
  const pose = sampleKeyframes(DIVE_KEYS, t);

  // Motion Warping lateral según derecha/revés y altura de salvada
  const sideRoll = swingSide === 'backhand' ? -0.16 : 0.14;
  pose.bodyRotZ = (pose.bodyRotZ ?? 0) + sideRoll * Math.sin(t * Math.PI);
  pose.rShX = (pose.rShX ?? -2.8) - clamp(aimY, -0.5, 0.8) * 0.18;
  pose.rShZ = (pose.rShZ ?? 0) + (swingSide === 'backhand' ? 0.24 : -0.12) * Math.sin(t * Math.PI);

  // Elevación limpia del pecho para deslizarse flush con la superficie sin hundirse
  const bodyOffsetY = lerp(0.14, 0.24, Math.sin(clamp(t * 1.15, 0, 1) * Math.PI * 0.5)) * (1 - 0.18 * smoothstep(0.65, 1, t));
  // La mano izquierda busca activamente el suelo en el último 45% de la plancha
  const handIkWeight = smoothstep(0.52, 0.84, t);

  return {
    pose,
    expr: t < 0.72 ? 'closed' : 'effort',
    bodyOffsetY,
    handIkWeight,
  };
}

/**
 * Recuperación animada desde el suelo tras plancha:
 *   0.00..0.38: Empuje con la palma izquierda (Hand IK en piso) y recogida de rodilla derecha
 *   0.38..0.76: Incorporación en zancada baja
 *   0.76..1.00: Retorno fluido a postura READY
 */
const DIVE_RECOVERY_KEYS: Keyframe[] = [
  {
    t: 0.0, ...READY,
    bodyRotX: 1.32, uRotX: -0.14, hRotX: -0.94,
    rShX: -2.35, rShY: 0.2, rShZ: -0.24, rElX: -0.48, rElZ: 0.44, rWrX: 0.9, rWrY: -0.36,
    lShX: -1.28, lShY: -0.06, lShZ: 0.36, lElX: -0.82, lElZ: -0.18, lWrX: 0.95,
    rHipX: -0.24, rHipZ: -0.12, rKneeX: 0.58, rAnkX: 0.24,
    lHipX: 0.04, lHipZ: 0.12, lKneeX: 0.4, lAnkX: 0.42,
    flapFlare: 0.28,
  },
  {
    t: 0.36, ...READY,
    bodyRotX: 0.74, uRotX: 0.12, hRotX: -0.62,
    rShX: -1.28, rShY: 0.26, rShZ: -0.32, rElX: -0.92, rElZ: 0.34, rWrX: 0.32,
    lShX: -1.04, lShY: -0.12, lShZ: 0.32, lElX: -0.38, lElZ: -0.22, lWrX: 0.85,
    rHipX: -0.92, rHipZ: -0.18, rKneeX: 1.34, rAnkX: -0.36,
    lHipX: -0.26, lHipZ: 0.16, lKneeX: 0.88, lAnkX: 0.22,
    flapFlare: 0.24,
  },
  {
    t: 0.72, ...READY,
    bodyRotX: 0.22, uRotX: 0.28, hRotX: -0.26,
    rShX: -0.52, rShY: 0.3, rShZ: -0.26, rElX: -1.12, rElZ: 0.36, rWrX: 0.08,
    lShX: -0.58, lShY: -0.28, lShZ: 0.32, lElX: -0.98, lElZ: -0.34, lWrX: 0.16,
    rHipX: -0.52, rHipZ: -0.16, rKneeX: 0.92, rAnkX: -0.34,
    lHipX: -0.44, lHipZ: 0.16, lKneeX: 0.82, lAnkX: -0.3,
    flapFlare: 0.14,
  },
  { t: 1.0, ...READY },
];

export function sampleDiveRecoveryPose(recoveryProg: number): {
  pose: Pose;
  expr: FaceExpression;
  bodyOffsetY: number;
  handIkWeight: number;
} {
  const t = clamp(recoveryProg, 0, 1);
  const pose = sampleKeyframes(DIVE_RECOVERY_KEYS, t);
  // Al principio del levantamiento la pelvis sube desde el piso; después el Foot Locking toma control suave
  const floorLift = lerp(0.18, 0, smoothstep(0.0, 0.52, t));
  // La palma izquierda permanece plantada en el suelo durante el push-up (0.0 -> 0.48) y luego se suelta
  const handIkWeight = 1 - smoothstep(0.32, 0.58, t);
  return {
    pose,
    expr: t < 0.65 ? 'effort' : 'focus',
    bodyOffsetY: floorLift,
    handIkWeight,
  };
}

function lerpAngle(cur: number, target: number, alpha: number): number {
  return cur + (target - cur) * alpha;
}

/**
 * Aplica una Pose al CharacterRig.
 * Ahora aplica también `bodyGroup.rotation.y` (fundamental para Counter-Rotation y Kinetic Chain).
 */
export function applyRigPose(rig: CharacterRig, p: Pose, alpha: number): void {
  const { bodyGroup, upperBody, headGroup, joints, rightHipFlap, leftHipFlap } = rig;
  const a = clamp(alpha, 0, 1);

  bodyGroup.rotation.x = lerpAngle(bodyGroup.rotation.x, p.bodyRotX ?? 0, a);
  bodyGroup.rotation.y = lerpAngle(bodyGroup.rotation.y, p.bodyRotY ?? 0, a);
  bodyGroup.rotation.z = lerpAngle(bodyGroup.rotation.z, p.bodyRotZ ?? 0, a);

  upperBody.rotation.set(
    lerpAngle(upperBody.rotation.x, p.uRotX ?? 0, a),
    lerpAngle(upperBody.rotation.y, p.uRotY ?? 0, a),
    lerpAngle(upperBody.rotation.z, p.uRotZ ?? 0, a),
  );
  headGroup.rotation.set(
    lerpAngle(headGroup.rotation.x, p.hRotX ?? 0, a),
    lerpAngle(headGroup.rotation.y, p.hRotY ?? 0, a),
    lerpAngle(headGroup.rotation.z, p.hRotZ ?? 0, a),
  );

  joints.rightShoulder.rotation.set(
    lerpAngle(joints.rightShoulder.rotation.x, p.rShX ?? 0, a),
    lerpAngle(joints.rightShoulder.rotation.y, p.rShY ?? 0, a),
    lerpAngle(joints.rightShoulder.rotation.z, p.rShZ ?? -0.22, a),
  );
  joints.rightElbow.rotation.set(
    lerpAngle(joints.rightElbow.rotation.x, p.rElX ?? 0, a),
    lerpAngle(joints.rightElbow.rotation.y, p.rElY ?? 0, a),
    lerpAngle(joints.rightElbow.rotation.z, p.rElZ ?? 0.3, a),
  );
  joints.rightWrist.rotation.set(
    lerpAngle(joints.rightWrist.rotation.x, p.rWrX ?? 0, a),
    lerpAngle(joints.rightWrist.rotation.y, p.rWrY ?? 0, a),
    lerpAngle(joints.rightWrist.rotation.z, p.rWrZ ?? 0.1, a),
  );

  joints.leftShoulder.rotation.set(
    lerpAngle(joints.leftShoulder.rotation.x, p.lShX ?? 0, a),
    lerpAngle(joints.leftShoulder.rotation.y, p.lShY ?? 0, a),
    lerpAngle(joints.leftShoulder.rotation.z, p.lShZ ?? 0.22, a),
  );
  joints.leftElbow.rotation.set(
    lerpAngle(joints.leftElbow.rotation.x, p.lElX ?? 0, a),
    lerpAngle(joints.leftElbow.rotation.y, p.lElY ?? 0, a),
    lerpAngle(joints.leftElbow.rotation.z, p.lElZ ?? -0.3, a),
  );
  joints.leftWrist.rotation.set(
    lerpAngle(joints.leftWrist.rotation.x, p.lWrX ?? 0, a),
    lerpAngle(joints.leftWrist.rotation.y, p.lWrY ?? 0, a),
    lerpAngle(joints.leftWrist.rotation.z, p.lWrZ ?? -0.1, a),
  );

  joints.rightLeg.rotation.set(
    lerpAngle(joints.rightLeg.rotation.x, p.rHipX ?? 0, a),
    lerpAngle(joints.rightLeg.rotation.y, p.rHipY ?? 0, a),
    lerpAngle(joints.rightLeg.rotation.z, p.rHipZ ?? -0.1, a),
  );
  joints.rightKnee.rotation.x = lerpAngle(joints.rightKnee.rotation.x, p.rKneeX ?? 0, a);
  joints.rightAnkle.rotation.x = lerpAngle(joints.rightAnkle.rotation.x, p.rAnkX ?? 0, a);

  joints.leftLeg.rotation.set(
    lerpAngle(joints.leftLeg.rotation.x, p.lHipX ?? 0, a),
    lerpAngle(joints.leftLeg.rotation.y, p.lHipY ?? 0, a),
    lerpAngle(joints.leftLeg.rotation.z, p.lHipZ ?? 0.1, a),
  );
  joints.leftKnee.rotation.x = lerpAngle(joints.leftKnee.rotation.x, p.lKneeX ?? 0, a);
  joints.leftAnkle.rotation.x = lerpAngle(joints.leftAnkle.rotation.x, p.lAnkX ?? 0, a);

  const flare = p.flapFlare ?? 0;
  if (rightHipFlap) rightHipFlap.rotation.z = lerpAngle(rightHipFlap.rotation.z, -0.44 - flare, a);
  if (leftHipFlap) leftHipFlap.rotation.z = lerpAngle(leftHipFlap.rotation.z, 0.44 + flare, a);
}

export function samplePoseForAction(
  anim: CharacterAnimId,
  phase: number,
  characterId?: CharacterId,
): { pose: Pose; expr: FaceExpression; bodyOffsetY: number } {
  const t = ((phase % 1) + 1) % 1;
  const w = t * Math.PI * 2;

  switch (anim) {
    case 'intro': {
      const sway = Math.sin(w);
      const lift = Math.max(0, Math.sin(w * 2)) * 0.012;
      if (characterId === 'alba') {
        return {
          pose: {
            bodyRotY: 0.06,
            uRotX: 0.02, uRotY: -0.22 + sway * 0.06, uRotZ: 0.04,
            hRotX: -0.04, hRotY: 0.18 + sway * 0.05,
            rShX: -1.18 + sway * 0.05, rShY: 0.14, rShZ: -0.46, rElX: -1.42, rElZ: 0.2, rWrX: -0.22,
            lShX: -0.16, lShZ: 0.34, lElX: -0.95, lElZ: -0.22,
            rHipX: -0.08, rHipZ: -0.12, rKneeX: 0.16, rAnkX: -0.08,
            lHipX: 0.06, lHipZ: 0.14, lKneeX: 0.08, lAnkX: -0.08,
            flapFlare: 0.06,
          },
          expr: t > 0.84 && t < 0.9 ? 'blink' : 'proud',
          bodyOffsetY: lift,
        };
      }
      if (characterId === 'kai') {
        return {
          pose: {
            bodyRotY: -0.05,
            uRotX: 0.05, uRotY: 0.15 + sway * 0.05,
            hRotX: -0.06, hRotY: -0.12 + sway * 0.04,
            rShX: -0.58 + sway * 0.06, rShY: 0.22, rShZ: -0.24, rElX: -1.12, rElZ: 0.28, rWrZ: 0.25 + Math.sin(w) * 0.22,
            lShX: -0.62, lShY: -0.22, lShZ: 0.26, lElX: -1.18, lElZ: -0.32,
            rHipX: -0.1, rHipZ: -0.12, rKneeX: 0.18, rAnkX: -0.08,
            lHipX: -0.1, lHipZ: 0.12, lKneeX: 0.18, lAnkX: -0.08,
          },
          expr: t > 0.82 && t < 0.88 ? 'blink' : 'focus',
          bodyOffsetY: lift,
        };
      }
      if (characterId === 'bruno') {
        return {
          pose: {
            uRotX: 0.04, uRotY: sway * 0.04,
            hRotX: -0.05, hRotY: -sway * 0.04,
            rShX: -0.34, rShY: 0.18, rShZ: -0.32, rElX: -1.24, rElZ: 0.36, rWrX: -0.14,
            lShX: -0.28, lShY: -0.14, lShZ: 0.42, lElX: -1.32, lElZ: -0.52,
            rHipX: -0.06, rHipZ: -0.18, rKneeX: 0.14, rAnkX: -0.08,
            lHipX: -0.06, lHipZ: 0.18, lKneeX: 0.14, lAnkX: -0.08,
          },
          expr: t > 0.86 && t < 0.92 ? 'blink' : 'proud',
          bodyOffsetY: lift * 0.6,
        };
      }
      return {
        pose: {
          uRotX: 0.08, uRotY: sway * 0.05,
          hRotX: -0.08, hRotY: -sway * 0.04,
          rShX: -0.52 + sway * 0.08, rShY: 0.24, rShZ: -0.28, rElX: -1.16, rElZ: 0.32,
          lShX: -0.38, lShY: -0.18, lShZ: 0.36, lElX: -1.08, lElZ: -0.28,
          rHipX: -0.12, rHipZ: -0.14, rKneeX: 0.24, rAnkX: -0.12,
          lHipX: -0.12, lHipZ: 0.14, lKneeX: 0.24, lAnkX: -0.12,
          flapFlare: 0.08,
        },
        expr: t > 0.84 && t < 0.9 ? 'blink' : 'proud',
        bodyOffsetY: lift * 1.4,
      };
    }
    case 'victory': {
      if (characterId === 'alba') {
        const pump = Math.sin(w * 2);
        return {
          pose: {
            bodyRotY: -Math.sin(w) * 0.06,
            uRotX: -0.1, uRotY: Math.sin(w) * 0.16,
            hRotX: -0.16, hRotY: -Math.sin(w) * 0.08,
            rShX: -2.65 + pump * 0.18, rShY: 0.15, rShZ: -0.32, rElX: -0.24, rElZ: 0.12, rWrX: -0.18,
            lShX: -1.25 - pump * 0.22, lShY: -0.2, lShZ: 0.38, lElX: -1.18, lElZ: -0.24,
            rHipX: -0.1, rHipZ: -0.14, rKneeX: 0.18, rAnkX: -0.06,
            lHipX: 0.08, lHipZ: 0.16, lKneeX: 0.12, lAnkX: -0.06,
            flapFlare: 0.22,
          },
          expr: Math.sin(w) > 0.15 ? 'shout' : 'happy',
          bodyOffsetY: Math.abs(Math.sin(w * 2)) * 0.12,
        };
      }
      if (characterId === 'kai') {
        const wave = Math.sin(w);
        return {
          pose: {
            bodyRotY: -wave * 0.08,
            uRotX: -0.06, uRotY: wave * 0.2,
            hRotX: -0.08, hRotY: -wave * 0.1,
            rShX: -1.85 + Math.sin(w * 2) * 0.14, rShY: 0.25, rShZ: -0.45, rElX: -0.62, rWrZ: w * 2,
            lShX: -2.25 + wave * 0.16, lShZ: 0.28, lElX: -0.38,
            rHipX: -0.08, rHipZ: -0.14, rKneeX: 0.18, rAnkX: -0.06,
            lHipX: -0.08, lHipZ: 0.14, lKneeX: 0.18, lAnkX: -0.06,
            flapFlare: 0.12,
          },
          expr: 'happy',
          bodyOffsetY: Math.abs(Math.sin(w)) * 0.08,
        };
      }
      if (characterId === 'bruno') {
        const pump = Math.abs(Math.sin(w * 2));
        return {
          pose: {
            uRotX: -0.14 + pump * 0.16, uRotY: Math.sin(w) * 0.08,
            hRotX: -0.22 + pump * 0.1,
            rShX: -2.1 + pump * 0.55, rShZ: -0.42, rElX: -1.05 - pump * 0.35, rElZ: 0.18,
            lShX: -2.1 + pump * 0.55, lShZ: 0.42, lElX: -1.05 - pump * 0.35, lElZ: -0.18,
            rHipX: -0.16, rHipZ: -0.18, rKneeX: 0.3 + pump * 0.12, rAnkX: -0.14,
            lHipX: -0.16, lHipZ: 0.18, lKneeX: 0.3 + pump * 0.12, lAnkX: -0.14,
            flapFlare: 0.18 + pump * 0.1,
          },
          expr: pump > 0.45 ? 'shout' : 'happy',
          bodyOffsetY: (1 - pump) * 0.14,
        };
      }
      const hop = Math.max(0, Math.sin(w * 2));
      return {
        pose: {
          uRotX: -0.1, uRotY: Math.sin(w) * 0.16,
          hRotX: -0.16, hRotY: -Math.sin(w) * 0.08,
          rShX: -2.72 + hop * 0.2, rShZ: -0.48, rElX: -0.35, rElZ: 0.15,
          lShX: -2.62 + hop * 0.2, lShZ: 0.48, lElX: -0.38, lElZ: -0.15,
          rHipX: -0.28 * hop, rHipZ: -0.14, rKneeX: 0.18 + hop * 0.52, rAnkX: hop * 0.25,
          lHipX: -0.22 * hop, lHipZ: 0.14, lKneeX: 0.16 + hop * 0.48, lAnkX: hop * 0.22,
          flapFlare: 0.2 + hop * 0.22,
        },
        expr: hop > 0.5 ? 'shout' : 'happy',
        bodyOffsetY: hop * 0.34,
      };
    }
    case 'defeat': {
      const sigh = Math.sin(w);
      if (characterId === 'bruno') {
        return {
          pose: {
            uRotX: 0.24 + sigh * 0.03, uRotY: sigh * 0.04,
            hRotX: 0.34 + sigh * 0.05, hRotY: Math.sin(w * 0.5) * 0.12,
            rShX: 0.12, rShZ: -0.38, rElX: -0.78, rElZ: 0.18,
            lShX: 0.06, lShZ: 0.48, lElX: -1.16, lElZ: -0.42,
            rHipX: -0.16, rHipZ: -0.16, rKneeX: 0.32, rAnkX: -0.14,
            lHipX: -0.16, lHipZ: 0.16, lKneeX: 0.32, lAnkX: -0.14,
          },
          expr: sigh > 0.5 ? 'closed' : 'sad',
          bodyOffsetY: -0.04 + sigh * 0.015,
        };
      }
      if (characterId === 'kai') {
        return {
          pose: {
            uRotX: 0.2 + sigh * 0.025, uRotY: 0,
            hRotX: 0.28, hRotY: Math.sin(w * 1.5) * 0.26,
            rShX: 0.08, rShZ: -0.14, rElX: -0.28, rWrX: 0.18,
            lShX: 0.08, lShZ: 0.14, lElX: -0.22,
            rHipX: -0.08, rHipZ: -0.08, rKneeX: 0.16, rAnkX: -0.08,
            lHipX: -0.08, lHipZ: 0.08, lKneeX: 0.16, lAnkX: -0.08,
          },
          expr: 'sad',
          bodyOffsetY: -0.02 + sigh * 0.01,
        };
      }
      return {
        pose: {
          uRotX: 0.34 + sigh * 0.04, uRotY: sigh * 0.04,
          hRotX: 0.38 + sigh * 0.05, hRotY: Math.sin(w) * 0.14,
          rShX: 0.22, rShZ: -0.12, rElX: -0.32, rWrX: 0.25,
          lShX: 0.18, lShZ: 0.12, lElX: -0.28,
          rHipX: -0.18, rHipZ: -0.1, rKneeX: 0.34, rAnkX: -0.16,
          lHipX: -0.18, lHipZ: 0.1, lKneeX: 0.34, lAnkX: -0.16,
        },
        expr: sigh > 0.65 ? 'closed' : 'sad',
        bodyOffsetY: -0.05 + sigh * 0.015,
      };
    }
    case 'save': {
      const d = sampleDivePose(t, 'forehand', 0);
      return { pose: d.pose, expr: d.expr, bodyOffsetY: d.bodyOffsetY };
    }
    case 'dive_recovery': {
      const dr = sampleDiveRecoveryPose(t);
      return { pose: dr.pose, expr: dr.expr, bodyOffsetY: dr.bodyOffsetY };
    }
    case 'smash': {
      const s = sampleKineticSwingPose('smash', t, 1.05, 0.5);
      return { pose: s.pose, expr: s.expr, bodyOffsetY: 0 };
    }
    case 'forehand': {
      const s = sampleKineticSwingPose('forehand', t, 1.0, 0);
      return { pose: s.pose, expr: s.expr, bodyOffsetY: 0 };
    }
    case 'backhand': {
      const s = sampleKineticSwingPose('backhand', t, 1.0, 0);
      return { pose: s.pose, expr: s.expr, bodyOffsetY: 0 };
    }
    case 'jump': {
      const j = sampleJumpPose((0.5 - t) * 8, Math.sin(t * Math.PI) * 0.9);
      return { pose: j.pose, expr: j.expr, bodyOffsetY: 0 };
    }
    case 'run':
      return sampleLocomotionPose({
        phase: t,
        speedNorm: 0.9,
        localVelFwd: 10.5,
        localVelRight: 0,
        sprinting: true,
      });
    case 'shuffle': {
      const wave = Math.sin(w);
      const bounce = Math.abs(Math.sin(w * 2));
      const stepR = Math.max(0, wave);
      const stepL = Math.max(0, -wave);
      return {
        pose: {
          ...READY,
          bodyRotY: -wave * 0.08,
          bodyRotZ: wave * 0.07,
          uRotX: 0.22,
          uRotY: wave * 0.14,
          uRotZ: -wave * 0.05,
          hRotX: -0.18,
          hRotY: -wave * 0.06,
          rHipX: -0.34,
          rHipZ: -0.16 - stepR * 0.26 + stepL * 0.05,
          rKneeX: 0.56 + bounce * 0.1,
          rAnkX: -0.24 - stepR * 0.08,
          lHipX: -0.34,
          lHipZ: 0.16 + stepL * 0.26 - stepR * 0.05,
          lKneeX: 0.56 + bounce * 0.1,
          lAnkX: -0.24 - stepL * 0.08,
          flapFlare: 0.16 + bounce * 0.12,
        },
        expr: 'focus',
        bodyOffsetY: bounce * 0.035,
      };
    }
    case 'walk':
      return sampleLocomotionPose({
        phase: t,
        speedNorm: 0.34,
        localVelFwd: 4.5,
        localVelRight: 0,
        sprinting: false,
      });
    case 'bounce': {
      const push = Math.sin(w);
      const knee = Math.max(0, push) * 0.18;
      return {
        pose: {
          ...READY,
          uRotX: 0.1 + knee * 0.35,
          hRotX: 0.18 - push * 0.12,
          rShX: -0.08, rShY: 0.08, rShZ: -0.32, rElX: -0.36, rElZ: 0.14, rWrX: -0.1,
          lShX: -0.58 + push * 0.14, lShY: -0.04, lShZ: 0.22, lElX: -0.78 + push * 0.26, lElZ: -0.12, lWrX: 0.2 + push * 0.28,
          rHipX: -0.14 - knee * 0.5, rKneeX: 0.24 + knee, rAnkX: -0.1 - knee * 0.5,
          lHipX: -0.18 - knee * 0.5, lKneeX: 0.28 + knee, lAnkX: -0.1 - knee * 0.5,
        },
        expr: t >= 0.74 && t <= 0.81 ? 'blink' : 'focus',
        bodyOffsetY: -knee * 0.05,
      };
    }
    case 'standby':
    default: {
      const pulse = Math.sin(w * 2);
      const breathe = Math.sin(w);
      return {
        pose: {
          ...READY,
          bodyRotY: -breathe * 0.02,
          uRotX: (READY.uRotX ?? 0) + pulse * 0.025,
          uRotY: breathe * 0.04,
          hRotX: (READY.hRotX ?? 0) - pulse * 0.02,
          hRotY: -breathe * 0.02,
          rShX: (READY.rShX ?? 0) + pulse * 0.03,
          lShX: (READY.lShX ?? 0) + pulse * 0.03,
          rHipX: (READY.rHipX ?? 0) - pulse * 0.04,
          rKneeX: (READY.rKneeX ?? 0) + pulse * 0.07,
          rAnkX: (READY.rAnkX ?? 0) - pulse * 0.03,
          lHipX: (READY.lHipX ?? 0) - pulse * 0.04,
          lKneeX: (READY.lKneeX ?? 0) + pulse * 0.07,
          lAnkX: (READY.lAnkX ?? 0) - pulse * 0.03,
          flapFlare: Math.abs(pulse) * 0.03,
        },
        expr: t >= 0.78 && t <= 0.85 ? 'blink' : 'normal',
        bodyOffsetY: Math.max(0, -pulse) * 0.015,
      };
    }
  }
}

export function updatePonytail(rig: CharacterRig, anim: CharacterAnimId, phase: number): void {
  if (!rig.ponytail) return;
  // Desfase de fase (-0.12) para efecto básico de Overlapping Action en modos cinemáticos/showcase
  const w = (phase - 0.12) * Math.PI * 2;
  let px = 0;
  let py = 0;
  let pz = 0;
  if (anim === 'run') {
    px = 0.28 + Math.sin(w * 2) * 0.16;
    py = Math.sin(w) * 0.3;
  } else if (anim === 'walk') {
    px = 0.08 + Math.sin(w * 2) * 0.06;
    py = Math.sin(w) * 0.14;
  } else if (anim === 'shuffle') {
    px = 0.12;
    pz = Math.sin(w) * 0.3;
  } else if (anim === 'jump' || anim === 'smash') {
    px = 0.18 + Math.sin(w) * 0.38;
  } else if (anim === 'forehand') {
    py = Math.sin(w) * 0.44;
    px = 0.14;
  } else if (anim === 'backhand') {
    py = -Math.sin(w) * 0.44;
    px = 0.14;
  } else if (anim === 'save' || anim === 'dive_recovery') {
    px = 0.42;
  } else if (anim === 'victory') {
    px = 0.18 + Math.sin(w * 2) * 0.28;
    py = Math.sin(w) * 0.32;
  } else if (anim === 'defeat') {
    px = -0.18;
    pz = Math.sin(w) * 0.06;
  } else if (anim === 'intro') {
    px = 0.06;
    py = Math.sin(w) * 0.1;
  } else {
    px = Math.sin(w * 2) * 0.04;
  }
  rig.ponytail.rotation.set(px, py, pz);
}
