import {
  resolveBallType,
  resolveCharacterId,
  resolvePlayTier,
  resolveRacketId,
  type AuthUser,
  type CharacterId,
  type CheckUsernameResponse,
  type MatchConfig,
  type PersistedPracticeConfig,
  type PersistedTutorialState,
  type PersistedUserState,
  type RacketId,
} from '@frontenis/shared';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { SqliteDatabase } from './database.js';

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  avatarId: number;
  kitColor: string;
  characterId: CharacterId;
  racketId: RacketId;
  createdAt: number;
}

interface UserRow {
  id: string;
  username: string;
  username_lower: string;
  password_salt: string;
  password_hash: string;
  avatar_id: number;
  kit_color: string;
  character_id: string;
  racket_id: string;
  created_at: number;
}

interface UsersFilePayload {
  version: 1;
  users: Partial<StoredUser>[];
}

export interface ProfilePatch {
  avatarId?: number;
  kitColor?: string;
  characterId?: string;
  racketId?: string;
}

interface TokenPayload {
  sub: string;
  u: string;
  iat: number;
  exp: number;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
  user_agent: string | null;
}

interface UserStateRow {
  user_id: string;
  state_json: string;
  updated_at: number;
}

const USERNAME_MIN = 3;
const USERNAME_MAX = 18;
const PASSWORD_MIN = 4;
const PASSWORD_MAX = 72;
const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000; // 5 min
const MAX_USER_STATE_BYTES = 64 * 1024;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sanitizeRoomCode(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!trimmed) return null;
  return trimmed.slice(0, 8);
}

function sanitizeMatchConfig(raw: unknown): MatchConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as Partial<MatchConfig>;
  const mode = c.mode === '2v2' ? '2v2' : '1v1';
  const ruleSet = c.ruleSet === 'preolimpico' ? 'preolimpico' : 'olimpico';
  const format =
    c.format === 'set15' || c.format === 'official_bo3' ? c.format : 'quick7';
  const botDifficulty =
    c.botDifficulty === 'facil' || c.botDifficulty === 'dificil'
      ? c.botDifficulty
      : 'medio';
  const timeLimitSec =
    typeof c.timeLimitSec === 'number' && Number.isFinite(c.timeLimitSec)
      ? Math.max(0, Math.min(3600, Math.round(c.timeLimitSec)))
      : 0;
  return {
    mode,
    playTier: resolvePlayTier(c.playTier),
    ruleSet,
    format,
    botDifficulty,
    ballType: resolveBallType(c.ballType),
    timeLimitSec,
  };
}

function sanitizePracticeConfig(raw: unknown): PersistedPracticeConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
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
    ballType: resolveBallType(p.ballType),
  };
}

function sanitizeTutorialState(raw: unknown): PersistedTutorialState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Partial<PersistedTutorialState>;
  const stepIdx =
    typeof t.stepIdx === 'number' && Number.isInteger(t.stepIdx)
      ? Math.max(0, Math.min(50, t.stepIdx))
      : 0;
  return {
    stepIdx,
    completed: t.completed === true,
  };
}

function sanitizeUserStatePatch(raw: unknown): PersistedUserState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const out: PersistedUserState = {};
  if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
    out.settings = obj.settings as Record<string, unknown>;
  }
  const solo = sanitizeMatchConfig(obj.lastSoloConfig);
  if (solo) out.lastSoloConfig = solo;
  const practice = sanitizePracticeConfig(obj.practiceConfig);
  if (practice) out.practiceConfig = practice;
  const tut = sanitizeTutorialState(obj.tutorial);
  if (tut) out.tutorial = tut;
  const roomCode = sanitizeRoomCode(obj.lastRoomCode);
  if (roomCode !== undefined) out.lastRoomCode = roomCode;
  return out;
}

const VALID_KIT_COLORS = new Set(['dark', 'white', 'emerald', 'crimson', 'sky', 'amber']);

function sanitizeAvatarId(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 5) {
    return val;
  }
  return fallback;
}

function sanitizeKitColor(val: unknown, fallback = 'dark'): string {
  if (typeof val === 'string' && VALID_KIT_COLORS.has(val)) {
    return val;
  }
  return fallback;
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function rowToStoredUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    username: row.username,
    usernameLower: row.username_lower,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    avatarId: sanitizeAvatarId(row.avatar_id, 0),
    kitColor: sanitizeKitColor(row.kit_color, 'dark'),
    characterId: resolveCharacterId(row.character_id),
    racketId: resolveRacketId(row.racket_id),
    createdAt: row.created_at,
  };
}

function toPublicUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    username: u.username,
    avatarId: u.avatarId,
    kitColor: u.kitColor,
    characterId: resolveCharacterId(u.characterId),
    racketId: resolveRacketId(u.racketId),
    createdAt: u.createdAt,
  };
}

export class UserStore {
  private readonly db: SqliteDatabase;
  private readonly legacyDataDir?: string;
  private readonly secret: string;

  private readonly stmtGetMeta;
  private readonly stmtSetMeta;
  private readonly stmtCount;
  private readonly stmtById;
  private readonly stmtByUsernameLower;
  private readonly stmtInsert;
  private readonly stmtInsertIgnore;
  private readonly stmtUpdateProfile;
  private readonly stmtInsertSession;
  private readonly stmtGetSession;
  private readonly stmtTouchSession;
  private readonly stmtDeleteSession;
  private readonly stmtPruneSessions;
  private readonly stmtGetUserState;
  private readonly stmtUpsertUserState;

  constructor(db: SqliteDatabase, legacyDataDir?: string) {
    this.db = db;
    this.legacyDataDir = legacyDataDir;

    this.stmtGetMeta = db.prepare<[string], { value: string }>('SELECT value FROM meta WHERE key = ?');
    this.stmtSetMeta = db.prepare<[string, string]>(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    );
    this.stmtCount = db.prepare<[], { count: number }>('SELECT COUNT(*) AS count FROM users');
    this.stmtById = db.prepare<[string], UserRow>('SELECT * FROM users WHERE id = ?');
    this.stmtByUsernameLower = db.prepare<[string], UserRow>('SELECT * FROM users WHERE username_lower = ?');
    this.stmtInsert = db.prepare(
      `INSERT INTO users (
        id, username, username_lower, password_salt, password_hash,
        avatar_id, kit_color, character_id, racket_id, created_at
      ) VALUES (
        @id, @username, @usernameLower, @passwordSalt, @passwordHash,
        @avatarId, @kitColor, @characterId, @racketId, @createdAt
      )`,
    );
    this.stmtInsertIgnore = db.prepare(
      `INSERT OR IGNORE INTO users (
        id, username, username_lower, password_salt, password_hash,
        avatar_id, kit_color, character_id, racket_id, created_at
      ) VALUES (
        @id, @username, @usernameLower, @passwordSalt, @passwordHash,
        @avatarId, @kitColor, @characterId, @racketId, @createdAt
      )`,
    );
    this.stmtUpdateProfile = db.prepare(
      `UPDATE users
       SET avatar_id = @avatarId,
           kit_color = @kitColor,
           character_id = @characterId,
           racket_id = @racketId
       WHERE id = @id`,
    );
    this.stmtInsertSession = db.prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at, user_agent)
       VALUES (@tokenHash, @userId, @createdAt, @lastSeenAt, @expiresAt, @userAgent)`,
    );
    this.stmtGetSession = db.prepare<[string], SessionRow>(
      'SELECT * FROM sessions WHERE token_hash = ?',
    );
    this.stmtTouchSession = db.prepare<[number, number, string]>(
      'UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?',
    );
    this.stmtDeleteSession = db.prepare<[string]>(
      'DELETE FROM sessions WHERE token_hash = ?',
    );
    this.stmtPruneSessions = db.prepare<[number]>(
      'DELETE FROM sessions WHERE expires_at <= ?',
    );
    this.stmtGetUserState = db.prepare<[string], UserStateRow>(
      'SELECT * FROM user_state WHERE user_id = ?',
    );
    this.stmtUpsertUserState = db.prepare(
      `INSERT INTO user_state (user_id, state_json, updated_at)
       VALUES (@userId, @stateJson, @updatedAt)
       ON CONFLICT(user_id) DO UPDATE SET
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
    );

    this.secret = this.loadOrCreateSecret();
    this.migrateLegacyUsersJson();
    this.pruneExpiredSessions();
  }

  private loadOrCreateSecret(): string {
    if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
      return process.env.AUTH_SECRET.trim();
    }

    const stored = this.stmtGetMeta.get('auth_secret');
    if (stored && stored.value.length >= 16) {
      return stored.value;
    }

    if (this.legacyDataDir) {
      const secretFile = path.join(this.legacyDataDir, 'auth-secret.txt');
      if (existsSync(secretFile)) {
        const legacy = readFileSync(secretFile, 'utf8').trim();
        if (legacy.length >= 16) {
          this.stmtSetMeta.run('auth_secret', legacy);
          return legacy;
        }
      }
    }

    const generated = randomBytes(32).toString('hex');
    this.stmtSetMeta.run('auth_secret', generated);
    return generated;
  }

  private migrateLegacyUsersJson(): void {
    if (!this.legacyDataDir) return;
    if (this.stmtGetMeta.get('migrated_users_json')?.value === '1') return;

    const usersFile = path.join(this.legacyDataDir, 'users.json');
    if (!existsSync(usersFile)) return;

    try {
      const raw = readFileSync(usersFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<UsersFilePayload>;
      if (!Array.isArray(parsed.users)) return;

      const migrate = this.db.transaction((rows: Partial<StoredUser>[]) => {
        for (const u of rows) {
          if (
            !u ||
            typeof u.id !== 'string' ||
            typeof u.username !== 'string' ||
            typeof u.passwordSalt !== 'string' ||
            typeof u.passwordHash !== 'string'
          ) {
            continue;
          }
          this.stmtInsertIgnore.run({
            id: u.id,
            username: u.username,
            usernameLower: u.username.toLowerCase(),
            passwordSalt: u.passwordSalt,
            passwordHash: u.passwordHash,
            avatarId: sanitizeAvatarId(u.avatarId, 0),
            kitColor: sanitizeKitColor(u.kitColor, 'dark'),
            characterId: resolveCharacterId(u.characterId),
            racketId: resolveRacketId(u.racketId),
            createdAt: typeof u.createdAt === 'number' ? u.createdAt : Date.now(),
          });
        }
        this.stmtSetMeta.run('migrated_users_json', '1');
      });

      migrate(parsed.users);
      console.log(`[UserStore] Migración de users.json a SQLite completada (${parsed.users.length} registros revisados).`);
    } catch (err) {
      console.error('[UserStore] Error migrando users.json a SQLite:', err);
    }
  }

  public getUserCount(): number {
    return this.stmtCount.get()?.count ?? 0;
  }

  public validateUsername(raw: unknown): { ok: true; username: string } | { ok: false; error: string } {
    if (typeof raw !== 'string') {
      return { ok: false, error: 'Ingresa un nombre de usuario.' };
    }
    const username = raw.trim();
    if (username.length < USERNAME_MIN) {
      return { ok: false, error: `El usuario debe tener al menos ${USERNAME_MIN} caracteres.` };
    }
    if (username.length > USERNAME_MAX) {
      return { ok: false, error: `El usuario no puede superar ${USERNAME_MAX} caracteres.` };
    }
    if (!USERNAME_REGEX.test(username)) {
      return {
        ok: false,
        error: 'Usa solo letras, números, guion (-) o guion bajo (_), sin espacios.',
      };
    }
    return { ok: true, username };
  }

  public validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
    if (typeof raw !== 'string') {
      return { ok: false, error: 'Ingresa una contraseña.' };
    }
    if (raw.length < PASSWORD_MIN) {
      return { ok: false, error: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.` };
    }
    if (raw.length > PASSWORD_MAX) {
      return { ok: false, error: `La contraseña no puede superar ${PASSWORD_MAX} caracteres.` };
    }
    return { ok: true, password: raw };
  }

  public checkUsername(raw: unknown): CheckUsernameResponse {
    const valid = this.validateUsername(raw);
    if (!valid.ok) {
      return { available: false, reason: valid.error };
    }
    const lower = valid.username.toLowerCase();
    if (this.stmtByUsernameLower.get(lower)) {
      return { available: false, reason: 'Ese nombre de usuario ya está registrado.' };
    }
    return { available: true };
  }

  public createSession(userId: string, userAgent?: string): string {
    const now = Date.now();
    const token = `ses_${randomBytes(32).toString('base64url')}`;
    const tokenHash = hashToken(token);
    const ua =
      typeof userAgent === 'string' && userAgent.trim()
        ? userAgent.trim().slice(0, 200)
        : null;
    this.stmtInsertSession.run({
      tokenHash,
      userId,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + SESSION_TTL_MS,
      userAgent: ua,
    });
    return token;
  }

  public revokeToken(token: string | null | undefined): void {
    if (!token || typeof token !== 'string') return;
    this.stmtDeleteSession.run(hashToken(token));
  }

  public pruneExpiredSessions(): number {
    const info = this.stmtPruneSessions.run(Date.now());
    return info.changes;
  }

  public signToken(user: StoredUser): string {
    const now = Date.now();
    const payload: TokenPayload = {
      sub: user.id,
      u: user.username,
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  public verifyToken(
    token: string | null | undefined,
    opts?: { touch?: boolean },
  ): AuthUser | null {
    return this.verifyTokenWithMeta(token, opts)?.user ?? null;
  }

  public verifyTokenWithMeta(
    token: string | null | undefined,
    opts?: { touch?: boolean },
  ): { user: AuthUser; isLegacy: boolean } | null {
    if (!token || typeof token !== 'string') return null;

    // 1. Token de sesión persistido en SQLite (revocable y con expiración deslizante)
    if (token.startsWith('ses_')) {
      const tokenHash = hashToken(token);
      const session = this.stmtGetSession.get(tokenHash);
      if (!session) return null;
      const now = Date.now();
      if (now >= session.expires_at) {
        this.stmtDeleteSession.run(tokenHash);
        return null;
      }
      const row = this.stmtById.get(session.user_id);
      if (!row) {
        this.stmtDeleteSession.run(tokenHash);
        return null;
      }
      if (opts?.touch !== false && now - session.last_seen_at >= SESSION_TOUCH_INTERVAL_MS) {
        this.stmtTouchSession.run(now, now + SESSION_TTL_MS, tokenHash);
      }
      return { user: toPublicUser(rowToStoredUser(row)), isLegacy: false };
    }

    // 2. Retrocompatibilidad con tokens HMAC antiguos (se actualizan a sesión SQLite en /api/auth/me)
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    if (!body || !sig) return null;

    const expectedSig = createHmac('sha256', this.secret).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<TokenPayload>;
      if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') return null;
      if (Date.now() > payload.exp) return null;
      const row = this.stmtById.get(payload.sub);
      if (!row) return null;
      return { user: toPublicUser(rowToStoredUser(row)), isLegacy: true };
    } catch {
      return null;
    }
  }

  public getUserState(userId: string): PersistedUserState | null {
    const row = this.stmtGetUserState.get(userId);
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.state_json) as unknown;
      const clean = sanitizeUserStatePatch(parsed);
      if (!clean) return null;
      return { ...clean, updatedAt: row.updated_at };
    } catch {
      return null;
    }
  }

  public saveUserState(userId: string, patchRaw: unknown): PersistedUserState | null {
    const patch = sanitizeUserStatePatch(patchRaw);
    if (!patch) return null;
    const existing = this.getUserState(userId) ?? {};
    const merged: PersistedUserState = {
      ...existing,
      ...patch,
    };
    if (patch.settings && existing.settings) {
      merged.settings = { ...existing.settings, ...patch.settings };
    }
    const { updatedAt: _drop, ...payloadWithoutTs } = merged;
    const serialized = JSON.stringify(payloadWithoutTs);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_USER_STATE_BYTES) {
      return null;
    }
    const now = Date.now();
    this.stmtUpsertUserState.run({
      userId,
      stateJson: serialized,
      updatedAt: now,
    });
    return { ...payloadWithoutTs, updatedAt: now };
  }

  public async register(
    usernameRaw: unknown,
    passwordRaw: unknown,
    initialProfile?: ProfilePatch,
    userAgent?: string,
  ): Promise<
    | { ok: true; token: string; user: AuthUser }
    | { ok: false; status: number; error: string }
  > {
    const uCheck = this.validateUsername(usernameRaw);
    if (!uCheck.ok) {
      return { ok: false, status: 400, error: uCheck.error };
    }
    const pCheck = this.validatePassword(passwordRaw);
    if (!pCheck.ok) {
      return { ok: false, status: 400, error: pCheck.error };
    }

    const lower = uCheck.username.toLowerCase();
    if (this.stmtByUsernameLower.get(lower)) {
      return { ok: false, status: 409, error: 'Ese nombre de usuario ya está registrado.' };
    }

    const salt = randomBytes(16).toString('hex');
    const stored: StoredUser = {
      id: `usr_${randomBytes(8).toString('hex')}`,
      username: uCheck.username,
      usernameLower: lower,
      passwordSalt: salt,
      passwordHash: hashPassword(pCheck.password, salt),
      avatarId: sanitizeAvatarId(initialProfile?.avatarId, Math.floor(Math.random() * 6)),
      kitColor: sanitizeKitColor(initialProfile?.kitColor, 'dark'),
      characterId: resolveCharacterId(initialProfile?.characterId),
      racketId: resolveRacketId(initialProfile?.racketId),
      createdAt: Date.now(),
    };

    try {
      this.stmtInsert.run(stored);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return { ok: false, status: 409, error: 'Ese nombre de usuario ya está registrado.' };
      }
      throw err;
    }

    return {
      ok: true,
      token: this.createSession(stored.id, userAgent),
      user: toPublicUser(stored),
    };
  }

  public login(
    usernameRaw: unknown,
    passwordRaw: unknown,
    userAgent?: string,
  ):
    | { ok: true; token: string; user: AuthUser }
    | { ok: false; status: number; error: string } {
    if (typeof usernameRaw !== 'string' || typeof passwordRaw !== 'string') {
      return { ok: false, status: 400, error: 'Ingresa tu usuario y contraseña.' };
    }
    const lower = usernameRaw.trim().toLowerCase();
    if (!lower || !passwordRaw) {
      return { ok: false, status: 400, error: 'Ingresa tu usuario y contraseña.' };
    }

    const row = this.stmtByUsernameLower.get(lower);
    if (!row) {
      return { ok: false, status: 401, error: 'Usuario o contraseña incorrectos.' };
    }
    const stored = rowToStoredUser(row);
    if (!verifyPassword(passwordRaw, stored.passwordSalt, stored.passwordHash)) {
      return { ok: false, status: 401, error: 'Usuario o contraseña incorrectos.' };
    }

    return {
      ok: true,
      token: this.createSession(stored.id, userAgent),
      user: toPublicUser(stored),
    };
  }

  public async updateProfile(userId: string, patch: ProfilePatch): Promise<AuthUser | null> {
    const row = this.stmtById.get(userId);
    if (!row) return null;
    const stored = rowToStoredUser(row);

    if (patch.avatarId !== undefined) {
      stored.avatarId = sanitizeAvatarId(patch.avatarId, stored.avatarId);
    }
    if (patch.kitColor !== undefined) {
      stored.kitColor = sanitizeKitColor(patch.kitColor, stored.kitColor);
    }
    if (patch.characterId !== undefined) {
      stored.characterId = resolveCharacterId(patch.characterId);
    }
    if (patch.racketId !== undefined) {
      stored.racketId = resolveRacketId(patch.racketId);
    }

    this.stmtUpdateProfile.run({
      id: stored.id,
      avatarId: stored.avatarId,
      kitColor: stored.kitColor,
      characterId: stored.characterId,
      racketId: stored.racketId,
    });

    return toPublicUser(stored);
  }
}
