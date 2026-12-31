import {
  getCharacterDef,
  getShotAccuracyPct,
  type ControlScheme,
  type MatchState,
  type PlayerMatchStats,
  type PlayerState,
  type Team,
} from '@frontenis/shared';
import { Wifi } from 'lucide-react';
import type { ControlBindings } from '../lib/controls';
import { AvatarBadge } from './AvatarBadge';
import { ActionGlyph } from './InputGlyph';

interface MatchScoreboardProps {
  state: MatchState;
  playerStats?: Record<string, PlayerMatchStats> | null;
  localPlayerId?: string;
  isOnline?: boolean;
  pingMs?: number | null;
  mode?: 'overlay' | 'final';
  controlScheme?: ControlScheme;
  controlBindings?: ControlBindings;
  onDismiss?: () => void;
  dismissLabel?: string;
}

/**
 * Puntaje de desempeño en el partido (estilo Rocket League SCORE)
 * para ordenar y comparar rápidamente a los jugadores en cancha.
 */
function computeMatchScore(stats: PlayerMatchStats | undefined): number {
  if (!stats) return 0;
  const raw =
    stats.winners * 100 +
    stats.jumpSmashes * 60 +
    stats.diveSaves * 55 +
    stats.shotsSmash * 30 +
    stats.shotsPerfect * 20 +
    stats.shotsGood * 5 -
    stats.unforcedErrors * 20;
  return Math.max(0, raw);
}

function getPingColor(pingMs: number): string {
  if (pingMs < 60) return 'text-emerald-300';
  if (pingMs < 120) return 'text-amber-300';
  return 'text-rose-300';
}

interface TeamBlockProps {
  team: Team;
  score: number;
  setsWon: number;
  showSets: boolean;
  showExtendedCols: boolean;
  players: PlayerState[];
  statsMap: Record<string, PlayerMatchStats>;
  localPlayerId?: string;
  isOnline: boolean;
  pingMs: number | null;
  isWinner?: boolean;
}

function TeamBlock({
  team,
  score,
  setsWon,
  showSets,
  showExtendedCols,
  players,
  statsMap,
  localPlayerId,
  isOnline,
  pingMs,
  isWinner = false,
}: TeamBlockProps) {
  const isTeamA = team === 'A';
  const sorted = [...players].sort(
    (a, b) => computeMatchScore(statsMap[b.id]) - computeMatchScore(statsMap[a.id]),
  );

  const headerText = isTeamA ? 'text-limefront' : 'text-orange-300';
  const scoreBg = isTeamA
    ? 'bg-limefront/20 border-limefront/45 text-limefront'
    : 'bg-orange-400/20 border-orange-400/45 text-orange-200';
  const rowBg = isTeamA
    ? 'from-lime-950/60 via-slate-900/50 to-lime-950/35 border-limefront/25'
    : 'from-orange-950/60 via-slate-900/50 to-orange-950/35 border-orange-400/25';
  const meRing = isTeamA ? 'ring-1 ring-limefront/70 bg-lime-900/45' : 'ring-1 ring-orange-400/70 bg-orange-900/45';

  return (
    <div className="space-y-1 [@media(max-height:520px)]:space-y-0.5">
      {/* Cabecera de equipo */}
      <div className="flex items-end justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`min-w-[36px] sm:min-w-[44px] h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2 rounded-lg border flex items-center justify-center font-display text-xl sm:text-2xl [@media(max-height:520px)]:text-lg font-extrabold tabular-nums leading-none ${scoreBg}`}
          >
            {score}
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`font-display text-sm sm:text-lg [@media(max-height:520px)]:text-sm font-extrabold italic tracking-wide uppercase leading-none ${headerText}`}
            >
              Equipo {team}
            </span>
            {showSets && (
              <span className="text-[10px] font-mono font-bold text-slate-200/85 bg-white/10 px-1.5 py-0.5 rounded">
                {setsWon} {setsWon === 1 ? 'SET' : 'SETS'}
              </span>
            )}
            {isWinner && (
              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-limefront text-slate-950">
                GANADOR
              </span>
            )}
          </div>
        </div>

        {/* Etiquetas de columnas */}
        <div className="flex items-center gap-1.5 sm:gap-3 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-200/80 pr-1.5 sm:pr-2 shrink-0">
          <span className="w-10 sm:w-12 text-right">PTS</span>
          <span className="w-7 sm:w-9 text-right">WIN</span>
          <span className="w-7 sm:w-9 text-right">ERR</span>
          <span className="w-7 sm:w-9 text-right">REM</span>
          {showExtendedCols && <span className="w-8 sm:w-10 text-right hidden sm:inline">SAL</span>}
          <span className="w-10 sm:w-11 text-right">PREC</span>
          {showExtendedCols && <span className="w-12 text-right hidden md:inline">VEL</span>}
          {isOnline && <span className="w-10 text-right hidden sm:inline">PING</span>}
        </div>
      </div>

      {/* Filas translúcidas de jugadores */}
      <div className="space-y-1">
        {sorted.map((p) => {
          const st = statsMap[p.id];
          const matchScore = computeMatchScore(st);
          const winners = st?.winners ?? 0;
          const errors = st?.unforcedErrors ?? 0;
          const smashes = st?.shotsSmash ?? 0;
          const saves = st?.diveSaves ?? 0;
          const acc = st ? getShotAccuracyPct(st.shotsGood, st.shotsTotal) : 0;
          const maxSpd = st?.maxSpeedKmh ?? 0;
          const isMe = Boolean(localPlayerId && p.id === localPlayerId);
          const charDef = getCharacterDef(p.characterId);

          return (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 [@media(max-height:520px)]:py-1 rounded-xl border bg-gradient-to-r backdrop-blur-sm transition ${rowBg} ${
                isMe ? meRing : ''
              }`}
            >
              {/* Jugador */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <AvatarBadge avatarId={p.avatarId} size="sm" />
                <div className="min-w-0 leading-tight">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-sm">
                      {p.nickname}
                    </span>
                    {isMe && (
                      <span className="text-[9px] font-black uppercase px-1 rounded bg-white/20 text-white shrink-0">
                        Tú
                      </span>
                    )}
                    {p.isBot && (
                      <span className="text-[9px] font-bold uppercase px-1 rounded bg-slate-900/60 text-slate-300 border border-white/10 shrink-0">
                        COM
                      </span>
                    )}
                  </div>
                  <div className="text-[9.5px] sm:text-[10px] font-semibold text-slate-200/75 flex items-center gap-1 truncate">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: charDef.accentColor }}
                    />
                    <span>{charDef.name}</span>
                    {p.role !== 'solo' && (
                      <>
                        <span className="opacity-50">·</span>
                        <span className="uppercase">{p.role}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Estadísticas de este partido */}
              <div className="flex items-center gap-1.5 sm:gap-3 font-mono text-xs sm:text-sm tabular-nums pr-0.5 sm:pr-1 shrink-0">
                <span className="w-10 sm:w-12 text-right font-extrabold text-white drop-shadow-sm">
                  {matchScore}
                </span>
                <span className="w-7 sm:w-9 text-right font-bold text-emerald-300">
                  {winners}
                </span>
                <span className="w-7 sm:w-9 text-right font-bold text-rose-300">
                  {errors}
                </span>
                <span className="w-7 sm:w-9 text-right font-bold text-amber-200">
                  {smashes}
                </span>
                {showExtendedCols && (
                  <span className="w-8 sm:w-10 text-right font-bold text-sky-200 hidden sm:inline">
                    {saves}
                  </span>
                )}
                <span className="w-10 sm:w-11 text-right font-bold text-cyan-200">
                  {acc}%
                </span>
                {showExtendedCols && (
                  <span className="w-12 text-right text-[11px] font-bold text-slate-200 hidden md:inline">
                    {maxSpd > 0 ? `${Math.round(maxSpd)}` : '—'}
                  </span>
                )}
                {isOnline && (
                  <span
                    className={`w-10 text-right text-[11px] font-bold hidden sm:inline-flex items-center justify-end gap-0.5 ${
                      p.isBot
                        ? 'text-slate-400'
                        : isMe && pingMs !== null
                          ? getPingColor(pingMs)
                          : 'text-emerald-300/85'
                    }`}
                  >
                    {p.isBot ? (
                      'COM'
                    ) : isMe && pingMs !== null ? (
                      <>
                        <Wifi className="w-3 h-3 shrink-0" />
                        {pingMs}
                      </>
                    ) : (
                      '—'
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MatchScoreboard({
  state,
  playerStats,
  localPlayerId,
  isOnline = false,
  pingMs = null,
  mode = 'overlay',
  controlScheme = 'mouse-keyboard',
  controlBindings,
  onDismiss,
  dismissLabel,
}: MatchScoreboardProps) {
  const statsMap = playerStats ?? state.playerStats ?? {};
  const teamAPlayers = state.players.filter((p) => p.team === 'A');
  const teamBPlayers = state.players.filter((p) => p.team === 'B');
  const showSets = state.config.format === 'official_bo3';
  const winnerTeam = mode === 'final' ? state.matchWinner : null;

  const showExtendedCols = mode === 'final';

  const content = (
    <div
      className={`w-full max-w-3xl mx-auto rounded-2xl shadow-hud overflow-hidden ${
        mode === 'overlay'
          ? 'hud-glass-subtle p-2.5 sm:p-4 [@media(max-height:520px)]:p-2'
          : 'hud-glass p-2.5 sm:p-3.5 [@media(max-height:520px)]:p-2'
      }`}
    >
      {/* Cabecera compacta */}
      <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 [@media(max-height:520px)]:pb-1 [@media(max-height:520px)]:mb-1.5 border-b border-white/10">
        <div className="flex items-center gap-2 text-[10px] sm:text-xs font-mono font-bold uppercase tracking-wider text-slate-200/90">
          <span>
            {state.config.mode.toUpperCase()} ·{' '}
            {state.config.ruleSet === 'olimpico' ? 'Olímpico' : 'Preolímpico'}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-limefront">
            {mode === 'final' ? 'Resultado final' : 'En vivo'}
          </span>
        </div>

        {mode === 'overlay' && (
          <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-mono text-slate-300">
            {state.maxSpeedKmh > 0 && (
              <span>
                Máx <strong className="text-limefront">{Math.round(state.maxSpeedKmh)}</strong> km/h
              </span>
            )}
            {state.longestRally > 0 && (
              <span>
                Peloteo <strong className="text-cyan-300">×{state.longestRally}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Tablas de equipos */}
      <div className="space-y-3 [@media(max-height:520px)]:space-y-1.5">
        <TeamBlock
          team="A"
          score={state.scores.A}
          setsWon={state.setsWon.A}
          showSets={showSets}
          showExtendedCols={showExtendedCols}
          players={teamAPlayers}
          statsMap={statsMap}
          localPlayerId={localPlayerId}
          isOnline={isOnline}
          pingMs={pingMs}
          isWinner={winnerTeam === 'A'}
        />

        <TeamBlock
          team="B"
          score={state.scores.B}
          setsWon={state.setsWon.B}
          showSets={showSets}
          showExtendedCols={showExtendedCols}
          players={teamBPlayers}
          statsMap={statsMap}
          localPlayerId={localPlayerId}
          isOnline={isOnline}
          pingMs={pingMs}
          isWinner={winnerTeam === 'B'}
        />
      </div>

      {/* Pie contextual en modo overlay */}
      {mode === 'overlay' && (
        <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-center gap-2 text-[10px] sm:text-[11px] text-slate-200/80">
          {dismissLabel ? (
            <span>{dismissLabel}</span>
          ) : (
            <>
              <span>Mantén</span>
              <ActionGlyph
                action="scoreboard"
                scheme={controlScheme}
                bindings={controlBindings}
                size="xs"
                compact
              />
              <span>para ver la tabla</span>
            </>
          )}
        </div>
      )}
    </div>
  );

  if (mode === 'final') {
    return content;
  }

  return (
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center p-2.5 sm:p-5 safe-area-inset ${
        onDismiss ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-3xl pointer-events-none"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </div>
    </div>
  );
}
