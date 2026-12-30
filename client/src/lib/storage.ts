import type { CameraMode, ControlScheme, PlayerProfile } from '@frontenis/shared';

const PROFILE_KEY = 'frontenis_temp_profile_v1';
const SETTINGS_KEY = 'frontenis_settings_v1';

export interface GameSettings {
  controlScheme: ControlScheme;
  cameraMode: CameraMode;
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  mouseSensitivity: number;
  gamepadVibration: boolean;
  gamepadDeadzone: number;
  showControlsHint: boolean;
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
        muted: Boolean(parsed.muted),
        musicEnabled: parsed.musicEnabled !== false,
        musicVolume:
          typeof parsed.musicVolume === 'number'
            ? Math.min(1, Math.max(0, parsed.musicVolume))
            : 0.45,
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
      };
    }
  } catch {
    // ignore
  }
  return {
    controlScheme: 'mouse-keyboard',
    cameraMode: 'third-person',
    muted: false,
    musicEnabled: true,
    musicVolume: 0.45,
    sfxVolume: 0.85,
    mouseSensitivity: 1.0,
    gamepadVibration: true,
    gamepadDeadzone: 0.16,
    showControlsHint: true,
  };
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
