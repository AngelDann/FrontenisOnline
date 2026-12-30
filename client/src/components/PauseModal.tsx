import type { CameraMode, ControlScheme } from '@frontenis/shared';
import {
  BookOpen,
  Eye,
  HelpCircle,
  ListMusic,
  LogOut,
  Music,
  Play,
  Settings,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ControlBindings } from '../lib/controls';
import { soundEngine } from '../lib/soundEngine';
import { ActionGlyph } from './InputGlyph';

interface PauseModalProps {
  cameraMode: CameraMode;
  controlScheme: ControlScheme;
  controlBindings?: ControlBindings;
  musicEnabled: boolean;
  muted: boolean;
  currentTrackTitle: string;
  currentTrackArtist: string;
  onResume: () => void;
  onToggleCamera: () => void;
  onToggleMusic: () => void;
  onToggleMute: () => void;
  onOpenControls: () => void;
  onOpenSettings: () => void;
  onOpenSoundtrack: () => void;
  onOpenRules: () => void;
  onExit: () => void;
}

export function PauseModal({
  cameraMode,
  controlScheme,
  controlBindings,
  musicEnabled,
  muted,
  currentTrackTitle,
  currentTrackArtist,
  onResume,
  onToggleCamera,
  onToggleMusic,
  onToggleMute,
  onOpenControls,
  onOpenSettings,
  onOpenSoundtrack,
  onOpenRules,
  onExit,
}: PauseModalProps) {
  const act = (fn: () => void) => () => {
    soundEngine.playUiClick();
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={act(onResume)}
    >
      <div
        className="w-full max-w-xs max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold tracking-tight text-white uppercase">
            Pausa
          </h2>
          <ActionGlyph action="pause" scheme={controlScheme} bindings={controlBindings} size="xs" />
        </div>

        {/* Accesos rápidos solo icono */}
        <div className="grid grid-cols-4 gap-1.5 mb-4">
          <button
            type="button"
            onClick={act(onToggleMusic)}
            title={musicEnabled && !muted ? 'Música activa' : 'Música apagada'}
            aria-label="Música"
            className={`h-11 rounded-xl border flex items-center justify-center transition ${
              musicEnabled && !muted
                ? 'bg-limefront/15 border-limefront/50 text-limefront'
                : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Music className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={act(onToggleMute)}
            title={muted ? 'Activar sonido' : 'Silenciar'}
            aria-label="Sonido"
            className={`h-11 rounded-xl border flex items-center justify-center transition ${
              !muted
                ? 'bg-cyan-400/15 border-cyan-400/45 text-cyan-200'
                : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={act(onToggleCamera)}
            title={cameraMode === 'first-person' ? 'Vista 1P' : 'Vista 3P'}
            aria-label="Cambiar cámara"
            className={`h-11 rounded-xl border flex items-center justify-center gap-1 text-xs font-bold transition ${
              cameraMode === 'first-person'
                ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200'
                : 'bg-slate-900/70 border-white/10 text-slate-200 hover:border-white/30'
            }`}
          >
            {cameraMode === 'first-person' ? (
              <Eye className="w-4 h-4" />
            ) : (
              <Video className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={act(onOpenControls)}
            title="Mapa de controles"
            aria-label="Controles"
            className="h-11 rounded-xl border bg-slate-900/70 border-white/10 text-slate-200 hover:border-white/30 flex items-center justify-center transition"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* Acciones principales */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={act(onResume)}
            className="w-full py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition"
          >
            <Play className="w-4 h-4 fill-current" />
            Reanudar
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={act(onOpenSettings)}
              className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <Settings className="w-4 h-4 text-slate-300" />
              Ajustes
            </button>
            <button
              type="button"
              onClick={act(onOpenRules)}
              className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <BookOpen className="w-4 h-4 text-cyan-300" />
              Reglas
            </button>
          </div>

          <button
            type="button"
            onClick={act(onOpenSoundtrack)}
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-left flex items-center gap-2.5 transition"
          >
            <ListMusic className="w-4 h-4 text-limefront shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-white truncate">
                {currentTrackTitle}
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                {currentTrackArtist} · Banda sonora y créditos
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={act(onExit)}
            className="w-full py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 font-semibold text-xs flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4" />
            Salir al menú
          </button>
        </div>
      </div>
    </div>
  );
}
