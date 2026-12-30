import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './soundEngine';
import {
  resolveTransitionPreset,
  type ActiveTransition,
  type TransitionOverrides,
  type TransitionPresetId,
} from './transitions';

export type TransitionStage = 'idle' | 'enter' | 'hold' | 'exit';

export interface TransitionControllerState {
  active: ActiveTransition | null;
  stage: TransitionStage;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Controlador centralizado de transiciones de pantalla.
 *
 * - `run(presetId, onMidpoint, overrides?)`: barrido completo de 3 fases
 *   (entra hasta cubrir 100% -> ejecuta `onMidpoint()` oculto tras el telón -> sale revelando).
 * - `flashReveal(presetId, overrides?)`: cubre de inmediato en el frame actual y barre hacia afuera
 *   (ideal para eventos reactivos del servidor online sin retrasar la sincronización).
 */
export function useScreenTransition(enabled: boolean) {
  const [state, setState] = useState<TransitionControllerState>({
    active: null,
    stage: 'idle',
  });

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const keyCounterRef = useRef(1);
  const timersRef = useRef<number[]>([]);
  const pendingMidpointRef = useRef<(() => void) | null>(null);
  const stageRef = useRef<TransitionStage>('idle');
  stageRef.current = state.stage;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const flushPendingMidpoint = useCallback(() => {
    const cb = pendingMidpointRef.current;
    pendingMidpointRef.current = null;
    if (cb) cb();
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      pendingMidpointRef.current = null;
    };
  }, [clearTimers]);

  const run = useCallback(
    (
      presetId: TransitionPresetId,
      onMidpoint: () => void,
      overrides?: TransitionOverrides,
    ) => {
      if (!enabledRef.current) {
        onMidpoint();
        return;
      }

      // Si había una transición anterior aún sin ejecutar su midpoint, completarla de forma segura
      clearTimers();
      flushPendingMidpoint();

      const preset = resolveTransitionPreset(presetId, overrides);
      const reduced = prefersReducedMotion();
      const enterMs = reduced ? Math.min(130, preset.enterMs) : preset.enterMs;
      const holdMs = reduced ? Math.min(80, preset.holdMs) : preset.holdMs;
      const exitMs = reduced ? Math.min(150, preset.exitMs) : preset.exitMs;

      const active: ActiveTransition = {
        key: keyCounterRef.current++,
        preset: { ...preset, enterMs, holdMs, exitMs },
        mode: 'full',
        reducedMotion: reduced,
      };

      pendingMidpointRef.current = onMidpoint;
      soundEngine.playTransition(preset.sfx, preset.direction);
      setState({ active, stage: 'enter' });

      // Al cubrir el 100% de la pantalla, ejecutar el cambio de estado/cámara completamente oculto
      schedule(() => {
        setState((prev) => (prev.active?.key === active.key ? { active, stage: 'hold' } : prev));
        flushPendingMidpoint();

        // Tras una breve pausa de lectura del stinger + 1-2 frames de la nueva cámara, barrer salida
        schedule(() => {
          setState((prev) => (prev.active?.key === active.key ? { active, stage: 'exit' } : prev));

          schedule(() => {
            setState((prev) =>
              prev.active?.key === active.key ? { active: null, stage: 'idle' } : prev,
            );
          }, exitMs + 40);
        }, holdMs);
      }, enterMs);
    },
    [clearTimers, flushPendingMidpoint, schedule],
  );

  const flashReveal = useCallback(
    (presetId: TransitionPresetId, overrides?: TransitionOverrides) => {
      if (!enabledRef.current) return;

      clearTimers();
      flushPendingMidpoint();

      const preset = resolveTransitionPreset(presetId, overrides);
      const reduced = prefersReducedMotion();
      const holdMs = reduced
        ? Math.min(80, preset.holdMs)
        : Math.max(115, Math.round(preset.holdMs * 0.92));
      const exitMs = reduced ? Math.min(150, preset.exitMs) : preset.exitMs;

      const active: ActiveTransition = {
        key: keyCounterRef.current++,
        preset: { ...preset, enterMs: 0, holdMs, exitMs },
        mode: 'reveal',
        reducedMotion: reduced,
      };

      soundEngine.playTransition(preset.sfx, preset.direction);
      setState({ active, stage: 'hold' });

      schedule(() => {
        setState((prev) => (prev.active?.key === active.key ? { active, stage: 'exit' } : prev));

        schedule(() => {
          setState((prev) =>
            prev.active?.key === active.key ? { active: null, stage: 'idle' } : prev,
          );
        }, exitMs + 40);
      }, holdMs);
    },
    [clearTimers, flushPendingMidpoint, schedule],
  );

  const isCovering = useCallback(() => {
    return stageRef.current === 'enter' || stageRef.current === 'hold';
  }, []);

  return {
    transitionState: state,
    runTransition: run,
    flashRevealTransition: flashReveal,
    isCovering,
  };
}
