import { resolveCharacterId, resolvePlayTier, resolveRacketId, type CameraMode, type ControlScheme, type PlayTier, type PlayerProfile } from '@frontenis/shared';
import { cloneDefaultBindings, sanitizeControlBindings, type ControlBindings } from './controls';
import {
  getTouchLayoutPreset,
  sanitizeTouchLayout,
  type TouchLayoutConfig,
} from './touchLayout';

const PROFILE_KEY = 'frontenis_temp_profile_v1';
const SETTINGS_KEY = 'frontenis_settings_v1';

export type GraphicsQuality = 'ultra' | 'high' | 'medium';
export type LightingPreset = 'morning' | 'golden' | 'night';
export type CourtTheme = 'clasica' | 'pelotari' | 'alba' | 'kai' | 'bruno';
export type TouchControlsMode = 'auto' | 'on' | 'off';
export type TouchControlsSize = 'compact' | 'normal' | 'large';
export const COURT_THEME_IDS: readonly CourtTheme[] = ['clasica', 'pelotari', 'alba', 'kai', 'bruno'];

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
    if (isMobile) return 'medium';
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
    if (mem <= 4 || cores <= 4) return 'medium';
    if (mem <= 8 || cores <= 6) return 'high';
    return 'ultra';
  } catch {
    return 'high';
  }
}

export interface GameSettings {
  controlScheme: ControlScheme;
  cameraMode: CameraMode;
  graphicsQuality: GraphicsQuality;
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
  /** Modo experto: oculta todas las ayudas visuales (mira, medidores, consejos). */
  noAssists: boolean;
  /** Modo de juego preferido: casual (stats + ayudas opcionales) o competitivo (solo cosmético + sin ayudas). */
  playTier: PlayTier;
  /** Si el usuario marcó "No volver a mostrar" en el aviso automático de modo competitivo. */
  hideCompetitiveInfo: boolean;
  screenTransitions: boolean;
  touchControlsMode: TouchControlsMode;
  touchControlsSize: TouchControlsSize;
  touchLayout: TouchLayoutConfig;
  controlBindings: ControlBindings;
}

function randomId(): string {
  return `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function defaultNickname(): string {
  const num = Math.floor(100 + Math.random() * 899);
  return `Pelotari${num}`;
}

export function loadTempProfile(): PlayerProfile {
  try {
    const raw = sessionStorage.getItem(PROFILE_KEY) ?? localStorage.getItem(PROFILE_KEY);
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
  } catch {
    // ignore
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        controlScheme:
          parsed.controlScheme === 'keyboard-only' || parsed.controlScheme === 'gamepad'
            ? parsed.controlScheme
            : 'mouse-keyboard',
        cameraMode: parsed.cameraMode === 'first-person' ? 'first-person' : 'third-person',
        graphicsQuality:
          parsed.graphicsQuality === 'ultra' ||
          parsed.graphicsQuality === 'high' ||
          parsed.graphicsQuality === 'medium'
            ? parsed.graphicsQuality
            : detectDefaultGraphicsQuality(),
        lightingPreset:
          parsed.lightingPreset === 'morning' || parsed.lightingPreset === 'night'
            ? parsed.lightingPreset
            : 'golden',
        courtTheme: COURT_THEME_IDS.includes(parsed.courtTheme as CourtTheme)
          ? (parsed.courtTheme as CourtTheme)
          : 'clasica',
        muted: Boolean(parsed.muted),
        musicEnabled: parsed.musicEnabled !== false,
        musicVolume:
          typeof parsed.musicVolume === 'number'
            ? Math.min(1, Math.max(0, parsed.musicVolume))
            : 0.45,
        musicShuffle: parsed.musicShuffle !== false,
        musicAdaptive: parsed.musicAdaptive === true,
        preferredTrackId:
          typeof parsed.preferredTrackId === 'string' ? parsed.preferredTrackId : null,
        sfxVolume:
          typeof parsed.sfxVolume === 'number'
            ? Math.min(1, Math.max(0, parsed.sfxVolume))
            : 0.85,
        mouseSensitivity:
          typeof parsed.mouseSensitivity === 'number' ? parsed.mouseSensitivity : 1.0,
        gamepadVibration: parsed.gamepadVibration !== false,
        gamepadDeadzone:
          typeof parsed.gamepadDeadzone === 'number'
            ? Math.min(0.4, Math.max(0.05, parsed.gamepadDeadzone))
            : 0.16,
        showControlsHint: parsed.showControlsHint !== false,
        noAssists: parsed.noAssists === true,
        playTier: resolvePlayTier(parsed.playTier),
        hideCompetitiveInfo: parsed.hideCompetitiveInfo === true,
        screenTransitions: parsed.screenTransitions !== false,
        touchControlsMode:
          parsed.touchControlsMode === 'on' || parsed.touchControlsMode === 'off'
            ? parsed.touchControlsMode
            : 'auto',
        touchControlsSize:
          parsed.touchControlsSize === 'compact' || parsed.touchControlsSize === 'large'
            ? parsed.touchControlsSize
            : 'normal',
        touchLayout: sanitizeTouchLayout(
          parsed.touchLayout,
          parsed.touchControlsSize === 'compact' || parsed.touchControlsSize === 'large'
            ? parsed.touchControlsSize
            : 'normal',
        ),
        controlBindings: sanitizeControlBindings(parsed.controlBindings),
      };
    }
  } catch {
    // ignore
  }
  return {
    controlScheme: 'mouse-keyboard',
    cameraMode: 'third-person',
    graphicsQuality: detectDefaultGraphicsQuality(),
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
    noAssists: false,
    playTier: 'casual',
    hideCompetitiveInfo: false,
    screenTransitions: true,
    touchControlsMode: 'auto',
    touchControlsSize: 'normal',
    touchLayout: getTouchLayoutPreset('default'),
    controlBindings: cloneDefaultBindings(),
  };
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
