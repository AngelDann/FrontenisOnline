import {
  buildRankingUpdate,
  calculateMatchPoints,
  getPerformanceScore,
  getRankForPoints,
  getShotAccuracyPct,
  resolveCharacterId,
  resolveRacketId,
  type BotDifficulty,
  type CharacterId,
  type LeaderboardEntry,
  type LeaderboardFilter,
  type LeaderboardResponse,
  type LeaderboardSort,
  type MatchFormat,
  type PlayerMatchStats,
  type PlayerRankingUpdate,
  type RacketId,
} from '@frontenis/shared';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

interface LeaderboardFilePayload {
  version: 1;
  entries: LeaderboardEntry[];
}

export interface RecordPlayerMatchInput {
  playerId: string;
  nickname: string;
  avatarId: number;
  characterId?: CharacterId;
  racketId?: RacketId;
  isRegistered: boolean;
  won: boolean;
  isOnline: boolean;
  format: MatchFormat;
  botDifficulty?: BotDifficulty;
  setsWon: number;
  pointsScored: number;
  stats: PlayerMatchStats;
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : 0;
  return Math.min(max, Math.max(min, n));
}

function sanitizeStats(raw: PlayerMatchStats): PlayerMatchStats {
  const shotsTotal = clampInt(raw.shotsTotal, 0, 2000);
  const shotsGood = clampInt(raw.shotsGood, 0, shotsTotal);
  const shotsPerfect = clampInt(raw.shotsPerfect, 0, shotsGood);
  const shotsSmash = clampInt(raw.shotsSmash, 0, shotsGood);
  return {
    playerId: String(raw.playerId || ''),
    team: raw.team === 'B' ? 'B' : 'A',
    shotsTotal,
    shotsGood,
    shotsPerfect,
    shotsSmash,
    jumpSmashes: clampInt(raw.jumpSmashes, 0, shotsSmash),
    diveSaves: clampInt(raw.diveSaves, 0, shotsTotal),
    winners: clampInt(raw.winners, 0, 120),
    unforcedErrors: clampInt(raw.unforcedErrors, 0, 120),
    maxSpeedKmh: clampInt(raw.maxSpeedKmh, 0, 260),
    longestRally: clampInt(raw.longestRally, 0, 500),
  };
}

export class LeaderboardStore {
  private readonly filePath: string;
  private readonly entries = new Map<string, LeaderboardEntry>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'leaderboard.json');
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LeaderboardFilePayload>;
      if (!Array.isArray(parsed.entries)) return;
      for (const e of parsed.entries) {
        if (!e || typeof e.playerId !== 'string' || !e.playerId) continue;
        const points = Math.max(0, Math.floor(Number(e.points) || 0));
        const normalized: LeaderboardEntry = {
          playerId: e.playerId,
          nickname: typeof e.nickname === 'string' && e.nickname.trim() ? e.nickname.slice(0, 18) : 'Pelotari',
          avatarId: clampInt(e.avatarId, 0, 5),
          characterId: resolveCharacterId(e.characterId),
          racketId: resolveRacketId(e.racketId),
          isRegistered: Boolean(e.isRegistered),
          points,
          rankId: getRankForPoints(points).id,
          matchesPlayed: clampInt(e.matchesPlayed, 0, 1_000_000),
          wins: clampInt(e.wins, 0, 1_000_000),
          losses: clampInt(e.losses, 0, 1_000_000),
          winStreak: clampInt(e.winStreak, 0, 100_000),
          bestWinStreak: clampInt(e.bestWinStreak, 0, 100_000),
          onlineMatches: clampInt(e.onlineMatches, 0, 1_000_000),
          onlineWins: clampInt(e.onlineWins, 0, 1_000_000),
          soloMatches: clampInt(e.soloMatches, 0, 1_000_000),
          soloWins: clampInt(e.soloWins, 0, 1_000_000),
          setsWon: clampInt(e.setsWon, 0, 1_000_000),
          pointsScored: clampInt(e.pointsScored, 0, 10_000_000),
          winners: clampInt(e.winners, 0, 10_000_000),
          unforcedErrors: clampInt(e.unforcedErrors, 0, 10_000_000),
          shotsTotal: clampInt(e.shotsTotal, 0, 100_000_000),
          shotsGood: clampInt(e.shotsGood, 0, 100_000_000),
          shotsPerfect: clampInt(e.shotsPerfect, 0, 100_000_000),
          shotsSmash: clampInt(e.shotsSmash, 0, 100_000_000),
          jumpSmashes: clampInt(e.jumpSmashes, 0, 10_000_000),
          diveSaves: clampInt(e.diveSaves, 0, 10_000_000),
          maxSpeedKmh: clampInt(e.maxSpeedKmh, 0, 260),
          longestRally: clampInt(e.longestRally, 0, 500),
          updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : Date.now(),
        };
        this.entries.set(normalized.playerId, normalized);
      }
    } catch (err) {
      console.error('[LeaderboardStore] Error cargando leaderboard.json:', err);
    }
  }

  private persist(): Promise<void> {
    const payload: LeaderboardFilePayload = {
      version: 1,
      entries: Array.from(this.entries.values()),
    };
    const json = JSON.stringify(payload, null, 2);
    const tmpFile = `${this.filePath}.tmp`;

    this.writeQueue = this.writeQueue
      .then(async () => {
        await writeFile(tmpFile, json, 'utf8');
        await rename(tmpFile, this.filePath);
      })
      .catch((err) => {
        console.error('[LeaderboardStore] Error guardando leaderboard.json:', err);
      });

    return this.writeQueue;
  }

  public getEntry(playerId: string): LeaderboardEntry | null {
    const e = this.entries.get(playerId);
    return e ? { ...e } : null;
  }

  public syncProfileMeta(meta: {
    playerId: string;
    nickname: string;
    avatarId: number;
    characterId?: CharacterId;
    racketId?: RacketId;
    isRegistered?: boolean;
  }): void {
    const existing = this.entries.get(meta.playerId);
    if (!existing) return;
    existing.nickname = meta.nickname.trim().slice(0, 18) || existing.nickname;
    existing.avatarId = clampInt(meta.avatarId, 0, 5);
    if (meta.characterId) existing.characterId = resolveCharacterId(meta.characterId);
    if (meta.racketId) existing.racketId = resolveRacketId(meta.racketId);
    if (meta.isRegistered !== undefined) existing.isRegistered = meta.isRegistered;
    void this.persist();
  }

  public recordPlayerMatch(input: RecordPlayerMatchInput): {
    entry: LeaderboardEntry;
    update: PlayerRankingUpdate;
  } {
    const cleanStats = sanitizeStats(input.stats);
    const existing = this.entries.get(input.playerId);
    const prevPoints = existing ? existing.points : 0;

    const breakdown = calculateMatchPoints({
      won: input.won,
      isOnline: input.isOnline,
      format: input.format,
      botDifficulty: input.botDifficulty,
      setsWon: clampInt(input.setsWon, 0, 3),
      currentPoints: prevPoints,
      stats: cleanStats,
    });

    const update = buildRankingUpdate(input.playerId, prevPoints, breakdown);

    const nextWinStreak = input.won ? (existing ? existing.winStreak + 1 : 1) : 0;
    const nextBestStreak = Math.max(existing?.bestWinStreak ?? 0, nextWinStreak);

    const updated: LeaderboardEntry = {
      playerId: input.playerId,
      nickname: input.nickname.trim().slice(0, 18) || existing?.nickname || 'Pelotari',
      avatarId: clampInt(input.avatarId, 0, 5),
      characterId: resolveCharacterId(input.characterId ?? existing?.characterId),
      racketId: resolveRacketId(input.racketId ?? existing?.racketId),
      isRegistered: input.isRegistered || Boolean(existing?.isRegistered),
      points: update.newPoints,
      rankId: update.newRank,
      matchesPlayed: (existing?.matchesPlayed ?? 0) + 1,
      wins: (existing?.wins ?? 0) + (input.won ? 1 : 0),
      losses: (existing?.losses ?? 0) + (input.won ? 0 : 1),
      winStreak: nextWinStreak,
      bestWinStreak: nextBestStreak,
      onlineMatches: (existing?.onlineMatches ?? 0) + (input.isOnline ? 1 : 0),
      onlineWins: (existing?.onlineWins ?? 0) + (input.isOnline && input.won ? 1 : 0),
      soloMatches: (existing?.soloMatches ?? 0) + (input.isOnline ? 0 : 1),
      soloWins: (existing?.soloWins ?? 0) + (!input.isOnline && input.won ? 1 : 0),
      setsWon: (existing?.setsWon ?? 0) + clampInt(input.setsWon, 0, 3),
      pointsScored: (existing?.pointsScored ?? 0) + clampInt(input.pointsScored, 0, 80),
      winners: (existing?.winners ?? 0) + cleanStats.winners,
      unforcedErrors: (existing?.unforcedErrors ?? 0) + cleanStats.unforcedErrors,
      shotsTotal: (existing?.shotsTotal ?? 0) + cleanStats.shotsTotal,
      shotsGood: (existing?.shotsGood ?? 0) + cleanStats.shotsGood,
      shotsPerfect: (existing?.shotsPerfect ?? 0) + cleanStats.shotsPerfect,
      shotsSmash: (existing?.shotsSmash ?? 0) + cleanStats.shotsSmash,
      jumpSmashes: (existing?.jumpSmashes ?? 0) + cleanStats.jumpSmashes,
      diveSaves: (existing?.diveSaves ?? 0) + cleanStats.diveSaves,
      maxSpeedKmh: Math.max(existing?.maxSpeedKmh ?? 0, cleanStats.maxSpeedKmh),
      longestRally: Math.max(existing?.longestRally ?? 0, cleanStats.longestRally),
      updatedAt: Date.now(),
    };

    this.entries.set(updated.playerId, updated);
    void this.persist();

    return { entry: { ...updated }, update };
  }

  public getLeaderboard(opts: {
    sort?: LeaderboardSort;
    filter?: LeaderboardFilter;
    limit?: number;
    playerId?: string | null;
  }): LeaderboardResponse {
    const sort: LeaderboardSort =
      opts.sort === 'points' || opts.sort === 'efficiency' || opts.sort === 'records'
        ? opts.sort
        : 'performance';
    const filter: LeaderboardFilter = opts.filter === 'online' ? 'online' : 'all';
    const limit = clampInt(opts.limit ?? 50, 1, 100);

    let list = Array.from(this.entries.values());
    if (filter === 'online') {
      list = list.filter((e) => e.onlineMatches > 0);
    }

    const scoreMap = new Map<string, number>();
    for (const e of list) {
      scoreMap.set(e.playerId, getPerformanceScore(e));
    }

    list.sort((a, b) => {
      if (sort === 'performance') {
        const perfA = scoreMap.get(a.playerId) ?? 0;
        const perfB = scoreMap.get(b.playerId) ?? 0;
        if (perfB !== perfA) return perfB - perfA;
        if (b.points !== a.points) return b.points - a.points;
        const balA = a.winners - a.unforcedErrors;
        const balB = b.winners - b.unforcedErrors;
        if (balB !== balA) return balB - balA;
        return b.wins - a.wins;
      }
      if (sort === 'efficiency') {
        const balA = a.winners - a.unforcedErrors;
        const balB = b.winners - b.unforcedErrors;
        if (balB !== balA) return balB - balA;
        const accA = getShotAccuracyPct(a.shotsGood, a.shotsTotal);
        const accB = getShotAccuracyPct(b.shotsGood, b.shotsTotal);
        if (accB !== accA) return accB - accA;
        return b.points - a.points;
      }
      if (sort === 'records') {
        if (b.maxSpeedKmh !== a.maxSpeedKmh) return b.maxSpeedKmh - a.maxSpeedKmh;
        if (b.longestRally !== a.longestRally) return b.longestRally - a.longestRally;
        return b.jumpSmashes + b.diveSaves - (a.jumpSmashes + a.diveSaves);
      }
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.winners - a.winners;
    });

    const ranked = list.map((e, idx) => ({
      ...e,
      position: idx + 1,
      performanceScore: scoreMap.get(e.playerId) ?? getPerformanceScore(e),
    }));
    const myEntry = opts.playerId
      ? ranked.find((e) => e.playerId === opts.playerId) ?? null
      : null;

    return {
      ok: true,
      entries: ranked.slice(0, limit),
      myEntry,
      totalPlayers: ranked.length,
    };
  }
}
