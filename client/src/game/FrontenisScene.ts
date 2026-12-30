import {
  COURT_LENGTH,
  COURT_WIDTH,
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
  type AimWall,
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
  private leftWallPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  private frontisHit = new THREE.Vector3();
  private leftWallHit = new THREE.Vector3();
  private ndcVec = new THREE.Vector2();
  private fpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private fpQuat = new THREE.Quaternion();
  private shakeTimer = 0;
  private lastShakeShotId = 0;
  private chargeFocusBlend = 0;
  private sprintCameraBlend = 0;
  private releaseFovKick = 0;
  private sprintWindLines: THREE.LineSegments;
  private sprintWindMat: THREE.LineBasicMaterial;
  private sprintWindSeeds: Array<{ x: number; y: number; z: number; speed: number; len: number }> = [];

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

    // Estelas 3D de viento/motion blur acopladas a la cámara durante el sprint
    const streakCount = 26;
    const positions = new Float32Array(streakCount * 6);
    for (let i = 0; i < streakCount; i++) {
      const angle = (i / streakCount) * Math.PI * 2 + (i % 3) * 0.21;
      const radius = 0.72 + (i % 5) * 0.22;
      const x = Math.cos(angle) * radius * 1.45;
      const y = Math.sin(angle) * radius * 0.9;
      const z = -1.2 - (i / streakCount) * 4.5;
      const len = 0.55 + (i % 4) * 0.25;
      this.sprintWindSeeds.push({ x, y, z, speed: 12 + (i % 5) * 3.5, len });
      positions[i * 6 + 0] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y;
      positions[i * 6 + 5] = z + len;
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.sprintWindMat = new THREE.LineBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sprintWindLines = new THREE.LineSegments(windGeo, this.sprintWindMat);
    this.sprintWindLines.visible = false;
    this.camera.add(this.sprintWindLines);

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
   * Proyecta coordenadas NDC de pantalla (-1..1) sobre AMBAS paredes jugables:
   * el frontis (z = 0) y la pared izquierda (x = 0) para tiros de "dos paredes".
   */
  public projectScreenToCourtAim(
    ndcX: number,
    ndcY: number,
    playerZ = 18.0,
    allowLeftWall = true,
  ): { aimX: number; aimY: number; aimWall: AimWall; aimWallZ: number } | null {
    this.camera.updateMatrixWorld();
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);

    const origin = this.raycaster.ray.origin;
    const dir = this.raycaster.ray.direction;

    let bestDist = Infinity;
    let best: { aimX: number; aimY: number; aimWall: AimWall; aimWallZ: number } | null = null;

    // 1) Intersección directa con la PARED IZQUIERDA (x = 0) para "dos paredes"
    if (allowLeftWall && dir.x < -0.015) {
      const hitL = this.raycaster.ray.intersectPlane(this.leftWallPlane, this.leftWallHit);
      const maxWallZ = Math.min(COURT_LENGTH - 1.2, Math.max(1.8, playerZ - 0.55));
      if (hitL && hitL.z >= 0.25 && hitL.z <= maxWallZ && hitL.y >= 0.4 && hitL.y <= 10.6) {
        const dist = origin.distanceTo(hitL);
        if (dist < bestDist) {
          bestDist = dist;
          const clampedY = clamp(hitL.y, FRONTIS_AIM_MIN_Y, FRONTIS_AIM_MAX_Y);
          const aim = frontisPointToAim(FRONTIS_AIM_MIN_X, clampedY);
          best = {
            aimX: -1,
            aimY: aim.aimY,
            aimWall: 'left_wall',
            aimWallZ: clamp(hitL.z, 0.45, maxWallZ),
          };
        }
      }
    }

    // 2) Intersección directa con el FRONTIS (z = 0)
    if (dir.z < -0.015) {
      const hitF = this.raycaster.ray.intersectPlane(this.frontisPlane, this.frontisHit);
      if (hitF && hitF.x >= -0.1 && hitF.x <= COURT_WIDTH + 0.8 && hitF.y >= 0.2 && hitF.y <= 11.2) {
        const dist = origin.distanceTo(hitF);
        if (dist < bestDist) {
          bestDist = dist;
          const clampedX = clamp(hitF.x, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
          const clampedY = clamp(hitF.y, FRONTIS_AIM_MIN_Y, FRONTIS_AIM_MAX_Y);
          const aim = frontisPointToAim(clampedX, clampedY);
          best = {
            aimX: aim.aimX,
            aimY: aim.aimY,
            aimWall: 'frontis',
            aimWallZ: 0,
          };
        }
      }
    }

    if (best) return best;

    // Respaldo suave si el cursor está ligeramente fuera del marco mirando hacia adelante
    if (dir.z < -0.02) {
      const hitF = this.raycaster.ray.intersectPlane(this.frontisPlane, this.frontisHit);
      if (hitF) {
        if (allowLeftWall && hitF.x < 0 && dir.x < -0.015) {
          const hitL = this.raycaster.ray.intersectPlane(this.leftWallPlane, this.leftWallHit);
          const maxWallZ = Math.min(COURT_LENGTH - 1.2, Math.max(1.8, playerZ - 0.55));
          if (hitL && hitL.z > 0.25) {
            const clampedY = clamp(hitL.y, FRONTIS_AIM_MIN_Y, FRONTIS_AIM_MAX_Y);
            const aim = frontisPointToAim(FRONTIS_AIM_MIN_X, clampedY);
            return {
              aimX: -1,
              aimY: aim.aimY,
              aimWall: 'left_wall',
              aimWallZ: clamp(hitL.z, 0.45, maxWallZ),
            };
          }
        }
        const clampedX = clamp(hitF.x, FRONTIS_AIM_MIN_X, FRONTIS_AIM_MAX_X);
        const clampedY = clamp(hitF.y, FRONTIS_AIM_MIN_Y, FRONTIS_AIM_MAX_Y);
        const aim = frontisPointToAim(clampedX, clampedY);
        return { aimX: aim.aimX, aimY: aim.aimY, aimWall: 'frontis', aimWallZ: 0 };
      }
    }

    return null;
  }

  public projectCameraCenterToCourtAim(
    playerZ = 18.0,
    allowLeftWall = true,
  ): { aimX: number; aimY: number; aimWall: AimWall; aimWallZ: number } | null {
    return this.projectScreenToCourtAim(0, 0, playerZ, allowLeftWall);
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
    cameraLook: { yaw: number; pitch: number; zoom?: number } = { yaw: 0, pitch: 0.06, zoom: 10.5 },
    localAimWall: AimWall = 'frontis',
    localAimWallZ = 0,
  ): void {
    this.ballRenderer.group.visible = true;

    const isFP = this.cameraMode === 'first-person';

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
      state.phase === 'serve_ready' ? 'frontis' : localAimWall,
      localAimWallZ,
      localPlayer ? { x: localPlayer.x, z: localPlayer.z } : undefined,
    );

    if (state.ball.lastShotId !== this.lastShakeShotId) {
      this.lastShakeShotId = state.ball.lastShotId;
      if (state.ball.lastShotQuality === 'remate') {
        this.shakeTimer = 0.2;
        this.releaseFovKick = 4.2;
      } else if (state.ball.lastShotQuality === 'perfecto') {
        this.shakeTimer = 0.1;
        this.releaseFovKick = 2.6;
      } else if (state.ball.lastHitterId === localPlayerId) {
        this.releaseFovKick = 1.4;
      }
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.releaseFovKick > 0) {
      this.releaseFovKick = Math.max(0, this.releaseFovKick - dt * 16);
    }

    // Efecto cinematográfico de enfoque al cargar golpe (zoom-in + FOV estrecho) y contraste al correr (FOV amplio)
    const targetChargeFocus =
      localPlayer && localPlayer.chargeActive
        ? clamp(0.28 + localPlayer.chargeLevel * 0.72, 0, 1)
        : 0;
    const targetSprintBlend = localPlayer && localPlayer.sprinting ? 1 : 0;
    this.chargeFocusBlend +=
      (targetChargeFocus - this.chargeFocusBlend) * Math.min(1, dt * (targetChargeFocus > 0 ? 9.5 : 14));
    this.sprintCameraBlend +=
      (targetSprintBlend - this.sprintCameraBlend) * Math.min(1, dt * 8.5);

    const baseFov = isFP ? 72 : 50;
    const chargeFovDelta = isFP ? -11.0 * this.chargeFocusBlend : -9.0 * this.chargeFocusBlend;
    const sprintFovDelta = isFP ? 6.8 * this.sprintCameraBlend : 5.6 * this.sprintCameraBlend;
    const targetFov = clamp(baseFov + chargeFovDelta + sprintFovDelta + this.releaseFovKick, 38, 84);
    const desiredNear = isFP ? 0.08 : 0.25;
    if (Math.abs(this.camera.fov - targetFov) > 0.04 || this.camera.near !== desiredNear) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 16);
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    // Actualizar estelas 3D de motion blur al correr
    if (this.sprintCameraBlend > 0.04) {
      this.sprintWindLines.visible = true;
      this.sprintWindMat.opacity = clamp(this.sprintCameraBlend * 0.52, 0, 0.52);
      const posAttr = this.sprintWindLines.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < this.sprintWindSeeds.length; i++) {
        const s = this.sprintWindSeeds[i];
        s.z += s.speed * (0.65 + this.sprintCameraBlend * 0.9) * dt;
        if (s.z > -0.35) {
          s.z = -5.6;
        }
        const streakLen = s.len * (0.8 + this.sprintCameraBlend * 1.15);
        posAttr.setXYZ(i * 2, s.x, s.y, s.z);
        posAttr.setXYZ(i * 2 + 1, s.x, s.y, s.z - streakLen);
      }
      posAttr.needsUpdate = true;
    } else {
      this.sprintWindLines.visible = false;
      this.sprintWindMat.opacity = 0;
    }

    if (isFP && localPlayer) {
      // Primera persona real a altura de ojos de 1.53 m con cámara libre 360° + agachado de enfoque al cargar
      const speed = Math.hypot(localPlayer.vx, localPlayer.vz);
      if (speed > 0.35) {
        this.fpBobPhase += dt * (6.2 + speed * (localPlayer.sprinting ? 1.15 : 0.9));
      }
      const bobY = speed > 0.35 ? Math.sin(this.fpBobPhase * 2) * (localPlayer.sprinting ? 0.036 : 0.025) : 0;
      const chargeCrouchY = -0.075 * this.chargeFocusBlend;
      const shakeAmp = this.shakeTimer > 0 ? this.shakeTimer * 0.24 : 0;
      const shakeX = shakeAmp > 0 ? (Math.sin(performance.now() * 0.08) * shakeAmp) : 0;
      const shakeY = shakeAmp > 0 ? (Math.cos(performance.now() * 0.11) * shakeAmp) : 0;

      this.camTargetPos.set(
        localPlayer.x + shakeX,
        PLAYER_EYE_HEIGHT + bobY + chargeCrouchY + shakeY,
        localPlayer.z - 0.04 - this.chargeFocusBlend * 0.08,
      );
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 24));

      // Rotación libre 360° horizontal (yaw) y ±66° vertical (pitch)
      this.fpEuler.set(cameraLook.pitch, cameraLook.yaw, 0, 'YXZ');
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
      // Tercera persona libre 360° + Dolly-Zoom cinematográfico al cargar golpe + apertura al correr
      this.fpRacket.setVisible(false);

      const shakeAmp = this.shakeTimer > 0 ? this.shakeTimer * 0.42 : 0;
      const shakeX = shakeAmp > 0 ? Math.sin(performance.now() * 0.08) * shakeAmp : 0;
      const shakeY = shakeAmp > 0 ? Math.cos(performance.now() * 0.11) * shakeAmp : 0;

      const orbitYaw = cameraLook.yaw;
      const baseZoom = clamp(cameraLook.zoom ?? 10.5, 6.8, 16.0);
      const orbitZoom = clamp(
        baseZoom - this.chargeFocusBlend * 3.1 + this.sprintCameraBlend * 0.85,
        4.6,
        16.8,
      );
      const isFreeOrbited = Math.abs(orbitYaw) > 0.04;

      if (localPlayer && isFreeOrbited) {
        const sinY = Math.sin(orbitYaw);
        const cosY = Math.cos(orbitYaw);
        const camHeight = clamp(4.6 - cameraLook.pitch * 3.8 - this.chargeFocusBlend * 0.8, 1.8, 10.5);
        const rawCamX = localPlayer.x + sinY * orbitZoom;
        const rawCamZ = localPlayer.z + cosY * orbitZoom;

        const clampedCamX = clamp(rawCamX, 0.9, 24.0);
        const clampedCamZ = clamp(rawCamZ, 1.2, COURT_LENGTH + 6.5);

        this.camTargetPos.set(clampedCamX + shakeX, camHeight + shakeY, clampedCamZ);
        const lookAheadDist = 11.0;
        const lookX = localPlayer.x - sinY * lookAheadDist;
        const lookZ = localPlayer.z - cosY * lookAheadDist;
        const lookY = clamp(2.1 + cameraLook.pitch * 5.0, 0.8, 7.5);
        this.camLookTarget.set(lookX, lookY, lookZ);
      } else {
        const wallFocusBlend = localAimWall === 'left_wall' ? 1 : 0;
        const zoomOffset = orbitZoom - 10.5;
        // Al cargar golpe, la cámara se acerca sobre el hombro del lado que se prepara (Revés izq / Derecha der)
        const chargeSideShift =
          localPlayer && this.chargeFocusBlend > 0.01
            ? (localPlayer.swingSide === 'backhand' ? -0.95 : 0.95) * this.chargeFocusBlend
            : 0;
        const baseFocusX = localPlayer
          ? localPlayer.x * 0.36 + state.ball.x * 0.12 + 3.2 + wallFocusBlend * 1.65
          : 5.6;
        const chargedFocusX = localPlayer ? localPlayer.x + chargeSideShift : baseFocusX;
        const focusX = baseFocusX + (chargedFocusX - baseFocusX) * this.chargeFocusBlend * 0.65;

        const focusZ = localPlayer
          ? clamp(localPlayer.z + orbitZoom, 14.5, COURT_LENGTH + 6.0)
          : 31.0;
        const focusY = localPlayer
          ? clamp(
              5.1 +
                Math.max(0, (localPlayer.z - 14) * 0.06) +
                zoomOffset * 0.18 -
                this.chargeFocusBlend * 0.95,
              2.6,
              9.2,
            )
          : 5.8;

        this.camTargetPos.set(focusX + shakeX, focusY + shakeY, focusZ);
        const baseLookX = localPlayer ? localPlayer.x * 0.24 + state.ball.x * 0.16 + 2.4 : 4.8;
        const baseLookZ = 2.4;
        const wallLookX = 0.85;
        const wallLookZ = clamp(localAimWallZ * 0.65, 1.5, 18.0);
        this.camLookTarget.set(
          baseLookX + (wallLookX - baseLookX) * wallFocusBlend * 0.65,
          1.95 + Math.min(1.6, state.ball.y * 0.14) + wallFocusBlend * 0.35 - this.chargeFocusBlend * 0.2,
          baseLookZ + (wallLookZ - baseLookZ) * wallFocusBlend * 0.7,
        );
      }

      const camLerp = Math.min(1, dt * (isFreeOrbited || this.chargeFocusBlend > 0.1 ? 11.5 : 6.8));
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
