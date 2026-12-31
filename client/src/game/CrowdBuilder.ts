import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CourtTheme, GraphicsQuality, LightingPreset } from '../lib/storage';

export type CrowdReactionKind =
  | 'hard_hit'
  | 'smash'
  | 'jump_smash'
  | 'save'
  | 'chapa'
  | 'pasa'
  | 'cheer'
  | 'groan'
  | 'ovation';

export interface CrowdHandle {
  group: THREE.Group;
  update(dt: number, elapsedTime: number): void;
  setPreset(preset: LightingPreset): void;
  setQuality(quality: GraphicsQuality): void;
  triggerReaction(kind: CrowdReactionKind, intensity?: number, originZ?: number): void;
  setBallFocus(x: number, y: number, z: number, rallyCount: number): void;
  dispose(): void;
}

interface CrowdStyle {
  riserColor: string;
  benchColor: string;
  railColor: string;
  accentColor: string | null;
  accentColor2?: string;
  bodyPalette: string[];
  headPalette: string[];
  neonK?: Record<LightingPreset, number>;
}

const STYLES: Record<CourtTheme, CrowdStyle> = {
  clasica: {
    riserColor: '#7b8794',
    benchColor: '#2563eb',
    railColor: '#475569',
    accentColor: '#facc15',
    bodyPalette: ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#f97316', '#ec4899', '#e2e8f0', '#06b6d4', '#8b5cf6'],
    headPalette: ['#f8fafc', '#fde68a', '#fed7aa', '#e2e8f0', '#f1f5f9'],
  },
  pelotari: {
    riserColor: '#1f1a18',
    benchColor: '#3a2419',
    railColor: '#2e2927',
    accentColor: '#ff6a00',
    bodyPalette: ['#ff6a00', '#f59e0b', '#dc2626', '#27272a', '#fb923c', '#facc15', '#52525b', '#ea580c'],
    headPalette: ['#f5f5f4', '#fed7aa', '#fde68a', '#e7e5e4'],
    neonK: { morning: 0.45, golden: 0.9, night: 1.35, rain: 1.2, snow: 0.8 },
  },
  alba: {
    riserColor: '#525256',
    benchColor: '#737378',
    railColor: '#2c2c30',
    accentColor: '#facc15',
    bodyPalette: ['#e5e7eb', '#1f2937', '#ef4444', '#facc15', '#3b82f6', '#10b981', '#a855f7', '#52525b'],
    headPalette: ['#f4f4f5', '#e4e4e7', '#fde68a', '#d4d4d8'],
  },
  kai: {
    riserColor: '#1b123b',
    benchColor: '#312e81',
    railColor: '#3b2f6b',
    accentColor: '#22d3ee',
    accentColor2: '#ec4899',
    bodyPalette: ['#22d3ee', '#ec4899', '#a78bfa', '#38bdf8', '#f472b6', '#c084fc', '#e0f2fe', '#facc15'],
    headPalette: ['#f0f9ff', '#fae8ff', '#ede9fe', '#e0f2fe'],
    neonK: { morning: 0.45, golden: 0.9, night: 1.3, rain: 1.2, snow: 0.85 },
  },
  bruno: {
    riserColor: '#4a5234',
    benchColor: '#6b6342',
    railColor: '#363d28',
    accentColor: '#d6c57a',
    bodyPalette: ['#556b2f', '#8c7a54', '#3f4f2a', '#a3a36f', '#c2b280', '#4d5d53', '#d6c57a', '#2f3a21'],
    headPalette: ['#f5f0e1', '#e7dfc6', '#d6cbb0', '#ece6d5'],
  },
};

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTranslatedBox(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return geo;
}

interface EggData {
  x: number;
  baseY: number;
  z: number;
  scale: number;
  phase: number;
  speed: number;
  swayAmp: number;
  jumpAmp: number;
  bodyTilt: number;
  headOffY: number;
}

/**
 * Construye dos módulos de gradas abiertas a lo largo del lateral derecho
 * (geometría estática fusionada en 4–5 draw calls) con público instanciado de 2 óvalos ("huevitos").
 */
export function buildCrowdAndBleachers(theme: CourtTheme): CrowdHandle {
  const group = new THREE.Group();
  const style = STYLES[theme];
  const rand = rng(theme === 'clasica' ? 101 : theme === 'pelotari' ? 202 : theme === 'alba' ? 303 : theme === 'kai' ? 404 : 505);

  const riserMat = new THREE.MeshStandardMaterial({
    color: style.riserColor,
    roughness: 0.88,
    metalness: 0.12,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    color: style.benchColor,
    roughness: 0.62,
    metalness: 0.15,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: style.railColor,
    roughness: 0.42,
    metalness: 0.65,
  });

  const accentMats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }> = [];
  const accentMatByHex = new Map<string, THREE.MeshBasicMaterial>();
  const accentGeosByHex = new Map<string, THREE.BoxGeometry[]>();

  const getAccentMat = (hex: string) => {
    let mat = accentMatByHex.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: hex });
      accentMatByHex.set(hex, mat);
      if (style.neonK) {
        accentMats.push({ mat, base: new THREE.Color(hex) });
      }
    }
    return mat;
  };

  const riserGeos: THREE.BoxGeometry[] = [];
  const benchGeos: THREE.BoxGeometry[] = [];
  const railGeos: THREE.BoxGeometry[] = [];

  // Posiciones de las 2 gradas: detrás de la reja (14.65) y postes de luz (15.0)
  const banks: Array<{ zStart: number; zEnd: number }> = [
    { zStart: 4.4, zEnd: 19.6 },
    { zStart: 22.0, zEnd: 37.6 },
  ];
  const baseX = 16.0;
  const rows = 4;
  const rowDepth = 0.86;
  const rowRise = 0.64;
  const startY = 0.5;

  const eggs: EggData[] = [];
  const bodyColors: THREE.Color[] = [];
  const headColors: THREE.Color[] = [];

  for (const bank of banks) {
    const len = bank.zEnd - bank.zStart;
    const zMid = (bank.zStart + bank.zEnd) * 0.5;

    for (let r = 0; r < rows; r++) {
      const rx = baseX + r * rowDepth;
      const topY = startY + r * rowRise;

      riserGeos.push(makeTranslatedBox(rowDepth + 0.04, topY, len, rx + rowDepth * 0.5, topY * 0.5, zMid));
      benchGeos.push(makeTranslatedBox(0.42, 0.09, len - 0.16, rx + 0.36, topY + 0.16, zMid));

      if (style.accentColor) {
        const hex = r % 2 === 1 && style.accentColor2 ? style.accentColor2 : style.accentColor;
        getAccentMat(hex);
        let list = accentGeosByHex.get(hex);
        if (!list) {
          list = [];
          accentGeosByHex.set(hex, list);
        }
        list.push(makeTranslatedBox(0.05, 0.06, len, rx - 0.01, topY - 0.03, zMid));
      }

      const seatStep = 0.96;
      for (let z = bank.zStart + 0.55; z <= bank.zEnd - 0.55; z += seatStep) {
        if (rand() > 0.78) continue;

        const scale = 0.9 + rand() * 0.22;
        const bodyH = 0.29 * scale;
        eggs.push({
          x: rx + 0.38 + (rand() - 0.5) * 0.08,
          baseY: topY + 0.18 + bodyH * 0.88,
          z: z + (rand() - 0.5) * 0.18,
          scale,
          phase: rand() * Math.PI * 2,
          speed: 2.0 + rand() * 2.4,
          swayAmp: 0.04 + rand() * 0.05,
          jumpAmp: 0.03 + rand() * 0.045,
          bodyTilt: (rand() - 0.5) * 0.1,
          headOffY: bodyH * 0.98 + 0.145 * scale,
        });
        bodyColors.push(
          new THREE.Color(style.bodyPalette[Math.floor(rand() * style.bodyPalette.length)]),
        );
        headColors.push(
          new THREE.Color(style.headPalette[Math.floor(rand() * style.headPalette.length)]),
        );
      }
    }

    const backX = baseX + rows * rowDepth - 0.06;
    const backTopY = startY + (rows - 1) * rowRise;
    const railH = 0.95;
    railGeos.push(makeTranslatedBox(0.06, 0.06, len, backX, backTopY + railH, zMid));
    railGeos.push(makeTranslatedBox(0.04, 0.04, len, backX, backTopY + railH * 0.5, zMid));

    const postCount = 6;
    for (let i = 0; i <= postCount; i++) {
      const pz = bank.zStart + (i / postCount) * len;
      railGeos.push(makeTranslatedBox(0.06, railH, 0.06, backX, backTopY + railH * 0.5, pz));
    }

    for (const sz of [bank.zStart + 0.05, bank.zEnd - 0.05]) {
      for (let r = 0; r < rows; r++) {
        const rx = baseX + r * rowDepth;
        const topY = startY + r * rowRise;
        railGeos.push(makeTranslatedBox(0.05, 0.72, 0.05, rx + 0.12, topY + 0.36, sz));
      }
    }
  }

  const ownedGeos: THREE.BufferGeometry[] = [];
  const mergeAndDispose = (geos: THREE.BoxGeometry[]): THREE.BufferGeometry => {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    ownedGeos.push(merged);
    return merged;
  };

  const risersMesh = new THREE.Mesh(mergeAndDispose(riserGeos), riserMat);
  risersMesh.castShadow = true;
  risersMesh.receiveShadow = true;
  group.add(risersMesh);

  const benchesMesh = new THREE.Mesh(mergeAndDispose(benchGeos), benchMat);
  benchesMesh.castShadow = true;
  benchesMesh.receiveShadow = true;
  group.add(benchesMesh);

  const railsMesh = new THREE.Mesh(mergeAndDispose(railGeos), railMat);
  group.add(railsMesh);

  for (const [hex, geos] of accentGeosByHex.entries()) {
    const mat = accentMatByHex.get(hex)!;
    const stripMesh = new THREE.Mesh(mergeAndDispose(geos), mat);
    stripMesh.userData.skipGtao = true;
    group.add(stripMesh);
  }

  // Geometrías de los 2 óvalos ("huevitos") con 8×6 segmentos (~3x menos triángulos, idénticos a 15–30 m)
  const bodyGeo = new THREE.SphereGeometry(0.22, 8, 6);
  bodyGeo.scale(0.86, 1.35, 1.0);

  const headGeo = new THREE.SphereGeometry(0.15, 8, 6);
  headGeo.scale(0.95, 1.12, 0.95);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.55,
    metalness: 0.04,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.42,
    metalness: 0.02,
  });

  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, eggs.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, eggs.length);
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  // Las cabezas pequeñas encima de cuerpos que ya proyectan sombra no necesitan shadow pass extra
  heads.castShadow = false;
  heads.receiveShadow = false;
  bodies.frustumCulled = false;
  heads.frustumCulled = false;

  for (let i = 0; i < eggs.length; i++) {
    bodies.setColorAt(i, bodyColors[i]);
    heads.setColorAt(i, headColors[i]);
  }
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();

  let activeReaction: CrowdReactionKind | null = null;
  let reactionElapsed = 0;
  let reactionDuration = 0;
  let reactionIntensity = 0;
  let reactionOriginZ = 18;
  let ballX = 5;
  let ballY = 2;
  let ballZ = 18;
  let tension = 0;
  let targetTension = 0;
  let smoothBallZ = 18;
  let smoothBallY = 2;
  let smoothBallX = 5;
  let idleAccumDt = 0;
  let isMediumQuality = false;
  let isPerfQuality = false;
  let lastElapsedTime = 0;

  const REACTION_DURATIONS: Record<CrowdReactionKind, number> = {
    hard_hit: 0.72,
    smash: 1.35,
    jump_smash: 1.95,
    save: 1.45,
    chapa: 1.5,
    pasa: 0.95,
    cheer: 2.8,
    groan: 2.35,
    ovation: 4.6,
  };

  const updatePoses = (dt: number, elapsedTime: number, force = false) => {
    // En reposo (sin reacción activa), actualizar a 30 Hz (24 Hz en medium) ahorra >50 % CPU y GPU uploads
    if (!force && !activeReaction) {
      idleAccumDt += dt;
      const interval = isMediumQuality ? 0.042 : 0.032;
      if (idleAccumDt < interval) return;
      dt = idleAccumDt;
      idleAccumDt = 0;
    } else {
      idleAccumDt = 0;
    }

    const lerpK = Math.min(1, dt * 6.5);
    smoothBallX += (ballX - smoothBallX) * lerpK;
    smoothBallY += (ballY - smoothBallY) * lerpK;
    smoothBallZ += (ballZ - smoothBallZ) * lerpK;
    tension += (targetTension - tension) * Math.min(1, dt * 2.2);

    if (activeReaction) {
      reactionElapsed += dt;
      if (reactionElapsed / reactionDuration >= 1) {
        activeReaction = null;
      }
    }

    for (let i = 0; i < eggs.length; i++) {
      const e = eggs[i];
      const distFromOrigin = Math.abs(e.z - reactionOriginZ);
      const waveDelay = distFromOrigin * 0.022;
      const localRxTime = reactionElapsed - waveDelay;
      const localProgress = activeReaction ? Math.max(0, Math.min(1, localRxTime / reactionDuration)) : 0;
      const localEnv =
        activeReaction && localRxTime > 0
          ? Math.min(1, localRxTime / 0.1) * Math.pow(1 - localProgress, 1.25) * reactionIntensity
          : 0;

      const speedMult = 1 + tension * 0.95;
      const bob = Math.abs(Math.sin(elapsedTime * e.speed * speedMult + e.phase)) * e.jumpAmp * (1 + tension * 0.9);
      const sway = Math.sin(elapsedTime * (e.speed * 0.55 * speedMult) + e.phase * 1.3) * e.swayAmp * (1 + tension * 0.55);

      let extraY = 0;
      let leanZ = tension * 0.12;
      let tiltX = sway;
      let headPitch = 0;
      let headShakeYaw = 0;
      let squashY = 1;
      let squashXZ = 1;

      if (activeReaction && localEnv > 0.001) {
        switch (activeReaction) {
          case 'hard_hit': {
            const hop = Math.abs(Math.sin(localRxTime * 11.5 + e.phase * 0.5)) * 0.18 * localEnv;
            extraY += hop;
            leanZ += 0.2 * localEnv;
            squashY = 1 + hop * 0.5;
            squashXZ = 1 - hop * 0.22;
            break;
          }
          case 'smash':
          case 'jump_smash': {
            const isJump = activeReaction === 'jump_smash';
            const jumpFreq = isJump ? 12.8 : 11.0;
            const jumpHeight = isJump ? 0.44 : 0.28;
            const s = Math.sin(localRxTime * jumpFreq + e.phase * 0.4);
            const hop = Math.abs(s) * jumpHeight * localEnv;
            extraY += hop;
            const stretch = (Math.abs(s) - 0.45) * 0.22 * localEnv;
            squashY = 1 + stretch;
            squashXZ = 1 - stretch * 0.48;
            leanZ += (isJump ? 0.26 : 0.18) * localEnv;
            tiltX += Math.sin(localRxTime * 14 + e.phase) * 0.18 * localEnv;
            break;
          }
          case 'save': {
            if (localRxTime < 0.26) {
              const pop = Math.sin((localRxTime / 0.26) * Math.PI) * 0.34 * reactionIntensity;
              extraY += pop;
              leanZ += 0.28 * reactionIntensity;
              squashY = 1 + pop * 0.55;
              squashXZ = 1 - pop * 0.28;
            } else {
              const clapBounce = Math.abs(Math.sin(localRxTime * 15.5 + e.phase * 0.7)) * 0.2 * localEnv;
              extraY += clapBounce;
              tiltX += Math.sin(localRxTime * 16 + e.phase) * 0.14 * localEnv;
            }
            break;
          }
          case 'cheer':
          case 'ovation': {
            const isOvation = activeReaction === 'ovation';
            const amp = isOvation ? 0.5 : 0.36;
            const freq = isOvation ? 11.5 : 10.2;
            const wavePhase = e.z * 0.38 - elapsedTime * (isOvation ? 6.2 : 5.0);
            const waveBoost = 0.65 + 0.35 * Math.max(0, Math.sin(wavePhase));
            const s = Math.sin(elapsedTime * freq + e.phase);
            const hop = Math.abs(s) * amp * localEnv * waveBoost;
            extraY += hop;
            const stretch = (Math.abs(s) - 0.42) * 0.24 * localEnv;
            squashY = 1 + stretch;
            squashXZ = 1 - stretch * 0.5;
            tiltX += Math.sin(elapsedTime * 8.5 + e.phase) * (isOvation ? 0.22 : 0.16) * localEnv;
            leanZ += Math.sin(wavePhase) * 0.18 * localEnv + 0.1 * localEnv;
            headShakeYaw = Math.sin(elapsedTime * 9 + e.phase) * 0.28 * localEnv;
            break;
          }
          case 'groan':
          case 'chapa':
          case 'pasa': {
            const slumpAmt = activeReaction === 'groan' ? 0.15 : activeReaction === 'chapa' ? 0.13 : 0.06;
            extraY -= slumpAmt * localEnv;
            squashY = 1 - slumpAmt * 0.72 * localEnv;
            squashXZ = 1 + slumpAmt * 0.42 * localEnv;
            leanZ -= (activeReaction === 'pasa' ? 0.06 : 0.18) * localEnv;
            headPitch = (activeReaction === 'pasa' ? -0.18 : -0.34) * localEnv;
            headShakeYaw = Math.sin(localRxTime * (activeReaction === 'groan' ? 7.5 : 9.2) + e.phase) *
              (activeReaction === 'pasa' ? 0.18 : 0.36) * localEnv;
            break;
          }
        }
      }

      const dz = smoothBallZ - e.z;
      const dx = Math.max(2.0, e.x - smoothBallX);
      const lookYaw = Math.max(-0.62, Math.min(0.62, -Math.atan2(dz, dx) * 0.85));
      const lookPitch = Math.max(-0.22, Math.min(0.28, (smoothBallY - e.baseY) * 0.05));

      const finalY = e.baseY + bob + extraY;

      dummy.position.set(e.x, finalY, e.z);
      dummy.rotation.set(tiltX, 0, e.bodyTilt + sway * 0.4 + leanZ);
      dummy.scale.set(e.scale * squashXZ, e.scale * squashY, e.scale * squashXZ);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);

      const headBob = Math.sin(elapsedTime * e.speed * 1.1 * speedMult + e.phase + 0.4) * 0.015;
      const leanOffsetX = -Math.sin(leanZ) * e.headOffY * 0.65;
      dummy.position.set(
        e.x - 0.02 + leanOffsetX,
        finalY + e.headOffY * squashY + headBob,
        e.z,
      );
      dummy.rotation.set(
        tiltX * 1.15,
        lookYaw + headShakeYaw + Math.sin(elapsedTime * 0.8 + e.phase) * 0.08,
        e.bodyTilt * 0.5 + leanZ * 0.6 + lookPitch + headPitch,
      );
      dummy.scale.setScalar(e.scale);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };

  updatePoses(0.016, 0, true);
  group.add(bodies);
  group.add(heads);

  return {
    group,
    update(dt, elapsedTime) {
      lastElapsedTime = elapsedTime;
      if (isPerfQuality) return;
      updatePoses(dt, elapsedTime, false);
    },
    setQuality(quality) {
      const wasPerf = isPerfQuality;
      isMediumQuality = quality === 'medium';
      isPerfQuality = quality === 'performance';
      bodies.visible = !isPerfQuality;
      heads.visible = !isPerfQuality;
      bodies.castShadow = quality === 'ultra' || quality === 'high';
      if (wasPerf && !isPerfQuality) {
        updatePoses(0.016, lastElapsedTime, true);
      }
    },
    triggerReaction(kind, intensity = 0.85, originZ) {
      const priority: Record<CrowdReactionKind, number> = {
        pasa: 1,
        hard_hit: 2,
        smash: 3,
        save: 4,
        chapa: 4,
        jump_smash: 5,
        groan: 5,
        cheer: 6,
        ovation: 7,
      };
      if (
        activeReaction &&
        priority[kind] < priority[activeReaction] &&
        reactionElapsed / reactionDuration < 0.65
      ) {
        return;
      }
      activeReaction = kind;
      reactionElapsed = 0;
      reactionDuration = REACTION_DURATIONS[kind];
      reactionIntensity = Math.min(1.25, Math.max(0.35, intensity));
      reactionOriginZ = originZ ?? smoothBallZ;
    },
    setBallFocus(x, y, z, rallyCount) {
      ballX = x;
      ballY = y;
      ballZ = z;
      targetTension = Math.min(1, Math.max(0, (rallyCount - 2) / 10));
    },
    setPreset(preset) {
      if (style.neonK) {
        const k = style.neonK[preset];
        for (const a of accentMats) {
          a.mat.color.copy(a.base).multiplyScalar(k);
        }
      }
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      bodyGeo.dispose();
      headGeo.dispose();
      bodyMat.dispose();
      headMat.dispose();
      riserMat.dispose();
      benchMat.dispose();
      railMat.dispose();
      for (const mat of accentMatByHex.values()) mat.dispose();
    },
  };
}
