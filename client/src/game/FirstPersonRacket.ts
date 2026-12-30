import { RACKET_LENGTH, clamp, type PlayerState, type SwingSide } from '@frontenis/shared';
import * as THREE from 'three';

/**
 * Viewmodel en primera persona: antebrazo + muñequera + raqueta oficial (0.68 m)
 * montado directamente en la cámara para vista desde 1.53 m (persona de 1.65 m).
 */
export class FirstPersonRacket {
  public readonly root = new THREE.Group();
  private pivot = new THREE.Group();
  private swooshArc: THREE.Mesh;
  private swooshMat: THREE.MeshBasicMaterial;
  private frameMat: THREE.MeshStandardMaterial;
  private stringsMat: THREE.MeshBasicMaterial;
  private bobPhase = 0;

  private readonly restPos = new THREE.Vector3(0.32, -0.46, -0.82);
  private readonly restRot = new THREE.Euler(0.32, -0.42, -0.22);

  constructor() {
    this.root.position.copy(this.restPos);
    this.root.scale.setScalar(0.86);
    this.pivot.rotation.copy(this.restRot);
    this.root.add(this.pivot);

    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d7a27e',
      roughness: 0.72,
      flatShading: true,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.85,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.8,
    });
    this.frameMat = new THREE.MeshStandardMaterial({
      color: '#d9ff3f',
      roughness: 0.32,
      metalness: 0.15,
    });
    this.stringsMat = new THREE.MeshBasicMaterial({
      color: '#ecfccb',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });

    // Antebrazo derecho entrando desde esquina inferior derecha
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.36, 0.085), skinMat);
    arm.position.set(0.04, -0.24, 0.14);
    arm.rotation.set(0.65, -0.1, 0.18);
    this.pivot.add(arm);

    // Muñequera deportiva
    const wristband = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.065, 0.095), bandMat);
    wristband.position.set(0.015, -0.09, 0.04);
    wristband.rotation.set(0.65, -0.1, 0.18);
    this.pivot.add(wristband);

    // Raqueta oficial 0.68 m (escala real)
    const handleLen = RACKET_LENGTH * 0.41;
    const headRadiusY = RACKET_LENGTH * 0.25;
    const headRadiusX = 0.13;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.021, handleLen, 10),
      gripMat,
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

    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(headRadiusY, 0.015, 10, 28),
      this.frameMat,
    );
    frame.scale.set(headRadiusX / headRadiusY, 1, 1);
    frame.position.set(0, headCenterY, 0);
    this.pivot.add(frame);

    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(headRadiusY - 0.01, 24),
      this.stringsMat,
    );
    strings.scale.set(headRadiusX / headRadiusY, 1, 1);
    strings.position.set(0, headCenterY, 0);
    this.pivot.add(strings);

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
        new THREE.Vector3(gx, headCenterY - halfH, 0.002),
        new THREE.Vector3(gx, headCenterY + halfH, 0.002),
      );
    }
    for (let j = -4; j <= 4; j++) {
      const gy = j * 0.032;
      const halfW = Math.sqrt(Math.max(0, 1 - (gy / headRadiusY) ** 2)) * (headRadiusX - 0.01);
      gridPoints.push(
        new THREE.Vector3(-halfW, headCenterY + gy, 0.002),
        new THREE.Vector3(halfW, headCenterY + gy, 0.002),
      );
    }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPoints);
    this.pivot.add(new THREE.LineSegments(gridGeo, lineMat));

    // Arco de estela luminoso en 1P para Derecha / Revés / Remate / Fallo
    this.swooshMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.swooshArc = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.36, 20, 1, 0, Math.PI * 0.78),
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

  public sync(
    player: PlayerState | undefined,
    effectActive: boolean,
    dt: number,
    expectedReadySide: SwingSide | 'either' = 'either',
  ): void {
    if (!this.root.visible || !player) return;

    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      this.bobPhase += dt * (6.2 + speed * 0.9);
    }
    const bobX = speed > 0.35 ? Math.sin(this.bobPhase) * 0.016 : 0;
    const bobY = speed > 0.35 ? Math.abs(Math.cos(this.bobPhase)) * 0.02 : 0;

    const isWhiff = player.wrongSideTimer > 0.55;

    if (player.swingTimer > 0 && isWhiff) {
      this.frameMat.color.set('#fb7185');
      this.stringsMat.color.set('#fb7185');
      this.stringsMat.opacity = 0.55;
    } else if (player.swingTimer > 0 && player.lastSwingQuality === 'remate') {
      this.frameMat.color.set('#fb7185');
      this.stringsMat.color.set('#facc15');
      this.stringsMat.opacity = 0.7;
    } else if (effectActive) {
      this.frameMat.color.set('#67e8f9');
      this.stringsMat.color.set('#67e8f9');
      this.stringsMat.opacity = 0.56;
    } else if (player.swingTimer > 0 && player.swingSide === 'backhand') {
      this.frameMat.color.set('#38bdf8');
      this.stringsMat.color.set('#bae6fd');
      this.stringsMat.opacity = 0.5;
    } else {
      this.frameMat.color.set('#d9ff3f');
      this.stringsMat.color.set('#ecfccb');
      this.stringsMat.opacity = 0.32;
    }

    if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / 0.28, 0, 1);
      const arc = Math.sin(p * Math.PI);
      const isBackhand = player.swingSide === 'backhand';
      const isAlta = player.swingType === 'alta';
      const isSmash = player.lastSwingQuality === 'remate' && !isWhiff;
      const whiffWobble = isWhiff ? Math.sin(p * Math.PI * 3) * 0.14 : 0;

      this.swooshArc.visible = true;

      if (isSmash) {
        this.root.position.set(
          this.restPos.x - (isBackhand ? 0.36 : 0.08) * arc + bobX,
          this.restPos.y + 0.36 - p * 0.36 + bobY,
          this.restPos.z - arc * 0.22,
        );
        this.pivot.rotation.set(
          this.restRot.x - 1.38 + p * 1.95,
          this.restRot.y + (isBackhand ? -0.95 : 0.95) * arc,
          this.restRot.z + (isBackhand ? -0.55 : 0.55) * arc,
        );
        this.swooshMat.color.set('#facc15');
        this.swooshMat.opacity = 0.72 * arc;
        this.swooshArc.scale.set(isBackhand ? -1.2 : 1.2, 1.2, 1);
        this.swooshArc.rotation.z = (isBackhand ? 0.6 : -0.6) - p * 1.1;
      } else if (isBackhand) {
        // Revés en 2 fases: cruza suavemente a la izquierda y barre hacia la derecha
        let tx: number;
        let ty: number;
        let tz: number;
        let rx: number;
        let ry: number;
        let rz: number;
        if (p < 0.28) {
          const w = p / 0.28;
          tx = this.restPos.x + (-0.34 - this.restPos.x) * w + bobX;
          ty = this.restPos.y + w * 0.05 + bobY;
          tz = this.restPos.z - w * 0.04;
          rx = this.restRot.x - w * 0.16;
          ry = this.restRot.y + (1.35 - this.restRot.y) * w;
          rz = this.restRot.z + (-0.95 - this.restRot.z) * w;
        } else {
          const k = (p - 0.28) / 0.72;
          tx = -0.34 + (0.42 - -0.34) * k + bobX;
          ty = this.restPos.y + 0.05 + Math.sin(k * Math.PI) * (isAlta ? 0.22 : 0.08) + bobY;
          tz = this.restPos.z - 0.04 - Math.sin(k * Math.PI) * 0.16;
          rx = this.restRot.x - 0.16 - Math.sin(k * Math.PI) * (isAlta ? 1.05 : 0.62);
          ry = 1.35 + (-1.05 - 1.35) * k;
          rz = -0.95 + (0.75 - -0.95) * k;
        }
        this.root.position.set(tx, ty, tz);
        this.pivot.rotation.set(rx, ry, rz + whiffWobble);

        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#38bdf8');
        this.swooshMat.opacity = (isWhiff ? 0.34 : 0.58) * arc;
        this.swooshArc.scale.set(-1, 1, 1);
        this.swooshArc.rotation.z = Math.PI * 0.15 + p * 0.9;
      } else {
        // Derecha en 2 fases: abre ancho a la derecha y cruza hacia la izquierda
        let tx: number;
        let ty: number;
        let tz: number;
        let rx: number;
        let ry: number;
        let rz: number;
        if (p < 0.28) {
          const w = p / 0.28;
          tx = this.restPos.x + (0.52 - this.restPos.x) * w + bobX;
          ty = this.restPos.y + w * 0.06 + bobY;
          tz = this.restPos.z + w * 0.06;
          rx = this.restRot.x + w * 0.12;
          ry = this.restRot.y + (-0.95 - this.restRot.y) * w;
          rz = this.restRot.z + (0.65 - this.restRot.z) * w;
        } else {
          const k = (p - 0.28) / 0.72;
          tx = 0.52 + (-0.18 - 0.52) * k + bobX;
          ty = this.restPos.y + 0.06 + Math.sin(k * Math.PI) * (isAlta ? 0.24 : 0.09) + bobY;
          tz = this.restPos.z + 0.06 - Math.sin(k * Math.PI) * 0.22;
          rx = this.restRot.x + 0.12 - Math.sin(k * Math.PI) * (isAlta ? 1.15 : 0.72);
          ry = -0.95 + (1.15 - -0.95) * k;
          rz = 0.65 + (-0.85 - 0.65) * k;
        }
        this.root.position.set(tx, ty, tz);
        this.pivot.rotation.set(rx, ry, rz + whiffWobble);

        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#d9ff3f');
        this.swooshMat.opacity = (isWhiff ? 0.34 : 0.58) * arc;
        this.swooshArc.scale.set(1, 1, 1);
        this.swooshArc.rotation.z = -Math.PI * 0.15 - p * 0.9;
      }
    } else if (player.serveCharging) {
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const chargeSide = player.swingSide === 'backhand' ? -1 : 1;
      const lerp = Math.min(1, dt * 12);
      const targetX = this.restPos.x + chargeSide * 0.14 + (chargeSide < 0 ? -0.28 : 0);
      const targetY = this.restPos.y + 0.1;
      const targetZ = this.restPos.z + 0.16;
      this.root.position.x += (targetX - this.root.position.x) * lerp;
      this.root.position.y += (targetY - this.root.position.y) * lerp;
      this.root.position.z += (targetZ - this.root.position.z) * lerp;
      this.pivot.rotation.x += (this.restRot.x + 0.45 - this.pivot.rotation.x) * lerp;
      this.pivot.rotation.y += (this.restRot.y - chargeSide * 0.85 - this.pivot.rotation.y) * lerp;
      this.pivot.rotation.z += (this.restRot.z + chargeSide * 0.4 - this.pivot.rotation.z) * lerp;
    } else {
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const readyBackhand = expectedReadySide === 'backhand';
      const readyForehand = expectedReadySide === 'forehand';
      const targetX =
        this.restPos.x + bobX + (readyBackhand ? -0.34 : readyForehand ? 0.08 : 0);
      const targetY = this.restPos.y + bobY + (effectActive ? 0.03 : 0);
      const targetZ = this.restPos.z - (effectActive ? 0.04 : 0);
      const lerp = Math.min(1, dt * 12);
      this.root.position.x += (targetX - this.root.position.x) * lerp;
      this.root.position.y += (targetY - this.root.position.y) * lerp;
      this.root.position.z += (targetZ - this.root.position.z) * lerp;

      const tilt = effectActive ? -0.35 : readyBackhand ? 0.55 : readyForehand ? -0.2 : 0;
      const rollTilt = effectActive ? 0.18 : readyBackhand ? 0.25 : 0;
      this.pivot.rotation.x += (this.restRot.x - this.pivot.rotation.x) * lerp;
      this.pivot.rotation.y += (this.restRot.y + tilt - this.pivot.rotation.y) * lerp;
      this.pivot.rotation.z += (this.restRot.z - rollTilt - this.pivot.rotation.z) * lerp;
    }
  }
}
