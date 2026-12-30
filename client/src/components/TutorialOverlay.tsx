import type { ControlScheme } from '@frontenis/shared';
import { CheckCircle2, ChevronRight, GraduationCap, X } from 'lucide-react';
import { TUTORIAL_STEPS } from '../tutorial/tutorialSteps';

interface TutorialOverlayProps {
  stepIndex: number;
  completed: boolean;
  controlScheme: ControlScheme;
  reachedMoveTargets: number;
  onSkipStep: () => void;
  onFinish: () => void;
}

export function TutorialOverlay({
  stepIndex,
  completed,
  controlScheme,
  reachedMoveTargets,
  onSkipStep,
  onFinish,
}: TutorialOverlayProps) {
  const step = TUTORIAL_STEPS[Math.min(stepIndex, TUTORIAL_STEPS.length - 1)];

  if (completed) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
        <div className="w-full max-w-md rounded-2xl hud-glass p-6 text-center shadow-hud animate-pop-in">
          <div className="w-16 h-16 rounded-2xl bg-limefront/20 text-limefront flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="font-display text-2xl font-bold text-white">¡Tutorial completado!</h2>
          <p className="text-sm text-slate-300 mt-1.5">
            Ya dominas el movimiento, saque, golpes 1/2 y Efecto + del Frontenis 30 m.
          </p>
          <button
            type="button"
            onClick={onFinish}
            className="mt-5 w-full py-3 rounded-xl bg-limefront text-slate-950 font-display font-bold text-sm hover:brightness-110 transition"
          >
            Volver al menú y jugar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-24 left-4 z-30 w-80 max-w-[calc(100vw-2rem)] rounded-2xl hud-glass-bright p-4 shadow-hud animate-pop-in">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-limefront shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-limefront">
            Paso {step.index} / {TUTORIAL_STEPS.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onFinish}
          className="text-slate-400 hover:text-white transition"
          title="Salir del tutorial"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Barra de progreso */}
      <div className="flex gap-1 mb-3">
        {TUTORIAL_STEPS.map((s, idx) => (
          <div
            key={s.id}
            className={`h-1.5 flex-1 rounded-full transition ${
              idx < stepIndex
                ? 'bg-limefront'
                : idx === stepIndex
                  ? 'bg-cyan-300'
                  : 'bg-white/15'
            }`}
          />
        ))}
      </div>

      <h3 className="font-display text-base font-bold text-white">{step.title}</h3>
      <p className="text-xs text-slate-200 mt-1">{step.objective}</p>

      {step.id === 'move' && (
        <div className="mt-2 text-[11px] font-bold text-cyan-300">
          Progreso: {reachedMoveTargets} / 2 zonas alcanzadas
        </div>
      )}

      <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-limefront/35 text-[11px] font-semibold text-limefront">
        {step.keysHint(controlScheme)}
      </div>

      <p className="text-[11px] text-slate-300 mt-2 leading-relaxed">{step.tip}</p>

      <div className="flex justify-end mt-3">
        <button
          type="button"
          onClick={onSkipStep}
          className="text-[11px] font-semibold text-slate-300 hover:text-white flex items-center gap-0.5 transition"
        >
          Saltar paso
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
