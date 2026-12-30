import {
  KIT_COLORS,
  RACKET_LENGTH,
  SWING_ANIM_DURATION,
  clamp,
  type PlayerState,
  type SwingSide,
} from '@frontenis/shared';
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

function lerpVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Modelo 3D articulado del pelotari a escala real (1.65 m) con tronco giratorio en cintura,
 * cabeza con seguimiento visual al frontis y brazo articulado (hombro -> codo -> muñeca -> raqueta)
 * para ejecutar un swing completo biomecánico tanto de Derecha como de Revés (al lado izquierdo total).
 */
export class PlayerMesh {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private upperBody = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;

  private leftShoulder = new THREE.Group();
  private leftElbow = new THREE.Group();
  private rightShoulder = new THREE.Group();
  private rightElbow = new THREE.Group();
  private rightWrist = new THREE.Group();

  private swooshArc: THREE.Mesh;
  private swooshMat: THREE.MeshBasicMaterial;
  private ring: THREE.Mesh;
  private racketGlow: THREE.MeshBasicMaterial;
  private animPhase = 0;

  private readonly rightShoulderBaseX = 0.25;
  private upperYaw = 0;
  private upperLean = 0;

  constructor(player: PlayerState, isLocal: boolean) {
    const kit =
      KIT_COLORS.find((k) => k.id === player.kitColor) ?? KIT_COLORS[player.team === 'A' ? 0 : 1];
    const ringHex = isLocal ? '#d9ff3f' : player.team === 'A' ? '#38bdf8' : '#f97316';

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

    // Piernas: y = 0.08..0.78
    const legGeo = new THREE.BoxGeometry(0.13, 0.7, 0.14);
    this.leftLeg = new THREE.Mesh(legGeo, skinMat);
    this.leftLeg.position.set(-0.095, 0.43, 0);
    this.leftLeg.castShadow = true;
    this.bodyGroup.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, skinMat);
    this.rightLeg.position.set(0.095, 0.43, 0);
    this.rightLeg.castShadow = true;
    this.bodyGroup.add(this.rightLeg);

    const shoeGeo = new THREE.BoxGeometry(0.135, 0.08, 0.24);
    const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
    lShoe.position.set(0, -0.39, -0.04);
    lShoe.castShadow = true;
    this.leftLeg.add(lShoe);

    const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
    rShoe.position.set(0, -0.39, -0.04);
    rShoe.castShadow = true;
    this.rightLeg.add(rShoe);

    // Cadera / short: y = 0.73..0.90
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.17, 0.21), shortsMat);
    pelvis.position.y = 0.815;
    pelvis.castShadow = true;
    this.bodyGroup.add(pelvis);

    // Tren superior articulado desde cintura (y = 0.88) para giro unitario real (unit turn)
    this.upperBody.position.set(0, 0.88, 0);
    this.bodyGroup.add(this.upperBody);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.46, 0.2), shirtMat);
    torso.position.y = 0.25;
    torso.castShadow = true;
    this.upperBody.add(torso);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.215), stripeMat);
    stripe.position.y = 0.25;
    this.upperBody.add(stripe);

    // Cuello y cabeza (contra-rotan para mantener la mirada en la pelota durante el giro de hombros)
    this.headGroup.position.set(0, 0.48, 0);
    this.upperBody.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.1), skinMat);
    neck.position.y = 0.025;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.21, 0.19), skinMat);
    head.position.y = 0.145;
    head.castShadow = true;
    this.headGroup.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.21), hairMat);
    hair.position.set(0, 0.25, 0.01);
    hair.castShadow = true;
    this.headGroup.add(hair);

    // Brazo izquierdo articulado (hombro -> codo) para apoyo en cuello de raqueta y contrapeso en revés
    this.leftShoulder.position.set(-0.24, 0.44, 0);
    const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.25, 0.095), skinMat);
    lUpper.position.y = -0.125;
    lUpper.castShadow = true;
    this.leftShoulder.add(lUpper);

    this.leftElbow.position.set(0, -0.24, 0);
    const lFore = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.24, 0.085), skinMat);
    lFore.position.y = -0.12;
    lFore.castShadow = true;
    this.leftElbow.add(lFore);
    this.leftShoulder.add(this.leftElbow);
    this.upperBody.add(this.leftShoulder);

    // Brazo derecho articulado (hombro -> codo -> muñeca -> raqueta 0.68 m)
    this.rightShoulder.position.set(this.rightShoulderBaseX, 0.44, 0);
    const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.25, 0.095), skinMat);
    rUpper.position.y = -0.125;
    rUpper.castShadow = true;
    this.rightShoulder.add(rUpper);

    this.rightElbow.position.set(0, -0.24, 0);
    const rFore = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.24, 0.085), skinMat);
    rFore.position.y = -0.12;
    rFore.castShadow = true;
    this.rightElbow.add(rFore);

    this.rightWrist.position.set(0, -0.23, 0);
    this.rightElbow.add(this.rightWrist);

    const racketGroup = new THREE.Group();
    racketGroup.position.set(0, -0.02, -0.04);
    racketGroup.rotation.x = Math.PI * 0.46;

    const handleLen = RACKET_LENGTH * 0.41;
    const headRadiusY = RACKET_LENGTH * 0.25;
    const headRadiusX = 0.13;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, handleLen, 8),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 }),
    );
    handle.position.y = 0.05;
    racketGroup.add(handle);

    const headCenterY = handleLen / 2 + 0.05 + headRadiusY + 0.04;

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
    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(headRadiusY - 0.012, 18),
      this.racketGlow,
    );
    strings.scale.set(headRadiusX / headRadiusY, 1, 1);
    strings.position.y = headCenterY;
    racketGroup.add(strings);

    this.rightWrist.add(racketGroup);
    this.rightShoulder.add(this.rightElbow);
    this.upperBody.add(this.rightShoulder);

    // Arco de estela 3D amplio para visualizar el recorrido completo Derecha / Revés / Remate
    this.swooshMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.swooshArc = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.88, 24, 1, 0, Math.PI * 0.95),
      this.swooshMat,
    );
    this.swooshArc.position.set(0, 1.16, -0.4);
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
    const posLerp = Math.min(1, dt * 18);
    this.root.position.x += (player.x - this.root.position.x) * posLerp;
    this.root.position.z += (player.z - this.root.position.z) * posLerp;

    const baseYaw = Math.atan2(player.facingX, -player.facingZ);
    this.bodyGroup.rotation.y += (baseYaw - this.bodyGroup.rotation.y) * Math.min(1, dt * 14);

    // Animación de carrera en piernas (más rápida y amplia en Sprint)
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35) {
      const sprintMult = player.sprinting ? 1.32 : 1.0;
      this.animPhase += dt * (6.2 + speed * 0.95) * sprintMult;
      const runSwing = Math.sin(this.animPhase) * (player.sprinting ? 0.78 : 0.58);
      this.leftLeg.rotation.x = runSwing;
      this.rightLeg.rotation.x = -runSwing;
      this.bodyGroup.position.y = Math.abs(Math.cos(this.animPhase)) * (player.sprinting ? 0.08 : 0.055);
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.bodyGroup.position.y *= 0.82;
    }

    let targetUpperYaw = 0;
    let targetUpperLean = 0;
    const isWhiff = player.wrongSideTimer > 0.55;

    if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1);
      const arc = Math.sin(p * Math.PI);
      const isBackhand = player.swingSide === 'backhand';
      const isAlta = player.swingType === 'alta';
      const isSmash = player.lastSwingQuality === 'remate' && !isWhiff;

      this.swooshArc.visible = true;

      if (isSmash) {
        // Remate explosivo desde pose de trofeo arriba hasta latigazo descendente
        if (p < 0.25) {
          const w = p / 0.25;
          targetUpperYaw = lerpVal(0, isBackhand ? 0.65 : -0.75, w);
          this.rightShoulder.position.x = this.rightShoulderBaseX;
          this.rightShoulder.rotation.set(lerpVal(-0.2, -2.75, w), 0, lerpVal(0.15, 0.45, w));
          this.rightElbow.rotation.set(lerpVal(-0.2, -1.1, w), 0, 0);
          this.rightWrist.rotation.set(0.35 * w, 0, 0);
          this.leftShoulder.rotation.set(-1.35 * w, 0, -0.35 * w);
          this.leftElbow.rotation.set(-0.2, 0, 0);
        } else {
          const k = (p - 0.25) / 0.75;
          targetUpperYaw = lerpVal(isBackhand ? 0.65 : -0.75, isBackhand ? -0.55 : 0.65, k);
          this.rightShoulder.position.x = lerpVal(this.rightShoulderBaseX, 0.14, k);
          this.rightShoulder.rotation.set(
            lerpVal(-2.75, 0.25, k),
            lerpVal(0, 0.65, k),
            lerpVal(0.45, -0.75, k),
          );
          this.rightElbow.rotation.set(lerpVal(-1.1, -0.25, k), 0, 0);
          this.rightWrist.rotation.set(lerpVal(0.35, -0.45, k), 0, 0);
          this.leftShoulder.rotation.set(lerpVal(-1.35, 0.55, k), 0, 0);
          this.leftElbow.rotation.set(-0.4, 0, 0);
        }
        targetUpperLean = (isBackhand ? -0.1 : 0.1) * arc;
        this.racketGlow.color.set('#facc15');
        this.racketGlow.opacity = 0.9;
        this.swooshMat.color.set('#facc15');
        this.swooshMat.opacity = 0.82 * arc;
        this.swooshArc.position.set(0, 1.55 - p * 0.45, -0.42);
        this.swooshArc.scale.set(isBackhand ? -1.15 : 1.15, 1.15, 1);
        this.swooshArc.rotation.z = (isBackhand ? 1 : -1) * (Math.PI * 0.15 + p * 1.3);
      } else if (isBackhand) {
        // REVÉS BIOMECÁNICO COMPLETO (4 fases):
        // 1) Unit turn fuerte a la izquierda (+1.28 rad) + raqueta completamente del lado izquierdo + mano izq en cuello
        // 2) Drop y aceleración con brazo extendido al frente-izquierda
        // 3) Contacto firme por delante de la cadera
        // 4) Terminación alta arriba-derecha + brazo izquierdo volando atrás como contrapeso
        if (p < 0.24) {
          const w = p / 0.24;
          targetUpperYaw = lerpVal(0.25, 1.28, w);
          this.rightShoulder.position.x = lerpVal(this.rightShoulderBaseX, -0.06, w);
          this.rightShoulder.rotation.set(
            lerpVal(-0.3, -0.58, w),
            lerpVal(0.3, 1.08, w),
            lerpVal(-0.4, -1.18, w),
          );
          this.rightElbow.rotation.set(lerpVal(-0.3, -0.78, w), 0, 0);
          this.rightWrist.rotation.set(0.15 * w, 0.35 * w, -0.25 * w);
          // Mano izquierda acompaña el cuello de la raqueta al lado izquierdo
          this.leftShoulder.rotation.set(lerpVal(-0.3, -0.78, w), 0, lerpVal(0.2, 0.52, w));
          this.leftElbow.rotation.set(lerpVal(-0.3, -0.85, w), 0, 0);
        } else if (p < 0.54) {
          const k = (p - 0.24) / 0.3;
          targetUpperYaw = lerpVal(1.28, 0.12, k);
          this.rightShoulder.position.x = lerpVal(-0.06, 0.16, k);
          this.rightShoulder.rotation.set(
            lerpVal(-0.58, isAlta ? -1.45 : -1.08, k),
            lerpVal(1.08, 0.1, k),
            lerpVal(-1.18, 0.12, k),
          );
          // El brazo se extiende recto al momento del impacto
          this.rightElbow.rotation.set(lerpVal(-0.78, -0.08, k), 0, 0);
          this.rightWrist.rotation.set(lerpVal(0.15, -0.05, k), lerpVal(0.35, 0, k), lerpVal(-0.25, 0.12, k));
          // Brazo izquierdo empieza a abrir atrás en contrapeso
          this.leftShoulder.rotation.set(lerpVal(-0.78, 0.35, k), 0, lerpVal(0.52, -0.18, k));
          this.leftElbow.rotation.set(lerpVal(-0.85, -0.2, k), 0, 0);
        } else {
          const f = (p - 0.54) / 0.46;
          targetUpperYaw = lerpVal(0.12, -0.52, f);
          this.rightShoulder.position.x = lerpVal(0.16, 0.28, f);
          this.rightShoulder.rotation.set(
            lerpVal(isAlta ? -1.45 : -1.08, isAlta ? -2.25 : -1.85, f),
            lerpVal(0.1, -0.62, f),
            lerpVal(0.12, 1.15, f),
          );
          this.rightElbow.rotation.set(lerpVal(-0.08, -0.32, f), 0, 0);
          this.rightWrist.rotation.set(lerpVal(-0.05, 0.22, f), 0, lerpVal(0.12, 0.3, f));
          // Contrapeso clásico de revés a una mano
          this.leftShoulder.rotation.set(lerpVal(0.35, 0.95, f), 0, lerpVal(-0.18, -0.38, f));
          this.leftElbow.rotation.set(-0.18, 0, 0);
        }
        targetUpperLean = (isWhiff ? -0.16 : -0.08) * arc;
        this.racketGlow.color.set(isWhiff ? '#fb7185' : player.effectActive ? '#67e8f9' : '#38bdf8');
        this.racketGlow.opacity = isWhiff ? 0.52 : 0.44 + arc * 0.48;
        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#38bdf8');
        this.swooshMat.opacity = (isWhiff ? 0.36 : 0.72) * arc;
        this.swooshArc.position.set(-0.18 + p * 0.45, 1.1 + p * 0.32, -0.45);
        this.swooshArc.scale.set(-1.1, 1.1, 1);
        this.swooshArc.rotation.z = Math.PI * 0.25 + p * 1.35;
      } else {
        // DERECHA BIOMECÁNICA COMPLETA (4 fases):
        // 1) Unit turn abierto a la derecha (-1.08 rad) + bucle en C atrás-derecha
        // 2) Drop y aceleración derecha -> frente
        // 3) Contacto extendido delante de la cadera derecha
        // 4) Terminación completa envolviendo sobre el hombro izquierdo
        if (p < 0.24) {
          const w = p / 0.24;
          targetUpperYaw = lerpVal(-0.2, -1.08, w);
          this.rightShoulder.position.x = lerpVal(this.rightShoulderBaseX, 0.29, w);
          this.rightShoulder.rotation.set(
            lerpVal(-0.2, 0.62, w),
            lerpVal(-0.2, -0.68, w),
            lerpVal(0.3, 1.08, w),
          );
          this.rightElbow.rotation.set(lerpVal(-0.25, -0.62, w), 0, 0);
          this.rightWrist.rotation.set(-0.25 * w, -0.2 * w, 0.22 * w);
          // Brazo izquierdo señala hacia el frente/pelota
          this.leftShoulder.rotation.set(lerpVal(-0.2, -0.82, w), 0, lerpVal(-0.15, -0.42, w));
          this.leftElbow.rotation.set(-0.35 * w, 0, 0);
        } else if (p < 0.54) {
          const k = (p - 0.24) / 0.3;
          targetUpperYaw = lerpVal(-1.08, 0.22, k);
          this.rightShoulder.position.x = lerpVal(0.29, 0.24, k);
          this.rightShoulder.rotation.set(
            lerpVal(0.62, isAlta ? -1.45 : -1.05, k),
            lerpVal(-0.68, 0.15, k),
            lerpVal(1.08, 0.15, k),
          );
          this.rightElbow.rotation.set(lerpVal(-0.62, -0.14, k), 0, 0);
          this.rightWrist.rotation.set(lerpVal(-0.25, 0.05, k), 0, lerpVal(0.22, -0.1, k));
          this.leftShoulder.rotation.set(lerpVal(-0.82, -0.25, k), 0, lerpVal(-0.42, 0.25, k));
          this.leftElbow.rotation.set(lerpVal(-0.35, -0.95, k), 0, 0);
        } else {
          const f = (p - 0.54) / 0.46;
          targetUpperYaw = lerpVal(0.22, 0.82, f);
          this.rightShoulder.position.x = lerpVal(0.24, 0.08, f);
          this.rightShoulder.rotation.set(
            lerpVal(isAlta ? -1.45 : -1.05, isAlta ? -2.3 : -1.95, f),
            lerpVal(0.15, 0.85, f),
            lerpVal(0.15, -0.98, f),
          );
          // Codo se flexiona al terminar sobre el hombro izquierdo
          this.rightElbow.rotation.set(lerpVal(-0.14, -1.18, f), 0, 0);
          this.rightWrist.rotation.set(lerpVal(0.05, 0.25, f), 0, lerpVal(-0.1, -0.35, f));
          this.leftShoulder.rotation.set(lerpVal(-0.25, 0.22, f), 0, 0.22);
          this.leftElbow.rotation.set(-0.9, 0, 0);
        }
        targetUpperLean = (isWhiff ? 0.16 : 0.08) * arc;
        this.racketGlow.color.set(isWhiff ? '#fb7185' : player.effectActive ? '#67e8f9' : '#d9ff3f');
        this.racketGlow.opacity = isWhiff ? 0.52 : 0.42 + arc * 0.48;
        this.swooshMat.color.set(isWhiff ? '#fb7185' : '#d9ff3f');
        this.swooshMat.opacity = (isWhiff ? 0.36 : 0.72) * arc;
        this.swooshArc.position.set(0.18 - p * 0.42, 1.12 + p * 0.3, -0.45);
        this.swooshArc.scale.set(1.1, 1.1, 1);
        this.swooshArc.rotation.z = -Math.PI * 0.25 - p * 1.35;
      }
    } else if (player.chargeActive || player.serveCharging) {
      // Postura progresiva de carga (se enrolla cada vez más según chargeLevel 0..1)
      const isBackhand = player.swingSide === 'backhand';
      const c = clamp(player.chargeLevel || 0.45, 0.2, 1);
      const poseLerp = Math.min(1, dt * 14);
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;

      if (isBackhand) {
        // Carga de Revés: giro completo a la izquierda + raqueta totalmente del lado izquierdo
        targetUpperYaw = 1.24 * c;
        this.rightShoulder.position.x = lerpVal(this.rightShoulder.position.x, -0.06 * c + this.rightShoulderBaseX * (1 - c), poseLerp);
        this.rightShoulder.rotation.x = lerpVal(this.rightShoulder.rotation.x, -0.58 * c, poseLerp);
        this.rightShoulder.rotation.y = lerpVal(this.rightShoulder.rotation.y, 1.05 * c, poseLerp);
        this.rightShoulder.rotation.z = lerpVal(this.rightShoulder.rotation.z, -1.16 * c, poseLerp);
        this.rightElbow.rotation.x = lerpVal(this.rightElbow.rotation.x, -0.78 * c, poseLerp);
        this.rightWrist.rotation.set(0.15 * c, 0.3 * c, -0.22 * c);
        this.leftShoulder.rotation.x = lerpVal(this.leftShoulder.rotation.x, -0.76 * c, poseLerp);
        this.leftShoulder.rotation.z = lerpVal(this.leftShoulder.rotation.z, 0.52 * c, poseLerp);
        this.leftElbow.rotation.x = lerpVal(this.leftElbow.rotation.x, -0.82 * c, poseLerp);
        this.racketGlow.color.set(c > 0.85 ? '#facc15' : '#38bdf8');
        this.racketGlow.opacity = 0.45 + c * 0.4;
      } else {
        // Carga de Derecha: hombro abierto a la derecha + brazo atrás
        targetUpperYaw = -1.04 * c;
        this.rightShoulder.position.x = lerpVal(this.rightShoulder.position.x, 0.29, poseLerp);
        this.rightShoulder.rotation.x = lerpVal(this.rightShoulder.rotation.x, 0.62 * c, poseLerp);
        this.rightShoulder.rotation.y = lerpVal(this.rightShoulder.rotation.y, -0.65 * c, poseLerp);
        this.rightShoulder.rotation.z = lerpVal(this.rightShoulder.rotation.z, 1.05 * c, poseLerp);
        this.rightElbow.rotation.x = lerpVal(this.rightElbow.rotation.x, -0.6 * c, poseLerp);
        this.rightWrist.rotation.set(-0.22 * c, -0.18 * c, 0.2 * c);
        this.leftShoulder.rotation.x = lerpVal(this.leftShoulder.rotation.x, -0.78 * c, poseLerp);
        this.leftShoulder.rotation.z = lerpVal(this.leftShoulder.rotation.z, -0.4 * c, poseLerp);
        this.leftElbow.rotation.x = lerpVal(this.leftElbow.rotation.x, -0.35 * c, poseLerp);
        this.racketGlow.color.set(c > 0.85 ? '#facc15' : '#d9ff3f');
        this.racketGlow.opacity = 0.45 + c * 0.4;
      }
    } else {
      // Postura de espera reactiva según de qué lado viene la pelota
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      const poseLerp = Math.min(1, dt * 12);
      const runArmSwing = speed > 0.35 ? -Math.sin(this.animPhase) * 0.45 : 0;

      if (expectedReadySide === 'backhand') {
        targetUpperYaw = 0.58;
        this.rightShoulder.position.x = lerpVal(this.rightShoulder.position.x, 0.04, poseLerp);
        this.rightShoulder.rotation.x = lerpVal(this.rightShoulder.rotation.x, -0.48, poseLerp);
        this.rightShoulder.rotation.y = lerpVal(this.rightShoulder.rotation.y, 0.65, poseLerp);
        this.rightShoulder.rotation.z = lerpVal(this.rightShoulder.rotation.z, -0.76, poseLerp);
        this.rightElbow.rotation.x = lerpVal(this.rightElbow.rotation.x, -0.58, poseLerp);
        this.rightWrist.rotation.set(0.08, 0.18, -0.12);
        this.leftShoulder.rotation.x = lerpVal(this.leftShoulder.rotation.x, -0.55, poseLerp);
        this.leftShoulder.rotation.z = lerpVal(this.leftShoulder.rotation.z, 0.35, poseLerp);
        this.leftElbow.rotation.x = lerpVal(this.leftElbow.rotation.x, -0.65, poseLerp);
        this.racketGlow.opacity = 0.48;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#38bdf8');
      } else if (expectedReadySide === 'forehand') {
        targetUpperYaw = -0.45;
        this.rightShoulder.position.x = lerpVal(this.rightShoulder.position.x, 0.28, poseLerp);
        this.rightShoulder.rotation.x = lerpVal(this.rightShoulder.rotation.x, 0.08, poseLerp);
        this.rightShoulder.rotation.y = lerpVal(this.rightShoulder.rotation.y, -0.35, poseLerp);
        this.rightShoulder.rotation.z = lerpVal(this.rightShoulder.rotation.z, 0.62, poseLerp);
        this.rightElbow.rotation.x = lerpVal(this.rightElbow.rotation.x, -0.42, poseLerp);
        this.rightWrist.rotation.set(-0.08, -0.1, 0.1);
        this.leftShoulder.rotation.x = lerpVal(this.leftShoulder.rotation.x, -0.42, poseLerp);
        this.leftShoulder.rotation.z = lerpVal(this.leftShoulder.rotation.z, -0.22, poseLerp);
        this.leftElbow.rotation.x = lerpVal(this.leftElbow.rotation.x, -0.32, poseLerp);
        this.racketGlow.opacity = 0.46;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#d9ff3f');
      } else {
        targetUpperYaw = 0;
        this.rightShoulder.position.x = lerpVal(this.rightShoulder.position.x, this.rightShoulderBaseX, poseLerp);
        this.rightShoulder.rotation.x = lerpVal(this.rightShoulder.rotation.x, -0.28, poseLerp);
        this.rightShoulder.rotation.y = lerpVal(this.rightShoulder.rotation.y, 0, poseLerp);
        this.rightShoulder.rotation.z = lerpVal(this.rightShoulder.rotation.z, 0.16, poseLerp);
        this.rightElbow.rotation.x = lerpVal(this.rightElbow.rotation.x, -0.38, poseLerp);
        this.rightWrist.rotation.set(0, 0, 0);
        this.leftShoulder.rotation.x = lerpVal(this.leftShoulder.rotation.x, runArmSwing, poseLerp);
        this.leftShoulder.rotation.z = lerpVal(this.leftShoulder.rotation.z, 0, poseLerp);
        this.leftElbow.rotation.x = lerpVal(this.leftElbow.rotation.x, -0.25, poseLerp);
        this.racketGlow.opacity = player.effectActive ? 0.65 : 0.32;
        this.racketGlow.color.set(player.effectActive ? '#22d3ee' : '#ecfccb');
      }
    }

    const bodyLerp = Math.min(1, dt * (player.swingTimer > 0 ? 24 : 12));
    this.upperYaw += (targetUpperYaw - this.upperYaw) * bodyLerp;
    this.upperLean += (targetUpperLean - this.upperLean) * bodyLerp;

    this.upperBody.rotation.y = this.upperYaw;
    this.upperBody.rotation.z = this.upperLean;
    // Inclinación atlética hacia adelante al sprintar o postura agachada al cargar golpe
    const targetForwardLean = player.sprinting
      ? -0.2
      : player.chargeActive
        ? -0.1 - player.chargeLevel * 0.08
        : 0;
    this.upperBody.rotation.x += (targetForwardLean - this.upperBody.rotation.x) * Math.min(1, dt * 12);
    // La cabeza contra-rota suavemente para seguir mirando la pelota al frente
    this.headGroup.rotation.y = -this.upperYaw * 0.62;

    const pulse = player.effectActive ? 1.1 : player.chargeActive ? 1.06 + player.chargeLevel * 0.08 : 1.0;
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
