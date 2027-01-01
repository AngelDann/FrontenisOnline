import { COURT_THEME_IDS, LIGHTING_PRESETS, resolveCharacterId, resolveLightingPreset, resolvePlayTier, resolveRacketId, type CameraMode, type ControlScheme, type CourtThemeId, type LightingPreset, type PlayTier, type PlayerProfile } from '@frontenis/shared';
import { cloneDefaultBindings, sanitizeControlBindings, type ControlBindings } from './controls';
import { probeGpuInfo } from './gpuInfo';
import {
  getTouchLayoutPreset,
  sanitizeTouchLayout,
  type TouchLayoutConfig,
} from './touchLayout';

const PROFILE_KEY = 'frontenis_temp_profile_v1';
const SETTINGS_KEY = 'frontenis_settings_v1';
const GUEST_COOKIE_KEY = 'frontenis_guest_v1';
const GUEST_COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60; // 1 año

function readGuestCookie(): string | null {
  try {
    const prefix = `${GUEST_COOKIE_KEY}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function writeGuestCookie(profile: PlayerProfile): void {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    const compact = JSON.stringify({
      id: profile.id,
      nickname: profile.nickname,
      avatarId: profile.avatarId,
      kitColor: profile.kitColor,
      characterId: profile.characterId,
      racketId: profile.racketId,
    });
    document.cookie = `${GUEST_COOKIE_KEY}=${encodeURIComponent(compact)}; Path=/; Max-Age=${GUEST_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secure}`;
  } catch {
    // ignore
  }
}

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'performance';
export type FpsLimit = 30 | 60 | 'unlimited';
export type CourtTheme = CourtThemeId;
export type TouchControlsMode = 'auto' | 'on' | 'off';
export type TouchControlsSize = 'compact' | 'normal' | 'large';
export { COURT_THEME_IDS, LIGHTING_PRESETS, type LightingPreset };

/**
 * Estima una calidad inicial apropiada para el hardware del usuario (ej. móvil, 4 GB RAM / iGPU).
 * Solo se usa cuando el usuario aún no ha guardado una preferencia explícita.
 */
export function detectDefaultGraphicsQuality(): GraphicsQuality {
  try {
    const isMobile =
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
    const gpu = probeGpuInfo();
    if (gpu.isSoftware) return 'performance';
    if (isMobile) return 'medium';
    if (gpu.isDedicated) return 'ultra';
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
    if (mem <= 2 || cores <= 2) return 'performance';
    if (mem <= 4 || cores <= 4) return 'medium';
    if (gpu.tier === 'integrated') return 'high';
    if (mem <= 8 || cores <= 6) return 'high';
    return 'ultra';
  } catch {
    return 'high';
  }
}

export interface GameSettings {
  controlScheme: ControlScheme;
  cameraMode: CameraMode;
  freeLookEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  fpsLimit: FpsLimit;
  lightingPreset: LightingPreset;
  courtTheme: CourtTheme;
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  musicShuffle: boolean;
  musicAdaptive: boolean;
  preferredTrackId: string | null;
  sfxVolume: number;
  mouseSensitivity: number;
  gamepadVibration: boolean;
  gamepadDeadzone: number;
  showControlsHint: boolean;
  /** Ayuda suave de posicionamiento hacia la caída de la pelota (desactivable; bloqueada en Competitivo). */
  positioningAssist: boolean;
  /** Modo experto: oculta todas las ayudas visuales (mira, medidores, consejos). */
  noAssists: boolean;
  /** Modo de juego preferido: casual (stats + ayudas opcionales) o competitivo (solo cosmético + sin ayudas). */
  playTier: PlayTier;
  /** Si el usuario marcó "No volver a mostrar" en el aviso automático de modo competitivo. */
  hideCompetitiveInfo: boolean;
  screenTransitions: boolean;
  touchControlsMode: TouchControlsMode;
  touchControlsSize: TouchControlsSize;
  touchSprintMode: TouchSprintMode;
  touchJoystickMode: TouchJoystickMode;
  touchLayout: TouchLayoutConfig;
  controlBindings: ControlBindings;
}

export type TouchSprintMode = 'joystick' | 'button';
export type TouchJoystickMode = 'dynamic' | 'fixed';

function randomId(): string {
  return `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function defaultNickname(): string {
  const num = Math.floor(100 + Math.random() * 899);
  return `Pelotari${num}`;
}

export function loadTempProfile(): PlayerProfile {
  try {
    const raw =
      sessionStorage.getItem(PROFILE_KEY) ??
      localStorage.getItem(PROFILE_KEY) ??
      readGuestCookie();
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      if (parsed.nickname && typeof parsed.avatarId === 'number') {
        const profile: PlayerProfile = {
          id: parsed.id || randomId(),
          nickname: parsed.nickname.slice(0, 18),
          avatarId: parsed.avatarId,
          kitColor: parsed.kitColor || 'dark',
          characterId: resolveCharacterId(parsed.characterId),
          racketId: resolveRacketId(parsed.racketId),
          isGuest: true,
        };
        sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
        writeGuestCookie(profile);
        return profile;
      }
    }
  } catch {
    // ignore storage errors
  }
  const fresh: PlayerProfile = {
    id: randomId(),
    nickname: defaultNickname(),
    avatarId: Math.floor(Math.random() * 6),
    kitColor: 'dark',
    characterId: 'pelotari',
    racketId: 'clasica',
    isGuest: true,
  };
  saveTempProfile(fresh);
  return fresh;
}

export function saveTempProfile(profile: PlayerProfile): void {
  try {
    const clean: PlayerProfile = {
      id: profile.id || randomId(),
      nickname: profile.nickname.trim().slice(0, 18) || defaultNickname(),
      avatarId: profile.avatarId,
      kitColor: profile.kitColor || 'dark',
      characterId: resolveCharacterId(profile.characterId),
      racketId: resolveRacketId(profile.racketId),
      isGuest: true,
    };
    sessionStorage.setItem(PROFILE_KEY, JSON.stringify(clean));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(clean));
    writeGuestCookie(clean);
  } catch {
    // ignore
  }
}

export function defaultSettings(): GameSettings {
  return {
    controlScheme: 'mouse-keyboard',
    cameraMode: 'third-person',
    freeLookEnabled: false,
    graphicsQuality: detectDefaultGraphicsQuality(),
    fpsLimit: 'unlimited',
    lightingPreset: 'golden',
    courtTheme: 'clasica',
    muted: false,
    musicEnabled: true,
    musicVolume: 0.45,
    musicShuffle: true,
    musicAdaptive: false,
    preferredTrackId: null,
    sfxVolume: 0.85,
    mouseSensitivity: 1.0,
    gamepadVibration: true,
    gamepadDeadzone: 0.16,
    showControlsHint: true,
    positioningAssist: true,
    noAssists: false,
    playTier: 'casual',
    hideCompetitiveInfo: false,
    screenTransitions: true,
    touchControlsMode: 'auto',
    touchControlsSize: 'normal',
    touchSprintMode: 'button',
    touchJoystickMode: 'dynamic',
    touchLayout: getTouchLayoutPreset('default'),
    controlBindings: cloneDefaultBindings(),
  };
}

export function sanitizeGameSettings(
  raw: unknown,
  base: GameSettings = defaultSettings(),
): GameSettings {
  if (!raw || typeof raw !== 'object') return base;
  const parsed = raw as Partial<GameSettings>;
  const touchSize =
    parsed.touchControlsSize === 'compact' || parsed.touchControlsSize === 'large'
      ? parsed.touchControlsSize
      : base.touchControlsSize;
  return {
    controlScheme:
      parsed.controlScheme === 'keyboard-only' ||
      parsed.controlScheme === 'gamepad' ||
      parsed.controlScheme === 'mouse-keyboard'
        ? parsed.controlScheme
        : base.controlScheme,
    cameraMode:
      parsed.cameraMode === 'first-person' || parsed.cameraMode === 'third-person'
        ? parsed.cameraMode
        : base.cameraMode,
    freeLookEnabled:
      typeof parsed.freeLookEnabled === 'boolean'
        ? parsed.freeLookEnabled
        : base.freeLookEnabled,
    graphicsQuality:
      parsed.graphicsQuality === 'ultra' ||
      parsed.graphicsQuality === 'high' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'performance'
        ? parsed.graphicsQuality
        : base.graphicsQuality,
    fpsLimit:
      parsed.fpsLimit === 30 ||
      parsed.fpsLimit === 60 ||
      parsed.fpsLimit === 'unlimited'
        ? parsed.fpsLimit
        : base.fpsLimit,
    lightingPreset:
      parsed.lightingPreset !== undefined
        ? resolveLightingPreset(parsed.lightingPreset)
        : base.lightingPreset,
    courtTheme: COURT_THEME_IDS.includes(parsed.courtTheme as CourtTheme)
      ? (parsed.courtTheme as CourtTheme)
      : base.courtTheme,
    muted: typeof parsed.muted === 'boolean' ? parsed.muted : base.muted,
    musicEnabled:
      typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : base.musicEnabled,
    musicVolume:
      typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)
        ? Math.min(1, Math.max(0, parsed.musicVolume))
        : base.musicVolume,
    musicShuffle:
      typeof parsed.musicShuffle === 'boolean' ? parsed.musicShuffle : base.musicShuffle,
    musicAdaptive:
      typeof parsed.musicAdaptive === 'boolean' ? parsed.musicAdaptive : base.musicAdaptive,
    preferredTrackId:
      parsed.preferredTrackId === null || typeof parsed.preferredTrackId === 'string'
        ? parsed.preferredTrackId
        : base.preferredTrackId,
    sfxVolume:
      typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
        ? Math.min(1, Math.max(0, parsed.sfxVolume))
        : base.sfxVolume,
    mouseSensitivity:
      typeof parsed.mouseSensitivity === 'number' && Number.isFinite(parsed.mouseSensitivity)
        ? Math.min(3, Math.max(0.2, parsed.mouseSensitivity))
        : base.mouseSensitivity,
    gamepadVibration:
      typeof parsed.gamepadVibration === 'boolean'
        ? parsed.gamepadVibration
        : base.gamepadVibration,
    gamepadDeadzone:
      typeof parsed.gamepadDeadzone === 'number' && Number.isFinite(parsed.gamepadDeadzone)
        ? Math.min(0.4, Math.max(0.05, parsed.gamepadDeadzone))
        : base.gamepadDeadzone,
    showControlsHint:
      typeof parsed.showControlsHint === 'boolean'
        ? parsed.showControlsHint
        : base.showControlsHint,
    positioningAssist:
      typeof parsed.positioningAssist === 'boolean'
        ? parsed.positioningAssist
        : base.positioningAssist,
    noAssists: typeof parsed.noAssists === 'boolean' ? parsed.noAssists : base.noAssists,
    playTier: parsed.playTier ? resolvePlayTier(parsed.playTier) : base.playTier,
    hideCompetitiveInfo:
      typeof parsed.hideCompetitiveInfo === 'boolean'
        ? parsed.hideCompetitiveInfo
        : base.hideCompetitiveInfo,
    screenTransitions:
      typeof parsed.screenTransitions === 'boolean'
        ? parsed.screenTransitions
        : base.screenTransitions,
    touchControlsMode:
      parsed.touchControlsMode === 'on' ||
      parsed.touchControlsMode === 'off' ||
      parsed.touchControlsMode === 'auto'
        ? parsed.touchControlsMode
        : base.touchControlsMode,
    touchControlsSize: touchSize,
    touchSprintMode:
      parsed.touchSprintMode === 'joystick' || parsed.touchSprintMode === 'button'
        ? parsed.touchSprintMode
        : base.touchSprintMode,
    touchJoystickMode:
      parsed.touchJoystickMode === 'dynamic' || parsed.touchJoystickMode === 'fixed'
        ? parsed.touchJoystickMode
        : base.touchJoystickMode,
    touchLayout: parsed.touchLayout
      ? sanitizeTouchLayout(parsed.touchLayout, touchSize)
      : base.touchLayout,
    controlBindings: parsed.controlBindings
      ? sanitizeControlBindings(parsed.controlBindings)
      : base.controlBindings,
  };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return sanitizeGameSettings(JSON.parse(raw), defaultSettings());
    }
  } catch {
    // ignore
  }
  return defaultSettings();
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
