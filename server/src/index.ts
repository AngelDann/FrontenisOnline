import cors from 'cors';
import express from 'express';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  resolvePlayTier,
  type AuthUser,
  type ClientToServerEvents,
  type LeaderboardFilter,
  type LeaderboardSort,
  type PlayerRankingUpdate,
  type ServerToClientEvents,
} from '@frontenis/shared';
import { openDatabase } from './database.js';
import { LeaderboardStore } from './leaderboardStore.js';
import { RoomManager } from './roomManager.js';
import { SESSION_TTL_MS, UserStore, type ProfilePatch } from './userStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '128kb' }));

const httpServer = createServer(app);
// Desactivar algoritmo de Nagle (TCP_NODELAY) para eliminar retrasos de ~40 ms en paquetes pequeños en tiempo real
httpServer.on('connection', (tcpSocket) => {
  tcpSocket.setNoDelay(true);
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
  // Evitar compresión zlib por paquete en snapshots de 30 Hz (baja latencia y CPU del servidor)
  perMessageDeflate: false,
  httpCompression: false,
  pingInterval: 10000,
  pingTimeout: 8000,
});

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '../data');
const database = openDatabase(dataDir);
const userStore = new UserStore(database.db, dataDir);
const leaderboardStore = new LeaderboardStore(database.db, dataDir);

const roomManager = new RoomManager(io, (result) => {
  const updates: Record<string, PlayerRankingUpdate> = {};
  const playTier = resolvePlayTier(result.config.playTier);
  // Solo las partidas competitivas online generan puntos de ranking
  if (playTier !== 'competitive') {
    return updates;
  }
  // No contar puntos de ELO si el equipo rival está compuesto únicamente por COM bots
  const teamsWithHumans = new Set(result.humanParticipants.map((hp) => hp.team));
  if (teamsWithHumans.size < 2) {
    return updates;
  }
  // Abandono (W.O.): el compañero que se queda en el equipo que pierde no recibe penalización
  const abandoned = new Set(result.abandonedIds ?? []);
  const abandonerTeams = new Set(
    result.humanParticipants.filter((hp) => abandoned.has(hp.profile.id)).map((hp) => hp.team),
  );
  for (const hp of result.humanParticipants) {
    if (
      result.forfeit &&
      !abandoned.has(hp.profile.id) &&
      abandonerTeams.has(hp.team) &&
      hp.team !== result.winner
    ) {
      continue;
    }
    const pStats = result.playerStats[hp.profile.id];
    if (!pStats) continue;
    const isRegistered = hp.profile.isGuest === false || hp.profile.id.startsWith('usr_');
    const { update } = leaderboardStore.recordPlayerMatch({
      playerId: hp.profile.id,
      nickname: hp.profile.nickname,
      avatarId: hp.profile.avatarId,
      characterId: hp.profile.characterId,
      racketId: hp.profile.racketId,
      isRegistered,
      won: hp.team === result.winner,
      isOnline: true,
      playTier,
      format: result.config.format,
      botDifficulty: result.config.botDifficulty,
      setsWon: result.setsWon[hp.team],
      pointsScored: result.teamPoints[hp.team],
      stats: pStats,
    });
    updates[hp.profile.id] = update;
  }
  return updates;
});

const SESSION_COOKIE_NAME = 'frontenis_session';
const SESSION_COOKIE_MAX_AGE_SEC = Math.floor(SESSION_TTL_MS / 1000);

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

function setSessionCookie(res: express.Response, req: express.Request, token: string): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res: express.Response, req: express.Request): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

function extractSessionToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function getUserAgent(req: express.Request): string | undefined {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua : undefined;
}

// Limpieza periódica de sesiones expiradas en SQLite
setInterval(() => {
  userStore.pruneExpiredSessions();
}, 60 * 60 * 1000).unref();

const clientDist = path.resolve(__dirname, '../../client/dist');

let cachedBuildId: string | null = process.env.BUILD_ID?.trim() || null;
let cachedBuildMtimeMs = -1;

function getCurrentBuildId(): string | null {
  try {
    const versionPath = path.join(clientDist, 'version.json');
    if (existsSync(versionPath)) {
      const mtimeMs = statSync(versionPath).mtimeMs;
      if (mtimeMs !== cachedBuildMtimeMs) {
        const parsed = JSON.parse(readFileSync(versionPath, 'utf-8')) as { buildId?: unknown };
        cachedBuildId =
          typeof parsed.buildId === 'string' && parsed.buildId.trim()
            ? parsed.buildId.trim()
            : process.env.BUILD_ID?.trim() || null;
        cachedBuildMtimeMs = mtimeMs;
      }
      return cachedBuildId;
    }
  } catch {
    // Ignorar error de lectura si no existe o se está reescribiendo version.json
  }
  return cachedBuildId ?? (process.env.BUILD_ID?.trim() || null);
}

function setNoCacheHeaders(res: express.Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'frontenis-online-server',
    buildId: getCurrentBuildId(),
    database: 'sqlite',
    rooms: roomManager.getRoomCount(),
    users: userStore.getUserCount(),
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/version', (_req, res) => {
  setNoCacheHeaders(res);
  res.json({ buildId: getCurrentBuildId() });
});

app.get('/api/auth/check-username', (req, res) => {
  const username = typeof req.query.username === 'string' ? req.query.username : '';
  res.json(userStore.checkUsername(username));
});

app.post('/api/auth/register', async (req, res) => {
  const { username, password, profile } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
    profile?: ProfilePatch;
  };
  const result = await userStore.register(username, password, profile, getUserAgent(req));
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  setSessionCookie(res, req, result.token);
  res.status(201).json({ ok: true, token: result.token, user: result.user, userState: null });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
  };
  const result = userStore.login(username, password, getUserAgent(req));
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  setSessionCookie(res, req, result.token);
  const userState = userStore.getUserState(result.user.id);
  res.json({ ok: true, token: result.token, user: result.user, userState });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractSessionToken(req);
  if (token) {
    userStore.revokeToken(token);
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME] && cookies[SESSION_COOKIE_NAME] !== token) {
    userStore.revokeToken(cookies[SESSION_COOKIE_NAME]);
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const rawToken = extractSessionToken(req);
  const verified = userStore.verifyTokenWithMeta(rawToken, { touch: true });
  if (!verified) {
    clearSessionCookie(res, req);
    res.status(401).json({ ok: false, error: 'Sesión inválida o expirada.' });
    return;
  }
  let activeToken = rawToken!;
  if (verified.isLegacy) {
    activeToken = userStore.createSession(verified.user.id, getUserAgent(req));
  }
  setSessionCookie(res, req, activeToken);
  const userState = userStore.getUserState(verified.user.id);
  res.json({ ok: true, token: activeToken, user: verified.user, userState });
});

app.put('/api/auth/profile', async (req, res) => {
  const user = userStore.verifyToken(extractSessionToken(req));
  if (!user) {
    res.status(401).json({ ok: false, error: 'Sesión inválida o expirada.' });
    return;
  }
  const patch = (req.body ?? {}) as ProfilePatch;
  const updated = await userStore.updateProfile(user.id, patch);
  if (!updated) {
    res.status(404).json({ ok: false, error: 'Usuario no encontrado.' });
    return;
  }
  leaderboardStore.syncProfileMeta({
    playerId: updated.id,
    nickname: updated.username,
    avatarId: updated.avatarId,
    characterId: updated.characterId,
    racketId: updated.racketId,
    isRegistered: true,
  });
  res.json({ ok: true, user: updated });
});

app.get('/api/user/state', (req, res) => {
  const user = userStore.verifyToken(extractSessionToken(req));
  if (!user) {
    res.status(401).json({ ok: false, error: 'Sesión inválida o expirada.' });
    return;
  }
  res.json({ ok: true, state: userStore.getUserState(user.id) });
});

app.put('/api/user/state', (req, res) => {
  const user = userStore.verifyToken(extractSessionToken(req));
  if (!user) {
    res.status(401).json({ ok: false, error: 'Sesión inválida o expirada.' });
    return;
  }
  const saved = userStore.saveUserState(user.id, req.body);
  if (!saved) {
    res.status(400).json({ ok: false, error: 'Estado de usuario inválido o demasiado grande.' });
    return;
  }
  res.json({ ok: true, state: saved });
});

app.get('/api/leaderboard', (req, res) => {
  const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'performance';
  const filterRaw = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
  const authUser = userStore.verifyToken(extractSessionToken(req));
  const queryPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : null;
  const playerId = authUser?.id ?? queryPlayerId;

  const sort: LeaderboardSort =
    sortRaw === 'points' || sortRaw === 'efficiency' || sortRaw === 'records'
      ? sortRaw
      : 'performance';
  const filter: LeaderboardFilter = filterRaw === 'online' ? 'online' : 'all';

  res.json(
    leaderboardStore.getLeaderboard({
      sort,
      filter,
      limit: Number.isFinite(limitRaw) ? limitRaw : 50,
      playerId,
    }),
  );
});

app.get('/api/leaderboard/me', (req, res) => {
  const authUser = userStore.verifyToken(extractSessionToken(req));
  const queryPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : null;
  const playerId = authUser?.id ?? queryPlayerId;
  if (!playerId) {
    res.json({ ok: true, entry: null });
    return;
  }
  const board = leaderboardStore.getLeaderboard({
    sort: 'performance',
    filter: 'all',
    limit: 1,
    playerId,
  });
  res.json({ ok: true, entry: board.myEntry, totalPlayers: board.totalPlayers });
});

app.post('/api/leaderboard/report-solo', (_req, res) => {
  res.status(400).json({
    ok: false,
    error: 'Las partidas contra COM no cuentan para puntos de ELO ni ranking.',
  });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: roomManager.listPublicRooms() });
});

// En producción, servir el build de Vite con caché agresiva solo en assets con hash
// y sin caché en index.html / version.json para que los deploys se reflejen de inmediato.
if (existsSync(clientDist)) {
  app.use(
    '/assets',
    express.static(path.join(clientDist, 'assets'), {
      maxAge: '30d',
      immutable: true,
    }),
  );
  app.use(
    express.static(clientDist, {
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        if (base === 'index.html' || base === 'version.json') {
          setNoCacheHeaders(res);
        }
      },
    }),
  );
  app.get('*', (_req, res) => {
    setNoCacheHeaders(res);
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

io.on('connection', (socket) => {
  const currentBuildId = getCurrentBuildId();
  if (currentBuildId) {
    socket.emit('server:version', { buildId: currentBuildId });
  }
  const cookies = parseCookies(socket.handshake.headers.cookie);
  const authPayload = socket.handshake.auth as { token?: unknown } | undefined;
  const handshakeToken =
    (typeof authPayload?.token === 'string' && authPayload.token.trim()) ||
    cookies[SESSION_COOKIE_NAME] ||
    null;
  const socketAuthUser: AuthUser | null = userStore.verifyToken(handshakeToken, { touch: true });
  socket.data.authUser = socketAuthUser;

  socket.on('profile:set', (profile) => {
    roomManager.setPlayerProfile(socket.id, profile);
  });

  socket.on('net:ping', (clientTime, cb) => {
    if (typeof cb === 'function') {
      cb(clientTime, Date.now());
    }
  });

  socket.on('room:list', (cb) => {
    cb(roomManager.listPublicRooms());
  });

  socket.on('room:create', ({ config, isPublic, allowQueue, maxOccupancy, profile }, cb) => {
    try {
      const room = roomManager.createRoom(
        socket.id,
        profile,
        config,
        isPublic,
        allowQueue,
        maxOccupancy,
      );
      socket.join(room.code);
      const state = room.toState();
      io.to(room.code).emit('room:updated', state);
      cb({ ok: true, room: state });
    } catch (err) {
      cb({ ok: false, error: err instanceof Error ? err.message : 'Error creando sala' });
    }
  });

  socket.on('room:join', ({ code, profile }, cb) => {
    const res = roomManager.joinRoom(socket.id, code, profile);
    if (!res.ok || !res.room) {
      cb({ ok: false, error: res.error ?? 'No se pudo entrar a la sala.' });
      return;
    }
    socket.join(res.room.code);
    const state = res.room.toState();
    io.to(res.room.code).emit('room:updated', state);
    cb({ ok: true, room: state });

    // Las reconexiones y relevos de COM ya anuncian su propio mensaje desde la sala
    if (!res.reconnected && !res.replacedBot) {
      res.room.pushSystemMessage(
        res.asSpectator
          ? `${profile.nickname} entró a las gradas.`
          : `${profile.nickname} se unió a la sala.`,
      );
    }

    // Si la partida ya está en curso o recién terminó, enviar snapshot inmediato al espectador
    if (res.room.status === 'playing' || res.room.status === 'finished') {
      const snap = res.room.getCurrentMatchSnapshot();
      if (snap) {
        socket.emit('match:started', snap);
      }
    }
  });

  socket.on('room:quick_match', ({ mode, profile, courtTheme }, cb) => {
    const room = roomManager.quickMatch(socket.id, mode, profile, courtTheme);
    socket.join(room.code);
    const state = room.toState();
    io.to(room.code).emit('room:updated', state);
    cb({ ok: true, room: state });

    if (room.status === 'playing' || room.status === 'finished') {
      const snap = room.getCurrentMatchSnapshot();
      if (snap) {
        socket.emit('match:started', snap);
      }
    }
  });

  socket.on('room:leave', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (entry) {
      socket.leave(entry.room.code);
    }
    roomManager.leaveCurrentRoom(socket.id);
  });

  socket.on('room:switch_team', ({ targetSlot }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.switchTeam(entry.playerId, targetSlot);
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:toggle_bot', ({ slotIndex }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.toggleBot(slotIndex, entry.playerId);
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:update_config', ({ config }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.updateConfig(entry.playerId, config);
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:update_settings', ({ allowQueue, maxOccupancy }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.updateSettings(entry.playerId, { allowQueue, maxOccupancy });
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:move_to_queue', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.moveToQueue(entry.playerId);
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:toggle_queue_status', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.toggleQueueStatus(entry.playerId);
    io.to(entry.room.code).emit('room:updated', entry.room.toState());
  });

  socket.on('room:turn_ready', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.markTurnReady(entry.playerId);
  });

  socket.on('room:pass_turn', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.passTurn(entry.playerId);
  });

  socket.on('room:return_to_lobby', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    if (entry.room.hostId !== entry.playerId) return;
    entry.room.returnToLobby();
  });

  socket.on('room:vote_court', ({ choice }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.voteCourt(entry.playerId, choice);
  });

  socket.on('room:chat_send', ({ text }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.sendChatMessage(entry.playerId, text);
  });

  socket.on('room:start', (cb) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) {
      cb({ ok: false, error: 'No estás en ninguna sala.' });
      return;
    }
    if (entry.room.hostId !== entry.playerId) {
      cb({ ok: false, error: 'Solo el anfitrión puede iniciar.' });
      return;
    }
    cb(entry.room.startMatch());
  });

  socket.on('room:rematch', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    const canTrigger =
      entry.room.hostId === entry.playerId ||
      (entry.room.allowQueue &&
        entry.room.status === 'finished' &&
        entry.room.isActivePlayer(entry.playerId));
    if (!canTrigger) return;
    entry.room.rematch();
  });

  socket.on('match:input', (input) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.handleInput(entry.playerId, input);
  });

  socket.on('match:skip_intro', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.handleSkipIntro(entry.playerId);
  });

  socket.on('match:skip_replay', () => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.handleSkipReplay(entry.playerId);
  });

  socket.on('match:surrender_vote', ({ accept }) => {
    const entry = roomManager.getRoomForSocket(socket.id);
    if (!entry) return;
    entry.room.handleSurrenderVote(entry.playerId, Boolean(accept));
  });

  socket.on('room:find_active', ({ playerId }, cb) => {
    if (typeof cb !== 'function') return;
    const candidateId =
      typeof playerId === 'string' && playerId.trim()
        ? playerId
        : (socket.data.authUser as AuthUser | null)?.id ?? '';
    const found = candidateId ? roomManager.findActiveRoom(candidateId) : null;
    cb(found ? { ok: true, ...found } : { ok: false });
  });

  socket.on('disconnect', () => {
    // Pérdida de conexión: se reserva el lugar (casual: COM temporal / competitivo: pausa)
    roomManager.leaveCurrentRoom(socket.id, 'disconnect');
  });
});

httpServer.listen(PORT, () => {
  console.log(`[Frontenis Server] Corriendo en http://localhost:${PORT} (SQLite: ${database.dbPath})`);
});

function shutdown(signal: string): void {
  console.log(`[Frontenis Server] Cerrando (${signal})...`);
  io.close(() => {
    database.close();
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => {
    database.close();
    process.exit(0);
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
