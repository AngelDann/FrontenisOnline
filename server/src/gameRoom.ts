import {
  FrontenisMatchEngine,
  FIXED_DT,
  SURRENDER_UNLOCK_SECONDS,
  pickRandomCourtVoteOptions,
  pickRandomLightingPreset,
  resolveBallType,
  resolveCourtThemeId,
  resolveCourtVoteWinner,
  resolvePlayTier,
} from '@frontenis/shared';
import type {
  ChatSenderRole,
  CourtThemeId,
  CourtVoteChoice,
  CourtVoteState,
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
  /** Partida terminada por abandono (W.O.). */
  forfeit?: boolean;
  /** Jugadores que abandonaron/desconectaron sin volver (reciben la derrota). */
  abandonedIds?: string[];
}

/** Casual: tiempo que se le reserva el lugar a quien perdió conexión antes de cederlo a la cola. */
export const CASUAL_RESERVE_MS = 30_000;
/** Competitivo: ventana máxima de reconexión (la partida se congela mientras tanto). */
export const COMPETITIVE_RECONNECT_MS = 60_000;
/** Competitivo: pausa total acumulada permitida por jugador y partida. */
export const COMPETITIVE_PAUSE_BUDGET_MS = 120_000;
/** Quien está en la cola/gradas conserva su turno este tiempo si pierde conexión. */
export const QUEUE_RECONNECT_MS = 30_000;
/** Tiempo de gracia en sala (lobby / fin de partida) tras recarga o caída breve de red. */
export const LOBBY_RECONNECT_MS = 45_000;
/** Duración de la votación de rendición en equipo antes de cancelarse sola. */
export const SURRENDER_VOTE_MS = 20_000;

interface SurrenderVoteState {
  team: Team;
  yesIds: Set<string>;
  startedAt: number;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

interface ReconnectTicket {
  kind: 'slot' | 'queue' | 'lobby';
  startedAt: number;
  until: number;
  timer: NodeJS.Timeout;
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
  private reconnects = new Map<string, ReconnectTicket>();
  private pauseUsed = new Map<string, number>();
  /** Slots cubiertos temporalmente por COM tras salida/desconexión, candidatos a ceder a la cola. */
  private comCover = new Set<number>();
  private abandonedIds = new Set<string>();
  private forfeitInProgress = false;
  private surrenderVote: SurrenderVoteState | null = null;
  private courtVote: CourtVoteState | null = null;
  /** Lo asigna el RoomManager: se invoca cuando la sala queda sin nadie. */
  public onEmpty?: () => void;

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
    const { lightingPreset: _ignoredLighting, ...baseConfig } = config;
    this.config = {
      ...baseConfig,
      playTier: resolvePlayTier(config.playTier),
      ballType: resolveBallType(config.ballType),
      courtTheme: resolveCourtThemeId(config.courtTheme),
    };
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

  public get hasReplaceableBot(): boolean {
    if (this.isCompetitive || this.status !== 'playing' || !this.engine) return false;
    return this.slots.some(
      (s) => s.isBot && (!s.reservedFor || !this.reconnects.has(s.reservedFor)),
    );
  }

  public get queueCount(): number {
    return this.queue.filter((q) => q.inQueue).length;
  }

  public get totalHumans(): number {
    return this.humanCount + this.queue.length;
  }

  public get isCompetitive(): boolean {
    return resolvePlayTier(this.config.playTier) === 'competitive';
  }

  public hasPendingReconnects(): boolean {
    return this.reconnects.size > 0;
  }

  /** En competitivo la partida se congela mientras alguien con lugar en cancha se reconecta. */
  public get isPaused(): boolean {
    if (!this.isCompetitive || this.status !== 'playing') return false;
    for (const t of this.reconnects.values()) if (t.kind === 'slot') return true;
    return false;
  }

  /** ¿Este jugador tiene un lugar (en cancha o cola) esperándolo tras perder conexión? */
  public canReconnect(playerId: string): boolean {
    return (
      this.reconnects.has(playerId) ||
      this.slots.some((s) => s.reservedFor === playerId)
    );
  }

  private nextQueueIdx(): number {
    return this.queue.findIndex((q) => q.inQueue && !q.disconnectedUntil);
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
        const nextIdx = this.nextQueueIdx();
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

  public addPlayer(
    profile: PlayerProfile,
  ): {
    ok: boolean;
    asSpectator: boolean;
    error?: string;
    reconnected?: boolean;
    replacedBot?: boolean;
  } {
    if (this.canReconnect(profile.id)) {
      return this.reconnectPlayer(profile);
    }
    if (this.isActivePlayer(profile.id)) {
      return { ok: true, asSpectator: false, reconnected: true };
    }
    if (this.queue.some((q) => q.player.id === profile.id)) {
      return { ok: true, asSpectator: true, reconnected: true };
    }
    if (this.isCompetitive && this.status !== 'lobby' && !this.allowQueue) {
      return { ok: false, asSpectator: false, error: 'Esa partida ya comenzó.' };
    }

    if (!this.allowQueue) {
      if (this.status !== 'lobby') {
        if (this.status === 'playing' && !this.isCompetitive && this.engine) {
          const botSlot = this.slots.find(
            (s) => s.isBot && (!s.reservedFor || !this.reconnects.has(s.reservedFor)),
          );
          const oldId = botSlot?.player?.id;
          if (botSlot && oldId && this.engine.replaceParticipant(oldId, profile)) {
            botSlot.isBot = false;
            botSlot.player = profile;
            botSlot.ready = true;
            botSlot.reservedFor = null;
            botSlot.disconnectedUntil = null;
            this.comCover.delete(botSlot.slotIndex);
            this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
            this.pushSystemMessage(`${profile.nickname} entra a la cancha reemplazando a COM.`);
            return { ok: true, asSpectator: false, replacedBot: true };
          }
        }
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

    if (this.status === 'lobby' || this.status === 'finished') {
      const empty = this.slots.find((s) => !s.isBot && s.player === null && !s.reservedFor);
      if (empty) {
        empty.player = profile;
        empty.ready = true;
        return { ok: true, asSpectator: false };
      }
      const botSlot = this.slots.find((s) => s.isBot && !s.reservedFor);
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
    // Casual: si hay un COM en cancha (sin ventana de reconexión activa), se reemplaza de inmediato
    const replacedAny = this.fillAbandonedSlots();
    const isNowActive = this.isActivePlayer(profile.id);
    return {
      ok: true,
      asSpectator: !isNowActive,
      replacedBot: replacedAny && isNowActive,
    };
  }

  // ───────────── Desconexión / reconexión ─────────────

  private clearTicket(playerId: string): ReconnectTicket | null {
    const t = this.reconnects.get(playerId);
    if (!t) return null;
    clearTimeout(t.timer);
    this.reconnects.delete(playerId);
    return t;
  }

  private clearAllTickets(): void {
    for (const t of this.reconnects.values()) clearTimeout(t.timer);
    this.reconnects.clear();
  }

  private broadcast(): void {
    this.io.to(this.code).emit('room:updated', this.toState());
  }

  /**
   * Pérdida de conexión (no es una salida voluntaria). Reserva el lugar un tiempo:
   * - Casual en partida: un COM juega mientras tanto; si no vuelve a tiempo y hay cola, entra la cola.
   * - Competitivo en partida: la partida se congela hasta que vuelva; si no, pierde por abandono.
   * - Lobby / entre partidas: el lugar se libera en el acto (la cola entra).
   * - Cola/gradas: conserva su turno unos segundos.
   */
  public handleDisconnect(playerId: string): void {
    if (this.reconnects.has(playerId)) return;
    const now = Date.now();

    const qEntry = this.queue.find((q) => q.player.id === playerId);
    if (qEntry) {
      const until = now + QUEUE_RECONNECT_MS;
      qEntry.disconnectedUntil = until;
      this.registerTicket(playerId, 'queue', now, until, () => this.expireQueueTicket(playerId));
      return;
    }

    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot || !slot.player) return;

    if (this.status !== 'playing' || !this.engine) {
      const until = now + LOBBY_RECONNECT_MS;
      slot.reservedFor = playerId;
      slot.disconnectedUntil = until;
      this.registerTicket(playerId, 'lobby', now, until, () => this.expireLobbyTicket(playerId));
      this.broadcast();
      return;
    }

    const name = slot.player.nickname;
    if (this.isCompetitive) {
      const remaining = COMPETITIVE_PAUSE_BUDGET_MS - (this.pauseUsed.get(playerId) ?? 0);
      if (remaining <= 0) {
        this.handleCompetitiveAbandon(playerId, `${name} agotó su tiempo de reconexión.`);
        return;
      }
      const until = now + Math.min(COMPETITIVE_RECONNECT_MS, remaining);
      slot.disconnectedUntil = until;
      this.registerTicket(playerId, 'slot', now, until, () => this.expireCompetitiveTicket(playerId));
      this.pushSystemMessage(
        `${name} perdió la conexión. Partida en pausa hasta ${Math.round((until - now) / 1000)} s.`,
      );
      this.broadcast();
      return;
    }

    // Casual: COM provisional + lugar reservado
    const until = now + CASUAL_RESERVE_MS;
    slot.isBot = true;
    slot.reservedFor = playerId;
    slot.disconnectedUntil = until;
    this.comCover.add(slot.slotIndex);
    this.engine.convertPlayerToBot(playerId, `${name} (COM)`);
    this.registerTicket(playerId, 'slot', now, until, () => this.expireCasualTicket(playerId));
    this.pushSystemMessage(
      `${name} perdió la conexión. Un COM lo cubre; su lugar se reserva ${CASUAL_RESERVE_MS / 1000} s.`,
    );
    this.broadcast();
  }

  private registerTicket(
    playerId: string,
    kind: 'slot' | 'queue' | 'lobby',
    startedAt: number,
    until: number,
    onExpire: () => void,
  ): void {
    const timer = setTimeout(() => {
      this.reconnects.delete(playerId);
      onExpire();
    }, Math.max(0, until - startedAt));
    this.reconnects.set(playerId, { kind, startedAt, until, timer });
  }

  private expireLobbyTicket(playerId: string): void {
    this.removePlayer(playerId);
    this.afterTicketChange();
  }

  private expireQueueTicket(playerId: string): void {
    const idx = this.queue.findIndex((q) => q.player.id === playerId);
    if (idx >= 0) this.queue.splice(idx, 1);
    if (this.hostId === playerId) this.transferHost();
    this.afterTicketChange();
  }

  private expireCompetitiveTicket(playerId: string): void {
    const slot = this.slots.find((s) => s.player?.id === playerId);
    const name = slot?.player?.nickname ?? 'Jugador';
    this.handleCompetitiveAbandon(playerId, `${name} no volvió a tiempo.`);
  }

  /**
   * Abandono en competitivo:
   * - Si aún queda otro jugador humano en su equipo (2v2), ese jugador sigue jugando solo (1v2).
   * - Si el equipo se queda sin jugadores humanos (1v1 o se fueron los dos), pierde por abandono.
   */
  private handleCompetitiveAbandon(playerId: string, reasonText: string): void {
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot || !this.engine || this.status !== 'playing') return;
    const team = slot.team;
    const name = slot.player?.nickname ?? 'Jugador';
    this.abandonedIds.add(playerId);

    const remainingMate = this.slots.find(
      (s) =>
        s.team === team &&
        !s.isBot &&
        s.player !== null &&
        s.player.id !== playerId &&
        !this.abandonedIds.has(s.player.id),
    );

    if (remainingMate?.player) {
      // Sigue jugando solo (1v2) sin COM
      slot.player = null;
      slot.isBot = false;
      slot.ready = false;
      slot.reservedFor = null;
      slot.disconnectedUntil = null;
      this.turnReadyIds.delete(playerId);
      if (this.hostId === playerId) this.transferHostExcluding(playerId);
      this.engine.markPlayerInactive(playerId, `${name} (fuera)`);
      this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
      if (this.surrenderVote && this.surrenderVote.team === team) {
        this.surrenderVote.yesIds.delete(playerId);
        if (this.surrenderVote.yesIds.has(remainingMate.player.id)) {
          this.clearSurrenderVote();
          this.forfeitTeam(team, 'RENDICIÓN', []);
          return;
        }
        this.clearSurrenderVote();
      }
      this.pushSystemMessage(`${reasonText} ${remainingMate.player.nickname} sigue jugando solo.`);
      this.afterTicketChange();
      return;
    }

    // Ya no queda nadie en ese equipo: derrota por abandono
    this.pushSystemMessage(`${reasonText} Pierde por abandono.`);
    this.clearSurrenderVote();
    if (this.hostId === playerId) this.transferHostExcluding(playerId);
    this.forfeitTeam(team, 'VICTORIA POR ABANDONO', Array.from(this.abandonedIds));
  }

  private expireCasualTicket(playerId: string): void {
    const slot = this.slots.find((s) => s.reservedFor === playerId);
    if (slot) {
      slot.disconnectedUntil = null;
      // Si hay alguien esperando, cede el lugar; si no, el COM sigue y el lugar queda reservado hasta el final
      this.fillAbandonedSlots();
    }
    this.afterTicketChange();
  }

  private afterTicketChange(): void {
    if (this.humanCount === 0 && this.queue.length === 0 && this.reconnects.size === 0) {
      this.onEmpty?.();
      return;
    }
    this.broadcast();
  }

  /** Casual: cede los lugares ocupados por COM (sin ventana de reconexión activa) a la cola. */
  private fillAbandonedSlots(): boolean {
    if (this.status !== 'playing' || !this.engine || this.isCompetitive) return false;
    // Prioridad 1: COM que cubren a un jugador desconectado que ya expiró.
    // Prioridad 2: cualquier otro COM jugando en la cancha en partida casual.
    const candidateSlots = [
      ...Array.from(this.comCover)
        .map((idx) => this.slots[idx])
        .filter((s): s is RoomSlot => Boolean(s)),
      ...this.slots.filter((s) => s.isBot && !this.comCover.has(s.slotIndex)),
    ];
    let replacedAny = false;
    for (const slot of candidateSlots) {
      if (!slot.isBot) {
        this.comCover.delete(slot.slotIndex);
        continue;
      }
      const holder = slot.reservedFor ?? null;
      if (holder && this.reconnects.has(holder)) continue; // aún dentro de la ventana de reserva
      const nextIdx = this.nextQueueIdx();
      if (nextIdx < 0) break;
      const [next] = this.queue.splice(nextIdx, 1);
      const oldId = slot.player?.id;
      if (!oldId || !this.engine.replaceParticipant(oldId, next.player)) {
        this.queue.splice(nextIdx, 0, next);
        continue;
      }
      slot.isBot = false;
      slot.player = next.player;
      slot.ready = true;
      slot.reservedFor = null;
      slot.disconnectedUntil = null;
      this.comCover.delete(slot.slotIndex);
      replacedAny = true;
      this.pushSystemMessage(`${next.player.nickname} entra a la cancha reemplazando a COM.`);
    }
    if (replacedAny) {
      this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
    }
    return replacedAny;
  }

  private reconnectPlayer(
    profile: PlayerProfile,
  ): { ok: boolean; asSpectator: boolean; error?: string; reconnected?: boolean } {
    const id = profile.id;
    const ticket = this.clearTicket(id);
    const now = Date.now();

    const qEntry = this.queue.find((q) => q.player.id === id);
    if (qEntry) {
      qEntry.disconnectedUntil = null;
      this.pushSystemMessage(`${qEntry.player.nickname} volvió a las gradas.`);
      return { ok: true, asSpectator: true, reconnected: true };
    }

    const slot = this.slots.find((s) => s.reservedFor === id || (!s.isBot && s.player?.id === id));
    if (!slot || !slot.player) {
      return { ok: false, asSpectator: false, error: 'Tu lugar ya no está disponible.' };
    }

    if (ticket && this.isCompetitive && ticket.kind === 'slot') {
      this.pauseUsed.set(id, (this.pauseUsed.get(id) ?? 0) + (now - ticket.startedAt));
    }
    const name = slot.player.nickname;
    if (slot.isBot && slot.reservedFor === id && this.engine) {
      slot.isBot = false;
      this.engine.restorePlayerFromBot(id, name);
      this.comCover.delete(slot.slotIndex);
    }
    slot.reservedFor = null;
    slot.disconnectedUntil = null;
    slot.ready = true;
    if (ticket?.kind !== 'lobby') {
      this.pushSystemMessage(`${name} se reconectó.`);
    }
    return { ok: true, asSpectator: false, reconnected: true };
  }

  /** Termina la partida a favor del rival del equipo indicado. */
  private forfeitTeam(
    loser: Team,
    banner = 'VICTORIA POR ABANDONO',
    abandonerIds: string[] = [],
  ): void {
    if (!this.engine || this.status !== 'playing') return;
    const winner: Team = loser === 'A' ? 'B' : 'A';
    this.abandonedIds = new Set(abandonerIds);
    this.forfeitInProgress = true;
    this.engine.forfeitMatch(winner, banner);
    this.forfeitInProgress = false;
  }

  private clearSurrenderVote(): void {
    if (!this.surrenderVote) return;
    clearTimeout(this.surrenderVote.timer);
    this.surrenderVote = null;
  }

  /** Votación de rendición del equipo (solo tras SURRENDER_UNLOCK_SECONDS de juego). */
  public handleSurrenderVote(playerId: string, accept: boolean): void {
    if (this.status !== 'playing' || !this.engine) return;
    const slot = this.slots.find(
      (s) => !s.isBot && s.player?.id === playerId && !this.abandonedIds.has(playerId),
    );
    if (!slot || !slot.player) return;
    if (this.engine.state.elapsedMatchSec < SURRENDER_UNLOCK_SECONDS) return;

    const team = slot.team;
    const name = slot.player.nickname;
    const activeTeamHumans = this.slots.filter(
      (s) =>
        s.team === team &&
        !s.isBot &&
        s.player !== null &&
        !this.abandonedIds.has(s.player.id),
    );
    if (activeTeamHumans.length === 0) return;

    if (!accept) {
      if (this.surrenderVote && this.surrenderVote.team === team) {
        this.clearSurrenderVote();
        this.pushSystemMessage(`${name} rechazó rendirse.`);
        this.broadcast();
      }
      return;
    }

    // Si solo queda 1 humano en el equipo (1v1 o jugando solo en 2v2), se rinde de inmediato
    if (activeTeamHumans.length === 1) {
      this.clearSurrenderVote();
      this.pushSystemMessage(`${name} se rindió.`);
      this.forfeitTeam(team, 'RENDICIÓN', []);
      return;
    }

    // Hay 2 humanos activos en el equipo: requiere ambos votos
    if (!this.surrenderVote || this.surrenderVote.team !== team) {
      const now = Date.now();
      const expiresAt = now + SURRENDER_VOTE_MS;
      const timer = setTimeout(() => {
        if (!this.surrenderVote || this.surrenderVote.team !== team) return;
        this.clearSurrenderVote();
        this.pushSystemMessage('La votación de rendición expiró.');
        this.broadcast();
      }, SURRENDER_VOTE_MS);
      this.surrenderVote = {
        team,
        yesIds: new Set([playerId]),
        startedAt: now,
        expiresAt,
        timer,
      };
      this.pushSystemMessage(`${name} propuso rendirse.`);
      this.broadcast();
      return;
    }

    this.surrenderVote.yesIds.add(playerId);
    if (activeTeamHumans.every((s) => s.player && this.surrenderVote!.yesIds.has(s.player.id))) {
      this.clearSurrenderVote();
      this.pushSystemMessage(`El equipo ${team === 'A' ? 'Azul' : 'Rojo'} se rindió.`);
      this.forfeitTeam(team, 'RENDICIÓN', []);
      return;
    }
    this.broadcast();
  }

  /** Al terminar la partida: libera reservas, COM de relevo y personas que abandonaron. */
  private releaseAfterMatch(): void {
    this.clearAllTickets();
    this.clearSurrenderVote();
    this.comCover.clear();
    for (const slot of this.slots) {
      const abandoned = slot.player && this.abandonedIds.has(slot.player.id);
      if (slot.reservedFor || abandoned) {
        slot.player = null;
        slot.isBot = false;
        slot.ready = false;
      }
      slot.reservedFor = null;
      slot.disconnectedUntil = null;
    }
    for (const id of this.abandonedIds) {
      this.turnReadyIds.delete(id);
      if (this.hostId === id) this.transferHost();
    }
    this.pauseUsed.clear();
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
    const nextIdx = this.nextQueueIdx();
    if (nextIdx < 0) return false;
    const [next] = this.queue.splice(nextIdx, 1);
    slot.isBot = false;
    slot.player = next.player;
    slot.ready = true;
    return true;
  }

  /** Salida voluntaria (o expulsión definitiva). No reserva el lugar. */
  public removePlayer(playerId: string): boolean {
    this.turnReadyIds.delete(playerId);
    if (this.courtVote) delete this.courtVote.votes[playerId];
    this.clearTicket(playerId);

    const qIdx = this.queue.findIndex((q) => q.player.id === playerId);
    if (qIdx >= 0) {
      this.queue.splice(qIdx, 1);
      if (this.hostId === playerId) {
        this.transferHost();
      }
      return true;
    }

    // Lugar reservado (en lobby/fin de partida o casual cubierto por COM): se libera definitivamente
    const reserved = this.slots.find((s) => s.reservedFor === playerId);
    if (reserved) {
      reserved.reservedFor = null;
      reserved.disconnectedUntil = null;
      if (this.status !== 'playing' || !this.engine) {
        reserved.player = null;
        reserved.isBot = false;
        reserved.ready = false;
        this.promoteNextFromQueueIntoSlot(reserved);
      } else {
        this.comCover.add(reserved.slotIndex);
        this.fillAbandonedSlots();
      }
      if (this.hostId === playerId) this.transferHost();
      return true;
    }

    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot) return false;

    if (this.status === 'playing' && this.engine) {
      const prevName = slot.player?.nickname ?? 'Jugador';
      if (this.isCompetitive) {
        this.handleCompetitiveAbandon(playerId, `${prevName} abandonó la partida.`);
        return true;
      }
      // Casual: COM cubre el lugar y, si hay cola, entra la siguiente persona
      slot.isBot = true;
      slot.reservedFor = null;
      this.comCover.add(slot.slotIndex);
      this.engine.convertPlayerToBot(playerId, `${prevName} (COM)`);
      this.pushSystemMessage(`${prevName} salió de la partida.`);
      this.fillAbandonedSlots();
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

  private transferHostExcluding(excludeId: string): void {
    const nextHuman = this.slots.find(
      (s) => !s.isBot && s.player !== null && s.player.id !== excludeId,
    );
    if (nextHuman?.player) {
      this.hostId = nextHuman.player.id;
      return;
    }
    const q = this.queue.find((e) => e.player.id !== excludeId);
    if (q) this.hostId = q.player.id;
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
      // Si estamos en lobby o entre partidas y hay un hueco libre/COM, entra directo a cancha
      if (this.status === 'lobby' || this.status === 'finished') {
        const empty = this.slots.find((s) => (!s.player || s.isBot) && !s.reservedFor);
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
    if (this.isCompetitive) return; // En competitivo no hay COM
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
    const { lightingPreset: _ignoredLighting, ...partialConfig } = partial;
    const nextConfig: MatchConfig = { ...this.config, ...partialConfig };
    delete nextConfig.lightingPreset;
    nextConfig.playTier = resolvePlayTier(nextConfig.playTier);
    nextConfig.ballType = resolveBallType(nextConfig.ballType);
    nextConfig.courtTheme = resolveCourtThemeId(nextConfig.courtTheme);
    this.config = nextConfig;
    if (this.isCompetitive) {
      for (const slot of this.slots) {
        if (slot.isBot) {
          slot.isBot = false;
          slot.player = null;
          slot.ready = false;
        }
      }
    }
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
    this.abandonedIds.clear();
    this.clearAllTickets();
    this.comCover.clear();
    this.pauseUsed.clear();
    this.applyResolvedCourtVote();
    // Sortear ambiente (mañana/tarde/noche/lluvia/nieve) al iniciar cada partida online
    this.config = {
      ...this.config,
      lightingPreset: pickRandomLightingPreset(),
    };

    // Competitivo: sin COM. Se limpian bots heredados de otra configuración
    if (this.isCompetitive) {
      for (const slot of this.slots) {
        if (slot.isBot) {
          slot.isBot = false;
          slot.player = null;
          slot.ready = false;
        }
      }
    }

    // Si hay cola activa, intentar llenar huecos vacíos o bots con personas en cola
    if (this.allowQueue) {
      for (const slot of this.slots) {
        if (!slot.player || slot.isBot) {
          this.promoteNextFromQueueIntoSlot(slot);
        }
      }
    }

    if (this.isCompetitive && this.slots.some((s) => !s.player)) {
      return {
        ok: false,
        error: 'En competitivo no hay COM: faltan jugadores para iniciar.',
      };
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
        // Humanos que terminan con control de su personaje (incluye relevos desde la cola)
        const humanParticipants = this.slots
          .filter((s) => !s.isBot && s.player)
          .map((s) => ({ profile: { ...s.player! }, team: s.team }));
        const abandonedIds = Array.from(this.abandonedIds);
        const forfeit = this.forfeitInProgress;
        if (forfeit && this.engine) {
          this.io.to(this.code).emit('match:state', this.engine.getNetworkSnapshot());
        }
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
          forfeit,
          abandonedIds,
        });
        this.releaseAfterMatch();
        this.io.to(this.code).emit('match:over', {
          winner,
          setsWon,
          playerStats,
          rankingUpdates,
        });
        if (this.allowQueue) {
          this.rotateQueueAfterMatch(winner);
        }
        this.initCourtVote();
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
      if (this.isPaused) {
        // Congelado: esperando reconexión (competitivo)
        lastTimeMs = nowMs;
        accumulatorSec = 0;
        return;
      }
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

    const waitingCount = this.queue.filter((q) => q.inQueue && !q.disconnectedUntil).length;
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
    // Garantizar que ningún humano en cola quede esperando mientras haya un lugar vacío o COM
    for (const slot of this.slots) {
      if ((!slot.player || slot.isBot) && !slot.reservedFor) {
        this.promoteNextFromQueueIntoSlot(slot);
      }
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
        this.autoStartNext();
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
      this.autoStartNext();
      return;
    }
    this.io.to(this.code).emit('room:updated', this.toState());
  }

  /** Inicio automático del siguiente turno; si faltan jugadores (competitivo) vuelve al lobby a esperar. */
  private autoStartNext(): void {
    const res = this.startMatch();
    if (!res.ok) {
      this.status = 'lobby';
      this.turnReadyIds.clear();
      this.pushSystemMessage(res.error ?? 'No se pudo iniciar la partida.');
      this.io.to(this.code).emit('room:updated', this.toState());
    }
  }

  public passTurn(playerId: string): void {
    if (!this.allowQueue || this.status !== 'finished') return;
    const slot = this.slots.find((s) => !s.isBot && s.player?.id === playerId);
    if (!slot || !slot.player) return;
    // No dejar un hueco vacío/COM si no hay otro humano esperando en cola
    if (this.nextQueueIdx() < 0) return;
    const profile = slot.player;
    slot.player = null;
    slot.isBot = false;
    slot.ready = false;
    this.turnReadyIds.delete(playerId);
    if (this.courtVote) delete this.courtVote.votes[playerId];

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

  private initCourtVote(): void {
    const current = resolveCourtThemeId(this.config.courtTheme);
    this.courtVote = {
      options: pickRandomCourtVoteOptions(current),
      votes: {},
      resolvedTheme: null,
      resolvedByRandom: false,
    };
  }

  private applyResolvedCourtVote(): void {
    if (!this.courtVote) return;
    const vote = this.courtVote;
    this.courtVote = null;
    if (vote.resolvedTheme) {
      this.config.courtTheme = resolveCourtThemeId(vote.resolvedTheme);
      return;
    }
    const current = resolveCourtThemeId(this.config.courtTheme);
    const result = resolveCourtVoteWinner(vote, current);
    if (result.hadVotes) {
      this.config.courtTheme = result.theme;
      const labels: Record<CourtThemeId, string> = {
        clasica: 'Clásica',
        pelotari: 'Pelotari',
        alba: 'Alba',
        kai: 'Kai',
        bruno: 'Bruno',
      };
      this.pushSystemMessage(
        result.byRandom
          ? `Siguiente cancha (aleatorio): ${labels[result.theme]}.`
          : `Siguiente cancha votada: ${labels[result.theme]}.`,
      );
    }
  }

  public voteCourt(playerId: string, choice: CourtVoteChoice): boolean {
    if (this.status !== 'finished' || !this.courtVote || this.courtVote.resolvedTheme) {
      return false;
    }
    if (!this.isActivePlayer(playerId)) return false;
    const valid =
      choice === this.courtVote.options[0] ||
      choice === this.courtVote.options[1] ||
      choice === 'random';
    if (!valid) return false;
    if (this.courtVote.votes[playerId] === choice) return true;
    this.courtVote.votes[playerId] = choice;
    this.io.to(this.code).emit('room:updated', this.toState());
    return true;
  }

  public returnToLobby(): boolean {
    if (this.status !== 'finished' && this.status !== 'lobby') return false;
    this.stopTurnTimer();
    this.stopLoop();
    this.turnReadyIds.clear();
    this.applyResolvedCourtVote();
    delete this.config.lightingPreset;
    this.status = 'lobby';
    this.engine = null;
    if (this.allowQueue) {
      for (const slot of this.slots) {
        if ((!slot.player || slot.isBot) && !slot.reservedFor) {
          this.promoteNextFromQueueIntoSlot(slot);
        }
      }
    }
    this.io.to(this.code).emit('room:updated', this.toState());
    this.io.to(this.code).emit('room:returned_to_lobby');
    return true;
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
    this.clearAllTickets();
    this.clearSurrenderVote();
    this.stopTurnTimer();
    this.stopLoop();
    this.engine = null;
  }

  private pausedInfo(): RoomState['paused'] {
    if (!this.isPaused) return null;
    for (const [id, t] of this.reconnects.entries()) {
      if (t.kind !== 'slot') continue;
      const nickname = this.slots.find((s) => s.player?.id === id)?.player?.nickname ?? 'Jugador';
      return { playerId: id, nickname, until: t.until };
    }
    return null;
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
        disconnectedUntil: q.disconnectedUntil ?? null,
      })),
      turnReadyIds: Array.from(this.turnReadyIds),
      turnCountdownSec: this.turnCountdownSec,
      paused: this.pausedInfo(),
      surrenderVote: this.surrenderVote
        ? {
            team: this.surrenderVote.team,
            yesIds: Array.from(this.surrenderVote.yesIds),
            startedAt: this.surrenderVote.startedAt,
            expiresAt: this.surrenderVote.expiresAt,
          }
        : null,
      courtVote: this.courtVote
        ? {
            options: [this.courtVote.options[0], this.courtVote.options[1]],
            votes: { ...this.courtVote.votes },
            resolvedTheme: this.courtVote.resolvedTheme,
            resolvedByRandom: this.courtVote.resolvedByRandom,
          }
        : null,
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
      playTier: resolvePlayTier(this.config.playTier),
      ruleSet: this.config.ruleSet,
      format: this.config.format,
      ballType: resolveBallType(this.config.ballType),
      courtTheme: resolveCourtThemeId(this.config.courtTheme),
      humanCount: this.humanCount,
      maxPlayers: this.maxPlayers,
      allowQueue: this.allowQueue,
      totalHumans: this.totalHumans,
      maxOccupancy: this.maxOccupancy,
      queueCount: this.queueCount,
      status: this.status,
      canReplaceBot: this.hasReplaceableBot,
    };
  }
}
