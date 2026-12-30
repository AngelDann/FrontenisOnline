import type { ControlScheme } from '@frontenis/shared';
import type { ControlBindings } from '../lib/controls';
import {
  ArrowDownLeft,
  ArrowUp,
  ArrowUpRight,
  Compass,
  Crosshair,
  Eye,
  Move,
  RotateCcw,
  Shield,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ActionGlyph, type GlyphAction } from './InputGlyph';

interface ControlsOverlayProps {
  scheme: ControlScheme;
  bindings?: ControlBindings;
  onClose: () => void;
}

const CONTROL_ITEMS: Array<{
  action: GlyphAction;
  label: string;
  icon: typeof Move;
  tone?: string;
}> = [
  { action: 'move', label: 'Mover', icon: Move, tone: 'text-white' },
  { action: 'sprint', label: 'Sprint', icon: Zap, tone: 'text-cyan-300' },
  { action: 'jump', label: 'Saltar / Remate', icon: ArrowUp, tone: 'text-amber-300' },
  { action: 'dive', label: 'Salvar (Plancha)', icon: Shield, tone: 'text-rose-300' },
  { action: 'backhand', label: 'Revés', icon: ArrowDownLeft, tone: 'text-cyan-300' },
  { action: 'forehand', label: 'Derecha', icon: ArrowUpRight, tone: 'text-limefront' },
  { action: 'lob', label: 'Globo', icon: ArrowUpRight, tone: 'text-amber-300' },
  { action: 'effect', label: 'Efecto +', icon: Sparkles, tone: 'text-cyan-300' },
  { action: 'aim', label: 'Apuntar', icon: Crosshair, tone: 'text-slate-200' },
  { action: 'toggleCam', label: '1P / 3P', icon: Eye, tone: 'text-slate-200' },
  { action: 'camera', label: 'Girar 360°', icon: Compass, tone: 'text-slate-200' },
  { action: 'lookBack', label: 'Ver atrás', icon: RotateCcw, tone: 'text-amber-300' },
];

export function ControlsOverlay({ scheme, bindings, onClose }: ControlsOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl hud-glass p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <span className="font-display text-base font-bold uppercase tracking-wider text-white">
            Controles
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition"
            aria-label="Cerrar controles"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {CONTROL_ITEMS.map(({ action, label, icon: Icon, tone }) => (
            <div
              key={action}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-white/10"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${tone ?? 'text-slate-300'}`} />
                <span className="text-xs font-semibold text-slate-100 truncate">{label}</span>
              </div>
              <ActionGlyph action={action} scheme={scheme} bindings={bindings} size="xs" compact />
            </div>
          ))}
        </div>

        <div className="mt-3 pt-3 border-t border-white/10 space-y-1 text-[11px] text-slate-300 text-center">
          <div className="flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-limefront" />
            <span>Mantén el golpe para cargar potencia</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>Salta (50% estamina) y remata pelotas sobre tu cabeza con ambas manos</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            <span>Lánzate al suelo (50% estamina) para salvar pelotas bajas con poca fuerza</span>
          </div>
        </div>
      </div>
    </div>
  );
}
