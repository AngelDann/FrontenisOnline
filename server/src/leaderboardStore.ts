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
  type PlayTier,
  type PlayerMatchStats,
  type PlayerRankingUpdate,
  type RacketId,
} from '@frontenis/shared';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { SqliteDatabase } from './database.js';

interface LeaderboardFilePayload {
  version: 1;
  entries: Partial<LeaderboardEntry>[];
}

interface LeaderboardRow {
  player_id: string;
  nickname: string;
  avatar_id: number;
  character_id: string;
  racket_id: string;
  is_registered: number;
  points: number;
  rank_id: string;
  matches_played: number;
  wins: number;
  losses: number;
  win_streak: number;
  best_win_streak: number;
  online_matches: number;
  online_wins: number;
  solo_matches: number;
  solo_wins: number;
  sets_won: number;
  points_scored: number;
  winners: number;
  unforced_errors: number;
  shots_total: number;
  shots_good: number;
  shots_perfect: number;
  shots_smash: number;
  jump_smashes: number;
  dive_saves: number;
  max_speed_kmh: number;
  longest_rally: number;
  updated_at: number;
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
  playTier?: PlayTier;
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

function rowToEntry(row: LeaderboardRow): LeaderboardEntry {
  const points = Math.max(0, Math.floor(row.points || 0));
  return {
    playerId: row.player_id,
    nickname: row.nickname,
    avatarId: clampInt(row.avatar_id, 0, 5),
    characterId: resolveCharacterId(row.character_id),
    racketId: resolveRacketId(row.racket_id),
    isRegistered: row.is_registered === 1,
    points,
    rankId: getRankForPoints(points).id,
    matchesPlayed: row.matches_played,
    wins: row.wins,
    losses: row.losses,
    winStreak: row.win_streak,
    bestWinStreak: row.best_win_streak,
    onlineMatches: row.online_matches,
    onlineWins: row.online_wins,
    soloMatches: row.solo_matches,
    soloWins: row.solo_wins,
    setsWon: row.sets_won,
    pointsScored: row.points_scored,
    winners: row.winners,
    unforcedErrors: row.unforced_errors,
    shotsTotal: row.shots_total,
    shotsGood: row.shots_good,
    shotsPerfect: row.shots_perfect,
    shotsSmash: row.shots_smash,
    jumpSmashes: row.jump_smashes,
    diveSaves: row.dive_saves,
    maxSpeedKmh: row.max_speed_kmh,
    longestRally: row.longest_rally,
    updatedAt: row.updated_at,
  };
}

function entryToParams(e: LeaderboardEntry) {
  return {
    playerId: e.playerId,
    nickname: e.nickname,
    avatarId: e.avatarId,
    characterId: e.characterId,
    racketId: e.racketId,
    isRegistered: e.isRegistered ? 1 : 0,
    points: e.points,
    rankId: e.rankId,
    matchesPlayed: e.matchesPlayed,
    wins: e.wins,
    losses: e.losses,
    winStreak: e.winStreak,
    bestWinStreak: e.bestWinStreak,
    onlineMatches: e.onlineMatches,
    onlineWins: e.onlineWins,
    soloMatches: e.soloMatches,
    soloWins: e.soloWins,
    setsWon: e.setsWon,
    pointsScored: e.pointsScored,
    winners: e.winners,
    unforcedErrors: e.unforcedErrors,
    shotsTotal: e.shotsTotal,
    shotsGood: e.shotsGood,
    shotsPerfect: e.shotsPerfect,
    shotsSmash: e.shotsSmash,
    jumpSmashes: e.jumpSmashes,
    diveSaves: e.diveSaves,
    maxSpeedKmh: e.maxSpeedKmh,
    longestRally: e.longestRally,
    updatedAt: e.updatedAt,
  };
}

export class LeaderboardStore {
  private readonly db: SqliteDatabase;
  private readonly legacyDataDir?: string;

  private readonly stmtGetMeta;
  private readonly stmtSetMeta;
  private readonly stmtGetById;
  private readonly stmtGetAll;
  private readonly stmtGetOnline;
  private readonly stmtUpsert;
  private readonly stmtInsertIgnore;
  private readonly stmtSyncMeta;

  constructor(db: SqliteDatabase, legacyDataDir?: string) {
    this.db = db;
    this.legacyDataDir = legacyDataDir;

    this.stmtGetMeta = db.prepare<[string], { value: string }>('SELECT value FROM meta WHERE key = ?');
    this.stmtSetMeta = db.prepare<[string, string]>(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    );
    this.stmtGetById = db.prepare<[string], LeaderboardRow>(
      'SELECT * FROM leaderboard WHERE player_id = ?',
    );
    this.stmtGetAll = db.prepare<[], LeaderboardRow>('SELECT * FROM leaderboard');
    this.stmtGetOnline = db.prepare<[], LeaderboardRow>(
      'SELECT * FROM leaderboard WHERE online_matches > 0',
    );

    this.stmtUpsert = db.prepare(
      `INSERT INTO leaderboard (
        player_id, nickname, avatar_id, character_id, racket_id, is_registered,
        points, rank_id, matches_played, wins, losses, win_streak, best_win_streak,
        online_matches, online_wins, solo_matches, solo_wins, sets_won, points_scored,
        winners, unforced_errors, shots_total, shots_good, shots_perfect, shots_smash,
        jump_smashes, dive_saves, max_speed_kmh, longest_rally, updated_at
      ) VALUES (
        @playerId, @nickname, @avatarId, @characterId, @racketId, @isRegistered,
        @points, @rankId, @matchesPlayed, @wins, @losses, @winStreak, @bestWinStreak,
        @onlineMatches, @onlineWins, @soloMatches, @soloWins, @setsWon, @pointsScored,
        @winners, @unforcedErrors, @shotsTotal, @shotsGood, @shotsPerfect, @shotsSmash,
        @jumpSmashes, @diveSaves, @maxSpeedKmh, @longestRally, @updatedAt
      ) ON CONFLICT(player_id) DO UPDATE SET
        nickname = excluded.nickname,
        avatar_id = excluded.avatar_id,
        character_id = excluded.character_id,
        racket_id = excluded.racket_id,
        is_registered = excluded.is_registered,
        points = excluded.points,
        rank_id = excluded.rank_id,
        matches_played = excluded.matches_played,
        wins = excluded.wins,
        losses = excluded.losses,
        win_streak = excluded.win_streak,
        best_win_streak = excluded.best_win_streak,
        online_matches = excluded.online_matches,
        online_wins = excluded.online_wins,
        solo_matches = excluded.solo_matches,
        solo_wins = excluded.solo_wins,
        sets_won = excluded.sets_won,
        points_scored = excluded.points_scored,
        winners = excluded.winners,
        unforced_errors = excluded.unforced_errors,
        shots_total = excluded.shots_total,
        shots_good = excluded.shots_good,
        shots_perfect = excluded.shots_perfect,
        shots_smash = excluded.shots_smash,
        jump_smashes = excluded.jump_smashes,
        dive_saves = excluded.dive_saves,
        max_speed_kmh = excluded.max_speed_kmh,
        longest_rally = excluded.longest_rally,
        updated_at = excluded.updated_at`,
    );

    this.stmtInsertIgnore = db.prepare(
      `INSERT OR IGNORE INTO leaderboard (
        player_id, nickname, avatar_id, character_id, racket_id, is_registered,
        points, rank_id, matches_played, wins, losses, win_streak, best_win_streak,
        online_matches, online_wins, solo_matches, solo_wins, sets_won, points_scored,
        winners, unforced_errors, shots_total, shots_good, shots_perfect, shots_smash,
        jump_smashes, dive_saves, max_speed_kmh, longest_rally, updated_at
      ) VALUES (
        @playerId, @nickname, @avatarId, @characterId, @racketId, @isRegistered,
        @points, @rankId, @matchesPlayed, @wins, @losses, @winStreak, @bestWinStreak,
        @onlineMatches, @onlineWins, @soloMatches, @soloWins, @setsWon, @pointsScored,
        @winners, @unforcedErrors, @shotsTotal, @shotsGood, @shotsPerfect, @shotsSmash,
        @jumpSmashes, @diveSaves, @maxSpeedKmh, @longestRally, @updatedAt
      )`,
    );

    this.stmtSyncMeta = db.prepare(
      `UPDATE leaderboard
       SET nickname = @nickname,
           avatar_id = @avatarId,
           character_id = @characterId,
           racket_id = @racketId,
           is_registered = @isRegistered
       WHERE player_id = @playerId`,
    );

    this.migrateLegacyLeaderboardJson();
  }

  private migrateLegacyLeaderboardJson(): void {
    if (!this.legacyDataDir) return;
    if (this.stmtGetMeta.get('migrated_leaderboard_json')?.value === '1') return;

    const filePath = path.join(this.legacyDataDir, 'leaderboard.json');
    if (!existsSync(filePath)) return;

    try {
      const raw = readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LeaderboardFilePayload>;
      if (!Array.isArray(parsed.entries)) return;

      const migrate = this.db.transaction((rows: Partial<LeaderboardEntry>[]) => {
        for (const e of rows) {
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
          this.stmtInsertIgnore.run(entryToParams(normalized));
        }
        this.stmtSetMeta.run('migrated_leaderboard_json', '1');
      });

      migrate(parsed.entries);
      console.log(`[LeaderboardStore] Migración de leaderboard.json a SQLite completada (${parsed.entries.length} registros revisados).`);
    } catch (err) {
      console.error('[LeaderboardStore] Error migrando leaderboard.json a SQLite:', err);
    }
  }

  public getEntry(playerId: string): LeaderboardEntry | null {
    const row = this.stmtGetById.get(playerId);
    return row ? rowToEntry(row) : null;
  }

  public syncProfileMeta(meta: {
    playerId: string;
    nickname: string;
    avatarId: number;
    characterId?: CharacterId;
    racketId?: RacketId;
    isRegistered?: boolean;
  }): void {
    const existingRow = this.stmtGetById.get(meta.playerId);
    if (!existingRow) return;
    const existing = rowToEntry(existingRow);
    this.stmtSyncMeta.run({
      playerId: meta.playerId,
      nickname: meta.nickname.trim().slice(0, 18) || existing.nickname,
      avatarId: clampInt(meta.avatarId, 0, 5),
      characterId: meta.characterId ? resolveCharacterId(meta.characterId) : existing.characterId,
      racketId: meta.racketId ? resolveRacketId(meta.racketId) : existing.racketId,
      isRegistered: (meta.isRegistered !== undefined ? meta.isRegistered : existing.isRegistered) ? 1 : 0,
    });
  }

  public recordPlayerMatch(input: RecordPlayerMatchInput): {
    entry: LeaderboardEntry;
    update: PlayerRankingUpdate;
  } {
    const tx = this.db.transaction((matchInput: RecordPlayerMatchInput) => {
      const cleanStats = sanitizeStats(matchInput.stats);
      const existingRow = this.stmtGetById.get(matchInput.playerId);
      const existing = existingRow ? rowToEntry(existingRow) : null;
      const prevPoints = existing ? existing.points : 0;

      const breakdown = calculateMatchPoints({
        won: matchInput.won,
        isOnline: matchInput.isOnline,
        playTier: matchInput.playTier,
        format: matchInput.format,
        botDifficulty: matchInput.botDifficulty,
        setsWon: clampInt(matchInput.setsWon, 0, 3),
        currentPoints: prevPoints,
        stats: cleanStats,
      });

      const update = buildRankingUpdate(matchInput.playerId, prevPoints, breakdown);

      const nextWinStreak = matchInput.won ? (existing ? existing.winStreak + 1 : 1) : 0;
      const nextBestStreak = Math.max(existing?.bestWinStreak ?? 0, nextWinStreak);

      const updated: LeaderboardEntry = {
        playerId: matchInput.playerId,
        nickname: matchInput.nickname.trim().slice(0, 18) || existing?.nickname || 'Pelotari',
        avatarId: clampInt(matchInput.avatarId, 0, 5),
        characterId: resolveCharacterId(matchInput.characterId ?? existing?.characterId),
        racketId: resolveRacketId(matchInput.racketId ?? existing?.racketId),
        isRegistered: matchInput.isRegistered || Boolean(existing?.isRegistered),
        points: update.newPoints,
        rankId: update.newRank,
        matchesPlayed: (existing?.matchesPlayed ?? 0) + 1,
        wins: (existing?.wins ?? 0) + (matchInput.won ? 1 : 0),
        losses: (existing?.losses ?? 0) + (matchInput.won ? 0 : 1),
        winStreak: nextWinStreak,
        bestWinStreak: nextBestStreak,
        onlineMatches: (existing?.onlineMatches ?? 0) + (matchInput.isOnline ? 1 : 0),
        onlineWins: (existing?.onlineWins ?? 0) + (matchInput.isOnline && matchInput.won ? 1 : 0),
        soloMatches: (existing?.soloMatches ?? 0) + (matchInput.isOnline ? 0 : 1),
        soloWins: (existing?.soloWins ?? 0) + (!matchInput.isOnline && matchInput.won ? 1 : 0),
        setsWon: (existing?.setsWon ?? 0) + clampInt(matchInput.setsWon, 0, 3),
        pointsScored: (existing?.pointsScored ?? 0) + clampInt(matchInput.pointsScored, 0, 80),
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

      this.stmtUpsert.run(entryToParams(updated));
      return { entry: updated, update };
    });

    return tx(input);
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

    const rows = filter === 'online' ? this.stmtGetOnline.all() : this.stmtGetAll.all();
    const list = rows.map(rowToEntry);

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
