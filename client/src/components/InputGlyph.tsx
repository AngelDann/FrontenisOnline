import type { ControlScheme } from '@frontenis/shared';

export type GlyphAction =
  | 'move'
  | 'sprint'
  | 'jump'
  | 'dive'
  | 'backhand'
  | 'forehand'
  | 'lob'
  | 'effect'
  | 'aim'
  | 'camera'
  | 'freelook'
  | 'lookBack'
  | 'centerCam'
  | 'toggleCam'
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

interface ActionGlyphProps {
  action: GlyphAction;
  scheme: ControlScheme;
  size?: 'xs' | 'sm' | 'md';
  compact?: boolean;
}

export function ActionGlyph({ action, scheme, size = 'sm', compact = false }: ActionGlyphProps) {
  const mouseSize = size === 'xs' ? 'sm' : size === 'md' ? 'lg' : 'md';

  switch (action) {
    case 'move':
      if (scheme === 'gamepad') {
        return (
          <span className="inline-flex items-center gap-1">
            <PadGlyph label="LS" shape="stick" accent="lime" size={size} />
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-0.5">
          {compact ? (
            <KeyCap label="WASD" size={size} wide />
          ) : (
            <>
              <KeyCap label="W" size={size} />
              <KeyCap label="A" size={size} />
              <KeyCap label="S" size={size} />
              <KeyCap label="D" size={size} />
            </>
          )}
        </span>
      );

    case 'sprint':
      return scheme === 'gamepad' ? (
        <PadGlyph label="LB" accent="cyan" size={size} />
      ) : (
        <KeyCap label="SHIFT" accent="cyan" size={size} wide />
      );

    case 'jump':
      return scheme === 'gamepad' ? (
        <PadGlyph label="Y" shape="circle" accent="amber" size={size} />
      ) : (
        <KeyCap label="ESPACIO" accent="amber" size={size} wide />
      );

    case 'dive':
      return scheme === 'gamepad' ? (
        <span className="inline-flex items-center gap-0.5">
          <PadGlyph label="RB" accent="cyan" size={size} />
          <span className="text-[10px] font-bold text-slate-400">+</span>
          <PadGlyph label="Y" shape="circle" accent="rose" size={size} />
        </span>
      ) : (
        <KeyCap label="C" accent="rose" size={size} />
      );

    case 'backhand':
      if (scheme === 'gamepad') {
        return <PadGlyph label="LT" accent="cyan" size={size} />;
      }
      if (scheme === 'keyboard-only') {
        return <KeyCap label="J" accent="cyan" size={size} />;
      }
      return <MouseGlyph highlight="left" size={mouseSize} />;

    case 'forehand':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RT" accent="lime" size={size} />;
      }
      if (scheme === 'keyboard-only') {
        return <KeyCap label="K" accent="lime" size={size} />;
      }
      return <MouseGlyph highlight="right" size={mouseSize} />;

    case 'lob':
      if (scheme === 'gamepad') {
        return <PadGlyph label="B" shape="circle" accent="amber" size={size} />;
      }
      return <KeyCap label="U" accent="amber" size={size} />;

    case 'effect':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RB" accent="cyan" size={size} />;
      }
      if (scheme === 'keyboard-only') {
        return <KeyCap label="L" accent="cyan" size={size} />;
      }
      return <KeyCap label="G" accent="cyan" size={size} />;

    case 'aim':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RS" shape="stick" accent="neutral" size={size} />;
      }
      if (scheme === 'keyboard-only') {
        return <KeyCap label="WASD" size={size} wide />;
      }
      return <MouseGlyph highlight="move" size={mouseSize} />;

    case 'camera':
      if (scheme === 'gamepad') {
        return <PadGlyph label="RS" shape="stick" size={size} />;
      }
      return (
        <span className="inline-flex items-center gap-0.5">
          <KeyCap label="Q" size={size} />
          <KeyCap label="E" size={size} />
        </span>
      );

    case 'freelook':
      return scheme === 'gamepad' ? (
        <PadGlyph label="RS" shape="stick" size={size} />
      ) : (
        <KeyCap label="F" size={size} />
      );

    case 'lookBack':
      return scheme === 'gamepad' ? (
        <PadGlyph label="L3" shape="stick" accent="amber" size={size} />
      ) : (
        <KeyCap label="R" accent="amber" size={size} />
      );

    case 'centerCam':
      return scheme === 'gamepad' ? (
        <PadGlyph label="R3" shape="stick" size={size} />
      ) : (
        <KeyCap label="Y" size={size} />
      );

    case 'toggleCam':
      return scheme === 'gamepad' ? (
        <PadGlyph label="VIEW" size={size} />
      ) : (
        <KeyCap label="V" size={size} />
      );

    case 'pause':
      return scheme === 'gamepad' ? (
        <PadGlyph label="MENU" size={size} />
      ) : (
        <KeyCap label="ESC" size={size} />
      );

    case 'help':
      return <KeyCap label="H" size={size} />;
  }
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'lime' | 'cyan' | 'rose';
  ariaLabel: string;
}

export function ToggleSwitch({
  checked,
  onChange,
  accent = 'lime',
  ariaLabel,
}: ToggleSwitchProps) {
  const activeBg =
    accent === 'cyan'
      ? 'bg-cyan-400'
      : accent === 'rose'
        ? 'bg-rose-500'
        : 'bg-limefront';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-white/15 transition-colors duration-150 ${
        checked ? activeBg : 'bg-slate-700/90'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-slate-950 shadow transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}
