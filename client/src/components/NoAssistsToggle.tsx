import { EyeOff } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';

interface NoAssistsToggleProps {
  value: boolean;
  onChange: (value: boolean) => void;
  className?: string;
}

/**
 * Opción "Modo experto": oculta las ayudas visuales (mira de dirección, ángulo de bote,
 * medidores de fuerza, zona de saque, consejos de lado/golpe fallido, brújula y atajos).
 */
export function NoAssistsToggle({ value, onChange, className = '' }: NoAssistsToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => {
        soundEngine.playUiClick();
        onChange(!value);
      }}
      title="Oculta la mira, el ángulo de golpe, el medidor de fuerza y los consejos en pantalla"
      className={`w-full py-2.5 px-3 rounded-xl border flex items-center justify-between gap-3 text-left transition ${
        value
          ? 'border-rose-300 bg-rose-500/15 text-white'
          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
      } ${className}`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <EyeOff className={`w-4 h-4 shrink-0 ${value ? 'text-rose-300' : 'text-slate-400'}`} />
        <span className="flex flex-col leading-tight min-w-0">
          <span className="text-xs font-bold">Modo experto · sin ayudas</span>
          <span className="text-[10px] text-slate-400">
            Sin mira, ángulo, medidor de fuerza ni consejos
          </span>
        </span>
      </span>
      <span
        className={`relative w-9 h-5 rounded-full shrink-0 transition ${
          value ? 'bg-rose-400' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
            value ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}
