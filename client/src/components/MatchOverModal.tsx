import { getCharacterDef, type MatchState, type Team } from '@frontenis/shared';
import { Flag, Flame, Gauge, Home, RotateCcw, Trophy } from 'lucide-react';

interface MatchOverModalProps {
  state: MatchState;
  localTeam: Team;
  canRematch: boolean;
  onRematch: () => void;
  onExit: () => void;
}

export function MatchOverModal({
  state,
  localTeam,
  canRematch,
  onRematch,
  onExit,
}: MatchOverModalProps) {
  const winnerTeam: Team = state.matchWinner ?? 'A';
  const won = winnerTeam === localTeam;
  const winners = state.players.filter((p) => p.team === winnerTeam);
  const losers = state.players.filter((p) => p.team !== winnerTeam);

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
                won ? 'text-limefront' : 'text-white'
              }`}
            >
              {won ? '¡VICTORIA!' : 'DERROTA'}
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

      {/* Panel inferior: Quién ganó vs Quién perdió + botones */}
      <div className="w-full max-w-4xl mx-auto pointer-events-auto animate-pop-in">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
          {/* Ganadores */}
          <div className="rounded-2xl bg-slate-950/80 border border-limefront/50 backdrop-blur-md p-3">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-limefront mb-2">
              <Trophy className="w-3.5 h-3.5" />
              Ganadores · Equipo {winnerTeam}
            </div>
            <div className="flex flex-wrap gap-2">
              {winners.map((p) => {
                const char = getCharacterDef(p.characterId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-limefront/10 border border-limefront/25 flex-1 min-w-[140px]"
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs text-slate-950 shrink-0"
                      style={{ backgroundColor: char.accentColor }}
                    >
                      {char.initials}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-xs font-bold text-white truncate">{p.nickname}</div>
                      <div className="text-[10px] text-limefront/90 font-semibold">{char.name}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Perdedores */}
          <div className="rounded-2xl bg-slate-950/80 border border-rose-400/40 backdrop-blur-md p-3">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-rose-300 mb-2">
              <Flag className="w-3.5 h-3.5" />
              Perdedores · Equipo {winnerTeam === 'A' ? 'B' : 'A'}
            </div>
            <div className="flex flex-wrap gap-2">
              {losers.map((p) => {
                const char = getCharacterDef(p.characterId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 flex-1 min-w-[140px] opacity-85"
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs text-slate-950 shrink-0 grayscale-[30%]"
                      style={{ backgroundColor: char.accentColor }}
                    >
                      {char.initials}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">{p.nickname}</div>
                      <div className="text-[10px] text-rose-300/90 font-semibold">{char.name}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex gap-2.5 max-w-sm mx-auto">
          <button
            type="button"
            onClick={onExit}
            className="flex-1 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-white font-semibold text-sm flex items-center justify-center gap-2 transition backdrop-blur-md"
          >
            <Home className="w-4 h-4" />
            Menú
          </button>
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
