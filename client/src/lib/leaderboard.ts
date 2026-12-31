import {
  buildRankingUpdate,
  calculateMatchPoints,
  getRankForPoints,
  resolveCharacterId,
  resolveRacketId,
  type LeaderboardEntry,
  type LeaderboardFilter,
  type LeaderboardResponse,
  type LeaderboardSort,
  type PlayerRankingUpdate,
  type SoloMatchReportPayload,
  type SoloMatchReportResponse,
} from '@frontenis/shared';

const LOCAL_ENTRY_KEY = 'frontenis_local_rank_v1';

function loadLocalEntry(playerId: string): LeaderboardEntry | null {
  try {
    const raw = localStorage.getItem(LOCAL_ENTRY_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, LeaderboardEntry>;
    return map[playerId] ?? null;
  } catch {
    return null;
  }
}

function saveLocalEntry(entry: LeaderboardEntry): void {
  try {
    const raw = localStorage.getItem(LOCAL_ENTRY_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, LeaderboardEntry>) : {};
    map[entry.playerId] = entry;
    localStorage.setItem(LOCAL_ENTRY_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function applySoloLocally(payload: SoloMatchReportPayload): {
  entry: LeaderboardEntry;
  update: PlayerRankingUpdate;
} {
  const existing = loadLocalEntry(payload.playerId);
  const prevPoints = existing?.points ?? 0;
  const breakdown = calculateMatchPoints({
    won: payload.won,
    isOnline: false,
    format: payload.format,
    botDifficulty: payload.botDifficulty,
    setsWon: payload.setsWon,
    currentPoints: prevPoints,
    stats: payload.stats,
  });
  const update = buildRankingUpdate(payload.playerId, prevPoints, breakdown);
  const nextStreak = payload.won ? (existing?.winStreak ?? 0) + 1 : 0;

  const entry: LeaderboardEntry = {
    playerId: payload.playerId,
    nickname: payload.nickname,
    avatarId: payload.avatarId,
    characterId: resolveCharacterId(payload.characterId),
    racketId: resolveRacketId(payload.racketId),
    isRegistered: Boolean(existing?.isRegistered),
    points: update.newPoints,
    rankId: getRankForPoints(update.newPoints).id,
    matchesPlayed: (existing?.matchesPlayed ?? 0) + 1,
    wins: (existing?.wins ?? 0) + (payload.won ? 1 : 0),
    losses: (existing?.losses ?? 0) + (payload.won ? 0 : 1),
    winStreak: nextStreak,
    bestWinStreak: Math.max(existing?.bestWinStreak ?? 0, nextStreak),
    onlineMatches: existing?.onlineMatches ?? 0,
    onlineWins: existing?.onlineWins ?? 0,
    soloMatches: (existing?.soloMatches ?? 0) + 1,
    soloWins: (existing?.soloWins ?? 0) + (payload.won ? 1 : 0),
    setsWon: (existing?.setsWon ?? 0) + payload.setsWon,
    pointsScored: (existing?.pointsScored ?? 0) + payload.pointsScored,
    winners: (existing?.winners ?? 0) + payload.stats.winners,
    unforcedErrors: (existing?.unforcedErrors ?? 0) + payload.stats.unforcedErrors,
    shotsTotal: (existing?.shotsTotal ?? 0) + payload.stats.shotsTotal,
    shotsGood: (existing?.shotsGood ?? 0) + payload.stats.shotsGood,
    shotsPerfect: (existing?.shotsPerfect ?? 0) + payload.stats.shotsPerfect,
    shotsSmash: (existing?.shotsSmash ?? 0) + payload.stats.shotsSmash,
    jumpSmashes: (existing?.jumpSmashes ?? 0) + payload.stats.jumpSmashes,
    diveSaves: (existing?.diveSaves ?? 0) + payload.stats.diveSaves,
    maxSpeedKmh: Math.max(existing?.maxSpeedKmh ?? 0, payload.stats.maxSpeedKmh),
    longestRally: Math.max(existing?.longestRally ?? 0, payload.stats.longestRally),
    updatedAt: Date.now(),
    position: 1,
  };

  saveLocalEntry(entry);
  return { entry, update };
}

export async function fetchLeaderboard(opts: {
  sort: LeaderboardSort;
  filter: LeaderboardFilter;
  playerId: string;
  token?: string | null;
}): Promise<{ data: LeaderboardResponse; offline: boolean }> {
  try {
    const params = new URLSearchParams({
      sort: opts.sort,
      filter: opts.filter,
      limit: '50',
      playerId: opts.playerId,
    });
    const headers: Record<string, string> = {};
    if (opts.token) {
      headers.Authorization = `Bearer ${opts.token}`;
    }
    const res = await fetch(`/api/leaderboard?${params.toString()}`, {
      credentials: 'include',
      headers,
    });
    if (!res.ok) throw new Error('HTTP error');
    const data = (await res.json()) as LeaderboardResponse;
    if (data.myEntry) {
      saveLocalEntry(data.myEntry);
    }
    return { data, offline: false };
  } catch {
    const local = loadLocalEntry(opts.playerId);
    const entries = local ? [{ ...local, position: 1 }] : [];
    return {
      data: {
        ok: true,
        entries,
        myEntry: entries[0] ?? null,
        totalPlayers: entries.length,
      },
      offline: true,
    };
  }
}

export async function fetchMyRanking(
  playerId: string,
  token?: string | null,
): Promise<LeaderboardEntry | null> {
  const res = await fetchMyProfileStats(playerId, token);
  return res.entry;
}

export async function fetchMyProfileStats(
  playerId: string,
  token?: string | null,
): Promise<{ entry: LeaderboardEntry | null; totalPlayers: number; offline: boolean }> {
  try {
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `/api/leaderboard/me?playerId=${encodeURIComponent(playerId)}`,
      { credentials: 'include', headers },
    );
    if (!res.ok) throw new Error('HTTP error');
    const data = (await res.json()) as {
      ok: boolean;
      entry?: LeaderboardEntry | null;
      totalPlayers?: number;
    };
    if (data.ok) {
      if (data.entry) {
        saveLocalEntry(data.entry);
      }
      return {
        entry: data.entry ?? loadLocalEntry(playerId),
        totalPlayers: typeof data.totalPlayers === 'number' ? data.totalPlayers : 0,
        offline: false,
      };
    }
    const cached = loadLocalEntry(playerId);
    return { entry: cached, totalPlayers: cached ? 1 : 0, offline: false };
  } catch {
    const cached = loadLocalEntry(playerId);
    return { entry: cached, totalPlayers: cached ? 1 : 0, offline: true };
  }
}

export async function reportSoloMatch(
  payload: SoloMatchReportPayload,
  token?: string | null,
): Promise<{ entry: LeaderboardEntry; update: PlayerRankingUpdate; offline: boolean }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch('/api/leaderboard/report-solo', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('HTTP error');
    const data = (await res.json()) as SoloMatchReportResponse;
    if (data.ok && data.entry && data.update) {
      saveLocalEntry(data.entry);
      return { entry: data.entry, update: data.update, offline: false };
    }
    throw new Error(data.error || 'Invalid response');
  } catch {
    const local = applySoloLocally(payload);
    return { ...local, offline: true };
  }
}

export function getCachedMyRanking(playerId: string): LeaderboardEntry | null {
  return loadLocalEntry(playerId);
}
