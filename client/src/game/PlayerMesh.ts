import { KIT_COLORS, RACKET_LENGTH, type PlayerState } from '@frontenis/shared';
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
  private ring: THREE.Mesh;
  private racketGlow: THREE.MeshBasicMaterial;
  private animPhase = 0;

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

    // Tenis / suela: y = 0.00..0.08 (center -0.39 relativo al centro de pierna 0.43)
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

    // Cabeza: y = 1.40..1.61 (0.21 m) -> línea de ojos ~1.53 m
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.21, 0.19), skinMat);
    head.position.y = 1.505;
    head.castShadow = true;
    this.bodyGroup.add(head);

    // Cabello: y = 1.57..1.65 (tope exacto 1.65 m)
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.21), hairMat);
    hair.position.set(0, 1.61, 0.01);
    hair.castShadow = true;
    this.bodyGroup.add(hair);

    // Brazo izquierdo (hombro a y = 1.32 m, longitud 0.48 m)
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.25, 1.32, 0);
    const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), skinMat);
    lArmMesh.position.y = -0.22;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.bodyGroup.add(this.leftArm);

    // Brazo derecho + Raqueta real de frontenis (0.68 m)
    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.25, 1.32, 0);
    const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), skinMat);
    rArmMesh.position.y = -0.22;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);

    const racketGroup = new THREE.Group();
    racketGroup.position.set(0.03, -0.44, -0.09);
    racketGroup.rotation.x = Math.PI * 0.42;

    // Mango de 0.28 m + garganta + aro ovalado de 0.26 x 0.34 m => total 0.68 m
    const handleLen = RACKET_LENGTH * 0.41; // ~0.28 m
    const headRadiusY = RACKET_LENGTH * 0.25; // ~0.17 m (altura cabeza 0.34 m)
    const headRadiusX = 0.13; // ancho 0.26 m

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

    this.root.add(this.bodyGroup);

    // Etiqueta flotante sobre la cabeza (1.98 m para persona de 1.65 m)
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

  public sync(player: PlayerState, dt: number): void {
    // Interpolación suave para evitar saltos por latencia online
    const lerp = Math.min(1, dt * 18);
    this.root.position.x += (player.x - this.root.position.x) * lerp;
    this.root.position.z += (player.z - this.root.position.z) * lerp;

    const targetYaw = Math.atan2(player.facingX, -player.facingZ);
    this.bodyGroup.rotation.y += (targetYaw - this.bodyGroup.rotation.y) * Math.min(1, dt * 14);

    // Animación de carrera
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      this.animPhase += dt * (6.2 + speed * 0.95);
      const swing = Math.sin(this.animPhase) * 0.58;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.55;
      this.bodyGroup.position.y = Math.abs(Math.cos(this.animPhase)) * 0.055;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.leftArm.rotation.x *= 0.82;
      this.bodyGroup.position.y *= 0.82;
    }

    // Animación de swing de raqueta (derecha / revés / globo / remate / carga de saque)
    if (player.swingTimer > 0) {
      const p = 1 - player.swingTimer / 0.28;
      const arc = Math.sin(p * Math.PI);
      const isBackhand = player.swingSide === 'backhand';
      const isSmash = player.lastSwingQuality === 'remate';
      if (isSmash) {
        this.rightArm.rotation.x = -2.45 + p * 2.15;
        this.rightArm.rotation.z = isBackhand ? -0.55 : 0.45;
        this.racketGlow.opacity = 0.85;
        this.racketGlow.color.set('#facc15');
      } else if (isBackhand) {
        this.rightArm.rotation.x = -0.65 - arc * (player.swingType === 'alta' ? 1.55 : 0.95);
        this.rightArm.rotation.z = -0.85 + p * 1.45;
        this.racketGlow.opacity = 0.4 + arc * 0.48;
        this.racketGlow.color.set(player.effectActive ? '#67e8f9' : '#38bdf8');
      } else {
        this.rightArm.rotation.x = -0.5 - arc * (player.swingType === 'alta' ? 1.85 : 1.15);
        this.rightArm.rotation.z = 0.75 - p * 1.35;
        this.racketGlow.opacity = 0.34 + arc * 0.46;
        this.racketGlow.color.set(player.effectActive ? '#67e8f9' : '#d9ff3f');
      }
    } else if (player.serveCharging) {
      const isBackhand = player.swingSide === 'backhand';
      this.rightArm.rotation.x = 0.55;
      this.rightArm.rotation.z = isBackhand ? -0.75 : 0.7;
      this.racketGlow.opacity = 0.62;
      this.racketGlow.color.set('#facc15');
    } else {
      this.rightArm.rotation.x = -0.22;
      this.rightArm.rotation.z = 0.14;
      this.racketGlow.opacity = player.effectActive ? 0.65 : 0.32;
      this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#ecfccb');
    }

    // Pulso leve del aro si el jugador activa Efecto +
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
