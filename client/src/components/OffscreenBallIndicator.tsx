import type { BallType } from '@frontenis/shared';
import { useEffect, useRef, type MutableRefObject } from 'react';
import type { OffscreenBallState } from '../game/FrontenisScene';
import { BallIcon } from './BallTypePicker';
import { useTouchViewport } from './TouchControls';

export type OffscreenBallUpdater = (state: OffscreenBallState) => void;

interface OffscreenBallIndicatorProps {
  enabled: boolean;
  ballType: BallType;
  updaterRef: MutableRefObject<OffscreenBallUpdater | null>;
  isCompactMobile?: boolean;
  isPhonePortrait?: boolean;
  touchControlsActive?: boolean;
}

/**
 * Indicador periférico contextual que señala la dirección y distancia de la pelota
 * cuando sale del campo de visión de la cámara (1P y 3P).
 *
 * Se actualiza directamente vía DOM ref a 60 FPS (sin re-renders de React).
 * Se desactiva completamente cuando `enabled` (assistsEnabled) es false.
 */
export function OffscreenBallIndicator({
  enabled,
  ballType,
  updaterRef,
  isCompactMobile = false,
  isPhonePortrait = false,
  touchControlsActive = false,
}: OffscreenBallIndicatorProps) {
  const { width: vpWidth, height: vpHeight } = useTouchViewport();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const pulseRef = useRef<HTMLSpanElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const arrowWrapRef = useRef<HTMLDivElement | null>(null);
  const arrowPathRef = useRef<SVGPathElement | null>(null);
  const distRef = useRef<HTMLSpanElement | null>(null);

  const lastVisibleRef = useRef(false);
  const lastToneRef = useRef<'urgent' | 'active' | 'warn' | 'neutral' | ''>('');
  const lastDistTextRef = useRef('');

  const layoutRef = useRef({
    isCompactMobile,
    isPhonePortrait,
    touchControlsActive,
    vpWidth,
    vpHeight,
  });
  layoutRef.current = {
    isCompactMobile,
    isPhonePortrait,
    touchControlsActive,
    vpWidth,
    vpHeight,
  };

  useEffect(() => {
    const hideElement = () => {
      const root = rootRef.current;
      if (root && lastVisibleRef.current) {
        lastVisibleRef.current = false;
        root.style.opacity = '0';
      }
      if (pulseRef.current) {
        pulseRef.current.classList.remove('animate-ping');
        pulseRef.current.style.opacity = '0';
      }
    };

    if (!enabled) {
      updaterRef.current = null;
      hideElement();
      return;
    }

    const update: OffscreenBallUpdater = (s) => {
      const root = rootRef.current;
      if (!root) return;

      if (!s.visible || s.viewportWidth < 40 || s.viewportHeight < 40) {
        hideElement();
        return;
      }

      const { isCompactMobile: compact, isPhonePortrait: portrait } = layoutRef.current;
      const w = s.viewportWidth;
      const h = s.viewportHeight;
      const cx = w * 0.5;
      const cy = h * 0.5;

      const badgeHalf = compact ? 18 : 22;
      const arrowMargin = compact ? 15 : 17;
      const padX = badgeHalf + arrowMargin + (compact ? 6 : 12);
      const padTopBase = badgeHalf + arrowMargin + (compact ? 6 : 10);
      const padBottom = badgeHalf + arrowMargin + (compact ? 8 : 12);

      const halfBoxW = Math.max(24, cx - padX);
      const halfBoxTop = Math.max(24, cy - padTopBase);
      const halfBoxBottom = Math.max(24, cy - padBottom);

      let dx = s.dirX;
      let dy = s.dirY;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) {
        dx = 0;
        dy = 1;
      } else {
        dx /= len;
        dy /= len;
      }

      // Intersección rayo → rectángulo interior seguro
      const tX = Math.abs(dx) > 1e-5 ? halfBoxW / Math.abs(dx) : Infinity;
      const tY =
        Math.abs(dy) > 1e-5
          ? (dy < 0 ? halfBoxTop : halfBoxBottom) / Math.abs(dy)
          : Infinity;
      const t = Math.min(tX, tY);

      const x = cx + dx * t;
      let y = cy + dy * t;

      // Despejar suavemente el marcador (scorebug) en la franja superior central
      const scoreHalfW = compact ? 132 : 196;
      const scoreClearY = compact ? (portrait ? 96 : 68) : 112;
      const feather = 42;
      const distFromCenterX = Math.abs(x - cx);
      if (dy < 0 && y < scoreClearY && distFromCenterX < scoreHalfW + feather) {
        const weight =
          distFromCenterX <= scoreHalfW
            ? 1
            : 1 - (distFromCenterX - scoreHalfW) / feather;
        const smooth = weight * weight * (3 - 2 * weight);
        const minTop = padTopBase + (scoreClearY - padTopBase) * smooth;
        if (y < minTop) y = minTop;
      }

      // Escala sutil por cercanía (más grande cuanto más cerca está la pelota)
      const proximity = Math.min(1, Math.max(0, 1 - (s.distanceM - 5) / 22));
      const scale = 0.9 + proximity * 0.18;

      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      root.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;

      if (arrowWrapRef.current) {
        arrowWrapRef.current.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
      }

      // Estado visual semántico (Color + Brillo + Pulso)
      const tone: 'urgent' | 'active' | 'warn' | 'neutral' = s.isMyTurn
        ? s.behindCamera
          ? 'urgent'
          : 'active'
        : s.behindCamera
          ? 'warn'
          : 'neutral';

      const targetOpacity =
        tone === 'neutral' ? '0.78' : tone === 'warn' ? '0.88' : '1';

      if (tone !== lastToneRef.current) {
        lastToneRef.current = tone;
        const badge = badgeRef.current;
        const arrow = arrowPathRef.current;
        const pulse = pulseRef.current;

        if (tone === 'urgent') {
          if (badge) {
            badge.style.borderColor = '#fbbf24';
            badge.style.boxShadow = '0 0 18px rgba(251, 191, 36, 0.62)';
          }
          if (arrow) arrow.setAttribute('fill', '#fbbf24');
          if (pulse) {
            pulse.style.borderColor = 'rgba(251, 191, 36, 0.72)';
            pulse.style.opacity = '0.85';
            pulse.classList.add('animate-ping');
          }
        } else if (tone === 'active') {
          if (badge) {
            badge.style.borderColor = '#d9ff3f';
            badge.style.boxShadow = '0 0 16px rgba(217, 255, 63, 0.48)';
          }
          if (arrow) arrow.setAttribute('fill', '#d9ff3f');
          if (pulse) {
            pulse.classList.remove('animate-ping');
            pulse.style.opacity = '0';
          }
        } else if (tone === 'warn') {
          if (badge) {
            badge.style.borderColor = 'rgba(251, 191, 36, 0.72)';
            badge.style.boxShadow = '0 0 10px rgba(251, 191, 36, 0.35)';
          }
          if (arrow) arrow.setAttribute('fill', '#fcd34d');
          if (pulse) {
            pulse.classList.remove('animate-ping');
            pulse.style.opacity = '0';
          }
        } else {
          if (badge) {
            badge.style.borderColor = 'rgba(255, 255, 255, 0.45)';
            badge.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.45)';
          }
          if (arrow) arrow.setAttribute('fill', '#e2e8f0');
          if (pulse) {
            pulse.classList.remove('animate-ping');
            pulse.style.opacity = '0';
          }
        }
      }

      const distInt = Math.max(1, Math.round(s.distanceM));
      const distText = `${distInt}m`;
      if (distText !== lastDistTextRef.current && distRef.current) {
        lastDistTextRef.current = distText;
        distRef.current.textContent = distText;
      }

      root.style.opacity = targetOpacity;
      lastVisibleRef.current = true;
    };

    updaterRef.current = update;
    return () => {
      if (updaterRef.current === update) {
        updaterRef.current = null;
      }
      hideElement();
    };
  }, [enabled, updaterRef]);

  if (!enabled) return null;

  return (
    <div
      ref={rootRef}
      className="fixed left-0 top-0 pointer-events-none will-change-transform transition-opacity duration-100"
      style={{
        opacity: 0,
        transform: 'translate3d(-200px, -200px, 0)',
      }}
      aria-hidden="true"
    >
      <div className="relative flex items-center justify-center">
        {/* Halo pulsante cuando la pelota está detrás en turno propio */}
        <span
          ref={pulseRef}
          className={`absolute inset-0 rounded-full border-2 pointer-events-none ${
            isCompactMobile ? 'w-9 h-9' : 'w-11 h-11'
          }`}
          style={{ opacity: 0 }}
        />

        {/* Puntero direccional rotado hacia la pelota */}
        <div
          ref={arrowWrapRef}
          className="absolute inset-0 flex items-center justify-end pointer-events-none"
          style={{ transform: 'rotate(0deg)' }}
        >
          <svg
            width={isCompactMobile ? 11 : 13}
            height={isCompactMobile ? 13 : 15}
            viewBox="0 0 12 14"
            style={{ transform: `translateX(${isCompactMobile ? 11 : 13}px)` }}
            className="drop-shadow-[0_1px_4px_rgba(0,0,0,0.92)]"
          >
            <path
              ref={arrowPathRef}
              d="M1 1.5 L11 7 L1 12.5 L3.6 7 Z"
              fill="#d9ff3f"
              stroke="rgba(2, 6, 23, 0.92)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Badge circular translúcido oscuro con pelota real y distancia */}
        <div
          ref={badgeRef}
          className={`${
            isCompactMobile ? 'w-9 h-9' : 'w-11 h-11'
          } rounded-full bg-slate-950/80 backdrop-blur-md border-2 flex flex-col items-center justify-center`}
          style={{
            borderColor: '#d9ff3f',
            boxShadow: '0 0 16px rgba(217, 255, 63, 0.45)',
          }}
        >
          <BallIcon ballType={ballType} size={isCompactMobile ? 'xs' : 'sm'} />
          <span
            ref={distRef}
            className={`font-mono ${
              isCompactMobile ? 'text-[8px]' : 'text-[9.5px]'
            } font-extrabold leading-none text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] mt-[1px]`}
          >
            0m
          </span>
        </div>
      </div>
    </div>
  );
}
