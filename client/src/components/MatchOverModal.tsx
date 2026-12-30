import type { MatchState, Team } from '@frontenis/shared';
import { RotateCcw, Trophy, Home } from 'lucide-react';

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
  const won = state.matchWinner === localTeam;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl hud-glass p-6 text-center shadow-hud animate-pop-in">
        <div
          className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-4 ${
            won ? 'bg-limefront/20 text-limefront' : 'bg-rose-500/20 text-rose-400'
          }`}
        >
          <Trophy className="w-8 h-8" />
        </div>

        <h2 className="font-display text-3xl font-bold text-white">
          {won ? '¡VICTORIA!' : 'FIN DEL PARTIDO'}
        </h2>
        <p className="text-sm text-slate-300 mt-1">
          Sets {state.setsWon.A} – {state.setsWon.B} · Último marcador {state.scores.A} – {state.scores.B}
        </p>

        <div className="grid grid-cols-2 gap-3 my-5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Velocidad Máx</div>
            <div className="font-display text-2xl font-bold text-limefront mt-0.5">
              {state.maxSpeedKmh} <span className="text-xs font-normal text-slate-300">km/h</span>
            </div>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Rally más largo</div>
            <div className="font-display text-2xl font-bold text-cyan-300 mt-0.5">
              {state.longestRally} <span className="text-xs font-normal text-slate-300">golpes</span>
            </div>
          </div>
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onExit}
            className="flex-1 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            <Home className="w-4 h-4" />
            Menú
          </button>
          {canRematch && (
            <button
              type="button"
              onClick={onRematch}
              className="flex-1 py-3 rounded-xl bg-limefront hover:brightness-110 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition"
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
