import type { PlayTier } from '@frontenis/shared';
import {
  Check,
  Eye,
  EyeOff,
  Lock,
  Scale,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';

interface PlayTierInfoModalProps {
  currentTier: PlayTier;
  hideAutoPopup: boolean;
  onToggleHideAutoPopup: (hide: boolean) => void;
  onSelectTier?: (tier: PlayTier) => void;
  canChangeTier?: boolean;
  onClose: () => void;
}

/**
 * Pop-up explicativo sobre las diferencias entre Modo Casual y Modo Competitivo.
 * Puede abrirse automáticamente la primera vez que se activa Competitivo y volver
 * a consultarse en cualquier momento desde los botones de ayuda (?) de la UI.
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
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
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
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isCompetitive
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-300/40'
                  : 'bg-limefront/20 text-limefront border border-limefront/40'
              }`}
            >
              {isCompetitive ? <Trophy className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white uppercase tracking-tight leading-tight">
                Casual vs Competitivo
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Ahora activo:{' '}
                <span
                  className={`font-bold ${
                    isCompetitive ? 'text-amber-300' : 'text-limefront'
                  }`}
                >
                  {isCompetitive ? 'Modo Competitivo' : 'Modo Casual'}
                </span>
              </p>
            </div>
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

        {/* Comparativa visual */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Casual */}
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
            <ul className="space-y-2 text-[11px] text-slate-200 leading-snug">
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-limefront shrink-0 mt-0.5" />
                <span>
                  Los <strong>personajes y raquetas</strong> aplican sus estadísticas y sinergias.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Eye className="w-3.5 h-3.5 text-limefront shrink-0 mt-0.5" />
                <span>
                  Las <strong>ayudas visuales</strong> (mira, bote, fuerza, consejos) se pueden
                  activar o desactivar libremente.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Scale className="w-3.5 h-3.5 text-limefront shrink-0 mt-0.5" />
                <span>Ideal para probar combinaciones, entrenar o jugar relajado.</span>
              </li>
            </ul>
          </div>

          {/* Competitivo */}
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
            <ul className="space-y-2 text-[11px] text-slate-200 leading-snug">
              <li className="flex items-start gap-2">
                <Scale className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  Personajes y raquetas son <strong>únicamente cosméticos</strong>: todos juegan con
                  stats base (<strong>1.0×</strong>).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <EyeOff className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" />
                <span>
                  Las <strong>ayudas visuales quedan desactivadas</strong> y bloqueadas. Para
                  reactivarlas debes volver a Casual.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  Misma física y mecánicas de golpe, salto, plancha y efecto. Solo cuenta tu
                  habilidad.
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Nota de acceso */}
        <div className="mt-3.5 rounded-xl bg-slate-900/75 border border-white/10 px-3 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-300 leading-snug">
          <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>
            Puedes seguir seleccionando y usando cualquier personaje o raqueta en Competitivo, pero
            sus bonificadores de velocidad, potencia, estamina y control no tendrán efecto hasta
            regresar a <strong>Casual</strong>. Puedes volver a abrir este aviso desde el icono{' '}
            <strong className="text-white">?</strong> en el menú, equipamiento, sala o ajustes.
          </span>
        </div>

        {/* Checkbox "No volver a mostrar" */}
        <label className="mt-3.5 flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideAutoPopup}
            onChange={(e) => {
              soundEngine.playUiClick();
              onToggleHideAutoPopup(e.target.checked);
            }}
            className="w-4 h-4 rounded border-white/20 bg-slate-900 text-amber-400 focus:ring-amber-400"
          />
          <span>No volver a mostrar automáticamente al cambiar a Competitivo</span>
        </label>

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
              {isCompetitive ? 'Cambiar a Casual' : 'Activar Competitivo'}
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
