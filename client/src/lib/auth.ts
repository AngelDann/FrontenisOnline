import {
  resolveCharacterId,
  resolveRacketId,
  type AuthMeResponse,
  type AuthResponse,
  type AuthUser,
  type CheckUsernameResponse,
  type PlayerProfile,
} from '@frontenis/shared';

const AUTH_TOKEN_KEY = 'frontenis_auth_token_v1';
const AUTH_USER_KEY = 'frontenis_auth_user_v1';

const NETWORK_ERROR_MSG =
  'No se pudo conectar con el servidor. Puedes seguir jugando como invitado.';

export function loadAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function loadCachedAuthUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (typeof parsed.id === 'string' && typeof parsed.username === 'string') {
      return {
        id: parsed.id,
        username: parsed.username,
        avatarId: typeof parsed.avatarId === 'number' ? parsed.avatarId : 0,
        kitColor: parsed.kitColor || 'dark',
        characterId: resolveCharacterId(parsed.characterId),
        racketId: resolveRacketId(parsed.racketId),
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: AuthUser): void {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    // ignore
  }
}

export function authUserToProfile(user: AuthUser): PlayerProfile {
  return {
    id: user.id,
    nickname: user.username,
    avatarId: user.avatarId,
    kitColor: user.kitColor,
    characterId: resolveCharacterId(user.characterId),
    racketId: resolveRacketId(user.racketId),
    isGuest: false,
  };
}

export async function checkUsernameAvailability(
  username: string,
  signal?: AbortSignal,
): Promise<CheckUsernameResponse> {
  try {
    const res = await fetch(
      `/api/auth/check-username?username=${encodeURIComponent(username)}`,
      { signal },
    );
    if (!res.ok) {
      return { available: false, reason: 'No se pudo verificar el usuario.' };
    }
    return (await res.json()) as CheckUsernameResponse;
  } catch {
    return { available: false, reason: NETWORK_ERROR_MSG };
  }
}

export async function registerAccount(
  username: string,
  password: string,
  initialProfile?: Partial<Pick<PlayerProfile, 'avatarId' | 'kitColor' | 'characterId' | 'racketId'>>,
): Promise<AuthResponse> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, profile: initialProfile }),
    });
    const data = (await res.json()) as AuthResponse;
    if (data.ok) {
      saveAuthSession(data.token, data.user);
    }
    return data;
  } catch {
    return { ok: false, error: NETWORK_ERROR_MSG };
  }
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<AuthResponse> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as AuthResponse;
    if (data.ok) {
      saveAuthSession(data.token, data.user);
    }
    return data;
  } catch {
    return { ok: false, error: NETWORK_ERROR_MSG };
  }
}

export async function fetchCurrentUser(token: string): Promise<AuthMeResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      clearAuthSession();
      return { ok: false, error: 'Sesión expirada.' };
    }
    const data = (await res.json()) as AuthMeResponse;
    if (data.ok) {
      saveAuthSession(token, data.user);
    }
    return data;
  } catch {
    return { ok: false, error: NETWORK_ERROR_MSG };
  }
}

export async function updateAccountProfile(
  token: string,
  patch: Partial<Pick<PlayerProfile, 'avatarId' | 'kitColor' | 'characterId' | 'racketId'>>,
): Promise<AuthMeResponse> {
  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as AuthMeResponse;
    if (data.ok) {
      saveAuthSession(token, data.user);
    }
    return data;
  } catch {
    return { ok: false, error: NETWORK_ERROR_MSG };
  }
}
