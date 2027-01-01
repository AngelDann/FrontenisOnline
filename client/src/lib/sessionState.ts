import {
  resolveBallType,
  resolvePlayTier,
  type MatchConfig,
  type MatchState,
  type PersistedPracticeConfig,
  type PersistedTutorialState,
} from '@frontenis/shared';

export type PersistedScreen =
  | 'menu'
  | 'locker'
  | 'lobby'
  | 'playing_local'
  | 'playing_practice'
  | 'playing_tutorial'
  | 'playing_online';

export type PersistedLockerTab = 'character' | 'racket' | 'court';

export interface PersistedLobbyDraft {
  mode: '1v1' | '2v2';
  ruleSet: 'olimpico' | 'preolimpico';
  ballType: MatchConfig['ballType'];
  format: MatchConfig['format'];
  timeLimitSec: number;
  isPublic: boolean;
  allowQueue: boolean;
  maxOccupancy: number;
  joinCode: string;
}

export interface BrowserSessionState {
  screen: PersistedScreen;
  activeRoomCode: string | null;
  lockerTab: PersistedLockerTab;
  lockerReturn: 'menu' | 'lobby';
  lastSoloConfig: MatchConfig;
  practiceConfig: PersistedPracticeConfig;
  tutorial: PersistedTutorialState;
  lobbyDraft: PersistedLobbyDraft;
  updatedAt: number;
}

interface StoredLocalMatch {
  state: MatchState;
  updatedAt: number;
}

const SESSION_STATE_KEY = 'frontenis_nav_state_v1';
const LOCAL_MATCH_KEY = 'frontenis_local_match_v1';
const ACTIVE_ROOM_COOKIE = 'frontenis_room';

const ACTIVE_ROOM_MAX_AGE_MS = 30 * 60 * 1000; // 30 min
const LOCAL_MATCH_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 h

export const DEFAULT_SOLO_CONFIG: MatchConfig = {
  mode: '1v1',
  playTier: 'casual',
  ruleSet: 'olimpico',
  ballType: 'preolimpica',
  format: 'quick7',
  botDifficulty: 'medio',
  timeLimitSec: 0,
};

export const DEFAULT_PRACTICE_CONFIG: PersistedPracticeConfig = {
  subMode: 'wall',
  drill: 'mixed',
  difficulty: 'medio',
  ruleSet: 'olimpico',
  ballType: 'preolimpica',
};

export const DEFAULT_LOBBY_DRAFT: PersistedLobbyDraft = {
  mode: '1v1',
  ruleSet: 'olimpico',
  ballType: 'preolimpica',
  format: 'quick7',
  timeLimitSec: 0,
  isPublic: true,
  allowQueue: true,
  maxOccupancy: 8,
  joinCode: '',
};

function readCookie(name: string): string | null {
  try {
    const prefix = `${name}=`;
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

function writeCookie(name: string, value: string, maxAgeSec: number): void {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax${secure}`;
  } catch {
    // ignore
  }
}

function deleteCookie(name: string): void {
  try {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {
    // ignore
  }
}

export function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length >= 3 && clean.length <= 8 ? clean : null;
}

export function sanitizeMatchConfig(raw: unknown, fallback = DEFAULT_SOLO_CONFIG): MatchConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const c = raw as Partial<MatchConfig>;
  return {
    mode: c.mode === '2v2' ? '2v2' : '1v1',
    playTier: resolvePlayTier(c.playTier ?? fallback.playTier),
    ruleSet: c.ruleSet === 'preolimpico' ? 'preolimpico' : 'olimpico',
    ballType: resolveBallType(c.ballType ?? fallback.ballType),
    format:
      c.format === 'set15' || c.format === 'official_bo3' ? c.format : 'quick7',
    botDifficulty:
      c.botDifficulty === 'facil' || c.botDifficulty === 'dificil'
        ? c.botDifficulty
        : 'medio',
    timeLimitSec:
      typeof c.timeLimitSec === 'number' && Number.isFinite(c.timeLimitSec)
        ? Math.max(0, Math.min(3600, Math.round(c.timeLimitSec)))
        : 0,
  };
}

export function sanitizePracticeConfig(
  raw: unknown,
  fallback = DEFAULT_PRACTICE_CONFIG,
): PersistedPracticeConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const p = raw as Partial<PersistedPracticeConfig>;
  return {
    subMode: p.subMode === 'machine' || p.subMode === 'bot' ? p.subMode : 'wall',
    drill:
      p.drill === 'low' || p.drill === 'high' || p.drill === 'fast'
        ? p.drill
        : 'mixed',
    difficulty:
      p.difficulty === 'facil' || p.difficulty === 'dificil'
        ? p.difficulty
        : 'medio',
    ruleSet: p.ruleSet === 'preolimpico' ? 'preolimpico' : 'olimpico',
    ballType: resolveBallType(p.ballType ?? fallback.ballType),
  };
}

export function sanitizeLobbyDraft(raw: unknown): PersistedLobbyDraft {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LOBBY_DRAFT };
  const d = raw as Partial<PersistedLobbyDraft>;
  return {
    mode: d.mode === '2v2' ? '2v2' : '1v1',
    ruleSet: d.ruleSet === 'preolimpico' ? 'preolimpico' : 'olimpico',
    ballType: resolveBallType(d.ballType),
    format:
      d.format === 'set15' || d.format === 'official_bo3' ? d.format : 'quick7',
    timeLimitSec:
      typeof d.timeLimitSec === 'number' && Number.isFinite(d.timeLimitSec)
        ? Math.max(0, Math.min(3600, Math.round(d.timeLimitSec)))
        : 0,
    isPublic: d.isPublic !== false,
    allowQueue: d.allowQueue !== false,
    maxOccupancy:
      typeof d.maxOccupancy === 'number' && Number.isFinite(d.maxOccupancy)
        ? Math.min(16, Math.max(2, Math.round(d.maxOccupancy)))
        : 8,
    joinCode: typeof d.joinCode === 'string' ? d.joinCode.toUpperCase().slice(0, 6) : '',
  };
}

function isValidScreen(val: unknown): val is PersistedScreen {
  return (
    val === 'menu' ||
    val === 'locker' ||
    val === 'lobby' ||
    val === 'playing_local' ||
    val === 'playing_practice' ||
    val === 'playing_tutorial' ||
    val === 'playing_online'
  );
}

function isValidLockerTab(val: unknown): val is PersistedLockerTab {
  return val === 'character' || val === 'racket' || val === 'court';
}

export function defaultSessionState(): BrowserSessionState {
  return {
    screen: 'menu',
    activeRoomCode: null,
    lockerTab: 'character',
    lockerReturn: 'menu',
    lastSoloConfig: { ...DEFAULT_SOLO_CONFIG },
    practiceConfig: { ...DEFAULT_PRACTICE_CONFIG },
    tutorial: { stepIdx: 0, completed: false },
    lobbyDraft: { ...DEFAULT_LOBBY_DRAFT },
    updatedAt: 0,
  };
}

export function loadSessionState(): BrowserSessionState {
  const base = defaultSessionState();
  try {
    const raw =
      sessionStorage.getItem(SESSION_STATE_KEY) ??
      localStorage.getItem(SESSION_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrowserSessionState>;
      const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
      const roomCodeFresh =
        updatedAt > 0 && Date.now() - updatedAt <= ACTIVE_ROOM_MAX_AGE_MS;
      const activeRoomCode = roomCodeFresh
        ? sanitizeRoomCode(parsed.activeRoomCode)
        : null;
      const parsedScreen = isValidScreen(parsed.screen) ? parsed.screen : 'menu';
      const resolvedScreen: PersistedScreen =
        parsedScreen === 'playing_online' && !activeRoomCode ? 'menu' : parsedScreen;

      return {
        screen: resolvedScreen,
        activeRoomCode: activeRoomCode ?? sanitizeRoomCode(readCookie(ACTIVE_ROOM_COOKIE)),
        lockerTab: isValidLockerTab(parsed.lockerTab) ? parsed.lockerTab : 'character',
        lockerReturn: parsed.lockerReturn === 'lobby' ? 'lobby' : 'menu',
        lastSoloConfig: sanitizeMatchConfig(parsed.lastSoloConfig),
        practiceConfig: sanitizePracticeConfig(parsed.practiceConfig),
        tutorial: {
          stepIdx:
            typeof parsed.tutorial?.stepIdx === 'number' &&
            Number.isInteger(parsed.tutorial.stepIdx)
              ? Math.max(0, Math.min(50, parsed.tutorial.stepIdx))
              : 0,
          completed: parsed.tutorial?.completed === true,
        },
        lobbyDraft: sanitizeLobbyDraft(parsed.lobbyDraft),
        updatedAt,
      };
    }
  } catch {
    // ignore storage errors
  }
  const cookieRoom = sanitizeRoomCode(readCookie(ACTIVE_ROOM_COOKIE));
  if (cookieRoom) {
    base.activeRoomCode = cookieRoom;
  }
  return base;
}

export function saveSessionState(state: BrowserSessionState): void {
  try {
    const payload: BrowserSessionState = {
      ...state,
      activeRoomCode: sanitizeRoomCode(state.activeRoomCode),
      updatedAt: Date.now(),
    };
    const raw = JSON.stringify(payload);
    sessionStorage.setItem(SESSION_STATE_KEY, raw);
    localStorage.setItem(SESSION_STATE_KEY, raw);
    if (payload.activeRoomCode) {
      writeCookie(ACTIVE_ROOM_COOKIE, payload.activeRoomCode, Math.floor(ACTIVE_ROOM_MAX_AGE_MS / 1000));
    } else {
      deleteCookie(ACTIVE_ROOM_COOKIE);
    }
  } catch {
    // ignore storage errors
  }
}

export function patchSessionState(
  patch: Partial<Omit<BrowserSessionState, 'updatedAt'>>,
): BrowserSessionState {
  const next: BrowserSessionState = {
    ...loadSessionState(),
    ...patch,
    updatedAt: Date.now(),
  };
  saveSessionState(next);
  return next;
}

export function clearActiveRoomCode(): void {
  patchSessionState({ activeRoomCode: null });
}

export function saveLocalMatchSnapshot(state: MatchState): void {
  try {
    if (state.phase === 'match_over') {
      clearLocalMatchSnapshot();
      return;
    }
    const payload: StoredLocalMatch = {
      state,
      updatedAt: Date.now(),
    };
    const raw = JSON.stringify(payload);
    sessionStorage.setItem(LOCAL_MATCH_KEY, raw);
    localStorage.setItem(LOCAL_MATCH_KEY, raw);
  } catch {
    // ignore storage errors
  }
}

export function loadLocalMatchSnapshot(): MatchState | null {
  try {
    const raw =
      sessionStorage.getItem(LOCAL_MATCH_KEY) ??
      localStorage.getItem(LOCAL_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLocalMatch>;
    if (!parsed || typeof parsed.updatedAt !== 'number' || !parsed.state) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > LOCAL_MATCH_MAX_AGE_MS) {
      clearLocalMatchSnapshot();
      return null;
    }
    if (
      !Array.isArray(parsed.state.players) ||
      parsed.state.players.length === 0 ||
      !parsed.state.ball ||
      !parsed.state.config ||
      parsed.state.phase === 'match_over'
    ) {
      return null;
    }
    return parsed.state;
  } catch {
    return null;
  }
}

export function clearLocalMatchSnapshot(): void {
  try {
    sessionStorage.removeItem(LOCAL_MATCH_KEY);
    localStorage.removeItem(LOCAL_MATCH_KEY);
  } catch {
    // ignore
  }
}
