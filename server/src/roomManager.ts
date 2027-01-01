import { resolveCourtThemeId, resolvePlayTier } from '@frontenis/shared';
import type {
  CourtThemeId,
  GameMode,
  MatchConfig,
  PlayTier,
  PlayerProfile,
  RoomSummary,
} from '@frontenis/shared';
import { GameRoom, type OnOnlineMatchFinished, type TypedIO } from './gameRoom.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}

export class RoomManager {
  private io: TypedIO;
  private onMatchFinished?: OnOnlineMatchFinished;
  private rooms = new Map<string, GameRoom>();
  private socketToRoom = new Map<string, string>();
  private socketToPlayerId = new Map<string, string>();

  constructor(io: TypedIO, onMatchFinished?: OnOnlineMatchFinished) {
    this.io = io;
    this.onMatchFinished = onMatchFinished;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public listPublicRooms(): RoomSummary[] {
    const out: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic) continue;
      const canJoinLobby = room.status === 'lobby' && room.humanCount < room.maxPlayers;
      const canJoinQueue = room.allowQueue && room.totalHumans < room.maxOccupancy;
      const canReplaceBot = room.hasReplaceableBot;
      if (canJoinLobby || canJoinQueue || canReplaceBot) {
        out.push(room.toSummary());
      }
    }
    return out.sort((a, b) => {
      const rank = (r: RoomSummary) => (r.status === 'lobby' ? 0 : r.canReplaceBot ? 1 : 2);
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return b.totalHumans - a.totalHumans;
    });
  }

  public createRoom(
    socketId: string,
    profile: PlayerProfile,
    config: MatchConfig,
    isPublic: boolean,
    allowQueue = false,
    maxOccupancy?: number,
  ): GameRoom {
    this.leaveCurrentRoom(socketId);
    const code = generateCode(new Set(this.rooms.keys()));
    const room = new GameRoom(
      this.io,
      code,
      profile,
      config,
      isPublic,
      this.onMatchFinished,
      allowQueue,
      maxOccupancy,
    );
    this.registerRoom(room);
    this.socketToRoom.set(socketId, code);
    this.socketToPlayerId.set(socketId, profile.id);
    return room;
  }

  private registerRoom(room: GameRoom): void {
    this.rooms.set(room.code, room);
    room.onEmpty = () => {
      room.destroy();
      if (this.rooms.get(room.code) === room) this.rooms.delete(room.code);
    };
  }

  /**
   * Si el mismo jugador ya tenía otro socket (conexión zombi tras una caída), lo desvincula
   * sin tratarlo como salida: el lugar pasa al socket nuevo.
   */
  private evictStaleSockets(playerId: string, keepSocketId: string): void {
    for (const [sid, pid] of Array.from(this.socketToPlayerId.entries())) {
      if (pid !== playerId || sid === keepSocketId) continue;
      const code = this.socketToRoom.get(sid);
      if (code) this.io.sockets.sockets.get(sid)?.leave(code);
      this.socketToRoom.delete(sid);
      this.socketToPlayerId.delete(sid);
    }
  }

  /** Sala a la que el jugador puede volver (lugar reservado o aún sentado tras caída de socket). */
  public findActiveRoom(
    playerId: string,
  ): { code: string; status: GameRoom['status']; reserved: boolean; playTier: PlayTier } | null {
    for (const room of this.rooms.values()) {
      const reserved = room.canReconnect(playerId);
      if (reserved || room.hasPlayer(playerId)) {
        return {
          code: room.code,
          status: room.status,
          reserved,
          playTier: resolvePlayTier(room.config.playTier),
        };
      }
    }
    return null;
  }

  public joinRoom(
    socketId: string,
    codeRaw: string,
    profile: PlayerProfile,
  ): {
    ok: boolean;
    room?: GameRoom;
    asSpectator?: boolean;
    reconnected?: boolean;
    replacedBot?: boolean;
    error?: string;
  } {
    const code = codeRaw.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: `No existe la sala "${code}".` };

    // Doble join desde el mismo socket: no es una salida, devolver el estado actual
    if (this.socketToRoom.get(socketId) === code && room.hasPlayer(profile.id)) {
      return { ok: true, room, asSpectator: !room.isActivePlayer(profile.id), reconnected: true };
    }

    const returning = room.canReconnect(profile.id) || room.hasPlayer(profile.id);
    if (!returning && room.status !== 'lobby' && !room.allowQueue && !room.hasReplaceableBot) {
      return { ok: false, error: 'Esa partida ya comenzó.' };
    }

    this.evictStaleSockets(profile.id, socketId);
    this.leaveCurrentRoom(socketId);
    const added = room.addPlayer(profile);
    if (!added.ok) {
      return { ok: false, error: added.error ?? 'La sala está llena.' };
    }

    this.socketToRoom.set(socketId, code);
    this.socketToPlayerId.set(socketId, profile.id);
    return {
      ok: true,
      room,
      asSpectator: added.asSpectator,
      reconnected: added.reconnected,
      replacedBot: added.replacedBot,
    };
  }

  public quickMatch(
    socketId: string,
    mode: GameMode,
    profile: PlayerProfile,
    courtTheme?: CourtThemeId,
  ): GameRoom {
    // 1) Priorizar salas públicas casuales en lobby con cupo
    for (const room of this.rooms.values()) {
      if (
        room.isPublic &&
        !room.isCompetitive &&
        room.status === 'lobby' &&
        room.config.mode === mode &&
        room.humanCount < room.maxPlayers
      ) {
        const res = this.joinRoom(socketId, room.code, profile);
        if (res.ok && res.room) return res.room;
      }
    }
    // 2) En casual, entrar directamente a una partida en curso reemplazando a un COM
    for (const room of this.rooms.values()) {
      if (
        room.isPublic &&
        !room.isCompetitive &&
        room.status === 'playing' &&
        room.config.mode === mode &&
        room.hasReplaceableBot
      ) {
        const res = this.joinRoom(socketId, room.code, profile);
        if (res.ok && res.room) return res.room;
      }
    }
    return this.createRoom(
      socketId,
      profile,
      {
        mode,
        playTier: 'casual',
        ruleSet: 'olimpico',
        format: mode === '2v2' ? 'set15' : 'quick7',
        botDifficulty: 'medio',
        ballType: 'preolimpica',
        courtTheme: resolveCourtThemeId(courtTheme),
      },
      true,
    );
  }

  public getRoomForSocket(socketId: string): { room: GameRoom; playerId: string } | null {
    const code = this.socketToRoom.get(socketId);
    const playerId = this.socketToPlayerId.get(socketId);
    if (!code || !playerId) return null;
    const room = this.rooms.get(code);
    if (!room) return null;
    return { room, playerId };
  }

  /**
   * reason 'leave': salida voluntaria (no se reserva lugar).
   * reason 'disconnect': pérdida de conexión (se reserva el lugar según casual/competitivo).
   */
  public leaveCurrentRoom(
    socketId: string,
    reason: 'leave' | 'disconnect' = 'leave',
  ): GameRoom | null {
    const code = this.socketToRoom.get(socketId);
    const playerId = this.socketToPlayerId.get(socketId);
    this.socketToRoom.delete(socketId);
    if (reason === 'disconnect') this.socketToPlayerId.delete(socketId);
    if (!code || !playerId) return null;

    const room = this.rooms.get(code);
    if (!room) return null;

    if (reason === 'disconnect') room.handleDisconnect(playerId);
    else room.removePlayer(playerId);

    if (room.totalHumans === 0 && !room.hasPendingReconnects()) {
      room.destroy();
      this.rooms.delete(code);
      return null;
    }

    this.io.to(code).emit('room:updated', room.toState());
    return room;
  }

  public setPlayerProfile(socketId: string, profile: PlayerProfile): GameRoom | null {
    this.socketToPlayerId.set(socketId, profile.id);
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;
    const updated = room.updatePlayerProfile(profile);
    if (updated) {
      this.io.to(code).emit('room:updated', room.toState());
    }
    return room;
  }
}
