import { Gamepad2 } from 'lucide-react';
import { PadGlyph } from './InputGlyph';

interface GamepadToastProps {
  toast: { kind: 'connected' | 'disconnected'; name: string | null } | null;
}

export function GamepadStatusToast({ toast }: GamepadToastProps) {
  if (!toast) return null;
  const isConnected = toast.kind === 'connected';
  return (
    <div className="fixed inset-x-0 top-3 z-[70] flex justify-center pointer-events-none px-3 safe-area-inset">
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full hud-glass shadow-hud border animate-pop-in ${
          isConnected
            ? 'border-emerald-400/65 text-emerald-200'
            : 'border-white/20 text-slate-300'
        }`}
      >
        <Gamepad2
          className={`w-4 h-4 shrink-0 ${isConnected ? 'text-emerald-400' : 'text-slate-400'}`}
        />
        <span className="font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap">
          {isConnected ? 'Mando activo' : 'Mando desconectado'}
        </span>
      </div>
    </div>
  );
}

interface GamepadUIHintBarProps {
  visible: boolean;
  hasTabs: boolean;
  canRotate3d: boolean;
}

export function GamepadUIHintBar({ visible, hasTabs, canRotate3d }: GamepadUIHintBarProps) {
  if (!visible) return null;
  return (
    <div
      data-pad-overlay-ignore="true"
      className="fixed inset-x-0 top-14 sm:top-auto sm:bottom-2 z-[60] flex justify-center pointer-events-none px-3 safe-area-inset"
    >
      <div className="inline-flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full hud-glass border border-white/15 shadow-hud text-[9.5px] sm:text-[10px] font-bold text-slate-200">
        <span className="inline-flex items-center gap-1">
          <PadGlyph label="LS" shape="stick" accent="lime" size="xs" />
          <span className="hidden sm:inline text-slate-300">Mover</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <PadGlyph label="A" shape="circle" accent="lime" size="xs" />
          <span className="text-slate-200">OK</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <PadGlyph label="B" shape="circle" accent="rose" size="xs" />
          <span className="text-slate-200">Atrás</span>
        </span>
        {hasTabs && (
          <span className="inline-flex items-center gap-1">
            <PadGlyph label="LB/RB" shape="pill" accent="cyan" size="xs" />
            <span className="hidden sm:inline text-slate-300">Pestaña</span>
          </span>
        )}
        {canRotate3d && (
          <span className="inline-flex items-center gap-1">
            <PadGlyph label="RS" shape="stick" accent="neutral" size="xs" />
            <span className="hidden sm:inline text-slate-300">360°</span>
          </span>
        )}
      </div>
    </div>
  );
}
