import {
  BALL_RADIUS,
  COURT_LENGTH,
  COURT_WIDTH,
  SHOT_QUALITY_META,
  aimToFrontisPoint,
  clamp,
  estimateLeftWallBankFrontisX,
  getBallDef,
  resolveBallType,
  type AimWall,
  type BallState,
  type BallType,
  type BouncePrediction,
  type ShotQuality,
  type SwingSide,
} from '@frontenis/shared';
import * as THREE from 'three';
import type { GraphicsQuality } from '../lib/storage';
import { DEFAULT_SUN_DIRECTION } from './EnvironmentBuilder';
import { createBallRubberPBR } from './ProceduralTextures';
import { applySubsurfaceScattering, updateSubsurfaceScattering } from './Shaders';

function makeReticleTexture(
  dir: 'center' | 'left' | 'right' | 'down-left' | 'down-right',
  effect: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const mainColor = effect ? '#67e8f9' : '#d9ff3f';
  const fillBg = effect ? 'rgba(14, 116, 144, 0.36)' : 'rgba(15, 23, 42, 0.25)';

  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.fillStyle = fillBg;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = mainColor;
  ctx.stroke();

  if (effect) {
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();
  }

  ctx.strokeStyle = effect ? '#f0f9ff' : mainColor;
  ctx.fillStyle = effect ? '#f0f9ff' : mainColor;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (dir === 'center') {
    ctx.beginPath();
    ctx.moveTo(128, 22);
    ctx.lineTo(128, 66);
    ctx.moveTo(128, 190);
    ctx.lineTo(128, 234);
    ctx.moveTo(22, 128);
    ctx.lineTo(66, 128);
    ctx.moveTo(190, 128);
    ctx.lineTo(234, 128);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128, 128, 14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.save();
    ctx.translate(128, 128);
    if (dir === 'left') ctx.rotate(Math.PI);
    if (dir === 'down-left') ctx.rotate((Math.PI * 3) / 4);
    if (dir === 'down-right') ctx.rotate(Math.PI / 4);

    ctx.beginPath();
    ctx.moveTo(-42, 0);
    ctx.lineTo(42, 0);
    ctx.moveTo(12, -32);
    ctx.lineTo(44, 0);
    ctx.lineTo(12, 32);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBallAlbedoTexture(ballType: BallType): THREE.CanvasTexture {
  const def = getBallDef(ballType);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (def.visual.pattern === 'bicolor') {
    // Pelota Bicolor: dos hemisferios de alto contraste (mitad rojo-naranja / mitad amarillo-crema)
    // divididos por una costura ecuatorial curva para hacer hiper-visible el giro en 3D
    ctx.fillStyle = def.visual.primaryColor;
    ctx.fillRect(0, 0, 256, 128);

    ctx.fillStyle = def.visual.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= 256; x += 4) {
      const u = x / 256;
      const y = (Math.sin(u * Math.PI * 2) * 0.22 + 0.5) * 128;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(256, 0);
    ctx.closePath();
    ctx.fill();

    // Franja/costura de caucho nítida entre ambos colores
    ctx.strokeStyle = def.visual.seamColor;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 4) {
      const u = x / 256;
      const y = (Math.sin(u * Math.PI * 2) * 0.22 + 0.5) * 128;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    // Pelota sólida (Olímpica blanca presurizada / Preolímpica amarilla) con costura deportiva visible
    ctx.fillStyle = def.visual.primaryColor;
    ctx.fillRect(0, 0, 256, 128);

    // Costura ondulada clásica
    ctx.strokeStyle = def.visual.seamColor;
    ctx.globalAlpha = ballType === 'olimpica' ? 0.58 : 0.48;
    ctx.lineWidth = ballType === 'olimpica' ? 3.8 : 4.2;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 4) {
      const u = x / 256;
      const y = (Math.sin(u * Math.PI * 2) * 0.26 + 0.5) * 128;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Dos pequeños sellos opuestos para percibir el giro incluso en pelotas sólidas
    ctx.globalAlpha = ballType === 'olimpica' ? 0.42 : 0.32;
    ctx.fillStyle = def.visual.seamColor;
    ctx.beginPath();
    ctx.arc(64, 34, 6, 0, Math.PI * 2);
    ctx.arc(192, 94, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeQualityPopupTexture(quality: ShotQuality): THREE.CanvasTexture {
  const meta = SHOT_QUALITY_META[quality];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 160);

  ctx.save();
  ctx.font = 'italic 900 84px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.shadowColor = meta.glowColor;
  ctx.shadowBlur = quality === 'remate' ? 28 : quality === 'perfecto' ? 22 : 14;
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(7, 13, 25, 0.92)';
  ctx.strokeText(meta.label, 256, 82);

  ctx.fillStyle = meta.color;
  ctx.fillText(meta.label, 256, 82);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Material instanciado ligero para la estela multicapa de la pelota:
 * permite color + opacidad individual por nodo en 1 solo draw call por capa.
 */
function createInstancedTrailMaterial(additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 aInstColor;
      attribute float aInstAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aInstColor;
        vAlpha = aInstAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        gl_FragColor = vec4(vColor, vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

const TRAIL_COUNT = 22;

const QUALITY_TRAIL_STYLE: Record<
  ShotQuality,
  {
    nodes: number;
    core: string;
    outer: string;
    baseScale: number;
    opacity: number;
    haloOpacity: number;
  }
> = {
  remate: {
    nodes: 22,
    core: '#facc15',
    outer: '#ff4500',
    baseScale: 1.55,
    opacity: 0.78,
    haloOpacity: 0.58,
  },
  perfecto: {
    nodes: 18,
    core: '#38bdf8',
    outer: '#c084fc',
    baseScale: 1.28,
    opacity: 0.65,
    haloOpacity: 0.42,
  },
  bueno: {
    nodes: 14,
    core: '#d9ff3f',
    outer: '#84cc16',
    baseScale: 1.05,
    opacity: 0.5,
    haloOpacity: 0.24,
  },
  regular: {
    nodes: 9,
    core: '#fef08a',
    outer: '#e2e8f0',
    baseScale: 0.85,
    opacity: 0.36,
    haloOpacity: 0.12,
  },
  malo: {
    nodes: 5,
    core: '#cbd5e1',
    outer: '#94a3b8',
    baseScale: 0.65,
    opacity: 0.24,
    haloOpacity: 0.0,
  },
};

export class BallRenderer {
  public readonly group = new THREE.Group();
  private ballMesh: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private ballAlbedoTextures: Record<BallType, THREE.CanvasTexture>;
  private activeBallType: BallType = 'preolimpica';
  private activeBallScale = 1.0;
  private ballHalo: THREE.Mesh;
  private ballHaloMat: THREE.MeshBasicMaterial;
  private velocityStreak: THREE.Mesh;
  private velocityStreakMat: THREE.MeshBasicMaterial;
  private velDir = new THREE.Vector3();
  private upAxis = new THREE.Vector3(0, 1, 0);
  private targetBallPos = new THREE.Vector3();
  private shadowMesh: THREE.Mesh;
  private bounceOuter: THREE.Mesh;
  private bounceInner: THREE.Mesh;
  private bounceOuterMat: THREE.MeshBasicMaterial;
  private bounceInnerMat: THREE.MeshBasicMaterial;

  // Estela instanciada (2 draw calls totales en vez de 44!) + ring buffer sin GC
  private trailCoreMesh: THREE.InstancedMesh;
  private trailGlowMesh: THREE.InstancedMesh;
  private trailCoreColors: Float32Array;
  private trailCoreAlphas: Float32Array;
  private trailGlowColors: Float32Array;
  private trailGlowAlphas: Float32Array;
  private trailCoreColorAttr: THREE.InstancedBufferAttribute;
  private trailCoreAlphaAttr: THREE.InstancedBufferAttribute;
  private trailGlowColorAttr: THREE.InstancedBufferAttribute;
  private trailGlowAlphaAttr: THREE.InstancedBufferAttribute;
  private trailRing: THREE.Vector3[];
  private trailHead = 0;
  private trailLen = 0;
  private trailDummy = new THREE.Object3D();
  private tmpCoreCol = new THREE.Color();
  private tmpOuterCol = new THREE.Color();

  private reticle: THREE.Mesh;
  private reticleTextures: Record<string, THREE.CanvasTexture>;
  private currentReticleKey = '';
  private bankPreviewLine: THREE.Line;
  private bankPreviewMat: THREE.LineBasicMaterial;
  private bankFrontisDot: THREE.Mesh;
  private bankFrontisDotMat: THREE.MeshBasicMaterial;
  private tutorialMarker: THREE.Group;

  private shockwaveRing: THREE.Mesh;
  private shockwaveMat: THREE.MeshBasicMaterial;
  private shockwaveTimer = 0;
  private shockwaveDuration = 0.38;
  private shockwaveMaxScale = 1.6;

  private qualitySprite: THREE.Sprite;
  private qualityTextures: Record<ShotQuality, THREE.CanvasTexture>;
  private qualityTimer = 0;
  private qualityDuration = 0.85;
  private lastSeenShotId = 0;
  private isPerfQuality = false;

  constructor(scene: THREE.Scene) {
    const ballPBR = createBallRubberPBR();
    this.ballAlbedoTextures = {
      olimpica: makeBallAlbedoTexture('olimpica'),
      preolimpica: makeBallAlbedoTexture('preolimpica'),
      bicolor: makeBallAlbedoTexture('bicolor'),
    };
    const initialBallDef = getBallDef('preolimpica');
    this.activeBallScale = initialBallDef.physics.visualScale;
    this.ballMat = applySubsurfaceScattering(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: this.ballAlbedoTextures.preolimpica,
        normalMap: ballPBR.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: ballPBR.roughnessMap,
        roughness: 1.0,
        metalness: 0.04,
        emissive: initialBallDef.visual.emissiveColor,
        emissiveIntensity: initialBallDef.visual.emissiveIntensity,
      }),
      {
        cacheKey: 'ball_rubber',
        color: initialBallDef.visual.primaryColor,
        sunDir: DEFAULT_SUN_DIRECTION,
        power: 2.2,
        scale: 0.65,
        distortion: 0.28,
        wrap: 0.3,
        ambient: 0.14,
      },
    );
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 1.08, 22, 18),
      this.ballMat,
    );
    this.ballMesh.scale.setScalar(this.activeBallScale);
    this.ballMesh.castShadow = true;
    this.group.add(this.ballMesh);

    this.velocityStreakMat = new THREE.MeshBasicMaterial({
      color: '#ecfccb',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.velocityStreak = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 0.96, 10, 8),
      this.velocityStreakMat,
    );
    this.velocityStreak.visible = false;
    this.velocityStreak.userData.skipGtao = true;
    this.group.add(this.velocityStreak);

    this.ballHaloMat = new THREE.MeshBasicMaterial({
      color: '#ff4500',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ballHalo = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.2, 10, 8),
      this.ballHaloMat,
    );
    this.ballHalo.userData.skipGtao = true;
    this.group.add(this.ballHalo);

    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * 1.65, 16),
      new THREE.MeshBasicMaterial({
        color: '#071120',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.02;
    this.shadowMesh.userData.skipGtao = true;
    this.group.add(this.shadowMesh);

    // Estela multicapa instanciada (2 draw calls totales)
    this.trailRing = Array.from({ length: TRAIL_COUNT + 1 }, () => new THREE.Vector3());
    this.trailCoreColors = new Float32Array(TRAIL_COUNT * 3);
    this.trailCoreAlphas = new Float32Array(TRAIL_COUNT);
    this.trailGlowColors = new Float32Array(TRAIL_COUNT * 3);
    this.trailGlowAlphas = new Float32Array(TRAIL_COUNT);

    this.trailCoreColorAttr = new THREE.InstancedBufferAttribute(this.trailCoreColors, 3);
    this.trailCoreAlphaAttr = new THREE.InstancedBufferAttribute(this.trailCoreAlphas, 1);
    this.trailGlowColorAttr = new THREE.InstancedBufferAttribute(this.trailGlowColors, 3);
    this.trailGlowAlphaAttr = new THREE.InstancedBufferAttribute(this.trailGlowAlphas, 1);

    const trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.92, 8, 6);
    trailGeo.setAttribute('aInstColor', this.trailCoreColorAttr);
    trailGeo.setAttribute('aInstAlpha', this.trailCoreAlphaAttr);
    this.trailCoreMesh = new THREE.InstancedMesh(
      trailGeo,
      createInstancedTrailMaterial(false),
      TRAIL_COUNT,
    );
    this.trailCoreMesh.count = 0;
    this.trailCoreMesh.frustumCulled = false;
    this.trailCoreMesh.userData.skipGtao = true;
    this.group.add(this.trailCoreMesh);

    const glowGeo = new THREE.SphereGeometry(BALL_RADIUS * 1.48, 8, 6);
    glowGeo.setAttribute('aInstColor', this.trailGlowColorAttr);
    glowGeo.setAttribute('aInstAlpha', this.trailGlowAlphaAttr);
    this.trailGlowMesh = new THREE.InstancedMesh(
      glowGeo,
      createInstancedTrailMaterial(true),
      TRAIL_COUNT,
    );
    this.trailGlowMesh.count = 0;
    this.trailGlowMesh.frustumCulled = false;
    this.trailGlowMesh.userData.skipGtao = true;
    this.group.add(this.trailGlowMesh);

    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockwaveRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.34, 24), this.shockwaveMat);
    this.shockwaveRing.visible = false;
    this.shockwaveRing.userData.skipGtao = true;
    this.group.add(this.shockwaveRing);

    this.qualityTextures = {
      malo: makeQualityPopupTexture('malo'),
      regular: makeQualityPopupTexture('regular'),
      bueno: makeQualityPopupTexture('bueno'),
      perfecto: makeQualityPopupTexture('perfecto'),
      remate: makeQualityPopupTexture('remate'),
    };
    this.qualitySprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.qualityTextures.bueno,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
      }),
    );
    this.qualitySprite.renderOrder = 25;
    this.qualitySprite.scale.set(2.4, 0.75, 1);
    this.qualitySprite.visible = false;
    this.group.add(this.qualitySprite);

    this.bounceOuterMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bounceOuter = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 24), this.bounceOuterMat);
    this.bounceOuter.rotation.x = -Math.PI / 2;
    this.bounceOuter.position.y = 0.03;
    this.bounceOuter.visible = false;
    this.bounceOuter.userData.skipGtao = true;
    this.group.add(this.bounceOuter);

    this.bounceInnerMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bounceInner = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), this.bounceInnerMat);
    this.bounceInner.rotation.x = -Math.PI / 2;
    this.bounceInner.position.y = 0.032;
    this.bounceInner.visible = false;
    this.bounceInner.userData.skipGtao = true;
    this.group.add(this.bounceInner);

    this.reticleTextures = {
      center_false: makeReticleTexture('center', false),
      center_true: makeReticleTexture('center', true),
      left_false: makeReticleTexture('left', false),
      left_true: makeReticleTexture('left', true),
      right_false: makeReticleTexture('right', false),
      right_true: makeReticleTexture('right', true),
      'down-left_false': makeReticleTexture('down-left', false),
      'down-left_true': makeReticleTexture('down-left', true),
      'down-right_false': makeReticleTexture('down-right', false),
      'down-right_true': makeReticleTexture('down-right', true),
    };

    this.reticle = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({
        map: this.reticleTextures.center_false,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.reticle.position.set(5, 2.6, 0.08);
    this.reticle.userData.skipGtao = true;
    this.group.add(this.reticle);

    this.bankPreviewMat = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const bankGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.08, 2.5, 4),
      new THREE.Vector3(3.0, 2.5, 0.08),
    ]);
    this.bankPreviewLine = new THREE.Line(bankGeo, this.bankPreviewMat);
    this.bankPreviewLine.visible = false;
    this.group.add(this.bankPreviewLine);

    this.bankFrontisDotMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.bankFrontisDot = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.42, 20),
      this.bankFrontisDotMat,
    );
    this.bankFrontisDot.position.set(3.0, 2.5, 0.08);
    this.bankFrontisDot.visible = false;
    this.bankFrontisDot.userData.skipGtao = true;
    this.group.add(this.bankFrontisDot);

    this.tutorialMarker = new THREE.Group();
    const tutRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 28),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    tutRing.rotation.x = -Math.PI / 2;
    tutRing.position.y = 0.04;
    tutRing.userData.skipGtao = true;
    this.tutorialMarker.add(tutRing);
    const tutPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 2.2, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    tutPillar.position.y = 1.1;
    tutPillar.userData.skipGtao = true;
    this.tutorialMarker.add(tutPillar);
    this.tutorialMarker.visible = false;
    this.group.add(this.tutorialMarker);

    scene.add(this.group);
  }

  public setQuality(quality: GraphicsQuality): void {
    this.isPerfQuality = quality === 'performance';
    this.ballMesh.castShadow = !this.isPerfQuality;
    if (this.isPerfQuality) {
      this.velocityStreak.visible = false;
      this.velocityStreakMat.opacity = 0;
      this.ballHalo.visible = false;
      this.ballHaloMat.opacity = 0;
      this.trailGlowMesh.count = 0;
    } else {
      this.ballHalo.visible = true;
    }
  }

  public setBallType(ballType?: BallType): void {
    const resolved = resolveBallType(ballType);
    if (resolved === this.activeBallType) return;
    this.activeBallType = resolved;
    const def = getBallDef(resolved);
    this.activeBallScale = def.physics.visualScale;
    this.ballMesh.scale.setScalar(this.activeBallScale);
    this.ballMat.map = this.ballAlbedoTextures[resolved];
    this.ballMat.emissive.set(def.visual.emissiveColor);
    this.ballMat.emissiveIntensity = def.visual.emissiveIntensity;
    this.ballMat.needsUpdate = true;
    updateSubsurfaceScattering(this.ballMat, { color: def.visual.primaryColor });
  }

  public sync(
    ball: BallState,
    prediction: BouncePrediction | null,
    aimX: number,
    aimY: number,
    effectActive: boolean,
    showReticle: boolean,
    dt: number,
    aimWall: AimWall = 'frontis',
    aimWallZ = 0,
    playerPos?: { x: number; z: number },
    ballType?: BallType,
    effectSide?: SwingSide,
  ): void {
    this.setBallType(ballType);
    const ballDef = getBallDef(this.activeBallType);
    const bScale = this.activeBallScale;

    const lerp = Math.min(1, dt * 36);
    // Evita que la malla visual ampliada penetre visualmente piso o paredes
    const visR = BALL_RADIUS * 1.08 * bScale;
    this.targetBallPos.set(
      Math.max(visR, ball.x),
      Math.max(visR, ball.y),
      clamp(ball.z, visR, COURT_LENGTH - visR),
    );
    this.ballMesh.position.lerp(this.targetBallPos, lerp);
    this.ballHalo.position.copy(this.ballMesh.position);

    // Rotación 3D física a partir del vector angular real (-spinY, spinX, spinZ) en rad/s
    // (escalada suavemente para evitar aliasing visual y leer el giro en la pelota Bicolor)
    const spinZ = ball.spinZ ?? 0;
    const linearSpeed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const spinMag = Math.hypot(ball.spinX, ball.spinY, spinZ);
    if (linearSpeed > 0.35 || spinMag > 1.0) {
      const spinVisualGain = this.activeBallType === 'bicolor' ? 0.14 : 0.11;
      const rx = clamp((-ball.spinY * spinVisualGain + ball.vz * 0.18) * dt, -0.55, 0.55);
      const ry = clamp((ball.spinX * spinVisualGain) * dt, -0.55, 0.55);
      const rz = clamp((spinZ * spinVisualGain - ball.vx * 0.18) * dt, -0.55, 0.55);
      this.ballMesh.rotation.x += rx;
      this.ballMesh.rotation.y += ry;
      this.ballMesh.rotation.z += rz;
    } else {
      this.ballMesh.rotation.y += dt * 1.1;
    }

    if (!this.isPerfQuality && ball.speedKmh > 65) {
      this.velDir.set(ball.vx, ball.vy, ball.vz);
      const vLen = this.velDir.length();
      if (vLen > 0.1) {
        this.velDir.multiplyScalar(1 / vLen);
        const stretch = clamp(1 + (ball.speedKmh - 65) * 0.042, 1.1, 4.4);
        this.velocityStreak.visible = true;
        this.velocityStreak.position
          .copy(this.ballMesh.position)
          .addScaledVector(this.velDir, -BALL_RADIUS * bScale * stretch * 0.55);
        this.velocityStreak.quaternion.setFromUnitVectors(this.upAxis, this.velDir);
        this.velocityStreak.scale.set(0.88 * bScale, stretch * bScale, 0.88 * bScale);
        this.velocityStreakMat.color.set(
          ball.lastShotQuality === 'remate'
            ? '#ff9233'
            : ball.lastShotQuality === 'perfecto'
              ? '#67e8f9'
              : ballDef.visual.trailCoreColor,
        );
        this.velocityStreakMat.opacity = clamp((ball.speedKmh - 65) / 95, 0.08, 0.42);
      }
    } else {
      this.velocityStreak.visible = false;
      this.velocityStreakMat.opacity = 0;
    }

    this.shadowMesh.position.set(this.ballMesh.position.x, 0.02, this.ballMesh.position.z);
    const hFactor = clamp(1 - ball.y / 11, 0.35, 1.1) * bScale;
    this.shadowMesh.scale.set(hFactor, hFactor, 1);

    if (ball.lastShotId !== this.lastSeenShotId) {
      this.lastSeenShotId = ball.lastShotId;
      if (ball.lastShotId > 0) {
        const meta = SHOT_QUALITY_META[ball.lastShotQuality];
        this.shockwaveRing.visible = true;
        this.shockwaveRing.position.set(ball.x, Math.max(0.25, ball.y), ball.z);
        this.shockwaveMat.color.set(meta.color);
        this.shockwaveDuration =
          ball.lastShotQuality === 'remate'
            ? 0.44
            : ball.lastShotQuality === 'perfecto'
              ? 0.38
              : 0.28;
        this.shockwaveMaxScale =
          ball.lastShotQuality === 'remate'
            ? 3.8
            : ball.lastShotQuality === 'perfecto'
              ? 2.8
              : ball.lastShotQuality === 'bueno'
                ? 2.0
                : 1.3;
        this.shockwaveTimer = this.shockwaveDuration;

        this.qualitySprite.visible = true;
        this.qualitySprite.position.set(ball.x, Math.max(0.85, ball.y + 0.65), ball.z);
        const sMat = this.qualitySprite.material as THREE.SpriteMaterial;
        sMat.map = this.qualityTextures[ball.lastShotQuality];
        sMat.needsUpdate = true;
        this.qualityTimer = this.qualityDuration;
      }
    }

    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
      const p = 1 - this.shockwaveTimer / this.shockwaveDuration;
      const scale = 0.6 + p * this.shockwaveMaxScale;
      this.shockwaveRing.scale.set(scale, scale, 1);
      this.shockwaveMat.opacity = (1 - p) * 0.85;
      if (this.shockwaveTimer <= 0) this.shockwaveRing.visible = false;
    }

    if (this.qualityTimer > 0) {
      this.qualityTimer = Math.max(0, this.qualityTimer - dt);
      const p = 1 - this.qualityTimer / this.qualityDuration;
      this.qualitySprite.position.y += dt * 1.15;
      const sMat = this.qualitySprite.material as THREE.SpriteMaterial;
      sMat.opacity = p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
      const popScale =
        (p < 0.15 ? 0.75 + (p / 0.15) * 0.4 : 1.15) *
        (ball.lastShotQuality === 'remate' ? 1.24 : 1.0);
      this.qualitySprite.scale.set(2.3 * popScale, 0.72 * popScale, 1);
      if (this.qualityTimer <= 0) this.qualitySprite.visible = false;
    }

    const quality: ShotQuality = ball.lastShotQuality ?? 'bueno';
    const qStyle = QUALITY_TRAIL_STYLE[quality];
    const hasSlice = ball.spinY < -80 || effectActive;
    const ringSize = this.trailRing.length;

    if (ball.speedKmh > 18) {
      this.trailHead = (this.trailHead + ringSize - 1) % ringSize;
      this.trailRing[this.trailHead].copy(this.ballMesh.position);
      if (this.trailLen < ringSize) this.trailLen += 1;

      if (!this.isPerfQuality) {
        this.ballHaloMat.opacity = qStyle.haloOpacity;
        this.ballHaloMat.color.set(
          hasSlice && quality !== 'remate'
            ? '#67e8f9'
            : quality === 'bueno'
              ? ballDef.visual.trailOuterColor
              : qStyle.outer,
        );
        const haloPulse = (0.95 + Math.sin(performance.now() * 0.025) * 0.15) * bScale;
        this.ballHalo.scale.setScalar(haloPulse);
      }
      this.ballMat.emissive.set(
        quality === 'remate'
          ? '#ff6a00'
          : quality === 'perfecto'
            ? '#0ea5e9'
            : ballDef.visual.emissiveColor,
      );
      this.ballMat.emissiveIntensity =
        quality === 'remate'
          ? 0.9
          : quality === 'perfecto'
            ? 0.72
            : ballDef.visual.emissiveIntensity;
    } else {
      this.trailLen = 0;
      this.ballHaloMat.opacity = 0;
      this.ballMat.emissive.set(ballDef.visual.emissiveColor);
      this.ballMat.emissiveIntensity = ballDef.visual.emissiveIntensity;
    }

    const maxNodes = this.isPerfQuality ? Math.min(qStyle.nodes, 6) : qStyle.nodes;
    const activeTrailNodes = Math.min(Math.max(0, this.trailLen - 1), maxNodes);
    const showGlowLayer =
      !this.isPerfQuality &&
      activeTrailNodes > 0 &&
      (quality === 'remate' || quality === 'perfecto' || quality === 'bueno');

    if (activeTrailNodes > 0) {
      const useBallSignatureTrail = quality === 'bueno' || quality === 'regular';
      this.tmpCoreCol.set(
        hasSlice && quality === 'bueno'
          ? '#67e8f9'
          : useBallSignatureTrail
            ? ballDef.visual.trailCoreColor
            : qStyle.core,
      );
      this.tmpOuterCol.set(
        hasSlice && quality === 'bueno'
          ? '#06b6d4'
          : useBallSignatureTrail
            ? ballDef.visual.trailOuterColor
            : qStyle.outer,
      );

      for (let i = 0; i < activeTrailNodes; i++) {
        const pt = this.trailRing[(this.trailHead + i + 1) % ringSize];
        const t = 1 - i / qStyle.nodes;
        const s = Math.max(0.18, t * qStyle.baseScale) * bScale;

        this.trailDummy.position.copy(pt);
        this.trailDummy.scale.setScalar(s);
        this.trailDummy.updateMatrix();
        this.trailCoreMesh.setMatrixAt(i, this.trailDummy.matrix);

        const col = i % 2 === 0 ? this.tmpCoreCol : this.tmpOuterCol;
        const i3 = i * 3;
        this.trailCoreColors[i3] = col.r;
        this.trailCoreColors[i3 + 1] = col.g;
        this.trailCoreColors[i3 + 2] = col.b;
        this.trailCoreAlphas[i] = t * qStyle.opacity;

        if (showGlowLayer) {
          this.trailDummy.scale.setScalar(s * 1.15);
          this.trailDummy.updateMatrix();
          this.trailGlowMesh.setMatrixAt(i, this.trailDummy.matrix);
          this.trailGlowColors[i3] = this.tmpOuterCol.r;
          this.trailGlowColors[i3 + 1] = this.tmpOuterCol.g;
          this.trailGlowColors[i3 + 2] = this.tmpOuterCol.b;
          this.trailGlowAlphas[i] = t * qStyle.opacity * 0.42;
        }
      }

      this.trailCoreMesh.count = activeTrailNodes;
      this.trailCoreMesh.instanceMatrix.needsUpdate = true;
      this.trailCoreColorAttr.needsUpdate = true;
      this.trailCoreAlphaAttr.needsUpdate = true;

      if (showGlowLayer) {
        this.trailGlowMesh.count = activeTrailNodes;
        this.trailGlowMesh.instanceMatrix.needsUpdate = true;
        this.trailGlowColorAttr.needsUpdate = true;
        this.trailGlowAlphaAttr.needsUpdate = true;
      } else {
        this.trailGlowMesh.count = 0;
      }
    } else {
      this.trailCoreMesh.count = 0;
      this.trailGlowMesh.count = 0;
    }

    if (prediction) {
      this.bounceOuter.visible = true;
      this.bounceInner.visible = true;
      this.bounceOuter.position.set(prediction.x, 0.03, prediction.z);
      this.bounceInner.position.set(prediction.x, 0.032, prediction.z);
      const pulse = 0.88 + Math.sin(performance.now() * 0.014) * 0.14;
      this.bounceOuter.scale.set(pulse, pulse, 1);

      const c =
        prediction.kind === 'out'
          ? '#f87171'
          : prediction.kind === 'falta' || prediction.kind === 'pasa'
            ? '#facc15'
            : '#d9ff3f';
      this.bounceOuterMat.color.set(c);
      this.bounceInnerMat.color.set(c);
    } else {
      this.bounceOuter.visible = false;
      this.bounceInner.visible = false;
    }

    const shouldShowReticle = showReticle && aimWall !== 'free';
    this.reticle.visible = shouldShowReticle;
    if (shouldShowReticle) {
      const targetPt = aimToFrontisPoint(aimX, aimY);
      const reticleLerp = Math.min(1, dt * 45);

      if (aimWall === 'left_wall') {
        const wallZ = clamp(aimWallZ, 0.45, 36.0);
        const wallY = clamp(targetPt.y, 1.35, 8.6);
        this.reticle.rotation.y = Math.PI / 2;
        this.reticle.position.x = 0.08;
        this.reticle.position.y += (wallY - this.reticle.position.y) * reticleLerp;
        this.reticle.position.z += (wallZ - this.reticle.position.z) * reticleLerp;

        if (playerPos) {
          const projX = estimateLeftWallBankFrontisX(
            playerPos.x,
            playerPos.z,
            wallZ,
            this.activeBallType,
          );
          const isValidAngle = projX <= COURT_WIDTH - 0.15;
          const beamColor = isValidAngle ? '#38bdf8' : '#fb7185';
          const endX = clamp(projX, 0.2, COURT_WIDTH + 2.2);
          const endY = clamp(wallY - 0.35, 1.15, 8.6);

          const posAttr = this.bankPreviewLine.geometry.getAttribute(
            'position',
          ) as THREE.BufferAttribute;
          posAttr.setXYZ(0, 0.09, wallY, wallZ);
          posAttr.setXYZ(1, endX, endY, 0.09);
          posAttr.needsUpdate = true;
          this.bankPreviewMat.color.set(beamColor);
          this.bankPreviewLine.visible = true;

          this.bankFrontisDotMat.color.set(beamColor);
          this.bankFrontisDot.position.set(endX, endY, 0.09);
          this.bankFrontisDot.visible = true;
        } else {
          this.bankPreviewLine.visible = false;
          this.bankFrontisDot.visible = false;
        }
      } else {
        this.reticle.rotation.y = 0;
        this.reticle.position.z = 0.08;
        this.reticle.position.x += (targetPt.x - this.reticle.position.x) * reticleLerp;
        this.reticle.position.y += (targetPt.y - this.reticle.position.y) * reticleLerp;
        this.bankPreviewLine.visible = false;
        this.bankFrontisDot.visible = false;
      }

      const resolvedEffectSide: SwingSide =
        effectSide ?? (playerPos && ball.x < playerPos.x ? 'backhand' : 'forehand');
      const dir =
        aimWall === 'left_wall'
          ? 'right'
          : effectActive
            ? resolvedEffectSide === 'backhand'
              ? 'down-left'
              : 'down-right'
            : aimX < -0.25
              ? 'left'
              : aimX > 0.25
                ? 'right'
                : 'center';
      const key = `${dir}_${effectActive || aimWall === 'left_wall' ? 'true' : 'false'}`;
      if (key !== this.currentReticleKey) {
        this.currentReticleKey = key;
        const mat = this.reticle.material as THREE.MeshBasicMaterial;
        mat.map = this.reticleTextures[key];
        mat.needsUpdate = true;
      }
      const rScale = effectActive || aimWall === 'left_wall' ? 1.12 : 1.0;
      this.reticle.scale.set(rScale, rScale, 1);
    } else {
      this.bankPreviewLine.visible = false;
      this.bankFrontisDot.visible = false;
    }
  }

  public resetTrail(): void {
    this.trailLen = 0;
    this.trailCoreMesh.count = 0;
    this.trailGlowMesh.count = 0;
    this.lastSeenShotId = 0;
    this.shockwaveTimer = 0;
    this.shockwaveRing.visible = false;
    this.qualityTimer = 0;
    this.qualitySprite.visible = false;
  }

  public setTutorialTarget(pos: { x: number; z: number } | null): void {
    if (!pos) {
      this.tutorialMarker.visible = false;
      return;
    }
    this.tutorialMarker.visible = true;
    this.tutorialMarker.position.set(pos.x, 0, pos.z);
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.1;
    this.tutorialMarker.scale.set(pulse, 1, pulse);
  }

  public setSunDirection(sunDir: THREE.Vector3): void {
    updateSubsurfaceScattering(this.ballMat, { sunDir });
  }

  public dispose(): void {
    for (const tex of Object.values(this.ballAlbedoTextures)) tex.dispose();
    for (const tex of Object.values(this.reticleTextures)) tex.dispose();
    for (const tex of Object.values(this.qualityTextures)) tex.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite || obj instanceof THREE.Line) {
        obj.geometry?.dispose?.();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  }
}
