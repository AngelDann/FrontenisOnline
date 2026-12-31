import {
  AVATAR_OPTIONS,
  KIT_COLORS,
  RANK_TIERS,
  getCharacterDef,
  getRacketDef,
  getRankProgress,
  getShotAccuracyPct,
  type AuthUser,
  type LeaderboardEntry,
  type PlayerProfile,
} from '@frontenis/shared';
import {
  BarChart3,
  Bot,
  Check,
  ChevronRight,
  Flame,
  Gauge,
  Globe,
  LogIn,
  LogOut,
  RefreshCw,
  Shield,
  Shirt,
  Sparkles,
  Target,
  Trophy,
  User,
  UserCheck,
  UserPen,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { fetchMyProfileStats } from '../lib/leaderboard';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme } from '../lib/storage';
import { AvatarBadge } from './AvatarBadge';
import type { LoadoutTab } from './LoadoutScreen';
import { RankBadge } from './RankBadge';

export type ProfileModalTab = 'stats' | 'customize';

interface ProfileSetupModalProps {
  profile: PlayerProfile;
  authUser: AuthUser | null;
  authToken: string | null;
  myRanking: LeaderboardEntry | null;
  courtTheme: CourtTheme;
  initialTab?: ProfileModalTab;
  onRankingLoaded?: (entry: LeaderboardEntry) => void;
  onOpenLoadout: (tab?: LoadoutTab) => void;
  onOpenLeaderboard: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onLogout: () => void;
  onSave: (next: PlayerProfile) => void;
  onClose: () => void;
}

function formatPct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 100);
}

function formatMemberDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ProfileSetupModal({
  profile,
  authUser,
  authToken,
  myRanking,
  courtTheme,
  initialTab = 'stats',
  onRankingLoaded,
  onOpenLoadout,
  onOpenLeaderboard,
  onOpenAuth,
  onLogout,
  onSave,
  onClose,
}: ProfileSetupModalProps) {
  const [activeTab, setActiveTab] = useState<ProfileModalTab>(initialTab);
  const [statsSection, setStatsSection] = useState<'modes' | 'tech' | 'records'>('modes');
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [kitColor, setKitColor] = useState(profile.kitColor);

  const [statsEntry, setStatsEntry] = useState<LeaderboardEntry | null>(myRanking);
  const [totalPlayers, setTotalPlayers] = useState<number>(0);
  const [loadingStats, setLoadingStats] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    const res = await fetchMyProfileStats(profile.id, authToken);
    setStatsEntry(res.entry);
    setTotalPlayers(res.totalPlayers);
    setOfflineMode(res.offline);
    if (res.entry) {
      onRankingLoaded?.(res.entry);
    }
    setLoadingStats(false);
  }, [profile.id, authToken, onRankingLoaded]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const selectedChar = getCharacterDef(profile.characterId);
  const selectedRacket = getRacketDef(profile.racketId);
  const selectedCourt = getCourtThemeInfo(courtTheme);

  const points = statsEntry?.points ?? 0;
  const rankProgress = getRankProgress(points);
  const matchesPlayed = statsEntry?.matchesPlayed ?? 0;
  const wins = statsEntry?.wins ?? 0;
  const losses = statsEntry?.losses ?? 0;
  const winRate = formatPct(wins, matchesPlayed);

  const onlineMatches = statsEntry?.onlineMatches ?? 0;
  const onlineWins = statsEntry?.onlineWins ?? 0;
  const onlineLosses = Math.max(0, onlineMatches - onlineWins);
  const onlineWinRate = formatPct(onlineWins, onlineMatches);

  const soloMatches = statsEntry?.soloMatches ?? 0;
  const soloWins = statsEntry?.soloWins ?? 0;
  const soloLosses = Math.max(0, soloMatches - soloWins);
  const soloWinRate = formatPct(soloWins, soloMatches);

  const shotsTotal = statsEntry?.shotsTotal ?? 0;
  const shotsGood = statsEntry?.shotsGood ?? 0;
  const shotsPerfect = statsEntry?.shotsPerfect ?? 0;
  const shotsSmash = statsEntry?.shotsSmash ?? 0;
  const accuracyPct = getShotAccuracyPct(shotsGood, shotsTotal);
  const winners = statsEntry?.winners ?? 0;
  const unforcedErrors = statsEntry?.unforcedErrors ?? 0;
  const netBalance = winners - unforcedErrors;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playUiClick();
    onSave({
      ...profile,
      nickname: authUser
        ? authUser.username
        : nickname.trim().slice(0, 18) || profile.nickname,
      avatarId,
      kitColor,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-3 sm:p-5 safe-area-inset animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-3xl hud-glass shadow-hud overflow-hidden animate-pop-in"
      >
        {/* Header con identidad y rango */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-slate-900/45 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarBadge avatarId={activeTab === 'customize' ? avatarId : profile.avatarId} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight truncate leading-none">
                  {authUser ? authUser.username : profile.nickname}
                </h2>
                {authUser ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-300">
                    <UserCheck className="w-3 h-3" />
                    Cuenta
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold uppercase text-slate-300">
                    Invitado
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <RankBadge points={points} showPoints size="xs" />
                {statsEntry?.position && (
                  <span className="text-[11px] font-mono font-bold text-limefront">
                    #{statsEntry.position}
                    {totalPlayers > 0 ? ` / ${totalPlayers}` : ''}
                  </span>
                )}
                {authUser?.createdAt && (
                  <span className="hidden sm:inline text-[11px] text-slate-400">
                    · {formatMemberDate(authUser.createdAt)}
                  </span>
                )}
                {offlineMode && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold text-[10px]">
                    Local
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {authUser ? (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onLogout();
                }}
                className="h-9 px-2.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-xs font-bold text-slate-200 hover:text-rose-200 flex items-center gap-1.5 transition"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenAuth('register');
                }}
                className="h-9 px-2.5 rounded-xl bg-limefront text-slate-950 text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 transition"
                title="Crear cuenta"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cuenta</span>
              </button>
            )}
            {activeTab === 'stats' && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  void loadStats();
                }}
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
                title="Actualizar"
                aria-label="Actualizar estadísticas"
              >
                <RefreshCw className={`w-4 h-4 ${loadingStats ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onClose();
              }}
              className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-slate-900/25 border-b border-white/10 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/70 border border-white/10 max-w-xs">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setActiveTab('stats');
              }}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === 'stats'
                  ? 'bg-limefront text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Stats
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setActiveTab('customize');
              }}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === 'customize'
                  ? 'bg-limefront text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <UserPen className="w-3.5 h-3.5" />
              Identidad
            </button>
          </div>
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto scroll-thin p-4 sm:p-5">
          {activeTab === 'stats' ? (
            <div className="space-y-3.5">
              {/* Bloque 1: Rango y progreso */}
              <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <RankBadge points={points} size="md" />
                    <span className="font-mono text-xl font-extrabold text-white tabular-nums">
                      {points.toLocaleString()}{' '}
                      <span className="text-xs font-bold text-slate-400">pts</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onClose();
                      onOpenLeaderboard();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition shrink-0"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Ranking
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                    <span className="text-slate-300 font-bold">
                      {rankProgress.current.name}
                    </span>
                    {rankProgress.next ? (
                      <span className="text-slate-400 tabular-nums">
                        {rankProgress.pointsToNext?.toLocaleString()} pts →{' '}
                        <span className="text-limefront font-bold">{rankProgress.next.name}</span>
                      </span>
                    ) : (
                      <span className="text-limefront font-bold">Máximo</span>
                    )}
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${rankProgress.progressPct}%`,
                        backgroundColor: rankProgress.current.color,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 mt-2.5">
                    {RANK_TIERS.map((tier) => {
                      const reached = points >= tier.minPoints;
                      const isCurrent = rankProgress.current.id === tier.id;
                      return (
                        <div
                          key={tier.id}
                          className={`rounded-lg px-2 py-1 border text-center transition ${
                            isCurrent
                              ? 'bg-white/10 border-limefront/55'
                              : reached
                                ? 'bg-white/[0.04] border-white/15'
                                : 'bg-white/[0.02] border-white/5 opacity-50'
                          }`}
                        >
                          <div
                            className="text-[9.5px] font-extrabold uppercase tracking-wide truncate"
                            style={{ color: tier.color }}
                          >
                            {tier.name}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bloque 2: 4 KPIs principales */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Partidos
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-white tabular-nums">
                    {matchesPlayed}
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                    <span className="text-emerald-300 font-bold">{wins}V</span>
                    <span className="text-slate-500"> · </span>
                    <span className="text-rose-300 font-bold">{losses}D</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Win Rate
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-limefront tabular-nums">
                    {winRate}%
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-limefront transition-all duration-500"
                      style={{ width: `${winRate}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Racha
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-amber-300 tabular-nums">
                    {statsEntry?.winStreak ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Máx{' '}
                    <span className="font-mono font-bold text-slate-200">
                      {statsEntry?.bestWinStreak ?? 0}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tantos
                  </div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-cyan-300 tabular-nums">
                    {statsEntry?.pointsScored ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Sets{' '}
                    <span className="font-mono font-bold text-slate-200">
                      {statsEntry?.setsWon ?? 0}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloque 3: Detalles bajo demanda (3 sub-vistas sin apilar) */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/60 border border-white/10">
                  {(
                    [
                      { id: 'modes', label: 'Modos' },
                      { id: 'tech', label: 'Técnico' },
                      { id: 'records', label: 'Récords' },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setStatsSection(sub.id);
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold transition ${
                        statsSection === sub.id
                          ? 'bg-white/15 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                {statsSection === 'modes' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-cyan-500/[0.06] border border-cyan-400/20 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wide text-cyan-300 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" />
                          Online
                        </span>
                        <span className="text-xs font-mono font-bold text-white">
                          {onlineMatches} PJ
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between font-mono">
                        <span className="text-sm font-bold text-slate-200">
                          {onlineWins}V – {onlineLosses}D
                        </span>
                        <span className="text-sm font-extrabold text-cyan-300">
                          {onlineWinRate}%
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cyan-400 transition-all duration-500"
                          style={{ width: `${onlineWinRate}%` }}
                        />
                      </div>
                    </div>

                    <div className="rounded-2xl bg-limefront/[0.05] border border-limefront/20 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wide text-limefront flex items-center gap-1.5">
                          <Bot className="w-3.5 h-3.5" />
                          VS COM
                        </span>
                        <span className="text-xs font-mono font-bold text-white">
                          {soloMatches} PJ
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between font-mono">
                        <span className="text-sm font-bold text-slate-200">
                          {soloWins}V – {soloLosses}D
                        </span>
                        <span className="text-sm font-extrabold text-limefront">
                          {soloWinRate}%
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-limefront transition-all duration-500"
                          style={{ width: `${soloWinRate}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {statsSection === 'tech' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-cyan-300" />
                          Precisión
                        </span>
                        <span className="font-mono font-extrabold text-cyan-300">
                          {accuracyPct}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cyan-400 transition-all duration-500"
                          style={{ width: `${accuracyPct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                        <span>Buenos {shotsGood.toLocaleString()}</span>
                        <span>Perf. {shotsPerfect.toLocaleString()}</span>
                        <span>Rem. {shotsSmash.toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-3.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-semibold">Balance W − E</span>
                        <span
                          className={`font-mono font-extrabold ${
                            netBalance >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {netBalance >= 0 ? `+${netBalance}` : netBalance}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-1.5 text-center">
                          <div className="text-[10px] uppercase text-emerald-300 font-bold">
                            Winners
                          </div>
                          <div className="font-mono text-sm font-extrabold text-white">
                            {winners}
                          </div>
                        </div>
                        <div className="rounded-lg bg-rose-500/10 border border-rose-400/25 px-2.5 py-1.5 text-center">
                          <div className="text-[10px] uppercase text-rose-300 font-bold">
                            Errores
                          </div>
                          <div className="font-mono text-sm font-extrabold text-white">
                            {unforcedErrors}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {statsSection === 'records' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Gauge className="w-3 h-3 text-limefront" />
                        Vel. Máx
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-limefront tabular-nums">
                        {statsEntry?.maxSpeedKmh ?? 0}{' '}
                        <span className="text-[10px] text-slate-400">km/h</span>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Flame className="w-3 h-3 text-cyan-300" />
                        Peloteo
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-cyan-300 tabular-nums">
                        ×{statsEntry?.longestRally ?? 0}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Zap className="w-3 h-3 text-amber-300" />
                        Rem. Aire
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-amber-300 tabular-nums">
                        {statsEntry?.jumpSmashes ?? 0}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Shield className="w-3 h-3 text-sky-300" />
                        Salvadas
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-sky-300 tabular-nums">
                        {statsEntry?.diveSaves ?? 0}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {matchesPlayed === 0 && (
                <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-slate-400 text-center">
                  Juega una partida para llenar tus estadísticas.
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="max-w-md mx-auto space-y-4">
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {authUser ? 'Usuario' : 'Nombre'}
                </span>
                <input
                  type="text"
                  value={authUser ? authUser.username : nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  disabled={Boolean(authUser)}
                  maxLength={18}
                  placeholder="Pelotari"
                  className="mt-1.5 w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-limefront disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </label>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Emblema
                </span>
                <div className="grid grid-cols-6 gap-2 mt-1.5">
                  {AVATAR_OPTIONS.map((av) => (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setAvatarId(av.id);
                      }}
                      className={`h-11 rounded-xl font-display font-bold text-xs transition flex items-center justify-center border-2 ${
                        avatarId === av.id
                          ? 'scale-105 border-limefront shadow-md'
                          : 'border-white/10 hover:border-white/30'
                      }`}
                      style={{ backgroundColor: av.bg, color: av.color }}
                      title={av.name}
                    >
                      {av.initials}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Shirt className="w-3 h-3" />
                  Uniforme
                </span>
                <div className="grid grid-cols-6 gap-2 mt-1.5">
                  {KIT_COLORS.map((kit) => (
                    <button
                      key={kit.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setKitColor(kit.id);
                      }}
                      title={kit.label}
                      aria-label={kit.label}
                      className={`relative h-10 rounded-xl border-2 flex items-center justify-center overflow-hidden transition ${
                        kitColor === kit.id
                          ? 'scale-105 border-limefront shadow-md'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="w-1/2 h-full" style={{ backgroundColor: kit.primary }} />
                      <span className="w-1/2 h-full" style={{ backgroundColor: kit.secondary }} />
                      {kitColor === kit.id && (
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
                          <Check className="w-4 h-4 text-limefront stroke-[3]" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 hover:brightness-110 transition"
              >
                <Check className="w-4 h-4 stroke-[2.8]" />
                Guardar cambios
              </button>
            </form>
          )}
        </div>

        {/* Footer compartido: acceso rápido a Equipamiento 3D sin duplicarlo entre pestañas */}
        <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-slate-900/35 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenLoadout('character');
            }}
            className="w-full px-3.5 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-900 border border-limefront/30 hover:border-limefront/65 flex items-center justify-between gap-2 text-left transition"
          >
            <div className="flex items-center gap-2 min-w-0 text-xs font-bold text-white">
              <Sparkles className="w-3.5 h-3.5 text-limefront shrink-0" />
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedChar.accentColor }}
              />
              <span className="truncate">{selectedChar.name}</span>
              <span className="text-slate-500">·</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedRacket.visual.accentCss }}
              />
              <span className="truncate">{selectedRacket.name}</span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="hidden sm:inline truncate text-slate-300">{selectedCourt.label}</span>
            </div>
            <ChevronRight className="w-4 h-4 text-limefront shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
