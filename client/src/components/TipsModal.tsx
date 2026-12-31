import type { ControlScheme } from '@frontenis/shared';
import { Lightbulb, Timer, X } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { ControlBindings } from '../lib/controls';
import { GAME_TIPS, TIP_CATEGORY_META, type TipCategory } from '../lib/gameTips';
import { soundEngine } from '../lib/soundEngine';
import { ActionGlyph } from './InputGlyph';

interface TipsModalProps {
  controlScheme: ControlScheme;
  controlBindings?: ControlBindings;
  touchControlsActive?: boolean;
  onClose: () => void;
}

type FilterTab = 'all' | TipCategory;

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'avanzado', label: 'Avanzado' },
  { id: 'tactica', label: 'Táctica' },
  { id: 'basico', label: 'Básico' },
];

export function TipsModal({
  controlScheme,
  controlBindings,
  touchControlsActive = false,
  onClose,
}: TipsModalProps) {
  const [filter, setFilter] = useState<FilterTab>('all');

  const visibleTips =
    filter === 'all' ? GAME_TIPS : GAME_TIPS.filter((t) => t.category === filter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl hud-glass-bright p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight leading-none">
                Consejos de Cancha
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                Técnicas y cuándo usar cada golpe
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition shrink-0"
            aria-label="Cerrar consejos"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filtros por nivel */}
        <div className="flex items-center gap-1.5 py-2.5 overflow-x-auto">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setFilter(tab.id);
                }}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition shrink-0 ${
                  active
                    ? 'bg-limefront text-slate-950 border-limefront'
                    : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Lista de consejos escaneables */}
        <div className="overflow-y-auto scroll-thin pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-1">
          {visibleTips.map((tip) => {
            const meta = TIP_CATEGORY_META[tip.category];
            return (
              <div
                key={tip.id}
                className="rounded-xl bg-slate-950/70 border border-white/10 p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[9.5px] font-extrabold uppercase tracking-wider ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>

                    {tip.glyphs && tip.glyphs.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0">
                        {tip.holdPrompt && (
                          <span className="text-amber-300" title="Mantener pulsado">
                            <Timer className="w-3 h-3" />
                          </span>
                        )}
                        {tip.glyphs.map((action, idx) => (
                          <Fragment key={`${tip.id}-${action}-${idx}`}>
                            {idx > 0 && (
                              <span className="text-[10px] font-bold text-slate-400">
                                {tip.combineWithPlus ? '+' : '/'}
                              </span>
                            )}
                            <ActionGlyph
                              action={action}
                              scheme={controlScheme}
                              bindings={controlBindings}
                              size="xs"
                              compact
                              touchMode={touchControlsActive}
                            />
                          </Fragment>
                        ))}
                      </div>
                    )}
                  </div>

                  <h3 className="font-display text-sm font-bold text-white leading-snug">
                    {tip.title}
                  </h3>
                  <p className="text-[11.5px] text-slate-300 mt-1 leading-relaxed">
                    {tip.summary}
                  </p>
                </div>

                <div className="pt-1.5 border-t border-white/10 text-[10.5px] text-cyan-200/90 leading-snug">
                  <span className="font-bold text-slate-400 uppercase tracking-wider text-[9.5px] mr-1">
                    Cuándo:
                  </span>
                  {tip.whenToUse}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
