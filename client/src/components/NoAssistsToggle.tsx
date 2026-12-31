import { EyeOff, HelpCircle, Lock } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';
import { ToggleSwitch } from './InputGlyph';

interface NoAssistsToggleProps {
  value: boolean;
  onChange: (value: boolean) => void;
  lockedByCompetitive?: boolean;
  onOpenTierInfo?: () => void;
  className?: string;
}

/**
 * Opción "Modo experto": oculta las ayudas visuales (mira, ángulo, medidor de fuerza, consejos).
 * En modo Competitivo queda bloqueada y solo puede cambiarse volviendo a Casual.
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
      className={`w-full py-2.5 px-3 rounded-xl border flex items-center justify-between gap-2.5 text-left transition ${
        lockedByCompetitive
          ? 'border-amber-300/60 bg-amber-400/10 text-white'
          : checked
            ? 'border-rose-300 bg-rose-500/15 text-white'
            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
      } ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {lockedByCompetitive ? (
          <Lock className="w-4 h-4 shrink-0 text-amber-300" />
        ) : (
          <EyeOff className={`w-4 h-4 shrink-0 ${checked ? 'text-rose-300' : 'text-slate-400'}`} />
        )}
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-xs font-bold flex items-center gap-1.5">
            <span className="truncate">
              {lockedByCompetitive ? 'Sin ayudas' : 'Modo experto'}
            </span>
            {lockedByCompetitive && (
              <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[9px] font-extrabold uppercase shrink-0">
                Fijo
              </span>
            )}
          </span>
          <span className="text-[10px] text-slate-400 truncate">
            {lockedByCompetitive
              ? 'Bloqueado en Competitivo'
              : 'Sin mira, fuerza ni consejos'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <ToggleSwitch
          checked={checked}
          disabled={lockedByCompetitive}
          accent={lockedByCompetitive ? 'amber' : 'rose'}
          ariaLabel={lockedByCompetitive ? 'Sin ayudas fijo en Competitivo' : 'Modo experto sin ayudas'}
          onChange={(next) => {
            soundEngine.playUiClick();
            onChange(next);
          }}
        />
        {onOpenTierInfo && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenTierInfo();
            }}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-amber-200 flex items-center justify-center shrink-0 transition"
            title="Casual vs Competitivo"
            aria-label="Ver detalles de Casual vs Competitivo"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
