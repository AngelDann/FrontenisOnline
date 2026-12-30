import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@frontenis/shared';
import { RoomManager } from './roomManager.js';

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

const roomManager = new RoomManager(io);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'frontenis-online-server',
    rooms: roomManager.getRoomCount(),
    uptimeSec: Math.round(process.uptime()),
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

  socket.on('room:create', ({ config, isPublic, profile }, cb) => {
    try {
      const room = roomManager.createRoom(socket.id, profile, config, isPublic);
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
    if (entry.room.hostId !== entry.playerId) return;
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

  socket.on('disconnect', () => {
    roomManager.leaveCurrentRoom(socket.id);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[Frontenis Server] Corriendo en http://localhost:${PORT}`);
});
