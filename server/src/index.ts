import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  LeaderboardFilter,
  LeaderboardSort,
  PlayerRankingUpdate,
  ServerToClientEvents,
} from '@frontenis/shared';
import { LeaderboardStore } from './leaderboardStore.js';
import { RoomManager } from './roomManager.js';
import { UserStore, type ProfilePatch } from './userStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json());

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
const userStore = new UserStore(dataDir);
const leaderboardStore = new LeaderboardStore(dataDir);

const roomManager = new RoomManager(io, (result) => {
  const updates: Record<string, PlayerRankingUpdate> = {};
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

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'frontenis-online-server',
    rooms: roomManager.getRoomCount(),
    users: userStore.getUserCount(),
    uptimeSec: Math.round(process.uptime()),
  });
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
  const result = await userStore.register(username, password, profile);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(201).json({ ok: true, token: result.token, user: result.user });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
  };
  const result = userStore.login(username, password);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, token: result.token, user: result.user });
});

app.get('/api/auth/me', (req, res) => {
  const user = userStore.verifyToken(extractBearerToken(req));
  if (!user) {
    res.status(401).json({ ok: false, error: 'Sesión inválida o expirada.' });
    return;
  }
  res.json({ ok: true, user });
});

app.put('/api/auth/profile', async (req, res) => {
  const user = userStore.verifyToken(extractBearerToken(req));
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

app.get('/api/leaderboard', (req, res) => {
  const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'performance';
  const filterRaw = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
  const authUser = userStore.verifyToken(extractBearerToken(req));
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
  const authUser = userStore.verifyToken(extractBearerToken(req));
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

// En producción, servir el build de Vite con caché agresiva en assets con hash para carga instantánea en cliente
const clientDist = path.resolve(__dirname, '../../client/dist');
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
      maxAge: '1h',
    }),
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

io.on('connection', (socket) => {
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

    // Las reconexiones ya anuncian su propio mensaje desde la sala
    if (!res.reconnected) {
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

  socket.on('room:quick_match', ({ mode, profile }, cb) => {
    const room = roomManager.quickMatch(socket.id, mode, profile);
    socket.join(room.code);
    const state = room.toState();
    io.to(room.code).emit('room:updated', state);
    cb({ ok: true, room: state });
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
    const found = typeof playerId === 'string' ? roomManager.findActiveRoom(playerId) : null;
    cb(found ? { ok: true, ...found } : { ok: false });
  });

  socket.on('disconnect', () => {
    // Pérdida de conexión: se reserva el lugar (casual: COM temporal / competitivo: pausa)
    roomManager.leaveCurrentRoom(socket.id, 'disconnect');
  });
});

httpServer.listen(PORT, () => {
  console.log(`[Frontenis Server] Corriendo en http://localhost:${PORT}`);
});
