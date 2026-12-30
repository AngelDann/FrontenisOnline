import { FrontenisMatchEngine, FIXED_DT, resolveBallType } from '@frontenis/shared';
import type {
  EngineParticipant,
  MatchConfig,
  MatchPhase,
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
import { performance } from 'node:perf_hooks';
import type { Server } from 'socket.io';

export type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;

function makeBotProfile(slotIndex: number): PlayerProfile {
  const roster = [
    { id: 'pelotari', racket: 'pluma',   name: 'COM Pelotari', kit: 'dark', avatar: 0 },
    { id: 'alba',     racket: 'canon',   name: 'COM Alba',     kit: 'white', avatar: 1 },
    { id: 'kai',      racket: 'bisturi', name: 'COM Kai',      kit: 'emerald', avatar: 2 },
    { id: 'bruno',    racket: 'muro',    name: 'COM Bruno',    kit: 'navy', avatar: 3 },
  ] as const;
  const pick = roster[slotIndex % roster.length];
  return {
    id: `bot-${slotIndex}-${Math.random().toString(36).slice(2, 6)}`,
    nickname: pick.name,
    avatarId: pick.avatar,
    kitColor: pick.kit,
    characterId: pick.id,
    racketId: pick.racket,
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
    this.config = { ...config, ballType: resolveBallType(config.ballType) };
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

  public updatePlayerProfile(profile: PlayerProfile): boolean {
    if (this.status !== 'lobby') return false;
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === profile.id);
    if (!slot) return false;
    slot.player = { ...profile };
    return true;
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
    const nextConfig = { ...this.config, ...partial };
    nextConfig.ballType = resolveBallType(nextConfig.ballType);
    this.config = nextConfig;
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
    this.engine.setReplayEnabled(true);
    this.engine.setIntroEnabled(true);
    // El servidor es 100 % headless: delegar cálculos puramente visuales (aro de bote) al cliente cuando no hay bots
    this.engine.setServerMode(true);

    this.status = 'playing';
    this.tickCounter = 0;

    const initial = this.engine.getNetworkSnapshot();
    this.io.to(this.code).emit('room:updated', this.toState());
    this.io.to(this.code).emit('match:started', initial);

    this.stopLoop();
    let lastBroadcastShotId = 0;
    let lastActionMask = 0;
    let lastPhase: MatchPhase = this.engine.state.phase;
    let lastTimeMs = performance.now();
    let accumulatorSec = 0;

    // Bucle de paso fijo a 60.000 Hz exactos sin drift (corrige el redondeo a 17 ms / 58.8 Hz)
    this.interval = setInterval(() => {
      if (!this.engine) return;
      const nowMs = performance.now();
      const elapsedSec = Math.min(0.05, Math.max(0, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      accumulatorSec += elapsedSec;

      let steps = 0;
      let criticalChange = false;

      while (accumulatorSec >= FIXED_DT && steps < 3) {
        this.engine.step(FIXED_DT);
        accumulatorSec -= FIXED_DT;
        this.tickCounter += 1;
        steps += 1;

        const st = this.engine.state;
        let actionMask = 0;
        for (let i = 0; i < st.players.length; i++) {
          if (st.players[i].isJumping) actionMask |= 1 << i;
          if (st.players[i].isDiving) actionMask |= 1 << (i + 8);
        }
        if (
          st.ball.lastShotId !== lastBroadcastShotId ||
          actionMask !== lastActionMask ||
          st.phase !== lastPhase
        ) {
          criticalChange = true;
          lastBroadcastShotId = st.ball.lastShotId;
          lastActionMask = actionMask;
          lastPhase = st.phase;
        }
      }

      if (steps === 0) return;

      const phase = this.engine.state.phase;
      const passivePhase =
        phase === 'intro' ||
        phase === 'replay' ||
        phase === 'point_over' ||
        phase === 'pasa_notice' ||
        phase === 'match_over';
      const stride = passivePhase ? 6 : 2; // 30 Hz en juego activo, 10 Hz en fases pasivas

      if (criticalChange) {
        // Eventos críticos (golpes, saltos, planchas, cambios de fase): envío confiable inmediato
        this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
      } else if (this.tickCounter % stride === 0) {
        // Ticks rutinarios: volatile evita acumulación de paquetes atrasados si un cliente sufre congestión
        this.io.to(this.code).volatile.emit('match:state', this.engine.getNetworkSnapshot());
      }
    }, 8);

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

  public handleSkipIntro(playerId: string): void {
    if (this.status !== 'playing' || !this.engine) return;
    if (this.engine.skipIntro(playerId)) {
      this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
    }
  }

  public handleSkipReplay(playerId: string): void {
    if (this.status !== 'playing' || !this.engine) return;
    if (this.engine.skipReplay(playerId)) {
      this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
    }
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
      ballType: resolveBallType(this.config.ballType),
      humanCount: this.humanCount,
      maxPlayers: this.maxPlayers,
      status: this.status,
    };
  }
}
