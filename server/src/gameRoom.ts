import { FrontenisMatchEngine, PHYSICS_HZ, FIXED_DT } from '@frontenis/shared';
import type {
  EngineParticipant,
  MatchConfig,
  PlayerInput,
  PlayerProfile,
  PlayerRole,
  RoomSlot,
  RoomState,
  RoomSummary,
  ServerToClientEvents,
  ClientToServerEvents,
  Team,
} from '@frontenis/shared';
import type { Server } from 'socket.io';

export type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;

function makeBotProfile(slotIndex: number): PlayerProfile {
  const names = ['COM Maya', 'COM Tigre', 'COM Brisa', 'COM Halcón'];
  const kits = ['dark', 'emerald', 'white', 'navy'];
  return {
    id: `bot-${slotIndex}-${Math.random().toString(36).slice(2, 6)}`,
    nickname: names[slotIndex % names.length],
    avatarId: (slotIndex + 2) % 6,
    kitColor: kits[slotIndex % kits.length],
  };
}

export class GameRoom {
  public code: string;
  public hostId: string;
  public isPublic: boolean;
  public config: MatchConfig;
  public status: 'lobby' | 'playing' | 'finished' = 'lobby';
  public slots: RoomSlot[] = [];
  public createdAt: number = Date.now();

  private io: TypedIO;
  private engine: FrontenisMatchEngine | null = null;
  private interval: NodeJS.Timeout | null = null;
  private tickCounter = 0;

  constructor(
    io: TypedIO,
    code: string,
    hostProfile: PlayerProfile,
    config: MatchConfig,
    isPublic: boolean,
  ) {
    this.io = io;
    this.code = code;
    this.hostId = hostProfile.id;
    this.config = { ...config };
    this.isPublic = isPublic;
    this.rebuildSlots(hostProfile);
  }

  public get maxPlayers(): number {
    return this.config.mode === '2v2' ? 4 : 2;
  }

  public get humanCount(): number {
    return this.slots.filter((s) => !s.isBot && s.player !== null).length;
  }

  public hasPlayer(playerId: string): boolean {
    return this.slots.some((s) => !s.isBot && s.player?.id === playerId);
  }

  public rebuildSlots(preserveHost?: PlayerProfile): void {
    const existingHumans = this.slots
      .filter((s) => !s.isBot && s.player)
      .map((s) => s.player!);

    if (preserveHost && !existingHumans.some((p) => p.id === preserveHost.id)) {
      existingHumans.unshift(preserveHost);
    }

    const defs: Array<{ team: Team; role: PlayerRole }> =
      this.config.mode === '2v2'
        ? [
            { team: 'A', role: 'delantero' },
            { team: 'B', role: 'delantero' },
            { team: 'A', role: 'zaguero' },
            { team: 'B', role: 'zaguero' },
          ]
        : [
            { team: 'A', role: 'solo' },
            { team: 'B', role: 'solo' },
          ];

    this.slots = defs.map((def, idx) => {
      const human = existingHumans[idx] ?? null;
      return {
        slotIndex: idx,
        team: def.team,
        role: def.role,
        isBot: false,
        player: human,
        ready: human !== null,
      };
    });
  }

  public addPlayer(profile: PlayerProfile): boolean {
    if (this.status !== 'lobby') return false;
    if (this.hasPlayer(profile.id)) return true;
    const empty = this.slots.find((s) => !s.isBot && s.player === null);
    if (empty) {
      empty.player = profile;
      empty.ready = true;
      return true;
    }
    // Si solo había bots en algún hueco, reemplazar un bot
    const botSlot = this.slots.find((s) => s.isBot);
    if (botSlot) {
      botSlot.isBot = false;
      botSlot.player = profile;
      botSlot.ready = true;
      return true;
    }
    return false;
  }

  public removePlayer(playerId: string): boolean {
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot) return false;

    if (this.status === 'playing' && this.engine) {
      // En partida, no congelar: el bot toma su lugar
      const prevName = slot.player?.nickname ?? 'Jugador';
      slot.isBot = true;
      this.engine.convertPlayerToBot(playerId, `${prevName} (COM)`);
    } else {
      slot.player = null;
      slot.isBot = false;
      slot.ready = false;
    }

    if (this.hostId === playerId) {
      const nextHuman = this.slots.find((s) => !s.isBot && s.player !== null);
      if (nextHuman?.player) {
        this.hostId = nextHuman.player.id;
      }
    }

    return true;
  }

  public switchTeam(playerId: string, targetSlot?: number): void {
    if (this.status !== 'lobby') return;
    const current = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!current) return;

    let dest: RoomSlot | undefined;
    if (typeof targetSlot === 'number') {
      const candidate = this.slots[targetSlot];
      if (candidate && candidate.player === null && !candidate.isBot) {
        dest = candidate;
      }
    } else {
      dest = this.slots.find((s) => s.team !== current.team && !s.isBot && s.player === null);
    }
    if (!dest) return;

    dest.player = current.player;
    dest.isBot = false;
    dest.ready = true;

    current.player = null;
    current.isBot = false;
    current.ready = false;
  }

  public toggleBot(slotIndex: number, requesterId: string): void {
    if (this.status !== 'lobby' || requesterId !== this.hostId) return;
    const slot = this.slots[slotIndex];
    if (!slot) return;
    if (!slot.isBot && slot.player !== null) return; // Hay humano

    if (slot.isBot) {
      slot.isBot = false;
      slot.player = null;
      slot.ready = false;
    } else {
      slot.isBot = true;
      slot.player = makeBotProfile(slotIndex);
      slot.ready = true;
    }
  }

  public updateConfig(requesterId: string, partial: Partial<MatchConfig>): void {
    if (this.status !== 'lobby' || requesterId !== this.hostId) return;
    const modeChanged = partial.mode && partial.mode !== this.config.mode;
    this.config = { ...this.config, ...partial };
    if (modeChanged) {
      this.rebuildSlots();
    }
  }

  public startMatch(): { ok: boolean; error?: string } {
    if (this.status === 'playing') {
      return { ok: false, error: 'La partida ya está en curso.' };
    }

    // Rellenar cualquier espacio libre automáticamente con COM para poder iniciar
    for (const slot of this.slots) {
      if (!slot.player) {
        slot.isBot = true;
        slot.player = makeBotProfile(slot.slotIndex);
        slot.ready = true;
      }
    }

    const participants: EngineParticipant[] = this.slots.map((slot) => ({
      profile: slot.player!,
      team: slot.team,
      role: slot.role,
      isBot: slot.isBot,
    }));

    this.engine = new FrontenisMatchEngine(this.config, participants, {
      onSfx: (event) => {
        this.io.to(this.code).emit('match:sfx', event);
      },
      onPoint: (winner, reason, scores) => {
        this.io.to(this.code).emit('match:point', { winner, reason, scores });
      },
      onMatchOver: (winner, setsWon) => {
        this.status = 'finished';
        this.stopLoop();
        this.io.to(this.code).emit('match:over', { winner, setsWon });
        this.io.to(this.code).emit('room:updated', this.toState());
      },
    });

    this.status = 'playing';
    this.tickCounter = 0;

    const initial = this.engine.getSnapshot();
    this.io.to(this.code).emit('room:updated', this.toState());
    this.io.to(this.code).emit('match:started', initial);

    this.stopLoop();
    const intervalMs = Math.round(1000 / PHYSICS_HZ);
    this.interval = setInterval(() => {
      if (!this.engine) return;
      this.engine.step(FIXED_DT);
      this.tickCounter += 1;
      // Broadcast a 30 Hz para equilibrio perfecto entre fluidez y ancho de banda
      if (this.tickCounter % 2 === 0) {
        this.io.to(this.code).emit('match:state', this.engine.getSnapshot());
      }
    }, intervalMs);

    return { ok: true };
  }

  public rematch(): void {
    if (this.status !== 'finished' && this.status !== 'playing') return;
    this.stopLoop();
    this.status = 'lobby';
    // Quitar bots que reemplazaron desconectados si exceden? Dejar config intacta
    this.startMatch();
  }

  public handleInput(playerId: string, input: PlayerInput): void {
    if (this.status !== 'playing' || !this.engine) return;
    this.engine.setPlayerInput(playerId, input);
  }

  public stopLoop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  public destroy(): void {
    this.stopLoop();
    this.engine = null;
  }

  public toState(): RoomState {
    return {
      code: this.code,
      hostId: this.hostId,
      isPublic: this.isPublic,
      config: { ...this.config },
      status: this.status,
      slots: this.slots.map((s) => ({
        ...s,
        player: s.player ? { ...s.player } : null,
      })),
      createdAt: this.createdAt,
    };
  }

  public toSummary(): RoomSummary {
    const host = this.slots.find((s) => s.player?.id === this.hostId)?.player;
    return {
      code: this.code,
      hostName: host?.nickname ?? 'Anfitrión',
      mode: this.config.mode,
      ruleSet: this.config.ruleSet,
      format: this.config.format,
      humanCount: this.humanCount,
      maxPlayers: this.maxPlayers,
      status: this.status,
    };
  }
}
