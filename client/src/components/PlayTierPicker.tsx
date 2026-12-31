import type { PlayTier } from '@frontenis/shared';
import { HelpCircle, Sparkles, Trophy } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';

interface PlayTierPickerProps {
  value: PlayTier;
  onChange: (tier: PlayTier) => void;
  onOpenInfo?: () => void;
  compact?: boolean;
  readOnly?: boolean;
  className?: string;
}

/**
 * Selector visual entre Modo Casual (stats de personaje/raqueta + ayudas opcionales)
 * y Modo Competitivo (personajes y raquetas solo cosméticos + ayudas visuales desactivadas).
 */
export function PlayTierPicker({
  value,
  onChange,
  onOpenInfo,
  compact = false,
  readOnly = false,
  className = '',
}: PlayTierPickerProps) {
  const handleSelect = (tier: PlayTier) => {
    if (readOnly || tier === value) return;
    soundEngine.playUiClick();
    onChange(tier);
  };

  if (compact) {
    return (
      <div className={`inline-flex items-center gap-1 ${className}`}>
        {readOnly ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wide border ${
              value === 'competitive'
                ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                : 'bg-limefront/15 border-limefront/40 text-limefront'
            }`}
            title={
              value === 'competitive'
                ? 'Modo Competitivo: personajes y raquetas solo cosméticos, sin ayudas visuales'
                : 'Modo Casual: stats de personaje y raqueta activos, ayudas opcionales'
            }
          >
            {value === 'competitive' ? (
              <Trophy className="w-3 h-3 shrink-0" />
            ) : (
              <Sparkles className="w-3 h-3 shrink-0" />
            )}
            <span>{value === 'competitive' ? 'Competitivo' : 'Casual'}</span>
          </span>
        ) : (
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/75 border border-white/10"
            role="radiogroup"
            aria-label="Modo de juego"
          >
            <button
              type="button"
              role="radio"
              aria-checked={value === 'casual'}
              onClick={() => handleSelect('casual')}
              className={`px-2 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wide inline-flex items-center gap-1 transition ${
                value === 'casual'
                  ? 'bg-limefront text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Casual: estadísticas activas y ayudas opcionales"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Casual</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={value === 'competitive'}
              onClick={() => handleSelect('competitive')}
              className={`px-2 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wide inline-flex items-center gap-1 transition ${
                value === 'competitive'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Competitivo: solo cosmético y sin ayudas visuales"
            >
              <Trophy className="w-3 h-3 shrink-0" />
              <span>Comp</span>
            </button>
          </div>
        )}

        {onOpenInfo && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenInfo();
            }}
            className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition shrink-0"
            title="¿Cuál es la diferencia entre Casual y Competitivo?"
            aria-label="Ver diferencias entre modo casual y competitivo"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Categoría
        </span>
        {onOpenInfo && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenInfo();
            }}
            className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300 hover:text-amber-300 transition"
          >
            <HelpCircle className="w-3 h-3" />
            <span>¿Qué cambia?</span>
          </button>
        )}
      </div>

      <div
        className="grid grid-cols-2 gap-2"
        role="radiogroup"
        aria-label="Categoría de partida"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === 'casual'}
          disabled={readOnly}
          onClick={() => handleSelect('casual')}
          className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition ${
            value === 'casual'
              ? 'border-limefront bg-limefront/15 text-white shadow-sm'
              : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
          } ${readOnly ? 'cursor-default opacity-85' : ''}`}
        >
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              value === 'casual'
                ? 'bg-limefront/25 text-limefront'
                : 'bg-white/5 text-slate-400'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block font-display font-extrabold text-xs uppercase tracking-wide">
              Casual
            </span>
            <span className="block text-[10px] text-slate-400 mt-0.5 leading-snug">
              Stats activos · Ayudas opcionales
            </span>
          </span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={value === 'competitive'}
          disabled={readOnly}
          onClick={() => handleSelect('competitive')}
          className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition ${
            value === 'competitive'
              ? 'border-amber-300 bg-amber-400/15 text-white shadow-sm'
              : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
          } ${readOnly ? 'cursor-default opacity-85' : ''}`}
        >
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              value === 'competitive'
                ? 'bg-amber-400/25 text-amber-300'
                : 'bg-white/5 text-slate-400'
            }`}
          >
            <Trophy className="w-4 h-4" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block font-display font-extrabold text-xs uppercase tracking-wide">
              Competitivo
            </span>
            <span className="block text-[10px] text-slate-400 mt-0.5 leading-snug">
              Solo cosmético · Sin ayudas
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}
