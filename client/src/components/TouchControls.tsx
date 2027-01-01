import type { CameraMode, ShotType, SwingSide } from '@frontenis/shared';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Rotate3d,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { InputController } from '../game/InputController';
import { triggerTouchHaptic } from '../lib/mobile';
import type { TouchJoystickMode, TouchSprintMode } from '../lib/storage';
import {
  detectTouchFormFactor,
  getTouchItemsForForm,
  getViewportTouchScale,
  type TouchControlId,
  type TouchFormFactor,
  type TouchLayoutConfig,
} from '../lib/touchLayout';

interface TouchControlsProps {
  input: InputController | null;
  cameraMode: CameraMode;
  layout: TouchLayoutConfig;
  sprintMode?: TouchSprintMode;
  joystickMode?: TouchJoystickMode;
  hapticsEnabled: boolean;
  staminaPct: number;
  requiredSide: SwingSide | 'either';
  assistsEnabled?: boolean;
  isMyServe: boolean;
  isAirborne: boolean;
  effectActive: boolean;
  isCharging: boolean;
  chargingPower: number;
  chargingSide: SwingSide;
  /** Controles táctiles destacados durante el tutorial interactivo. */
  highlightControls?: TouchControlId[];
}

export function useTouchViewport(): {
  formFactor: TouchFormFactor;
  vpScale: number;
  width: number;
  height: number;
} {
  const read = () => {
    if (typeof window === 'undefined') {
      return {
        formFactor: 'phone-landscape' as TouchFormFactor,
        vpScale: 1,
        width: 1024,
        height: 768,
      };
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      formFactor: detectTouchFormFactor(w, h),
      vpScale: getViewportTouchScale(w, h),
      width: w,
      height: h,
    };
  };

  const [vp, setVp] = useState(read);

  useEffect(() => {
    const update = () => setVp(read());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return vp;
}

export function useTouchViewportScale(): number {
  return useTouchViewport().vpScale;
}

interface RadialProgressRingProps {
  progress: number; // 0..1
  color: string;
  strokeWidth?: number;
}

export function RadialProgressRing({
  progress,
  color,
  strokeWidth = 3.2,
}: RadialProgressRingProps) {
  const clamped = Math.max(0, Math.min(1, progress));
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg
      viewBox="0 0 100 100"
      className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
      aria-hidden="true"
    >
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - clamped)}
      />
    </svg>
  );
}

/**
 * Calcula posición, escala y opacidad finales de un control táctil individual.
 */
export function resolveTouchItemStyle(
  id: TouchControlId,
  layout: TouchLayoutConfig,
  formFactor: TouchFormFactor,
  viewportScale: number,
): {
  left: string;
  top: string;
  opacity: number;
  scale: number;
  transform: string;
  hidden: boolean;
} {
  const item = getTouchItemsForForm(layout, formFactor)[id];
  const scale = Number((layout.globalScale * item.scale * viewportScale).toFixed(3));
  const opacity = Number(Math.max(0.12, Math.min(1, layout.globalOpacity * item.opacity)).toFixed(3));
  return {
    left: `${item.x}%`,
    top: `${item.y}%`,
    opacity,
    scale,
    transform: `translate3d(-50%, -50%, 0) scale(${scale})`,
    hidden: Boolean(item.hidden),
  };
}

export function TouchControls({
  input,
  cameraMode,
  layout,
  sprintMode = 'button',
  joystickMode = 'dynamic',
  hapticsEnabled,
  staminaPct,
  requiredSide,
  assistsEnabled = true,
  isMyServe,
  isAirborne,
  effectActive,
  isCharging,
  chargingPower,
  chargingSide,
  highlightControls = [],
}: TouchControlsProps) {
  const { formFactor, vpScale } = useTouchViewport();
  const isTutorialHighlighted = (id: TouchControlId) => highlightControls.includes(id);

  // Joystick virtual (soporte multi-touch por pointerId + modo dinámico flotante que sigue al pulgar)
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyBasePos, setJoyBasePos] = useState<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean; sprint: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
  });

  // Zona de apuntado / cámara táctil en el área libre detrás de los botones
  const aimPointerIdRef = useRef<number | null>(null);
  const aimLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Estado visual de botones
  const [sprintBtnHeld, setSprintBtnHeld] = useState(false);
  const [effectToggle, setEffectToggle] = useState(false);
  const [lookBackHeld, setLookBackHeld] = useState(false);
  const [freeCamDragging, setFreeCamDragging] = useState(false);
  const freeCamDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number; moved: boolean }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
    moved: false,
  });
  const [pressedShot, setPressedShot] = useState<string | null>(null);
  const shotDragRef = useRef<{
    pointerId: number | null;
    id: string | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    dragging: boolean;
  }>({
    pointerId: null,
    id: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    dragging: false,
  });

  useEffect(() => {
    return () => {
      input?.clearTouchState();
    };
  }, [input]);

  useEffect(() => {
    input?.setTouchEffect(effectToggle);
  }, [effectToggle, input]);

  const joyStyle = resolveTouchItemStyle('joystick', layout, formFactor, vpScale);
  const joyItemConfig = getTouchItemsForForm(layout, formFactor).joystick;
  const joyOnRight = joyItemConfig.x > 50;
  const maxRadius = Math.round(42 * joyStyle.scale);

  const isDynamicJoystick = joystickMode === 'dynamic' && !joyStyle.hidden;

  const clampBaseToViewport = (x: number, y: number) => {
    const pad = Math.max(24, Math.round(36 * joyStyle.scale));
    const vw = typeof window !== 'undefined' ? window.innerWidth : 900;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 500;
    return {
      x: Math.min(vw - pad, Math.max(pad, x)),
      y: Math.min(vh - pad, Math.max(pad + 32, y)),
    };
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null || joyStyle.hidden) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;

    if (joystickMode === 'dynamic') {
      const origin = clampBaseToViewport(e.clientX, e.clientY);
      joyOriginRef.current = origin;
      setJoyBasePos(origin);
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      joyOriginRef.current = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
      setJoyBasePos(null);
    }

    updateJoystick(e.clientX, e.clientY);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    let originX = joyOriginRef.current.x;
    let originY = joyOriginRef.current.y;
    let dx = clientX - originX;
    let dy = clientY - originY;
    let dist = Math.hypot(dx, dy);
    const radius = Math.max(24, maxRadius);

    // En modo dinámico, cuando el dedo supera el radio máximo el joystick lo sigue
    if (joystickMode === 'dynamic' && dist > radius) {
      const followX = clientX - (dx / dist) * radius;
      const followY = clientY - (dy / dist) * radius;
      const nextOrigin = clampBaseToViewport(followX, followY);
      originX = nextOrigin.x;
      originY = nextOrigin.y;
      joyOriginRef.current = nextOrigin;
      setJoyBasePos(nextOrigin);
      dx = clientX - originX;
      dy = clientY - originY;
      dist = Math.hypot(dx, dy);
    }

    const clamped = Math.min(dist, radius);
    const angle = Math.atan2(dy, dx);
    // Convertir de píxeles pantalla a píxeles locales pre-escala del contenedor del joystick
    const invScale = joyStyle.scale > 0.01 ? 1 / joyStyle.scale : 1;
    const kx = dist > 0.001 ? Math.cos(angle) * clamped * invScale : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped * invScale : 0;

    const norm = dist / radius;
    const deadzone = 0.14;
    const effective = norm < deadzone ? 0 : Math.min(1, (norm - deadzone) / (1 - deadzone));
    const mx = effective > 0 ? Math.cos(angle) * effective : 0;
    const mz = effective > 0 ? Math.sin(angle) * effective : 0;
    const autoSprint = sprintMode === 'joystick' && norm >= 0.92;

    setJoyKnob({ x: kx, y: ky, active: true, sprint: autoSprint });
    input?.setTouchMove(mx, mz);
    input?.setTouchSprint(autoSprint || sprintBtnHeld);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setJoyBasePos(null);
    setJoyKnob({ x: 0, y: 0, active: false, sprint: false });
    input?.setTouchMove(0, 0);
    input?.setTouchSprint(sprintBtnHeld);
  };

  // Zona libre: mueve la mira / cámara del personaje (1P y 3P)
  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== null) return;
    if ((e.target as HTMLElement)?.closest('button, [data-touch-control="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerIdRef.current = e.pointerId;
    aimLastPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleAimMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - aimLastPosRef.current.x;
    const dy = e.clientY - aimLastPosRef.current.y;
    aimLastPosRef.current = { x: e.clientX, y: e.clientY };
    input?.addTouchCameraDelta(dx, dy);
  };

  const handleAimUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    aimPointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const makeShotHandlers = (id: string, type: ShotType, side: SwingSide) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      shotDragRef.current = {
        pointerId: e.pointerId,
        id,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        dragging: false,
      };
      setPressedShot(id);
      triggerTouchHaptic(14, hapticsEnabled);
      input?.startTouchShot(type, side);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = shotDragRef.current;
      if (drag.pointerId !== e.pointerId || drag.id !== id) return;
      e.stopPropagation();
      e.preventDefault();
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      if (!drag.dragging) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 3) return;
        drag.dragging = true;
      }
      input?.addTouchCameraDelta(dx * 1.15, dy * 1.15);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (shotDragRef.current.pointerId === e.pointerId) {
        shotDragRef.current.pointerId = null;
        shotDragRef.current.id = null;
        shotDragRef.current.dragging = false;
      }
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setPressedShot((cur) => (cur === id ? null : cur));
      input?.releaseTouchShot(side);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (shotDragRef.current.pointerId === e.pointerId) {
        shotDragRef.current.pointerId = null;
        shotDragRef.current.id = null;
        shotDragRef.current.dragging = false;
      }
      setPressedShot((cur) => (cur === id ? null : cur));
      input?.cancelTouchShot();
    },
    onLostPointerCapture: () => {
      if (shotDragRef.current.id === id) {
        shotDragRef.current.pointerId = null;
        shotDragRef.current.id = null;
        shotDragRef.current.dragging = false;
      }
      setPressedShot((cur) => (cur === id ? null : cur));
      input?.cancelTouchShot();
    },
  });

  const canJumpOrDive = staminaPct >= 50;
  const staminaReadiness = Math.min(1, staminaPct / 50);
  const backhandHighlight = !isMyServe && requiredSide === 'backhand';
  const forehandHighlight = isMyServe || requiredSide === 'forehand';

  const chargeRingColor =
    chargingPower >= 0.88
      ? '#f97316'
      : chargingPower >= 0.65
        ? '#facc15'
        : chargingSide === 'backhand'
          ? '#22d3ee'
          : '#d9ff3f';

  const sprintStyle = resolveTouchItemStyle('sprint', layout, formFactor, vpScale);
  const forehandStyle = resolveTouchItemStyle('forehand', layout, formFactor, vpScale);
  const backhandStyle = resolveTouchItemStyle('backhand', layout, formFactor, vpScale);
  const lobStyle = resolveTouchItemStyle('lob', layout, formFactor, vpScale);
  const jumpStyle = resolveTouchItemStyle('jump', layout, formFactor, vpScale);
  const diveStyle = resolveTouchItemStyle('dive', layout, formFactor, vpScale);
  const effectStyle = resolveTouchItemStyle('effect', layout, formFactor, vpScale);
  const lookBackStyle = resolveTouchItemStyle('lookBack', layout, formFactor, vpScale);

  const forehandActive =
    pressedShot === 'forehand' || (isCharging && chargingSide === 'forehand' && pressedShot !== 'lob');
  const backhandActive =
    pressedShot === 'backhand' || (isCharging && chargingSide === 'backhand');
  const lobActive = pressedShot === 'lob';

  // Atenuación contextual en saque: los botones que no se usan para sacar casi desaparecen para despejar la cancha
  const serveDim = isMyServe && highlightControls.length === 0 ? 0.16 : 1;
  const tutRing = (id: TouchControlId) =>
    isTutorialHighlighted(id)
      ? 'ring-4 ring-white/85 ring-offset-2 ring-offset-slate-950/60 animate-pulse'
      : '';

  return (
    <div
      data-pad-overlay-ignore="true"
      className="fixed inset-0 z-20 pointer-events-none touch-none-deep select-none"
    >
      {/* Zona táctil libre detrás de los botones: mueve la mira/cámara en 1P y 3P */}
      <div
        onPointerDown={handleAimDown}
        onPointerMove={handleAimMove}
        onPointerUp={handleAimUp}
        onPointerCancel={handleAimUp}
        onLostPointerCapture={handleAimUp}
        className="absolute inset-x-0 top-11 bottom-0 z-0 pointer-events-auto"
        aria-hidden="true"
      />

      {/* Zona táctil dinámica del joystick (permite pulsar en el lado del joystick y que aparezca bajo el pulgar) */}
      {isDynamicJoystick && (
        <div
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          onLostPointerCapture={handleJoyUp}
          className={`absolute bottom-0 z-[1] pointer-events-auto ${
            joyOnRight ? 'right-0' : 'left-0'
          } ${
            formFactor === 'phone-portrait' ? 'top-[42%] w-[52%]' : 'top-14 w-[44%]'
          }`}
          aria-hidden="true"
        />
      )}

      {/* JOYSTICK VIRTUAL */}
      {!joyStyle.hidden && (
      <div
        data-touch-control="true"
        className={`absolute z-10 ${
          isDynamicJoystick ? 'pointer-events-none' : 'pointer-events-auto'
        } transition-opacity duration-200`}
        style={{
          left: joyBasePos ? `${joyBasePos.x}px` : joyStyle.left,
          top: joyBasePos ? `${joyBasePos.y}px` : joyStyle.top,
          opacity: joyStyle.opacity,
          transform: joyStyle.transform,
        }}
      >
        <div
          onPointerDown={isDynamicJoystick ? undefined : handleJoyDown}
          onPointerMove={isDynamicJoystick ? undefined : handleJoyMove}
          onPointerUp={isDynamicJoystick ? undefined : handleJoyUp}
          onPointerCancel={isDynamicJoystick ? undefined : handleJoyUp}
          onLostPointerCapture={isDynamicJoystick ? undefined : handleJoyUp}
          className={`relative w-[108px] h-[108px] rounded-full border backdrop-blur-[2px] flex items-center justify-center transition-colors ${tutRing('joystick')} ${
            joyKnob.sprint
              ? 'bg-cyan-500/18 border-cyan-300/75 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
              : joyKnob.active
                ? 'bg-slate-950/28 border-limefront/60'
                : 'bg-slate-950/16 border-white/14'
          }`}
          role="application"
          aria-label="Joystick de movimiento"
        >
          {/* Anillo interior de referencia + marcas cardinales */}
          <div className="absolute inset-2.5 rounded-full border border-dashed border-white/12 pointer-events-none" />
          <span className="absolute top-2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
          <span className="absolute bottom-2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
          <span className="absolute left-2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />
          <span className="absolute right-2 w-1 h-1 rounded-full bg-white/30 pointer-events-none" />

          {/* Perilla del joystick */}
          <div
            className={`w-10 h-10 rounded-full border-2 shadow-md pointer-events-none flex items-center justify-center transition-colors ${
              joyKnob.sprint
                ? 'bg-cyan-300/95 border-white text-slate-950 shadow-[0_0_14px_rgba(34,211,238,0.8)]'
                : joyKnob.active
                  ? 'bg-limefront/90 border-white text-slate-950 shadow-[0_0_12px_rgba(217,255,63,0.6)]'
                  : 'bg-white/20 border-white/45 text-white/75'
            }`}
            style={{
              transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
            }}
          >
            {joyKnob.sprint && <Zap className="w-4 h-4 fill-current" />}
          </div>
        </div>
      </div>
      )}

      {/* BOTÓN SPRINT (discreto en modo joystick; prominente y dedicado en modo botón) */}
      {!sprintStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: sprintStyle.left,
          top: sprintStyle.top,
          opacity: Number(
            (
              sprintStyle.opacity *
              (sprintMode === 'button' || sprintBtnHeld || joyKnob.sprint ? 1 : 0.72)
            ).toFixed(3),
          ),
          transform: sprintStyle.transform,
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setSprintBtnHeld(true);
            triggerTouchHaptic(10, hapticsEnabled);
            input?.setTouchSprint(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setSprintBtnHeld(false);
            input?.setTouchSprint(sprintMode === 'joystick' && joyKnob.sprint);
          }}
          onPointerCancel={() => {
            setSprintBtnHeld(false);
            input?.setTouchSprint(sprintMode === 'joystick' && joyKnob.sprint);
          }}
          onLostPointerCapture={() => {
            setSprintBtnHeld(false);
            input?.setTouchSprint(sprintMode === 'joystick' && joyKnob.sprint);
          }}
          className={`${
            sprintMode === 'button' ? 'h-9 px-3 text-[10px]' : 'h-7 px-2 text-[8.5px]'
          } rounded-full border backdrop-blur-[2px] flex items-center gap-1 font-extrabold uppercase tracking-wider transition ${tutRing('sprint')} ${
            sprintBtnHeld || (sprintMode === 'joystick' && joyKnob.sprint)
              ? 'bg-cyan-400/95 text-slate-950 border-white scale-95 shadow-[0_0_14px_rgba(34,211,238,0.55)]'
              : sprintMode === 'button'
                ? 'bg-slate-950/75 text-cyan-200 border-cyan-400/60 shadow'
                : 'bg-slate-950/22 text-cyan-200/85 border-cyan-400/30'
          }`}
          aria-label="Correr (Sprint)"
        >
          <Zap className={sprintMode === 'button' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
          <span>Sprint</span>
        </button>
      </div>
      )}

      {/* DERECHA / SACAR (Principal, con arco de carga radial) */}
      {!forehandStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: forehandStyle.left,
          top: forehandStyle.top,
          opacity: forehandStyle.opacity,
          transform: forehandStyle.transform,
        }}
      >
        <button
          type="button"
          {...makeShotHandlers('forehand', 'rasante', 'forehand')}
          className={`relative w-[64px] h-[64px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${tutRing('forehand')} ${
            forehandActive
              ? 'bg-limefront text-slate-950 border-white border-2 scale-95 shadow-[0_0_24px_rgba(217,255,63,0.85)]'
              : forehandHighlight
                ? 'bg-slate-950/42 text-limefront border-limefront/90 border-2 scale-105 shadow-[0_0_14px_rgba(217,255,63,0.35)]'
                : 'bg-slate-950/32 text-limefront/90 border-limefront/45'
          }`}
          aria-label="Golpe de Derecha"
        >
          {assistsEnabled && forehandActive && isCharging && (
            <RadialProgressRing progress={chargingPower} color={chargeRingColor} strokeWidth={4.5} />
          )}
          <ChevronRight className="w-6 h-6 stroke-[3] -mb-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]" />
          <span className="text-[8.5px] font-black uppercase tracking-tight leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            {isMyServe ? 'Sacar' : isAirborne ? 'Remate' : 'Der'}
          </span>
        </button>
      </div>
      )}

      {/* REVÉS */}
      {!backhandStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: backhandStyle.left,
          top: backhandStyle.top,
          opacity: Number((backhandStyle.opacity * serveDim).toFixed(3)),
          transform: backhandStyle.transform,
        }}
      >
        <button
          type="button"
          {...makeShotHandlers('backhand', 'rasante', 'backhand')}
          className={`relative w-[56px] h-[56px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${tutRing('backhand')} ${
            backhandActive
              ? 'bg-cyan-400 text-slate-950 border-white border-2 scale-95 shadow-[0_0_20px_rgba(34,211,238,0.8)]'
              : backhandHighlight
                ? 'bg-slate-950/42 text-cyan-200 border-cyan-300/90 border-2 scale-105 shadow-[0_0_14px_rgba(34,211,238,0.35)]'
                : 'bg-slate-950/32 text-cyan-200/90 border-cyan-400/40'
          }`}
          aria-label="Golpe de Revés"
        >
          {assistsEnabled && backhandActive && isCharging && (
            <RadialProgressRing progress={chargingPower} color={chargeRingColor} strokeWidth={4.5} />
          )}
          <ChevronLeft className="w-5 h-5 stroke-[3] -mb-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]" />
          <span className="text-[8px] font-black uppercase tracking-tight leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            {isAirborne ? 'Remate' : 'Revés'}
          </span>
        </button>
      </div>
      )}

      {/* GLOBO */}
      {!lobStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: lobStyle.left,
          top: lobStyle.top,
          opacity: Number((lobStyle.opacity * serveDim).toFixed(3)),
          transform: lobStyle.transform,
        }}
      >
        <button
          type="button"
          {...makeShotHandlers('lob', 'alta', 'forehand')}
          className={`relative w-[46px] h-[46px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${tutRing('lob')} ${
            lobActive
              ? 'bg-amber-300 text-slate-950 border-white scale-95 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
              : 'bg-slate-950/30 text-white/90 border-white/30'
          }`}
          aria-label="Globo alto"
        >
          {assistsEnabled && lobActive && isCharging && (
            <RadialProgressRing progress={chargingPower} color="#fbbf24" strokeWidth={4.5} />
          )}
          <ArrowUp className="w-3.5 h-3.5 stroke-[2.8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]" />
          <span className="text-[7.5px] font-black uppercase leading-none mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">Globo</span>
        </button>
      </div>
      )}

      {/* SALTAR / REMATE AÉREO */}
      {!jumpStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: jumpStyle.left,
          top: jumpStyle.top,
          opacity: Number((jumpStyle.opacity * serveDim).toFixed(3)),
          transform: jumpStyle.transform,
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            triggerTouchHaptic(18, hapticsEnabled);
            input?.triggerTouchJump();
          }}
          className={`relative w-[48px] h-[48px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center active:scale-90 transition ${tutRing('jump')} ${
            canJumpOrDive
              ? 'bg-slate-950/34 text-amber-200 border-amber-300/60'
              : 'bg-slate-950/28 text-slate-400 border-white/15 opacity-55'
          }`}
          aria-label="Saltar para rematar"
        >
          {!canJumpOrDive && (
            <RadialProgressRing progress={staminaReadiness} color="#fbbf24" strokeWidth={3.5} />
          )}
          <ArrowUp className="w-3.5 h-3.5 stroke-[2.8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
          <span className="text-[7.5px] font-extrabold uppercase leading-none mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Saltar</span>
        </button>
      </div>
      )}

      {/* SALVAR / PLANCHA */}
      {!diveStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: diveStyle.left,
          top: diveStyle.top,
          opacity: Number((diveStyle.opacity * serveDim).toFixed(3)),
          transform: diveStyle.transform,
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            triggerTouchHaptic(20, hapticsEnabled);
            input?.triggerTouchDive();
          }}
          className={`relative w-[46px] h-[46px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center active:scale-90 transition ${tutRing('dive')} ${
            canJumpOrDive
              ? 'bg-slate-950/34 text-rose-200 border-rose-400/60'
              : 'bg-slate-950/28 text-slate-400 border-white/15 opacity-55'
          }`}
          aria-label="Lanzarse a salvar pelota"
        >
          {!canJumpOrDive && (
            <RadialProgressRing progress={staminaReadiness} color="#fb7185" strokeWidth={3.5} />
          )}
          <Shield className="w-3.5 h-3.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
          <span className="text-[7.5px] font-extrabold uppercase leading-none mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Salvar</span>
        </button>
      </div>
      )}

      {/* EFECTO + (Toggle) */}
      {!effectStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: effectStyle.left,
          top: effectStyle.top,
          opacity: effectStyle.opacity,
          transform: effectStyle.transform,
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            triggerTouchHaptic(10, hapticsEnabled);
            setEffectToggle((v) => !v);
          }}
          className={`w-[44px] h-[44px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${tutRing('effect')} ${
            effectToggle || effectActive
              ? 'bg-cyan-400 text-slate-950 border-white shadow-[0_0_16px_rgba(34,211,238,0.7)]'
              : 'bg-slate-950/30 text-cyan-200/90 border-cyan-400/35'
          }`}
          aria-label="Activar o desactivar efecto"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="text-[7px] font-extrabold uppercase leading-none mt-0.5">Efecto</span>
        </button>
      </div>
      )}

      {/* VER ATRÁS 180° (1P) / CÁMARA LIBRE 360° (3P: arrastra para orbitar, toca para centrar) */}
      {!lookBackStyle.hidden && (
      <div
        data-touch-control="true"
        className="absolute z-10 pointer-events-auto transition-opacity duration-200"
        style={{
          left: lookBackStyle.left,
          top: lookBackStyle.top,
          opacity: Number((lookBackStyle.opacity * serveDim).toFixed(3)),
          transform: lookBackStyle.transform,
        }}
      >
        {cameraMode === 'first-person' ? (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setLookBackHeld(true);
              input?.setTouchLookBack(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setLookBackHeld(false);
              input?.setTouchLookBack(false);
            }}
            onPointerCancel={() => {
              setLookBackHeld(false);
              input?.setTouchLookBack(false);
            }}
            onLostPointerCapture={() => {
              setLookBackHeld(false);
              input?.setTouchLookBack(false);
            }}
            className={`w-[46px] h-[46px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${
              lookBackHeld
                ? 'bg-amber-400 text-slate-950 border-white scale-95'
                : 'bg-slate-950/70 text-amber-200 border-amber-400/55 shadow'
            }`}
            aria-label="Ver atrás 180 grados"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[7.5px] font-extrabold leading-none mt-0.5">180°</span>
          </button>
        ) : (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              freeCamDragRef.current = {
                pointerId: e.pointerId,
                lastX: e.clientX,
                lastY: e.clientY,
                moved: false,
              };
              setFreeCamDragging(true);
              triggerTouchHaptic(8, hapticsEnabled);
            }}
            onPointerMove={(e) => {
              if (freeCamDragRef.current.pointerId !== e.pointerId) return;
              e.stopPropagation();
              const dx = e.clientX - freeCamDragRef.current.lastX;
              const dy = e.clientY - freeCamDragRef.current.lastY;
              if (Math.hypot(dx, dy) > 2) freeCamDragRef.current.moved = true;
              freeCamDragRef.current.lastX = e.clientX;
              freeCamDragRef.current.lastY = e.clientY;
              input?.addTouchCameraDelta(dx * 1.45, dy * 1.45);
            }}
            onPointerUp={(e) => {
              if (freeCamDragRef.current.pointerId !== e.pointerId) return;
              e.stopPropagation();
              const wasTap = !freeCamDragRef.current.moved;
              freeCamDragRef.current.pointerId = null;
              setFreeCamDragging(false);
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              if (wasTap) {
                input?.resetFirstPersonLook();
              }
            }}
            onPointerCancel={() => {
              freeCamDragRef.current.pointerId = null;
              setFreeCamDragging(false);
            }}
            onLostPointerCapture={() => {
              freeCamDragRef.current.pointerId = null;
              setFreeCamDragging(false);
            }}
            className={`w-[46px] h-[46px] rounded-full border backdrop-blur-sm flex flex-col items-center justify-center transition ${
              freeCamDragging
                ? 'bg-cyan-400 text-slate-950 border-white scale-95 shadow-[0_0_16px_rgba(34,211,238,0.65)]'
                : 'bg-slate-950/70 text-cyan-200 border-cyan-400/55 shadow'
            }`}
            aria-label="Cámara libre 360 grados (arrastra para girar, toca para centrar)"
          >
            <Rotate3d className="w-4 h-4" />
            <span className="text-[7.5px] font-extrabold leading-none mt-0.5">360°</span>
          </button>
        )}
      </div>
      )}
    </div>
  );
}
