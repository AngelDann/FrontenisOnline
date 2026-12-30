import type { CharacterId } from '@frontenis/shared';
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
  | 'intro'
  | 'victory'
  | 'defeat';

interface Pose {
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

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOutCubic = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

type Keyframe = Pose & { t: number };

function sampleKeyframes(keys: Keyframe[], t: number): Pose {
  if (t <= keys[0].t) return keys[0];
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1];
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

const READY: Pose = {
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

const WALK_KEYS: Keyframe[] = [
  { t: 0.0, bodyRotY: 0.04, bodyRotZ: 0.015, uRotX: 0.08, uRotY: -0.06, hRotX: -0.06, hRotY: 0.04, rShX: -0.26, rShY: 0.26, rShZ: -0.26, rElX: -0.96, rElZ: 0.28, rWrX: -0.02, rWrZ: 0.14, lShX: -0.34, lShZ: 0.22, lElX: -0.62, lElZ: -0.14, rHipX: -0.44, rHipZ: -0.06, rKneeX: 0.08, rAnkX: -0.24, lHipX: 0.32, lHipZ: 0.06, lKneeX: 0.22, lAnkX: 0.26, flapFlare: 0.08 },
  { t: 0.14, bodyRotY: 0.03, bodyRotZ: 0.025, uRotX: 0.1, uRotY: -0.04, hRotX: -0.07, hRotY: 0.02, rShX: -0.3, rShY: 0.26, rShZ: -0.25, rElX: -1.0, rElZ: 0.28, rWrX: -0.02, rWrZ: 0.14, lShX: -0.18, lShZ: 0.22, lElX: -0.52, lElZ: -0.14, rHipX: -0.26, rHipZ: -0.06, rKneeX: 0.38, rAnkX: -0.12, lHipX: 0.22, lHipZ: 0.06, lKneeX: 0.52, lAnkX: 0.18, flapFlare: 0.05 },
  { t: 0.28, bodyRotY: 0, bodyRotZ: 0.01, uRotX: 0.08, uRotY: 0, hRotX: -0.06, hRotY: 0, rShX: -0.34, rShY: 0.28, rShZ: -0.24, rElX: -1.05, rElZ: 0.3, rWrX: -0.02, rWrZ: 0.14, lShX: 0.04, lShZ: 0.22, lElX: -0.44, lElZ: -0.14, rHipX: -0.06, rHipZ: -0.06, rKneeX: 0.16, rAnkX: -0.1, lHipX: -0.24, lHipZ: 0.06, lKneeX: 0.72, lAnkX: 0.08, flapFlare: 0.04 },
  { t: 0.42, bodyRotY: -0.03, bodyRotZ: -0.01, uRotX: 0.09, uRotY: 0.05, hRotX: -0.07, hRotY: -0.03, rShX: -0.4, rShY: 0.28, rShZ: -0.23, rElX: -1.1, rElZ: 0.3, rWrX: -0.02, rWrZ: 0.14, lShX: 0.22, lShZ: 0.22, lElX: -0.38, lElZ: -0.14, rHipX: 0.26, rHipZ: -0.06, rKneeX: 0.14, rAnkX: 0.28, lHipX: -0.38, lHipZ: 0.06, lKneeX: 0.24, lAnkX: -0.18, flapFlare: 0.08 },
  { t: 0.5, bodyRotY: -0.04, bodyRotZ: -0.015, uRotX: 0.08, uRotY: 0.06, hRotX: -0.06, hRotY: -0.04, rShX: -0.42, rShY: 0.3, rShZ: -0.22, rElX: -1.12, rElZ: 0.32, rWrX: -0.02, rWrZ: 0.14, lShX: 0.26, lShZ: 0.22, lElX: -0.34, lElZ: -0.14, rHipX: 0.32, rHipZ: -0.06, rKneeX: 0.22, rAnkX: 0.26, lHipX: -0.44, lHipZ: 0.06, lKneeX: 0.08, lAnkX: -0.24, flapFlare: 0.08 },
  { t: 0.64, bodyRotY: -0.03, bodyRotZ: -0.025, uRotX: 0.1, uRotY: 0.04, hRotX: -0.07, hRotY: -0.02, rShX: -0.38, rShY: 0.28, rShZ: -0.23, rElX: -1.08, rElZ: 0.3, rWrX: -0.02, rWrZ: 0.14, lShX: 0.14, lShZ: 0.22, lElX: -0.4, lElZ: -0.14, rHipX: 0.22, rHipZ: -0.06, rKneeX: 0.52, rAnkX: 0.18, lHipX: -0.26, lHipZ: 0.06, lKneeX: 0.38, lAnkX: -0.12, flapFlare: 0.05 },
  { t: 0.78, bodyRotY: 0, bodyRotZ: -0.01, uRotX: 0.08, uRotY: 0, hRotX: -0.06, hRotY: 0, rShX: -0.34, rShY: 0.28, rShZ: -0.24, rElX: -1.05, rElZ: 0.3, rWrX: -0.02, rWrZ: 0.14, lShX: -0.06, lShZ: 0.22, lElX: -0.48, lElZ: -0.14, rHipX: -0.24, rHipZ: -0.06, rKneeX: 0.72, rAnkX: 0.08, lHipX: -0.06, lHipZ: 0.06, lKneeX: 0.16, lAnkX: -0.1, flapFlare: 0.04 },
  { t: 0.92, bodyRotY: 0.03, bodyRotZ: 0.01, uRotX: 0.09, uRotY: -0.05, hRotX: -0.07, hRotY: 0.03, rShX: -0.28, rShY: 0.26, rShZ: -0.25, rElX: -0.98, rElZ: 0.28, rWrX: -0.02, rWrZ: 0.14, lShX: -0.26, lShZ: 0.22, lElX: -0.58, lElZ: -0.14, rHipX: -0.38, rHipZ: -0.06, rKneeX: 0.24, rAnkX: -0.18, lHipX: 0.26, lHipZ: 0.06, lKneeX: 0.14, lAnkX: 0.28, flapFlare: 0.08 },
  { t: 1.0, bodyRotY: 0.04, bodyRotZ: 0.015, uRotX: 0.08, uRotY: -0.06, hRotX: -0.06, hRotY: 0.04, rShX: -0.26, rShY: 0.26, rShZ: -0.26, rElX: -0.96, rElZ: 0.28, rWrX: -0.02, rWrZ: 0.14, lShX: -0.34, lShZ: 0.22, lElX: -0.62, lElZ: -0.14, rHipX: -0.44, rHipZ: -0.06, rKneeX: 0.08, rAnkX: -0.24, lHipX: 0.32, lHipZ: 0.06, lKneeX: 0.22, lAnkX: 0.26, flapFlare: 0.08 },
];

const FOREHAND_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  { t: 0.26, ...READY, bodyRotY: -0.68, uRotX: 0.14, uRotY: -0.84, uRotZ: 0.06, hRotX: -0.08, hRotY: 1.44, rShX: 0.38, rShY: -0.32, rShZ: -1.04, rElX: -0.52, rElZ: 0.14, rWrX: 0.16, rWrZ: -0.16, lShX: -1.12, lShY: 0.18, lShZ: 0.26, lElX: -0.18, lElZ: -0.06, rHipX: -0.36, rHipZ: -0.16, rKneeX: 0.62, rAnkX: -0.26, lHipX: -0.16, lHipZ: 0.16, lKneeX: 0.32, lAnkX: -0.16, flapFlare: 0.22 },
  { t: 0.38, ...READY, bodyRotY: -0.05, uRotX: 0.16, uRotY: -0.56, uRotZ: 0.05, hRotX: -0.08, hRotY: 0.62, rShX: 0.46, rShY: -0.18, rShZ: -1.22, rElX: -0.22, rElZ: 0.06, rWrX: 0.36, rWrZ: -0.24, lShX: -0.82, lShY: 0.28, lShZ: 0.54, lElX: -0.78, lElZ: -0.18, rHipX: -0.3, rHipZ: -0.14, rKneeX: 0.5, rAnkX: -0.08, lHipX: -0.28, lHipZ: 0.14, lKneeX: 0.46, lAnkX: -0.18, flapFlare: 0.34 },
  { t: 0.5, ...READY, bodyRotY: 0.18, uRotX: 0.16, uRotY: 0.24, uRotZ: -0.06, hRotX: -0.08, hRotY: -0.38, rShX: -1.16, rShY: 0.12, rShZ: -0.44, rElX: -0.28, rElZ: 0.1, rWrX: -0.04, rWrZ: 0.06, lShX: -0.38, lShY: 0.22, lShZ: 0.54, lElX: -1.22, lElZ: -0.24, rHipX: -0.1, rHipZ: -0.12, rKneeX: 0.3, rAnkX: 0.24, lHipX: -0.42, lHipZ: 0.14, lKneeX: 0.6, lAnkX: -0.18, flapFlare: 0.4 },
  { t: 0.68, ...READY, bodyRotY: 0.34, uRotX: 0.08, uRotY: 0.78, uRotZ: -0.1, hRotX: -0.04, hRotY: -0.96, rShX: -2.14, rShY: 0.56, rShZ: 0.72, rElX: -1.24, rElZ: 0.36, rWrX: -0.28, rWrY: 0.2, rWrZ: 0.28, lShX: 0.14, lShZ: 0.4, lElX: -1.12, rHipX: -0.04, rHipZ: -0.1, rKneeX: 0.24, rAnkX: 0.38, lHipX: -0.4, lHipZ: 0.14, lKneeX: 0.54, lAnkX: -0.14, flapFlare: 0.28 },
  { t: 1.0, ...READY },
];

const BACKHAND_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  { t: 0.26, ...READY, bodyRotY: 0.62, uRotX: 0.18, uRotY: 1.02, uRotZ: -0.06, hRotX: -0.1, hRotY: -1.52, rShX: -0.56, rShY: 0.64, rShZ: 0.94, rElX: -0.88, rElZ: 0.2, rWrX: 0.14, rWrZ: -0.14, lShX: -0.84, lShY: -0.26, lShZ: -0.18, lElX: -0.96, lElZ: -0.22, rHipX: -0.46, rHipY: -0.24, rHipZ: 0.1, rKneeX: 0.68, rAnkX: -0.22, lHipX: -0.16, lHipZ: 0.16, lKneeX: 0.4, lAnkX: -0.22, flapFlare: 0.24 },
  { t: 0.4, ...READY, bodyRotY: 0.3, uRotX: 0.16, uRotY: 0.52, uRotZ: -0.04, hRotX: -0.08, hRotY: -0.76, rShX: -0.98, rShY: 0.34, rShZ: 0.5, rElX: -0.32, rElZ: 0.1, lShX: -0.34, lShZ: 0.34, lElX: -0.58, rHipX: -0.48, rHipY: -0.16, rHipZ: 0.06, rKneeX: 0.64, rAnkX: -0.16, lHipX: -0.18, lHipZ: 0.16, lKneeX: 0.38, lAnkX: -0.12, flapFlare: 0.36 },
  { t: 0.51, ...READY, bodyRotY: -0.04, uRotX: 0.14, uRotY: -0.08, uRotZ: 0.04, hRotX: -0.08, hRotY: 0.16, rShX: -1.16, rShY: -0.14, rShZ: 0, rElX: -0.04, rElZ: 0.02, rWrX: -0.06, rWrY: -0.1, rWrZ: 0.06, lShX: 0.68, lShY: -0.22, lShZ: 0.58, lElX: -0.22, lElZ: -0.08, rHipX: -0.5, rHipY: -0.1, rHipZ: 0.02, rKneeX: 0.62, rAnkX: -0.12, lHipX: -0.08, lHipZ: 0.14, lKneeX: 0.3, lAnkX: 0.24, flapFlare: 0.42 },
  { t: 0.7, ...READY, bodyRotY: -0.18, uRotX: 0.04, uRotY: -0.46, uRotZ: 0.08, hRotX: -0.04, hRotY: 0.62, rShX: -2.02, rShY: -0.48, rShZ: -0.78, rElX: -0.16, rElZ: 0.06, rWrX: -0.12, rWrZ: 0.18, lShX: 0.88, lShY: -0.28, lShZ: 0.64, lElX: -0.18, rHipX: -0.42, rHipZ: -0.06, rKneeX: 0.52, rAnkX: -0.1, lHipX: -0.04, lHipZ: 0.14, lKneeX: 0.24, lAnkX: 0.32, flapFlare: 0.3 },
  { t: 1.0, ...READY },
];

const SMASH_KEYS: Keyframe[] = [
  { t: 0, ...READY },
  { t: 0.28, ...READY, bodyRotY: -0.82, uRotX: -0.22, uRotY: -0.46, uRotZ: 0.18, hRotX: -0.52, hRotY: 0.92, rShX: -1.86, rShY: -0.52, rShZ: -1.24, rElX: -1.52, rElY: 0.24, rElZ: 0.3, rWrX: 0.28, rWrZ: -0.2, lShX: -2.72, lShY: -0.1, lShZ: 0.18, lElX: -0.08, lElZ: -0.04, rHipX: -0.34, rHipZ: -0.14, rKneeX: 0.62, rAnkX: -0.26, lHipX: -0.12, lHipZ: 0.16, lKneeX: 0.24, lAnkX: -0.1, flapFlare: 0.26 },
  { t: 0.49, ...READY, bodyRotX: 0.1, bodyRotY: -0.12, uRotX: 0.18, uRotY: 0.16, uRotZ: -0.1, hRotX: -0.3, hRotY: -0.18, rShX: -2.28, rShY: 0.16, rShZ: -0.14, rElX: -0.06, rElZ: 0.04, rWrX: -0.38, rWrY: 0.52, rWrZ: 0.2, lShX: -0.32, lShY: 0.12, lShZ: 0.52, lElX: -1.02, rHipX: -0.22, rKneeX: 0.34, rAnkX: 0.36, lHipX: -0.32, lKneeX: 0.46, lAnkX: 0.28, flapFlare: 0.52 },
  { t: 0.72, ...READY, bodyRotX: 0.14, bodyRotY: 0.36, uRotX: 0.44, uRotY: 0.68, uRotZ: -0.16, hRotX: -0.36, hRotY: -0.78, rShX: -0.06, rShY: 0.58, rShZ: 0.72, rElX: -0.78, rElZ: 0.34, rWrX: -0.26, rWrY: 0.34, rWrZ: 0.24, lShX: 0.58, lShZ: 0.48, lElX: -0.44, rHipX: -0.62, rHipZ: -0.08, rKneeX: 0.76, rAnkX: -0.14, lHipX: 0.12, lHipZ: 0.14, lKneeX: 0.34, lAnkX: 0.22, flapFlare: 0.42 },
  { t: 1.0, ...READY },
];

const CHEST_DIVE_POSE: Pose = {
  ...READY,
  bodyRotX: 1.42,
  bodyRotY: 0,
  bodyRotZ: 0,
  uRotX: 0.02,
  uRotY: 0,
  hRotX: -1.12,
  hRotY: 0,
  rShX: -3.0,
  rShY: 0,
  rShZ: 0.04,
  rElX: -0.04,
  rElZ: 0.72,
  rWrX: 1.52,
  rWrY: -0.78,
  rWrZ: 0,
  lShX: -3.0,
  lShY: 0,
  lShZ: -0.04,
  lElX: -0.04,
  lElZ: -0.72,
  lWrX: 0,
  lWrY: 0,
  lWrZ: 0,
  rHipX: 0.1,
  rHipZ: -0.08,
  rKneeX: 0.16,
  rAnkX: 0.56,
  lHipX: 0.12,
  lHipZ: 0.08,
  lKneeX: 0.2,
  lAnkX: 0.58,
  flapFlare: 0.48,
};

function lerpAngle(cur: number, target: number, alpha: number): number {
  return cur + (target - cur) * alpha;
}

export function applyRigPose(rig: CharacterRig, p: Pose, alpha: number): void {
  const { bodyGroup, upperBody, headGroup, joints, rightHipFlap, leftHipFlap } = rig;
  const a = clamp(alpha, 0, 1);

  bodyGroup.rotation.x = lerpAngle(bodyGroup.rotation.x, p.bodyRotX ?? 0, a);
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
        // Pose heroica: raqueta al hombro y cadera relajada
        return {
          pose: {
            uRotX: 0.02, uRotY: -0.18 + sway * 0.06, uRotZ: 0.04,
            hRotX: -0.04, hRotY: 0.2 + sway * 0.05,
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
        // Pose técnica: raqueta al frente equilibrada
        return {
          pose: {
            uRotX: 0.05, uRotY: 0.12 + sway * 0.05,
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
        // Pose muro/veterano: brazos firmes y postura amplia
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
      // Pelotari: pose atlética con rebote listo y sonrisa confiada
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
        // Alba: pose heroica alzando la raqueta al cielo + puño firme
        const pump = Math.sin(w * 2);
        return {
          pose: {
            uRotX: -0.1, uRotY: Math.sin(w) * 0.12,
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
        // Kai: celebración elegante girando la raqueta y alzando la mano
        const wave = Math.sin(w);
        return {
          pose: {
            uRotX: -0.06, uRotY: wave * 0.18,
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
        // Bruno: doble puño bombeando de campeón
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
      // Pelotari: saltos alegres con ambos brazos en V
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
        // Bruno: manos en cadera, cabeza gacha, respiración pesada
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
        // Kai: hombros caídos y negando suavemente con la cabeza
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
      // Pelotari / Alba: encorvado, cabeza gacha, brazos y raqueta colgando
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
    case 'save':
      return {
        pose: CHEST_DIVE_POSE,
        expr: 'closed',
        bodyOffsetY: 0.24,
      };
    case 'smash':
      return {
        pose: sampleKeyframes(SMASH_KEYS, t),
        expr: t >= 0.36 && t <= 0.68 ? 'shout' : 'focus',
        bodyOffsetY: 0,
      };
    case 'forehand':
      return {
        pose: sampleKeyframes(FOREHAND_KEYS, t),
        expr: t >= 0.34 && t <= 0.66 ? 'effort' : 'focus',
        bodyOffsetY: 0,
      };
    case 'backhand':
      return {
        pose: sampleKeyframes(BACKHAND_KEYS, t),
        expr: t >= 0.34 && t <= 0.68 ? 'effort' : 'focus',
        bodyOffsetY: 0,
      };
    case 'jump':
      return {
        pose: {
          ...READY,
          uRotX: 0.06,
          rShX: -2.05, rShZ: -0.38, rElX: -0.68,
          lShX: -1.62, lShZ: 0.36, lElX: -0.52,
          rHipX: -0.52, rKneeX: 0.98, rAnkX: 0.36,
          lHipX: -0.44, lKneeX: 0.86, lAnkX: 0.32,
          flapFlare: 0.4,
        },
        expr: 'effort',
        bodyOffsetY: 0,
      };
    case 'run': {
      const s = Math.sin(w);
      const c = Math.cos(w);
      const rKnee = Math.max(0, Math.sin(w - 0.9)) * 1.16 + 0.18;
      const lKnee = Math.max(0, Math.sin(w + Math.PI - 0.9)) * 1.16 + 0.18;
      return {
        pose: {
          bodyRotX: 0.21,
          bodyRotY: s * 0.11,
          bodyRotZ: s * 0.03,
          uRotX: 0.04 + Math.abs(c) * 0.03,
          uRotY: -s * 0.22,
          uRotZ: -s * 0.04,
          hRotX: -0.23,
          hRotY: s * 0.1,
          // Contralateral arms!
          rShX: -0.2 + s * 0.26,
          rShY: -0.14,
          rShZ: -0.34,
          rElX: -0.96 - Math.max(0, -s) * 0.18,
          rElZ: -0.04,
          rWrX: 0.18,
          rWrY: 0.12,
          rWrZ: -0.16,
          lShX: -0.18 - s * 0.84,
          lShZ: 0.22,
          lElX: -1.32 - Math.max(0, s) * 0.2,
          lElZ: -0.12,
          rHipX: -0.22 - s * 0.8,
          rHipZ: -0.06,
          rKneeX: rKnee,
          rAnkX: -0.1 + s * 0.28,
          lHipX: -0.22 + s * 0.8,
          lHipZ: 0.06,
          lKneeX: lKnee,
          lAnkX: -0.1 - s * 0.28,
          flapFlare: 0.18 + Math.abs(s) * 0.2,
        },
        expr: 'effort',
        bodyOffsetY: Math.pow(Math.abs(Math.cos(w)), 1.6) * 0.07,
      };
    }
    case 'shuffle': {
      const wave = Math.sin(w);
      const bounce = Math.abs(Math.sin(w * 2));
      const stepR = Math.max(0, wave);
      const stepL = Math.max(0, -wave);
      return {
        pose: {
          ...READY,
          bodyRotZ: wave * 0.06,
          uRotX: 0.22,
          uRotZ: -wave * 0.04,
          hRotX: -0.18,
          rHipX: -0.32,
          rHipZ: -0.16 - stepR * 0.24 + stepL * 0.05,
          rKneeX: 0.54 + bounce * 0.08,
          rAnkX: -0.24,
          lHipX: -0.32,
          lHipZ: 0.16 + stepL * 0.24 - stepR * 0.05,
          lKneeX: 0.54 + bounce * 0.08,
          lAnkX: -0.24,
          flapFlare: 0.16 + bounce * 0.1,
        },
        expr: 'focus',
        bodyOffsetY: bounce * 0.04,
      };
    }
    case 'walk':
      return {
        pose: sampleKeyframes(WALK_KEYS, t),
        expr: t >= 0.42 && t <= 0.49 ? 'blink' : 'normal',
        bodyOffsetY: Math.abs(Math.cos(w)) * 0.035,
      };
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
          uRotX: (READY.uRotX ?? 0) + pulse * 0.025,
          uRotY: breathe * 0.025,
          hRotX: (READY.hRotX ?? 0) - pulse * 0.02,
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
  const w = phase * Math.PI * 2;
  let px = 0;
  let py = 0;
  let pz = 0;
  if (anim === 'run') {
    px = 0.24 + Math.sin(w * 2) * 0.14;
    py = Math.sin(w) * 0.26;
  } else if (anim === 'walk') {
    px = 0.08 + Math.sin(w * 2) * 0.06;
    py = Math.sin(w) * 0.12;
  } else if (anim === 'shuffle') {
    px = 0.12;
    pz = Math.sin(w) * 0.28;
  } else if (anim === 'jump' || anim === 'smash') {
    px = 0.18 + Math.sin(w) * 0.36;
  } else if (anim === 'forehand') {
    py = Math.sin(w) * 0.42;
    px = 0.14;
  } else if (anim === 'backhand') {
    py = -Math.sin(w) * 0.42;
    px = 0.14;
  } else if (anim === 'save') {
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
