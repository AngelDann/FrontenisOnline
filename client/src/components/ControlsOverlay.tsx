import type { ControlScheme } from '@frontenis/shared';
import type { ControlBindings } from '../lib/controls';
import {
  ArrowDownLeft,
  ArrowUp,
  ArrowUpRight,
  Compass,
  Crosshair,
  Eye,
  Gamepad2,
  Keyboard,
  Mouse,
  Move,
  RotateCcw,
  Shield,
  Smartphone,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ActionGlyph, type GlyphAction } from './InputGlyph';

interface ControlsOverlayProps {
  scheme: ControlScheme;
  bindings?: ControlBindings;
  touchControlsActive?: boolean;
  onClose: () => void;
}

interface ControlItemDef {
  action: GlyphAction;
  label: string;
  icon: typeof Move;
  tone?: string;
}

interface ControlSectionDef {
  title: string;
  items: ControlItemDef[];
}

const STANDARD_SECTIONS: ControlSectionDef[] = [
  {
    title: 'Golpes',
    items: [
      { action: 'backhand', label: 'Revés', icon: ArrowDownLeft, tone: 'text-cyan-300' },
      { action: 'forehand', label: 'Derecha', icon: ArrowUpRight, tone: 'text-limefront' },
      { action: 'effect', label: 'Efecto +', icon: Sparkles, tone: 'text-cyan-300' },
      { action: 'aim', label: 'Apuntar', icon: Crosshair, tone: 'text-slate-200' },
    ],
  },
  {
    title: 'Movimiento',
    items: [
      { action: 'move', label: 'Mover', icon: Move, tone: 'text-white' },
      { action: 'sprint', label: 'Sprint', icon: Zap, tone: 'text-cyan-300' },
      { action: 'jump', label: 'Saltar / Remate', icon: ArrowUp, tone: 'text-amber-300' },
      { action: 'dive', label: 'Salvar (Plancha)', icon: Shield, tone: 'text-rose-300' },
    ],
  },
  {
    title: 'Cámara y HUD',
    items: [
      { action: 'camera', label: 'Girar 360°', icon: Compass, tone: 'text-slate-200' },
      { action: 'lookBack', label: 'Ver atrás', icon: RotateCcw, tone: 'text-amber-300' },
      { action: 'toggleCam', label: '1P / 3P', icon: Eye, tone: 'text-slate-200' },
      { action: 'scoreboard', label: 'Tabla (mantener)', icon: Crosshair, tone: 'text-amber-300' },
    ],
  },
];

interface TouchSectionDef {
  title: string;
  items: Array<{
    label: string;
    hint: string;
    icon: typeof Move;
    tone: string;
  }>;
}

const TOUCH_SECTIONS: TouchSectionDef[] = [
  {
    title: 'Golpes',
    items: [
      { label: 'Derecha', hint: 'Botón verde (mantén)', icon: ArrowUpRight, tone: 'text-limefront' },
      { label: 'Revés', hint: 'Botón cian (mantén)', icon: ArrowDownLeft, tone: 'text-cyan-300' },
      { label: 'Efecto +', hint: 'Toggle cian', icon: Sparkles, tone: 'text-cyan-300' },
      { label: 'Apuntar / 1P', hint: 'Toca / arrastra cancha', icon: Crosshair, tone: 'text-slate-200' },
    ],
  },
  {
    title: 'Movimiento',
    items: [
      { label: 'Mover', hint: 'Joystick izquierdo', icon: Move, tone: 'text-white' },
      { label: 'Sprint', hint: 'Borde stick o botón', icon: Zap, tone: 'text-cyan-300' },
      { label: 'Saltar / Remate', hint: 'Botón amarillo (50%)', icon: ArrowUp, tone: 'text-amber-300' },
      { label: 'Salvar', hint: 'Botón rosa (50%)', icon: Shield, tone: 'text-rose-300' },
    ],
  },
  {
    title: 'Cámara y HUD',
    items: [
      { label: 'Ver atrás 1P', hint: 'Botón 180° (mantén)', icon: RotateCcw, tone: 'text-amber-300' },
      { label: 'Tabla partido', hint: 'Botón trofeo (HUD)', icon: Compass, tone: 'text-amber-300' },
    ],
  },
];

export function ControlsOverlay({
  scheme,
  bindings,
  touchControlsActive = false,
  onClose,
}: ControlsOverlayProps) {
  const activeBadge = touchControlsActive
    ? { label: 'Táctil', icon: Smartphone, tone: 'text-cyan-200 bg-cyan-400/15 border-cyan-400/35' }
    : scheme === 'gamepad'
      ? { label: 'Mando', icon: Gamepad2, tone: 'text-emerald-200 bg-emerald-400/15 border-emerald-400/35' }
      : scheme === 'keyboard-only'
        ? { label: 'Teclado', icon: Keyboard, tone: 'text-cyan-200 bg-cyan-400/15 border-cyan-400/35' }
        : { label: 'Mouse + Teclado', icon: Mouse, tone: 'text-limefront bg-limefront/15 border-limefront/35' };

  const BadgeIcon = activeBadge.icon;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-base font-bold uppercase tracking-wider text-white">
              Controles
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-extrabold uppercase tracking-wide ${activeBadge.tone}`}
            >
              <BadgeIcon className="w-3 h-3 shrink-0" />
              <span>{activeBadge.label}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition"
            aria-label="Cerrar controles"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto scroll-thin pr-0.5 space-y-3">
          {touchControlsActive
            ? TOUCH_SECTIONS.map((section) => (
                <div key={section.title} className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-0.5">
                    {section.title}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {section.items.map(({ label, hint, icon: Icon, tone }) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-white/10"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${tone}`} />
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {label}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded-md shrink-0">
                          {hint}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            : STANDARD_SECTIONS.map((section) => (
                <div key={section.title} className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-0.5">
                    {section.title}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {section.items.map(({ action, label, icon: Icon, tone }) => (
                      <div
                        key={action}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-white/10"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${tone ?? 'text-slate-300'}`} />
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {label}
                          </span>
                        </div>
                        <ActionGlyph
                          action={action}
                          scheme={scheme}
                          bindings={bindings}
                          size="xs"
                          compact
                          showUnbound
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}

          <div className="pt-2.5 border-t border-white/10 space-y-1 text-[11px] text-slate-300 text-center">
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-limefront shrink-0" />
              <span>Mantén el golpe para cargar potencia · apunta alto para globo</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              <span>Salta (50% estamina) y remata pelotas sobre tu cabeza</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
              <span>Lánzate al suelo (50% estamina) para salvar pelotas bajas</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
