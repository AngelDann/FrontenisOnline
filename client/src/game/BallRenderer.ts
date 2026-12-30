import {
  BALL_RADIUS,
  COURT_WIDTH,
  SHOT_QUALITY_META,
  aimToFrontisPoint,
  clamp,
  estimateLeftWallBankFrontisX,
  type AimWall,
  type BallState,
  type BouncePrediction,
  type ShotQuality,
} from '@frontenis/shared';
import * as THREE from 'three';

function makeReticleTexture(
  dir: 'center' | 'left' | 'right' | 'down-left',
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

  // Resplandor exterior estilo Nintendo Sports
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
  private ballHalo: THREE.Mesh;
  private ballHaloMat: THREE.MeshBasicMaterial;
  private shadowMesh: THREE.Mesh;
  private bounceOuter: THREE.Mesh;
  private bounceInner: THREE.Mesh;
  private bounceOuterMat: THREE.MeshBasicMaterial;
  private bounceInnerMat: THREE.MeshBasicMaterial;
  private trailMeshes: THREE.Mesh[] = [];
  private trailGlowMeshes: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private reticle: THREE.Mesh;
  private reticleTextures: Record<string, THREE.CanvasTexture>;
  private currentReticleKey = '';
  private bankPreviewLine: THREE.Line;
  private bankPreviewMat: THREE.LineBasicMaterial;
  private bankFrontisDot: THREE.Mesh;
  private bankFrontisDotMat: THREE.MeshBasicMaterial;
  private tutorialMarker: THREE.Group;

  // Anillo expansivo y etiqueta flotante 3D de calidad del golpe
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

  constructor(scene: THREE.Scene) {
    // Pelota oficial verde-lima brillante
    this.ballMat = new THREE.MeshStandardMaterial({
      color: '#d9ff3f',
      emissive: '#93c800',
      emissiveIntensity: 0.55,
      roughness: 0.28,
    });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS * 1.08, 16, 14), this.ballMat);
    this.ballMesh.castShadow = true;
    this.group.add(this.ballMesh);

    // Aura luminosa alrededor de la pelota para golpes buenos / perfectos / remates
    this.ballHaloMat = new THREE.MeshBasicMaterial({
      color: '#ff4500',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ballHalo = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.2, 12, 10),
      this.ballHaloMat,
    );
    this.group.add(this.ballHalo);

    // Sombra proyectada directa en el piso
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
    this.group.add(this.shadowMesh);

    // Estela multicapa estilo Nintendo Sports (núcleo + halo aditivo)
    const trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.92, 8, 8);
    const glowGeo = new THREE.SphereGeometry(BALL_RADIUS * 1.48, 8, 8);
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#d9ff3f',
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      });
      const m = new THREE.Mesh(trailGeo, mat);
      m.visible = false;
      this.trailMeshes.push(m);
      this.group.add(m);

      const gMat = new THREE.MeshBasicMaterial({
        color: '#ff4500',
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const gm = new THREE.Mesh(glowGeo, gMat);
      gm.visible = false;
      this.trailGlowMeshes.push(gm);
      this.group.add(gm);
    }

    // Onda expansiva 3D en el punto de impacto
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockwaveRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.34, 28), this.shockwaveMat);
    this.shockwaveRing.visible = false;
    this.group.add(this.shockwaveRing);

    // Texturas flotantes 3D de calidad de golpe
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
      }),
    );
    this.qualitySprite.scale.set(2.4, 0.75, 1);
    this.qualitySprite.visible = false;
    this.group.add(this.qualitySprite);

    // Doble aro verde de predicción de bote en el piso
    this.bounceOuterMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bounceOuter = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 28), this.bounceOuterMat);
    this.bounceOuter.rotation.x = -Math.PI / 2;
    this.bounceOuter.position.y = 0.03;
    this.bounceOuter.visible = false;
    this.group.add(this.bounceOuter);

    this.bounceInnerMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bounceInner = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), this.bounceInnerMat);
    this.bounceInner.rotation.x = -Math.PI / 2;
    this.bounceInner.position.y = 0.032;
    this.bounceInner.visible = false;
    this.group.add(this.bounceInner);

    // Mira dinámica sobre el frontis
    this.reticleTextures = {
      center_false: makeReticleTexture('center', false),
      center_true: makeReticleTexture('center', true),
      left_false: makeReticleTexture('left', false),
      left_true: makeReticleTexture('left', true),
      right_false: makeReticleTexture('right', false),
      right_true: makeReticleTexture('right', true),
      'down-left_false': makeReticleTexture('down-left', false),
      'down-left_true': makeReticleTexture('down-left', true),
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
    this.group.add(this.reticle);

    // Línea de vista previa del rebote "Dos paredes" (pared izquierda -> frontis)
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
    this.group.add(this.bankFrontisDot);

    // Marcador luminoso en piso para tutorial interactivo
    this.tutorialMarker = new THREE.Group();
    const tutRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 32),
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
    this.tutorialMarker.add(tutRing);
    const tutPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 2.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    tutPillar.position.y = 1.1;
    this.tutorialMarker.add(tutPillar);
    this.tutorialMarker.visible = false;
    this.group.add(this.tutorialMarker);

    scene.add(this.group);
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
  ): void {
    const lerp = Math.min(1, dt * 36);
    this.ballMesh.position.lerp(new THREE.Vector3(ball.x, ball.y, ball.z), lerp);
    this.ballHalo.position.copy(this.ballMesh.position);

    this.shadowMesh.position.set(this.ballMesh.position.x, 0.02, this.ballMesh.position.z);
    const hFactor = clamp(1 - ball.y / 11, 0.35, 1.1);
    this.shadowMesh.scale.set(hFactor, hFactor, 1);

    // Detectar nuevo golpe para disparar onda expansiva y rótulo 3D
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

    // Animar onda expansiva
    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
      const p = 1 - this.shockwaveTimer / this.shockwaveDuration;
      const scale = 0.6 + p * this.shockwaveMaxScale;
      this.shockwaveRing.scale.set(scale, scale, 1);
      this.shockwaveMat.opacity = (1 - p) * 0.85;
      if (this.shockwaveTimer <= 0) this.shockwaveRing.visible = false;
    }

    // Animar etiqueta 3D de calidad
    if (this.qualityTimer > 0) {
      this.qualityTimer = Math.max(0, this.qualityTimer - dt);
      const p = 1 - this.qualityTimer / this.qualityDuration;
      this.qualitySprite.position.y += dt * 1.15;
      const sMat = this.qualitySprite.material as THREE.SpriteMaterial;
      sMat.opacity = p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
      const popScale = p < 0.15 ? 0.75 + (p / 0.15) * 0.4 : 1.15;
      this.qualitySprite.scale.set(2.3 * popScale, 0.72 * popScale, 1);
      if (this.qualityTimer <= 0) this.qualitySprite.visible = false;
    }

    // Estela multicapa basada en la calidad real del golpe (Nintendo Sports)
    const quality: ShotQuality = ball.lastShotQuality ?? 'bueno';
    const qStyle = QUALITY_TRAIL_STYLE[quality];
    const hasSlice = ball.spinY < -2 || effectActive;

    if (ball.speedKmh > 18) {
      this.trailHistory.unshift(this.ballMesh.position.clone());
      if (this.trailHistory.length > TRAIL_COUNT) this.trailHistory.pop();
      this.ballHaloMat.opacity = qStyle.haloOpacity;
      this.ballHaloMat.color.set(hasSlice && quality !== 'remate' ? '#67e8f9' : qStyle.outer);
      const haloPulse = 0.95 + Math.sin(performance.now() * 0.025) * 0.15;
      this.ballHalo.scale.setScalar(haloPulse);
      this.ballMat.emissive.set(quality === 'remate' ? '#ff6a00' : quality === 'perfecto' ? '#0ea5e9' : '#93c800');
      this.ballMat.emissiveIntensity = quality === 'remate' ? 0.95 : quality === 'perfecto' ? 0.75 : 0.55;
    } else {
      this.trailHistory.length = 0;
      this.ballHaloMat.opacity = 0;
      this.ballMat.emissive.set('#93c800');
      this.ballMat.emissiveIntensity = 0.5;
    }

    const coreColor = hasSlice && quality === 'bueno' ? '#67e8f9' : qStyle.core;
    const outerColor = hasSlice && quality === 'bueno' ? '#06b6d4' : qStyle.outer;

    for (let i = 0; i < TRAIL_COUNT; i++) {
      const m = this.trailMeshes[i];
      const gm = this.trailGlowMeshes[i];
      const pt = this.trailHistory[i + 1];
      if (pt && i < qStyle.nodes) {
        const t = 1 - i / qStyle.nodes;
        const s = Math.max(0.18, t * qStyle.baseScale);
        m.visible = true;
        m.position.copy(pt);
        m.scale.setScalar(s);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.set(i % 2 === 0 ? coreColor : outerColor);
        mat.opacity = t * qStyle.opacity;

        if (quality === 'remate' || quality === 'perfecto' || quality === 'bueno') {
          gm.visible = true;
          gm.position.copy(pt);
          gm.scale.setScalar(s * 1.15);
          const gMat = gm.material as THREE.MeshBasicMaterial;
          gMat.color.set(outerColor);
          gMat.opacity = t * qStyle.opacity * 0.42;
        } else {
          gm.visible = false;
        }
      } else {
        m.visible = false;
        gm.visible = false;
      }
    }

    // Doble aro de predicción de bote en el suelo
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

    // Mira dinámica en el frontis o sobre la pared izquierda ("Dos paredes")
    this.reticle.visible = showReticle;
    if (showReticle) {
      const targetPt = aimToFrontisPoint(aimX, aimY);
      const reticleLerp = Math.min(1, dt * 45);

      if (aimWall === 'left_wall') {
        const wallZ = clamp(aimWallZ, 0.45, 36.0);
        const wallY = clamp(targetPt.y, 1.35, 8.6);
        this.reticle.rotation.y = Math.PI / 2;
        this.reticle.position.x = 0.08;
        this.reticle.position.y += (wallY - this.reticle.position.y) * reticleLerp;
        this.reticle.position.z += (wallZ - this.reticle.position.z) * reticleLerp;

        // Mostrar proyección del rebote pared izquierda -> frontis
        if (playerPos) {
          const projX = estimateLeftWallBankFrontisX(playerPos.x, playerPos.z, wallZ);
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

      const dir =
        aimWall === 'left_wall'
          ? 'right'
          : effectActive
            ? 'down-left'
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
}
