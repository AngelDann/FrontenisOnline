import { resolvePlayTier, type CharacterId } from './characters.js';
import type { RacketId } from './rackets.js';
import type { BotDifficulty, MatchFormat, PlayTier, Team } from './types.js';

export type RankId = 'rookie' | 'competidor' | 'veterano' | 'maestro';

export interface RankDef {
  id: RankId;
  name: string;
  shortName: string;
  minPoints: number;
  maxPoints: number | null;
  color: string;
  accentColor: string;
  description: string;
}

export const RANK_TIERS: readonly RankDef[] = [
  {
    id: 'rookie',
    name: 'Rookie',
    shortName: 'ROK',
    minPoints: 0,
    maxPoints: 999,
    color: '#94a3b8',
    accentColor: '#cbd5e1',
    description: 'Primeros pasos en la cancha y dominio del saque y peloteo.',
  },
  {
    id: 'competidor',
    name: 'Competidor',
    shortName: 'CMP',
    minPoints: 1000,
    maxPoints: 2499,
    color: '#38bdf8',
    accentColor: '#7dd3fc',
    description: 'Jugador constante que controla ángulos, efecto y ritmo de partido.',
  },
  {
    id: 'veterano',
    name: 'Veterano',
    shortName: 'VET',
    minPoints: 2500,
    maxPoints: 4999,
    color: '#f59e0b',
    accentColor: '#fcd34d',
    description: 'Alto índice de winners, defensa sólida y lectura táctica del frontón.',
  },
  {
    id: 'maestro',
    name: 'Maestro',
    shortName: 'MST',
    minPoints: 5000,
    maxPoints: null,
    color: '#d9ff3f',
    accentColor: '#a3e635',
    description: 'Élite del frontenis: precisión letal, remates aéreos y dominio total.',
  },
] as const;

export function getRankForPoints(points: number): RankDef {
  const safePts = Math.max(0, Math.floor(Number.isFinite(points) ? points : 0));
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safePts >= RANK_TIERS[i].minPoints) {
      return RANK_TIERS[i];
    }
  }
  return RANK_TIERS[0];
}

export function getNextRank(rankId: RankId): RankDef | null {
  const idx = RANK_TIERS.findIndex((r) => r.id === rankId);
  if (idx < 0 || idx >= RANK_TIERS.length - 1) return null;
  return RANK_TIERS[idx + 1];
}

export interface RankProgress {
  current: RankDef;
  next: RankDef | null;
  points: number;
  pointsInTier: number;
  pointsToNext: number | null;
  progressPct: number;
}

export function getRankProgress(points: number): RankProgress {
  const safePts = Math.max(0, Math.floor(Number.isFinite(points) ? points : 0));
  const current = getRankForPoints(safePts);
  const next = getNextRank(current.id);
  if (!next) {
    return {
      current,
      next: null,
      points: safePts,
      pointsInTier: safePts - current.minPoints,
      pointsToNext: null,
      progressPct: 100,
    };
  }
  const span = Math.max(1, next.minPoints - current.minPoints);
  const pointsInTier = Math.max(0, safePts - current.minPoints);
  const progressPct = Math.min(100, Math.max(0, Math.round((pointsInTier / span) * 100)));
  return {
    current,
    next,
    points: safePts,
    pointsInTier,
    pointsToNext: Math.max(0, next.minPoints - safePts),
    progressPct,
  };
}

export interface PlayerMatchStats {
  playerId: string;
  team: Team;
  shotsTotal: number;
  shotsGood: number;
  shotsPerfect: number;
  shotsSmash: number;
  jumpSmashes: number;
  diveSaves: number;
  winners: number;
  unforcedErrors: number;
  maxSpeedKmh: number;
  longestRally: number;
}

export function createEmptyPlayerMatchStats(playerId: string, team: Team): PlayerMatchStats {
  return {
    playerId,
    team,
    shotsTotal: 0,
    shotsGood: 0,
    shotsPerfect: 0,
    shotsSmash: 0,
    jumpSmashes: 0,
    diveSaves: 0,
    winners: 0,
    unforcedErrors: 0,
    maxSpeedKmh: 0,
    longestRally: 0,
  };
}

export function getShotAccuracyPct(shotsGood: number, shotsTotal: number): number {
  if (shotsTotal <= 0) return 0;
  return Math.round((Math.min(shotsGood, shotsTotal) / shotsTotal) * 100);
}

/**
 * Índice global de desempeño (0 a 100) para ordenar el leaderboard de mejor a peor rendimiento.
 * Combina tasa de victorias (suavizada), precisión de golpeo, balance Winners/Errores y jugadas destacadas.
 */
export function getPerformanceScore(
  entry: Pick<
    LeaderboardEntry,
    | 'matchesPlayed'
    | 'wins'
    | 'shotsTotal'
    | 'shotsGood'
    | 'shotsPerfect'
    | 'shotsSmash'
    | 'winners'
    | 'unforcedErrors'
    | 'jumpSmashes'
    | 'diveSaves'
  >,
): number {
  if (entry.matchesPlayed <= 0) return 0;

  // 1. Tasa de victorias suavizada (hasta 40 pts)
  const smoothedWinRate = (entry.wins + 0.5) / (entry.matchesPlayed + 1);
  const winScore = smoothedWinRate * 40;

  // 2. Precisión de golpes buenos (hasta 25 pts)
  const accRatio =
    entry.shotsTotal > 0 ? Math.min(1, Math.max(0, entry.shotsGood / entry.shotsTotal)) : 0;
  const accScore = accRatio * 25;

  // 3. Balance Winners vs Errores no forzados (hasta 20 pts)
  const decisive = entry.winners + entry.unforcedErrors;
  const balanceRatio = decisive > 0 ? entry.winners / decisive : 0.5;
  const balanceScore = balanceRatio * 20;

  // 4. Calidad técnica y jugadas destacadas (hasta 15 pts)
  const qualityRatio =
    entry.shotsTotal > 0
      ? Math.min(1, (entry.shotsPerfect + entry.shotsSmash * 1.5) / entry.shotsTotal)
      : 0;
  const highlightsPerMatch = (entry.jumpSmashes + entry.diveSaves) / entry.matchesPlayed;
  const qualityScore = qualityRatio * 10 + Math.min(5, highlightsPerMatch * 2.5);

  const total = winScore + accScore + balanceScore + qualityScore;
  return Math.round(Math.min(100, Math.max(0, total)) * 10) / 10;
}

export interface MatchPointsInput {
  won: boolean;
  isOnline: boolean;
  playTier?: PlayTier;
  format: MatchFormat;
  botDifficulty?: BotDifficulty;
  setsWon: number;
  currentPoints: number;
  stats: PlayerMatchStats;
}

export interface MatchPointsBreakdown {
  baseResult: number;
  winnersBonus: number;
  qualityBonus: number;
  highlightsBonus: number;
  errorsPenalty: number;
  setsBonus: number;
  multiplier: number;
  totalDelta: number;
}

export interface PlayerRankingUpdate {
  playerId: string;
  previousPoints: number;
  newPoints: number;
  delta: number;
  previousRank: RankId;
  newRank: RankId;
  promoted: boolean;
  demoted: boolean;
  breakdown: MatchPointsBreakdown;
}

/**
 * Calcula los puntos de ranking ganados o perdidos al finalizar un partido.
 * Combina resultado (victoria/derrota), sets, winners, precisión técnica, jugadas destacadas y errores no forzados.
 */
export function calculateMatchPoints(input: MatchPointsInput): MatchPointsBreakdown {
  const { won, isOnline, playTier, format, setsWon, currentPoints, stats } = input;

  // Solo las partidas competitivas online otorgan o restan puntos de ELO/ranking
  if (!isOnline || resolvePlayTier(playTier) !== 'competitive') {
    return {
      baseResult: 0,
      winnersBonus: 0,
      qualityBonus: 0,
      highlightsBonus: 0,
      errorsPenalty: 0,
      setsBonus: 0,
      multiplier: 0,
      totalDelta: 0,
    };
  }

  // Base por resultado según formato
  const formatWinBase: Record<MatchFormat, number> = {
    quick7: 95,
    set15: 135,
    official_bo3: 180,
  };

  let baseResult: number;
  if (won) {
    baseResult = formatWinBase[format] ?? 120;
  } else {
    // En online, a partir de Competidor (1000+ pts) las derrotas restan ligeramente
    // para que Veterano y Maestro reflejen nivel real, mientras Rookies no se estancan en 0.
    baseResult = currentPoints >= 1000 ? -25 : 15;
  }

  const winnersBonus = Math.min(120, stats.winners * 8);
  const accuracyPct = getShotAccuracyPct(stats.shotsGood, stats.shotsTotal);
  const accuracyBonus = stats.shotsTotal >= 6 && accuracyPct >= 65 ? 20 : 0;
  const qualityBonus = Math.min(
    90,
    stats.shotsPerfect * 4 + stats.shotsSmash * 6 + accuracyBonus,
  );

  const speedBonus = stats.maxSpeedKmh >= 130 ? 10 : 0;
  const highlightsBonus = Math.min(
    80,
    stats.jumpSmashes * 10 + stats.diveSaves * 10 + speedBonus,
  );

  const setsBonus = Math.min(45, Math.max(0, setsWon) * 15);
  const errorsPenalty = -Math.min(40, stats.unforcedErrors * 5);

  const multiplier = 1.0;
  const rawSum = baseResult + winnersBonus + qualityBonus + highlightsBonus + setsBonus + errorsPenalty;
  let totalDelta = Math.round(rawSum * multiplier);

  // Garantizar que una victoria siempre otorgue al menos +15 pts
  if (won && totalDelta < 15) {
    totalDelta = 15;
  }

  return {
    baseResult,
    winnersBonus,
    qualityBonus,
    highlightsBonus,
    errorsPenalty,
    setsBonus,
    multiplier,
    totalDelta,
  };
}

export function buildRankingUpdate(
  playerId: string,
  previousPoints: number,
  breakdown: MatchPointsBreakdown,
): PlayerRankingUpdate {
  const prevSafe = Math.max(0, Math.floor(previousPoints));
  const newPoints = Math.max(0, prevSafe + breakdown.totalDelta);
  const prevRank = getRankForPoints(prevSafe).id;
  const newRank = getRankForPoints(newPoints).id;
  const prevIdx = RANK_TIERS.findIndex((r) => r.id === prevRank);
  const newIdx = RANK_TIERS.findIndex((r) => r.id === newRank);

  return {
    playerId,
    previousPoints: prevSafe,
    newPoints,
    delta: newPoints - prevSafe,
    previousRank: prevRank,
    newRank,
    promoted: newIdx > prevIdx,
    demoted: newIdx < prevIdx,
    breakdown,
  };
}

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  avatarId: number;
  characterId: CharacterId;
  racketId: RacketId;
  isRegistered: boolean;
  points: number;
  rankId: RankId;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winStreak: number;
  bestWinStreak: number;
  onlineMatches: number;
  onlineWins: number;
  soloMatches: number;
  soloWins: number;
  setsWon: number;
  pointsScored: number;
  winners: number;
  unforcedErrors: number;
  shotsTotal: number;
  shotsGood: number;
  shotsPerfect: number;
  shotsSmash: number;
  jumpSmashes: number;
  diveSaves: number;
  maxSpeedKmh: number;
  longestRally: number;
  updatedAt: number;
  position?: number;
  performanceScore?: number;
}

export type LeaderboardSort = 'performance' | 'points' | 'efficiency' | 'records';
export type LeaderboardFilter = 'all' | 'online';

export interface LeaderboardResponse {
  ok: true;
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

export interface SoloMatchReportPayload {
  playerId: string;
  nickname: string;
  avatarId: number;
  characterId: CharacterId;
  racketId: RacketId;
  won: boolean;
  format: MatchFormat;
  botDifficulty: BotDifficulty;
  setsWon: number;
  pointsScored: number;
  stats: PlayerMatchStats;
}

export interface SoloMatchReportResponse {
  ok: boolean;
  entry?: LeaderboardEntry;
  update?: PlayerRankingUpdate;
  error?: string;
}
