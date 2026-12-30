import type { PlayerProfile } from '@frontenis/shared';
import {
  BookOpen,
  Bot,
  Gamepad2,
  GraduationCap,
  Music,
  Settings,
  UserPen,
  Users,
  VolumeX,
} from 'lucide-react';
import { AvatarBadge } from './AvatarBadge';
import { soundEngine } from '../lib/soundEngine';

interface MainMenuProps {
  profile: PlayerProfile;
  serverOnline: boolean;
  pingMs: number | null;
  musicEnabled: boolean;
  muted: boolean;
  gamepadConnected: boolean;
  gamepadName: string | null;
  onToggleMusic: () => void;
  onSolo: () => void;
  onMultiplayer: () => void;
  onTutorial: () => void;
  onRules: () => void;
  onSettings: () => void;
  onEditProfile: () => void;
}

export function MainMenu({
  profile,
  serverOnline,
  pingMs,
  musicEnabled,
  muted,
  gamepadConnected,
  gamepadName,
  onToggleMusic,
  onSolo,
  onMultiplayer,
  onTutorial,
  onRules,
  onSettings,
  onEditProfile,
}: MainMenuProps) {
  const click = (fn: () => void) => () => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    fn();
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
      {/* Barra superior */}
      <div className="flex items-start justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-limefront flex items-center justify-center shadow-lg">
            <svg viewBox="0 0 32 32" className="w-7 h-7">
              <circle cx="16" cy="16" r="11" fill="#0f172a" />
              <path
                d="M8 10 C15 12, 17 20, 24 22"
                stroke="#d9ff3f"
                strokeWidth="2.8"
                fill="none"
                strokeLinecap="round"
              />
              <path
                d="M24 10 C17 12, 15 20, 8 22"
                stroke="#d9ff3f"
                strokeWidth="2.8"
                fill="none"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-white italic leading-none">
              FRONTENIS <span className="text-limefront">ONLINE</span>
            </h1>
            <p className="text-xs text-slate-200/85 mt-1 font-medium">
              Cancha Oficial 30 m · FIPV · Solos &amp; Dúos · PC 3D
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Indicador de mando conectado */}
          {gamepadConnected && (
            <div
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full hud-glass border border-emerald-400/45 text-xs font-semibold text-emerald-300"
              title={gamepadName ?? 'Mando conectado'}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Mando listo</span>
            </div>
          )}

          {/* Botón rápido de música */}
          <button
            type="button"
            onClick={click(onToggleMusic)}
            className={`w-10 h-10 rounded-full hud-glass flex items-center justify-center transition ${
              musicEnabled && !muted
                ? 'text-limefront border-limefront/40 hover:border-limefront'
                : 'text-slate-400 hover:text-white'
            }`}
            title={musicEnabled && !muted ? 'Apagar música' : 'Activar música'}
            aria-label={musicEnabled && !muted ? 'Apagar música' : 'Activar música'}
          >
            {musicEnabled && !muted ? (
              <Music className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          {/* Estado de servidor */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-full hud-glass text-xs font-semibold">
            <span
              className={`w-2 h-2 rounded-full ${
                serverOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span className="text-slate-200">
              {serverOnline
                ? `WSS · ${pingMs !== null ? `${pingMs} MS` : 'OK'}`
                : 'Modo local'}
            </span>
          </div>

          {/* Cuenta temporal */}
          <button
            type="button"
            onClick={click(onEditProfile)}
            className="flex items-center gap-2.5 pl-2 pr-3.5 py-1.5 rounded-full hud-glass hover:border-limefront/60 transition"
          >
            <AvatarBadge avatarId={profile.avatarId} size="sm" />
            <div className="text-left hidden sm:block">
              <div className="text-xs font-bold text-white leading-tight">{profile.nickname}</div>
              <div className="text-[10px] text-slate-300 leading-tight">Cuenta temporal</div>
            </div>
            <UserPen className="w-3.5 h-3.5 text-slate-300 ml-0.5" />
          </button>
        </div>
      </div>

      {/* Centro-izquierda: Tarjetas de acción */}
      <div className="max-w-xl my-auto pointer-events-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/60 border border-limefront/35 text-limefront text-[11px] font-bold uppercase tracking-wider mb-3">
          Olímpico · Preolímpico · 1 vs 1 y 2 vs 2
        </div>
        <h2 className="font-display text-4xl md:text-5xl font-bold text-white leading-[1.06] drop-shadow-lg">
          Juega frontenis 3D al instante en tu PC.
        </h2>
        <p className="text-sm md:text-base text-slate-100/85 mt-3 max-w-md drop-shadow">
          Entra con cuenta temporal sin registro, reta a un amigo en línea o entrena contra la IA.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
          <button
            type="button"
            onClick={click(onSolo)}
            className="group p-4 rounded-2xl bg-limefront text-slate-950 text-left shadow-hud hover:brightness-105 hover:-translate-y-0.5 transition flex items-start gap-3 animate-pulse-lime"
          >
            <div className="p-2.5 rounded-xl bg-slate-950/15 shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-bold text-base">Jugar vs COM</div>
              <div className="text-xs font-medium text-slate-800 mt-0.5">
                Solos (1v1) o Dúos (2v2) con IA
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={click(onMultiplayer)}
            className="group p-4 rounded-2xl hud-glass-bright text-white text-left shadow-hud hover:-translate-y-0.5 transition flex items-start gap-3"
          >
            <div className="p-2.5 rounded-xl bg-cyan-400/20 text-cyan-300 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-bold text-base">Multijugador Online</div>
              <div className="text-xs text-slate-300 mt-0.5">
                Salas 1v1 / 2v2 con código
              </div>
            </div>
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5 mt-3">
          <button
            type="button"
            onClick={click(onTutorial)}
            className="px-4 py-2.5 rounded-xl hud-glass hover:border-limefront/50 text-white text-xs font-semibold flex items-center gap-2 transition"
          >
            <GraduationCap className="w-4 h-4 text-limefront" />
            Tutorial interactivo
          </button>
          <button
            type="button"
            onClick={click(onRules)}
            className="px-4 py-2.5 rounded-xl hud-glass hover:border-cyan-400/50 text-white text-xs font-semibold flex items-center gap-2 transition"
          >
            <BookOpen className="w-4 h-4 text-cyan-300" />
            Reglas FIPV 30 m
          </button>
          <button
            type="button"
            onClick={click(onSettings)}
            className="px-4 py-2.5 rounded-xl hud-glass hover:border-white/40 text-white text-xs font-semibold flex items-center gap-2 transition"
          >
            <Settings className="w-4 h-4 text-slate-300" />
            Controles PC
          </button>
        </div>
      </div>

      {/* Pie discreto */}
      <div className="flex items-center justify-between text-[11px] text-white/70 pointer-events-none">
        <span>Sin base de datos · sesiones temporales rápidas</span>
        <span>Three.js · React · Socket.IO</span>
      </div>
    </div>
  );
}
