import {
  getCharacterDef,
  getPerformanceScore,
  getRankProgress,
  getShotAccuracyPct,
  RANK_TIERS,
  type LeaderboardEntry,
  type LeaderboardFilter,
  type LeaderboardSort,
  type PlayerProfile,
} from '@frontenis/shared';
import {
  Activity,
  BarChart3,
  Flame,
  Gauge,
  Globe,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchLeaderboard } from '../lib/leaderboard';
import { soundEngine } from '../lib/soundEngine';
import { AvatarBadge } from './AvatarBadge';
import { RankBadge } from './RankBadge';

interface LeaderboardModalProps {
  profile: PlayerProfile;
  authToken: string | null;
  onOpenProfile?: () => void;
  onClose: () => void;
}

export function LeaderboardModal({
  profile,
  authToken,
  onOpenProfile,
  onClose,
}: LeaderboardModalProps) {
  const [sort, setSort] = useState<LeaderboardSort>('performance');
  const [filter, setFilter] = useState<LeaderboardFilter>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null);
  const [totalPlayers, setTotalPlayers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchLeaderboard({
      sort,
      filter,
      playerId: profile.id,
      token: authToken,
    });
    setEntries(res.data.entries);
    setMyEntry(res.data.myEntry);
    setTotalPlayers(res.data.totalPlayers);
    setOffline(res.offline);
    setLoading(false);
  }, [sort, filter, profile.id, authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const myPoints = myEntry?.points ?? 0;
  const myProgress = getRankProgress(myPoints);
  const myWinRate =
    myEntry && myEntry.matchesPlayed > 0
      ? Math.round((myEntry.wins / myEntry.matchesPlayed) * 100)
      : 0;
  const myAccuracy = myEntry
    ? getShotAccuracyPct(myEntry.shotsGood, myEntry.shotsTotal)
    : 0;
  const myBalance = myEntry ? myEntry.winners - myEntry.unforcedErrors : 0;
  const myPerformance = myEntry
    ? (myEntry.performanceScore ?? getPerformanceScore(myEntry))
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 safe-area-inset bg-slate-950/75 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col rounded-2xl sm:rounded-3xl bg-slate-950/95 border border-white/15 shadow-hud overflow-hidden animate-pop-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-slate-900/60 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-limefront/15 border border-limefront/40 text-limefront flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-2xl font-extrabold italic tracking-tight text-white leading-none truncate">
                LEADERBOARD <span className="text-limefront">FRONTENIS</span>
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                <span>
                  {totalPlayers}{' '}
                  {totalPlayers === 1 ? 'jugador clasificado' : 'jugadores clasificados'}
                  {sort === 'performance' ? ' · De mejor a peor desempeño' : ''}
                </span>
                {offline && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold text-[10px]">
                    Modo local
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-mono font-bold text-slate-400">
              <kbd className="text-slate-200">Tab</kbd>
              <span>cerrar</span>
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                void load();
              }}
              className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Actualizar ranking"
              aria-label="Actualizar ranking"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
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

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto scroll-thin p-3 sm:p-6 space-y-3 sm:space-y-4">
          {/* Leyenda de los 4 rangos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
            {RANK_TIERS.map((tier) => {
              const isCurrent = myProgress.current.id === tier.id;
              return (
                <div
                  key={tier.id}
                  className={`rounded-xl sm:rounded-2xl p-2 sm:p-2.5 border transition ${
                    isCurrent
                      ? 'bg-white/10 border-limefront/50'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <RankBadge rankId={tier.id} size="xs" />
                    {isCurrent && (
                      <span className="text-[9px] font-extrabold uppercase text-limefront">
                        Tú
                      </span>
                    )}
                  </div>
                  <div className="mt-1 sm:mt-1.5 font-mono text-[10px] sm:text-[11px] font-bold text-slate-200">
                    {tier.maxPoints !== null
                      ? `${tier.minPoints.toLocaleString()} – ${tier.maxPoints.toLocaleString()} pts`
                      : `${tier.minPoints.toLocaleString()}+ pts`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tarjeta de mi desempeño */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-900/90 to-slate-900/50 border border-limefront/30 p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <AvatarBadge avatarId={profile.avatarId} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="font-display font-extrabold text-sm sm:text-lg text-white truncate max-w-[150px] sm:max-w-none">
                      {profile.nickname}
                    </span>
                    <RankBadge points={myPoints} size="xs" />
                    {myEntry?.position && (
                      <span className="text-xs font-mono font-bold text-limefront">
                        #{myEntry.position}
                      </span>
                    )}
                    {onOpenProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          onOpenProfile();
                        }}
                        className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-limefront/20 border border-white/15 hover:border-limefront/50 text-[10px] font-bold text-slate-200 hover:text-limefront transition"
                      >
                        Ver stats
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] sm:text-xs text-slate-300 font-mono">
                    <span className="font-bold text-white">{myPoints.toLocaleString()} pts</span>
                    {myProgress.next ? (
                      <span className="text-slate-400">
                        {' '}
                        · Faltan{' '}
                        <span className="text-limefront font-bold">
                          {myProgress.pointsToNext?.toLocaleString()} pts
                        </span>{' '}
                        para {myProgress.next.name}
                      </span>
                    ) : (
                      <span className="text-limefront font-bold"> · Rango Máximo</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Mini KPIs personales */}
              <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 text-center">
                <div className="px-1.5 sm:px-2.5 py-1.5 rounded-xl bg-limefront/10 border border-limefront/30">
                  <div className="text-[9px] sm:text-[10px] uppercase text-limefront font-bold">
                    Desemp.
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-extrabold text-limefront tabular-nums">
                    {myPerformance.toFixed(1)}
                  </div>
                </div>
                <div className="px-1.5 sm:px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-[9px] sm:text-[10px] uppercase text-slate-400 font-bold">
                    V–D
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-extrabold text-white tabular-nums">
                    {myEntry ? `${myEntry.wins}–${myEntry.losses}` : '0–0'}
                  </div>
                </div>
                <div className="px-1.5 sm:px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-[9px] sm:text-[10px] uppercase text-slate-400 font-bold">
                    Win %
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-extrabold text-limefront tabular-nums">
                    {myWinRate}%
                  </div>
                </div>
                <div className="px-1.5 sm:px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-[9px] sm:text-[10px] uppercase text-slate-400 font-bold">
                    Prec.
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-extrabold text-cyan-300 tabular-nums">
                    {myAccuracy}%
                  </div>
                </div>
                <div className="px-1.5 sm:px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-[9px] sm:text-[10px] uppercase text-slate-400 font-bold">
                    W − E
                  </div>
                  <div
                    className={`font-mono text-xs sm:text-sm font-extrabold tabular-nums ${
                      myBalance >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {myBalance >= 0 ? `+${myBalance}` : myBalance}
                  </div>
                </div>
              </div>
            </div>

            {/* Barra de progreso al siguiente rango */}
            <div className="mt-3">
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${myProgress.progressPct}%`,
                    backgroundColor: myProgress.current.color,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Controles de pestañas y filtro (apilables en móvil) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-white/5 border border-white/10 gap-1">
              {(
                [
                  { id: 'performance', label: 'Desempeño', icon: Activity },
                  { id: 'points', label: 'Puntos', icon: Trophy },
                  { id: 'efficiency', label: 'Eficiencia', icon: BarChart3 },
                  { id: 'records', label: 'Récords', icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sort === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setSort(tab.id);
                    }}
                    className={`px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      active
                        ? 'bg-limefront text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-white/5 border border-white/10 gap-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setFilter('all');
                }}
                className={`px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition ${
                  filter === 'all'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setFilter('online');
                }}
                className={`px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                  filter === 'online'
                    ? 'bg-cyan-400/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                Solo Online
              </button>
            </div>
          </div>

          {/* Lista de jugadores */}
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Cargando clasificación...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 sm:py-12 text-center rounded-2xl bg-white/[0.03] border border-white/10 px-4">
              <Trophy className="w-8 h-8 text-slate-500 mx-auto mb-2" />
              <div className="text-sm font-bold text-slate-200">
                Aún no hay partidos registrados
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Completa una partida Online o VS COM para estrenar el leaderboard y empezar a subir de Rookie a Maestro.
              </p>
            </div>
          ) : (
            <>
              {/* Vista móvil: tarjetas nativas sin scroll horizontal */}
              <div className="sm:hidden space-y-2">
                {entries.map((e, idx) => {
                  const pos = e.position ?? idx + 1;
                  const isMe = e.playerId === profile.id;
                  const winPct =
                    e.matchesPlayed > 0 ? Math.round((e.wins / e.matchesPlayed) * 100) : 0;
                  const accPct = getShotAccuracyPct(e.shotsGood, e.shotsTotal);
                  const bal = e.winners - e.unforcedErrors;
                  const perf = e.performanceScore ?? getPerformanceScore(e);
                  const charDef = getCharacterDef(e.characterId);

                  return (
                    <div
                      key={e.playerId}
                      className={`rounded-2xl p-3 border transition ${
                        isMe
                          ? 'bg-limefront/10 border-limefront/45'
                          : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 text-center font-mono text-sm font-extrabold tabular-nums shrink-0 ${
                              pos === 1
                                ? 'text-limefront'
                                : pos === 2
                                  ? 'text-slate-200'
                                  : pos === 3
                                    ? 'text-amber-400'
                                    : 'text-slate-500'
                            }`}
                          >
                            #{pos}
                          </span>
                          <AvatarBadge avatarId={e.avatarId} size="sm" />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-white truncate flex items-center gap-1">
                              <span className="truncate">{e.nickname}</span>
                              {e.isRegistered && (
                                <UserCheck className="w-3 h-3 text-limefront shrink-0" />
                              )}
                              {isMe && (
                                <span className="text-[9px] font-extrabold uppercase px-1 rounded bg-limefront/20 text-limefront shrink-0">
                                  Tú
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: charDef.accentColor }}
                              />
                              <span>{charDef.name}</span>
                              <span>·</span>
                              <span>{e.matchesPlayed} PJ</span>
                            </div>
                          </div>
                        </div>

                        {/* Métrica destacada derecha */}
                        <div className="text-right shrink-0">
                          {sort === 'performance' && (
                            <>
                              <div className="font-mono text-sm font-extrabold text-limefront tabular-nums">
                                {perf.toFixed(1)}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">desemp.</div>
                            </>
                          )}
                          {sort === 'points' && (
                            <>
                              <div className="font-mono text-sm font-extrabold text-white tabular-nums">
                                {e.points.toLocaleString()}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">pts</div>
                            </>
                          )}
                          {sort === 'efficiency' && (
                            <>
                              <div
                                className={`font-mono text-sm font-extrabold tabular-nums ${
                                  bal >= 0 ? 'text-limefront' : 'text-rose-400'
                                }`}
                              >
                                {bal >= 0 ? `+${bal}` : bal}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">W − E</div>
                            </>
                          )}
                          {sort === 'records' && (
                            <>
                              <div className="font-mono text-sm font-extrabold text-limefront tabular-nums">
                                {e.maxSpeedKmh}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">km/h</div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Fila inferior: rango + métricas secundarias */}
                      <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
                        <RankBadge rankId={e.rankId} size="xs" />

                        {sort === 'performance' && (
                          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                            <span className="font-bold text-limefront">{winPct}% W</span>
                            <span className="text-cyan-300">{accPct}% prec.</span>
                            <span
                              className={bal >= 0 ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}
                            >
                              {bal >= 0 ? `+${bal}` : bal}
                            </span>
                          </div>
                        )}

                        {sort === 'points' && (
                          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                            <span className="text-slate-200">
                              {e.wins}–{e.losses}
                            </span>
                            <span className="font-bold text-limefront">{winPct}%</span>
                            {e.winStreak > 0 && (
                              <span className="text-amber-300">🔥 {e.winStreak}</span>
                            )}
                          </div>
                        )}

                        {sort === 'efficiency' && (
                          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                            <span className="text-emerald-300 font-bold">{e.winners}W</span>
                            <span className="text-rose-300 font-bold">{e.unforcedErrors}E</span>
                            <span className="text-cyan-300">{accPct}% prec.</span>
                          </div>
                        )}

                        {sort === 'records' && (
                          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                            <span className="text-cyan-300 inline-flex items-center gap-0.5">
                              <Flame className="w-3 h-3" />×{e.longestRally}
                            </span>
                            <span className="text-amber-300 inline-flex items-center gap-0.5">
                              <Zap className="w-3 h-3" />
                              {e.jumpSmashes}
                            </span>
                            <span className="text-sky-300 inline-flex items-center gap-0.5">
                              <Shield className="w-3 h-3" />
                              {e.diveSaves}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vista escritorio / tablet: tabla completa */}
              <div className="hidden sm:block rounded-2xl border border-white/10 overflow-x-auto bg-white/[0.02]">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400 bg-white/[0.03]">
                      <th className="py-2.5 px-3 w-10">#</th>
                      <th className="py-2.5 px-3">Jugador</th>
                      <th className="py-2.5 px-3">Rango</th>
                      {sort === 'performance' && (
                        <>
                          <th className="py-2.5 px-3 text-right">Desempeño</th>
                          <th className="py-2.5 px-3 text-right">Win %</th>
                          <th className="py-2.5 px-3 text-right">Precisión</th>
                          <th className="py-2.5 px-3 text-right">W − E</th>
                          <th className="py-2.5 px-3 text-right hidden md:table-cell">Puntos</th>
                        </>
                      )}
                      {sort === 'points' && (
                        <>
                          <th className="py-2.5 px-3 text-right">Puntos</th>
                          <th className="py-2.5 px-3 text-right">V–D</th>
                          <th className="py-2.5 px-3 text-right">Win %</th>
                          <th className="py-2.5 px-3 text-right hidden md:table-cell">Racha</th>
                        </>
                      )}
                      {sort === 'efficiency' && (
                        <>
                          <th className="py-2.5 px-3 text-right">Winners</th>
                          <th className="py-2.5 px-3 text-right">Errores</th>
                          <th className="py-2.5 px-3 text-right">W − E</th>
                          <th className="py-2.5 px-3 text-right">Precisión</th>
                        </>
                      )}
                      {sort === 'records' && (
                        <>
                          <th className="py-2.5 px-3 text-right">Vel. Máx</th>
                          <th className="py-2.5 px-3 text-right">Peloteo</th>
                          <th className="py-2.5 px-3 text-right">Remates Aire</th>
                          <th className="py-2.5 px-3 text-right">Salvadas</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {entries.map((e, idx) => {
                      const pos = e.position ?? idx + 1;
                      const isMe = e.playerId === profile.id;
                      const winPct =
                        e.matchesPlayed > 0 ? Math.round((e.wins / e.matchesPlayed) * 100) : 0;
                      const accPct = getShotAccuracyPct(e.shotsGood, e.shotsTotal);
                      const bal = e.winners - e.unforcedErrors;
                      const perf = e.performanceScore ?? getPerformanceScore(e);
                      const charDef = getCharacterDef(e.characterId);

                      return (
                        <tr
                          key={e.playerId}
                          className={`transition ${
                            isMe
                              ? 'bg-limefront/10 hover:bg-limefront/15'
                              : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono font-extrabold tabular-nums">
                            <span
                              className={
                                pos === 1
                                  ? 'text-limefront'
                                  : pos === 2
                                    ? 'text-slate-200'
                                    : pos === 3
                                      ? 'text-amber-400'
                                      : 'text-slate-500'
                              }
                            >
                              {pos}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AvatarBadge avatarId={e.avatarId} size="sm" />
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate max-w-[180px] flex items-center gap-1">
                                  <span className="truncate">{e.nickname}</span>
                                  {e.isRegistered && (
                                    <UserCheck className="w-3 h-3 text-limefront shrink-0" />
                                  )}
                                  {isMe && (
                                    <span className="text-[9px] font-extrabold uppercase px-1 rounded bg-limefront/20 text-limefront">
                                      Tú
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ backgroundColor: charDef.accentColor }}
                                  />
                                  <span>{charDef.name}</span>
                                  <span>·</span>
                                  <span>{e.matchesPlayed} PJ</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <RankBadge rankId={e.rankId} size="xs" />
                          </td>

                          {sort === 'performance' && (
                            <>
                              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-limefront tabular-nums">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden hidden md:block">
                                    <div
                                      className="h-full rounded-full bg-limefront"
                                      style={{ width: `${Math.min(100, perf)}%` }}
                                    />
                                  </div>
                                  <span>{perf.toFixed(1)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-white tabular-nums">
                                {winPct}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                                {accPct}%
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                                  bal >= 0 ? 'text-emerald-300' : 'text-rose-400'
                                }`}
                              >
                                {bal >= 0 ? `+${bal}` : bal}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-300 hidden md:table-cell tabular-nums">
                                {e.points.toLocaleString()}
                              </td>
                            </>
                          )}

                          {sort === 'points' && (
                            <>
                              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-white tabular-nums">
                                {e.points.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-200 tabular-nums">
                                {e.wins}–{e.losses}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-limefront tabular-nums">
                                {winPct}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-amber-300 hidden md:table-cell tabular-nums">
                                {e.winStreak > 0 ? `🔥 ${e.winStreak}` : '—'}
                              </td>
                            </>
                          )}

                          {sort === 'efficiency' && (
                            <>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300 tabular-nums">
                                {e.winners}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-300 tabular-nums">
                                {e.unforcedErrors}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono font-extrabold tabular-nums ${
                                  bal >= 0 ? 'text-limefront' : 'text-rose-400'
                                }`}
                              >
                                {bal >= 0 ? `+${bal}` : bal}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                                {accPct}%
                              </td>
                            </>
                          )}

                          {sort === 'records' && (
                            <>
                              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-limefront tabular-nums">
                                <span className="inline-flex items-center gap-1 justify-end">
                                  <Gauge className="w-3 h-3" />
                                  {e.maxSpeedKmh} km/h
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                                <span className="inline-flex items-center gap-1 justify-end">
                                  <Flame className="w-3 h-3" />
                                  ×{e.longestRally}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-amber-300 tabular-nums">
                                {e.jumpSmashes}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-sky-300 tabular-nums">
                                {e.diveSaves}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
