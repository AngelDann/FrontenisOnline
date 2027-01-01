import type { ControlScheme } from '@frontenis/shared';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Move,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { gamepadManager, type GamepadFamily } from '../game/GamepadManager';
import {
  formatKeyCode,
  formatMouseButton,
  formatPadButton,
  getBinding,
  type ControlBindings,
  type InputBinding,
} from '../lib/controls';

function useGamepadFamily(): GamepadFamily {
  const [family, setFamily] = useState<GamepadFamily>(() => gamepadManager.getFamily());
  useEffect(() => {
    return gamepadManager.subscribe((info) => {
      setFamily(info.family);
    });
  }, []);
  return family;
}

export type GlyphAction =
  | 'move'
  | 'sprint'
  | 'jump'
  | 'dive'
  | 'backhand'
  | 'forehand'
  | 'effect'
  | 'aim'
  | 'camera'
  | 'freelook'
  | 'lookBack'
  | 'centerCam'
  | 'toggleCam'
  | 'scoreboard'
  | 'pause'
  | 'help';

interface KeyCapProps {
  label: string;
  accent?: 'neutral' | 'lime' | 'cyan' | 'amber' | 'rose';
  size?: 'xs' | 'sm' | 'md';
  wide?: boolean;
}

const ACCENT_STYLES: Record<NonNullable<KeyCapProps['accent']>, string> = {
  neutral: 'bg-slate-800/95 text-slate-100 border-white/25 border-b-slate-950',
  lime: 'bg-limefront/20 text-limefront border-limefront/60 border-b-lime-900',
  cyan: 'bg-cyan-400/20 text-cyan-200 border-cyan-400/60 border-b-cyan-950',
  amber: 'bg-amber-400/20 text-amber-200 border-amber-400/60 border-b-amber-950',
  rose: 'bg-rose-500/25 text-rose-200 border-rose-400/70 border-b-rose-950',
};

const SIZE_STYLES: Record<NonNullable<KeyCapProps['size']>, string> = {
  xs: 'h-5 min-w-[20px] px-1.5 text-[10px] rounded',
  sm: 'h-6 min-w-[24px] px-1.5 text-[11px] rounded-md',
  md: 'h-7 min-w-[28px] px-2 text-xs rounded-md',
};

export function KeyCap({ label, accent = 'neutral', size = 'sm', wide = false }: KeyCapProps) {
  return (
    <kbd
      className={`inline-flex items-center justify-center font-mono font-extrabold tracking-tight border border-b-[3px] shadow-sm select-none leading-none ${
        ACCENT_STYLES[accent]
      } ${SIZE_STYLES[size]} ${wide ? 'px-2.5' : ''}`}
    >
      {label}
    </kbd>
  );
}

interface MouseGlyphProps {
  highlight?: 'left' | 'right' | 'middle' | 'move' | 'both';
  size?: 'sm' | 'md' | 'lg';
}

export function MouseGlyph({ highlight = 'move', size = 'md' }: MouseGlyphProps) {
  const dims = size === 'sm' ? 'w-5 h-6' : size === 'lg' ? 'w-7 h-8' : 'w-6 h-7';
  const leftFill =
    highlight === 'left' || highlight === 'both' ? '#22d3ee' : 'rgba(148,163,184,0.22)';
  const rightFill =
    highlight === 'right' || highlight === 'both' ? '#d9ff3f' : 'rgba(148,163,184,0.22)';
  const wheelFill = highlight === 'middle' ? '#fbbf24' : '#cbd5e1';
  const strokeCol =
    highlight === 'left'
      ? '#67e8f9'
      : highlight === 'right'
        ? '#d9ff3f'
        : highlight === 'move'
          ? '#e2e8f0'
          : 'rgba(255,255,255,0.65)';

  return (
    <svg viewBox="0 0 24 30" className={`${dims} shrink-0 drop-shadow-sm`} aria-hidden="true">
      {/* Cuerpo del mouse */}
      <rect
        x="4"
        y="2"
        width="16"
        height="24"
        rx="8"
        fill="rgba(15, 23, 42, 0.9)"
        stroke={strokeCol}
        strokeWidth="1.6"
      />
      {/* Botón izquierdo */}
      <path d="M12 2.8 H11.2 C7.3 2.8 4.8 5.4 4.8 9.2 V12.5 H12 Z" fill={leftFill} />
      {/* Botón derecho */}
      <path d="M12 2.8 H12.8 C16.7 2.8 19.2 5.4 19.2 9.2 V12.5 H12 Z" fill={rightFill} />
      {/* Divisiones */}
      <line x1="12" y1="2.5" x2="12" y2="12.5" stroke="rgba(15,23,42,0.85)" strokeWidth="1.2" />
      <line x1="4.5" y1="12.5" x2="19.5" y2="12.5" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
      {/* Rueda */}
      <rect x="10.9" y="5.8" width="2.2" height="4.8" rx="1.1" fill={wheelFill} />
      {/* Indicador de movimiento */}
      {highlight === 'move' && (
        <g stroke="#d9ff3f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M12 16.5 V22.5 M9.5 19.5 H14.5" />
        </g>
      )}
    </svg>
  );
}

interface PadGlyphProps {
  label: string;
  shape?: 'pill' | 'circle' | 'stick';
  accent?: 'neutral' | 'lime' | 'cyan' | 'amber' | 'rose';
  size?: 'xs' | 'sm' | 'md';
}

export function PadGlyph({
  label,
  shape = 'pill',
  accent = 'neutral',
  size = 'sm',
}: PadGlyphProps) {
  const colorMap: Record<NonNullable<PadGlyphProps['accent']>, string> = {
    neutral: 'bg-slate-800/95 text-slate-100 border-white/30',
    lime: 'bg-limefront/20 text-limefront border-limefront/70',
    cyan: 'bg-cyan-400/20 text-cyan-200 border-cyan-400/70',
    amber: 'bg-amber-400/20 text-amber-200 border-amber-400/70',
    rose: 'bg-rose-500/25 text-rose-200 border-rose-400/75',
  };

  const shapeClass =
    shape === 'circle'
      ? size === 'xs'
        ? 'w-5 h-5 rounded-full text-[10px]'
        : size === 'md'
          ? 'w-7 h-7 rounded-full text-xs'
          : 'w-6 h-6 rounded-full text-[11px]'
      : shape === 'stick'
        ? size === 'xs'
          ? 'h-5 px-1.5 rounded-full text-[9px] ring-1 ring-white/25'
          : size === 'md'
            ? 'h-7 px-2 rounded-full text-[11px] ring-1 ring-white/30'
            : 'h-6 px-1.5 rounded-full text-[10px] ring-1 ring-white/25'
        : size === 'xs'
          ? 'h-5 px-1.5 rounded-t-lg rounded-b text-[10px]'
          : size === 'md'
            ? 'h-7 px-2.5 rounded-t-xl rounded-b-md text-xs'
            : 'h-6 px-2 rounded-t-lg rounded-b text-[11px]';

  return (
    <span
      className={`inline-flex items-center justify-center font-mono font-extrabold leading-none border select-none shadow-sm ${
        colorMap[accent]
      } ${shapeClass}`}
    >
      {label}
    </span>
  );
}

interface BindingGlyphProps {
  binding: InputBinding;
  accent?: 'neutral' | 'lime' | 'cyan' | 'amber' | 'rose';
  size?: 'xs' | 'sm' | 'md';
}

export function BindingGlyph({ binding, accent = 'neutral', size = 'sm' }: BindingGlyphProps) {
  const family = useGamepadFamily();
  const mouseSize = size === 'xs' ? 'sm' : size === 'md' ? 'lg' : 'md';
  if (binding.kind === 'key') {
    const label = formatKeyCode(binding.code);
    return <KeyCap label={label} accent={accent} size={size} wide={label.length > 2} />;
  }
  if (binding.kind === 'mouse') {
    if (binding.button === 0) return <MouseGlyph highlight="left" size={mouseSize} />;
    if (binding.button === 2) return <MouseGlyph highlight="right" size={mouseSize} />;
    if (binding.button === 1) return <MouseGlyph highlight="middle" size={mouseSize} />;
    return <KeyCap label={formatMouseButton(binding.button)} accent={accent} size={size} wide />;
  }
  if (binding.kind === 'combo') {
    return (
      <span className="inline-flex items-center gap-0.5">
        <BindingGlyph binding={binding.first} accent="cyan" size={size} />
        <span className="text-[10px] font-bold text-slate-400">+</span>
        <BindingGlyph binding={binding.second} accent={accent} size={size} />
      </span>
    );
  }
  if (binding.kind === 'padButton') {
    const { label, shape } = formatPadButton(binding.index, family);
    return <PadGlyph label={label} shape={shape} accent={accent} size={size} />;
  }
  const modFmt = formatPadButton(binding.mod, family);
  const btnFmt = formatPadButton(binding.index, family);
  return (
    <span className="inline-flex items-center gap-0.5">
      <PadGlyph label={modFmt.label} shape={modFmt.shape} accent="cyan" size={size} />
      <span className="text-[10px] font-bold text-slate-400">+</span>
      <PadGlyph label={btnFmt.label} shape={btnFmt.shape} accent={accent} size={size} />
    </span>
  );
}

interface ActionGlyphProps {
  action: GlyphAction;
  scheme: ControlScheme;
  bindings?: ControlBindings;
  size?: 'xs' | 'sm' | 'md';
  compact?: boolean;
  showUnbound?: boolean;
  touchMode?: boolean;
}

function TouchActionBadge({
  action,
  size = 'sm',
}: {
  action: GlyphAction;
  size?: 'xs' | 'sm' | 'md';
}) {
  const padClass =
    size === 'xs'
      ? 'h-5 px-1.5 text-[9.5px] gap-1'
      : size === 'md'
        ? 'h-7 px-2.5 text-[11px] gap-1.5'
        : 'h-6 px-2 text-[10px] gap-1';
  const iconClass = size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  const pill = (label: string, tone: string, icon: ReactNode) => (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-extrabold uppercase tracking-tight leading-none select-none shadow-sm ${padClass} ${tone}`}
    >
      {icon}
      <span>{label}</span>
    </span>
  );

  switch (action) {
    case 'move':
      return pill('Stick', 'bg-slate-900/90 text-white border-white/35', <Move className={iconClass} />);
    case 'sprint':
      return pill('Sprint', 'bg-cyan-400/20 text-cyan-200 border-cyan-400/65', <Zap className={iconClass} />);
    case 'jump':
      return pill('Saltar', 'bg-amber-400/20 text-amber-200 border-amber-300/70', <ArrowUp className={iconClass} />);
    case 'dive':
      return pill('Salvar', 'bg-rose-500/25 text-rose-200 border-rose-400/70', <Shield className={iconClass} />);
    case 'backhand':
      return pill('Revés', 'bg-cyan-400/20 text-cyan-200 border-cyan-300/70', <ChevronLeft className={iconClass} />);
    case 'forehand':
      return pill('Der', 'bg-limefront/20 text-limefront border-limefront/70', <ChevronRight className={iconClass} />);
    case 'effect':
      return pill('Efecto', 'bg-cyan-400/20 text-cyan-200 border-cyan-300/65', <Sparkles className={iconClass} />);
    case 'aim':
      return pill('Arrastra', 'bg-slate-900/90 text-slate-100 border-white/30', <Crosshair className={iconClass} />);
    case 'lookBack':
      return pill('180°', 'bg-amber-400/20 text-amber-200 border-amber-400/60', <RotateCcw className={iconClass} />);
    case 'toggleCam':
      return pill('1P/3P', 'bg-slate-900/90 text-slate-100 border-white/30', <Eye className={iconClass} />);
    default:
      return pill('Táctil', 'bg-slate-900/90 text-slate-100 border-white/30', <Move className={iconClass} />);
  }
}

export function ActionGlyph({
  action,
  scheme,
  bindings,
  size = 'sm',
  compact = false,
  showUnbound = false,
  touchMode = false,
}: ActionGlyphProps) {
  if (touchMode) {
    return <TouchActionBadge action={action} size={size} />;
  }
  const mouseSize = size === 'xs' ? 'sm' : size === 'md' ? 'lg' : 'md';

  const renderUnbound = () =>
    showUnbound ? (
      <span
        className="inline-flex items-center justify-center h-5 px-1.5 rounded border border-dashed border-white/20 text-[10px] font-mono font-bold text-slate-500 select-none"
        title="Sin asignar"
      >
        —
      </span>
    ) : null;

  const renderBound = (
    act: Parameters<typeof getBinding>[2],
    accent: 'neutral' | 'lime' | 'cyan' | 'amber' | 'rose' = 'neutral',
  ) => {
    const b = getBinding(bindings, scheme, act);
    if (!b) return renderUnbound();
    return <BindingGlyph binding={b} accent={accent} size={size} />;
  };

  switch (action) {
    case 'move':
      if (scheme === 'gamepad') {
        return (
          <span className="inline-flex items-center gap-1">
            <PadGlyph label="LS" shape="stick" accent="lime" size={size} />
          </span>
        );
      }
      {
        const up = getBinding(bindings, scheme, 'moveUp');
        const left = getBinding(bindings, scheme, 'moveLeft');
        const down = getBinding(bindings, scheme, 'moveDown');
        const right = getBinding(bindings, scheme, 'moveRight');
        const isDefaultWasd =
          up?.kind === 'key' &&
          up.code === 'KeyW' &&
          left?.kind === 'key' &&
          left.code === 'KeyA' &&
          down?.kind === 'key' &&
          down.code === 'KeyS' &&
          right?.kind === 'key' &&
          right.code === 'KeyD';
        if (compact && isDefaultWasd) {
          return <KeyCap label="WASD" size={size} wide />;
        }
        return (
          <span className="inline-flex items-center gap-0.5">
            {up && <BindingGlyph binding={up} size={size} />}
            {left && <BindingGlyph binding={left} size={size} />}
            {down && <BindingGlyph binding={down} size={size} />}
            {right && <BindingGlyph binding={right} size={size} />}
          </span>
        );
      }

    case 'sprint':
      return renderBound('sprint', 'cyan');

    case 'jump':
      return renderBound('jump', 'amber');

    case 'dive':
      return renderBound('dive', 'rose');

    case 'backhand':
      return renderBound('backhand', 'cyan');

    case 'forehand':
      return renderBound('forehand', 'lime');

    case 'effect':
      return renderBound('effect', 'cyan');

    case 'aim':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RS" shape="stick" accent="neutral" size={size} />;
      }
      if (scheme === 'keyboard-only') {
        return <ActionGlyph action="move" scheme={scheme} bindings={bindings} size={size} compact />;
      }
      return <MouseGlyph highlight="move" size={mouseSize} />;

    case 'camera':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RS" shape="stick" size={size} />;
      }
      {
        const left = getBinding(bindings, scheme, 'turnLeft');
        const right = getBinding(bindings, scheme, 'turnRight');
        if (!left && !right) return renderUnbound();
        return (
          <span className="inline-flex items-center gap-0.5">
            {left && <BindingGlyph binding={left} size={size} />}
            {right && <BindingGlyph binding={right} size={size} />}
          </span>
        );
      }

    case 'freelook':
      return scheme === 'gamepad' ? (
        <PadGlyph label="RS" shape="stick" size={size} />
      ) : (
        renderBound('freelook')
      );

    case 'lookBack':
      return renderBound('lookBack', 'amber');

    case 'centerCam':
      return renderBound('centerCam');

    case 'toggleCam':
      return renderBound('toggleCam');

    case 'scoreboard':
      return renderBound('scoreboard', 'amber');

    case 'pause':
      return scheme === 'gamepad' ? (
        renderBound('pause')
      ) : (
        <KeyCap label="ESC" size={size} />
      );

    case 'help':
      return renderBound('help');
  }
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'lime' | 'cyan' | 'rose' | 'amber';
  disabled?: boolean;
  ariaLabel: string;
}

export function ToggleSwitch({
  checked,
  onChange,
  accent = 'lime',
  disabled = false,
  ariaLabel,
}: ToggleSwitchProps) {
  const activeBg =
    accent === 'cyan'
      ? 'bg-cyan-400'
      : accent === 'rose'
        ? 'bg-rose-500'
        : accent === 'amber'
          ? 'bg-amber-400'
          : 'bg-limefront';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onChange(!checked);
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-white/15 transition-colors duration-150 ${
        checked ? activeBg : 'bg-slate-700/90'
      } ${disabled ? 'opacity-75 cursor-not-allowed' : ''}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-slate-950 shadow transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}
