import { RefreshCw, X } from 'lucide-react';

interface Props {
  onReload: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({ onReload, onDismiss }: Props) {
  return (
    <div className="fixed inset-x-0 bottom-4 z-[85] flex justify-center pointer-events-none px-3">
      <div className="pointer-events-auto hud-glass-bright border border-limefront/50 rounded-full pl-3.5 pr-2 py-1.5 shadow-hud flex items-center gap-2.5 animate-pop-in bg-slate-950/85">
        <RefreshCw className="w-3.5 h-3.5 text-limefront shrink-0" aria-hidden="true" />
        <span className="text-xs font-display font-bold text-white whitespace-nowrap">
          Nueva versión
        </span>
        <button
          type="button"
          onClick={onReload}
          className="rounded-full bg-limefront text-slate-950 px-3 py-1 text-xs font-display font-bold hover:brightness-110 active:scale-95 transition"
        >
          Actualizar
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-full p-1 text-slate-400 hover:text-white hover:bg-white/10 transition"
          aria-label="Cerrar aviso"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
