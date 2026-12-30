import { BALL_RADIUS, clamp, type BallState, type BouncePrediction } from '@frontenis/shared';
import * as THREE from 'three';

function makeReticleTexture(dir: 'center' | 'left' | 'right' | 'down-left', effect: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const mainColor = effect ? '#67e8f9' : '#d9ff3f';
  const fillBg = effect ? 'rgba(14, 116, 144, 0.36)' : 'rgba(15, 23, 42, 0.25)';

  // Anillo exterior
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
    // Mira clásica circular con cruz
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
    // Flecha direccional dentro del aro (replica exacta del video!)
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

export class BallRenderer {
  public readonly group = new THREE.Group();
  private ballMesh: THREE.Mesh;
  private shadowMesh: THREE.Mesh;
  private bounceOuter: THREE.Mesh;
  private bounceInner: THREE.Mesh;
  private bounceOuterMat: THREE.MeshBasicMaterial;
  private bounceInnerMat: THREE.MeshBasicMaterial;
  private trailMeshes: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private reticle: THREE.Mesh;
  private reticleTextures: Record<string, THREE.CanvasTexture>;
  private currentReticleKey = '';
  private tutorialMarker: THREE.Group;

  constructor(scene: THREE.Scene) {
    // Pelota oficial verde-lima brillante (proporcionada a la escala real 1.65 m)
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 1.08, 16, 14),
      new THREE.MeshStandardMaterial({
        color: '#d9ff3f',
        emissive: '#93c800',
        emissiveIntensity: 0.55,
        roughness: 0.3,
      }),
    );
    this.ballMesh.castShadow = true;
    this.group.add(this.ballMesh);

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

    // Estela de velocidad (tipo cometa del video)
    const trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.9, 8, 8);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#d9ff3f' : '#fef08a',
        transparent: true,
        opacity: (1 - i / 10) * 0.45,
        depthWrite: false,
      });
      const m = new THREE.Mesh(trailGeo, mat);
      m.visible = false;
      this.trailMeshes.push(m);
      this.group.add(m);
    }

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
    this.reticle.position.set(5, 3.2, 0.08);
    this.group.add(this.reticle);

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
  ): void {
    const lerp = Math.min(1, dt * 32);
    this.ballMesh.position.lerp(new THREE.Vector3(ball.x, ball.y, ball.z), lerp);

    this.shadowMesh.position.set(this.ballMesh.position.x, 0.02, this.ballMesh.position.z);
    const hFactor = clamp(1 - ball.y / 11, 0.35, 1.1);
    this.shadowMesh.scale.set(hFactor, hFactor, 1);

    // Actualizar estela solo cuando la pelota viaja rápido
    if (ball.speedKmh > 20) {
      this.trailHistory.unshift(this.ballMesh.position.clone());
      if (this.trailHistory.length > this.trailMeshes.length) this.trailHistory.pop();
    } else {
      this.trailHistory.length = 0;
    }

    const trailColor = effectActive || ball.spinY < -2 ? '#67e8f9' : '#d9ff3f';
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const m = this.trailMeshes[i];
      const pt = this.trailHistory[i + 1];
      if (pt) {
        m.visible = true;
        m.position.copy(pt);
        const s = Math.max(0.2, 1 - i / this.trailMeshes.length);
        m.scale.set(s, s, s);
        (m.material as THREE.MeshBasicMaterial).color.set(trailColor);
      } else {
        m.visible = false;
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

    // Mira dinámica en el frontis
    this.reticle.visible = showReticle;
    if (showReticle) {
      const tx = clamp(5.0 + aimX * 4.3, 0.85, 9.15);
      const ty = clamp(3.3 + aimY * 2.2, 1.65, 7.6);
      this.reticle.position.x += (tx - this.reticle.position.x) * Math.min(1, dt * 16);
      this.reticle.position.y += (ty - this.reticle.position.y) * Math.min(1, dt * 16);

      const dir = effectActive
        ? 'down-left'
        : aimX < -0.25
          ? 'left'
          : aimX > 0.25
            ? 'right'
            : 'center';
      const key = `${dir}_${effectActive ? 'true' : 'false'}`;
      if (key !== this.currentReticleKey) {
        this.currentReticleKey = key;
        const mat = this.reticle.material as THREE.MeshBasicMaterial;
        mat.map = this.reticleTextures[key];
        mat.needsUpdate = true;
      }
      const rScale = effectActive ? 1.12 : 1.0;
      this.reticle.scale.set(rScale, rScale, 1);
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
