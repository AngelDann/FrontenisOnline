import {
  getRankProgress,
  getShotAccuracyPct,
  type MatchState,
  type PlayerMatchStats,
  type PlayerRankingUpdate,
  type RoomState,
  type Team,
} from '@frontenis/shared';
import {
  Award,
  Check,
  Clock,
  Flag,
  Flame,
  Gauge,
  Home,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { MatchScoreboard } from './MatchScoreboard';
import { RankBadge } from './RankBadge';

interface MatchOverModalProps {
  state: MatchState;
  localTeam: Team;
  canRematch: boolean;
  isSpectator?: boolean;
  isOnline?: boolean;
  pingMs?: number | null;
  room?: RoomState | null;
  localPlayerId?: string;
  localStats?: PlayerMatchStats | null;
  allMatchStats?: Record<string, PlayerMatchStats> | null;
  rankingUpdate?: PlayerRankingUpdate | null;
  onRematch: () => void;
  onTurnReady?: () => void;
  onPassTurn?: () => void;
  onOpenLeaderboard?: () => void;
  onExit: () => void;
}

export function MatchOverModal({
  state,
  localTeam,
  canRematch,
  isSpectator = false,
  isOnline = false,
  pingMs = null,
  room = null,
  localPlayerId,
  localStats,
  allMatchStats,
  rankingUpdate,
  onRematch,
  onTurnReady,
  onPassTurn,
  onOpenLeaderboard,
  onExit,
}: MatchOverModalProps) {
  const winnerTeam: Team = state.matchWinner ?? 'A';
  const won = !isSpectator && winnerTeam === localTeam;

  const hasQueueFlow = Boolean(room?.allowQueue);
  const isUpForNextTurn = Boolean(
    hasQueueFlow &&
      localPlayerId &&
      room?.slots.some((s) => !s.isBot && s.player?.id === localPlayerId),
  );
  const isTurnReady = Boolean(
    localPlayerId && room?.turnReadyIds.includes(localPlayerId),
  );
  const nextTeamA = room?.slots.filter((s) => s.team === 'A' && s.player) ?? [];
  const nextTeamB = room?.slots.filter((s) => s.team === 'B' && s.player) ?? [];
  const waitingQueue = room?.queue.filter((q) => q.inQueue) ?? [];

  const progress = rankingUpdate ? getRankProgress(rankingUpdate.newPoints) : null;
  const accuracyPct = localStats
    ? getShotAccuracyPct(localStats.shotsGood, localStats.shotsTotal)
    : 0;
  const balance = localStats ? localStats.winners - localStats.unforcedErrors : 0;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex flex-col justify-between gap-2 p-3 sm:p-5 safe-area-inset overflow-y-auto scroll-thin">
      {/* Banner superior compacto para dejar despejada la escena 3D de victoria/derrota */}
      <div className="flex flex-col items-center text-center animate-pop-in">
        <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-hud">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              won ? 'bg-limefront/20 text-limefront' : 'bg-rose-500/20 text-rose-400'
            }`}
          >
            {won ? <Trophy className="w-5 h-5" /> : <Flag className="w-5 h-5" />}
          </div>
          <div className="text-left">
            <h2
              className={`font-display text-2xl sm:text-3xl font-extrabold italic leading-none tracking-tight ${
                isSpectator ? 'text-cyan-300' : won ? 'text-limefront' : 'text-white'
              }`}
            >
              {isSpectator
                ? `¡EQUIPO ${winnerTeam} GANÓ!`
                : won
                  ? '¡VICTORIA!'
                  : 'DERROTA'}
            </h2>
            <div className="mt-1 flex items-center gap-2 text-xs font-mono text-slate-300">
              <span className="font-bold text-white tabular-nums">
                {state.scores.A} – {state.scores.B}
              </span>
              <span className="text-slate-600">|</span>
              <span>
                SETS {state.setsWon.A}–{state.setsWon.B}
              </span>
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1 text-limefront">
                <Gauge className="w-3 h-3" /> {state.maxSpeedKmh} km/h
              </span>
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <Flame className="w-3 h-3" /> ×{state.longestRally}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Panel inferior: Progreso de rango + Stats + Quién ganó vs Quién perdió + botones */}
      <div className="w-full max-w-4xl mx-auto pointer-events-auto animate-pop-in space-y-2.5">
        {(rankingUpdate || localStats) && (
          <div className="rounded-2xl bg-slate-950/85 border border-limefront/35 backdrop-blur-md p-3 sm:p-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {rankingUpdate && progress && (
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <RankBadge points={rankingUpdate.newPoints} size="sm" />
                    <span
                      className={`font-mono text-xs sm:text-sm font-extrabold tabular-nums ${
                        rankingUpdate.delta >= 0 ? 'text-limefront' : 'text-rose-400'
                      }`}
                    >
                      {rankingUpdate.delta >= 0
                        ? `+${rankingUpdate.delta} pts`
                        : `${rankingUpdate.delta} pts`}
                    </span>
                    <span className="text-xs font-mono text-slate-300 tabular-nums">
                      ({rankingUpdate.newPoints.toLocaleString()} pts)
                    </span>
                    {rankingUpdate.promoted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-limefront text-slate-950 text-[10px] font-black uppercase">
                        <Sparkles className="w-3 h-3" />
                        ¡Ascenso a {progress.current.name}!
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: `${progress.progressPct}%`,
                          backgroundColor: progress.current.color,
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {progress.next
                        ? `${progress.pointsToNext} pts para ${progress.next.name}`
                        : 'Rango Máximo'}
                    </span>
                  </div>
                </div>
              )}

              {localStats && (
                <div className="grid grid-cols-5 gap-1.5 text-center shrink-0">
                  <div className="px-2 py-1 rounded-xl bg-white/5 border border-white/10">
                    <div className="text-[9px] uppercase text-slate-400 font-bold">Winners</div>
                    <div className="font-mono text-xs font-extrabold text-emerald-300">
                      {localStats.winners}
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-xl bg-white/5 border border-white/10">
                    <div className="text-[9px] uppercase text-slate-400 font-bold">Errores</div>
                    <div className="font-mono text-xs font-extrabold text-rose-300">
                      {localStats.unforcedErrors}
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-xl bg-white/5 border border-white/10">
                    <div className="text-[9px] uppercase text-slate-400 font-bold">W − E</div>
                    <div
                      className={`font-mono text-xs font-extrabold ${
                        balance >= 0 ? 'text-limefront' : 'text-rose-400'
                      }`}
                    >
                      {balance >= 0 ? `+${balance}` : balance}
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-xl bg-white/5 border border-white/10">
                    <div className="text-[9px] uppercase text-slate-400 font-bold">Precisión</div>
                    <div className="font-mono text-xs font-extrabold text-cyan-300">
                      {accuracyPct}%
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-xl bg-white/5 border border-white/10">
                    <div className="text-[9px] uppercase text-slate-400 font-bold">Remates</div>
                    <div className="font-mono text-xs font-extrabold text-amber-300">
                      {localStats.shotsSmash}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Leaderboard final del partido */}
        <MatchScoreboard
          state={state}
          playerStats={allMatchStats ?? state.playerStats}
          localPlayerId={localPlayerId}
          isOnline={isOnline}
          pingMs={pingMs}
          mode="final"
        />

        {hasQueueFlow && room && (
          <div className="rounded-2xl bg-slate-950/88 border border-cyan-400/45 backdrop-blur-md p-3 sm:p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-display font-extrabold uppercase tracking-wider text-cyan-200">
                <Users className="w-4 h-4 text-cyan-300" />
                <span>Siguiente turno en cancha</span>
                {isUpForNextTurn && (
                  <span className="px-2 py-0.5 rounded-full bg-limefront text-slate-950 text-[10px] font-black">
                    ¡ES TU TURNO!
                  </span>
                )}
              </div>
              {room.turnCountdownSec !== null && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 font-mono text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  Inicia en {room.turnCountdownSec}s
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-1 rounded-lg bg-limefront/15 border border-limefront/30 text-limefront font-bold">
                  A: {nextTeamA.map((s) => s.player?.nickname).join(' / ') || 'COM'}
                </span>
                <span className="text-slate-500 font-extrabold">VS</span>
                <span className="px-2 py-1 rounded-lg bg-orange-400/15 border border-orange-400/30 text-orange-300 font-bold">
                  B: {nextTeamB.map((s) => s.player?.nickname).join(' / ') || 'COM'}
                </span>
                {waitingQueue.length > 0 && (
                  <span className="text-[11px] text-slate-400">
                    · En cola: {waitingQueue.map((q) => q.player.nickname).join(', ')}
                  </span>
                )}
              </div>

              {isUpForNextTurn && onTurnReady && (
                <div className="flex items-center gap-2">
                  {onPassTurn && waitingQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={onPassTurn}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold flex items-center gap-1 transition"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      Pasar turno
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isTurnReady}
                    onClick={onTurnReady}
                    className={`px-3.5 py-1.5 rounded-xl font-display font-extrabold text-xs uppercase flex items-center gap-1.5 transition ${
                      isTurnReady
                        ? 'bg-emerald-500/25 border border-emerald-400/40 text-emerald-200'
                        : 'bg-limefront hover:brightness-110 text-slate-950'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    {isTurnReady ? 'Listo' : '¡Listo para jugar!'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex gap-2.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={onExit}
            className="flex-1 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-white font-semibold text-sm flex items-center justify-center gap-2 transition backdrop-blur-md"
          >
            <Home className="w-4 h-4" />
            Menú
          </button>
          {onOpenLeaderboard && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="flex-1 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-400/40 text-amber-300 font-semibold text-sm flex items-center justify-center gap-2 transition backdrop-blur-md"
            >
              <Award className="w-4 h-4" />
              Ranking
            </button>
          )}
          {canRematch && (
            <button
              type="button"
              onClick={onRematch}
              className="flex-1 py-2.5 rounded-xl bg-limefront hover:brightness-110 text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 transition"
            >
              <RotateCcw className="w-4 h-4" />
              Revancha
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
