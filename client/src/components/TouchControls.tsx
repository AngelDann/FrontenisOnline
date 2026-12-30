import type { CameraMode, ShotType, SwingSide } from '@frontenis/shared';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { InputController } from '../game/InputController';
import { triggerTouchHaptic } from '../lib/mobile';
import type { TouchControlsSize } from '../lib/storage';

interface TouchControlsProps {
  input: InputController | null;
  cameraMode: CameraMode;
  size: TouchControlsSize;
  hapticsEnabled: boolean;
  staminaPct: number;
  requiredSide: SwingSide | 'either';
  isMyServe: boolean;
  isAirborne: boolean;
  effectActive: boolean;
  isCharging: boolean;
  chargingSide: SwingSide;
}

const SCALE_MAP: Record<TouchControlsSize, number> = {
  compact: 0.86,
  normal: 1.0,
  large: 1.14,
};

export function TouchControls({
  input,
  cameraMode,
  size,
  hapticsEnabled,
  staminaPct,
  requiredSide,
  isMyServe,
  isAirborne,
  effectActive,
  isCharging,
  chargingSide,
}: TouchControlsProps) {
  const scale = SCALE_MAP[size] ?? 1.0;

  // Joystick virtual izquierdo (soporte multi-touch por pointerId)
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean; sprint: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
  });

  // Zona de apuntado / cámara táctil en el área superior/central libre
  const aimPointerIdRef = useRef<number | null>(null);
  const aimLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Estado visual de botones mantenidos
  const [sprintBtnHeld, setSprintBtnHeld] = useState(false);
  const [effectToggle, setEffectToggle] = useState(false);
  const [lookBackHeld, setLookBackHeld] = useState(false);
  const [pressedShot, setPressedShot] = useState<string | null>(null);

  // Limpiar estado táctil al desmontar
  useEffect(() => {
    return () => {
      input?.clearTouchState();
    };
  }, [input]);

  // Sincronizar toggle de efecto con InputController
  useEffect(() => {
    input?.setTouchEffect(effectToggle);
  }, [effectToggle, input]);

  const maxRadius = Math.round(46 * scale);

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;

    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    joyOriginRef.current = { x: cx, y: cy };

    updateJoystick(e.clientX, e.clientY);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyOriginRef.current.x;
    const dy = clientY - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    const norm = dist / maxRadius;
    const deadzone = 0.14;
    const effective = norm < deadzone ? 0 : Math.min(1, (norm - deadzone) / (1 - deadzone));
    const mx = effective > 0 ? Math.cos(angle) * effective : 0;
    const mz = effective > 0 ? Math.sin(angle) * effective : 0;
    const autoSprint = norm >= 0.92;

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
    setJoyKnob({ x: 0, y: 0, active: false, sprint: false });
    input?.setTouchMove(0, 0);
    input?.setTouchSprint(sprintBtnHeld);
  };

  // Zona libre superior/central: en 3P apunta al frontis/pared izquierda; en 1P gira la cámara
  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== null) return;
    // Ignorar si tocó un botón interactivo
    if ((e.target as HTMLElement)?.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerIdRef.current = e.pointerId;
    aimLastPosRef.current = { x: e.clientX, y: e.clientY };

    if (cameraMode === 'third-person') {
      input?.setTouchAimScreen(e.clientX, e.clientY);
    }
  };

  const handleAimMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - aimLastPosRef.current.x;
    const dy = e.clientY - aimLastPosRef.current.y;
    aimLastPosRef.current = { x: e.clientX, y: e.clientY };

    if (cameraMode === 'first-person') {
      input?.addTouchCameraDelta(dx, dy);
    } else {
      input?.setTouchAimScreen(e.clientX, e.clientY);
    }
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
      setPressedShot(id);
      triggerTouchHaptic(14, hapticsEnabled);
      input?.startTouchShot(type, side);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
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
      setPressedShot((cur) => (cur === id ? null : cur));
      input?.cancelTouchShot();
    },
  });

  const canJumpOrDive = staminaPct >= 50;
  const backhandHighlight = !isMyServe && requiredSide === 'backhand';
  const forehandHighlight = isMyServe || requiredSide === 'forehand';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none touch-none-deep select-none">
      {/* Zona táctil de apuntado (3P) o giro de cámara (1P) en el área despejada */}
      <div
        onPointerDown={handleAimDown}
        onPointerMove={handleAimMove}
        onPointerUp={handleAimUp}
        onPointerCancel={handleAimUp}
        className="absolute inset-x-0 top-14 bottom-40 pointer-events-auto"
        aria-hidden="true"
      />

      {/* IZQUIERDA: Joystick virtual + Sprint rápido */}
      <div
        className="absolute left-3 sm:left-5 bottom-3 sm:bottom-5 pointer-events-none flex flex-col items-start gap-2.5"
        style={{
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          transform: `scale(${scale})`,
          transformOrigin: 'bottom left',
        }}
      >
        {/* Botón Sprint dedicado (opcional, también se activa al empujar el stick a tope) */}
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
            input?.setTouchSprint(joyKnob.sprint);
          }}
          onPointerCancel={() => {
            setSprintBtnHeld(false);
            input?.setTouchSprint(joyKnob.sprint);
          }}
          className={`pointer-events-auto ml-2 h-10 px-3 rounded-full border backdrop-blur-md flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider shadow-hud transition ${
            sprintBtnHeld || joyKnob.sprint
              ? 'bg-cyan-400/90 text-slate-950 border-white scale-95 shadow-[0_0_18px_rgba(34,211,238,0.65)]'
              : 'bg-slate-950/60 text-cyan-200 border-cyan-400/35'
          }`}
          aria-label="Correr (Sprint)"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Sprint</span>
        </button>

        {/* Base del joystick */}
        <div
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className={`pointer-events-auto relative w-32 h-32 rounded-full border-2 backdrop-blur-md flex items-center justify-center transition-colors ${
            joyKnob.sprint
              ? 'bg-cyan-500/20 border-cyan-300/75 shadow-[0_0_24px_rgba(34,211,238,0.35)]'
              : joyKnob.active
                ? 'bg-slate-900/55 border-limefront/65'
                : 'bg-slate-950/45 border-white/20'
          }`}
          role="application"
          aria-label="Joystick de movimiento"
        >
          {/* Guías direccionales sutiles */}
          <div className="absolute inset-3 rounded-full border border-dashed border-white/15 pointer-events-none" />
          <div className="absolute top-2 w-1.5 h-1.5 rounded-full bg-white/30 pointer-events-none" />
          <div className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-white/30 pointer-events-none" />
          <div className="absolute left-2 w-1.5 h-1.5 rounded-full bg-white/30 pointer-events-none" />
          <div className="absolute right-2 w-1.5 h-1.5 rounded-full bg-white/30 pointer-events-none" />

          {/* Perilla del joystick */}
          <div
            className={`w-12 h-12 rounded-full border-2 shadow-lg pointer-events-none transition-colors ${
              joyKnob.sprint
                ? 'bg-cyan-300/90 border-white shadow-[0_0_16px_rgba(34,211,238,0.8)]'
                : joyKnob.active
                  ? 'bg-limefront/90 border-white shadow-[0_0_14px_rgba(217,255,63,0.65)]'
                  : 'bg-white/30 border-white/55'
            }`}
            style={{
              transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
            }}
          />
        </div>
      </div>

      {/* DERECHA: Clúster de acciones (Golpes + Salto/Plancha + Efecto) */}
      <div
        className="absolute right-3 sm:right-5 bottom-3 sm:bottom-5 pointer-events-none flex flex-col items-end gap-2"
        style={{
          paddingRight: 'env(safe-area-inset-right, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          transform: `scale(${scale})`,
          transformOrigin: 'bottom right',
        }}
      >
        {/* Fila superior: Efecto (toggle) + Salto/Remate + Plancha/Salvada (+ Ver atrás en 1P) */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {cameraMode === 'first-person' && (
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
              className={`w-11 h-11 rounded-full border backdrop-blur-md flex flex-col items-center justify-center shadow-hud transition ${
                lookBackHeld
                  ? 'bg-amber-400 text-slate-950 border-white scale-95'
                  : 'bg-slate-950/65 text-amber-200 border-amber-400/40'
              }`}
              aria-label="Ver atrás 180 grados"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="text-[8px] font-extrabold leading-none mt-0.5">180°</span>
            </button>
          )}

          {/* Efecto + (toggle cómodo para móvil) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              triggerTouchHaptic(10, hapticsEnabled);
              setEffectToggle((v) => !v);
            }}
            className={`w-12 h-12 rounded-full border backdrop-blur-md flex flex-col items-center justify-center shadow-hud transition ${
              effectToggle || effectActive
                ? 'bg-cyan-400 text-slate-950 border-white shadow-[0_0_18px_rgba(34,211,238,0.7)]'
                : 'bg-slate-950/65 text-cyan-200 border-cyan-400/35'
            }`}
            aria-label="Activar o desactivar efecto"
          >
            <Sparkles className="w-4 h-4" />
            <span className="text-[8px] font-extrabold uppercase leading-none mt-0.5">Efecto</span>
          </button>

          {/* Plancha / Salvada */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              triggerTouchHaptic(20, hapticsEnabled);
              input?.triggerTouchDive();
            }}
            className={`w-12 h-12 rounded-full border backdrop-blur-md flex flex-col items-center justify-center shadow-hud active:scale-90 transition ${
              canJumpOrDive
                ? 'bg-rose-500/80 text-white border-rose-300/75 shadow-[0_0_14px_rgba(244,63,94,0.4)]'
                : 'bg-slate-950/55 text-slate-400 border-white/15 opacity-60'
            }`}
            aria-label="Lanzarse a salvar pelota"
          >
            <Shield className="w-4 h-4" />
            <span className="text-[8px] font-extrabold uppercase leading-none mt-0.5">Salvar</span>
          </button>

          {/* Saltar / Remate */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              triggerTouchHaptic(18, hapticsEnabled);
              input?.triggerTouchJump();
            }}
            className={`w-12 h-12 rounded-full border backdrop-blur-md flex flex-col items-center justify-center shadow-hud active:scale-90 transition ${
              canJumpOrDive
                ? 'bg-amber-400/90 text-slate-950 border-white/80 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                : 'bg-slate-950/55 text-slate-400 border-white/15 opacity-60'
            }`}
            aria-label="Saltar para rematar"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.8]" />
            <span className="text-[8px] font-extrabold uppercase leading-none mt-0.5">Saltar</span>
          </button>
        </div>

        {/* Fila inferior: Revés + Globo + Derecha (mantener para cargar potencia) */}
        <div className="flex items-end gap-2.5 pointer-events-auto">
          {/* Revés */}
          <button
            type="button"
            {...makeShotHandlers('backhand', 'rasante', 'backhand')}
            className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center shadow-hud transition ${
              pressedShot === 'backhand' || (isCharging && chargingSide === 'backhand')
                ? 'bg-cyan-300 text-slate-950 border-white scale-95 shadow-[0_0_24px_rgba(34,211,238,0.85)]'
                : backhandHighlight
                  ? 'bg-cyan-400/95 text-slate-950 border-white scale-105 shadow-[0_0_20px_rgba(34,211,238,0.7)]'
                  : 'bg-cyan-500/80 text-slate-950 border-cyan-200/70'
            }`}
            aria-label="Golpe de Revés"
          >
            <ChevronLeft className="w-6 h-6 stroke-[3] -mb-0.5" />
            <span className="text-[9px] font-black uppercase tracking-tight leading-none">
              {isAirborne ? 'Remate' : 'Revés'}
            </span>
          </button>

          {/* Globo */}
          <button
            type="button"
            {...makeShotHandlers('lob', 'alta', 'forehand')}
            className={`w-13 h-13 mb-2 rounded-full border-2 flex flex-col items-center justify-center shadow-hud transition ${
              pressedShot === 'lob'
                ? 'bg-amber-300 text-slate-950 border-white scale-95 shadow-[0_0_20px_rgba(251,191,36,0.8)]'
                : 'bg-white/85 text-slate-950 border-white/80'
            }`}
            style={{ width: 52, height: 52 }}
            aria-label="Globo alto"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.8]" />
            <span className="text-[8.5px] font-black uppercase leading-none mt-0.5">Globo</span>
          </button>

          {/* Derecha (principal) */}
          <button
            type="button"
            {...makeShotHandlers('forehand', 'rasante', 'forehand')}
            className={`w-[72px] h-[72px] rounded-full border-2 flex flex-col items-center justify-center shadow-hud transition ${
              pressedShot === 'forehand' || (isCharging && chargingSide === 'forehand')
                ? 'bg-lime-300 text-slate-950 border-white scale-95 shadow-[0_0_28px_rgba(217,255,63,0.9)]'
                : forehandHighlight
                  ? 'bg-limefront text-slate-950 border-white scale-105 shadow-[0_0_22px_rgba(217,255,63,0.75)]'
                  : 'bg-limefront/85 text-slate-950 border-lime-200/75'
            }`}
            aria-label="Golpe de Derecha"
          >
            <ChevronRight className="w-7 h-7 stroke-[3] -mb-0.5" />
            <span className="text-[9.5px] font-black uppercase tracking-tight leading-none">
              {isMyServe ? 'Sacar' : isAirborne ? 'Remate' : 'Derecha'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
