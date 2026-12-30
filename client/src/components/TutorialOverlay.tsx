import type { ControlScheme } from '@frontenis/shared';
import type { ControlBindings } from '../lib/controls';
import {
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Home,
  Timer,
  X,
} from 'lucide-react';
import { Fragment } from 'react';
import { TUTORIAL_STEPS } from '../tutorial/tutorialSteps';
import { ActionGlyph } from './InputGlyph';

interface TutorialOverlayProps {
  stepIndex: number;
  completed: boolean;
  controlScheme: ControlScheme;
  controlBindings?: ControlBindings;
  reachedMoveTargets: number;
  onSkipStep: () => void;
  onFinish: () => void;
}

export function TutorialOverlay({
  stepIndex,
  completed,
  controlScheme,
  controlBindings,
  reachedMoveTargets,
  onSkipStep,
  onFinish,
}: TutorialOverlayProps) {
  const step = TUTORIAL_STEPS[Math.min(stepIndex, TUTORIAL_STEPS.length - 1)];

  if (completed) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
        <div className="w-full max-w-xs rounded-2xl hud-glass p-6 text-center shadow-hud animate-pop-in">
          <div className="w-14 h-14 rounded-2xl bg-limefront/20 text-limefront flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white">¡LISTO!</h2>
          <button
            type="button"
            onClick={onFinish}
            className="mt-5 w-full py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition"
          >
            <Home className="w-4 h-4" />
            Menú
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-14 sm:top-16 left-2.5 sm:left-4 z-30 w-56 sm:w-64 max-w-[calc(100vw-1.25rem)] rounded-2xl hud-glass-bright p-3 sm:p-3.5 shadow-hud animate-pop-in">
      {/* Encabezado + puntos de progreso */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5">
          <GraduationCap className="w-4 h-4 text-limefront shrink-0" />
          <div className="flex items-center gap-1">
            {TUTORIAL_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all ${
                  idx < stepIndex
                    ? 'w-3 bg-limefront'
                    : idx === stepIndex
                      ? 'w-5 bg-cyan-300'
                      : 'w-1.5 bg-white/20'
                }`}
              />
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onFinish}
          className="w-6 h-6 rounded-md text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition"
          title="Salir del tutorial"
          aria-label="Salir del tutorial"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Título + objetivo ultra breve */}
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-sm font-extrabold text-white">{step.title}</h3>
        {step.id === 'move' && (
          <span className="font-mono text-[11px] font-bold text-cyan-300">
            {reachedMoveTargets}/2
          </span>
        )}
      </div>
      <p className="text-[11px] text-slate-300 mt-0.5">{step.shortGoal}</p>

      {/* Glifos visuales del control requerido */}
      <div className="mt-2.5 px-3 py-2 rounded-xl bg-slate-950/75 border border-white/15 flex items-center justify-center gap-2">
        {step.holdPrompt && (
          <span className="text-amber-300" title="Mantener pulsado">
            <Timer className="w-3.5 h-3.5" />
          </span>
        )}
        {step.glyphs.map((action, i) => (
          <Fragment key={`${step.id}-${action}-${i}`}>
            {i > 0 && (
              <span className="text-[11px] font-bold text-slate-400">
                {step.combineWithPlus ? '+' : '/'}
              </span>
            )}
            <ActionGlyph
              action={action}
              scheme={controlScheme}
              bindings={controlBindings}
              size="sm"
              compact
            />
          </Fragment>
        ))}
      </div>

      <div className="flex justify-end mt-2">
        <button
          type="button"
          onClick={onSkipStep}
          className="text-[11px] font-bold text-slate-400 hover:text-white inline-flex items-center gap-0.5 transition"
        >
          Saltar
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
