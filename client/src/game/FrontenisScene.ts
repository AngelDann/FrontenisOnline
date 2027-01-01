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
  SWING_ANIM_DURATION,
  clamp,
  frontisPointToAim,
  getPreferredSwingSide,
  getRequiredSwingSide,
  type AimWall,
  type CameraMode,
  type CharacterId,
  type MatchState,
  type RacketId,
  type ReplayCameraAngle,
  type SfxEvent,
  type SfxKind,
  type SpectatorCameraMode,
  type SwingSide,
  getCharacterDef,
  resolveCharacterId,
  resolveRacketId,
} from '@frontenis/shared';
import * as THREE from 'three';
import { soundEngine } from '../lib/soundEngine';
import { inspectWebGLGpu, type GpuInfo } from '../lib/gpuInfo';
import type { CourtTheme, GraphicsQuality, LightingPreset } from '../lib/storage';
import { BallRenderer } from './BallRenderer';
import { applyRigPose, samplePoseForAction, updatePonytail } from './CharacterAnimator';
import { createCharacterRig, type CharacterRig } from './CharacterModels';
import { buildFrontenisCourt, type CourtHandle } from './CourtBuilder';
import { buildCourtEnvironment, type EnvironmentHandle } from './EnvironmentBuilder';
import { FirstPersonRacket } from './FirstPersonRacket';
import { ParticleSystem } from './ParticleSystem';
import { PlayerMesh, type PositioningAssistVisual } from './PlayerMesh';
import { PostProcessingPipeline } from './PostProcessing';
import { disposeProceduralTextures, setMaxTextureAnisotropy } from './ProceduralTextures';

export interface SceneLoadProgress {
  /** Progreso real normalizado en [0, 100] */
  progress: number;
  /** Etiqueta breve de la etapa actual (1–3 palabras, sin jerga técnica) */
  stage: string;
}

export interface SceneCreateOptions {
  courtTheme?: CourtTheme;
  quality?: GraphicsQuality;
  lightingPreset?: LightingPreset;
  onProgress?: (info: SceneLoadProgress) => void;
  isCancelled?: () => boolean;
}

export interface OffscreenBallState {
  visible: boolean;
  /** Dirección unitaria en pantalla desde el centro (+X derecha, +Y abajo). */
  dirX: number;
  dirY: number;
  /** true si la pelota está detrás del plano de la cámara. */
  behindCamera: boolean;
  /** Distancia del jugador local a la pelota (metros). */
  distanceM: number;
  /** true si es el turno del equipo local (o saque local). */
  isMyTurn: boolean;
  /** true si la cámara está en primera persona. */
  isFirstPerson: boolean;
  /** Dimensiones actuales del contenedor WebGL. */
  viewportWidth: number;
  viewportHeight: number;
}

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => window.setTimeout(finish, 0));
      window.setTimeout(finish, 80);
    } else {
      setTimeout(finish, 0);
    }
  });
}

export class FrontenisScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private environment!: EnvironmentHandle;
  private court!: CourtHandle;
  private particles!: ParticleSystem;
  private postProcessing!: PostProcessingPipeline;
  private ballRenderer!: BallRenderer;
  private fpRacket: FirstPersonRacket;
  private frontisServeZoneMesh!: THREE.Mesh;
  private playerMeshes = new Map<string, PlayerMesh>();
  private footstepTimers = new Map<string, number>();
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  private contextLost = false;
  private gpuInfo: GpuInfo;
  private readonly handleContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly handleContextRestoredBound = () => {
    if (this.disposed) return;
    this.contextLost = false;
    this.gpuInfo = inspectWebGLGpu(this.renderer.getContext());
    this.renderer.shadowMap.needsUpdate = true;
    this.postProcessing?.invalidateGtaoCache();
    this.setGraphicsQuality(this.graphicsQuality);
    this.setLightingPreset(this.lightingPreset);
  };

  private cameraMode: CameraMode = 'third-person';
  /** Ayudas visuales en cancha (mira, rebote predicho, zona de saque, indicador fuera de vista). */
  private assistsEnabled = true;
  private offscreenBallCallback: ((state: OffscreenBallState) => void) | null = null;
  private offscreenBallState: OffscreenBallState = {
    visible: false,
    dirX: 0,
    dirY: 1,
    behindCamera: false,
    distanceM: 0,
    isMyTurn: false,
    isFirstPerson: false,
    viewportWidth: 0,
    viewportHeight: 0,
  };
  private graphicsQuality: GraphicsQuality = 'ultra';
  private lightingPreset: LightingPreset = 'golden';
  private courtTheme: CourtTheme = 'clasica';
  private camTargetPos = new THREE.Vector3(6.2, 5.4, 27.5);
  private camLookTarget = new THREE.Vector3(4.8, 2.0, 2.0);
  private orbitAngle = 0;
  private fpBobPhase = 0;
  private fpRollBlend = 0;
  private fpSideOffsetBlend = 0;
  private elapsedTime = 0;
  private raycaster = new THREE.Raycaster();
  private frontisPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private leftWallPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  private backWallPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), COURT_LENGTH);
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private frontisHit = new THREE.Vector3();
  private leftWallHit = new THREE.Vector3();
  private freePlaneHit = new THREE.Vector3();
  private freeBestHit = new THREE.Vector3();
  private freeRefPos = new THREE.Vector3();
  private freeToHit = new THREE.Vector3();
  private ndcVec = new THREE.Vector2();
  private fpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private fpQuat = new THREE.Quaternion();
  private prevCamQuat = new THREE.Quaternion();
  private hasPrevCamQuat = false;
  private deltaQuat = new THREE.Quaternion();
  private deltaEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private lastBallPos = new THREE.Vector3(5, 1.5, 15);
  private impactNormalFrontis = new THREE.Vector3(0, 0, 1);
  private impactNormalSide = new THREE.Vector3(1, 0, 0);
  private impactNormalBack = new THREE.Vector3(0, 0, -1);

  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeStrength = 0;
  private shakePhase = 0;
  private lastShakeShotId = 0;
  private lastEventShakeAt = 0;
  private chargeFocusBlend = 0;
  private sprintCameraBlend = 0;
  private releaseFovKick = 0;
  private impactBlurKick = 0;
  private sprintWindLines: THREE.LineSegments;
  private sprintWindMat: THREE.LineBasicMaterial;
  private sprintWindSeeds: Array<{ x: number; y: number; z: number; speed: number; len: number }> = [];
  private lastReplayCamAngle: Exclude<ReplayCameraAngle, 'auto'> | null = null;
  private replayOrbitClock = 0;
  private cinematicClock = 0;
  private spectatorAutoClock = 0;
  private spectatorAutoAngle: Exclude<SpectatorCameraMode, 'auto'> = 'stands';
  private lastSpectatorCamAngle: Exclude<SpectatorCameraMode, 'auto'> | null = null;
  private lastSpectatorShotId = 0;

  // Escaparate 3D en vivo para selección de Personajes, Raquetas y Canchas
  private showcaseGroup = new THREE.Group();
  private showcaseRig: CharacterRig | null = null;
  private showcaseCharId: CharacterId | null = null;
  private showcaseRacketId: RacketId | null = null;
  private showcaseRing: THREE.Mesh | null = null;
  private showcaseRingMat: THREE.MeshBasicMaterial | null = null;
  private showcaseClock = 0;
  private showcaseCamPos = new THREE.Vector3(6.8, 6.0, 25.5);
  private showcaseCamLook = new THREE.Vector3(4.2, 2.3, 4.5);
  private showcaseCamReady = false;

  // Vectores temporales reutilizables (cero GC en render loop)
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private tmpVecC = new THREE.Vector3();
  private tmpVecD = new THREE.Vector3();

  // Caché de detección de personajes duplicados (evita Map/Set cada frame)
  private dupSignature = '';
  private dupOutlineById = new Map<string, 'blue' | 'red' | null>();
  private dupMutedIds = new Set<string>();
  private activeIdSet = new Set<string>();

  constructor(
    container: HTMLElement,
    initialCourtTheme: CourtTheme = 'clasica',
    initialQuality: GraphicsQuality = 'high',
    initialLightingPreset: LightingPreset = 'golden',
    deferBuild = false,
  ) {
    this.container = container;
    this.courtTheme = initialCourtTheme;
    this.graphicsQuality = initialQuality;
    this.lightingPreset = initialLightingPreset;

    this.scene = new THREE.Scene();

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
      color: '#ffe8bd',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sprintWindLines = new THREE.LineSegments(windGeo, this.sprintWindMat);
    this.sprintWindLines.visible = false;
    this.camera.add(this.sprintWindLines);

    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.graphicsQuality !== 'performance',
      powerPreference: 'high-performance',
    });
    this.gpuInfo = inspectWebGLGpu(this.renderer.getContext());
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestoredBound, false);
    setMaxTextureAnisotropy(this.getTargetAnisotropy(this.graphicsQuality));
    const initialPr = this.getTargetPixelRatio(this.graphicsQuality);
    this.renderer.setPixelRatio(initialPr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = this.graphicsQuality !== 'performance';
    this.renderer.shadowMap.type =
      this.graphicsQuality === 'medium' || this.graphicsQuality === 'performance'
        ? THREE.PCFShadowMap
        : THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    container.appendChild(this.renderer.domElement);

    if (!deferBuild) {
      this.buildEnvironmentStage();
      this.buildCourtStage();
      this.buildEffectsStage(width, height);
    }
  }

  private buildEnvironmentStage(): void {
    // 1) Entorno dinámico (Mañana, Atardecer, Noche): cielo HDRI, skyline, PMREM IBL y sombras suaves
    this.environment = buildCourtEnvironment(
      this.scene,
      this.renderer,
      this.lightingPreset,
      this.graphicsQuality,
    );
  }

  private buildCourtStage(): void {
    // 2) Cancha PBR + reflexión planar Fresnel + AO + árboles SSS + luces volumétricas
    this.court = buildFrontenisCourt(this.scene, this.environment.sunDirection, this.courtTheme);
    this.frontisServeZoneMesh = this.court.frontisServeZoneMesh;
  }

  private buildEffectsStage(width: number, height: number): void {
    // 3) Sistema de partículas GPU pooled (polvo, tiza, chispas, pisadas y motas ambientales)
    this.particles = new ParticleSystem(this.scene);

    // 4) Pelota PBR + SSS + estela de velocidad
    this.ballRenderer = new BallRenderer(this.scene);

    // 4b) Grupo del escaparate 3D (oculto fuera de la pantalla de equipamiento)
    this.showcaseGroup.visible = false;
    this.showcaseGroup.position.set(5.0, 0, 14.5);
    this.showcaseRingMat = new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.showcaseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.72, 48),
      this.showcaseRingMat,
    );
    this.showcaseRing.rotation.x = -Math.PI / 2;
    this.showcaseRing.position.y = 0.03;
    this.showcaseGroup.add(this.showcaseRing);
    this.scene.add(this.showcaseGroup);

    // 5) Pipeline de post-procesado: bajo demanda según calidad (0 FBOs en medium)
    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      this.graphicsQuality,
      this.gpuInfo.tier,
    );
    this.setGraphicsQuality(this.graphicsQuality);
    this.setLightingPreset(this.lightingPreset);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  /**
   * Construye la escena 3D en etapas asíncronas cediendo frames al navegador
   * para mantener la pantalla de carga fluida y reportar progreso real.
   * Devuelve `null` si se cancela durante la carga (ej. React StrictMode).
   */
  public static async createAsync(
    container: HTMLElement,
    options: SceneCreateOptions = {},
  ): Promise<FrontenisScene | null> {
    const {
      courtTheme = 'clasica',
      quality = 'high',
      lightingPreset = 'golden',
      onProgress,
      isCancelled,
    } = options;

    const aborted = () => Boolean(isCancelled?.());

    onProgress?.({ progress: 10, stage: 'Preparando pista' });
    await yieldToPaint();
    if (aborted()) return null;

    const instance = new FrontenisScene(
      container,
      courtTheme,
      quality,
      lightingPreset,
      true,
    );
    const abortAndDispose = (): null => {
      instance.dispose();
      return null;
    };

    try {
      onProgress?.({ progress: 24, stage: 'Entorno e iluminación' });
      await yieldToPaint();
      if (aborted()) return abortAndDispose();
      instance.buildEnvironmentStage();

      onProgress?.({ progress: 52, stage: 'Construyendo cancha' });
      await yieldToPaint();
      if (aborted()) return abortAndDispose();
      instance.buildCourtStage();

      onProgress?.({ progress: 76, stage: 'Pelota y efectos' });
      await yieldToPaint();
      if (aborted()) return abortAndDispose();
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      instance.buildEffectsStage(width, height);

      onProgress?.({ progress: 90, stage: 'Afinando vista' });
      await yieldToPaint();
      if (aborted()) return abortAndDispose();
      if (typeof instance.renderer.compileAsync === 'function') {
        try {
          await instance.renderer.compileAsync(instance.scene, instance.camera);
        } catch {
          instance.renderer.compile(instance.scene, instance.camera);
        }
      } else {
        instance.renderer.compile(instance.scene, instance.camera);
      }
      if (aborted()) return abortAndDispose();
      instance.renderIdleBackground(0);

      await yieldToPaint();
      if (aborted()) return abortAndDispose();
      // Segundo frame rápido para dejar estabilizadas las sombras y el reflector
      instance.renderIdleBackground(0);

      onProgress?.({ progress: 100, stage: '¡Listo!' });
      return instance;
    } catch (err) {
      instance.dispose();
      throw err;
    }
  }

  private getTargetAnisotropy(quality: GraphicsQuality): number {
    const maxCap = this.gpuInfo?.maxAnisotropy || this.renderer.capabilities.getMaxAnisotropy();
    if (quality === 'performance') return 1;
    if (quality === 'medium') return Math.min(maxCap, 4);
    if (this.gpuInfo?.isDedicated) return Math.min(maxCap, 16);
    return Math.min(maxCap, 8);
  }

  private getTargetPixelRatio(quality: GraphicsQuality): number {
    const dpr = window.devicePixelRatio || 1;
    const isDedicated = Boolean(this.gpuInfo?.isDedicated);
    if (quality === 'performance') {
      const w = Math.max(1, this.container.clientWidth);
      const scaleByWidth = w > 1280 ? 1280 / w : 0.75;
      return Math.max(0.58, Math.min(0.75, scaleByWidth));
    }
    if (quality === 'medium') return 1;
    if (quality === 'high') return Math.min(dpr, isDedicated ? 1.5 : 1.25);
    return Math.min(dpr, isDedicated ? 2.0 : 1.75);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    const prevQuality = this.graphicsQuality;
    this.graphicsQuality = quality;
    const isPerf = quality === 'performance';
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const pr = this.getTargetPixelRatio(quality);
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.01) {
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(width, height);
    }

    const desiredShadowEnabled = !isPerf;
    const desiredShadowType =
      quality === 'medium' || isPerf ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    const shadowModeChanged =
      this.renderer.shadowMap.enabled !== desiredShadowEnabled ||
      this.renderer.shadowMap.type !== desiredShadowType;
    this.renderer.shadowMap.enabled = desiredShadowEnabled;
    this.renderer.shadowMap.type = desiredShadowType;
    if (shadowModeChanged) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    setMaxTextureAnisotropy(this.getTargetAnisotropy(quality));

    this.postProcessing.setQuality(quality, this.gpuInfo.tier);
    this.postProcessing.setSize(width, height, pr);
    this.court.setQuality(quality, this.gpuInfo.tier);
    this.environment.setShadowQuality(quality, this.gpuInfo.tier, this.gpuInfo.maxTextureSize);
    this.particles.setEnabled(true);
    this.particles.setQuality(quality);
    this.ballRenderer.setQuality(quality);

    if (isPerf) {
      this.sprintWindLines.visible = false;
      this.sprintWindMat.opacity = 0;
    }

    if ((prevQuality === 'performance') !== isPerf) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = obj.material;
          if (Array.isArray(mat)) {
            for (const m of mat) m.needsUpdate = true;
          } else if (mat) {
            mat.needsUpdate = true;
          }
        }
      });
    }
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.lightingPreset = preset;
    this.environment.setPreset(preset);
    this.court.setLightingPreset(preset, this.environment.sunDirection);
    this.particles.setLightingPreset(preset);
    this.postProcessing.setLightingPreset(preset);
    this.ballRenderer.setSunDirection(this.environment.sunDirection);
    this.fpRacket.setSunDirection(this.environment.sunDirection);
    for (const mesh of this.playerMeshes.values()) {
      mesh.setSunDirection(this.environment.sunDirection);
    }
    this.sprintWindMat.color.set(
      preset === 'morning'
        ? '#e0f2fe'
        : preset === 'night'
          ? '#93c5fd'
          : preset === 'rain'
            ? '#bae6fd'
            : preset === 'snow'
              ? '#f1f5f9'
              : '#ffe8bd',
    );
  }

  /** Cambia la cancha temática (Clásica, Pelotari, Alba, Kai, Bruno) reconstruyendo el recinto. */
  public setCourtTheme(theme: CourtTheme): void {
    if (theme === this.courtTheme) return;
    this.courtTheme = theme;
    this.court.dispose();
    this.court = buildFrontenisCourt(this.scene, this.environment.sunDirection, theme);
    this.frontisServeZoneMesh = this.court.frontisServeZoneMesh;
    this.setGraphicsQuality(this.graphicsQuality);
    this.setLightingPreset(this.lightingPreset);
    this.postProcessing.invalidateGtaoCache();
  }

  public triggerCameraShake(strength: number, duration: number): void {
    const s = clamp(strength, 0.05, 1.25);
    const d = clamp(duration, 0.06, 0.65);
    const currentRemaining =
      this.shakeDuration > 0 && this.shakeTimer > 0
        ? this.shakeStrength * (this.shakeTimer / this.shakeDuration)
        : 0;
    if (s >= currentRemaining) {
      this.shakeStrength = s;
      this.shakeDuration = d;
      this.shakeTimer = d;
      this.shakePhase = Math.random() * Math.PI * 2;
    } else {
      this.shakeTimer = Math.max(this.shakeTimer, d * 0.75);
    }
  }

  private sampleCameraShake(dt: number, scale: number): { x: number; y: number; roll: number } {
    if (this.shakeTimer <= 0 || this.shakeDuration <= 0 || this.shakeStrength <= 0) {
      return { x: 0, y: 0, roll: 0 };
    }
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const ratio = clamp(this.shakeTimer / this.shakeDuration, 0, 1);
    const env = ratio * ratio; // caída rápida y contundente
    const amp = this.shakeStrength * env * scale;
    const t = performance.now() * 0.055 + this.shakePhase;
    return {
      x: (Math.sin(t * 1.73) * 0.68 + Math.cos(t * 2.91) * 0.32) * amp,
      y: (Math.cos(t * 2.17) * 0.72 + Math.sin(t * 3.43) * 0.28) * amp * 0.88,
      roll: Math.sin(t * 1.95) * this.shakeStrength * env * 0.022,
    };
  }

  public onGameEvent(ev: SfxEvent | SfxKind): void {
    const kind = typeof ev === 'string' ? ev : ev.kind;
    const intensity = typeof ev === 'string' ? 0.72 : (ev.intensity ?? 0.72);
    const power = typeof ev === 'string' ? intensity : (ev.power ?? intensity);
    const speedKmh = typeof ev === 'string' ? 0 : (ev.speedKmh ?? 0);
    const x = typeof ev === 'string' || ev.x === undefined ? this.lastBallPos.x : ev.x;
    const y = typeof ev === 'string' || ev.y === undefined ? this.lastBallPos.y : ev.y;
    const z = typeof ev === 'string' || ev.z === undefined ? this.lastBallPos.z : ev.z;

    switch (kind) {
      case 'wall_frontis':
        this.particles.emitWallImpact(x, y, 0.06, this.impactNormalFrontis, intensity, false);
        if (intensity >= 0.48 || speedKmh >= 105) {
          const wallStrength = clamp((intensity - 0.35) * 0.95, 0.22, 0.72);
          this.triggerCameraShake(wallStrength, 0.16 + intensity * 0.14);
          this.impactBlurKick = Math.max(this.impactBlurKick, wallStrength * 0.55);
        }
        break;
      case 'wall_side':
        this.particles.emitWallImpact(0.06, y, z, this.impactNormalSide, intensity, false);
        if (intensity >= 0.62) {
          this.triggerCameraShake(clamp((intensity - 0.45) * 0.7, 0.16, 0.42), 0.14);
        }
        break;
      case 'wall_back':
        this.particles.emitWallImpact(x, y, COURT_LENGTH - 0.06, this.impactNormalBack, intensity, false);
        if (intensity >= 0.58) {
          this.triggerCameraShake(clamp((intensity - 0.42) * 0.8, 0.18, 0.5), 0.16);
        }
        break;
      case 'chapa':
        this.particles.emitWallImpact(x, Math.min(1.0, Math.max(0.12, y)), 0.08, this.impactNormalFrontis, 1.0, true);
        this.impactBlurKick = Math.max(this.impactBlurKick, 0.7);
        this.triggerCameraShake(0.62 + intensity * 0.2, 0.28);
        this.court.triggerCrowdReaction('chapa', Math.max(0.8, intensity), z);
        break;
      case 'pasa':
        this.court.triggerCrowdReaction('pasa', 0.8, z);
        break;
      case 'point_win':
        this.court.triggerCrowdReaction('cheer', 1.0, z);
        break;
      case 'point_lose':
        this.court.triggerCrowdReaction('groan', 1.0, z);
        break;
      case 'match_over':
        this.court.triggerCrowdReaction('ovation', 1.15, z);
        break;
      case 'bounce':
        this.particles.emitFloorBounce(x, z, intensity);
        break;
      case 'jump_takeoff':
        this.particles.emitJumpDust(x, z, false);
        break;
      case 'jump_land':
        this.particles.emitJumpDust(x, z, true);
        this.triggerCameraShake(0.24 * intensity, 0.14);
        break;
      case 'dive_start':
        this.particles.emitJumpDust(x, z, true);
        this.triggerCameraShake(0.28 * intensity, 0.18);
        break;
      case 'dive_save':
        this.particles.emitRacketHit(x, Math.max(0.18, y), z, 'malo', false);
        this.particles.emitJumpDust(x, z, true);
        this.triggerCameraShake(0.32, 0.16);
        this.court.triggerCrowdReaction('save', Math.max(0.85, intensity), z);
        break;
      case 'jump_smash':
        this.particles.emitRacketHit(x, y, z, 'remate', false);
        this.impactBlurKick = 1.0;
        this.triggerCameraShake(1.12, 0.44);
        this.releaseFovKick = Math.max(this.releaseFovKick, 6.2);
        this.lastEventShakeAt = performance.now();
        this.court.triggerCrowdReaction('jump_smash', 1.1, z);
        break;
      case 'hit_smash':
        this.particles.emitRacketHit(x, y, z, 'remate', false);
        this.impactBlurKick = 1.0;
        this.triggerCameraShake(0.92, 0.36);
        this.releaseFovKick = Math.max(this.releaseFovKick, 4.8);
        this.lastEventShakeAt = performance.now();
        this.court.triggerCrowdReaction('smash', Math.max(0.9, intensity), z);
        break;
      case 'hit_perfect':
        this.particles.emitRacketHit(x, y, z, 'perfecto', false);
        this.impactBlurKick = Math.max(this.impactBlurKick, 0.62);
        this.triggerCameraShake(0.5 + intensity * 0.28, 0.24);
        this.releaseFovKick = Math.max(this.releaseFovKick, 3.0);
        this.lastEventShakeAt = performance.now();
        this.court.triggerCrowdReaction('hard_hit', Math.max(0.75, intensity), z);
        break;
      case 'hit_effect':
      case 'hit_rasante':
      case 'hit_alta':
        this.particles.emitRacketHit(x, y, z, 'bueno', kind === 'hit_effect');
        // Todos los usuarios sienten vibración de cámara cuando el golpe es fuerte
        if (intensity >= 0.5 || power >= 0.68 || speedKmh >= 140) {
          const hitStrength = clamp((Math.max(intensity, power * 0.85) - 0.34) * 0.92, 0.22, 0.68);
          this.triggerCameraShake(hitStrength, 0.14 + intensity * 0.14);
          this.releaseFovKick = Math.max(this.releaseFovKick, 1.4 + hitStrength * 2.2);
          this.lastEventShakeAt = performance.now();
        }
        if (intensity >= 0.72 || speedKmh >= 150 || power >= 0.86) {
          this.court.triggerCrowdReaction('hard_hit', clamp(Math.max(intensity, speedKmh / 195), 0.5, 0.95), z);
        }
        break;
      default:
        break;
    }
  }

  public setAssistsEnabled(enabled: boolean): void {
    this.assistsEnabled = enabled;
    if (!enabled) {
      this.hideOffscreenBallIndicator();
    }
  }

  public setOffscreenBallCallback(cb: ((state: OffscreenBallState) => void) | null): void {
    this.offscreenBallCallback = cb;
    if (cb) {
      cb(this.offscreenBallState);
    }
  }

  private hideOffscreenBallIndicator(): void {
    if (!this.offscreenBallState.visible) return;
    this.offscreenBallState.visible = false;
    this.offscreenBallCallback?.(this.offscreenBallState);
  }

  private updateOffscreenBallIndicator(
    state: MatchState,
    localPlayer: MatchState['players'][number] | undefined,
    localPlayerId: string | null,
    isFP: boolean,
  ): void {
    if (!this.offscreenBallCallback) return;
    if (
      !this.assistsEnabled ||
      (state.phase !== 'rally' && state.phase !== 'serve_ready')
    ) {
      this.hideOffscreenBallIndicator();
      return;
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const ball = state.ball;

    this.tmpVecA.set(ball.x, ball.y, ball.z);
    const distanceM = localPlayer
      ? Math.hypot(
          ball.x - localPlayer.x,
          ball.y - ((localPlayer.y ?? 0) + 1.0),
          ball.z - localPlayer.z,
        )
      : this.camera.position.distanceTo(this.tmpVecA);

    // Transformar pelota al espacio local de cámara (+X derecha, +Y arriba, -Z al frente)
    this.tmpVecA.applyMatrix4(this.camera.matrixWorldInverse);
    const vx = this.tmpVecA.x;
    const vy = this.tmpVecA.y;
    const vz = this.tmpVecA.z;

    const halfFovRad = (this.camera.fov * Math.PI) / 360;
    const tanHalfY = Math.max(1e-4, Math.tan(halfFovRad));
    const tanHalfX = Math.max(1e-4, tanHalfY * this.camera.aspect);

    const inFront = vz < -this.camera.near;
    if (inFront && vz >= -this.camera.far) {
      const ndcX = vx / (-vz * tanHalfX);
      const ndcY = vy / (-vz * tanHalfY);
      if (Math.abs(ndcX) <= 0.96 && Math.abs(ndcY) <= 0.96) {
        this.hideOffscreenBallIndicator();
        return;
      }
    }

    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const safeDepth = Math.max(-vz, 0.12);
    const frontX = (vx / (safeDepth * tanHalfX)) * halfW;
    const frontY = (-vy / (safeDepth * tanHalfY)) * halfH;

    let dx: number;
    let dy: number;
    if (vz < -0.12) {
      dx = frontX;
      dy = frontY;
    } else {
      // Transición continua hacia el semicírculo inferior al pasar detrás de la cámara
      const behindBlend = clamp((vz + 0.12) / 1.32, 0, 1);
      const sideX = (vx / tanHalfX) * halfW;
      const rawY = (-vy / tanHalfY) * halfH;
      const backDownY = Math.max(Math.abs(rawY) * 0.45, Math.abs(vz) * halfH * 0.55);
      dx = frontX + (sideX - frontX) * behindBlend;
      dy = frontY + (backDownY - frontY) * behindBlend;
    }

    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      dx = 0;
      dy = 1;
    } else {
      dx /= len;
      dy /= len;
    }

    const isMyServe =
      state.phase === 'serve_ready' &&
      localPlayerId !== null &&
      state.serverPlayerId === localPlayerId;
    const isMyTurn =
      isMyServe ||
      (state.phase === 'rally' &&
        localPlayer !== undefined &&
        state.activeTeam === localPlayer.team);

    const out = this.offscreenBallState;
    out.visible = true;
    out.dirX = dx;
    out.dirY = dy;
    out.behindCamera = vz >= 0;
    out.distanceM = distanceM;
    out.isMyTurn = isMyTurn;
    out.isFirstPerson = isFP;
    out.viewportWidth = width;
    out.viewportHeight = height;
    this.offscreenBallCallback(out);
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
    const pr = this.getTargetPixelRatio(this.graphicsQuality);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height);
    this.postProcessing.setSize(width, height, pr);
  }

  public setTutorialTarget(pos: { x: number; z: number } | null): void {
    this.ballRenderer.setTutorialTarget(pos);
  }

  public resetBallTrail(): void {
    this.ballRenderer.resetTrail();
    this.lastReplayCamAngle = null;
    this.replayOrbitClock = 0;
  }

  public clearPlayerMeshes(): void {
    for (const mesh of this.playerMeshes.values()) {
      this.scene.remove(mesh.root);
      mesh.dispose();
    }
    this.playerMeshes.clear();
    this.footstepTimers.clear();
    this.dupSignature = '';
    this.dupOutlineById.clear();
    this.dupMutedIds.clear();
    this.postProcessing.invalidateGtaoCache();
  }

  public projectScreenToCourtAim(
    ndcX: number,
    ndcY: number,
    playerZ = 18.0,
    allowLeftWall = true,
    allowFreeAim = false,
    playerPos?: { x: number; y: number; z: number },
  ): {
    aimX: number;
    aimY: number;
    aimWall: AimWall;
    aimWallZ: number;
    aimDirX?: number;
    aimDirY?: number;
    aimDirZ?: number;
  } | null {
    this.camera.updateMatrixWorld();
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);

    const origin = this.raycaster.ray.origin;
    const dir = this.raycaster.ray.direction;

    let bestDist = Infinity;
    let best: {
      aimX: number;
      aimY: number;
      aimWall: AimWall;
      aimWallZ: number;
      aimDirX?: number;
      aimDirY?: number;
      aimDirZ?: number;
    } | null = null;

    if (allowLeftWall && dir.x < -0.015) {
      const hitL = this.raycaster.ray.intersectPlane(this.leftWallPlane, this.leftWallHit);
      const maxWallZ = Math.min(COURT_LENGTH - 1.2, Math.max(1.8, playerZ - 0.55));
      const minY = allowFreeAim ? FRONTIS_AIM_MIN_Y : 0.4;
      const maxY = allowFreeAim ? FRONTIS_AIM_MAX_Y : 10.6;
      if (hitL && hitL.z >= 0.25 && hitL.z <= maxWallZ && hitL.y >= minY && hitL.y <= maxY) {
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

    if (dir.z < -0.015) {
      const hitF = this.raycaster.ray.intersectPlane(this.frontisPlane, this.frontisHit);
      const minX = allowFreeAim ? 0.05 : -0.1;
      const maxX = allowFreeAim ? COURT_WIDTH - 0.05 : COURT_WIDTH + 0.8;
      const minY = allowFreeAim ? FRONTIS_AIM_MIN_Y : 0.2;
      const maxY = allowFreeAim ? FRONTIS_AIM_MAX_Y : 11.2;
      if (hitF && hitF.x >= minX && hitF.x <= maxX && hitF.y >= minY && hitF.y <= maxY) {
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

    if (allowFreeAim) {
      let fx = dir.x;
      let fy = dir.y;
      let fz = dir.z;

      if (this.cameraMode !== 'first-person') {
        const refX = playerPos?.x ?? 5.0;
        const refY = Math.max(1.0, (playerPos?.y ?? 0) + 1.25);
        const refZ = playerPos?.z ?? playerZ;
        this.freeRefPos.set(refX, refY, refZ);

        let bestFreeDist = Infinity;
        let foundFreeHit = false;
        const considerPlane = (
          plane: THREE.Plane,
          inBounds: (p: THREE.Vector3) => boolean,
        ) => {
          const hit = this.raycaster.ray.intersectPlane(plane, this.freePlaneHit);
          if (!hit || !inBounds(hit)) return;
          const d = origin.distanceTo(hit);
          if (d < 0.5 || d >= bestFreeDist) return;
          this.freeToHit.subVectors(hit, this.freeRefPos);
          if (this.freeToHit.dot(dir) > 0.25) {
            bestFreeDist = d;
            this.freeBestHit.copy(hit);
            foundFreeHit = true;
          }
        };

        if (dir.z < -0.015) {
          considerPlane(
            this.frontisPlane,
            (p) => p.x >= -6 && p.x <= 22 && p.y >= 0 && p.y <= 14,
          );
        }
        if (dir.x < -0.015) {
          considerPlane(
            this.leftWallPlane,
            (p) => p.z >= 0 && p.z <= COURT_LENGTH && p.y >= 0 && p.y <= 14,
          );
        }
        if (dir.z > 0.015) {
          considerPlane(
            this.backWallPlane,
            (p) => p.x >= -6 && p.x <= 22 && p.y >= 0 && p.y <= 14,
          );
        }
        if (dir.y < -0.015) {
          considerPlane(
            this.floorPlane,
            (p) => p.x >= -6 && p.x <= 28 && p.z >= -4 && p.z <= COURT_LENGTH + 4,
          );
        }

        if (foundFreeHit) {
          this.freeToHit.subVectors(this.freeBestHit, this.freeRefPos);
          const len = this.freeToHit.length();
          if (len > 1e-4) {
            fx = this.freeToHit.x / len;
            fy = this.freeToHit.y / len;
            fz = this.freeToHit.z / len;
          }
        }
      }

      const normLen = Math.hypot(fx, fy, fz) || 1;
      fx /= normLen;
      fy /= normLen;
      fz /= normLen;

      return {
        aimX: clamp(fx, -1, 1),
        aimY: clamp(fy * 1.4, -1, 1),
        aimWall: 'free',
        aimWallZ: 0,
        aimDirX: fx,
        aimDirY: fy,
        aimDirZ: fz,
      };
    }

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
    allowFreeAim = false,
    playerPos?: { x: number; y: number; z: number },
  ): {
    aimX: number;
    aimY: number;
    aimWall: AimWall;
    aimWallZ: number;
    aimDirX?: number;
    aimDirY?: number;
    aimDirZ?: number;
  } | null {
    return this.projectScreenToCourtAim(0, 0, playerZ, allowLeftWall, allowFreeAim, playerPos);
  }

  private renderWithPostProcessing(dt: number, sprintBlur: number): void {
    if (this.contextLost || this.disposed) return;
    this.elapsedTime += dt;
    this.environment.update(dt);
    this.court.setRearWallCameraZ(this.camera.position.z);
    this.court.update(dt, this.elapsedTime);
    this.particles.update(dt, this.elapsedTime);

    let camVelX = 0;
    let camVelY = 0;
    if (this.hasPrevCamQuat && dt > 0.0001) {
      this.deltaQuat.copy(this.prevCamQuat).invert().multiply(this.camera.quaternion);
      this.deltaEuler.setFromQuaternion(this.deltaQuat, 'YXZ');
      camVelX = clamp(-this.deltaEuler.y * 0.25, -0.04, 0.04);
      camVelY = clamp(this.deltaEuler.x * 0.25, -0.04, 0.04);
    }
    this.prevCamQuat.copy(this.camera.quaternion);
    this.hasPrevCamQuat = true;

    this.postProcessing.updateUniforms({
      sprintBlur,
      cameraVelX: camVelX,
      cameraVelY: camVelY,
      impactKick: this.impactBlurKick,
      time: this.elapsedTime,
    });
    this.postProcessing.render();
  }

  private disposeShowcaseRig(): void {
    if (!this.showcaseRig) return;
    this.showcaseGroup.remove(this.showcaseRig.root);
    this.showcaseRig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.showcaseRig = null;
    this.showcaseCharId = null;
    this.showcaseRacketId = null;
  }

  public renderShowcase(
    dt: number,
    options: {
      characterId: CharacterId;
      racketId: RacketId;
      focus: 'character' | 'racket' | 'court';
      userYaw: number;
    },
  ): void {
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.frontisServeZoneMesh.visible = false;
    this.ballRenderer.group.visible = false;
    this.hideOffscreenBallIndicator();
    this.impactBlurKick = 0;

    // Ocultar meshes de partido si quedaron de una sesión anterior
    for (const mesh of this.playerMeshes.values()) {
      mesh.root.visible = false;
    }

    if (
      !this.showcaseRig ||
      this.showcaseCharId !== options.characterId ||
      this.showcaseRacketId !== options.racketId
    ) {
      this.disposeShowcaseRig();
      this.showcaseRig = createCharacterRig(options.characterId, options.racketId);
      this.showcaseCharId = options.characterId;
      this.showcaseRacketId = options.racketId;
      this.showcaseGroup.add(this.showcaseRig.root);
      this.postProcessing.invalidateGtaoCache();
      if (this.showcaseRingMat) {
        const charDef = getCharacterDef(options.characterId);
        this.showcaseRingMat.color.set(charDef.accentColor);
      }
    }

    this.showcaseGroup.visible = true;
    this.showcaseClock += dt;

    // Animación standby fluida + rotación interactiva
    const animPhase = (this.showcaseClock * 0.45) % 1;
    const sampled = samplePoseForAction('standby', animPhase);
    applyRigPose(this.showcaseRig, sampled.pose, Math.min(1, dt * 10));
    this.showcaseRig.face.setExpression(sampled.expr);
    updatePonytail(this.showcaseRig, 'standby', animPhase);

    const idleSway = options.focus === 'court' ? 0 : Math.sin(this.showcaseClock * 0.45) * 0.14;
    const baseYaw = options.focus === 'racket' ? -0.92 : 0.22;
    this.showcaseRig.root.rotation.y = baseYaw + idleSway + options.userYaw;

    if (this.showcaseRingMat) {
      this.showcaseRingMat.opacity = 0.65 + Math.sin(this.showcaseClock * 2.6) * 0.18;
    }

    // Encuadre de cámara dinámico por pestaña y relación de aspecto (retrato/móvil vs escritorio)
    const px = this.showcaseGroup.position.x;
    const pz = this.showcaseGroup.position.z;
    const aspect = this.camera.aspect || 1;
    // En pantallas verticales (aspect < 0.95), alejamos la cámara para compensar el FOV horizontal estrecho
    // y bajamos ligeramente el punto de mira para situar al personaje arriba de la bandeja inferior.
    const portraitFactor = aspect < 0.95 ? clamp((0.95 - aspect) / 0.52, 0, 1.15) : 0;
    let targetFov = 42;
    const desiredPos = this.tmpVecA;
    const desiredLook = this.tmpVecB;

    if (options.focus === 'racket') {
      targetFov = 38 + portraitFactor * 8;
      desiredPos.set(
        px + 0.85 + portraitFactor * 0.35,
        1.18 + portraitFactor * 0.18,
        pz + 3.05 + portraitFactor * 1.95,
      );
      desiredLook.set(
        px + 0.16,
        0.96 - portraitFactor * 0.34,
        pz + 0.04,
      );
    } else if (options.focus === 'court') {
      targetFov = 52 + portraitFactor * 10;
      this.orbitAngle += dt * 0.12;
      desiredPos.set(
        6.9 + Math.sin(this.orbitAngle) * 2.4,
        6.4 + Math.cos(this.orbitAngle * 0.7) * 0.5 + portraitFactor * 1.2,
        26.5 + Math.cos(this.orbitAngle) * 1.4 + portraitFactor * 4.2,
      );
      desiredLook.set(4.5, 2.3 - portraitFactor * 1.1, 5.5);
    } else {
      targetFov = 40 + portraitFactor * 8;
      desiredPos.set(
        px + 0.65 - portraitFactor * 0.25,
        1.32 + portraitFactor * 0.12,
        pz + 3.65 + portraitFactor * 2.15,
      );
      desiredLook.set(px, 0.92 - portraitFactor * 0.36, pz);
    }

    if (!this.showcaseCamReady) {
      this.showcaseCamPos.copy(desiredPos);
      this.showcaseCamLook.copy(desiredLook);
      this.camera.fov = targetFov;
      this.camera.near = 0.15;
      this.camera.updateProjectionMatrix();
      this.showcaseCamReady = true;
    } else {
      const k = Math.min(1, dt * 6.5);
      this.showcaseCamPos.lerp(desiredPos, k);
      this.showcaseCamLook.lerp(desiredLook, k);
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov += (targetFov - this.camera.fov) * k;
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.position.copy(this.showcaseCamPos);
    this.camera.lookAt(this.showcaseCamLook);
    soundEngine.setCrowdTension(0, false);
    this.court.setCrowdBallFocus(px, 1.4, pz, 0);
    this.renderWithPostProcessing(dt, 0);
  }

  public renderIdleBackground(dt: number): void {
    this.showcaseGroup.visible = false;
    this.showcaseCamReady = false;
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.impactBlurKick = 0;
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
    this.hideOffscreenBallIndicator();
    soundEngine.setCrowdTension(0, false);
    this.court.setCrowdBallFocus(5, 2, 18, 0);
    this.renderWithPostProcessing(dt, 0);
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
    localAssistHint?: PositioningAssistVisual | null,
  ): void {
    this.showcaseGroup.visible = false;
    this.showcaseCamReady = false;
    this.ballRenderer.group.visible = true;
    this.lastBallPos.set(state.ball.x, state.ball.y, state.ball.z);
    const inActiveRally = state.phase === 'rally' || state.phase === 'serve_ready';
    this.court.setCrowdBallFocus(
      state.ball.x,
      state.ball.y,
      state.ball.z,
      inActiveRally ? state.rallyCount : 0,
    );
    soundEngine.setCrowdTension(state.rallyCount, state.phase !== 'match_over');

    const isFP = this.cameraMode === 'first-person';

    // Sincronizar personajes + partículas de pisadas al correr (reutiliza ensurePlayerMeshes con caché)
    this.ensurePlayerMeshes(state, localPlayerId);

    for (const p of state.players) {
      const isLocal = p.id === localPlayerId;
      const mesh = this.playerMeshes.get(p.id);
      if (!mesh) continue;
      if (p.inactive) {
        mesh.root.visible = false;
        continue;
      }
      mesh.root.visible = true;
      mesh.setFirstPersonHidden(isFP && isLocal);
      const playerReadySide =
        state.phase === 'rally' &&
        state.activeTeam === p.team &&
        state.ball.hitFrontis
          ? getRequiredSwingSide(
              state.ball.x,
              p.x,
              undefined,
              p.facingX,
              p.facingZ,
              state.ball.z,
              p.z,
            )
          : 'either';
      mesh.sync(p, dt, playerReadySide, state.ball, isLocal ? localAssistHint : null);

      // Polvo sutil en pies al correr, hacer sprint o deslizarse en plancha
      if (this.graphicsQuality !== 'performance') {
        const speed = Math.hypot(p.vx, p.vz);
        if (p.isDiving || (!p.isJumping && (speed > 4.2 || p.sprinting))) {
          const nextT = (this.footstepTimers.get(p.id) ?? 0) - dt;
          if (nextT <= 0) {
            this.particles.emitFootstepDust(p.x, p.z, p.vx, p.vz, p.sprinting || p.isDiving);
            this.footstepTimers.set(p.id, p.isDiving ? 0.045 : p.sprinting ? 0.08 : 0.16);
          } else {
            this.footstepTimers.set(p.id, nextT);
          }
        }
      }
    }

    // Resaltar zona válida de saque (Cuadro 3 -> Cuadro 5) durante serve_ready
    const isServePhase = state.phase === 'serve_ready' || state.phase === 'pasa_notice';
    this.frontisServeZoneMesh.visible = isServePhase && this.assistsEnabled;
    if (isServePhase && this.assistsEnabled) {
      const zLen =
        state.config.ruleSet === 'olimpico' ? CUADRO_5_Z - CUADRO_3_Z : 19.5 - CUADRO_3_Z;
      this.frontisServeZoneMesh.scale.set(1, zLen / (CUADRO_5_Z - CUADRO_3_Z), 1);
      this.frontisServeZoneMesh.position.z = CUADRO_3_Z + zLen / 2;
      const mat = this.frontisServeZoneMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.09 + Math.sin(performance.now() * 0.006) * 0.04;
    }

    const localPlayer = state.players.find((p) => p.id === localPlayerId) ?? state.players[0];
    const showReticle =
      this.assistsEnabled &&
      ((state.phase === 'serve_ready' && state.serverPlayerId === localPlayer?.id) ||
        (state.phase === 'rally' && state.activeTeam === localPlayer?.team));

    const localEffectSide: SwingSide = localPlayer
      ? state.phase === 'serve_ready'
        ? localPlayer.swingSide
        : getPreferredSwingSide(
            state.ball.x,
            localPlayer.x,
            localPlayer.facingX,
            localPlayer.facingZ,
            state.ball.z,
            localPlayer.z,
          )
      : 'forehand';

    this.ballRenderer.sync(
      state.ball,
      state.phase === 'rally' && this.assistsEnabled ? state.predictedBounce : null,
      localAimX,
      localAimY,
      localEffect,
      showReticle,
      dt,
      state.phase === 'serve_ready' && localAimWall !== 'free' ? 'frontis' : localAimWall,
      localAimWallZ,
      localPlayer ? { x: localPlayer.x, z: localPlayer.z } : undefined,
      state.config.ballType,
      localEffectSide,
    );

    if (state.ball.lastShotId !== this.lastShakeShotId) {
      this.lastShakeShotId = state.ball.lastShotId;
      // Fallback por si el snapshot llega antes o sin evento onGameEvent
      const recentlyShook = performance.now() - this.lastEventShakeAt < 220;
      if (!recentlyShook) {
        if (state.ball.lastShotQuality === 'remate') {
          this.triggerCameraShake(0.95, 0.38);
          this.releaseFovKick = Math.max(this.releaseFovKick, 4.8);
          this.impactBlurKick = 1.0;
        } else if (state.ball.lastShotQuality === 'perfecto') {
          this.triggerCameraShake(0.56, 0.24);
          this.releaseFovKick = Math.max(this.releaseFovKick, 2.8);
          this.impactBlurKick = Math.max(this.impactBlurKick, 0.54);
        } else if (state.lastShotSpeedKmh >= 145) {
          this.triggerCameraShake(clamp((state.lastShotSpeedKmh - 120) / 140, 0.24, 0.62), 0.2);
          this.releaseFovKick = Math.max(this.releaseFovKick, 2.0);
        } else if (state.ball.lastHitterId === localPlayerId) {
          this.releaseFovKick = Math.max(this.releaseFovKick, 1.4);
        }
      }
    }
    if (this.releaseFovKick > 0) {
      this.releaseFovKick = Math.max(0, this.releaseFovKick - dt * 16);
    }
    if (this.impactBlurKick > 0) {
      this.impactBlurKick = Math.max(0, this.impactBlurKick - dt * 3.8);
    }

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

    // Estelas 3D de viento durante sprint
    if (this.graphicsQuality !== 'performance' && this.sprintCameraBlend > 0.04) {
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
      const speed = Math.hypot(localPlayer.vx, localPlayer.vz);
      if (!localPlayer.isJumping && speed > 0.35) {
        this.fpBobPhase += dt * (6.2 + speed * (localPlayer.sprinting ? 1.15 : 0.9));
      }
      const bobY =
        !localPlayer.isJumping && speed > 0.35
          ? Math.sin(this.fpBobPhase * 2) * (localPlayer.sprinting ? 0.036 : 0.025)
          : 0;
      const chargeCrouchY = -0.075 * this.chargeFocusBlend;
      const recoveryRatio =
        localPlayer.landingRecoveryTimer > 0 && localPlayer.landingRecoveryDuration > 0
          ? clamp(localPlayer.landingRecoveryTimer / localPlayer.landingRecoveryDuration, 0, 1)
          : 0;
      const recoveryCrouchY = -0.22 * Math.sin(recoveryRatio * Math.PI * 0.85);
      const diveRecoveryRatio =
        localPlayer.diveRecoveryTimer > 0 && localPlayer.diveRecoveryDuration > 0
          ? clamp(localPlayer.diveRecoveryTimer / localPlayer.diveRecoveryDuration, 0, 1)
          : 0;
      const diveProgress =
        localPlayer.isDiving && localPlayer.diveDuration > 0
          ? clamp(1 - localPlayer.diveTimer / localPlayer.diveDuration, 0, 1)
          : 0;
      const diveDropY = localPlayer.isDiving
        ? -0.92 * Math.min(1, diveProgress * 3.8)
        : diveRecoveryRatio > 0
          ? -0.82 * diveRecoveryRatio * diveRecoveryRatio
          : 0;
      const jumpY = localPlayer.y ?? 0;
      const shake = this.sampleCameraShake(dt, 0.16);

      const expectedReadySide =
        state.phase === 'rally' &&
        state.activeTeam === localPlayer.team &&
        state.ball.hitFrontis
          ? getRequiredSwingSide(
              state.ball.x,
              localPlayer.x,
              undefined,
              localPlayer.facingX,
              localPlayer.facingZ,
              state.ball.z,
              localPlayer.z,
            )
          : 'either';

      // Counter-Rotation + Additive Lean sutiles en cámara 1P para sentir el giro de hombros en Revés vs Derecha
      let targetFpRoll = clamp(-localPlayer.vx * 0.0024, -0.026, 0.026);
      let targetFpSideX = 0;
      if (localPlayer.swingTimer > 0) {
        const p = clamp(1 - localPlayer.swingTimer / SWING_ANIM_DURATION, 0, 1);
        const isBack = localPlayer.swingSide === 'backhand';
        // En Revés: hombro se gira a la izquierda en el armado (roll +izq) y desenrosca de izquierda -> derecha al golpear
        const coil = p < 0.28 ? Math.sin((p / 0.28) * Math.PI * 0.5) : 0;
        const whip = p >= 0.24 ? Math.sin(clamp((p - 0.24) / 0.76, 0, 1) * Math.PI) : 0;
        if (isBack) {
          targetFpRoll += coil * 0.036 - whip * 0.048;
          targetFpSideX = -0.055 * coil + 0.038 * whip;
        } else {
          targetFpRoll += -coil * 0.024 + whip * 0.034;
          targetFpSideX = 0.04 * coil - 0.028 * whip;
        }
      } else if (localPlayer.chargeActive || localPlayer.serveCharging) {
        const c = clamp(localPlayer.chargeLevel || 0.4, 0, 1);
        const isBack = localPlayer.swingSide === 'backhand';
        targetFpRoll += isBack ? 0.034 * c : -0.024 * c;
        targetFpSideX = isBack ? -0.058 * c : 0.042 * c;
      } else if (expectedReadySide === 'backhand') {
        targetFpRoll += 0.016;
        targetFpSideX = -0.032;
      }

      this.fpRollBlend += (targetFpRoll - this.fpRollBlend) * Math.min(1, dt * 14);
      this.fpSideOffsetBlend += (targetFpSideX - this.fpSideOffsetBlend) * Math.min(1, dt * 12);

      this.camTargetPos.set(
        localPlayer.x + this.fpSideOffsetBlend + shake.x,
        Math.max(
          0.42,
          PLAYER_EYE_HEIGHT + jumpY + bobY + chargeCrouchY + recoveryCrouchY + diveDropY + shake.y,
        ),
        localPlayer.z - 0.04 - this.chargeFocusBlend * 0.08,
      );
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 24));

      this.fpEuler.set(cameraLook.pitch, cameraLook.yaw, shake.roll + this.fpRollBlend, 'YXZ');
      this.fpQuat.setFromEuler(this.fpEuler);
      this.camera.quaternion.slerp(this.fpQuat, Math.min(1, dt * 26));
      soundEngine.setListenerPosition(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
      );

      this.fpRacket.setVisible(true);
      this.fpRacket.sync(localPlayer, localEffect, dt, expectedReadySide);
    } else {
      this.fpRacket.setVisible(false);

      const shake = this.sampleCameraShake(dt, 0.34);
      const shakeX = shake.x;
      const shakeY = shake.y;

      const orbitYaw = cameraLook.yaw;
      const baseZoom = clamp(cameraLook.zoom ?? 10.5, 6.8, 16.0);
      const orbitZoom = clamp(
        baseZoom - this.chargeFocusBlend * 3.1 + this.sprintCameraBlend * 0.85,
        4.6,
        16.8,
      );
      const isFreeOrbited =
        Math.abs(orbitYaw) > 0.04 || Math.abs(cameraLook.pitch - 0.06) > 0.03;

      if (localPlayer && isFreeOrbited) {
        const sinY = Math.sin(orbitYaw);
        const cosY = Math.cos(orbitYaw);
        const camHeight = clamp(4.6 - cameraLook.pitch * 3.8 - this.chargeFocusBlend * 0.8, 1.8, 10.5);
        const rawCamX = localPlayer.x + sinY * orbitZoom;
        const rawCamZ = localPlayer.z + cosY * orbitZoom;

        const clampedCamX = clamp(rawCamX, 0.9, 24.0);
        const clampedCamZ = Math.max(1.2, rawCamZ);

        this.camTargetPos.set(clampedCamX + shakeX, camHeight + shakeY, clampedCamZ);
        const lookAheadDist = 11.0;
        const lookX = localPlayer.x - sinY * lookAheadDist;
        const lookZ = localPlayer.z - cosY * lookAheadDist;
        const lookY = clamp(2.1 + cameraLook.pitch * 5.0, 0.8, 7.5);
        this.camLookTarget.set(lookX, lookY, lookZ);
      } else {
        const wallFocusBlend = localAimWall === 'left_wall' ? 1 : 0;
        const zoomOffset = orbitZoom - 10.5;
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
          ? Math.max(14.5, localPlayer.z + orbitZoom)
          : 31.0;
        const playerJumpY = localPlayer?.y ?? 0;
        const focusY = localPlayer
          ? clamp(
              5.1 +
                Math.max(0, (localPlayer.z - 14) * 0.06) +
                zoomOffset * 0.18 -
                this.chargeFocusBlend * 0.95 +
                playerJumpY * 0.45,
              2.6,
              9.6,
            )
          : 5.8;

        this.camTargetPos.set(focusX + shakeX, focusY + shakeY, focusZ);
        const baseLookX = localPlayer ? localPlayer.x * 0.24 + state.ball.x * 0.16 + 2.4 : 4.8;
        const baseLookZ = 2.4;
        const wallLookX = 0.85;
        const wallLookZ = clamp(localAimWallZ * 0.65, 1.5, 18.0);
        this.camLookTarget.set(
          baseLookX + (wallLookX - baseLookX) * wallFocusBlend * 0.65,
          1.95 +
            Math.min(1.6, state.ball.y * 0.14) +
            wallFocusBlend * 0.35 -
            this.chargeFocusBlend * 0.2 +
            playerJumpY * 0.22,
          baseLookZ + (wallLookZ - baseLookZ) * wallFocusBlend * 0.7,
        );
      }

      const camLerp = Math.min(1, dt * (isFreeOrbited || this.chargeFocusBlend > 0.1 ? 11.5 : 6.8));
      this.camera.position.lerp(this.camTargetPos, camLerp);
      this.camera.lookAt(this.camLookTarget);
      if (Math.abs(shake.roll) > 0.0002) {
        this.camera.rotateZ(shake.roll * 0.85);
      }
      soundEngine.setListenerPosition(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
      );
    }

    this.lastReplayCamAngle = null;
    this.lastSpectatorCamAngle = null;
    this.renderWithPostProcessing(dt, this.sprintCameraBlend);
    this.updateOffscreenBallIndicator(state, localPlayer, localPlayerId, isFP);
  }

  /**
   * Renderiza el partido en vivo desde la perspectiva de un espectador en gradas
   * o desde cualquiera de las cámaras de transmisión / director automático.
   */
  public syncSpectatorAndRender(
    state: MatchState,
    requestedMode: SpectatorCameraMode,
    dt: number,
  ): Exclude<SpectatorCameraMode, 'auto'> {
    this.ballRenderer.group.visible = true;
    this.frontisServeZoneMesh.visible = state.phase === 'serve_ready';
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.sprintWindMat.opacity = 0;
    this.hideOffscreenBallIndicator();
    this.sprintCameraBlend = 0;
    this.chargeFocusBlend = 0;
    this.impactBlurKick = Math.max(0, this.impactBlurKick - dt * 3.5);
    this.lastBallPos.set(state.ball.x, state.ball.y, state.ball.z);
    this.replayOrbitClock += dt;

    this.ensurePlayerMeshes(state, null);

    for (const p of state.players) {
      const mesh = this.playerMeshes.get(p.id);
      if (!mesh) continue;
      if (p.inactive) {
        mesh.root.visible = false;
        continue;
      }
      mesh.root.visible = true;
      mesh.setFirstPersonHidden(false);
      mesh.sync(p, dt, 'either', state.ball);

      const speed = Math.hypot(p.vx, p.vz);
      if (!p.isJumping && (speed > 4.2 || p.sprinting)) {
        const nextT = (this.footstepTimers.get(p.id) ?? 0) - dt;
        if (nextT <= 0) {
          this.particles.emitFootstepDust(p.x, p.z, p.vx, p.vz, p.sprinting);
          this.footstepTimers.set(p.id, p.sprinting ? 0.08 : 0.16);
        } else {
          this.footstepTimers.set(p.id, nextT);
        }
      }
    }

    this.ballRenderer.sync(
      state.ball,
      null,
      0,
      0,
      false,
      false,
      dt,
      'frontis',
      0,
      undefined,
      state.config.ballType,
    );

    // Resolver ángulo activo (director automático o cámara fija elegida)
    let activeAngle: Exclude<SpectatorCameraMode, 'auto'>;
    if (requestedMode !== 'auto') {
      activeAngle = requestedMode;
      this.spectatorAutoClock = 0;
    } else {
      this.spectatorAutoClock += dt;
      const pointSum = state.scores.A + state.scores.B;
      const cycle: Array<Exclude<SpectatorCameraMode, 'auto'>> = [
        'stands',
        'tv',
        'behind',
        'frontis',
        'aerial',
      ];

      if (state.phase === 'serve_ready') {
        const servePref: Exclude<SpectatorCameraMode, 'auto'> =
          pointSum % 2 === 0 ? 'stands' : 'behind';
        if (this.spectatorAutoClock > 1.2 || this.lastSpectatorCamAngle === null) {
          this.spectatorAutoAngle = servePref;
          this.spectatorAutoClock = 0;
        }
      } else if (state.phase === 'rally') {
        const isNewSmash =
          state.ball.lastShotId !== this.lastSpectatorShotId &&
          state.ball.lastShotQuality === 'remate';
        if (isNewSmash) {
          this.lastSpectatorShotId = state.ball.lastShotId;
          if (this.spectatorAutoClock >= 2.2) {
            this.spectatorAutoAngle =
              this.spectatorAutoAngle === 'frontis' ? 'tv' : 'frontis';
            this.spectatorAutoClock = 0;
          }
        } else if (this.spectatorAutoClock >= 6.8) {
          const curIdx = cycle.indexOf(this.spectatorAutoAngle);
          this.spectatorAutoAngle = cycle[(curIdx + 1) % cycle.length];
          this.spectatorAutoClock = 0;
        }
      }
      activeAngle = this.spectatorAutoAngle;
    }

    const bx = state.ball.x;
    const by = state.ball.y;
    const bz = state.ball.z;
    const focusPlayer =
      (state.ball.lastHitterId
        ? state.players.find((p) => p.id === state.ball.lastHitterId)
        : undefined) ??
      state.players.find((p) => p.id === state.serverPlayerId) ??
      state.players[0];

    let targetFov = 48;
    switch (activeAngle) {
      case 'stands': {
        // Vista real desde las gradas derechas (detrás de la reja lateral) siguiendo la acción
        targetFov = 48;
        const camZ = clamp(bz * 0.34 + 12.2, 11.2, 25.5);
        this.camTargetPos.set(17.55, 3.25, camZ);
        this.camLookTarget.set(
          clamp(bx * 0.46 + 2.4, 2.0, 8.2),
          clamp(by * 0.48 + 1.15, 1.0, 4.3),
          clamp(bz * 0.68 + 1.6, 2.2, 26.8),
        );
        break;
      }
      case 'tv': {
        targetFov = 44;
        const camZ = clamp(bz * 0.44 + 14.0, 13.5, 30.0);
        this.camTargetPos.set(18.2, 7.2, camZ);
        this.camLookTarget.set(
          clamp(bx * 0.45 + 2.2, 2.0, 7.5),
          clamp(by * 0.52 + 1.05, 1.0, 4.4),
          clamp(bz * 0.72 + 1.4, 2.0, 27.5),
        );
        break;
      }
      case 'frontis': {
        targetFov = 50;
        this.camTargetPos.set(12.8, 2.85, 2.7);
        this.camLookTarget.set(
          clamp(bx * 0.52 + (focusPlayer?.x ?? 5) * 0.36, 1.5, 9.5),
          clamp(by * 0.48 + 1.05, 0.9, 3.8),
          clamp(Math.max(bz, (focusPlayer?.z ?? 16) * 0.65), 6.0, 28.0),
        );
        break;
      }
      case 'behind': {
        targetFov = 50;
        this.camTargetPos.set(
          clamp(bx * 0.22 + 4.6, 3.2, 7.8),
          5.35,
          COURT_LENGTH + 5.2,
        );
        this.camLookTarget.set(
          clamp(bx * 0.32 + 3.8, 2.2, 8.2),
          clamp(2.0 + by * 0.16, 1.4, 4.2),
          clamp(bz * 0.35 + 3.5, 2.5, 16.0),
        );
        break;
      }
      case 'aerial': {
        targetFov = 52;
        const camZ = clamp(bz * 0.35 + 15.5, 15.0, 25.0);
        this.camTargetPos.set(12.2, 18.6, camZ);
        this.camLookTarget.set(
          clamp(bx * 0.3 + 3.6, 2.5, 7.5),
          0.35,
          clamp(bz * 0.6 + 5.5, 8.0, 26.5),
        );
        break;
      }
      case 'ball': {
        targetFov = 54;
        const vx = state.ball.vx;
        const vz = state.ball.vz;
        const hSpeed = Math.hypot(vx, vz);
        const backX = hSpeed > 1.2 ? -vx / hSpeed : 0.25;
        const backZ = hSpeed > 1.2 ? -vz / hSpeed : 0.96;
        const rawX = bx + backX * 4.8 + 2.5;
        const rawZ = bz + backZ * 5.0 + 1.8;
        this.camTargetPos.set(
          clamp(rawX, 1.5, 18.5),
          clamp(by + 2.15, 1.55, 8.2),
          clamp(rawZ, 1.8, COURT_LENGTH + 4.2),
        );
        this.camLookTarget.set(
          clamp(bx, 0.6, 11.5),
          clamp(by, 0.4, 7.5),
          clamp(bz, 0.6, COURT_LENGTH - 0.5),
        );
        break;
      }
    }

    const angleChanged = this.lastSpectatorCamAngle !== activeAngle;
    this.lastSpectatorCamAngle = activeAngle;
    this.lastReplayCamAngle = null;

    if (angleChanged) {
      this.camera.position.copy(this.camTargetPos);
      this.camera.fov = targetFov;
      this.camera.near = 0.25;
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 5.8));
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 7);
        this.camera.updateProjectionMatrix();
      }
    }

    const shake = this.sampleCameraShake(dt, 0.22);
    this.camera.position.x += shake.x;
    this.camera.position.y += shake.y;
    this.camera.lookAt(this.camLookTarget);
    if (Math.abs(shake.roll) > 0.0002) {
      this.camera.rotateZ(shake.roll * 0.65);
    }
    soundEngine.setListenerPosition(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
    );

    this.renderWithPostProcessing(dt, 0);
    return activeAngle;
  }

  /**
   * Renderiza un fotograma de repetición usando las cámaras de transmisión TV en vivo
   * (sin mira, sin raqueta 1P, mostrando a todos los jugadores en 3D).
   */
  public syncReplayAndRender(
    state: MatchState,
    localPlayerId: string | null,
    activeAngle: Exclude<ReplayCameraAngle, 'auto'>,
    dt: number,
    scorerId: string | null,
  ): void {
    this.ballRenderer.group.visible = true;
    this.frontisServeZoneMesh.visible = false;
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.sprintWindMat.opacity = 0;
    this.hideOffscreenBallIndicator();
    this.sprintCameraBlend = 0;
    this.chargeFocusBlend = 0;
    this.impactBlurKick = Math.max(0, this.impactBlurKick - dt * 3.5);
    this.lastBallPos.set(state.ball.x, state.ball.y, state.ball.z);
    this.replayOrbitClock += dt;

    // Sincronizar personajes (todos visibles en 3D durante la repetición)
    this.ensurePlayerMeshes(state, localPlayerId);

    for (const p of state.players) {
      const mesh = this.playerMeshes.get(p.id);
      if (!mesh) continue;
      if (p.inactive) {
        mesh.root.visible = false;
        continue;
      }
      mesh.root.visible = true;
      mesh.setFirstPersonHidden(false);
      mesh.sync(p, dt, 'either', state.ball);

      const speed = Math.hypot(p.vx, p.vz);
      if (!p.isJumping && (speed > 4.2 || p.sprinting)) {
        const nextT = (this.footstepTimers.get(p.id) ?? 0) - dt;
        if (nextT <= 0) {
          this.particles.emitFootstepDust(p.x, p.z, p.vx, p.vz, p.sprinting);
          this.footstepTimers.set(p.id, p.sprinting ? 0.08 : 0.16);
        } else {
          this.footstepTimers.set(p.id, nextT);
        }
      }
    }

    // Sincronizar pelota + estela de velocidad (sin mira ni predicción)
    this.ballRenderer.sync(
      state.ball,
      null,
      0,
      0,
      false,
      false,
      dt,
      'frontis',
      0,
      undefined,
      state.config.ballType,
    );

    const bx = state.ball.x;
    const by = state.ball.y;
    const bz = state.ball.z;
    const focusPlayer =
      (scorerId ? state.players.find((p) => p.id === scorerId) : undefined) ??
      (state.ball.lastHitterId
        ? state.players.find((p) => p.id === state.ball.lastHitterId)
        : undefined) ??
      state.players[0];

    let targetFov = 46;
    switch (activeAngle) {
      case 'tv': {
        targetFov = 44;
        const camZ = clamp(bz * 0.45 + 13.5, 13.5, 29.5);
        this.camTargetPos.set(17.8, 6.9, camZ);
        this.camLookTarget.set(
          clamp(bx * 0.45 + 2.2, 2.0, 7.5),
          clamp(by * 0.55 + 1.0, 1.0, 4.4),
          clamp(bz * 0.72 + 1.2, 2.0, 27.5),
        );
        break;
      }
      case 'frontis': {
        targetFov = 50;
        // Ángulo bajo desde el extremo abierto del frontis mirando a la cancha
        this.camTargetPos.set(12.8, 2.75, 2.6);
        this.camLookTarget.set(
          clamp(bx * 0.55 + (focusPlayer?.x ?? 5) * 0.35, 1.5, 9.5),
          clamp(by * 0.5 + 1.05, 0.9, 3.8),
          clamp(Math.max(bz, (focusPlayer?.z ?? 16) * 0.65), 6.0, 28.0),
        );
        break;
      }
      case 'ball': {
        targetFov = 54;
        const vx = state.ball.vx;
        const vz = state.ball.vz;
        const hSpeed = Math.hypot(vx, vz);
        const backX = hSpeed > 1.2 ? -vx / hSpeed : 0.25;
        const backZ = hSpeed > 1.2 ? -vz / hSpeed : 0.96;
        // Mantener siempre dentro de la parte abierta derecha para no atravesar paredes
        const rawX = bx + backX * 4.6 + 2.4;
        const rawZ = bz + backZ * 4.8 + 1.6;
        this.camTargetPos.set(
          clamp(rawX, 1.4, 18.5),
          clamp(by + 2.1, 1.55, 8.2),
          clamp(rawZ, 1.8, COURT_LENGTH + 4.2),
        );
        this.camLookTarget.set(
          clamp(bx, 0.6, 11.5),
          clamp(by, 0.4, 7.5),
          clamp(bz, 0.6, COURT_LENGTH - 0.5),
        );
        break;
      }
      case 'aerial': {
        targetFov = 52;
        const camZ = clamp(bz * 0.35 + 15.5, 15.0, 25.0);
        this.camTargetPos.set(12.2, 18.5, camZ);
        this.camLookTarget.set(
          clamp(bx * 0.3 + 3.6, 2.5, 7.5),
          0.35,
          clamp(bz * 0.6 + 5.5, 8.0, 26.5),
        );
        break;
      }
      case 'player': {
        targetFov = 45;
        const px = focusPlayer?.x ?? bx;
        const pz = focusPlayer?.z ?? bz;
        const orbit = Math.sin(this.replayOrbitClock * 0.55) * 0.45;
        const camX = clamp(px + 3.8 + orbit * 2.2, 1.6, 16.5);
        const camZ = clamp(pz + 5.6 + Math.cos(this.replayOrbitClock * 0.55) * 1.1, 3.0, COURT_LENGTH + 4.5);
        this.camTargetPos.set(camX, 3.1, camZ);
        this.camLookTarget.set(
          px * 0.55 + bx * 0.45,
          clamp(by * 0.45 + 1.15, 0.9, 3.4),
          pz * 0.45 + bz * 0.55,
        );
        break;
      }
    }

    const angleChanged = this.lastReplayCamAngle !== activeAngle;
    this.lastReplayCamAngle = activeAngle;

    if (angleChanged) {
      // Corte limpio de cámara tipo realización de televisión en vivo
      this.camera.position.copy(this.camTargetPos);
      this.camera.fov = targetFov;
      this.camera.near = 0.25;
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 6.5));
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
        this.camera.updateProjectionMatrix();
      }
    }
    const replayShake = this.sampleCameraShake(dt, 0.28);
    this.camera.position.x += replayShake.x;
    this.camera.position.y += replayShake.y;
    this.camera.lookAt(this.camLookTarget);
    if (Math.abs(replayShake.roll) > 0.0002) {
      this.camera.rotateZ(replayShake.roll * 0.75);
    }
    soundEngine.setListenerPosition(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
    );

    this.renderWithPostProcessing(dt, 0);
  }

  /**
   * Asegura que existan los PlayerMesh de todos los jugadores de la partida.
   * Cachea la detección de personajes duplicados para no alocar Maps/Sets cada frame.
   */
  private ensurePlayerMeshes(state: MatchState, localPlayerId: string | null): void {
    this.activeIdSet.clear();
    let sig = localPlayerId ?? '';
    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      this.activeIdSet.add(p.id);
      sig += `|${p.id}:${p.team}:${resolveCharacterId(p.characterId)}`;
    }

    let sceneChanged = false;
    for (const [id, mesh] of this.playerMeshes.entries()) {
      if (!this.activeIdSet.has(id)) {
        this.scene.remove(mesh.root);
        mesh.dispose();
        this.playerMeshes.delete(id);
        this.footstepTimers.delete(id);
        sceneChanged = true;
      }
    }

    if (sig !== this.dupSignature) {
      this.dupSignature = sig;
      this.dupOutlineById.clear();
      this.dupMutedIds.clear();

      const charTeams = new Map<CharacterId, Set<'A' | 'B'>>();
      const byTeamChar = new Map<string, Array<{ id: string; isLocal: boolean }>>();
      for (const p of state.players) {
        const cid = resolveCharacterId(p.characterId);
        let teams = charTeams.get(cid);
        if (!teams) {
          teams = new Set();
          charTeams.set(cid, teams);
        }
        teams.add(p.team);

        const key = `${p.team}:${cid}`;
        let list = byTeamChar.get(key);
        if (!list) {
          list = [];
          byTeamChar.set(key, list);
        }
        list.push({ id: p.id, isLocal: p.id === localPlayerId });
      }
      for (const list of byTeamChar.values()) {
        if (list.length > 1) {
          const sorted = [...list].sort((a, b) => Number(b.isLocal) - Number(a.isLocal));
          for (let i = 1; i < sorted.length; i++) {
            this.dupMutedIds.add(sorted[i].id);
          }
        }
      }
      for (const p of state.players) {
        const cid = resolveCharacterId(p.characterId);
        const hasCrossTeamDup = (charTeams.get(cid)?.size ?? 0) > 1;
        this.dupOutlineById.set(
          p.id,
          hasCrossTeamDup ? (p.team === 'A' ? 'blue' : 'red') : null,
        );
      }
    }

    for (const p of state.players) {
      const isLocal = p.id === localPlayerId;
      const cid = resolveCharacterId(p.characterId);
      const rid = resolveRacketId(p.racketId);
      let mesh = this.playerMeshes.get(p.id);
      if (
        mesh &&
        (mesh.characterId !== cid ||
          mesh.racketId !== rid ||
          mesh.team !== p.team ||
          mesh.isLocalPlayer !== isLocal ||
          mesh.nickname !== p.nickname)
      ) {
        this.scene.remove(mesh.root);
        mesh.dispose();
        this.playerMeshes.delete(p.id);
        this.footstepTimers.delete(p.id);
        mesh = undefined;
        sceneChanged = true;
      }
      if (!mesh) {
        mesh = new PlayerMesh(p, isLocal, this.environment.sunDirection);
        this.scene.add(mesh.root);
        this.playerMeshes.set(p.id, mesh);
        sceneChanged = true;
      }
      mesh.setDuplicateVisuals(
        this.dupOutlineById.get(p.id) ?? null,
        this.dupMutedIds.has(p.id),
      );
    }

    if (sceneChanged) {
      this.postProcessing.invalidateGtaoCache();
    }
  }

  /**
   * Presentación inicial de partida:
   * - 3 tomas de dron sobrevolando la cancha (0..8.6s)
   * - Toma de presentación mostrando a los 4 (o 2) jugadores en equipo junto con la cancha (8.6..13.0s)
   */
  public syncIntroAndRender(
    state: MatchState,
    localPlayerId: string | null,
    introTime: number,
    dt: number,
  ): void {
    this.showcaseGroup.visible = false;
    this.showcaseCamReady = false;
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.frontisServeZoneMesh.visible = false;
    this.ballRenderer.group.visible = false;
    this.hideOffscreenBallIndicator();
    this.impactBlurKick = 0;

    this.ensurePlayerMeshes(state, localPlayerId);
    this.cinematicClock += dt;

    const teamA = state.players.filter((p) => p.team === 'A');
    const teamB = state.players.filter((p) => p.team === 'B');

    // Alinear jugadores en formación V frente al frontis mirando hacia la cámara (+Z)
    const placeTeam = (list: typeof teamA, team: 'A' | 'B') => {
      const color = team === 'A' ? '#38bdf8' : '#fb923c';
      list.forEach((p, idx) => {
        const mesh = this.playerMeshes.get(p.id);
        if (!mesh) return;
        let x: number;
        let z: number;
        if (list.length === 1) {
          x = team === 'A' ? 3.5 : 6.7;
          z = 12.6;
        } else {
          // 2v2: 4 jugadores claramente separados y escalonados
          if (team === 'A') {
            x = idx === 0 ? 2.4 : 4.0;
            z = idx === 0 ? 12.4 : 13.0;
          } else {
            x = idx === 0 ? 6.2 : 7.8;
            z = idx === 0 ? 13.0 : 12.4;
          }
        }
        const yaw = Math.PI + (team === 'A' ? 0.14 : -0.14);
        const phase = (this.cinematicClock * 0.42 + idx * 0.27 + (team === 'B' ? 0.5 : 0)) % 1;
        mesh.syncCinematic(x, z, yaw, 'intro', phase, resolveCharacterId(p.characterId), dt, color);
      });
    };
    placeTeam(teamA, 'A');
    placeTeam(teamB, 'B');

    const easeInOut = (u: number) => {
      const c = clamp(u, 0, 1);
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    };

    const camPos = this.tmpVecA;
    const camLook = this.tmpVecB;
    const fromV = this.tmpVecC;
    const toV = this.tmpVecD;
    let targetFov = 50;

    if (introTime < 3.0) {
      // Toma 1: Dron alto diagonal entrando sobre la cancha hacia el frontis
      const u = easeInOut(introTime / 3.0);
      targetFov = 52;
      camPos.lerpVectors(fromV.set(20.0, 16.5, 34.5), toV.set(14.8, 9.6, 17.5), u);
      camLook.lerpVectors(fromV.set(4.2, 2.2, 12.0), toV.set(3.4, 2.8, 3.2), u);
    } else if (introTime < 5.8) {
      // Toma 2: Dron rasante del frontis y la chapa curvando junto a la pared izquierda
      const u = easeInOut((introTime - 3.0) / 2.8);
      targetFov = 54;
      camPos.lerpVectors(fromV.set(12.8, 3.6, 3.0), toV.set(9.6, 2.6, 10.6), u);
      camLook.lerpVectors(fromV.set(1.2, 3.1, 0.8), toV.set(2.2, 2.3, 4.2), u);
    } else if (introTime < 8.6) {
      // Toma 3: Dron aéreo volando de pared de rebote (fondo) hacia el frontis
      const u = easeInOut((introTime - 5.8) / 2.8);
      targetFov = 56;
      camPos.lerpVectors(fromV.set(6.8, 9.8, 38.0), toV.set(8.6, 5.8, 20.5), u);
      camLook.lerpVectors(fromV.set(4.8, 1.5, 8.0), toV.set(4.6, 2.2, 2.5), u);
    } else {
      // Toma 4: Presentación de los 4 (o 2) jugadores y sus equipos junto con la cancha
      const u = easeInOut((introTime - 8.6) / 4.4);
      targetFov = 45;
      camPos.lerpVectors(fromV.set(5.6, 2.35, 21.4), toV.set(4.8, 2.15, 18.8), u);
      camLook.lerpVectors(fromV.set(5.1, 1.45, 11.2), toV.set(5.1, 1.25, 12.2), u);
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.08 || this.camera.near !== 0.25) {
      this.camera.fov = targetFov;
      this.camera.near = 0.25;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(camPos);
    this.camera.lookAt(camLook);

    soundEngine.setCrowdTension(0.15, true);
    this.court.setCrowdBallFocus(5, 2, 12, introTime >= 8.6 ? 2 : 0);
    this.renderWithPostProcessing(dt, 0);
  }

  /**
   * Presentación final de la partida: muestra a todos los jugadores en la cancha,
   * con el equipo ganador celebrando al frente (animación de victoria + expresión feliz/grito)
   * y el equipo perdedor detrás/a los lados (animación de derrota + expresión triste).
   */
  public syncOutroAndRender(
    state: MatchState,
    localPlayerId: string | null,
    dt: number,
  ): void {
    this.showcaseGroup.visible = false;
    this.showcaseCamReady = false;
    this.fpRacket.setVisible(false);
    this.sprintWindLines.visible = false;
    this.frontisServeZoneMesh.visible = false;
    this.ballRenderer.group.visible = false;
    this.hideOffscreenBallIndicator();
    this.impactBlurKick = 0;

    this.ensurePlayerMeshes(state, localPlayerId);
    this.cinematicClock += dt;

    const winnerTeam = state.matchWinner ?? 'A';
    const winners = state.players.filter((p) => p.team === winnerTeam);
    const losers = state.players.filter((p) => p.team !== winnerTeam);

    // Ganadores al frente en el centro celebrando
    winners.forEach((p, idx) => {
      const mesh = this.playerMeshes.get(p.id);
      if (!mesh) return;
      const x = winners.length === 1 ? 5.1 : idx === 0 ? 4.2 : 6.0;
      const z = 14.0;
      const phase = (this.cinematicClock * 0.72 + idx * 0.35) % 1;
      const ringColor = p.team === 'A' ? '#38bdf8' : '#fb923c';
      mesh.syncCinematic(
        x,
        z,
        Math.PI,
        'victory',
        phase,
        resolveCharacterId(p.characterId),
        dt,
        ringColor,
      );
    });

    // Perdedores detrás y ligeramente a los lados con animación de derrota
    losers.forEach((p, idx) => {
      const mesh = this.playerMeshes.get(p.id);
      if (!mesh) return;
      const x = losers.length === 1 ? 2.5 : idx === 0 ? 2.2 : 8.0;
      const z = 12.1;
      const yaw = Math.PI + (x < 5 ? 0.25 : -0.25);
      const phase = (this.cinematicClock * 0.36 + idx * 0.42) % 1;
      const ringColor = p.team === 'A' ? '#38bdf8' : '#fb923c';
      mesh.syncCinematic(
        x,
        z,
        yaw,
        'defeat',
        phase,
        resolveCharacterId(p.characterId),
        dt,
        ringColor,
      );
    });

    const drift = Math.sin(this.cinematicClock * 0.38);
    const desiredFov = 45;
    if (Math.abs(this.camera.fov - desiredFov) > 0.08 || this.camera.near !== 0.25) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.near = 0.25;
      this.camera.updateProjectionMatrix();
    }
    this.camTargetPos.set(5.1 + drift * 1.15, 2.25 + Math.cos(this.cinematicClock * 0.3) * 0.14, 19.6);
    this.camLookTarget.set(5.1, 1.18, 13.0);
    this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 4.5));
    this.camera.lookAt(this.camLookTarget);

    this.court.setCrowdBallFocus(5.1, 1.5, 13.6, 1);
    this.renderWithPostProcessing(dt, 0);
  }

  public dispose(): void {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.disposeShowcaseRig();
    if (this.showcaseRing) {
      this.showcaseRing.geometry.dispose();
    }
    this.showcaseRingMat?.dispose();
    for (const mesh of this.playerMeshes.values()) {
      this.scene.remove(mesh.root);
      mesh.dispose();
    }
    this.playerMeshes.clear();
    this.ballRenderer?.dispose();
    this.particles?.dispose();
    this.fpRacket.dispose();
    this.sprintWindLines.geometry.dispose();
    this.sprintWindMat.dispose();
    this.court?.dispose();
    this.environment?.dispose();
    this.postProcessing?.dispose();
    disposeProceduralTextures();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestoredBound, false);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
