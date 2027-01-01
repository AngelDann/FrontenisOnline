import {
  PLAYER_SPRINT_SPEED,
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
  ActiveRagdollLayer,
  RigInertializer,
  SecondarySpringSystem,
  computeAdditiveLeanAndSurface,
  computeFootLockBodyOffsetY,
  solveLeftHandWorldIK,
  type PoseMap,
} from './AnimationPhysics';
import {
  applyLandingRecoveryOverlay,
  applyRigPose,
  sampleAnticipationChargePose,
  sampleDivePose,
  sampleDiveRecoveryPose,
  sampleJumpPose,
  sampleKineticSwingPose,
  sampleLocomotionPose,
  samplePoseForAction,
  updatePonytail,
  type CharacterAnimId,
  type Pose,
} from './CharacterAnimator';
import { createCharacterRig, type CharacterRig } from './CharacterModels';
import { DEFAULT_SUN_DIRECTION } from './EnvironmentBuilder';
import { createContactAoTexture } from './ProceduralTextures';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

let sharedContactAoTex: THREE.CanvasTexture | null = null;
function getContactAoTex(): THREE.CanvasTexture {
  if (!sharedContactAoTex) sharedContactAoTex = createContactAoTexture(128);
  return sharedContactAoTex;
}

const OUTLINE_COLOR_HEX = {
  blue: 0x3b82f6,
  red: 0xef4444,
} as const;

const MUTED_TINT = new THREE.Color('#475569');

/**
 * Calcula normales suavizadas por posición compartida para que el casco invertido (BackSide)
 * cree una silueta continua sin grietas incluso en mallas low-poly con flatShading.
 */
function ensureSmoothNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.getAttribute('aSmoothNormal')) return geo;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return geo;
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const normAttr = geo.getAttribute('normal');
  const accum = new Map<string, [number, number, number]>();
  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 1000)}_${Math.round(posAttr.getY(i) * 1000)}_${Math.round(posAttr.getZ(i) * 1000)}`;
    const prev = accum.get(key);
    if (prev) {
      prev[0] += normAttr.getX(i);
      prev[1] += normAttr.getY(i);
      prev[2] += normAttr.getZ(i);
    } else {
      accum.set(key, [normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)]);
    }
  }
  const smooth = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 1000)}_${Math.round(posAttr.getY(i) * 1000)}_${Math.round(posAttr.getZ(i) * 1000)}`;
    const n = accum.get(key)!;
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    smooth[i * 3 + 0] = n[0] / len;
    smooth[i * 3 + 1] = n[1] / len;
    smooth[i * 3 + 2] = n[2] / len;
  }
  geo.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smooth, 3));
  return geo;
}

function createSilhouetteMaterial(colorHex: number, thickness = 0.024): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThickness: { value: thickness },
    },
    vertexShader: `
      attribute vec3 aSmoothNormal;
      uniform float uThickness;
      void main() {
        vec3 extruded = position + aSmoothNormal * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    depthTest: true,
  });
}

interface MaterialSnapshot {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseOpacity: number;
  baseTransparent: boolean;
}

function makeNameBadge(text: string, ringColor: string, racketId: RacketId): THREE.Sprite {
  const racket = getRacketDef(racketId);
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 88;
  const ctx = canvas.getContext('2d')!;

  // Pastilla principal del nombre
  ctx.fillStyle = 'rgba(10, 18, 30, 0.80)';
  ctx.beginPath();
  ctx.roundRect(14, 6, 252, 42, 21);
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = '700 24px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 14), 140, 28);

  // Sub-pastilla con el nombre y color de la raqueta equipada
  ctx.fillStyle = 'rgba(10, 18, 30, 0.86)';
  ctx.beginPath();
  ctx.roundRect(66, 52, 148, 28, 14);
  ctx.fill();
  ctx.strokeStyle = racket.visual.accentCss;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = racket.visual.accentCss;
  ctx.beginPath();
  ctx.arc(84, 66, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 15px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(racket.name.toUpperCase(), 146, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.155, 0.049, 1);
  return sprite;
}

/**
 * Renderiza cualquiera de los 4 personajes low-poly articulados (Pelotari, Alba, Kai, Bruno)
 * aplicando los 15 principios de animación procedural:
 * Gait, Foot Locking, Counter-Rotation, Overlapping Action, Additive Lean, Stride Warping,
 * Anticipation, Hang Time, Landing Recovery, Motion Warping, Surface Normal, Hand IK,
 * Inertialization, Kinetic Chain y Active Ragdoll.
 */
export interface PositioningAssistVisual {
  enabled: boolean;
  active: boolean;
  strength: number;
  dirX: number;
  dirZ: number;
}

export class PlayerMesh {
  public readonly root = new THREE.Group();
  private readonly modelPivot = new THREE.Group();
  private readonly rig: CharacterRig;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringBaseHex: string;
  private readonly assistPivot: THREE.Group | null = null;
  private readonly assistArc: THREE.Mesh | null = null;
  private readonly assistArcMat: THREE.MeshBasicMaterial | null = null;
  private readonly antennaGroup: THREE.Group | null = null;
  private readonly antennaFlexPivot: THREE.Group | null = null;
  private readonly antennaTip: THREE.Mesh | null = null;
  private readonly antennaTipMat: THREE.MeshBasicMaterial | null = null;
  private readonly antennaHalo: THREE.Mesh | null = null;
  private readonly antennaHaloMat: THREE.MeshBasicMaterial | null = null;
  private readonly contactAo: THREE.Mesh;
  private readonly contactAoMat: THREE.MeshBasicMaterial;
  private readonly jumpAura: THREE.Mesh;
  private readonly jumpAuraMat: THREE.MeshBasicMaterial;
  private readonly swooshArc: THREE.Mesh;
  private readonly swooshMat: THREE.MeshBasicMaterial;

  // Sistemas procedurales de animación
  private readonly inertializer = new RigInertializer();
  private readonly secondarySprings = new SecondarySpringSystem();
  private readonly activeRagdoll = new ActiveRagdollLayer();
  private readonly inertialPoseOut: PoseMap = {};

  // Estado cinemático y detección de transiciones/impactos
  private animPhase = 0;
  private smoothY = 0;
  private currentYaw = 0;
  private prevVx = 0;
  private prevVy = 0;
  private prevVz = 0;
  private smoothAx = 0;
  private smoothAy = 0;
  private smoothAz = 0;
  private prevTorsoYaw = 0;
  private wasAirborne = false;
  private wasDiving = false;
  private prevDiveProg = 0;
  private prevSwingPhase = 0;
  private prevWrongSideTimer = 0;
  private landingImpactStrength = 0.85;
  private localTouchdownTimer = 0;
  private lastDiveYaw = 0;

  private readonly badge: THREE.Sprite | null = null;
  public readonly isLocalPlayer: boolean;
  public readonly characterId: CharacterId;
  public readonly racketId: RacketId;
  public readonly nickname: string;
  public readonly team: 'A' | 'B';
  private currentOutline: 'blue' | 'red' | null = null;
  private outlineMeshes: THREE.Mesh[] = [];
  private outlineMat: THREE.ShaderMaterial | null = null;
  private currentMuted = false;
  private materialSnapshots: MaterialSnapshot[] | null = null;

  constructor(
    player: PlayerState,
    isLocal: boolean,
    _sunDirection: THREE.Vector3 = DEFAULT_SUN_DIRECTION,
  ) {
    this.isLocalPlayer = isLocal;
    const ringHex = isLocal ? '#d9ff3f' : player.team === 'A' ? '#38bdf8' : '#f97316';
    this.ringBaseHex = ringHex;

    // Aro indicador en cancha
    this.ringMat = new THREE.MeshBasicMaterial({
      color: ringHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isLocal ? 0.92 : 0.62,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.025;
    this.root.add(this.ring);

    // Arco direccional sutil en piso (solo jugador local): brilla en amarillo cuando actúa la asistencia de movimiento
    if (isLocal) {
      this.assistPivot = new THREE.Group();
      this.assistArcMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.assistArc = new THREE.Mesh(
        new THREE.RingGeometry(0.57, 0.71, 18, 1, Math.PI / 2 - 0.58, 1.16),
        this.assistArcMat,
      );
      this.assistArc.rotation.x = -Math.PI / 2;
      this.assistArc.position.y = 0.028;
      this.assistPivot.add(this.assistArc);
      this.assistPivot.visible = false;
      this.root.add(this.assistPivot);
    }

    // Sombra de contacto AO bajo los pies
    this.contactAoMat = new THREE.MeshBasicMaterial({
      map: getContactAoTex(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.contactAo = new THREE.Mesh(new THREE.CircleGeometry(0.54, 24), this.contactAoMat);
    this.contactAo.rotation.x = -Math.PI / 2;
    this.contactAo.position.y = 0.018;
    this.root.add(this.contactAo);

    // Aura de salto / remate
    this.jumpAuraMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.jumpAura = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.56, 1.8, 20, 1, true), this.jumpAuraMat);
    this.jumpAura.position.y = 0.9;
    this.jumpAura.visible = false;
    this.root.add(this.jumpAura);

    // Estela de swing (cinta afilada)
    const segs = 22;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 0.72;
      const hw = 0.1 * Math.pow(Math.sin(u * Math.PI), 0.75);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(ca * (0.64 - hw), sa * (0.64 - hw), 0, ca * (0.64 + hw), sa * (0.64 + hw), 0);
      if (i < segs) {
        const k = i * 2;
        idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
    const swooshGeo = new THREE.BufferGeometry();
    swooshGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    swooshGeo.setIndex(idx);
    this.swooshMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.swooshArc = new THREE.Mesh(swooshGeo, this.swooshMat);
    this.swooshArc.visible = false;
    this.root.add(this.swooshArc);

    // Rotar el rig 180° para que su frente (+Z local) apunte al frontis (-Z mundo)
    // Así: mano derecha (-X local) -> derecha real (+X mundo) para derechas/revés exactos!
    const resolvedChar = resolveCharacterId(player.characterId);
    const resolvedRacket = resolveRacketId(player.racketId);
    this.characterId = resolvedChar;
    this.racketId = resolvedRacket;
    this.nickname = player.nickname;
    this.team = player.team;
    this.rig = createCharacterRig(resolvedChar, resolvedRacket);
    this.rig.root.rotation.y = Math.PI;
    this.modelPivot.add(this.rig.root);
    this.root.add(this.modelPivot);

    // Antena de ayuda estilo Mario Kart montada en la espalda del jugador local
    if (isLocal) {
      this.antennaGroup = new THREE.Group();
      // En el marco local del rig (rotado 180°), -Z es la espalda que mira hacia la cámara 3P
      this.antennaGroup.position.set(0, 0.24, -0.19);
      this.antennaGroup.visible = false;

      const baseMat = new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.45,
        metalness: 0.65,
      });
      const baseMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.044, 0.055, 10),
        baseMat,
      );
      baseMesh.rotation.x = Math.PI / 2;
      this.antennaGroup.add(baseMesh);

      this.antennaFlexPivot = new THREE.Group();
      this.antennaFlexPivot.rotation.x = -0.16; // Ligera inclinación trasera natural

      const mastMat = new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.35,
        metalness: 0.85,
      });
      const mastHeight = 0.78;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.015, mastHeight, 8),
        mastMat,
      );
      mast.position.y = mastHeight * 0.5;
      this.antennaFlexPivot.add(mast);

      this.antennaTipMat = new THREE.MeshBasicMaterial({
        color: '#e2e8f0',
      });
      this.antennaTip = new THREE.Mesh(
        new THREE.SphereGeometry(0.054, 14, 14),
        this.antennaTipMat,
      );
      this.antennaTip.position.y = mastHeight + 0.01;
      this.antennaFlexPivot.add(this.antennaTip);

      this.antennaHaloMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      });
      this.antennaHalo = new THREE.Mesh(
        new THREE.SphereGeometry(0.098, 12, 12),
        this.antennaHaloMat,
      );
      this.antennaHalo.position.y = mastHeight + 0.01;
      this.antennaFlexPivot.add(this.antennaHalo);

      this.antennaGroup.add(this.antennaFlexPivot);
      this.rig.upperBody.add(this.antennaGroup);
    }

    if (!isLocal) {
      this.badge = makeNameBadge(player.nickname, ringHex, resolvedRacket);
      this.badge.position.set(0, 2.12, 0);
      this.root.add(this.badge);
    }

    this.root.position.set(player.x, 0, player.z);
  }

  public setFirstPersonHidden(hidden: boolean): void {
    this.modelPivot.visible = !hidden;
    this.ring.visible = !hidden;
    if (this.assistPivot && hidden) this.assistPivot.visible = false;
    if (this.antennaGroup && hidden) this.antennaGroup.visible = false;
    this.contactAo.visible = !hidden;
    if (this.badge) this.badge.visible = !hidden;
  }

  public setSunDirection(_sunDir: THREE.Vector3): void {
    // Los materiales low-poly flatShading reaccionan directamente a las luces direccionales de la escena
  }

  /**
   * Diferenciación visual para personajes duplicados:
   * - Distinto equipo: silueta continua de color azul (Equipo A) o rojo (Equipo B).
   * - Mismo equipo: versión atenuada/opaca (colores apagados + translucidez suave).
   */
  public setDuplicateVisuals(outline: 'blue' | 'red' | null, muted: boolean): void {
    if (this.currentOutline !== outline) {
      this.currentOutline = outline;
      if (outline === null) {
        for (const om of this.outlineMeshes) {
          om.parent?.remove(om);
        }
        this.outlineMeshes = [];
        this.outlineMat?.dispose();
        this.outlineMat = null;
      } else {
        const colorHex = OUTLINE_COLOR_HEX[outline];
        if (this.outlineMat) {
          this.outlineMat.uniforms.uColor.value.setHex(colorHex);
        } else {
          this.outlineMat = createSilhouetteMaterial(colorHex, 0.025);
          const targets: THREE.Mesh[] = [];
          this.rig.root.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            if (obj.userData.isSilhouette) return;
            const mat = obj.material;
            if (mat === this.rig.racketGlowMat) return;
            if (!Array.isArray(mat) && mat.transparent) return;
            targets.push(obj);
          });
          for (const target of targets) {
            const geo = ensureSmoothNormals(target.geometry);
            const om = new THREE.Mesh(geo, this.outlineMat);
            om.userData.isSilhouette = true;
            om.castShadow = false;
            om.receiveShadow = false;
            target.add(om);
            this.outlineMeshes.push(om);
          }
        }
      }
    }

    if (this.currentMuted !== muted) {
      this.currentMuted = muted;
      if (!this.materialSnapshots) {
        const seen = new Set<THREE.Material>();
        const snaps: MaterialSnapshot[] = [];
        this.rig.root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || obj.userData.isSilhouette) return;
          if (Array.isArray(obj.material)) return;
          if (!(obj.material instanceof THREE.MeshStandardMaterial)) return;
          if (seen.has(obj.material)) return;
          seen.add(obj.material);
          snaps.push({
            material: obj.material,
            baseColor: obj.material.color.clone(),
            baseOpacity: obj.material.opacity,
            baseTransparent: obj.material.transparent,
          });
        });
        this.materialSnapshots = snaps;
      }
      for (const snap of this.materialSnapshots) {
        if (muted) {
          snap.material.color.copy(snap.baseColor).lerp(MUTED_TINT, 0.42).multiplyScalar(0.76);
          snap.material.transparent = true;
          snap.material.opacity = Math.min(snap.baseOpacity, 0.58);
          snap.material.needsUpdate = true;
        } else {
          snap.material.color.copy(snap.baseColor);
          snap.material.transparent = snap.baseTransparent;
          snap.material.opacity = snap.baseOpacity;
          snap.material.needsUpdate = true;
        }
      }
      this.ringMat.opacity = muted ? 0.36 : this.isLocalPlayer ? 0.92 : 0.62;
      if (this.badge) {
        (this.badge.material as THREE.SpriteMaterial).opacity = muted ? 0.55 : 1.0;
      }
    }
  }

  public sync(
    player: PlayerState,
    dt: number,
    expectedReadySide: SwingSide | 'either' = 'either',
    ballPos?: { x: number; y: number; z: number },
    assistHint?: PositioningAssistVisual | null,
  ): void {
    const safeDt = clamp(dt, 1 / 240, 0.08);
    const prevX = this.root.position.x;
    const prevZ = this.root.position.z;

    const posLerp = Math.min(1, safeDt * 18);
    this.root.position.x += (player.x - this.root.position.x) * posLerp;
    this.root.position.z += (player.z - this.root.position.z) * posLerp;
    this.smoothY += ((player.y ?? 0) - this.smoothY) * Math.min(1, safeDt * 24);

    // Sombra de contacto en suelo
    const heightScale = clamp(1 - this.smoothY * 0.28, 0.52, 1.0);
    this.contactAo.scale.set(heightScale, heightScale, 1);
    this.contactAoMat.opacity = clamp(0.72 - this.smoothY * 0.34, 0.22, 0.72);

    // 10. MOTION WARPING en orientación: durante la plancha gira hacia la dirección real de lanzamiento
    const baseFacingYaw = Math.atan2(-player.facingX, -player.facingZ);
    let targetYaw = baseFacingYaw;
    if (player.isDiving) {
      const diveMag = Math.hypot(player.diveDirX, player.diveDirZ);
      if (diveMag > 0.05) {
        this.lastDiveYaw = Math.atan2(-player.diveDirX, -player.diveDirZ);
      } else {
        this.lastDiveYaw = baseFacingYaw;
      }
      targetYaw = this.lastDiveYaw;
    } else if (player.diveRecoveryTimer > 0 && player.diveRecoveryDuration > 0) {
      const recProg = clamp(1 - player.diveRecoveryTimer / player.diveRecoveryDuration, 0, 1);
      // Desenroscar gradualmente de la dirección de la plancha hacia el frontis al levantarse
      const yawDelta = wrapAngle(baseFacingYaw - this.lastDiveYaw);
      targetYaw = wrapAngle(this.lastDiveYaw + yawDelta * clamp(recProg * 1.45, 0, 1));
    }

    const prevYaw = this.currentYaw;
    const yawRate = player.isDiving ? 18 : 14;
    this.currentYaw = wrapAngle(this.currentYaw + wrapAngle(targetYaw - this.currentYaw) * Math.min(1, safeDt * yawRate));
    this.modelPivot.rotation.y = this.currentYaw;
    const yawVel = clamp(wrapAngle(this.currentYaw - prevYaw) / safeDt, -10, 10);

    // Proyección de velocidad y aceleración al marco local del rig (fwd = nose, right = derecha real)
    const fwdX = -Math.sin(this.currentYaw);
    const fwdZ = -Math.cos(this.currentYaw);
    const rightX = Math.cos(this.currentYaw);
    const rightZ = -Math.sin(this.currentYaw);

    const rawAx = clamp((player.vx - this.prevVx) / safeDt, -60, 60);
    const rawAy = clamp(((player.vy ?? 0) - this.prevVy) / safeDt, -60, 60);
    const rawAz = clamp((player.vz - this.prevVz) / safeDt, -60, 60);
    const accAlpha = 1 - Math.exp(-14 * safeDt);
    this.smoothAx = lerp(this.smoothAx, rawAx, accAlpha);
    this.smoothAy = lerp(this.smoothAy, rawAy, accAlpha);
    this.smoothAz = lerp(this.smoothAz, rawAz, accAlpha);

    const localVelFwd = player.vx * fwdX + player.vz * fwdZ;
    const localVelRight = player.vx * rightX + player.vz * rightZ;
    const localAccelFwd = this.smoothAx * fwdX + this.smoothAz * fwdZ;
    const localAccelRight = this.smoothAx * rightX + this.smoothAz * rightZ;
    const speed = Math.hypot(player.vx, player.vz);
    const speedNorm = clamp(speed / PLAYER_SPRINT_SPEED, 0, 1);

    // Detección de eventos físicos para Active Ragdoll (#15) y Landing Recovery (#9)
    const isAirborne = player.isJumping || this.smoothY > 0.06;
    const isWhiff = player.wrongSideTimer > 0.55;
    const isSmash =
      player.swingTimer > 0 &&
      (player.lastSwingQuality === 'remate' || player.isJumping) &&
      !isWhiff;
    const swingPhase = player.swingTimer > 0 ? clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1) : 0;

    // 15a. Impacto de aterrizaje al tocar el piso
    if (this.wasAirborne && !isAirborne) {
      this.landingImpactStrength = clamp(Math.abs(this.prevVy) / 6.2, 0.55, 1.35);
      this.localTouchdownTimer = 0.28;
      this.activeRagdoll.applyImpulse({
        torsoPitch: 2.6 * this.landingImpactStrength,
        headPitch: 3.1 * this.landingImpactStrength,
        lArmRoll: 1.4 * this.landingImpactStrength,
        rArmRoll: -1.0 * this.landingImpactStrength,
      });
    }
    if (this.localTouchdownTimer > 0) {
      this.localTouchdownTimer = Math.max(0, this.localTouchdownTimer - safeDt);
    }

    // 15b. Impacto físico en plancha (lanzamiento + golpe al rozar el suelo)
    const diveProg =
      player.isDiving && player.diveDuration > 0
        ? clamp(1 - player.diveTimer / player.diveDuration, 0, 1)
        : 0;
    if (player.isDiving && !this.wasDiving) {
      this.activeRagdoll.applyImpulse({
        torsoPitch: 2.2,
        headPitch: -1.8,
        rArmPitch: -1.6,
      });
    } else if (player.isDiving && this.prevDiveProg < 0.42 && diveProg >= 0.42) {
      // Contacto con el suelo durante el deslizamiento
      this.activeRagdoll.applyImpulse({
        torsoPitch: -2.8,
        headPitch: 2.6,
        lArmPitch: 2.0,
      });
    }

    // 15c. Retroceso físico (Active Ragdoll) en el instante de contacto del swing
    if (player.swingTimer > 0 && this.prevSwingPhase < 0.47 && swingPhase >= 0.47 && !isWhiff) {
      const qScale =
        player.lastSwingQuality === 'remate'
          ? 1.15
          : player.lastSwingQuality === 'perfecto'
            ? 0.85
            : player.lastSwingQuality === 'bueno'
              ? 0.55
              : 0.3;
      const sideSign = player.swingSide === 'backhand' ? -1 : 1;
      this.activeRagdoll.applyImpulse({
        torsoYaw: -sideSign * 2.2 * qScale,
        torsoPitch: (isSmash ? 2.4 : -1.1) * qScale,
        headPitch: (isSmash ? 1.8 : -0.8) * qScale,
        rArmPitch: (isSmash ? -2.2 : 1.9) * qScale,
        rArmRoll: -sideSign * 1.4 * qScale,
      });
    }

    // 15d. Tropiezo/desequilibrio al fallar golpe de lado incorrecto
    if (player.wrongSideTimer > 0.55 && this.prevWrongSideTimer <= 0.55) {
      const sideSign = player.swingSide === 'backhand' ? 1 : -1;
      this.activeRagdoll.applyImpulse({
        torsoRoll: sideSign * 3.2,
        torsoYaw: sideSign * 2.8,
        headRoll: -sideSign * 2.6,
        rArmRoll: sideSign * 2.4,
      });
    }

    // 15e. Frenazo brusco o choque contra pared
    const rawAccelHoriz = Math.hypot(rawAx, rawAz);
    if (rawAccelHoriz > 36 && !player.isDiving) {
      const kick = clamp((rawAccelHoriz - 36) / 38, 0, 1);
      const rawLocalAx = rawAx * fwdX + rawAz * fwdZ;
      const rawLocalAr = rawAx * rightX + rawAz * rightZ;
      this.activeRagdoll.applyImpulse({
        torsoPitch: clamp(-rawLocalAx * 0.045 * kick, -2.4, 2.4),
        torsoRoll: clamp(-rawLocalAr * 0.05 * kick, -2.4, 2.4),
        headPitch: clamp(-rawLocalAx * 0.055 * kick, -2.8, 2.8),
      });
    }

    // Selección de estado de animación y muestreo biomecánico
    let anim: CharacterAnimId = 'standby';
    let stateTag = 'standby';
    let transitionDuration = 0.16;
    let targetPose: Pose;
    let expr = 'normal' as ReturnType<typeof samplePoseForAction>['expr'];
    let baseBodyOffsetY = 0;
    let diveHandIkWeight = 0;
    let useFootLocking = true;

    const isDiveRecovering = !player.isDiving && player.diveRecoveryTimer > 0 && player.diveRecoveryDuration > 0;

    if (player.isDiving) {
      anim = 'save';
      stateTag = `save_${player.swingSide}`;
      transitionDuration = 0.12;
      const d = sampleDivePose(diveProg, player.swingSide, player.aimY);
      targetPose = d.pose;
      expr = d.expr;
      baseBodyOffsetY = d.bodyOffsetY;
      diveHandIkWeight = d.handIkWeight;
      useFootLocking = false;
    } else if (isDiveRecovering) {
      anim = 'dive_recovery';
      stateTag = 'dive_recovery';
      transitionDuration = 0.18;
      const recProg = clamp(1 - player.diveRecoveryTimer / player.diveRecoveryDuration, 0, 1);
      const dr = sampleDiveRecoveryPose(recProg);
      targetPose = dr.pose;
      expr = dr.expr;
      baseBodyOffsetY = dr.bodyOffsetY;
      diveHandIkWeight = dr.handIkWeight;
      // Al levantarse en la segunda mitad, Foot Locking retoma suavemente el control del piso
      useFootLocking = recProg > 0.48;
    } else if (player.swingTimer > 0) {
      const swingKind = isSmash ? 'smash' : player.swingSide === 'backhand' ? 'backhand' : 'forehand';
      anim = swingKind;
      stateTag = `swing_${swingKind}`;
      transitionDuration = 0.09;
      const powerScale =
        player.lastSwingQuality === 'remate'
          ? 1.18
          : player.lastSwingQuality === 'perfecto'
            ? 1.1
            : player.lastSwingQuality === 'malo'
              ? 0.82
              : 1.0;
      const s = sampleKineticSwingPose(swingKind, swingPhase, powerScale, player.aimY);
      targetPose = s.pose;
      expr = s.expr;
      useFootLocking = !isAirborne;
    } else if (isAirborne) {
      anim = 'jump';
      stateTag = 'jump';
      transitionDuration = 0.11;
      const j = sampleJumpPose(player.vy ?? 0, this.smoothY, expectedReadySide);
      targetPose = j.pose;
      expr = j.expr;
      useFootLocking = false;
    } else if (player.serveCharging || player.chargeActive) {
      anim = player.swingSide === 'backhand' ? 'backhand' : 'forehand';
      stateTag = `charge_${player.swingSide}`;
      transitionDuration = 0.15;
      const ch = sampleAnticipationChargePose(player.swingSide, clamp(player.chargeLevel, 0, 1), player.aimY);
      targetPose = ch.pose;
      expr = ch.expr;
    } else if (speed > 0.42) {
      // 2. FOOT LOCKING: avanzar la fase de paso exactamente por distancia recorrida / longitud de zancada
      const dsWorld = Math.hypot(this.root.position.x - prevX, this.root.position.z - prevZ);
      const dsEst = lerp(speed * safeDt, dsWorld, 0.55);
      const effectiveStrideLength = lerp(1.38, 2.88, speedNorm);
      this.animPhase = (this.animPhase + dsEst / effectiveStrideLength) % 1;

      const lateralDominant = Math.abs(localVelRight) > Math.abs(localVelFwd) * 1.25 && !player.sprinting && speed < 5.6;
      if (lateralDominant) {
        anim = 'shuffle';
        stateTag = 'shuffle';
        transitionDuration = 0.15;
        const sh = samplePoseForAction('shuffle', this.animPhase);
        targetPose = sh.pose;
        expr = sh.expr;
        baseBodyOffsetY = sh.bodyOffsetY;
      } else {
        anim = player.sprinting || speed > 5.8 ? 'run' : 'walk';
        stateTag = 'locomotion';
        transitionDuration = 0.16;
        const loco = sampleLocomotionPose({
          phase: this.animPhase,
          speedNorm,
          localVelFwd,
          localVelRight,
          sprinting: player.sprinting,
        });
        targetPose = loco.pose;
        expr = loco.expr;
        baseBodyOffsetY = loco.bodyOffsetY;
      }
    } else {
      anim = 'standby';
      stateTag = 'standby';
      transitionDuration = 0.2;
      this.animPhase = (this.animPhase + safeDt * 0.5) % 1;
      const st = samplePoseForAction('standby', this.animPhase);
      targetPose = st.pose;
      expr = st.expr;
      baseBodyOffsetY = st.bodyOffsetY;

      // 7. Anticipation sutil en standby hacia el lado de la pelota entrante
      if (expectedReadySide !== 'either') {
        const preSign = expectedReadySide === 'backhand' ? 1 : -1;
        targetPose.bodyRotY = (targetPose.bodyRotY ?? 0) + preSign * 0.12;
        targetPose.uRotY = (targetPose.uRotY ?? 0) + preSign * 0.18;
        targetPose.hRotY = (targetPose.hRotY ?? 0) - preSign * 0.22;
        targetPose.rKneeX = (targetPose.rKneeX ?? 0.34) + 0.08;
        targetPose.lKneeX = (targetPose.lKneeX ?? 0.34) + 0.08;
      }
    }

    // 9. LANDING RECOVERY ("His knees take the landing"):
    // Flexión real de rodillas/caderas/tobillos en el aterrizaje (incluso si el jugador se mueve o hace standby)
    const serverLandingRatio =
      player.landingRecoveryTimer > 0 && player.landingRecoveryDuration > 0
        ? clamp(player.landingRecoveryTimer / player.landingRecoveryDuration, 0, 1)
        : 0;
    const localLandingRatio = this.localTouchdownTimer / 0.28;
    const landingRatio = Math.max(serverLandingRatio, localLandingRatio);
    if (!isAirborne && !player.isDiving && !isDiveRecovering && landingRatio > 0.001) {
      applyLandingRecoveryOverlay(targetPose, landingRatio, this.landingImpactStrength);
    }

    // 5. ADDITIVE LEAN + 11. SURFACE NORMAL (inclinación en curvas/aceleración y apoyo en paredes)
    const leanSurface = computeAdditiveLeanAndSurface({
      localVelFwd,
      localVelRight,
      localAccelFwd,
      localAccelRight,
      yawVel,
      playerX: this.root.position.x,
      playerY: this.smoothY,
      playerZ: this.root.position.z,
      isAirborne,
      isDiving: player.isDiving || isDiveRecovering,
      isSwinging: player.swingTimer > 0,
    });

    targetPose.bodyRotX = (targetPose.bodyRotX ?? 0) + leanSurface.bodyRotX;
    targetPose.bodyRotZ = (targetPose.bodyRotZ ?? 0) + leanSurface.bodyRotZ;
    targetPose.uRotX = (targetPose.uRotX ?? 0) + leanSurface.uRotX;
    targetPose.uRotZ = (targetPose.uRotZ ?? 0) + leanSurface.uRotZ;
    targetPose.hRotX = (targetPose.hRotX ?? 0) + leanSurface.hRotX;
    targetPose.hRotZ = (targetPose.hRotZ ?? 0) + leanSurface.hRotZ;

    // Seguimiento sutil de la mirada hacia la pelota durante rallies/standby
    if (ballPos && !player.isDiving && !isDiveRecovering && player.swingTimer <= 0) {
      const dx = ballPos.x - this.root.position.x;
      const dy = ballPos.y - (this.smoothY + 1.48);
      const dz = ballPos.z - this.root.position.z;
      const distHoriz = Math.hypot(dx, dz);
      if (distHoriz > 0.6) {
        const localBallFwd = dx * fwdX + dz * fwdZ;
        const localBallLeft = -(dx * rightX + dz * rightZ);
        if (localBallFwd > -1.5) {
          const lookYaw = clamp(Math.atan2(localBallLeft, Math.max(0.8, localBallFwd)), -0.42, 0.42);
          const lookPitch = clamp(-Math.atan2(dy, distHoriz) * 0.65, -0.38, 0.28);
          targetPose.hRotY = (targetPose.hRotY ?? 0) + lookYaw * 0.55;
          targetPose.hRotX = (targetPose.hRotX ?? 0) + lookPitch * 0.5;
        }
      }
    }

    // 13. INERTIALIZATION ("One move melts into the next"):
    // Disuelve suavemente cualquier cambio de estado preservando velocidad angular
    const blendedPose = this.inertializer.evaluate(
      targetPose,
      safeDt,
      stateTag,
      transitionDuration,
      this.inertialPoseOut,
    );

    // 15. ACTIVE RAGDOLL: sumar capa física de resortes PD sobre la pose inercializada
    const rag = this.activeRagdoll.step(safeDt);
    blendedPose.uRotX = (blendedPose.uRotX ?? 0) + rag.uRotX;
    blendedPose.uRotY = (blendedPose.uRotY ?? 0) + rag.uRotY;
    blendedPose.uRotZ = (blendedPose.uRotZ ?? 0) + rag.uRotZ;
    blendedPose.hRotX = (blendedPose.hRotX ?? 0) + rag.hRotX;
    blendedPose.hRotY = (blendedPose.hRotY ?? 0) + rag.hRotY;
    blendedPose.hRotZ = (blendedPose.hRotZ ?? 0) + rag.hRotZ;
    blendedPose.rShX = (blendedPose.rShX ?? 0) + rag.rShX;
    blendedPose.rShZ = (blendedPose.rShZ ?? -0.22) + rag.rShZ;
    blendedPose.lShX = (blendedPose.lShX ?? 0) + rag.lShX;
    blendedPose.lShZ = (blendedPose.lShZ ?? 0.22) + rag.lShZ;

    // 4. OVERLAPPING ACTION ("Feathers and cape arrive late"):
    // Resortes físicos 2.º orden para coleta, faldones y retraso sutil de cabeza/muñeca
    const curTorsoYaw = (blendedPose.bodyRotY ?? 0) + (blendedPose.uRotY ?? 0);
    const torsoTwistVel = clamp((curTorsoYaw - this.prevTorsoYaw) / safeDt, -14, 14);
    this.prevTorsoYaw = curTorsoYaw;

    const secondary = this.secondarySprings.update(
      this.rig,
      {
        localVelFwd,
        localVelRight,
        velY: player.vy ?? 0,
        localAccelFwd,
        localAccelRight,
        accelY: this.smoothAy,
        yawVel,
        torsoTwistVel,
        baseFlapFlare: blendedPose.flapFlare ?? 0,
        isDiving: player.isDiving || isDiveRecovering,
      },
      safeDt,
    );

    blendedPose.hRotX = (blendedPose.hRotX ?? 0) + secondary.headLagX;
    blendedPose.hRotY = (blendedPose.hRotY ?? 0) + secondary.headLagY;
    blendedPose.rWrX = (blendedPose.rWrX ?? 0) + secondary.wristLagX;

    // Aplicar pose completa ya inercializada (alpha = 1 porque la inercialización ya controla el suavizado)
    // Nota: preservamos la rotación de faldones calculada por secondarySprings guardándolos y restaurándolos
    const savedFlapRZ = this.rig.rightHipFlap?.rotation.z ?? 0;
    const savedFlapLZ = this.rig.leftHipFlap?.rotation.z ?? 0;
    applyRigPose(this.rig, blendedPose, 1);
    if (this.rig.rightHipFlap) this.rig.rightHipFlap.rotation.z = savedFlapRZ;
    if (this.rig.leftHipFlap) this.rig.leftHipFlap.rotation.z = savedFlapLZ;

    // Expresión facial automática (+ esfuerzo al cargar o recuperar plancha/aterrizaje)
    if (player.diveRecoveryTimer > 0.1 || player.landingRecoveryTimer > 0.1) {
      this.rig.face.setExpression('effort');
    } else if (player.chargeActive) {
      this.rig.face.setExpression(player.chargeLevel > 0.72 ? 'effort' : 'focus');
    } else {
      this.rig.face.setExpression(expr);
    }

    // Posición vertical corporal con Foot Locking (#2) en suelo (las suelas nunca se hunden ni flotan)
    if (player.isDiving) {
      this.modelPivot.position.y = lerp(this.modelPivot.position.y, baseBodyOffsetY, Math.min(1, safeDt * 18));
    } else if (isAirborne) {
      this.modelPivot.position.y = this.smoothY;
    } else if (isDiveRecovering) {
      const recProg = clamp(1 - player.diveRecoveryTimer / player.diveRecoveryDuration, 0, 1);
      const footLockY = computeFootLockBodyOffsetY(blendedPose);
      const targetPivotY = lerp(baseBodyOffsetY, footLockY, clamp((recProg - 0.35) / 0.4, 0, 1));
      this.modelPivot.position.y = lerp(this.modelPivot.position.y, targetPivotY, Math.min(1, safeDt * 16));
    } else {
      const footLockY = useFootLocking ? computeFootLockBodyOffsetY(blendedPose) : 0;
      // En carrera rápida añadimos la pequeña elevación de vuelo por encima del pie apoyado
      const targetPivotY = footLockY + baseBodyOffsetY;
      this.modelPivot.position.y = lerp(this.modelPivot.position.y, targetPivotY, Math.min(1, safeDt * 20));
    }

    // 12. HAND IK ("His palms reach the ground"):
    // Durante la plancha y el empuje de recuperación, la palma izquierda se clava exactamente sobre y = 0.035;
    // cerca de la pared izquierda, la palma libre se orienta hacia la normal de la pared.
    if (diveHandIkWeight > 0.02) {
      const palmX = this.root.position.x + fwdX * 0.36 - rightX * 0.28;
      const palmZ = this.root.position.z + fwdZ * 0.36 - rightZ * 0.28;
      solveLeftHandWorldIK(this.rig, palmX, 0.035, palmZ, diveHandIkWeight);
    } else if (leanSurface.wallBraceWeight > 0.06 && !player.chargeActive && !player.serveCharging) {
      solveLeftHandWorldIK(
        this.rig,
        leanSurface.wallContactX,
        leanSurface.wallContactY,
        leanSurface.wallContactZ,
        leanSurface.wallBraceWeight * 0.72,
      );
    }

    // Actualizar memoria del frame anterior
    this.prevVx = player.vx;
    this.prevVy = player.vy ?? 0;
    this.prevVz = player.vz;
    this.wasAirborne = isAirborne;
    this.wasDiving = player.isDiving;
    this.prevDiveProg = diveProg;
    this.prevSwingPhase = swingPhase;
    this.prevWrongSideTimer = player.wrongSideTimer;

    // Estela de swing y brillo en la raqueta
    if (player.isDiving) {
      this.swooshArc.visible = true;
      this.swooshMat.color.set('#fb7185');
      this.swooshMat.opacity = 0.56 * Math.sin(clamp(diveProg, 0.08, 0.92) * Math.PI);
      this.swooshArc.position.set(0, 0.34, -1.05);
      this.swooshArc.rotation.set(Math.PI * 0.48, 0, -0.75);
      this.rig.racketGlowMat.color.set('#fb7185');
      this.rig.racketGlowMat.opacity = 0.78;
    } else if (player.swingTimer > 0) {
      const p = swingPhase;
      const env = Math.sin(p * Math.PI);
      const isBack = player.swingSide === 'backhand';
      const color = isWhiff ? '#fb7185' : isSmash ? '#facc15' : isBack ? '#38bdf8' : '#d9ff3f';
      this.swooshArc.visible = true;
      this.swooshMat.color.set(color);
      this.swooshMat.opacity = (isWhiff ? 0.38 : 0.78) * env;
      this.swooshArc.position.set(isBack ? -0.12 : 0.12, isSmash ? 1.95 - p * 0.4 : 1.08 + p * 0.2, -0.58);
      this.swooshArc.rotation.set(isSmash ? 0.4 : Math.PI * 0.38, isBack ? -0.25 : 0.25, (isBack ? 1 : -1) * (0.5 + p * 1.15));
      this.swooshArc.scale.set(isBack ? -1.08 : 1.08, 1.05, 1);
      this.rig.racketGlowMat.color.set(color);
      this.rig.racketGlowMat.opacity = env * 0.85;
    } else {
      this.swooshArc.visible = false;
      this.swooshMat.opacity = 0;
      this.rig.racketGlowMat.opacity = player.effectActive ? 0.55 : player.chargeActive ? 0.45 : 0;
      this.rig.racketGlowMat.color.set(player.effectActive ? '#22d3ee' : '#d9ff3f');
    }

    // Aro del piso dinámico
    if (player.isDiving || player.diveRecoveryTimer > 0.01) {
      this.ringMat.color.set('#fb7185');
    } else if (player.landingRecoveryTimer > 0.01) {
      this.ringMat.color.set('#f97316');
    } else if (player.isJumping) {
      this.ringMat.color.set('#facc15');
    } else if (this.currentOutline === 'blue') {
      this.ringMat.color.set('#3b82f6');
    } else if (this.currentOutline === 'red') {
      this.ringMat.color.set('#ef4444');
    } else {
      this.ringMat.color.set(this.ringBaseHex);
    }

    const pulse = player.isDiving
      ? 1.44 + Math.sin(performance.now() * 0.022) * 0.06
      : player.isJumping
        ? 1.18 + this.smoothY * 0.15
        : player.effectActive
          ? 1.1
          : player.chargeActive
            ? 1.06 + player.chargeLevel * 0.08
            : 1.0;
    this.ring.scale.set(pulse, pulse, 1);

    // Arco sutil de asistencia de movimiento (solo visible cuando el sistema guía al jugador local)
    if (this.assistPivot && this.assistArcMat) {
      const showAssist =
        Boolean(assistHint && assistHint.active && assistHint.strength > 0.1) &&
        this.ring.visible &&
        !player.isDiving &&
        !player.isJumping;
      this.assistPivot.visible = showAssist;
      if (showAssist && assistHint) {
        const len = Math.hypot(assistHint.dirX, assistHint.dirZ);
        if (len > 0.01) {
          this.assistPivot.rotation.y = Math.atan2(-assistHint.dirX / len, -assistHint.dirZ / len);
        }
        const arcPulse = 0.94 + Math.sin(performance.now() * 0.01) * 0.06;
        this.assistPivot.scale.set(arcPulse, 1, arcPulse);
        this.assistArcMat.opacity = clamp(0.16 + assistHint.strength * 0.62, 0, 0.78);
      } else {
        this.assistArcMat.opacity = 0;
      }
    }

    // Antena 3D en espalda del jugador local: siempre visible si la ayuda está activa (brilla amarillo y se flexiona al corregir)
    if (
      this.antennaGroup &&
      this.antennaFlexPivot &&
      this.antennaTip &&
      this.antennaTipMat &&
      this.antennaHalo &&
      this.antennaHaloMat
    ) {
      const showAntenna = Boolean(assistHint?.enabled) && this.modelPivot.visible;
      this.antennaGroup.visible = showAntenna;
      if (showAntenna && assistHint) {
        const isPulling = assistHint.active && assistHint.strength > 0.08;
        const t = performance.now() * 0.012;
        if (isPulling) {
          // Brillo amarillo intenso y pulso tipo antena de Mario Kart
          this.antennaTipMat.color.set('#facc15');
          this.antennaHaloMat.color.set('#fde047');
          const pulse = 0.5 + 0.5 * Math.sin(t);
          this.antennaHaloMat.opacity = clamp(0.28 + assistHint.strength * 0.42 + pulse * 0.14, 0.25, 0.85);
          const tipScale = 1.08 + assistHint.strength * 0.28 + pulse * 0.08;
          this.antennaTip.scale.setScalar(tipScale);
          this.antennaHalo.scale.setScalar(1.0 + assistHint.strength * 0.48 + pulse * 0.12);

          // Flexión sutil hacia la dirección del empuje (en marco local de upperBody rotado 180°)
          const len = Math.hypot(assistHint.dirX, assistHint.dirZ) || 1;
          const ndx = assistHint.dirX / len;
          const ndz = assistHint.dirZ / len;
          const targetPitch = -0.16 - ndz * 0.26 * assistHint.strength;
          const targetRoll = ndx * 0.34 * assistHint.strength;
          this.antennaFlexPivot.rotation.x += (targetPitch - this.antennaFlexPivot.rotation.x) * Math.min(1, safeDt * 14);
          this.antennaFlexPivot.rotation.z += (targetRoll - this.antennaFlexPivot.rotation.z) * Math.min(1, safeDt * 14);
        } else {
          // Estado en espera: antena visible con punta suave para indicar que está encendida
          this.antennaTipMat.color.set('#d9ff3f');
          this.antennaHaloMat.color.set('#d9ff3f');
          this.antennaHaloMat.opacity = 0.14 + Math.sin(t * 0.35) * 0.05;
          this.antennaTip.scale.setScalar(0.95);
          this.antennaHalo.scale.setScalar(0.88);
          const sway = Math.sin(t * 0.5) * 0.03;
          this.antennaFlexPivot.rotation.x += (-0.16 - this.antennaFlexPivot.rotation.x) * Math.min(1, safeDt * 10);
          this.antennaFlexPivot.rotation.z += (sway - this.antennaFlexPivot.rotation.z) * Math.min(1, safeDt * 10);
        }
      }
    }

    // Aura aérea
    if (player.isJumping || isSmash) {
      this.jumpAura.visible = true;
      const liftGlow = clamp(this.smoothY / 1.1, 0.28, 1);
      this.jumpAuraMat.color.set(isSmash ? '#ff6a00' : '#facc15');
      this.jumpAuraMat.opacity = isSmash ? 0.3 : 0.18 * liftGlow;
      const s = isSmash ? 1.16 : 0.95 + liftGlow * 0.18;
      this.jumpAura.scale.set(s, 1, s);
    } else {
      this.jumpAura.visible = false;
      this.jumpAuraMat.opacity = 0;
    }

    void anim;
  }

  public setBadgeVisible(visible: boolean): void {
    if (this.badge) this.badge.visible = visible;
  }

  /**
   * Posiciona y anima al jugador durante secuencias cinemáticas (Presentación / Victoria / Derrota)
   * usando inercialización, Foot Locking, Overlapping Action y expresiones faciales.
   */
  public syncCinematic(
    x: number,
    z: number,
    yaw: number,
    anim: 'intro' | 'victory' | 'defeat',
    phase: number,
    characterId: ReturnType<typeof resolveCharacterId>,
    dt: number,
    ringHex?: string,
  ): void {
    const safeDt = clamp(dt, 1 / 240, 0.08);
    this.root.visible = true;
    this.modelPivot.visible = true;
    this.ring.visible = true;
    this.contactAo.visible = true;
    if (this.badge) this.badge.visible = false;

    this.root.position.set(x, 0, z);
    this.currentYaw = yaw;
    this.modelPivot.rotation.y = yaw;

    const sampled = samplePoseForAction(anim, phase, characterId);
    const blendedPose = this.inertializer.evaluate(
      sampled.pose,
      safeDt,
      `cine_${anim}_${characterId}`,
      0.22,
      this.inertialPoseOut,
    );
    applyRigPose(this.rig, blendedPose, 1);
    updatePonytail(this.rig, anim, phase);
    this.rig.face.setExpression(sampled.expr);

    const footLockY = computeFootLockBodyOffsetY(blendedPose);
    const targetY = Math.max(0, sampled.bodyOffsetY) + (anim === 'victory' ? 0 : footLockY);
    this.modelPivot.position.y = lerp(this.modelPivot.position.y, targetY, Math.min(1, Math.max(0.18, safeDt * 12)));
    const visualLift = Math.max(0, this.modelPivot.position.y);
    const heightScale = clamp(1 - visualLift * 0.28, 0.58, 1.0);
    this.contactAo.scale.set(heightScale, heightScale, 1);
    this.contactAoMat.opacity = clamp(0.72 - visualLift * 0.34, 0.28, 0.72);

    this.swooshArc.visible = false;
    this.swooshMat.opacity = 0;
    this.jumpAura.visible = anim === 'victory';
    if (anim === 'victory') {
      this.jumpAuraMat.color.set(ringHex ?? this.ringBaseHex);
      this.jumpAuraMat.opacity = 0.14 + Math.sin(phase * Math.PI * 4) * 0.06;
      this.jumpAura.scale.set(1.02, 1, 1.02);
    } else {
      this.jumpAuraMat.opacity = 0;
    }

    this.rig.racketGlowMat.opacity = anim === 'victory' ? 0.32 : 0;
    if (anim === 'victory') {
      this.rig.racketGlowMat.color.set(ringHex ?? '#d9ff3f');
    }

    if (ringHex) {
      this.ringMat.color.set(ringHex);
    }
    this.ringMat.opacity = anim === 'defeat' ? 0.45 : 0.88;
    if (this.assistPivot) this.assistPivot.visible = false;
    if (this.antennaGroup) this.antennaGroup.visible = false;
    const pulse = anim === 'victory' ? 1.12 + Math.sin(phase * Math.PI * 4) * 0.08 : 1.0;
    this.ring.scale.set(pulse, pulse, 1);
  }

  public dispose(): void {
    this.outlineMeshes = [];
    this.outlineMat?.dispose();
    this.outlineMat = null;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        if (!obj.userData.isSilhouette) {
          obj.geometry?.dispose?.();
        }
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  }
}
