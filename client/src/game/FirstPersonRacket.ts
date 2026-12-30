import { RACKET_LENGTH, type PlayerState } from '@frontenis/shared';
import * as THREE from 'three';

/**
 * Viewmodel en primera persona: antebrazo + muñequera + raqueta oficial (0.68 m)
 * montado directamente en la cámara para vista desde 1.53 m (persona de 1.65 m).
 */
export class FirstPersonRacket {
  public readonly root = new THREE.Group();
  private pivot = new THREE.Group();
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
    const handleLen = RACKET_LENGTH * 0.41; // ~0.28 m
    const headRadiusY = RACKET_LENGTH * 0.25; // ~0.17 m (altura cabeza 0.34 m)
    const headRadiusX = 0.13;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.021, handleLen, 10),
      gripMat,
    );
    handle.position.set(0, 0.08, 0);
    this.pivot.add(handle);

    // Garganta en V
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

    // Líneas sutiles de encordado para realismo visual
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

    this.root.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public sync(
    player: PlayerState | undefined,
    effectActive: boolean,
    dt: number,
  ): void {
    if (!this.root.visible || !player) return;

    // Balanceo natural al correr
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      this.bobPhase += dt * (6.2 + speed * 0.9);
    }
    const bobX = speed > 0.35 ? Math.sin(this.bobPhase) * 0.016 : 0;
    const bobY = speed > 0.35 ? Math.abs(Math.cos(this.bobPhase)) * 0.02 : 0;

    // Brillo cian reactivo al Efecto +
    if (effectActive) {
      this.frameMat.color.set('#67e8f9');
      this.stringsMat.color.set('#67e8f9');
      this.stringsMat.opacity = 0.56;
    } else {
      this.frameMat.color.set('#d9ff3f');
      this.stringsMat.color.set('#ecfccb');
      this.stringsMat.opacity = 0.32;
    }

    if (player.swingTimer > 0) {
      const p = 1 - player.swingTimer / 0.28;
      const arc = Math.sin(p * Math.PI);
      const sideSign = player.swingSide === 'forehand' ? 1 : -1;
      const isAlta = player.swingType === 'alta';

      this.root.position.set(
        this.restPos.x - sideSign * arc * 0.24 + bobX,
        this.restPos.y + arc * (isAlta ? 0.24 : 0.09) + bobY,
        this.restPos.z - arc * 0.14,
      );
      this.pivot.rotation.set(
        this.restRot.x - arc * (isAlta ? 1.15 : 0.72),
        this.restRot.y + sideSign * arc * 1.15,
        this.restRot.z + sideSign * arc * 0.65,
      );
    } else {
      const targetX = this.restPos.x + bobX;
      const targetY = this.restPos.y + bobY + (effectActive ? 0.03 : 0);
      const targetZ = this.restPos.z - (effectActive ? 0.04 : 0);
      const lerp = Math.min(1, dt * 14);
      this.root.position.x += (targetX - this.root.position.x) * lerp;
      this.root.position.y += (targetY - this.root.position.y) * lerp;
      this.root.position.z += (targetZ - this.root.position.z) * lerp;

      const tilt = effectActive ? -0.35 : 0;
      this.pivot.rotation.x += (this.restRot.x - this.pivot.rotation.x) * lerp;
      this.pivot.rotation.y += (this.restRot.y + tilt - this.pivot.rotation.y) * lerp;
      this.pivot.rotation.z += (this.restRot.z - (effectActive ? 0.18 : 0) - this.pivot.rotation.z) * lerp;
    }
  }
}
