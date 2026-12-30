import {
  RACKET_LENGTH,
  SWING_ANIM_DURATION,
  clamp,
  getRacketDef,
  resolveCharacterId,
  resolveRacketId,
  type CharacterId,
  type PlayerState,
  type RacketId,
  type SwingSide,
} from '@frontenis/shared';
import * as THREE from 'three';
import {
  createLoftedGeometry,
  getCharacterArmStyle,
  makeOctRing,
} from './CharacterModels';

function lerpVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return u * u * (3 - 2 * u);
}

function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

function easeInOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/**
 * Amortiguación crítica suave (estilo SmoothDamp) sin sobreimpulsos erráticos:
 * conserva la velocidad al cambiar de estado (Inertialization) pero limita la aceleración
 * para que la mano nunca brinque ni haga latigazos impredecibles.
 */
interface SmoothChannel {
  val: number;
  vel: number;
}

function smoothDamp(
  ch: SmoothChannel,
  target: number,
  smoothTime: number,
  maxSpeed: number,
  dt: number,
): number {
  const st = Math.max(0.015, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let change = ch.val - target;
  const maxChange = maxSpeed * st;
  change = clamp(change, -maxChange, maxChange);
  const clampedTarget = ch.val - change;
  const temp = (ch.vel + omega * change) * dt;
  ch.vel = (ch.vel - omega * temp) * exp;
  let next = clampedTarget + (change + temp) * exp;
  if ((target - ch.val > 0) === (next > target)) {
    next = target;
    ch.vel = 0;
  }
  ch.val = next;
  return next;
}

interface ScalarSpring {
  pos: number;
  vel: number;
}

function stepSpring(s: ScalarSpring, target: number, stiffness: number, damping: number, dt: number): number {
  const f = (target - s.pos) * stiffness - s.vel * damping;
  s.vel += f * dt;
  s.pos += s.vel * dt;
  return s.pos;
}

const TRAIL_SEGMENTS = 16;

// Centro del arco polar del swing frente al pecho en espacio de cámara
const ARC_ORIGIN_Z = -0.22;
const ARC_RADIUS = 0.68;

/**
 * Viewmodel en primera persona con arco circular biomecánico y antebrazos de longitud fija:
 * - Usa orden de Euler 'YXZ' para evitar giros de gimbal: la cabeza de la raqueta siempre
 *   se mantiene natural (nunca se voltea cabeza abajo).
 * - Antebrazo derecho de longitud fija unido al puño (sin estiramientos artificiales).
 * - Mano izquierda de apoyo (longitud fija) que sube suavemente desde abajo-izquierda para
 *   sostener el cuello de la raqueta al preparar/cargar/armar un Revés y se retira al golpear.
 * - Barrido circular claro:
 *     * Revés:  Izquierda (-52°) -> Centro (0°, cuerdas planas al frente) -> Arriba-Derecha (+52°), estela cian.
 *     * Derecha: Derecha (+52°) -> Centro (0°, cuerdas planas al frente) -> Arriba-Izquierda (-50°), estela lima.
 */
export class FirstPersonRacket {
  public readonly root = new THREE.Group();
  private readonly viewmodel = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly wristPivot = new THREE.Group();

  // Mano izquierda de apoyo (longitud fija, aparece al preparar/cargar/armar Revés)
  private readonly leftSupportPivot = new THREE.Group();

  // Contenedores dinámicos de brazos y manos low-poly (se adaptan a la ropa del personaje activo)
  private readonly rightForearmMount = new THREE.Group();
  private readonly rightHandMount = new THREE.Group();
  private readonly leftArmMount = new THREE.Group();
  private currentCharacterId: CharacterId | null = null;

  // Cinta 3D en espacio de cámara que dibuja el arco real del golpe
  private readonly trailMesh: THREE.Mesh;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly trailPosAttr: THREE.BufferAttribute;
  private readonly trailTopHistory: THREE.Vector3[] = [];
  private readonly trailBotHistory: THREE.Vector3[] = [];
  private trailCount = 0;
  private trailFade = 0;

  private frameMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private bumperMat: THREE.MeshStandardMaterial;
  private stringsMat: THREE.MeshBasicMaterial;
  private gripMat: THREE.MeshStandardMaterial;
  private headGroup: THREE.Group;
  private bridgeBar: THREE.Mesh;
  private currentRacketId: RacketId | null = null;
  private baseFrameHex = 0x262a33;
  private baseAccentHex = 0xd9ff3f;
  private baseStringsHex = 0xecfccb;
  private bobPhase = 0;

  // Canales suavizados (Inertialization sin sobreimpulso): [x, y, z, rx, ry, rz, wx, wy, wz]
  private readonly ch: SmoothChannel[] = Array.from({ length: 9 }, () => ({ val: 0, vel: 0 }));
  private channelsInitialized = false;

  // Retroceso sutil de impacto (Active Ragdoll) y balanceo lateral (Overlapping Action)
  private readonly recoilZ: ScalarSpring = { pos: 0, vel: 0 };
  private readonly recoilPitch: ScalarSpring = { pos: 0, vel: 0 };
  private readonly swayX: ScalarSpring = { pos: 0, vel: 0 };
  private readonly swayRoll: ScalarSpring = { pos: 0, vel: 0 };

  // Histéresis para evitar que la postura de espera parpadee entre derecha y revés
  private readyBackhandHold = 0;
  private leftSupportBlend = 0;
  private prevSwingPhase = 0;
  private prevWrongSideTimer = 0;
  private prevVx = 0;

  // Matrices y vectores reutilizables
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpThroatCam = new THREE.Vector3();
  private readonly tmpHeadTopCam = new THREE.Vector3();
  private readonly tmpHeadBotCam = new THREE.Vector3();
  private readonly leftRestPos = new THREE.Vector3(-0.52, -0.78, -0.58);
  private readonly leftReleasePos = new THREE.Vector3(-0.68, -0.56, -0.62);
  private readonly tmpLeftPos = new THREE.Vector3();

  private readonly restPos = new THREE.Vector3(0.32, -0.44, -0.84);
  private readonly headCenterY: number;
  private readonly headRadiusY: number;

  constructor() {
    this.pivot.rotation.order = 'YXZ';
    this.wristPivot.rotation.order = 'YXZ';
    this.leftSupportPivot.rotation.order = 'YXZ';

    this.viewmodel.position.copy(this.restPos);
    this.viewmodel.scale.setScalar(0.86);
    this.viewmodel.add(this.pivot);
    this.pivot.add(this.rightForearmMount);
    this.pivot.add(this.wristPivot);
    this.wristPivot.add(this.rightHandMount);
    this.root.add(this.viewmodel);

    this.leftSupportPivot.add(this.leftArmMount);
    this.leftSupportPivot.scale.setScalar(0.86);
    this.leftSupportPivot.visible = false;
    this.root.add(this.leftSupportPivot);

    // Materiales low-poly facetados (coherentes con CharacterModels.ts)
    this.gripMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.84,
      metalness: 0.04,
      flatShading: true,
    });
    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x262a33,
      roughness: 0.44,
      metalness: 0.32,
      flatShading: true,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0xd9ff3f,
      roughness: 0.56,
      metalness: 0.1,
      flatShading: true,
    });
    this.bumperMat = new THREE.MeshStandardMaterial({
      color: 0x12151c,
      roughness: 0.5,
      metalness: 0.15,
      flatShading: true,
    });
    this.stringsMat = new THREE.MeshBasicMaterial({
      color: 0xecfccb,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });

    // Construir brazos y manos low-poly iniciales (Pelotari por defecto; se actualiza en vivo al personaje activo)
    this.applyCharacterAppearance('pelotari');

    // Raqueta low-poly facetada montada en wristPivot (coherente con attachRacket de CharacterModels.ts)
    const handleLen = RACKET_LENGTH * 0.41;
    const headRadiusY = RACKET_LENGTH * 0.25;
    const headRadiusX = 0.13;
    this.headRadiusY = headRadiusY;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.021, handleLen, 6),
      this.gripMat,
    );
    handle.position.set(0, 0.08, 0);
    this.wristPivot.add(handle);

    const gripBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0218, 0.0218, 0.044, 6),
      this.accentMat,
    );
    gripBand.position.set(0, 0.135, 0);
    this.wristPivot.add(gripBand);

    const buttCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.022, 0.022, 6),
      this.frameMat,
    );
    buttCap.position.set(0, 0.08 - handleLen / 2 - 0.008, 0);
    this.wristPivot.add(buttCap);

    ([-1, 1] as const).forEach((s) => {
      const throat = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.125, 0.019), this.frameMat);
      throat.position.set(s * 0.036, handleLen / 2 + 0.115, 0);
      throat.rotation.z = -s * 0.42;
      this.wristPivot.add(throat);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.085, 0.022), this.accentMat);
      trim.position.set(s * 0.043, handleLen / 2 + 0.118, 0);
      trim.rotation.z = -s * 0.42;
      this.wristPivot.add(trim);
    });

    const headCenterY = handleLen / 2 + 0.11 + headRadiusY;
    this.headCenterY = headCenterY;

    this.bridgeBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.118, 0.024, 0.024),
      this.accentMat,
    );
    this.bridgeBar.position.set(0, handleLen / 2 + 0.16, 0);
    this.bridgeBar.visible = false;
    this.wristPivot.add(this.bridgeBar);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, headCenterY, 0);
    this.wristPivot.add(this.headGroup);

    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(headRadiusY, 0.0155, 6, 16),
      this.frameMat,
    );
    frame.scale.set(headRadiusX / headRadiusY, 1, 0.78);
    this.headGroup.add(frame);

    const bumper = new THREE.Mesh(
      new THREE.TorusGeometry(headRadiusY + 0.004, 0.012, 6, 12, Math.PI * 0.9),
      this.bumperMat,
    );
    bumper.scale.set(headRadiusX / headRadiusY, 1, 0.84);
    bumper.position.y = 0.002;
    bumper.rotation.z = (Math.PI - Math.PI * 0.9) * 0.5;
    this.headGroup.add(bumper);

    ([-1, 1] as const).forEach((s) => {
      const sideDecal = new THREE.Mesh(
        new THREE.BoxGeometry(0.015, 0.088, 0.023),
        this.accentMat,
      );
      sideDecal.position.set(s * headRadiusX, 0, 0);
      this.headGroup.add(sideDecal);
    });

    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(headRadiusY - 0.01, 16),
      this.stringsMat,
    );
    strings.scale.set(headRadiusX / headRadiusY, 1, 1);
    this.headGroup.add(strings);

    this.applyRacketAppearance('clasica');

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

    // Cinta 3D en espacio de cámara (normal blending para que contraste fuerte incluso sobre fondos neón)
    const vertCount = TRAIL_SEGMENTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.trailTopHistory.push(new THREE.Vector3());
      this.trailBotHistory.push(new THREE.Vector3());
      const fade = Math.pow(1 - i / (TRAIL_SEGMENTS - 1), 1.35);
      colors[i * 6 + 0] = fade;
      colors[i * 6 + 1] = fade;
      colors[i * 6 + 2] = fade;
      colors[i * 6 + 3] = fade * 0.65;
      colors[i * 6 + 4] = fade * 0.65;
      colors[i * 6 + 5] = fade * 0.65;
      if (i < TRAIL_SEGMENTS - 1) {
        const k = i * 2;
        indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
    const trailGeo = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(positions, 3);
    trailGeo.setAttribute('position', this.trailPosAttr);
    trailGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    trailGeo.setIndex(indices);

    this.trailMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.trailMesh = new THREE.Mesh(trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.root.add(this.trailMesh);

    this.root.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.trailCount = 0;
      this.trailFade = 0;
      this.trailMesh.visible = false;
      this.leftSupportPivot.visible = false;
    }
  }

  private disposeGroupChildren(group: THREE.Group): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) geos.add(obj.geometry);
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((mm) => mats.add(mm));
        else if (m) mats.add(m);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    group.clear();
  }

  /**
   * Construye antebrazos y manos low-poly facetados (mismo lenguaje geométrico octagonal
   * y paleta exacta de ropa/guantes/puños/piel de `CharacterModels.ts`, sin dedos realistas).
   */
  private applyCharacterAppearance(characterId: CharacterId): void {
    if (this.currentCharacterId === characterId) return;
    this.currentCharacterId = characterId;

    this.disposeGroupChildren(this.rightForearmMount);
    this.disposeGroupChildren(this.rightHandMount);
    this.disposeGroupChildren(this.leftArmMount);

    const style = getCharacterArmStyle(characterId);
    const s = style.scale;

    const flat = (hex: number, roughness = 0.8, metalness = 0.04) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness,
        metalness,
        flatShading: true,
      });

    const skinMat = flat(style.skinHex, 0.74, 0.02);
    const forearmMat =
      style.forearmHex === style.skinHex ? skinMat : flat(style.forearmHex, 0.82, 0.04);
    const cuffMat = style.cuffHex !== null ? flat(style.cuffHex, 0.84, 0.04) : null;
    const gloveMat = style.gloveHex !== null ? flat(style.gloveHex, 0.82, 0.04) : null;
    const stripeMat = style.stripeHex !== null ? flat(style.stripeHex, 0.66, 0.04) : null;

    // --- ANTEBRAZO DERECHO (anclado en la muñeca local y=0, extendiéndose hacia abajo-derecha-atrás) ---
    const rForearmGroup = new THREE.Group();
    rForearmGroup.position.set(0.005, -0.012, 0.012);
    rForearmGroup.rotation.set(-0.56, 0.04, 0.2);
    this.rightForearmMount.add(rForearmGroup);

    const rForearmMesh = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.36, 0.058 * s, 0.056 * s, 0.056 * s, 0.56, 0, 0.56),
        makeOctRing(-0.22, 0.054 * s, 0.053 * s, 0.053 * s, 0.56, 0, 0.56),
        makeOctRing(-0.09, 0.049 * s, 0.048 * s, 0.048 * s, 0.56, 0, 0.56),
        makeOctRing(-0.01, 0.044 * s, 0.043 * s, 0.043 * s, 0.58, 0, 0.58),
      ]),
      forearmMat,
    );
    rForearmGroup.add(rForearmMesh);

    if (stripeMat) {
      // Franja lateral naranja característica de la chamarra de Pelotari
      const rStripe = new THREE.Mesh(new THREE.BoxGeometry(0.011 * s, 0.31, 0.019 * s), stripeMat);
      rStripe.position.set(0.052 * s, -0.195, 0.004);
      rStripe.rotation.z = -0.032;
      rForearmGroup.add(rStripe);
    }

    if (cuffMat) {
      const rCuff = new THREE.Mesh(
        createLoftedGeometry([
          makeOctRing(-0.056, 0.048 * s, 0.046 * s, 0.046 * s, 0.58, 0, 0.58),
          makeOctRing(0.006, 0.045 * s, 0.044 * s, 0.044 * s, 0.58, 0, 0.58),
        ]),
        cuffMat,
      );
      rForearmGroup.add(rCuff);
    }

    // --- MANO DERECHA LOW-POLY (puño/mitón facetado abrazando el grip, sin dedos realistas) ---
    const rHandBase = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.02, 0.044 * s, 0.041 * s, 0.041 * s, 0.6, 0, 0.6),
        makeOctRing(0.022, 0.049 * s, 0.045 * s, 0.044 * s, 0.62, 0, 0.62),
        makeOctRing(0.058, 0.047 * s, 0.043 * s, 0.042 * s, 0.62, 0, 0.62),
      ]),
      gloveMat ?? skinMat,
    );
    rHandBase.position.set(0.005, 0.006, 0.008);
    this.rightHandMount.add(rHandBase);

    // Bloque facetado de dedos cerrados abrazando el mango
    const rFistWrap = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.036, 0.036 * s, 0.034 * s, 0.033 * s, 0.6, 0, 0.6),
        makeOctRing(0.0, 0.046 * s, 0.042 * s, 0.04 * s, 0.64, 0, 0.64),
        makeOctRing(0.034, 0.041 * s, 0.037 * s, 0.035 * s, 0.62, 0, 0.62),
      ]),
      skinMat,
    );
    rFistWrap.position.set(-0.002, 0.058, 0.004);
    rFistWrap.rotation.z = 0.06;
    this.rightHandMount.add(rFistWrap);

    // Pulgar low-poly estilizado apoyado sobre el borde interno del grip
    const rThumb = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.026, 0.018 * s, 0.018 * s, 0.018 * s, 0.6, 0, 0.6),
        makeOctRing(0.0, 0.023 * s, 0.022 * s, 0.021 * s, 0.6, 0, 0.6),
        makeOctRing(0.028, 0.017 * s, 0.017 * s, 0.016 * s, 0.6, 0, 0.6),
      ]),
      skinMat,
    );
    rThumb.position.set(-0.033 * s, 0.066, -0.012);
    rThumb.rotation.set(0.28, 0.14, 0.56);
    this.rightHandMount.add(rThumb);

    // --- BRAZO Y MANO IZQUIERDA DE APOYO (anclado en muñeca y=0, extendido hacia abajo-izquierda-atrás) ---
    const lForearmGroup = new THREE.Group();
    lForearmGroup.position.set(0, -0.012, 0.008);
    lForearmGroup.rotation.set(-0.52, -0.04, -0.34);
    this.leftArmMount.add(lForearmGroup);

    const lForearmMesh = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.34, 0.054 * s, 0.052 * s, 0.052 * s, 0.56, 0, 0.56),
        makeOctRing(-0.2, 0.05 * s, 0.049 * s, 0.049 * s, 0.56, 0, 0.56),
        makeOctRing(-0.08, 0.045 * s, 0.044 * s, 0.044 * s, 0.56, 0, 0.56),
        makeOctRing(-0.01, 0.041 * s, 0.04 * s, 0.04 * s, 0.58, 0, 0.58),
      ]),
      forearmMat,
    );
    lForearmGroup.add(lForearmMesh);

    if (stripeMat) {
      const lStripe = new THREE.Mesh(new THREE.BoxGeometry(0.01 * s, 0.29, 0.018 * s), stripeMat);
      lStripe.position.set(-0.048 * s, -0.185, 0.004);
      lStripe.rotation.z = 0.032;
      lForearmGroup.add(lStripe);
    }

    if (cuffMat) {
      const lCuff = new THREE.Mesh(
        createLoftedGeometry([
          makeOctRing(-0.052, 0.045 * s, 0.043 * s, 0.043 * s, 0.58, 0, 0.58),
          makeOctRing(0.006, 0.042 * s, 0.041 * s, 0.041 * s, 0.58, 0, 0.58),
        ]),
        cuffMat,
      );
      lForearmGroup.add(lCuff);
    }

    const lHandBase = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.024, 0.042 * s, 0.038 * s, 0.038 * s, 0.6, 0, 0.6),
        makeOctRing(0.014, 0.046 * s, 0.041 * s, 0.04 * s, 0.62, 0, 0.62),
        makeOctRing(0.044, 0.043 * s, 0.038 * s, 0.037 * s, 0.62, 0, 0.62),
      ]),
      gloveMat ?? skinMat,
    );
    lHandBase.position.set(0, -0.004, 0.002);
    this.leftArmMount.add(lHandBase);

    const lFistWrap = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.022, 0.034 * s, 0.031 * s, 0.03 * s, 0.6, 0, 0.6),
        makeOctRing(0.008, 0.042 * s, 0.036 * s, 0.034 * s, 0.64, 0, 0.64),
        makeOctRing(0.034, 0.036 * s, 0.03 * s, 0.028 * s, 0.62, 0, 0.62),
      ]),
      skinMat,
    );
    lFistWrap.position.set(0.005, 0.038, -0.012);
    lFistWrap.rotation.x = 0.42;
    this.leftArmMount.add(lFistWrap);

    const lThumb = new THREE.Mesh(
      createLoftedGeometry([
        makeOctRing(-0.022, 0.016 * s, 0.016 * s, 0.016 * s, 0.6, 0, 0.6),
        makeOctRing(0.0, 0.021 * s, 0.02 * s, 0.019 * s, 0.6, 0, 0.6),
        makeOctRing(0.024, 0.016 * s, 0.016 * s, 0.015 * s, 0.6, 0, 0.6),
      ]),
      skinMat,
    );
    lThumb.position.set(0.032 * s, 0.028, -0.01);
    lThumb.rotation.set(0.24, -0.14, -0.52);
    this.leftArmMount.add(lThumb);
  }

  private applyRacketAppearance(racketId: RacketId): void {
    if (this.currentRacketId === racketId) return;
    this.currentRacketId = racketId;
    const def = getRacketDef(racketId);
    const v = def.visual;
    this.baseFrameHex = v.frameHex;
    this.baseAccentHex = v.accentHex;
    this.baseStringsHex = v.stringsHex;
    this.frameMat.color.setHex(v.frameHex);
    this.accentMat.color.setHex(v.accentHex);
    this.bumperMat.color.setHex(v.bumperHex);
    this.gripMat.color.setHex(v.gripHex);
    this.stringsMat.color.setHex(v.stringsHex);
    this.headGroup.scale.set(v.headScaleX, v.headScaleY, v.frameThickness);
    this.bridgeBar.visible = Boolean(v.hasBridgeBar || v.throatStyle === 'heavy');
  }

  public setSunDirection(_sunDir: THREE.Vector3): void {
    // Los materiales low-poly facetados usan la iluminación direccional estándar de la escena
  }

  private pushTrailSample(top: THREE.Vector3, bot: THREE.Vector3): void {
    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      this.trailTopHistory[i].copy(this.trailTopHistory[i - 1]);
      this.trailBotHistory[i].copy(this.trailBotHistory[i - 1]);
    }
    this.trailTopHistory[0].copy(top);
    this.trailBotHistory[0].copy(bot);
    if (this.trailCount < TRAIL_SEGMENTS) {
      for (let i = this.trailCount; i < TRAIL_SEGMENTS; i++) {
        this.trailTopHistory[i].copy(top);
        this.trailBotHistory[i].copy(bot);
      }
      this.trailCount++;
    }
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const tp = this.trailTopHistory[i];
      const bp = this.trailBotHistory[i];
      this.trailPosAttr.setXYZ(i * 2, tp.x, tp.y, tp.z);
      this.trailPosAttr.setXYZ(i * 2 + 1, bp.x, bp.y, bp.z);
    }
    this.trailPosAttr.needsUpdate = true;
  }

  public sync(
    player: PlayerState | undefined,
    effectActive: boolean,
    dt: number,
    expectedReadySide: SwingSide | 'either' = 'either',
  ): void {
    if (!this.root.visible || !player) return;
    const safeDt = clamp(dt, 1 / 240, 0.05);

    const resolvedChar = resolveCharacterId(player.characterId);
    if (resolvedChar !== this.currentCharacterId) {
      this.applyCharacterAppearance(resolvedChar);
    }

    const resolvedRacket = resolveRacketId(player.racketId);
    if (resolvedRacket !== this.currentRacketId) {
      this.applyRacketAppearance(resolvedRacket);
    }

    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.35 && !player.isJumping && !player.isDiving) {
      this.bobPhase += safeDt * (6.2 + speed * (player.sprinting ? 1.2 : 0.85));
    }
    const bobX = speed > 0.35 && !player.isJumping ? Math.sin(this.bobPhase) * (player.sprinting ? 0.02 : 0.012) : 0;
    const bobY = speed > 0.35 && !player.isJumping ? Math.abs(Math.cos(this.bobPhase)) * (player.sprinting ? 0.024 : 0.015) : 0;

    // Balanceo suave por desplazamiento lateral (Overlapping Action / Additive Lean)
    const ax = clamp((player.vx - this.prevVx) / safeDt, -40, 40);
    this.prevVx = player.vx;
    const swayOffsetX = stepSpring(this.swayX, clamp(-player.vx * 0.005 - ax * 0.0007, -0.05, 0.05), 95, 15, safeDt);
    const swayOffsetRoll = stepSpring(this.swayRoll, clamp(-player.vx * 0.008 - ax * 0.001, -0.08, 0.08), 90, 14, safeDt);

    const isWhiff = player.wrongSideTimer > 0.55;
    const swingPhase = player.swingTimer > 0 ? clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1) : 0;
    const isSwinging = player.swingTimer > 0;
    const isCharging = player.chargeActive || player.serveCharging;
    const isBackhandSwing = isSwinging && player.swingSide === 'backhand';
    const isBackhandCharge = isCharging && player.swingSide === 'backhand';

    // Histéresis para postura de espera en Revés (evita parpadeos cuando la bola pasa por el centro)
    if (!player.isDiving && !isSwinging && !isCharging && expectedReadySide === 'backhand') {
      this.readyBackhandHold = Math.min(0.25, this.readyBackhandHold + safeDt);
    } else {
      this.readyBackhandHold = Math.max(0, this.readyBackhandHold - safeDt * 1.6);
    }
    const isBackhandReady = this.readyBackhandHold > 0.08;

    const recoveryRatio =
      player.landingRecoveryTimer > 0 && player.landingRecoveryDuration > 0
        ? clamp(player.landingRecoveryTimer / player.landingRecoveryDuration, 0, 1)
        : 0;
    const diveRecoveryRatio =
      player.diveRecoveryTimer > 0 && player.diveRecoveryDuration > 0
        ? clamp(player.diveRecoveryTimer / player.diveRecoveryDuration, 0, 1)
        : 0;

    // Active Ragdoll: toque sutil y firme de impacto al conectar (p ≈ 0.44)
    if (isSwinging && this.prevSwingPhase < 0.44 && swingPhase >= 0.44 && !isWhiff) {
      const qAmp =
        player.lastSwingQuality === 'remate'
          ? 1.0
          : player.lastSwingQuality === 'perfecto'
            ? 0.78
            : player.lastSwingQuality === 'bueno'
              ? 0.52
              : 0.3;
      this.recoilZ.vel += 0.85 * qAmp;
      this.recoilPitch.vel += 1.65 * qAmp;
    }
    if (player.wrongSideTimer > 0.55 && this.prevWrongSideTimer <= 0.55) {
      this.recoilPitch.vel += 2.4;
    }
    this.prevSwingPhase = swingPhase;
    this.prevWrongSideTimer = player.wrongSideTimer;

    const rZ = clamp(stepSpring(this.recoilZ, 0, 180, 20, safeDt), -0.05, 0.08);
    const rPitch = clamp(stepSpring(this.recoilPitch, 0, 170, 18, safeDt), -0.18, 0.24);

    // Colores de lectura inmediata en los acentos y cuerdas (respetando el marco base de la raqueta)
    if (player.isDiving) {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.set('#fb7185');
      this.stringsMat.color.set('#fda4af');
      this.stringsMat.opacity = 0.72;
    } else if (isSwinging && isWhiff) {
      this.frameMat.color.set('#fb7185');
      this.accentMat.color.set('#fb7185');
      this.stringsMat.color.set('#fb7185');
      this.stringsMat.opacity = 0.55;
    } else if (isSwinging && (player.lastSwingQuality === 'remate' || player.isJumping)) {
      this.frameMat.color.set('#fb7185');
      this.accentMat.color.set('#facc15');
      this.stringsMat.color.set('#facc15');
      this.stringsMat.opacity = 0.78;
    } else if (player.isJumping) {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.set('#facc15');
      this.stringsMat.color.set('#fde047');
      this.stringsMat.opacity = 0.64;
    } else if (player.chargeActive && player.chargeLevel >= 0.85) {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.set(isBackhandCharge ? '#38bdf8' : '#facc15');
      this.stringsMat.color.set(isBackhandCharge ? '#e0f2fe' : '#fde047');
      this.stringsMat.opacity = 0.74;
    } else if (isBackhandSwing || isBackhandCharge || isBackhandReady) {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.set('#38bdf8');
      this.stringsMat.color.set('#bae6fd');
      this.stringsMat.opacity = isBackhandSwing ? 0.68 : isBackhandCharge ? 0.6 : 0.48;
    } else if (effectActive) {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.set('#67e8f9');
      this.stringsMat.color.set('#67e8f9');
      this.stringsMat.opacity = 0.56;
    } else {
      this.frameMat.color.setHex(this.baseFrameHex);
      this.accentMat.color.setHex(this.baseAccentHex);
      this.stringsMat.color.setHex(this.baseStringsHex);
      this.stringsMat.opacity = 0.32;
    }

    // Pose objetivo en orden YXZ:
    // ry: giro de cara (+ gira a izq, - gira a der, 0 = cuerdas planas al frontis)
    // rx: inclinación frontal (- inclina punta adelante, + hacia atrás)
    // rz: inclinación lateral (+ inclina punta a la IZQUIERDA, - inclina punta a la DERECHA)
    let tx = this.restPos.x;
    let ty = this.restPos.y;
    let tz = this.restPos.z;
    let rx = -0.16;
    let ry = -0.34;
    let rz = -0.22;
    let wx = 0;
    let wy = 0;
    let wz = 0;
    let smoothTime = 0.08;
    let targetLeftSupport = 0;
    let leftReleasing = false;
    let recordTrail = false;
    let trailColorHex = '#d9ff3f';
    let trailTargetOpacity = 0;

    if (player.isDiving) {
      const isBackhand = player.swingSide === 'backhand';
      smoothTime = 0.055;
      tx = isBackhand ? -0.32 : 0.32;
      ty = -0.52;
      tz = -1.0;
      rx = -0.52;
      ry = isBackhand ? 0.42 : -0.42;
      rz = isBackhand ? 0.72 : -0.72;
      if (isSwinging) {
        recordTrail = true;
        trailColorHex = '#fb7185';
        trailTargetOpacity = 0.55;
      }
    } else if (isSwinging) {
      const p = swingPhase;
      const isBackhand = player.swingSide === 'backhand';
      const isAlta = player.swingType === 'alta';
      const isSmash = (player.lastSwingQuality === 'remate' || player.isJumping) && !isWhiff;
      const whiffWobble = isWhiff ? Math.sin(p * Math.PI * 3) * 0.16 : 0;

      // Durante el swing respondemos rápido y limpio para dibujar el arco sin retraso
      smoothTime = 0.022;
      recordTrail = p >= 0.18 && p <= 0.84;
      const trailEnv = Math.sin(clamp((p - 0.16) / 0.7, 0, 1) * Math.PI);

      if (isSmash) {
        trailColorHex = '#facc15';
        trailTargetOpacity = 0.78 * trailEnv;
        if (p < 0.26) {
          const w = easeOutCubic(p / 0.26);
          tx = lerpVal(isBackhand ? -0.26 : 0.26, isBackhand ? -0.18 : 0.22, w);
          ty = lerpVal(-0.28, 0.24, w);
          tz = lerpVal(-0.82, -0.72, w);
          rx = lerpVal(-0.15, 0.48, w); // Punta hacia atrás sobre la cabeza
          ry = lerpVal(0, isBackhand ? 0.25 : -0.25, w);
          rz = lerpVal(0, isBackhand ? 0.28 : -0.28, w);
          wx = lerpVal(0, 0.35, w);
        } else {
          const k = easeInOutCubic((p - 0.26) / 0.74);
          tx = lerpVal(isBackhand ? -0.18 : 0.22, isBackhand ? 0.34 : -0.32, k);
          ty = lerpVal(0.24, -0.46, k);
          tz = lerpVal(-0.72, -1.02, Math.sin(k * Math.PI));
          rx = lerpVal(0.48, -1.18, k); // Bajada vertical limpia sobre la pelota
          ry = lerpVal(isBackhand ? 0.25 : -0.25, isBackhand ? -0.45 : 0.45, k);
          rz = lerpVal(isBackhand ? 0.28 : -0.28, isBackhand ? -0.42 : 0.42, k);
          wx = lerpVal(0.35, -0.48, smoothstep(0.15, 0.6, k));
        }
      } else if (isBackhand) {
        /**
         * REVÉS EN ARCO CIRCULAR REAL (Izquierda -> Centro -> Arriba-Derecha):
         * - Todo el golpe describe una trayectoria polar limpia alrededor del pecho:
         *     arcAngle: -54° (IZQ) -> 0° (CENTRO, cuerdas cuadradas) -> +52° (ARRIBA-DER)
         * - La cabeza de la raqueta SIEMPRE apunta arriba/diagonal (rz: +0.92 -> 0 -> -0.52),
         *   nunca se invierte ni gira bruscamente en gimbal.
         */
        trailColorHex = isWhiff ? '#fb7185' : '#38bdf8';
        trailTargetOpacity = (isWhiff ? 0.42 : 0.82) * trailEnv;

        let arcAngle: number;
        if (p < 0.22) {
          // 1. Anticipation: carga rápida y nítida en el lado IZQUIERDO
          const w = easeOutCubic(p / 0.22);
          arcAngle = lerpVal(-0.46, -0.94, w); // -26° -> -54° izquierda
          ty = lerpVal(-0.36, -0.42, w);
          rx = lerpVal(-0.14, -0.06, w);
          ry = lerpVal(0.55, 1.05, w);
          rz = lerpVal(0.5, 0.9, w); // Punta hacia ARRIBA-IZQUIERDA
          // Kinetic Chain: muñeca ligeramente retrasada hacia la izquierda
          wy = lerpVal(0.1, 0.28, w);
          wz = lerpVal(0.1, 0.26, w);
          targetLeftSupport = 1 - smoothstep(0.12, 0.22, p) * 0.65;
        } else if (p < 0.58) {
          // 2. Barrido explosivo IZQUIERDA -> CENTRO -> DERECHA
          const rawK = (p - 0.22) / 0.36;
          const k = easeInOutCubic(rawK);
          const wristSnap = smoothstep(0.26, 0.88, rawK);
          arcAngle = lerpVal(-0.94, 0.62, k); // -54° -> 0° (contacto) -> +36° derecha
          ty = lerpVal(-0.42, isAlta ? -0.04 : -0.18, k);
          rx = lerpVal(-0.06, isAlta ? -0.34 : -0.24, k);
          ry = lerpVal(1.05, -0.52, k); // Pasa exactamente por ry = 0 en el centro!
          rz = lerpVal(0.9, -0.22, k) + whiffWobble; // Barrido natural arriba-izq -> vertical -> arriba-der
          wy = lerpVal(0.28, -0.26, wristSnap);
          wz = lerpVal(0.26, -0.2, wristSnap);
          wx = lerpVal(0, isAlta ? -0.22 : -0.12, wristSnap);
          targetLeftSupport = 0;
          leftReleasing = rawK < 0.55;
        } else {
          // 3. Terminación alta y elegante a la DERECHA (raqueta arriba-derecha, NUNCA boca abajo)
          const f = easeOutCubic((p - 0.58) / 0.42);
          arcAngle = lerpVal(0.62, 0.88, f); // +36° -> +50° derecha
          ty = lerpVal(isAlta ? -0.04 : -0.18, isAlta ? 0.14 : 0.04, f);
          rx = lerpVal(isAlta ? -0.34 : -0.24, isAlta ? -0.44 : -0.34, f);
          ry = lerpVal(-0.52, -0.82, f);
          rz = lerpVal(-0.22, -0.52, f) + whiffWobble * (1 - f);
          wy = lerpVal(-0.26, -0.32, f);
          wz = lerpVal(-0.2, -0.26, f);
          wx = lerpVal(isAlta ? -0.22 : -0.12, -0.24, f);
          targetLeftSupport = 0;
        }

        const reach = ARC_RADIUS + Math.sin(clamp((p - 0.18) / 0.5, 0, 1) * Math.PI) * 0.12;
        tx = Math.sin(arcAngle) * reach;
        tz = ARC_ORIGIN_Z - Math.cos(arcAngle) * reach;
      } else {
        /**
         * DERECHA EN ARCO CIRCULAR REAL (Derecha -> Centro -> Arriba-Izquierda):
         */
        trailColorHex = isWhiff ? '#fb7185' : '#d9ff3f';
        trailTargetOpacity = (isWhiff ? 0.38 : 0.72) * trailEnv;

        let arcAngle: number;
        if (p < 0.22) {
          const w = easeOutCubic(p / 0.22);
          arcAngle = lerpVal(0.46, 0.92, w); // +26° -> +53° derecha
          ty = lerpVal(-0.4, -0.44, w);
          rx = lerpVal(-0.14, -0.06, w);
          ry = lerpVal(-0.42, -1.04, w);
          rz = lerpVal(-0.26, -0.84, w); // Punta hacia ARRIBA-DERECHA
          wy = lerpVal(0, -0.26, w);
          wz = lerpVal(0, -0.24, w);
        } else if (p < 0.58) {
          const rawK = (p - 0.22) / 0.36;
          const k = easeInOutCubic(rawK);
          const wristSnap = smoothstep(0.26, 0.88, rawK);
          arcAngle = lerpVal(0.92, -0.58, k); // +53° -> 0° (contacto) -> -33° izquierda
          ty = lerpVal(-0.44, isAlta ? -0.04 : -0.2, k);
          rx = lerpVal(-0.06, isAlta ? -0.34 : -0.24, k);
          ry = lerpVal(-1.04, 0.52, k);
          rz = lerpVal(-0.84, 0.24, k) + whiffWobble;
          wy = lerpVal(-0.26, 0.26, wristSnap);
          wz = lerpVal(-0.24, 0.22, wristSnap);
          wx = lerpVal(0, isAlta ? -0.22 : -0.12, wristSnap);
        } else {
          const f = easeOutCubic((p - 0.58) / 0.42);
          arcAngle = lerpVal(-0.58, -0.82, f); // -33° -> -47° izquierda
          ty = lerpVal(isAlta ? -0.04 : -0.2, isAlta ? 0.14 : 0.04, f);
          rx = lerpVal(isAlta ? -0.34 : -0.24, isAlta ? -0.44 : -0.34, f);
          ry = lerpVal(0.52, 0.82, f);
          rz = lerpVal(0.24, 0.56, f) + whiffWobble * (1 - f);
          wy = lerpVal(0.26, 0.32, f);
          wz = lerpVal(0.22, 0.28, f);
          wx = lerpVal(isAlta ? -0.22 : -0.12, -0.24, f);
        }

        const reach = ARC_RADIUS + Math.sin(clamp((p - 0.18) / 0.5, 0, 1) * Math.PI) * 0.12;
        tx = Math.sin(arcAngle) * reach;
        tz = ARC_ORIGIN_Z - Math.cos(arcAngle) * reach;
      }
    } else if (isCharging) {
      const isBackhand = player.swingSide === 'backhand';
      smoothTime = 0.075;
      const c = easeOutCubic(clamp(player.chargeLevel || 0.42, 0.18, 1));
      const tremor = c >= 0.88 ? Math.sin(performance.now() * 0.055) * 0.009 : 0;

      if (isBackhand) {
        // Anticipation de Revés: arco hacia la IZQUIERDA con mano izquierda firme en el cuello
        const arcAngle = lerpVal(-0.44, -0.92, c);
        tx = Math.sin(arcAngle) * ARC_RADIUS + tremor + bobX * 0.4;
        ty = lerpVal(-0.36, -0.4, c) + bobY * 0.4;
        tz = ARC_ORIGIN_Z - Math.cos(arcAngle) * ARC_RADIUS;
        rx = lerpVal(-0.16, -0.06, c);
        ry = lerpVal(0.52, 1.04, c);
        rz = lerpVal(0.5, 0.88, c); // Punta siempre ARRIBA-IZQUIERDA
        wy = lerpVal(0.08, 0.24, c);
        wz = lerpVal(0.08, 0.22, c);
        targetLeftSupport = 1.0;
      } else {
        const arcAngle = lerpVal(0.44, 0.9, c);
        tx = Math.sin(arcAngle) * ARC_RADIUS + tremor + bobX * 0.4;
        ty = lerpVal(-0.4, -0.42, c) + bobY * 0.4;
        tz = ARC_ORIGIN_Z - Math.cos(arcAngle) * ARC_RADIUS;
        rx = lerpVal(-0.16, -0.06, c);
        ry = lerpVal(-0.4, -1.02, c);
        rz = lerpVal(-0.24, -0.82, c); // Punta siempre ARRIBA-DERECHA
        wy = lerpVal(0, -0.22, c);
        wz = lerpVal(0, -0.2, c);
      }
    } else {
      const readyForehand = expectedReadySide === 'forehand';
      smoothTime = 0.095;
      const airLiftY = player.isJumping ? 0.12 : 0;
      const recoveryDropY =
        recoveryRatio > 0 ? -0.14 * recoveryRatio : diveRecoveryRatio > 0 ? -0.22 * diveRecoveryRatio : 0;

      if (isBackhandReady) {
        // Espera en Revés: postura limpia y estable en el tercio IZQUIERDO con mano izquierda apoyada
        const arcAngle = -0.44;
        tx = Math.sin(arcAngle) * ARC_RADIUS + bobX;
        ty = -0.36 + bobY + (effectActive ? 0.025 : 0) + airLiftY + recoveryDropY;
        tz = ARC_ORIGIN_Z - Math.cos(arcAngle) * ARC_RADIUS - (effectActive ? 0.03 : 0);
        rx = -0.16 + (player.isJumping ? 0.22 : recoveryRatio * 0.22 + diveRecoveryRatio * 0.34);
        ry = 0.56 + (effectActive ? 0.14 : 0);
        rz = 0.5;
        wy = 0.08;
        wz = 0.08;
        targetLeftSupport = player.isJumping || diveRecoveryRatio > 0.25 ? 0.2 : 0.95;
      } else {
        tx = this.restPos.x + bobX + (readyForehand ? 0.08 : 0);
        ty = this.restPos.y + bobY + (effectActive ? 0.025 : 0) + airLiftY + recoveryDropY;
        tz = this.restPos.z - (effectActive ? 0.03 : 0) + (player.isJumping ? 0.06 : 0);
        rx = -0.16 + (player.isJumping ? 0.24 : recoveryRatio * 0.24 + diveRecoveryRatio * 0.36);
        ry = -0.34 + (effectActive ? -0.24 : readyForehand ? -0.24 : 0);
        rz = -0.22 + (effectActive ? -0.12 : readyForehand ? -0.18 : 0);
      }
    }

    const targets = [
      tx + swayOffsetX,
      ty,
      tz,
      rx,
      ry,
      rz + swayOffsetRoll,
      wx,
      wy,
      wz,
    ];

    if (!this.channelsInitialized) {
      for (let i = 0; i < 9; i++) {
        this.ch[i].val = targets[i];
        this.ch[i].vel = 0;
      }
      this.channelsInitialized = true;
    } else {
      const maxPosSpeed = isSwinging ? 14 : 6;
      const maxRotSpeed = isSwinging ? 22 : 10;
      for (let i = 0; i < 3; i++) {
        smoothDamp(this.ch[i], targets[i], smoothTime, maxPosSpeed, safeDt);
      }
      for (let i = 3; i < 9; i++) {
        smoothDamp(this.ch[i], targets[i], smoothTime, maxRotSpeed, safeDt);
      }
    }

    this.viewmodel.position.set(this.ch[0].val, this.ch[1].val, this.ch[2].val + rZ);
    this.pivot.rotation.set(this.ch[3].val, this.ch[4].val, this.ch[5].val);
    this.wristPivot.rotation.set(this.ch[6].val + rPitch, this.ch[7].val, this.ch[8].val);

    // Transformada exacta wristPivot -> espacio de cámara (this.root)
    this.viewmodel.updateMatrix();
    this.pivot.updateMatrix();
    this.wristPivot.updateMatrix();
    this.tmpMat.copy(this.viewmodel.matrix).multiply(this.pivot.matrix).multiply(this.wristPivot.matrix);

    // Mano izquierda de apoyo (longitud fija, sigue el cuello de la raqueta en Revés sin estirarse jamás)
    const supportRate = targetLeftSupport > this.leftSupportBlend ? 14 : 16;
    this.leftSupportBlend += (targetLeftSupport - this.leftSupportBlend) * Math.min(1, safeDt * supportRate);
    const showLeft = this.leftSupportBlend > 0.03;
    this.leftSupportPivot.visible = showLeft;
    if (showLeft) {
      this.tmpThroatCam.set(-0.04, 0.23, 0.015).applyMatrix4(this.tmpMat);
      const retreat = leftReleasing ? this.leftReleasePos : this.leftRestPos;
      this.tmpLeftPos.lerpVectors(retreat, this.tmpThroatCam, clamp(this.leftSupportBlend, 0, 1));
      this.leftSupportPivot.position.copy(this.tmpLeftPos);
      // Orientar suavemente la mano izquierda acompañando el ángulo del cuello de la raqueta
      this.leftSupportPivot.rotation.set(
        this.ch[3].val * 0.65 - 0.12,
        this.ch[4].val * 0.55 + 0.25,
        this.ch[5].val * 0.72 - 0.18,
      );
    }

    // Estela 3D limpia en espacio de cámara siguiendo la cabeza de la raqueta
    if (recordTrail) {
      this.tmpHeadTopCam.set(0, this.headCenterY + this.headRadiusY * 0.9, 0).applyMatrix4(this.tmpMat);
      this.tmpHeadBotCam.set(0, this.headCenterY - this.headRadiusY * 0.65, 0).applyMatrix4(this.tmpMat);
      this.pushTrailSample(this.tmpHeadTopCam, this.tmpHeadBotCam);
      this.trailFade = trailTargetOpacity;
      this.trailMat.color.set(trailColorHex);
      this.trailMat.opacity = this.trailFade;
      this.trailMesh.visible = this.trailCount >= 2 && this.trailFade > 0.02;
    } else if (this.trailFade > 0.01) {
      this.trailFade = Math.max(0, this.trailFade - safeDt * 5.8);
      this.trailMat.opacity = this.trailFade;
      this.trailMesh.visible = this.trailFade > 0.01;
      if (this.trailFade <= 0.01) {
        this.trailCount = 0;
      }
    } else {
      this.trailCount = 0;
      this.trailMesh.visible = false;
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
