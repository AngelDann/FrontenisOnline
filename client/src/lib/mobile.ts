import { useEffect, useState } from 'react';
import type { TouchControlsMode } from './storage';

/**
 * Detecta si el dispositivo actual tiene capacidades táctiles principales
 * (teléfono, tablet o pantalla táctil con puntero grueso).
 */
export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
    const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    const mobileUa = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent);
    return coarse || (hasTouch && (noHover || mobileUa || window.innerWidth <= 1024));
  } catch {
    return false;
  }
}

export function useIsTouchDevice(): boolean {
  const [isTouch, setIsTouch] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    const update = () => setIsTouch(detectTouchDevice());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    window.addEventListener('touchstart', () => setIsTouch(true), { once: true, passive: true });
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return isTouch;
}

export function shouldShowTouchControls(
  mode: TouchControlsMode,
  isTouchDevice: boolean,
  gamepadPriority = false,
): boolean {
  if (gamepadPriority) return false;
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isTouchDevice;
}

export function triggerTouchHaptic(ms: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // ignore unsupported browsers (e.g. iOS Safari)
  }
}
