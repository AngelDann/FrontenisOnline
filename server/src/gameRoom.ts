import { FrontenisMatchEngine, FIXED_DT, resolveBallType } from '@frontenis/shared';
import type {
  ChatSenderRole,
  EngineParticipant,
  MatchConfig,
  MatchPhase,
  MatchState,
  PlayerInput,
  PlayerMatchStats,
  PlayerProfile,
  PlayerRankingUpdate,
  PlayerRole,
  RoomChatMessage,
  RoomQueueEntry,
  RoomSlot,
  RoomState,
  RoomSummary,
  ServerToClientEvents,
  ClientToServerEvents,
  Team,
} from '@frontenis/shared';

export interface OnlineMatchResult {
  config: MatchConfig;
  winner: Team;
  setsWon: Record<Team, number>;
  teamPoints: Record<Team, number>;
  humanParticipants: Array<{ profile: PlayerProfile; team: Team }>;
  playerStats: Record<string, PlayerMatchStats>;
}

export type OnOnlineMatchFinished = (
  result: OnlineMatchResult,
) => Record<string, PlayerRankingUpdate>;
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
  public allowQueue: boolean;
  public maxOccupancy: number;
  public config: MatchConfig;
  public status: 'lobby' | 'playing' | 'finished' = 'lobby';
  public slots: RoomSlot[] = [];
  public queue: RoomQueueEntry[] = [];
  public turnReadyIds: Set<string> = new Set();
  public turnCountdownSec: number | null = null;
  public chatHistory: RoomChatMessage[] = [];
  public createdAt: number = Date.now();

  private io: TypedIO;
  private onMatchFinished?: OnOnlineMatchFinished;
  private engine: FrontenisMatchEngine | null = null;
  private interval: NodeJS.Timeout | null = null;
  private turnTimer: NodeJS.Timeout | null = null;
  private tickCounter = 0;
  private chatSeq = 0;
  private lastChatAt = new Map<string, number>();

  constructor(
    io: TypedIO,
    code: string,
    hostProfile: PlayerProfile,
    config: MatchConfig,
    isPublic: boolean,
    onMatchFinished?: OnOnlineMatchFinished,
    allowQueue = false,
    maxOccupancy?: number,
  ) {
    this.io = io;
    this.onMatchFinished = onMatchFinished;
    this.code = code;
    this.hostId = hostProfile.id;
    this.config = { ...config, ballType: resolveBallType(config.ballType) };
    this.isPublic = isPublic;
    this.allowQueue = Boolean(allowQueue);
    const minCap = this.maxPlayers;
    const defaultCap = this.allowQueue ? Math.max(minCap + 4, 8) : minCap;
    const requested = typeof maxOccupancy === 'number' && Number.isFinite(maxOccupancy)
      ? Math.round(maxOccupancy)
      : defaultCap;
    this.maxOccupancy = this.allowQueue
      ? Math.min(16, Math.max(minCap, requested))
      : minCap;
    this.rebuildSlots(hostProfile);
  }

  public get maxPlayers(): number {
    return this.config.mode === '2v2' ? 4 : 2;
  }

  public get humanCount(): number {
    return this.slots.filter((s) => !s.isBot && s.player !== null).length;
  }

  public get queueCount(): number {
    return this.queue.filter((q) => q.inQueue).length;
  }

  public get totalHumans(): number {
    return this.humanCount + this.queue.length;
  }

  public hasPlayer(playerId: string): boolean {
    return (
      this.slots.some((s) => !s.isBot && s.player?.id === playerId) ||
      this.queue.some((q) => q.player.id === playerId)
    );
  }

  public isActivePlayer(playerId: string): boolean {
    return this.slots.some((s) => !s.isBot && s.player?.id === playerId);
  }

  public getCurrentMatchSnapshot(): MatchState | null {
    return this.engine ? this.engine.getNetworkSnapshot() : null;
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

    // Si sobran humanos al bajar de 2v2 a 1v1 y la cola está activa, moverlos al frente de la cola
    const overflowHumans = existingHumans.slice(defs.length);
    if (overflowHumans.length > 0 && this.allowQueue) {
      const now = Date.now();
      for (let i = overflowHumans.length - 1; i >= 0; i--) {
        const p = overflowHumans[i];
        if (!this.queue.some((q) => q.player.id === p.id)) {
          this.queue.unshift({ player: p, joinedAt: now, inQueue: true });
        }
      }
    }

    this.slots = defs.map((def, idx) => {
      let human = existingHumans[idx] ?? null;
      if (!human && this.allowQueue) {
        const nextIdx = this.queue.findIndex((q) => q.inQueue);
        if (nextIdx >= 0) {
          human = this.queue.splice(nextIdx, 1)[0].player;
        }
      }
      return {
        slotIndex: idx,
        team: def.team,
        role: def.role,
        isBot: false,
        player: human,
        ready: human !== null,
      };
    });

    if (this.allowQueue) {
      this.maxOccupancy = Math.max(this.maxPlayers, this.maxOccupancy);
    } else {
      this.maxOccupancy = this.maxPlayers;
    }
  }

  public addPlayer(profile: PlayerProfile): { ok: boolean; asSpectator: boolean; error?: string } {
    if (this.isActivePlayer(profile.id)) {
      return { ok: true, asSpectator: false };
    }
    if (this.queue.some((q) => q.player.id === profile.id)) {
      return { ok: true, asSpectator: true };
    }

    if (!this.allowQueue) {
      if (this.status !== 'lobby') {
        return { ok: false, asSpectator: false, error: 'Esa partida ya comenzó.' };
      }
      const empty = this.slots.find((s) => !s.isBot && s.player === null);
      if (empty) {
        empty.player = profile;
        empty.ready = true;
        return { ok: true, asSpectator: false };
      }
      const botSlot = this.slots.find((s) => s.isBot);
      if (botSlot) {
        botSlot.isBot = false;
        botSlot.player = profile;
        botSlot.ready = true;
        return { ok: true, asSpectator: false };
      }
      return { ok: false, asSpectator: false, error: 'La sala está llena.' };
    }

    // Sala con cola y espectadores habilitados
    if (this.totalHumans >= this.maxOccupancy) {
      return {
        ok: false,
        asSpectator: false,
        error: `La sala alcanzó el límite de ${this.maxOccupancy} personas.`,
      };
    }

    if (this.status === 'lobby') {
      const empty = this.slots.find((s) => !s.isBot && s.player === null);
      if (empty) {
        empty.player = profile;
        empty.ready = true;
        return { ok: true, asSpectator: false };
      }
      const botSlot = this.slots.find((s) => s.isBot);
      if (botSlot) {
        botSlot.isBot = false;
        botSlot.player = profile;
        botSlot.ready = true;
        return { ok: true, asSpectator: false };
      }
    }

    // Entrar a las gradas / cola de espera
    this.queue.push({
      player: { ...profile },
      joinedAt: Date.now(),
      inQueue: true,
    });
    return { ok: true, asSpectator: true };
  }

  public updatePlayerProfile(profile: PlayerProfile): boolean {
    let changed = false;
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === profile.id);
    if (slot && this.status !== 'playing') {
      slot.player = { ...profile };
      changed = true;
    }
    const qEntry = this.queue.find((q) => q.player.id === profile.id);
    if (qEntry) {
      qEntry.player = { ...profile };
      changed = true;
    }
    return changed;
  }

  private promoteNextFromQueueIntoSlot(slot: RoomSlot): boolean {
    if (!this.allowQueue) return false;
    const nextIdx = this.queue.findIndex((q) => q.inQueue);
    if (nextIdx < 0) return false;
    const [next] = this.queue.splice(nextIdx, 1);
    slot.isBot = false;
    slot.player = next.player;
    slot.ready = true;
    return true;
  }

  public removePlayer(playerId: string): boolean {
    this.turnReadyIds.delete(playerId);

    const qIdx = this.queue.findIndex((q) => q.player.id === playerId);
    if (qIdx >= 0) {
      this.queue.splice(qIdx, 1);
      if (this.hostId === playerId) {
        this.transferHost();
      }
      return true;
    }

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
      this.promoteNextFromQueueIntoSlot(slot);
    }

    if (this.hostId === playerId) {
      this.transferHost();
    }

    return true;
  }

  private transferHost(): void {
    const nextHuman = this.slots.find((s) => !s.isBot && s.player !== null);
    if (nextHuman?.player) {
      this.hostId = nextHuman.player.id;
      return;
    }
    if (this.queue.length > 0) {
      this.hostId = this.queue[0].player.id;
    }
  }

  public switchTeam(playerId: string, targetSlot?: number): void {
    if (this.status !== 'lobby') return;
    const current = this.slots.find((s) => !s.isBot && s.player?.id === playerId);

    // También permitir que alguien en gradas/cola tome un hueco libre en lobby
    if (!current) {
      const qIdx = this.queue.findIndex((q) => q.player.id === playerId);
      if (qIdx < 0) return;
      let dest: RoomSlot | undefined;
      if (typeof targetSlot === 'number') {
        const candidate = this.slots[targetSlot];
        if (candidate && candidate.player === null && !candidate.isBot) {
          dest = candidate;
        }
      } else {
        dest = this.slots.find((s) => !s.isBot && s.player === null);
      }
      if (!dest) return;
      const [entry] = this.queue.splice(qIdx, 1);
      dest.player = entry.player;
      dest.isBot = false;
      dest.ready = true;
      return;
    }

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

  public moveToQueue(playerId: string): void {
    if (!this.allowQueue || this.status === 'playing') return;
    const current = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!current || !current.player) return;
    const profile = current.player;
    current.player = null;
    current.isBot = false;
    current.ready = false;
    this.turnReadyIds.delete(playerId);

    // Promover al siguiente en cola antes de mandar a este jugador a gradas
    this.promoteNextFromQueueIntoSlot(current);
    this.queue.push({
      player: profile,
      joinedAt: Date.now(),
      inQueue: false, // Eligió ir a gradas a ver; puede activar cola cuando quiera
    });
  }

  public toggleQueueStatus(playerId: string): void {
    if (!this.allowQueue) return;
    const entry = this.queue.find((q) => q.player.id === playerId);
    if (!entry) return;
    entry.inQueue = !entry.inQueue;
    if (entry.inQueue) {
      entry.joinedAt = Date.now();
      // Si estamos en lobby y hay un hueco libre, entra directo a cancha
      if (this.status === 'lobby') {
        const empty = this.slots.find((s) => !s.isBot && s.player === null);
        if (empty) {
          this.promoteNextFromQueueIntoSlot(empty);
        }
      }
    }
  }

  public updateSettings(
    requesterId: string,
    settings: { allowQueue?: boolean; maxOccupancy?: number },
  ): void {
    if (this.status !== 'lobby' || requesterId !== this.hostId) return;
    if (typeof settings.allowQueue === 'boolean') {
      this.allowQueue = settings.allowQueue;
      if (this.allowQueue) {
        if (this.maxOccupancy <= this.maxPlayers) {
          this.maxOccupancy = Math.max(this.maxPlayers + 4, 8);
        }
      } else {
        this.maxOccupancy = this.maxPlayers;
      }
    }
    if (typeof settings.maxOccupancy === 'number' && Number.isFinite(settings.maxOccupancy)) {
      const clamped = Math.min(16, Math.max(this.maxPlayers, Math.round(settings.maxOccupancy)));
      this.maxOccupancy = this.allowQueue ? Math.max(clamped, this.totalHumans) : this.maxPlayers;
    }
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
    this.stopTurnTimer();
    this.turnReadyIds.clear();

    // Si hay cola activa, intentar llenar huecos vacíos o bots con personas en cola
    if (this.allowQueue) {
      for (const slot of this.slots) {
        if (!slot.player || slot.isBot) {
          this.promoteNextFromQueueIntoSlot(slot);
        }
      }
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

    const humanParticipants = participants
      .filter((p) => !p.isBot)
      .map((p) => ({ profile: { ...p.profile }, team: p.team }));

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
        const playerStats = this.engine?.getPlayerMatchStats() ?? {};
        const teamPoints: Record<Team, number> = {
          A: this.engine?.getTeamTotalPoints('A') ?? 0,
          B: this.engine?.getTeamTotalPoints('B') ?? 0,
        };
        const rankingUpdates = this.onMatchFinished?.({
          config: this.config,
          winner,
          setsWon,
          teamPoints,
          humanParticipants,
          playerStats,
        });
        this.io.to(this.code).emit('match:over', {
          winner,
          setsWon,
          playerStats,
          rankingUpdates,
        });
        if (this.allowQueue) {
          this.rotateQueueAfterMatch(winner);
        }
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

  private rotateQueueAfterMatch(winner: Team): void {
    // Limpiar slots ocupados por bots (incl. desconectados) para que los humanos en cola puedan entrar
    for (const slot of this.slots) {
      if (slot.isBot) {
        slot.isBot = false;
        slot.player = null;
        slot.ready = false;
      }
    }

    const waitingCount = this.queue.filter((q) => q.inQueue).length;
    if (waitingCount === 0) {
      return;
    }

    const loserTeam: Team = winner === 'A' ? 'B' : 'A';
    const loserHumanSlots = this.slots.filter(
      (s) => s.team === loserTeam && !s.isBot && s.player !== null,
    );

    // Rotar fuera tantos perdedores como retadores esperando en cola (hasta el tamaño del equipo)
    const rotateOutCount = Math.min(loserHumanSlots.length, waitingCount);
    const now = Date.now();
    for (let i = 0; i < rotateOutCount; i++) {
      const slot = loserHumanSlots[i];
      if (slot.player) {
        this.queue.push({
          player: slot.player,
          joinedAt: now + i,
          inQueue: true,
        });
        slot.player = null;
        slot.isBot = false;
        slot.ready = false;
      }
    }

    // Llenar primero los huecos del equipo retador (perdedor) y luego cualquier hueco libre del ganador
    const orderedEmptySlots = [
      ...this.slots.filter((s) => s.team === loserTeam && s.player === null),
      ...this.slots.filter((s) => s.team === winner && s.player === null),
    ];
    for (const slot of orderedEmptySlots) {
      this.promoteNextFromQueueIntoSlot(slot);
    }

    this.turnReadyIds.clear();
    this.startTurnCountdown(15);
  }

  private startTurnCountdown(seconds: number): void {
    this.stopTurnTimer();
    this.turnCountdownSec = seconds;
    this.turnTimer = setInterval(() => {
      if (this.status !== 'finished') {
        this.stopTurnTimer();
        return;
      }
      if (this.turnCountdownSec === null) {
        this.stopTurnTimer();
        return;
      }
      this.turnCountdownSec -= 1;
      if (this.turnCountdownSec <= 0) {
        this.stopTurnTimer();
        this.startMatch();
        return;
      }
      this.io.to(this.code).emit('room:updated', this.toState());
    }, 1000);
  }

  private stopTurnTimer(): void {
    if (this.turnTimer) {
      clearInterval(this.turnTimer);
      this.turnTimer = null;
    }
    this.turnCountdownSec = null;
  }

  public markTurnReady(playerId: string): void {
    if (this.status !== 'finished' || !this.isActivePlayer(playerId)) return;
    this.turnReadyIds.add(playerId);
    const activeHumans = this.slots.filter((s) => !s.isBot && s.player !== null);
    if (activeHumans.length > 0 && activeHumans.every((s) => this.turnReadyIds.has(s.player!.id))) {
      this.stopTurnTimer();
      this.startMatch();
      return;
    }
    this.io.to(this.code).emit('room:updated', this.toState());
  }

  public passTurn(playerId: string): void {
    if (!this.allowQueue || this.status !== 'finished') return;
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot || !slot.player) return;
    const profile = slot.player;
    slot.player = null;
    slot.isBot = false;
    slot.ready = false;
    this.turnReadyIds.delete(playerId);

    this.promoteNextFromQueueIntoSlot(slot);
    this.queue.push({
      player: profile,
      joinedAt: Date.now(),
      inQueue: true,
    });
    if (this.turnCountdownSec !== null) {
      this.startTurnCountdown(15);
    }
    this.io.to(this.code).emit('room:updated', this.toState());
  }

  public rematch(): void {
    if (this.status !== 'finished' && this.status !== 'playing') return;
    this.stopTurnTimer();
    this.stopLoop();
    this.status = 'lobby';
    this.startMatch();
  }

  public sendChatMessage(playerId: string, rawText: string): RoomChatMessage | null {
    if (typeof rawText !== 'string') return null;
    const text = rawText.replace(/\s+/g, ' ').trim().slice(0, 220);
    if (!text) return null;

    const now = Date.now();
    const prev = this.lastChatAt.get(playerId) ?? 0;
    if (now - prev < 350) return null;
    this.lastChatAt.set(playerId, now);

    let sender: PlayerProfile | null = null;
    let role: ChatSenderRole = 'spectator';

    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (slot?.player) {
      sender = slot.player;
      role = slot.team;
    } else {
      const qEntry = this.queue.find((q) => q.player.id === playerId);
      if (qEntry) {
        sender = qEntry.player;
        role = 'spectator';
      }
    }
    if (!sender) return null;

    this.chatSeq += 1;
    const msg: RoomChatMessage = {
      id: `${this.code}-${this.chatSeq}-${now}`,
      senderId: sender.id,
      senderName: sender.nickname,
      avatarId: sender.avatarId,
      role,
      isHost: sender.id === this.hostId,
      text,
      timestamp: now,
    };

    this.chatHistory.push(msg);
    if (this.chatHistory.length > 60) {
      this.chatHistory.splice(0, this.chatHistory.length - 60);
    }
    this.io.to(this.code).emit('room:chat_message', msg);
    return msg;
  }

  public pushSystemMessage(text: string): void {
    const clean = text.trim().slice(0, 220);
    if (!clean) return;
    const now = Date.now();
    this.chatSeq += 1;
    const msg: RoomChatMessage = {
      id: `${this.code}-sys-${this.chatSeq}-${now}`,
      senderId: 'system',
      senderName: 'Sala',
      avatarId: 0,
      role: 'system',
      text: clean,
      timestamp: now,
    };
    this.chatHistory.push(msg);
    if (this.chatHistory.length > 60) {
      this.chatHistory.splice(0, this.chatHistory.length - 60);
    }
    this.io.to(this.code).emit('room:chat_message', msg);
  }

  public handleInput(playerId: string, input: PlayerInput): void {
    if (this.status !== 'playing' || !this.engine || !this.isActivePlayer(playerId)) return;
    this.engine.setPlayerInput(playerId, input);
  }

  public handleSkipIntro(playerId: string): void {
    if (this.status !== 'playing' || !this.engine || !this.isActivePlayer(playerId)) return;
    if (this.engine.skipIntro(playerId)) {
      this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
    }
  }

  public handleSkipReplay(playerId: string): void {
    if (this.status !== 'playing' || !this.engine || !this.isActivePlayer(playerId)) return;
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
    this.stopTurnTimer();
    this.stopLoop();
    this.engine = null;
  }

  public toState(): RoomState {
    return {
      code: this.code,
      hostId: this.hostId,
      isPublic: this.isPublic,
      allowQueue: this.allowQueue,
      maxOccupancy: this.maxOccupancy,
      config: { ...this.config },
      status: this.status,
      slots: this.slots.map((s) => ({
        ...s,
        player: s.player ? { ...s.player } : null,
      })),
      queue: this.queue.map((q) => ({
        player: { ...q.player },
        joinedAt: q.joinedAt,
        inQueue: q.inQueue,
      })),
      turnReadyIds: Array.from(this.turnReadyIds),
      turnCountdownSec: this.turnCountdownSec,
      chatHistory: this.chatHistory.slice(-50),
      createdAt: this.createdAt,
    };
  }

  public toSummary(): RoomSummary {
    const host =
      this.slots.find((s) => s.player?.id === this.hostId)?.player ??
      this.queue.find((q) => q.player.id === this.hostId)?.player;
    return {
      code: this.code,
      hostName: host?.nickname ?? 'Anfitrión',
      mode: this.config.mode,
      ruleSet: this.config.ruleSet,
      format: this.config.format,
      ballType: resolveBallType(this.config.ballType),
      humanCount: this.humanCount,
      maxPlayers: this.maxPlayers,
      allowQueue: this.allowQueue,
      totalHumans: this.totalHumans,
      maxOccupancy: this.maxOccupancy,
      queueCount: this.queueCount,
      status: this.status,
    };
  }
}
