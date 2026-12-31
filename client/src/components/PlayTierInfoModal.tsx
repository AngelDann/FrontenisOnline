import type { PlayTier } from '@frontenis/shared';
import {
  Check,
  Eye,
  EyeOff,
  Scale,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';
import { ToggleSwitch } from './InputGlyph';

interface PlayTierInfoModalProps {
  currentTier: PlayTier;
  hideAutoPopup: boolean;
  onToggleHideAutoPopup: (hide: boolean) => void;
  onSelectTier?: (tier: PlayTier) => void;
  canChangeTier?: boolean;
  onClose: () => void;
}

/**
 * Pop-up comparativo conciso entre Modo Casual y Modo Competitivo.
 */
export function PlayTierInfoModal({
  currentTier,
  hideAutoPopup,
  onToggleHideAutoPopup,
  onSelectTier,
  canChangeTier = true,
  onClose,
}: PlayTierInfoModalProps) {
  const isCompetitive = currentTier === 'competitive';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={() => {
        soundEngine.playUiClick();
        onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isCompetitive
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-300/40'
                  : 'bg-limefront/20 text-limefront border border-limefront/40'
              }`}
            >
              {isCompetitive ? <Trophy className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
            </div>
            <h2 className="font-display text-lg font-extrabold text-white uppercase tracking-tight leading-none">
              Casual vs Competitivo
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center transition shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Comparativa escaneable */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`rounded-xl border p-3.5 transition ${
              !isCompetitive
                ? 'border-limefront/70 bg-limefront/10'
                : 'border-white/10 bg-slate-900/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="inline-flex items-center gap-1.5 font-display font-extrabold text-sm text-limefront uppercase">
                <Sparkles className="w-4 h-4" />
                Casual
              </span>
              {!isCompetitive && (
                <span className="px-1.5 py-0.5 rounded bg-limefront text-slate-950 text-[9px] font-extrabold uppercase">
                  Activo
                </span>
              )}
            </div>
            <ul className="space-y-2 text-xs text-slate-200 leading-snug">
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-limefront shrink-0" />
                <span>Stats y sinergias activos</span>
              </li>
              <li className="flex items-center gap-2">
                <Eye className="w-3.5 h-3.5 text-limefront shrink-0" />
                <span>Ayudas opcionales</span>
              </li>
              <li className="flex items-center gap-2">
                <Scale className="w-3.5 h-3.5 text-limefront shrink-0" />
                <span>Práctica y juego libre</span>
              </li>
            </ul>
          </div>

          <div
            className={`rounded-xl border p-3.5 transition ${
              isCompetitive
                ? 'border-amber-300/80 bg-amber-400/12'
                : 'border-white/10 bg-slate-900/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="inline-flex items-center gap-1.5 font-display font-extrabold text-sm text-amber-300 uppercase">
                <Trophy className="w-4 h-4" />
                Competitivo
              </span>
              {isCompetitive && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase">
                  Activo
                </span>
              )}
            </div>
            <ul className="space-y-2 text-xs text-slate-200 leading-snug">
              <li className="flex items-center gap-2">
                <Scale className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Solo cosmético (base 1.0×)</span>
              </li>
              <li className="flex items-center gap-2">
                <EyeOff className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span>Sin ayudas visuales</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Mismas físicas</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Toggle "No mostrar automáticamente" */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-900/55 border border-white/10 px-3 py-2">
          <span className="text-xs font-semibold text-slate-300">
            No mostrar automáticamente
          </span>
          <ToggleSwitch
            checked={hideAutoPopup}
            accent="amber"
            ariaLabel="No volver a mostrar automáticamente"
            onChange={(next) => {
              soundEngine.playUiClick();
              onToggleHideAutoPopup(next);
            }}
          />
        </div>

        {/* Acciones */}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {canChangeTier && onSelectTier && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onSelectTier(isCompetitive ? 'casual' : 'competitive');
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                isCompetitive
                  ? 'border-limefront/50 bg-limefront/10 text-limefront hover:bg-limefront/20'
                  : 'border-amber-300/50 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
              }`}
            >
              {isCompetitive ? 'Usar Casual' : 'Usar Competitivo'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className={`px-5 py-2 rounded-xl font-display font-extrabold text-xs uppercase tracking-wide transition ${
              isCompetitive
                ? 'bg-amber-400 text-slate-950 hover:brightness-110'
                : 'bg-limefront text-slate-950 hover:brightness-110'
            }`}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
