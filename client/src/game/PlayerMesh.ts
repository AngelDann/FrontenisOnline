import {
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
  applyRigPose,
  samplePoseForAction,
  updatePonytail,
  type CharacterAnimId,
} from './CharacterAnimator';
import { createCharacterRig, type CharacterRig } from './CharacterModels';
import { DEFAULT_SUN_DIRECTION } from './EnvironmentBuilder';
import { createContactAoTexture } from './ProceduralTextures';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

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
 * con las 10 animaciones biomecánicas, física secundaria de coleta (Alba) y expresiones faciales dinámicas.
 */
export class PlayerMesh {
  public readonly root = new THREE.Group();
  private readonly modelPivot = new THREE.Group();
  private readonly rig: CharacterRig;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringBaseHex: string;
  private readonly contactAo: THREE.Mesh;
  private readonly contactAoMat: THREE.MeshBasicMaterial;
  private readonly jumpAura: THREE.Mesh;
  private readonly jumpAuraMat: THREE.MeshBasicMaterial;
  private readonly swooshArc: THREE.Mesh;
  private readonly swooshMat: THREE.MeshBasicMaterial;

  private animPhase = 0;
  private smoothY = 0;
  private currentYaw = 0;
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
    _expectedReadySide: SwingSide | 'either' = 'either',
  ): void {
    const posLerp = Math.min(1, dt * 18);
    this.root.position.x += (player.x - this.root.position.x) * posLerp;
    this.root.position.z += (player.z - this.root.position.z) * posLerp;
    this.smoothY += ((player.y ?? 0) - this.smoothY) * Math.min(1, dt * 24);

    // Sombra de contacto en suelo
    const heightScale = clamp(1 - this.smoothY * 0.28, 0.52, 1.0);
    this.contactAo.scale.set(heightScale, heightScale, 1);
    this.contactAoMat.opacity = clamp(0.72 - this.smoothY * 0.34, 0.22, 0.72);

    // Orientación mirando hacia el frontis (-Z)
    const targetYaw = Math.atan2(player.facingX, -player.facingZ);
    this.currentYaw += (targetYaw - this.currentYaw) * Math.min(1, dt * 14);
    this.modelPivot.rotation.y = this.currentYaw;

    // Seleccionar la animación biomecánica según el estado del juego
    const speed = Math.hypot(player.vx, player.vz);
    const isWhiff = player.wrongSideTimer > 0.55;
    const isSmash =
      player.swingTimer > 0 &&
      (player.lastSwingQuality === 'remate' || player.isJumping) &&
      !isWhiff;

    let anim: CharacterAnimId = 'standby';
    let phase = 0;
    let blendAlpha = Math.min(1, dt * 14);

    if (player.isDiving) {
      anim = 'save';
      phase = 0.42;
      blendAlpha = Math.min(1, dt * 18);
    } else if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1);
      anim = isSmash ? 'smash' : player.swingSide === 'backhand' ? 'backhand' : 'forehand';
      phase = p;
      blendAlpha = Math.min(1, dt * 26);
    } else if (player.isJumping || this.smoothY > 0.06) {
      anim = 'jump';
      phase = 0.52;
      blendAlpha = Math.min(1, dt * 16);
    } else if (speed > 0.45) {
      const lateralDominant = Math.abs(player.vx) > Math.abs(player.vz) * 1.15 && !player.sprinting;
      if (player.sprinting || speed > 5.8) {
        anim = 'run';
        this.animPhase = (this.animPhase + dt * (1.55 + speed * 0.06)) % 1;
      } else if (lateralDominant) {
        anim = 'shuffle';
        this.animPhase = (this.animPhase + dt * 1.45) % 1;
      } else {
        anim = 'walk';
        this.animPhase = (this.animPhase + dt * (0.95 + speed * 0.08)) % 1;
      }
      phase = this.animPhase;
      blendAlpha = Math.min(1, dt * 16);
    } else if (player.serveCharging) {
      anim = player.swingSide === 'backhand' ? 'backhand' : 'forehand';
      phase = 0.1 + clamp(player.chargeLevel, 0, 1) * 0.2;
      blendAlpha = Math.min(1, dt * 12);
    } else if (player.chargeActive) {
      anim = player.swingSide === 'backhand' ? 'backhand' : 'forehand';
      phase = 0.12 + clamp(player.chargeLevel, 0, 1) * 0.18;
      blendAlpha = Math.min(1, dt * 12);
    } else {
      anim = 'standby';
      this.animPhase = (this.animPhase + dt * 0.5) % 1;
      phase = this.animPhase;
      blendAlpha = Math.min(1, dt * 10);
    }

    const sampled = samplePoseForAction(anim, phase);
    applyRigPose(this.rig, sampled.pose, blendAlpha);
    updatePonytail(this.rig, anim, phase);

    // Expresión facial automática (+ esfuerzo al cargar o recuperar plancha!)
    if (player.diveRecoveryTimer > 0.1 || player.landingRecoveryTimer > 0.1) {
      this.rig.face.setExpression('effort');
    } else if (player.chargeActive) {
      this.rig.face.setExpression(player.chargeLevel > 0.72 ? 'effort' : 'focus');
    } else {
      this.rig.face.setExpression(sampled.expr);
    }

    // Posición vertical corporal
    if (player.isDiving) {
      const diveProg =
        player.diveDuration > 0 ? clamp(1 - player.diveTimer / player.diveDuration, 0, 1) : 1;
      const diveLift = Math.min(1, diveProg * 4.5);
      this.modelPivot.position.y = lerp(this.modelPivot.position.y, 0.22 * diveLift, blendAlpha);
    } else if (player.isJumping || this.smoothY > 0.04) {
      this.modelPivot.position.y = this.smoothY;
    } else if (player.landingRecoveryTimer > 0 && player.landingRecoveryDuration > 0) {
      const rec = clamp(player.landingRecoveryTimer / player.landingRecoveryDuration, 0, 1);
      this.modelPivot.position.y = -0.14 * Math.sin(rec * Math.PI * 0.85);
    } else {
      this.modelPivot.position.y = lerp(this.modelPivot.position.y, sampled.bodyOffsetY, Math.min(1, dt * 14));
    }

    // Estela de swing y brillo en la raqueta
    if (player.isDiving) {
      this.swooshArc.visible = true;
      this.swooshMat.color.set('#fb7185');
      this.swooshMat.opacity = 0.56;
      this.swooshArc.position.set(0, 0.34, -1.05);
      this.swooshArc.rotation.set(Math.PI * 0.48, 0, -0.75);
      this.rig.racketGlowMat.color.set('#fb7185');
      this.rig.racketGlowMat.opacity = 0.78;
    } else if (player.swingTimer > 0) {
      const p = clamp(1 - player.swingTimer / SWING_ANIM_DURATION, 0, 1);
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
  }

  public setBadgeVisible(visible: boolean): void {
    if (this.badge) this.badge.visible = visible;
  }

  /**
   * Posiciona y anima al jugador durante secuencias cinemáticas (Presentación / Victoria / Derrota)
   * usando la animación específica de su personaje y sus expresiones faciales.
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
    this.root.visible = true;
    this.modelPivot.visible = true;
    this.ring.visible = true;
    this.contactAo.visible = true;
    if (this.badge) this.badge.visible = false;

    this.root.position.set(x, 0, z);
    this.currentYaw = yaw;
    this.modelPivot.rotation.y = yaw;

    const sampled = samplePoseForAction(anim, phase, characterId);
    const alpha = Math.min(1, Math.max(0.18, dt * 10));
    applyRigPose(this.rig, sampled.pose, alpha);
    updatePonytail(this.rig, anim, phase);
    this.rig.face.setExpression(sampled.expr);

    this.modelPivot.position.y = lerp(this.modelPivot.position.y, Math.max(0, sampled.bodyOffsetY), alpha);
    const heightScale = clamp(1 - Math.max(0, this.modelPivot.position.y) * 0.28, 0.58, 1.0);
    this.contactAo.scale.set(heightScale, heightScale, 1);
    this.contactAoMat.opacity = clamp(0.72 - Math.max(0, this.modelPivot.position.y) * 0.34, 0.28, 0.72);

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
