import { EyeOff, HelpCircle, Lock } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';

interface NoAssistsToggleProps {
  value: boolean;
  onChange: (value: boolean) => void;
  lockedByCompetitive?: boolean;
  onOpenTierInfo?: () => void;
  className?: string;
}

/**
 * Opción "Modo experto": oculta las ayudas visuales (mira de dirección, ángulo de bote,
 * medidores de fuerza, zona de saque, consejos de lado/golpe fallido, brújula y atajos).
 * En modo Competitivo queda desactivada/bloqueada y solo puede cambiarse volviendo a Casual.
 */
export function NoAssistsToggle({
  value,
  onChange,
  lockedByCompetitive = false,
  onOpenTierInfo,
  className = '',
}: NoAssistsToggleProps) {
  const checked = lockedByCompetitive ? true : value;

  return (
    <div
      className={`w-full py-2.5 px-3 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
        lockedByCompetitive
          ? 'border-amber-300/60 bg-amber-400/10 text-white'
          : checked
            ? 'border-rose-300 bg-rose-500/15 text-white'
            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
      } ${className}`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={lockedByCompetitive}
        onClick={() => {
          if (lockedByCompetitive) return;
          soundEngine.playUiClick();
          onChange(!value);
        }}
        title={
          lockedByCompetitive
            ? 'Las ayudas visuales están desactivadas en modo Competitivo. Cambia a Casual para volver a activarlas.'
            : 'Oculta la mira, el ángulo de golpe, el medidor de fuerza y los consejos en pantalla'
        }
        className={`flex-1 flex items-center justify-between gap-3 text-left min-w-0 ${
          lockedByCompetitive ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {lockedByCompetitive ? (
            <Lock className="w-4 h-4 shrink-0 text-amber-300" />
          ) : (
            <EyeOff className={`w-4 h-4 shrink-0 ${checked ? 'text-rose-300' : 'text-slate-400'}`} />
          )}
          <span className="flex flex-col leading-tight min-w-0">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <span>
                {lockedByCompetitive
                  ? 'Ayudas visuales desactivadas'
                  : 'Modo experto · sin ayudas'}
              </span>
              {lockedByCompetitive && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[9px] font-extrabold uppercase">
                  Fijo
                </span>
              )}
            </span>
            <span className="text-[10px] text-slate-400">
              {lockedByCompetitive
                ? 'Bloqueado en Competitivo · cambia a Casual para activarlas'
                : 'Sin mira, ángulo, medidor de fuerza ni consejos'}
            </span>
          </span>
        </span>
        <span
          className={`relative w-9 h-5 rounded-full shrink-0 transition ${
            lockedByCompetitive
              ? 'bg-amber-400/80 opacity-85'
              : checked
                ? 'bg-rose-400'
                : 'bg-white/15'
          }`}
        >
          <span
            className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
              checked ? 'left-[18px]' : 'left-0.5'
            }`}
          />
        </span>
      </button>

      {onOpenTierInfo && (
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            onOpenTierInfo();
          }}
          className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-amber-200 flex items-center justify-center shrink-0 transition"
          title="Ver detalles de Casual vs Competitivo"
          aria-label="Ver detalles de Casual vs Competitivo"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
