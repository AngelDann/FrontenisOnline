import {
  RACKET_LENGTH,
  SWING_ANIM_DURATION,
  clamp,
  getRacketDef,
  resolveRacketId,
  type PlayerState,
  type RacketId,
  type SwingSide,
} from '@frontenis/shared';
import * as THREE from 'three';
import { DEFAULT_SUN_DIRECTION } from './EnvironmentBuilder';
import { createCarbonFiberPBR } from './ProceduralTextures';
import { applySubsurfaceScattering, updateSubsurfaceScattering } from './Shaders';

function lerpVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Viewmodel en primera persona con barrido completo de pantalla:
 * - Revés: la raqueta se traslada completamente al extremo izquierdo (-0.64), cae bajo la bola,
 *   impacta al frente y termina arriba-derecha (+0.58).
 * - Derecha: arma completamente al extremo derecho (+0.64), impulsa al frente y envuelve
 *   sobre el hombro izquierdo (-0.44).
 */
export class FirstPersonRacket {
  public readonly root = new THREE.Group();
  private pivot = new THREE.Group();
  private swooshArc: THREE.Mesh;
  private swooshMat: THREE.MeshBasicMaterial;
  private frameMat: THREE.MeshStandardMaterial;
  private stringsMat: THREE.MeshBasicMaterial;
  private gripMat: THREE.MeshStandardMaterial;
  private headGroup: THREE.Group;
  private bridgeBar: THREE.Mesh;
  private currentRacketId: RacketId = 'clasica';
  private baseFrameColor = '#d9ff3f';
  private baseStringsColor = '#ecfccb';
  private bobPhase = 0;

  private readonly restPos = new THREE.Vector3(0.32, -0.46, -0.82);
  private readonly restRot = new THREE.Euler(0.32, -0.42, -0.22);

  constructor() {
    this.root.position.copy(this.restPos);
    this.root.scale.setScalar(0.86);
    this.pivot.rotation.copy(this.restRot);
    this.root.add(this.pivot);

    const carbonPBR = createCarbonFiberPBR();

    const skinMat = applySubsurfaceScattering(
      new THREE.MeshStandardMaterial({
        color: '#d8a07a',
        roughness: 0.62,
        metalness: 0.02,
      }),
      {
        cacheKey: 'fp_skin',
        color: '#e57a55',
        sunDir: DEFAULT_SUN_DIRECTION,
        power: 3.0,
        scale: 0.34,
        distortion: 0.3,
        wrap: 0.25,
        ambient: 0.08,
      },
    );
    const bandMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.88,
    });
    this.gripMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      normalMap: carbonPBR.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.86,
    });
    this.frameMat = new THREE.MeshStandardMaterial({
      color: '#d9ff3f',
      normalMap: carbonPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: carbonPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.35,
    });
    this.stringsMat = new THREE.MeshBasicMaterial({
      color: '#ecfccb',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.29, 8, 12), skinMat);
    arm.position.set(0.04, -0.25, 0.14);
    arm.rotation.set(0.65, -0.1, 0.18);
    this.pivot.add(arm);

    const wristband = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.068, 14), bandMat);
    wristband.position.set(0.015, -0.09, 0.04);
    wristband.rotation.set(0.65, -0.1, 0.18);
    this.pivot.add(wristband);

    const handleLen = RACKET_LENGTH * 0.41;
    const headRadiusY = RACKET_LENGTH * 0.25;
    const headRadiusX = 0.13;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.021, handleLen, 10),
      this.gripMat,
    );
    handle.position.set(0, 0.08, 0);
    this.pivot.add(handle);

    const throatL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.018), this.frameMat);
    throatL.position.set(-0.032, handleLen / 2 + 0.11, 0);
    throatL.rotation.z = 0.38;
    this.pivot.add(throatL);

    const throatR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.018), this.frameMat);
    throatR.position.set(0.032, handleLen / 2 + 0.11, 0);
    throatR.rotation.z = -0.38;
    this.pivot.add(throatR);

    const headCenterY = handleLen / 2 + 0.11 + headRadiusY;

    this.bridgeBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.022, 0.022),
      this.frameMat,
    );
    this.bridgeBar.position.set(0, handleLen / 2 + 0.155, 0);
    this.bridgeBar.visible = false;
    this.pivot.add(this.bridgeBar);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, headCenterY, 0);
    this.pivot.add(this.headGroup);

    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(headRadiusY, 0.015, 10, 28),
      this.frameMat,
    );
    frame.scale.set(headRadiusX / headRadiusY, 1, 1);
    this.headGroup.add(frame);

    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(headRadiusY - 0.01, 24),
      this.stringsMat,
    );
    strings.scale.set(headRadiusX / headRadiusY, 1, 1);
    this.headGroup.add(strings);

    const lineMat = new THREE.LineBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.42,
    });
    const gridPoints: THREE.Vector3[] = [];
    for (let i = -3; i <= 3; i++) {
      const gx = i * 0.03;
      const halfH = Math.sqrt(Math.max(0, 1 - (gx / headRadiusX) ** 2)) * (headRadiusY - 0.01);
      gridPoints.push(
        new THREE.Vector3(gx, -halfH, 0.002),
        new THREE.Vector3(gx, halfH, 0.002),
      );
    }
    for (let j = -4; j <= 4; j++) {
      const gy = j * 0.032;
      const halfW = Math.sqrt(Math.max(0, 1 - (gy / headRadiusY) ** 2)) * (headRadiusX - 0.01);
      gridPoints.push(
        new THREE.Vector3(-halfW, gy, 0.002),
        new THREE.Vector3(halfW, gy, 0.002),
      );
    }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPoints);
    this.headGroup.add(new THREE.LineSegments(gridGeo, lineMat));

    // Arco de estela luminoso en 1P
    this.swooshMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.swooshArc = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.38, 22, 1, 0, Math.PI * 0.85),
      this.swooshMat,
    );
    this.swooshArc.position.set(0, 0.28, -0.08);
    this.swooshArc.visible = false;
    this.root.add(this.swooshArc);

    this.root.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setSunDirection(sunDir: THREE.Vector3): void {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => updateSubsurfaceScattering(m, { sunDir }));
        } else if (mat) {
          updateSubsurfaceScattering(mat, { sunDir });
        }
      }
    });
  }

  public sync(
    player: PlayerState | undefined,
    effectActive: boolean,
    dt: number,
    expectedReadySide: SwingSide | 'either' = 'either',
  ): void {
    if (!this.root.visible || !player) return;

    const resolvedRacket = resolveRacketId(player.racketId);
    if (resolvedRacket !== this.currentRacketId) {
      this.currentRacketId = resolvedRacket;
      const def = getRacketDef(resolvedRacket);
      this.baseFrameColor = def.visual.accentCss;
      this.baseStringsColor = def.visual.stringsCss;
      this.gripMat.color.setHex(def.visual.gripHex);
      this.headGroup.scale.set(
        def.visual.headScaleX,
        def.visual.headScaleY,
        def.visual.frameThickness,
      );
      this.bridgeBar.visible = Boolean(def.visual.hasBridgeBar || def.visual.throatStyle === 'heavy');
    }

    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      this.bobPhase += dt * (6.2 + speed * (player.sprinting ? 1.25 : 0.9));
    }
    const bobX = speed > 0.35 ? Math.sin(this.bobPhase) * (player.sprinting ? 0.026 : 0.016) : 0;
    const bobY = speed > 0.35 ? Math.abs(Math.cos(this.bobPhase)) * (player.sprinting ? 0.032 : 0.02) : 0;

    const isWhiff = player.wrongSideTimer > 0.55;
    const recoveryRatio =
      player.landingRecoveryTimer > 0 && player.landingRecoveryDuration > 0
        ? clamp(player.landingRecoveryTimer / player.landingRecoveryDuration, 0, 1)
        : 0;
    const diveRecoveryRatio =
      player.diveRecoveryTimer > 0 && player.diveRecoveryDuration > 0
        ? clamp(player.diveRecoveryTimer / player.diveRecoveryDuration, 0, 1)
        : 0;

    if (player.isDiving) {
      this.frameMat.color.set('#fb7185');
      this.stringsMat.color.set('#fda4af');
      this.stringsMat.opacity = 0.72;
    } else if (player.swingTimer > 0 && isWhiff) {
      this.frameMat.color.set('#fb7185');
      this.stringsMat.color.set('#fb7185');
      this.stringsMat.opacity = 0.55;
    } else if (player.swingTimer > 0 && (player.lastSwingQuality === 'remate' || player.isJumping)) {
      this.frameMat.color.set('#fb7185');
      this.stringsMat.color.set('#facc15');
      this.stringsMat.opacity = 0.78;
    } else if (player.isJumping) {
      this.frameMat.color.set('#facc15');
      this.stringsMat.color.set('#fde047');
      this.stringsMat.opacity = 0.64;
    } else if (player.chargeActive && player.chargeLevel >= 0.85) {
      this.frameMat.color.set('#facc15');
      this.stringsMat.color.set('#fde047');
      this.stringsMat.opacity = 0.65;
    } else if (effectActive) {
      this.frameMat.color.set('#67e8f9');
      this.stringsMat.color.set('#67e8f9');
      this.stringsMat.opacity = 0.56;
    } else if (
      (player.swingTimer > 0 && player.swingSide === 'backhand') ||
      (player.chargeActive && player.swingSide === 'backhand')
    ) {
      this.frameMat.color.set('#38bdf8');
      this.stringsMat.color.set('#bae6fd');
      this.stringsMat.opacity = 0.52;
    } else {
      this.frameMat.color.set(this.baseFrameColor);
      this.stringsMat.color.set(this.baseStringsColor);
      this.stringsMat.opacity = 0.34;
    }

    if (player.isDiving) {
      // Vista 1P: raqueta estirada al frente y baja para rascar la pelota del suelo
      this.swooshArc.visible = player.swingTimer > 0;
      this.swooshMat.color.set('#fb7185');
      this.swooshMat.opacity = player.swingTimer > 0 ? 0.52 : 0;
      const isBackhand = player.swingSide === 'backhand';
      const lerp = Math.min(1, dt * 16);
      this.root.position.x = lerpVal(this.root.position.x, isBackhand ? -0.28 : 0.28, lerp);
      this.root.position.y = lerpVal(this.root.position.y, -0.58, lerp);
      this.root.position.z = lerpVal(this.root.position.z, -1.02, lerp);
      this.pivot.rotation.x = lerpVal(this.pivot.rotation.x, 0.78, lerp);
      this.pivot.rotation.y = lerpVal(this.pivot.rotation.y, isBackhand ? 0.55 : -0.55, lerp);
      this.pivot.rotation.z = lerpVal(this.pivot.rotation.z, isBackhand ? -0.82 : 0.82, lerp);
    } else if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1);
      const arc = Math.sin(p * Math.PI);
      const isBackhand = player.swingSide === 'backhand';
      const isAlta = player.swingType === 'alta';
      const isSmash = (player.lastSwingQuality === 'remate' || player.isJumping) && !isWhiff;
      const whiffWobble = isWhiff ? Math.sin(p * Math.PI * 3) * 0.14 : 0;

      this.swooshArc.visible = true;

      if (isSmash) {
        if (p < 0.28) {
          const w = p / 0.28;
          this.root.position.set(
            lerpVal(this.restPos.x, isBackhand ? -0.22 : 0.28, w) + bobX,
            lerpVal(this.restPos.y, 0.24, w) + bobY,
            lerpVal(this.restPos.z, -0.72, w),
          );
          this.pivot.rotation.set(lerpVal(this.restRot.x, -1.25, w), this.restRot.y, this.restRot.z);
        } else {
          const k = (p - 0.28) / 0.72;
          this.root.position.set(
            lerpVal(isBackhand ? -0.22 : 0.28, isBackhand ? 0.34 : -0.3, k) + bobX,
            lerpVal(0.24, -0.58, k) + bobY,
            lerpVal(-0.72, -1.04, Math.sin(k * Math.PI)),
          );
          this.pivot.rotation.set(
            lerpVal(-1.25, 0.95, k),
            lerpVal(this.restRot.y, isBackhand ? -0.9 : 0.9, k),
            lerpVal(this.restRot.z, isBackhand ? 0.65 : -0.65, k),
          );
        }
        this.swooshMat.color.set('#facc15');
        this.swooshMat.opacity = 0.75 * arc;
        this.swooshArc.scale.set(isBackhand ? -1.25 : 1.25, 1.25, 1);
        this.swooshArc.rotation.z = (isBackhand ? 0.7 : -0.7) - p * 1.2;
      } else if (isBackhand) {
        // REVÉS 1P COMPLETO: extremo izquierdo (-0.64) -> drop -> contacto centro-izq -> terminación alta derecha (+0.58)
        let tx: number;
        let ty: number;
        let tz: number;
        let rx: number;
        let ry: number;
        let rz: number;
        if (p < 0.22) {
          const w = p / 0.22;
          tx = lerpVal(this.root.position.x, -0.64, w) + bobX;
          ty = lerpVal(this.restPos.y, -0.44, w) + bobY;
          tz = lerpVal(this.restPos.z, -0.76, w);
          rx = lerpVal(this.restRot.x, 0.12, w);
          ry = lerpVal(this.restRot.y, 1.55, w);
          rz = lerpVal(this.restRot.z, -1.12, w);
        } else if (p < 0.54) {
          const k = (p - 0.22) / 0.32;
          tx = lerpVal(-0.64, -0.04, k) + bobX;
          ty = lerpVal(-0.44, isAlta ? -0.1 : -0.26, k) + bobY;
          tz = lerpVal(-0.76, -1.04, Math.sin(k * Math.PI * 0.5));
          rx = lerpVal(0.12, isAlta ? -0.82 : -0.48, k);
          ry = lerpVal(1.55, 0.05, k);
          rz = lerpVal(-1.12, 0.05, k);
        } else {
          const f = (p - 0.54) / 0.46;
          tx = lerpVal(-0.04, 0.58, f) + bobX;
          ty = lerpVal(isAlta ? -0.1 : -0.26, isAlta ? 0.26 : 0.14, f) + bobY;
          tz = lerpVal(-1.04, -0.78, f);
          rx = lerpVal(isAlta ? -0.82 : -0.48, isAlta ? -1.18 : -0.82, f);
          ry = lerpVal(0.05, -1.15, f);
          rz = lerpVal(0.05, 0.92, f);
        }
        this.root.position.set(tx, ty, tz);
        this.pivot.rotation.set(rx, ry, rz + whiffWobble);

        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#38bdf8');
        this.swooshMat.opacity = (isWhiff ? 0.34 : 0.62) * arc;
        this.swooshArc.scale.set(-1.15, 1.15, 1);
        this.swooshArc.rotation.z = Math.PI * 0.18 + p * 1.15;
      } else {
        // DERECHA 1P COMPLETA: extremo derecho (+0.64) -> drop -> contacto centro-der -> terminación sobre hombro izq (-0.44)
        let tx: number;
        let ty: number;
        let tz: number;
        let rx: number;
        let ry: number;
        let rz: number;
        if (p < 0.22) {
          const w = p / 0.22;
          tx = lerpVal(this.root.position.x, 0.64, w) + bobX;
          ty = lerpVal(this.restPos.y, -0.42, w) + bobY;
          tz = lerpVal(this.restPos.z, -0.66, w);
          rx = lerpVal(this.restRot.x, 0.48, w);
          ry = lerpVal(this.restRot.y, -1.15, w);
          rz = lerpVal(this.restRot.z, 0.82, w);
        } else if (p < 0.54) {
          const k = (p - 0.22) / 0.32;
          tx = lerpVal(0.64, 0.06, k) + bobX;
          ty = lerpVal(-0.42, isAlta ? -0.1 : -0.26, k) + bobY;
          tz = lerpVal(-0.66, -1.04, Math.sin(k * Math.PI * 0.5));
          rx = lerpVal(0.48, isAlta ? -0.82 : -0.48, k);
          ry = lerpVal(-1.15, 0.05, k);
          rz = lerpVal(0.82, -0.05, k);
        } else {
          const f = (p - 0.54) / 0.46;
          tx = lerpVal(0.06, -0.44, f) + bobX;
          ty = lerpVal(isAlta ? -0.1 : -0.26, isAlta ? 0.26 : 0.16, f) + bobY;
          tz = lerpVal(-1.04, -0.74, f);
          rx = lerpVal(isAlta ? -0.82 : -0.48, isAlta ? -1.15 : -0.78, f);
          ry = lerpVal(0.05, 1.25, f);
          rz = lerpVal(-0.05, -0.95, f);
        }
        this.root.position.set(tx, ty, tz);
        this.pivot.rotation.set(rx, ry, rz + whiffWobble);

        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#d9ff3f');
        this.swooshMat.opacity = (isWhiff ? 0.34 : 0.62) * arc;
        this.swooshArc.scale.set(1.15, 1.15, 1);
        this.swooshArc.rotation.z = -Math.PI * 0.18 - p * 1.15;
      }
    } else if (player.chargeActive || player.serveCharging) {
      // Carga progresiva del golpe (mueve la raqueta hasta el extremo izquierdo en Revés o extremo derecho en Derecha)
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const isBackhand = player.swingSide === 'backhand';
      const c = clamp(player.chargeLevel || 0.45, 0.2, 1);
      const tremor = c >= 0.88 ? Math.sin(performance.now() * 0.055) * 0.012 : 0;
      const lerp = Math.min(1, dt * 13);

      const targetX = isBackhand
        ? lerpVal(this.restPos.x, -0.62, c) + tremor
        : lerpVal(this.restPos.x, 0.64, c) + tremor;
      const targetY = lerpVal(this.restPos.y, -0.34, c) + bobY;
      const targetZ = isBackhand
        ? lerpVal(this.restPos.z, -0.74, c)
        : lerpVal(this.restPos.z, -0.64, c);

      this.root.position.x = lerpVal(this.root.position.x, targetX, lerp);
      this.root.position.y = lerpVal(this.root.position.y, targetY, lerp);
      this.root.position.z = lerpVal(this.root.position.z, targetZ, lerp);

      const targetRx = isBackhand ? lerpVal(this.restRot.x, 0.18, c) : lerpVal(this.restRot.x, 0.52, c);
      const targetRy = isBackhand ? lerpVal(this.restRot.y, 1.48, c) : lerpVal(this.restRot.y, -1.12, c);
      const targetRz = isBackhand ? lerpVal(this.restRot.z, -1.06, c) : lerpVal(this.restRot.z, 0.78, c);

      this.pivot.rotation.x = lerpVal(this.pivot.rotation.x, targetRx, lerp);
      this.pivot.rotation.y = lerpVal(this.pivot.rotation.y, targetRy, lerp);
      this.pivot.rotation.z = lerpVal(this.pivot.rotation.z, targetRz, lerp);
    } else {
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const readyBackhand = expectedReadySide === 'backhand';
      const readyForehand = expectedReadySide === 'forehand';
      const airLiftY = player.isJumping ? 0.16 : 0;
      const recoveryDropY =
        recoveryRatio > 0 ? -0.15 * recoveryRatio : diveRecoveryRatio > 0 ? -0.24 * diveRecoveryRatio : 0;
      const targetX =
        this.restPos.x + bobX + (readyBackhand ? -0.66 : readyForehand ? 0.14 : 0);
      const targetY = this.restPos.y + bobY + (effectActive ? 0.03 : 0) + airLiftY + recoveryDropY;
      const targetZ = this.restPos.z - (effectActive ? 0.04 : 0) + (player.isJumping ? 0.08 : 0);
      const lerp = Math.min(1, dt * 11);
      this.root.position.x = lerpVal(this.root.position.x, targetX, lerp);
      this.root.position.y = lerpVal(this.root.position.y, targetY, lerp);
      this.root.position.z = lerpVal(this.root.position.z, targetZ, lerp);

      const tiltX = player.isJumping
        ? -0.45
        : recoveryRatio > 0
          ? 0.35 * recoveryRatio
          : diveRecoveryRatio > 0
            ? 0.48 * diveRecoveryRatio
            : 0;
      const tiltY = effectActive ? -0.35 : readyBackhand ? 1.15 : readyForehand ? -0.32 : 0;
      const tiltZ = effectActive ? -0.18 : readyBackhand ? -0.62 : readyForehand ? 0.25 : 0;
      this.pivot.rotation.x = lerpVal(this.pivot.rotation.x, this.restRot.x + tiltX, lerp);
      this.pivot.rotation.y = lerpVal(this.pivot.rotation.y, this.restRot.y + tiltY, lerp);
      this.pivot.rotation.z = lerpVal(this.pivot.rotation.z, this.restRot.z + tiltZ, lerp);
    }
  }

  public dispose(): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        if (obj.geometry && !geos.has(obj.geometry)) {
          geos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const m = obj.material;
        if (Array.isArray(m)) {
          m.forEach((mm) => {
            if (!mats.has(mm)) {
              mats.add(mm);
              mm.dispose();
            }
          });
        } else if (m && !mats.has(m)) {
          mats.add(m);
          m.dispose();
        }
      }
    });
  }
}
