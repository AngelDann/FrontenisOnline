import {
  resolveCharacterId,
  resolveRacketId,
  type AuthUser,
  type CharacterId,
  type CheckUsernameResponse,
  type RacketId,
} from '@frontenis/shared';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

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

interface UsersFilePayload {
  version: 1;
  users: StoredUser[];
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

const USERNAME_MIN = 3;
const USERNAME_MAX = 18;
const PASSWORD_MIN = 4;
const PASSWORD_MAX = 72;
const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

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
  private readonly dataDir: string;
  private readonly usersFile: string;
  private readonly secret: string;
  private readonly byId = new Map<string, StoredUser>();
  private readonly byUsernameLower = new Map<string, StoredUser>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.usersFile = path.join(dataDir, 'users.json');
    mkdirSync(dataDir, { recursive: true });
    this.secret = this.loadOrCreateSecret();
    this.loadFromDisk();
  }

  private loadOrCreateSecret(): string {
    if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
      return process.env.AUTH_SECRET.trim();
    }
    const secretFile = path.join(this.dataDir, 'auth-secret.txt');
    if (existsSync(secretFile)) {
      const existing = readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 16) return existing;
    }
    const generated = randomBytes(32).toString('hex');
    writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  }

  private loadFromDisk(): void {
    if (!existsSync(this.usersFile)) return;
    try {
      const raw = readFileSync(this.usersFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<UsersFilePayload>;
      if (!Array.isArray(parsed.users)) return;
      for (const u of parsed.users) {
        if (!u || typeof u.id !== 'string' || typeof u.username !== 'string') continue;
        const normalized: StoredUser = {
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
        };
        this.byId.set(normalized.id, normalized);
        this.byUsernameLower.set(normalized.usernameLower, normalized);
      }
    } catch (err) {
      console.error('[UserStore] Error cargando users.json:', err);
    }
  }

  private persist(): Promise<void> {
    const payload: UsersFilePayload = {
      version: 1,
      users: Array.from(this.byId.values()),
    };
    const json = JSON.stringify(payload, null, 2);
    const tmpFile = `${this.usersFile}.tmp`;

    this.writeQueue = this.writeQueue
      .then(async () => {
        await writeFile(tmpFile, json, 'utf8');
        await rename(tmpFile, this.usersFile);
      })
      .catch((err) => {
        console.error('[UserStore] Error guardando users.json:', err);
      });

    return this.writeQueue;
  }

  public getUserCount(): number {
    return this.byId.size;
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
    if (this.byUsernameLower.has(lower)) {
      return { available: false, reason: 'Ese nombre de usuario ya está registrado.' };
    }
    return { available: true };
  }

  public signToken(user: StoredUser): string {
    const now = Date.now();
    const payload: TokenPayload = {
      sub: user.id,
      u: user.username,
      iat: now,
      exp: now + TOKEN_TTL_MS,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  public verifyToken(token: string | null | undefined): AuthUser | null {
    if (!token || typeof token !== 'string') return null;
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
      const stored = this.byId.get(payload.sub);
      if (!stored) return null;
      return toPublicUser(stored);
    } catch {
      return null;
    }
  }

  public async register(
    usernameRaw: unknown,
    passwordRaw: unknown,
    initialProfile?: ProfilePatch,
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
    if (this.byUsernameLower.has(lower)) {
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

    this.byId.set(stored.id, stored);
    this.byUsernameLower.set(lower, stored);
    await this.persist();

    return {
      ok: true,
      token: this.signToken(stored),
      user: toPublicUser(stored),
    };
  }

  public login(
    usernameRaw: unknown,
    passwordRaw: unknown,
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

    const stored = this.byUsernameLower.get(lower);
    if (!stored || !verifyPassword(passwordRaw, stored.passwordSalt, stored.passwordHash)) {
      return { ok: false, status: 401, error: 'Usuario o contraseña incorrectos.' };
    }

    return {
      ok: true,
      token: this.signToken(stored),
      user: toPublicUser(stored),
    };
  }

  public async updateProfile(userId: string, patch: ProfilePatch): Promise<AuthUser | null> {
    const stored = this.byId.get(userId);
    if (!stored) return null;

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

    await this.persist();
    return toPublicUser(stored);
  }
}
