import type { GameMode, MatchConfig, PlayerProfile, RoomSummary } from '@frontenis/shared';
import { GameRoom, type TypedIO } from './gameRoom.js';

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
  private rooms = new Map<string, GameRoom>();
  private socketToRoom = new Map<string, string>();
  private socketToPlayerId = new Map<string, string>();

  constructor(io: TypedIO) {
    this.io = io;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public listPublicRooms(): RoomSummary[] {
    const out: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.status === 'lobby' && room.humanCount < room.maxPlayers) {
        out.push(room.toSummary());
      }
    }
    return out.sort((a, b) => b.humanCount - a.humanCount);
  }

  public createRoom(
    socketId: string,
    profile: PlayerProfile,
    config: MatchConfig,
    isPublic: boolean,
  ): GameRoom {
    this.leaveCurrentRoom(socketId);
    const code = generateCode(new Set(this.rooms.keys()));
    const room = new GameRoom(this.io, code, profile, config, isPublic);
    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, code);
    this.socketToPlayerId.set(socketId, profile.id);
    return room;
  }

  public joinRoom(
    socketId: string,
    codeRaw: string,
    profile: PlayerProfile,
  ): { ok: boolean; room?: GameRoom; error?: string } {
    const code = codeRaw.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: `No existe la sala "${code}".` };
    if (room.status !== 'lobby') {
      return { ok: false, error: 'Esa partida ya comenzó.' };
    }

    this.leaveCurrentRoom(socketId);
    const added = room.addPlayer(profile);
    if (!added) {
      return { ok: false, error: 'La sala está llena.' };
    }

    this.socketToRoom.set(socketId, code);
    this.socketToPlayerId.set(socketId, profile.id);
    return { ok: true, room };
  }

  public quickMatch(socketId: string, mode: GameMode, profile: PlayerProfile): GameRoom {
    for (const room of this.rooms.values()) {
      if (
        room.isPublic &&
        room.status === 'lobby' &&
        room.config.mode === mode &&
        room.humanCount < room.maxPlayers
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
        ruleSet: 'olimpico',
        format: mode === '2v2' ? 'set15' : 'quick7',
        botDifficulty: 'medio',
        ballType: 'olimpica',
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

  public leaveCurrentRoom(socketId: string): GameRoom | null {
    const code = this.socketToRoom.get(socketId);
    const playerId = this.socketToPlayerId.get(socketId);
    this.socketToRoom.delete(socketId);
    if (!code || !playerId) return null;

    const room = this.rooms.get(code);
    if (!room) return null;

    room.removePlayer(playerId);

    if (room.humanCount === 0) {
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
