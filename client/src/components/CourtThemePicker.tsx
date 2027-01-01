import { Crosshair, Flame, Headphones, Skull, Trees } from 'lucide-react';
import { COURT_THEME_INFO } from '../lib/courtThemes';
import type { CourtTheme } from '../lib/storage';

interface CourtThemePickerProps {
  value: CourtTheme;
  onChange: (theme: CourtTheme) => void;
  disabled?: boolean;
  showLabel?: boolean;
}

const THEME_ICON = {
  clasica: Trees,
  pelotari: Flame,
  alba: Skull,
  kai: Headphones,
  bruno: Crosshair,
} as const;

/** Selector de cancha temática: 5 tarjetas con previsualización de color + icono. */
export function CourtThemePicker({
  value,
  onChange,
  disabled = false,
  showLabel = true,
}: CourtThemePickerProps) {
  const active = COURT_THEME_INFO.find((t) => t.id === value) ?? COURT_THEME_INFO[0];
  return (
    <div className={disabled ? 'opacity-55' : ''}>
      <div className="grid grid-cols-5 gap-2 mt-1.5">
        {COURT_THEME_INFO.map((t) => {
          const Icon = THEME_ICON[t.id];
          const selected = t.id === value;
          return (
            <button
              key={t.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (!disabled) onChange(t.id);
              }}
              title={
                disabled
                  ? `${t.label} · Bloqueado durante la partida`
                  : `${t.label} · ${t.style}`
              }
              aria-pressed={selected}
              className={`rounded-xl border p-1 flex flex-col items-center gap-1 transition ${
                disabled ? 'cursor-not-allowed' : ''
              } ${
                selected
                  ? 'bg-white/10 text-white'
                  : 'border-white/10 bg-slate-900/60 text-slate-300'
              } ${!disabled && !selected ? 'hover:border-white/25' : ''}`}
              style={selected ? { borderColor: t.accent, boxShadow: `0 0 0 1px ${t.accent}55` } : undefined}
            >
              <span
                className="w-full h-9 rounded-lg flex items-center justify-center"
                style={{ background: t.gradient }}
              >
                <Icon className="w-4 h-4 drop-shadow" style={{ color: t.accent }} />
              </span>
              <span className="text-[11px] font-bold leading-none pb-0.5">{t.label}</span>
            </button>
          );
        })}
      </div>
      {showLabel && (
        <p className="mt-1.5 text-[11px] text-slate-400">
          Cancha de <span className="font-bold text-slate-200">{active.label}</span> · {active.style}
        </p>
      )}
    </div>
  );
}
