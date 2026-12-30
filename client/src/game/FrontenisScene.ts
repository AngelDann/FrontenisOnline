import {
  CUADRO_3_Z,
  CUADRO_5_Z,
  FRONTIS_AIM_MAX_X,
  FRONTIS_AIM_MAX_Y,
  FRONTIS_AIM_MIN_X,
  FRONTIS_AIM_MIN_Y,
  PLAYER_EYE_HEIGHT,
  clamp,
  frontisPointToAim,
  getRequiredSwingSide,
  type CameraMode,
  type MatchState,
} from '@frontenis/shared';
import * as THREE from 'three';
import { BallRenderer } from './BallRenderer';
import { buildFrontenisCourt } from './CourtBuilder';
import { FirstPersonRacket } from './FirstPersonRacket';
import { PlayerMesh } from './PlayerMesh';

export class FrontenisScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private ballRenderer: BallRenderer;
  private fpRacket: FirstPersonRacket;
  private frontisServeZoneMesh: THREE.Mesh;
  private playerMeshes = new Map<string, PlayerMesh>();
  private resizeObserver: ResizeObserver;
  private disposed = false;

  private cameraMode: CameraMode = 'third-person';
  private camTargetPos = new THREE.Vector3(6.2, 5.4, 27.5);
  private camLookTarget = new THREE.Vector3(4.8, 2.0, 2.0);
  private orbitAngle = 0;
  private fpBobPhase = 0;
  private raycaster = new THREE.Raycaster();
  private frontisPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private hitPoint = new THREE.Vector3();
  private ndcVec = new THREE.Vector2();
  private fpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private fpQuat = new THREE.Quaternion();
  private shakeTimer = 0;
  private lastShakeShotId = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6ca8e6');
    this.scene.fog = new THREE.Fog('#b5d5ef', 56, 155);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.25, 220);
    this.camera.position.copy(this.camTargetPos);

    // Viewmodel de raqueta en primera persona acoplado a la cámara
    this.fpRacket = new FirstPersonRacket();
    this.camera.add(this.fpRacket.root);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;

    container.appendChild(this.renderer.domElement);

    // Iluminación soleada al aire libre
    const hemi = new THREE.HemisphereLight('#e6f3ff', '#6c9160', 1.48);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff8e6', 1.85);
    sun.position.set(18, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 95;
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 34;
    sun.shadow.camera.bottom = -28;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#93c5fd', 0.45);
    fill.position.set(-10, 12, 24);
    this.scene.add(fill);

    const court = buildFrontenisCourt(this.scene);
    this.frontisServeZoneMesh = court.frontisServeZoneMesh;
    this.ballRenderer = new BallRenderer(this.scene);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;

    if (mode === 'first-person') {
      this.camera.fov = 72;
      this.camera.near = 0.08;
    } else {
      this.camera.fov = 50;
      this.camera.near = 0.25;
      this.fpRacket.setVisible(false);
    }
    this.camera.updateProjectionMatrix();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public setTutorialTarget(pos: { x: number; z: number } | null): void {
    this.ballRenderer.setTutorialTarget(pos);
  }

  /**
   * Proyecta coordenadas NDC de pantalla (-1..1) directamente sobre el plano del frontis (z = 0).
   * Garantiza apuntado exacto 1:1 bajo el cursor del mouse en todo el frontis.
   */
  public projectScreenToFrontisAim(
    ndcX: number,
    ndcY: number,
  ): { aimX: number; aimY: number } | null {
    this.camera.updateMatrixWorld();
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);

    // Rechazar rayos que apuntan hacia atrás (opuestos al frontis)
    if (this.raycaster.ray.direction.z >= -0.02) {
      return null;
    }

    const hit = this.raycaster.ray.intersectPlane(this.frontisPlane, this.hitPoint);
    if (!hit) return null;

    const clampedX = clamp(hit.x, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
    const clampedY = clamp(hit.y, FRONTIS_AIM_MIN_Y, FRONTIS_AIM_MAX_Y);
    return frontisPointToAim(clampedX, clampedY);
  }

  public projectCameraCenterToFrontisAim(): { aimX: number; aimY: number } | null {
    return this.projectScreenToFrontisAim(0, 0);
  }

  public renderIdleBackground(dt: number): void {
    this.fpRacket.setVisible(false);
    if (this.camera.fov !== 50 || this.camera.near !== 0.25) {
      this.camera.fov = 50;
      this.camera.near = 0.25;
      this.camera.updateProjectionMatrix();
    }
    this.orbitAngle += dt * 0.14;
    this.camera.position.set(
      6.8 + Math.sin(this.orbitAngle) * 2.2,
      6.0 + Math.cos(this.orbitAngle * 0.7) * 0.6,
      25.5 + Math.cos(this.orbitAngle) * 1.4,
    );
    this.camera.lookAt(4.2, 2.3, 4.5);
    this.frontisServeZoneMesh.visible = false;
    this.ballRenderer.group.visible = false;
    this.renderer.render(this.scene, this.camera);
  }

  public syncAndRender(
    state: MatchState,
    localPlayerId: string | null,
    localAimX: number,
    localAimY: number,
    localEffect: boolean,
    dt: number,
    fpLook: { yaw: number; pitch: number } = { yaw: 0, pitch: 0.06 },
  ): void {
    this.ballRenderer.group.visible = true;

    const isFP = this.cameraMode === 'first-person';

    // Asegurar FOV/near sincronizado al volver desde menú
    const desiredFov = isFP ? 72 : 50;
    const desiredNear = isFP ? 0.08 : 0.25;
    if (this.camera.fov !== desiredFov || this.camera.near !== desiredNear) {
      this.camera.fov = desiredFov;
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    // Sincronizar personajes
    const activeIds = new Set(state.players.map((p) => p.id));
    for (const [id, mesh] of this.playerMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh.root);
        mesh.dispose();
        this.playerMeshes.delete(id);
      }
    }

    for (const p of state.players) {
      const isLocal = p.id === localPlayerId;
      let mesh = this.playerMeshes.get(p.id);
      if (!mesh) {
        mesh = new PlayerMesh(p, isLocal);
        this.scene.add(mesh.root);
        this.playerMeshes.set(p.id, mesh);
      }
      mesh.setFirstPersonHidden(isFP && isLocal);
      const playerReadySide =
        state.phase === 'rally' &&
        state.activeTeam === p.team &&
        state.ball.hitFrontis
          ? getRequiredSwingSide(state.ball.x, p.x)
          : 'either';
      mesh.sync(p, dt, playerReadySide);
    }

    // Resaltar zona válida de saque (Cuadro 3 -> Cuadro 5) durante serve_ready
    const isServePhase = state.phase === 'serve_ready' || state.phase === 'pasa_notice';
    this.frontisServeZoneMesh.visible = isServePhase;
    if (isServePhase) {
      const zLen =
        state.config.ruleSet === 'olimpico' ? CUADRO_5_Z - CUADRO_3_Z : 19.5 - CUADRO_3_Z;
      this.frontisServeZoneMesh.scale.set(1, zLen / (CUADRO_5_Z - CUADRO_3_Z), 1);
      this.frontisServeZoneMesh.position.z = CUADRO_3_Z + zLen / 2;
      const mat = this.frontisServeZoneMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.08 + Math.sin(performance.now() * 0.006) * 0.04;
    }

    const localPlayer = state.players.find((p) => p.id === localPlayerId) ?? state.players[0];
    const showReticle =
      (state.phase === 'serve_ready' && state.serverPlayerId === localPlayer?.id) ||
      (state.phase === 'rally' && state.activeTeam === localPlayer?.team);

    this.ballRenderer.sync(
      state.ball,
      state.phase === 'rally' ? state.predictedBounce : null,
      localAimX,
      localAimY,
      localEffect,
      showReticle,
      dt,
    );

    if (state.ball.lastShotId !== this.lastShakeShotId) {
      this.lastShakeShotId = state.ball.lastShotId;
      if (state.ball.lastShotQuality === 'remate') {
        this.shakeTimer = 0.18;
      } else if (state.ball.lastShotQuality === 'perfecto') {
        this.shakeTimer = 0.08;
      }
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    if (isFP && localPlayer) {
      // Primera persona real a altura de ojos de 1.53 m con cámara libre 360°
      const speed = Math.hypot(localPlayer.vx, localPlayer.vz);
      if (speed > 0.35) {
        this.fpBobPhase += dt * (6.2 + speed * 0.9);
      }
      const bobY = speed > 0.35 ? Math.sin(this.fpBobPhase * 2) * 0.025 : 0;
      const shakeAmp = this.shakeTimer > 0 ? this.shakeTimer * 0.24 : 0;
      const shakeX = shakeAmp > 0 ? (Math.sin(performance.now() * 0.08) * shakeAmp) : 0;
      const shakeY = shakeAmp > 0 ? (Math.cos(performance.now() * 0.11) * shakeAmp) : 0;

      this.camTargetPos.set(
        localPlayer.x + shakeX,
        PLAYER_EYE_HEIGHT + bobY + shakeY,
        localPlayer.z - 0.04,
      );
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 24));

      // Rotación libre 360° horizontal (yaw) y ±66° vertical (pitch)
      this.fpEuler.set(fpLook.pitch, fpLook.yaw, 0, 'YXZ');
      this.fpQuat.setFromEuler(this.fpEuler);
      this.camera.quaternion.slerp(this.fpQuat, Math.min(1, dt * 26));

      this.fpRacket.setVisible(true);
      const expectedReadySide =
        state.phase === 'rally' &&
        state.activeTeam === localPlayer.team &&
        state.ball.hitFrontis
          ? getRequiredSwingSide(state.ball.x, localPlayer.x)
          : 'either';
      this.fpRacket.sync(localPlayer, localEffect, dt, expectedReadySide);
    } else {
      // Tercera persona equilibrada para jugador de 1.65 m frente a frontis de 10 m
      this.fpRacket.setVisible(false);

      const shakeAmp = this.shakeTimer > 0 ? this.shakeTimer * 0.42 : 0;
      const shakeX = shakeAmp > 0 ? Math.sin(performance.now() * 0.08) * shakeAmp : 0;
      const shakeY = shakeAmp > 0 ? Math.cos(performance.now() * 0.11) * shakeAmp : 0;

      const focusX = localPlayer ? localPlayer.x * 0.34 + state.ball.x * 0.14 + 3.2 : 5.6;
      const focusZ = localPlayer ? Math.max(21.5, Math.min(44.0, localPlayer.z + 10.5)) : 31.0;
      const focusY = localPlayer ? 5.2 + Math.max(0, (localPlayer.z - 14) * 0.065) : 5.8;

      this.camTargetPos.set(focusX + shakeX, focusY + shakeY, focusZ);
      this.camLookTarget.set(
        localPlayer ? localPlayer.x * 0.22 + state.ball.x * 0.18 + 2.6 : 4.8,
        1.95 + Math.min(1.4, state.ball.y * 0.14),
        2.4,
      );

      const camLerp = Math.min(1, dt * 6.5);
      this.camera.position.lerp(this.camTargetPos, camLerp);
      this.camera.lookAt(this.camLookTarget);
    }

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.disposed = true;
    this.resizeObserver.disconnect();
    for (const mesh of this.playerMeshes.values()) {
      this.scene.remove(mesh.root);
      mesh.dispose();
    }
    this.playerMeshes.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
