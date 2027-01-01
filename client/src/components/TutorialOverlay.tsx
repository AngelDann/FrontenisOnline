import type { ControlScheme } from '@frontenis/shared';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GraduationCap,
  Home,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { ControlBindings } from '../lib/controls';
import { soundEngine } from '../lib/soundEngine';
import {
  TUTORIAL_STEPS,
  getTutorialInputMode,
  type TutorialStep,
} from '../tutorial/tutorialSteps';
import { ActionGlyph, type GlyphAction } from './InputGlyph';
import { useTouchViewport } from './TouchControls';

export interface TutorialLiveCue {
  label: string;
  tone: 'lime' | 'cyan' | 'amber' | 'rose' | 'neutral';
  glyphs?: GlyphAction[];
  combineWithPlus?: boolean;
  holdPrompt?: boolean;
  urgent?: boolean;
}

export interface TutorialCoachPopup {
  id: number;
  kind: 'tip' | 'retry' | 'success';
  title: string;
  message: string;
}

interface TutorialOverlayProps {
  stepIndex: number;
  subStage: number;
  attempts: number;
  completed: boolean;
  controlScheme: ControlScheme;
  controlBindings?: ControlBindings;
  touchControlsActive?: boolean;
  liveCue: TutorialLiveCue | null;
  coachPopup: TutorialCoachPopup | null;
  onSelectStep: (idx: number) => void;
  onRepeatDrill: () => void;
  onRestartAll: () => void;
  onFinish: () => void;
}

const CUE_TONE_STYLES: Record<TutorialLiveCue['tone'], string> = {
  lime: 'border-limefront/75 bg-slate-950/85 text-limefront shadow-[0_0_24px_rgba(217,255,63,0.3)]',
  cyan: 'border-cyan-300/75 bg-slate-950/85 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.3)]',
  amber: 'border-amber-300/85 bg-slate-950/85 text-amber-200 shadow-[0_0_26px_rgba(251,191,36,0.38)]',
  rose: 'border-rose-400/85 bg-slate-950/85 text-rose-200 shadow-[0_0_26px_rgba(244,63,94,0.4)]',
  neutral: 'border-white/25 bg-slate-950/80 text-white shadow-hud',
};

const POPUP_STYLES: Record<TutorialCoachPopup['kind'], { border: string; iconTone: string }> = {
  tip: {
    border: 'border-amber-300/55 bg-slate-950/88',
    iconTone: 'text-amber-300 bg-amber-400/15',
  },
  retry: {
    border: 'border-rose-400/65 bg-slate-950/90',
    iconTone: 'text-rose-300 bg-rose-500/20',
  },
  success: {
    border: 'border-limefront/75 bg-slate-950/90',
    iconTone: 'text-limefront bg-limefront/20',
  },
};

function resolveActiveGlyphs(step: TutorialStep, subStage: number): GlyphAction[] {
  if (step.id === 'forehand_backhand') {
    return subStage === 0 ? ['forehand'] : ['backhand'];
  }
  return step.glyphs;
}

export function TutorialOverlay({
  stepIndex,
  subStage,
  attempts,
  completed,
  controlScheme,
  controlBindings,
  touchControlsActive = false,
  liveCue,
  coachPopup,
  onSelectStep,
  onRepeatDrill,
  onRestartAll,
  onFinish,
}: TutorialOverlayProps) {
  const { formFactor: touchFormFactor } = useTouchViewport();
  const isPhonePortrait = touchControlsActive && touchFormFactor === 'phone-portrait';
  const isPhoneLandscape = touchControlsActive && touchFormFactor === 'phone-landscape';
  const isTabletTouch = touchControlsActive && touchFormFactor === 'tablet';
  const [collapsed, setCollapsed] = useState(() => isPhoneLandscape);
  useEffect(() => {
    setCollapsed(isPhoneLandscape);
  }, [isPhoneLandscape]);
  const clampedIdx = Math.max(0, Math.min(stepIndex, TUTORIAL_STEPS.length - 1));
  const step = TUTORIAL_STEPS[clampedIdx];
  const inputMode = getTutorialInputMode(touchControlsActive, controlScheme);
  const activeGlyphs = resolveActiveGlyphs(step, subStage);
  const hasMultipleSteps = step.targetCount > 1;
  const subLabel =
    step.id === 'forehand_backhand'
      ? subStage === 0
        ? '1/2 · Derecha'
        : '2/2 · Revés'
      : hasMultipleSteps
        ? `${Math.min(subStage, step.targetCount)}/${step.targetCount}`
        : null;

  const act = (fn: () => void) => () => {
    soundEngine.playUiClick();
    fn();
  };

  if (completed) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
        <div className="w-full max-w-sm rounded-2xl hud-glass-bright p-6 text-center shadow-hud animate-pop-in">
          <div className="w-14 h-14 rounded-2xl bg-limefront/20 border border-limefront/40 text-limefront flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white tracking-tight">
            ¡ENTRENAMIENTO LISTO!
          </h2>
          <p className="text-xs text-slate-300 mt-1.5">
            Ya dominas movimiento, saque, golpes, efecto, doble pared, remate aéreo y salvadas.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={act(onRestartAll)}
              className="py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-display font-bold text-sm flex items-center justify-center gap-1.5 transition"
            >
              <RotateCcw className="w-4 h-4" />
              Repetir
            </button>
            <button
              type="button"
              onClick={act(onFinish)}
              className="py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-1.5 hover:brightness-110 transition"
            >
              <Home className="w-4 h-4" />
              Menú
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* TARJETA DE FASE (arriba izquierda, seleccionable por fases para practicar lo que quieras) */}
      <div
        className={`fixed z-30 max-w-[calc(100vw-1rem)] rounded-2xl hud-glass-bright shadow-hud overflow-hidden pointer-events-auto animate-pop-in ${
          isPhoneLandscape
            ? 'top-10 left-2 w-60'
            : isTabletTouch
              ? 'top-14 left-3 w-64'
              : 'top-12 sm:top-16 left-2 sm:left-4 w-60 sm:w-72'
        }`}
      >
        {/* Cabecera + acciones rápidas cuando está colapsada en móvil horizontal */}
        <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between gap-1.5 border-b border-white/10">
          <button
            type="button"
            onClick={act(() => setCollapsed((v) => !v))}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
            title={collapsed ? 'Expandir panel' : 'Minimizar panel'}
          >
            <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-limefront shrink-0" />
            <span className="font-mono text-[10px] font-extrabold text-cyan-300 shrink-0">
              {clampedIdx + 1}/{TUTORIAL_STEPS.length}
            </span>
            <span className="font-display text-[11.5px] sm:text-xs font-extrabold text-white truncate">
              {step.title}
            </span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-auto" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-auto" />
            )}
          </button>

          {collapsed && (step.drillKind === 'feed' || step.drillKind === 'serve') && (
            <button
              type="button"
              onClick={act(onRepeatDrill)}
              className="w-6 h-6 rounded-md bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 flex items-center justify-center transition shrink-0"
              title="Otra bola"
              aria-label="Lanzar otra bola"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={act(onFinish)}
            className="w-6 h-6 rounded-md text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition shrink-0"
            title="Salir del tutorial"
            aria-label="Salir del tutorial"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {!collapsed && (
          <div className="p-3 space-y-2.5">
            {/* Barra interactiva de fases: toca cualquier fase para saltar directo a practicarla */}
            <div className="flex items-center gap-1" role="tablist" aria-label="Fases del tutorial">
              {TUTORIAL_STEPS.map((s, idx) => {
                const isCurrent = idx === clampedIdx;
                const isDone = idx < clampedIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    onClick={act(() => onSelectStep(idx))}
                    title={`${idx + 1}. ${s.title}`}
                    className={`h-2 rounded-full transition-all ${
                      isCurrent
                        ? 'flex-[2.2] bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                        : isDone
                          ? 'flex-1 bg-limefront/85 hover:bg-limefront'
                          : 'flex-1 bg-white/20 hover:bg-white/40'
                    }`}
                  />
                );
              })}
            </div>

            {/* Objetivo + contador de sub-paso */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-slate-100 leading-snug">
                  {step.shortGoal}
                </p>
                {subLabel && (
                  <span className="font-mono text-[10px] font-extrabold text-cyan-300 bg-cyan-400/15 border border-cyan-400/35 px-1.5 py-0.5 rounded-md shrink-0">
                    {subLabel}
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                {step.schemeHint[inputMode]}
              </p>
            </div>

            {/* Glifos adaptados al dispositivo/esquema actual */}
            <div className="px-2.5 py-2 rounded-xl bg-slate-950/80 border border-white/15 flex items-center justify-center gap-2 flex-wrap">
              {step.holdPrompt && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300"
                  title="Mantener pulsado"
                >
                  <Timer className="w-3.5 h-3.5" />
                  <span>Mantén</span>
                </span>
              )}
              {activeGlyphs.map((action, i) => (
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
                    touchMode={touchControlsActive}
                  />
                </Fragment>
              ))}
            </div>

            {/* Controles rápidos de fase: Anterior / Repetir bola / Siguiente */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={clampedIdx === 0}
                onClick={act(() => onSelectStep(Math.max(0, clampedIdx - 1)))}
                className="h-7 px-2 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-35 border border-white/10 text-[10.5px] font-bold text-slate-200 inline-flex items-center gap-0.5 transition"
                title="Fase anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Ant</span>
              </button>

              {(step.drillKind === 'feed' || step.drillKind === 'serve') && (
                <button
                  type="button"
                  onClick={act(onRepeatDrill)}
                  className="h-7 px-2.5 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-300/45 text-[10.5px] font-extrabold text-amber-200 inline-flex items-center gap-1 transition"
                  title="Lanzar nueva pelota ahora"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Otra bola</span>
                </button>
              )}

              <button
                type="button"
                onClick={act(() => onSelectStep(clampedIdx + 1))}
                className="h-7 px-2 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-[10.5px] font-bold text-slate-200 inline-flex items-center gap-0.5 transition"
                title="Saltar a siguiente fase"
              >
                <span>{clampedIdx + 1 >= TUTORIAL_STEPS.length ? 'Fin' : 'Sig'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {attempts >= 2 && (
              <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px] text-slate-400">
                <span>Intento #{attempts + 1}</span>
                <span className="text-amber-300/90 font-semibold">Sin prisa, practica a tu ritmo</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SEÑAL EN VIVO + POP-UP DE CONSEJO (posicionados sin solapar botones táctiles ni tarjeta de fase) */}
      {(liveCue || coachPopup) && (
        <div
          className={`fixed inset-x-0 z-30 flex flex-col items-center gap-1.5 sm:gap-2 px-3 pointer-events-none ${
            isPhonePortrait
              ? 'bottom-[38%]'
              : isPhoneLandscape
                ? 'bottom-2.5'
                : isTabletTouch
                  ? 'top-14'
                  : 'bottom-4 sm:bottom-6'
          }`}
        >
          {liveCue && (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full border backdrop-blur-md animate-pop-in ${
                CUE_TONE_STYLES[liveCue.tone]
              } ${liveCue.urgent ? 'ring-2 ring-white/40 scale-105' : ''}`}
            >
              {liveCue.holdPrompt && <Timer className="w-3.5 h-3.5 shrink-0" />}
              <span className="font-display text-[11px] sm:text-sm font-extrabold tracking-tight uppercase whitespace-nowrap">
                {liveCue.label}
              </span>
              {liveCue.glyphs && liveCue.glyphs.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  {liveCue.glyphs.map((action, i) => (
                    <Fragment key={`cue-${action}-${i}`}>
                      {i > 0 && (
                        <span className="text-[10px] font-bold opacity-80">
                          {liveCue.combineWithPlus ? '+' : '/'}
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
                </span>
              )}
            </div>
          )}

          {coachPopup && (
            <div
              key={coachPopup.id}
              className={`${
                isPhoneLandscape
                  ? 'max-w-[42vw]'
                  : isTabletTouch
                    ? 'max-w-[340px]'
                    : 'max-w-md'
              } w-full sm:w-auto rounded-2xl border backdrop-blur-md shadow-hud px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-start gap-2 animate-pop-in ${
                POPUP_STYLES[coachPopup.kind].border
              }`}
            >
              <span
                className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  POPUP_STYLES[coachPopup.kind].iconTone
                }`}
              >
                {coachPopup.kind === 'success' ? (
                  <Sparkles className="w-4 h-4" />
                ) : coachPopup.kind === 'retry' ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <Lightbulb className="w-4 h-4" />
                )}
              </span>
              <div className="min-w-0">
                <div className="font-display text-xs font-extrabold text-white leading-tight">
                  {coachPopup.title}
                </div>
                <p className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                  {coachPopup.message}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
