import { KIT_COLORS, RACKET_LENGTH, clamp, type PlayerState, type SwingSide } from '@frontenis/shared';
import * as THREE from 'three';

function makeNameBadge(text: string, ringColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(10, 18, 30, 0.76)';
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 22);
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = '700 26px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.14, 0.036, 1);
  return sprite;
}

/**
 * Modelo 3D del pelotari a escala real:
 * Estatura total exacta: 1.65 m (y = 0.00 suela -> y = 1.65 coronilla)
 * Raqueta oficial de frontenis: 0.68 m
 */
export class PlayerMesh {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private swooshArc: THREE.Mesh;
  private swooshMat: THREE.MeshBasicMaterial;
  private ring: THREE.Mesh;
  private racketGlow: THREE.MeshBasicMaterial;
  private animPhase = 0;
  private readonly rightArmBaseX = 0.25;
  private torsoYawOffset = 0;
  private torsoLeanX = 0;

  constructor(player: PlayerState, isLocal: boolean) {
    const kit =
      KIT_COLORS.find((k) => k.id === player.kitColor) ?? KIT_COLORS[player.team === 'A' ? 0 : 1];
    const ringHex = isLocal ? '#d9ff3f' : player.team === 'A' ? '#38bdf8' : '#f97316';

    // Aro identificador en el suelo proporcionado a 1.65 m
    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isLocal ? 0.92 : 0.62,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.025;
    this.root.add(this.ring);

    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d7a27e',
      roughness: 0.72,
      flatShading: true,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: player.team === 'A' ? '#1e1b18' : '#3b2416',
      roughness: 0.85,
      flatShading: true,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: kit.primary,
      roughness: 0.65,
      flatShading: true,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: kit.secondary,
      roughness: 0.55,
      flatShading: true,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.78,
      flatShading: true,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.6,
      flatShading: true,
    });

    // Piernas: y = 0.08..0.78 (0.70 m)
    const legGeo = new THREE.BoxGeometry(0.13, 0.7, 0.14);
    this.leftLeg = new THREE.Mesh(legGeo, skinMat);
    this.leftLeg.position.set(-0.095, 0.43, 0);
    this.leftLeg.castShadow = true;
    this.bodyGroup.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, skinMat);
    this.rightLeg.position.set(0.095, 0.43, 0);
    this.rightLeg.castShadow = true;
    this.bodyGroup.add(this.rightLeg);

    // Tenis / suela: y = 0.00..0.08
    const shoeGeo = new THREE.BoxGeometry(0.135, 0.08, 0.24);
    const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
    lShoe.position.set(0, -0.39, -0.04);
    lShoe.castShadow = true;
    this.leftLeg.add(lShoe);

    const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
    rShoe.position.set(0, -0.39, -0.04);
    rShoe.castShadow = true;
    this.rightLeg.add(rShoe);

    // Short / cadera: y = 0.73..0.90 (0.17 m)
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.17, 0.21), shortsMat);
    pelvis.position.y = 0.815;
    pelvis.castShadow = true;
    this.bodyGroup.add(pelvis);

    // Torso: y = 0.90..1.36 (0.46 m)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.46, 0.2), shirtMat);
    torso.position.y = 1.13;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.215), stripeMat);
    stripe.position.y = 1.13;
    this.bodyGroup.add(stripe);

    // Cuello: y = 1.36..1.40 (0.04 m)
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.1), skinMat);
    neck.position.y = 1.38;
    this.bodyGroup.add(neck);

    // Cabeza: y = 1.40..1.61 (0.21 m)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.21, 0.19), skinMat);
    head.position.y = 1.505;
    head.castShadow = true;
    this.bodyGroup.add(head);

    // Cabello: y = 1.57..1.65 (tope exacto 1.65 m)
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.21), hairMat);
    hair.position.set(0, 1.61, 0.01);
    hair.castShadow = true;
    this.bodyGroup.add(hair);

    // Brazo izquierdo
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.25, 1.32, 0);
    const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), skinMat);
    lArmMesh.position.y = -0.22;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.bodyGroup.add(this.leftArm);

    // Brazo derecho + Raqueta real de frontenis (0.68 m)
    this.rightArm = new THREE.Group();
    this.rightArm.position.set(this.rightArmBaseX, 1.32, 0);
    const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), skinMat);
    rArmMesh.position.y = -0.22;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);

    const racketGroup = new THREE.Group();
    racketGroup.position.set(0.03, -0.44, -0.09);
    racketGroup.rotation.x = Math.PI * 0.42;

    const handleLen = RACKET_LENGTH * 0.41;
    const headRadiusY = RACKET_LENGTH * 0.25;
    const headRadiusX = 0.13;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, handleLen, 8),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 }),
    );
    handle.position.y = 0.04;
    racketGroup.add(handle);

    const headCenterY = handleLen / 2 + 0.04 + headRadiusY + 0.04;

    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(headRadiusY, 0.016, 8, 20),
      new THREE.MeshStandardMaterial({
        color: isLocal ? '#d9ff3f' : player.team === 'A' ? '#22d3ee' : '#fb7185',
        roughness: 0.35,
      }),
    );
    frame.scale.set(headRadiusX / headRadiusY, 1, 1);
    frame.position.y = headCenterY;
    racketGroup.add(frame);

    this.racketGlow = new THREE.MeshBasicMaterial({
      color: '#ecfccb',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    const strings = new THREE.Mesh(new THREE.CircleGeometry(headRadiusY - 0.012, 18), this.racketGlow);
    strings.scale.set(headRadiusX / headRadiusY, 1, 1);
    strings.position.y = headCenterY;
    racketGroup.add(strings);

    this.rightArm.add(racketGroup);
    this.bodyGroup.add(this.rightArm);

    // Arco de estela 3D estilo Nintendo Sports para Derecha / Revés / Remate / Fallo
    this.swooshMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.swooshArc = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.72, 20, 1, 0, Math.PI * 0.85),
      this.swooshMat,
    );
    this.swooshArc.position.set(0, 1.15, -0.35);
    this.swooshArc.rotation.x = -Math.PI / 2;
    this.swooshArc.visible = false;
    this.bodyGroup.add(this.swooshArc);

    this.root.add(this.bodyGroup);

    if (!isLocal) {
      const badge = makeNameBadge(player.nickname, ringHex);
      badge.position.set(0, 1.98, 0);
      this.root.add(badge);
    }

    this.root.position.set(player.x, 0, player.z);
  }

  public setFirstPersonHidden(hidden: boolean): void {
    this.bodyGroup.visible = !hidden;
    this.ring.visible = !hidden;
  }

  public sync(
    player: PlayerState,
    dt: number,
    expectedReadySide: SwingSide | 'either' = 'either',
  ): void {
    const lerp = Math.min(1, dt * 18);
    this.root.position.x += (player.x - this.root.position.x) * lerp;
    this.root.position.z += (player.z - this.root.position.z) * lerp;

    // Animación de carrera
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      this.animPhase += dt * (6.2 + speed * 0.95);
      const runSwing = Math.sin(this.animPhase) * 0.58;
      this.leftLeg.rotation.x = runSwing;
      this.rightLeg.rotation.x = -runSwing;
      if (player.swingTimer <= 0) {
        this.leftArm.rotation.x = -runSwing * 0.55;
      }
      this.bodyGroup.position.y = Math.abs(Math.cos(this.animPhase)) * 0.055;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      if (player.swingTimer <= 0) {
        this.leftArm.rotation.x *= 0.82;
      }
      this.bodyGroup.position.y *= 0.82;
    }

    let targetTorsoYaw = 0;
    let targetTorsoLean = 0;
    const isWhiff = player.wrongSideTimer > 0.55;

    // Animaciones completas de Derecha / Revés / Remate / Fallo / Postura lista
    if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / 0.28, 0, 1);
      const arc = Math.sin(p * Math.PI);
      const isBackhand = player.swingSide === 'backhand';
      const isAlta = player.swingType === 'alta';
      const isSmash = player.lastSwingQuality === 'remate' && !isWhiff;

      this.swooshArc.visible = true;

      if (isSmash) {
        targetTorsoYaw = (isBackhand ? 0.5 : -0.5) * (1 - 2 * p);
        targetTorsoLean = (isBackhand ? -0.08 : 0.08) * arc;
        this.rightArm.position.x = isBackhand ? 0.14 : 0.26;
        this.rightArm.rotation.x = -2.65 + p * 2.55;
        this.rightArm.rotation.y = isBackhand ? 0.25 : -0.25;
        this.rightArm.rotation.z = isBackhand ? -0.45 : 0.45;
        this.leftArm.rotation.x = -0.3 + p * 0.6;
        this.leftArm.rotation.z = -0.25;

        this.racketGlow.opacity = 0.88;
        this.racketGlow.color.set('#facc15');
        this.swooshMat.color.set('#facc15');
        this.swooshMat.opacity = 0.78 * arc;
        this.swooshArc.scale.set(isBackhand ? -1.15 : 1.15, 1.15, 1);
        this.swooshArc.rotation.z = (isBackhand ? 1 : -1) * (Math.PI * 0.15 + p * 1.1);
      } else if (isBackhand) {
        // Revés en 2 fases: torsión izquierda + barrido hacia la derecha
        if (p < 0.3) {
          const w = p / 0.3;
          targetTorsoYaw = 0.82 * w;
          this.rightArm.position.x = this.rightArmBaseX + (0.04 - this.rightArmBaseX) * w;
          this.rightArm.rotation.x = -0.22 + (-0.35 - -0.22) * w;
          this.rightArm.rotation.y = 0.85 * w;
          this.rightArm.rotation.z = -1.05 * w;
          this.leftArm.rotation.x = -0.65 * w;
          this.leftArm.rotation.z = 0.45 * w;
        } else {
          const k = (p - 0.3) / 0.7;
          targetTorsoYaw = 0.82 + (-0.58 - 0.82) * k;
          this.rightArm.position.x = 0.04 + (0.28 - 0.04) * k;
          this.rightArm.rotation.x = -0.35 + (-(isAlta ? 1.8 : 1.15) - -0.35) * k;
          this.rightArm.rotation.y = 0.85 + (-0.65 - 0.85) * k;
          this.rightArm.rotation.z = -1.05 + (0.92 - -1.05) * k;
          this.leftArm.rotation.x = -0.65 + (0.55 - -0.65) * k;
          this.leftArm.rotation.z = 0.45 * (1 - k);
        }
        targetTorsoLean = isWhiff ? -0.14 * arc : -0.06 * arc;

        this.racketGlow.color.set(isWhiff ? '#fb7185' : player.effectActive ? '#67e8f9' : '#38bdf8');
        this.racketGlow.opacity = isWhiff ? 0.5 : 0.42 + arc * 0.48;
        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#38bdf8');
        this.swooshMat.opacity = (isWhiff ? 0.38 : 0.68) * arc;
        this.swooshArc.scale.set(-1, 1, 1);
        this.swooshArc.rotation.z = Math.PI * 0.2 + p * 1.1;
      } else {
        // Derecha en 2 fases: apertura derecha + látigo hacia la izquierda
        if (p < 0.3) {
          const w = p / 0.3;
          targetTorsoYaw = -0.68 * w;
          this.rightArm.position.x = this.rightArmBaseX + (0.29 - this.rightArmBaseX) * w;
          this.rightArm.rotation.x = -0.22 + (0.42 - -0.22) * w;
          this.rightArm.rotation.y = -0.55 * w;
          this.rightArm.rotation.z = 0.92 * w;
          this.leftArm.rotation.x = -0.55 * w;
          this.leftArm.rotation.z = -0.35 * w;
        } else {
          const k = (p - 0.3) / 0.7;
          targetTorsoYaw = -0.68 + (0.58 - -0.68) * k;
          this.rightArm.position.x = 0.29 + (0.12 - 0.29) * k;
          this.rightArm.rotation.x = 0.42 + (-(isAlta ? 1.9 : 1.25) - 0.42) * k;
          this.rightArm.rotation.y = -0.55 + (0.7 - -0.55) * k;
          this.rightArm.rotation.z = 0.92 + (-0.72 - 0.92) * k;
          this.leftArm.rotation.x = -0.55 + (0.3 - -0.55) * k;
          this.leftArm.rotation.z = -0.35 * (1 - k);
        }
        targetTorsoLean = isWhiff ? 0.14 * arc : 0.06 * arc;

        this.racketGlow.color.set(isWhiff ? '#fb7185' : player.effectActive ? '#67e8f9' : '#d9ff3f');
        this.racketGlow.opacity = isWhiff ? 0.5 : 0.38 + arc * 0.48;
        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#d9ff3f');
        this.swooshMat.opacity = (isWhiff ? 0.38 : 0.68) * arc;
        this.swooshArc.scale.set(1, 1, 1);
        this.swooshArc.rotation.z = -Math.PI * 0.2 - p * 1.1;
      }
    } else if (player.serveCharging) {
      const isBackhand = player.swingSide === 'backhand';
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      targetTorsoYaw = isBackhand ? 0.55 : -0.5;
      this.rightArm.position.x = isBackhand ? 0.1 : 0.28;
      this.rightArm.rotation.x = 0.55;
      this.rightArm.rotation.y = isBackhand ? 0.45 : -0.35;
      this.rightArm.rotation.z = isBackhand ? -0.78 : 0.72;
      this.leftArm.rotation.z = isBackhand ? 0.25 : -0.25;
      this.racketGlow.opacity = 0.62;
      this.racketGlow.color.set('#facc15');
    } else {
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const poseLerp = Math.min(1, dt * 12);

      if (expectedReadySide === 'backhand') {
        targetTorsoYaw = 0.36;
        this.rightArm.position.x += (0.11 - this.rightArm.position.x) * poseLerp;
        this.rightArm.rotation.x += (-0.45 - this.rightArm.rotation.x) * poseLerp;
        this.rightArm.rotation.y += (0.45 - this.rightArm.rotation.y) * poseLerp;
        this.rightArm.rotation.z += (-0.58 - this.rightArm.rotation.z) * poseLerp;
        this.leftArm.rotation.z += (0.28 - this.leftArm.rotation.z) * poseLerp;
        this.racketGlow.opacity = 0.48;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#38bdf8');
      } else if (expectedReadySide === 'forehand') {
        targetTorsoYaw = -0.3;
        this.rightArm.position.x += (0.28 - this.rightArm.position.x) * poseLerp;
        this.rightArm.rotation.x += (-0.25 - this.rightArm.rotation.x) * poseLerp;
        this.rightArm.rotation.y += (-0.25 - this.rightArm.rotation.y) * poseLerp;
        this.rightArm.rotation.z += (0.48 - this.rightArm.rotation.z) * poseLerp;
        this.leftArm.rotation.z += (-0.22 - this.leftArm.rotation.z) * poseLerp;
        this.racketGlow.opacity = 0.46;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#d9ff3f');
      } else {
        targetTorsoYaw = 0;
        this.rightArm.position.x += (this.rightArmBaseX - this.rightArm.position.x) * poseLerp;
        this.rightArm.rotation.x += (-0.22 - this.rightArm.rotation.x) * poseLerp;
        this.rightArm.rotation.y += (0 - this.rightArm.rotation.y) * poseLerp;
        this.rightArm.rotation.z += (0.14 - this.rightArm.rotation.z) * poseLerp;
        this.leftArm.rotation.z *= 0.85;
        this.racketGlow.opacity = player.effectActive ? 0.65 : 0.32;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#ecfccb');
      }
    }

    const bodyLerp = Math.min(1, dt * (player.swingTimer > 0 ? 22 : 12));
    this.torsoYawOffset += (targetTorsoYaw - this.torsoYawOffset) * bodyLerp;
    this.torsoLeanX += (targetTorsoLean - this.torsoLeanX) * bodyLerp;

    const baseYaw = Math.atan2(player.facingX, -player.facingZ);
    this.bodyGroup.rotation.y += (baseYaw + this.torsoYawOffset - this.bodyGroup.rotation.y) * Math.min(1, dt * 18);
    this.bodyGroup.rotation.z = this.torsoLeanX;

    const pulse = player.effectActive ? 1.1 : 1.0;
    this.ring.scale.set(pulse, pulse, 1);
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose?.();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  }
}
