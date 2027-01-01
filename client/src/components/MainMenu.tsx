import {
  getCharacterDef,
  getRacketDef,
  type AuthUser,
  type LeaderboardEntry,
  type PlayTier,
  type PlayerProfile,
} from '@frontenis/shared';
import {
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Globe,
  GraduationCap,
  Lightbulb,
  ListMusic,
  Lock,
  LogIn,
  Music,
  Pause,
  Play,
  Radio,
  Settings,
  SkipBack,
  SkipForward,
  Sparkles,
  Target,
  Trophy,
  UserCheck,
  UserPen,
  VolumeX,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { GAME_TIPS, TIP_CATEGORY_META, getInitialTipIndex } from '../lib/gameTips';
import { getLightingPresetInfo } from '../lib/lightingPresets';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme, LightingPreset } from '../lib/storage';
import { AvatarBadge } from './AvatarBadge';
import { ToggleSwitch } from './InputGlyph';
import type { LoadoutTab } from './LoadoutScreen';
import { PlayTierPicker } from './PlayTierPicker';
import { RankBadge } from './RankBadge';
import type { MusicPlaybackSnapshot } from './SoundtrackModal';

interface MainMenuProps {
  profile: PlayerProfile;
  authUser: AuthUser | null;
  myRanking: LeaderboardEntry | null;
  courtTheme: CourtTheme;
  playTier: PlayTier;
  onChangePlayTier: (tier: PlayTier) => void;
  onOpenTierInfo: () => void;
  positioningAssist: boolean;
  onTogglePositioningAssist: (enabled: boolean) => void;
  onOpenAntennaInfo: () => void;
  serverOnline: boolean;
  pingMs: number | null;
  lightingPreset: LightingPreset;
  musicEnabled: boolean;
  muted: boolean;
  playback: MusicPlaybackSnapshot;
  gamepadConnected: boolean;
  gamepadName: string | null;
  onCycleLighting: () => void;
  onToggleMusic: () => void;
  onTogglePlayMusic: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onOpenSoundtrack: (tab?: 'tracks' | 'credits') => void;
  onOpenLoadout: (tab?: LoadoutTab) => void;
  onSolo: () => void;
  onMultiplayer: () => void;
  onPractice: () => void;
  onTutorial: () => void;
  onRules: () => void;
  onTips: () => void;
  onSettings: () => void;
  onLeaderboard: () => void;
  onEditProfile: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

export function MainMenu({
  profile,
  authUser,
  myRanking,
  courtTheme,
  playTier,
  onChangePlayTier,
  onOpenTierInfo,
  positioningAssist,
  onTogglePositioningAssist,
  onOpenAntennaInfo,
  serverOnline,
  pingMs,
  lightingPreset,
  musicEnabled,
  muted,
  playback,
  gamepadConnected,
  gamepadName,
  onCycleLighting,
  onToggleMusic,
  onTogglePlayMusic,
  onPrevTrack,
  onNextTrack,
  onOpenSoundtrack,
  onOpenLoadout,
  onSolo,
  onMultiplayer,
  onPractice,
  onTutorial,
  onRules,
  onTips,
  onSettings,
  onLeaderboard,
  onEditProfile,
  onOpenAuth,
}: MainMenuProps) {
  const click = (fn: () => void) => () => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    fn();
  };

  const isAudiblyPlaying = playback.isPlaying && musicEnabled && !muted;
  const activeChar = getCharacterDef(profile.characterId);
  const activeRacket = getRacketDef(profile.racketId);
  const activeCourt = getCourtThemeInfo(courtTheme);
  const lightingMeta = getLightingPresetInfo(lightingPreset);
  const LightingIcon = lightingMeta.icon;

  const [tipIndex, setTipIndex] = useState(() => getInitialTipIndex());
  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % GAME_TIPS.length);
    }, 7500);
    return () => window.clearInterval(id);
  }, []);
  const activeTip = GAME_TIPS[tipIndex % GAME_TIPS.length];
  const tipMeta = TIP_CATEGORY_META[activeTip.category];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between gap-3 [@media(max-height:520px)]:gap-1.5 p-3.5 sm:p-5 md:p-9 [@media(max-height:520px)]:p-2.5 safe-area-inset overflow-y-auto scroll-thin pointer-events-none">
      {/* Barra superior compacta orientada a iconos */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 pointer-events-auto shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-2xl [@media(max-height:520px)]:rounded-xl bg-limefront flex items-center justify-center shadow-lg shrink-0">
            <svg viewBox="0 0 32 32" className="w-5 h-5 sm:w-6 sm:h-6 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" aria-hidden="true">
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
          <h1 className="font-display text-lg sm:text-2xl md:text-3xl [@media(max-height:520px)]:text-lg font-bold tracking-tight text-white italic leading-none drop-shadow whitespace-nowrap">
            FRONTENIS <span className="text-limefront">ONLINE</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 [@media(max-height:520px)]:gap-1.5 min-w-0">
          {/* Mando conectado (solo icono + tooltip) */}
          {gamepadConnected && (
            <div
              className="w-8 h-8 sm:w-9 sm:h-9 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-full hud-glass border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0"
              title={gamepadName ?? 'Mando conectado'}
            >
              <Gamepad2 className="w-4 h-4" />
            </div>
          )}

          {/* Estado de red compacto */}
          <div
            className="hidden sm:flex items-center gap-1.5 h-9 [@media(max-height:520px)]:h-8 px-3 [@media(max-height:520px)]:px-2 rounded-full hud-glass text-xs font-mono font-bold text-slate-200 shrink-0"
            title={serverOnline ? 'Servidor en línea' : 'Modo local'}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                serverOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span>{serverOnline ? `${pingMs ?? '--'}ms` : 'Local'}</span>
          </div>

          {/* Cambio rápido de ambiente del mapa (Mañana / Tarde / Noche / Lluvia / Nieve) */}
          <button
            type="button"
            onClick={click(onCycleLighting)}
            className={`h-9 [@media(max-height:520px)]:h-8 px-3 [@media(max-height:520px)]:px-2 rounded-full hud-glass flex items-center gap-1.5 text-xs font-bold transition shrink-0 ${lightingMeta.pillTone}`}
            title={`Ambiente: ${lightingMeta.label} (clic para cambiar)`}
            aria-label={`Cambiar ambiente del mapa, actual ${lightingMeta.label}`}
          >
            <LightingIcon className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline [@media(max-height:520px)]:hidden text-white">{lightingMeta.label}</span>
          </button>

          {/* Toggle rápido de música */}
          <button
            type="button"
            onClick={click(onToggleMusic)}
            className={`w-9 h-9 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-full hud-glass flex items-center justify-center transition shrink-0 ${
              musicEnabled && !muted
                ? 'text-limefront border-limefront/45 hover:border-limefront'
                : 'text-slate-400 hover:text-white'
            }`}
            title={musicEnabled && !muted ? 'Silenciar música' : 'Activar música'}
            aria-label="Música"
          >
            {musicEnabled && !muted ? (
              <Music className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          {/* Botón rápido de inicio de sesión cuando juega como invitado */}
          {!authUser && (
            <button
              type="button"
              onClick={click(() => onOpenAuth('login'))}
              className="h-9 px-3 rounded-full hud-glass border border-limefront/45 hover:border-limefront text-limefront flex items-center gap-1.5 text-xs font-bold transition"
              title="Iniciar sesión o crear cuenta"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Entrar</span>
            </button>
          )}

          {/* Botón rápido de rango / leaderboard (único acceso, sin duplicar tarjeta abajo) */}
          <button
            type="button"
            onClick={click(onLeaderboard)}
            className="flex items-center gap-1.5 h-9 [@media(max-height:520px)]:h-8 px-2.5 [@media(max-height:520px)]:px-2 rounded-full hud-glass hover:border-amber-400/60 transition shrink-0"
            title="Abrir Leaderboard"
            aria-label="Abrir Leaderboard"
          >
            <Trophy className="w-4 h-4 text-amber-300 shrink-0 sm:hidden [@media(max-height:520px)]:block" />
            <span className="hidden sm:inline-flex [@media(max-height:520px)]:hidden items-center gap-1.5">
              <RankBadge points={myRanking?.points ?? 0} showPoints size="xs" />
              {myRanking?.position && (
                <span className="text-[11px] font-mono font-bold text-limefront">
                  #{myRanking.position}
                </span>
              )}
            </span>
          </button>

          {/* Perfil y stats compacto */}
          <button
            type="button"
            onClick={click(onEditProfile)}
            className="flex items-center gap-2 [@media(max-height:520px)]:gap-1.5 pl-1.5 pr-3 [@media(max-height:520px)]:pr-2 py-1 rounded-full hud-glass hover:border-limefront/60 transition shrink-0"
            title={
              authUser
                ? `Ver perfil y stats · ${authUser.username} · ${activeChar.name} + ${activeRacket.name}`
                : `Ver perfil y stats (Invitado) · ${activeChar.name} + ${activeRacket.name}`
            }
          >
            <AvatarBadge avatarId={profile.avatarId} size="sm" />
            <span className="hidden sm:flex [@media(max-height:520px)]:hidden flex-col items-start leading-none">
              <span className="text-xs font-bold text-white max-w-[115px] truncate flex items-center gap-1">
                <span className="truncate">{profile.nickname}</span>
                {authUser ? (
                  <UserCheck className="w-3 h-3 text-limefront shrink-0" />
                ) : (
                  <span className="text-[9px] font-semibold uppercase px-1 py-0.2 rounded bg-white/10 text-slate-300 shrink-0">
                    Invitado
                  </span>
                )}
              </span>
              <span className="text-[10px] font-semibold text-slate-300 flex items-center gap-1 mt-0.5">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeChar.accentColor }}
                />
                {activeChar.name}
                <span className="text-slate-500">·</span>
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeRacket.visual.accentCss }}
                />
                {activeRacket.name}
              </span>
            </span>
            <UserPen className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Centro-izquierda: Menú de juego limpio (la cancha 3D respira al fondo) */}
      <div className="w-full max-w-sm [@media(max-height:520px)]:max-w-[300px] my-auto pointer-events-auto space-y-2.5 sm:space-y-3 [@media(max-height:520px)]:space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2 px-3 py-2 [@media(max-height:520px)]:px-2.5 [@media(max-height:520px)]:py-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Modo
          </span>
          <PlayTierPicker
            value={playTier}
            onChange={onChangePlayTier}
            onOpenInfo={onOpenTierInfo}
            compact
          />
        </div>

        {/* Banner compacto de Antena de Ayuda (clic explica, switch activa/apaga al instante) */}
        <div
          className={`flex items-center justify-between gap-2.5 px-3 py-2 [@media(max-height:520px)]:px-2.5 [@media(max-height:520px)]:py-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass border transition ${
            playTier === 'competitive'
              ? 'border-amber-400/35'
              : positioningAssist
                ? 'border-limefront/45 shadow-[0_0_18px_rgba(217,255,63,0.12)]'
                : 'border-white/15'
          }`}
        >
          <button
            type="button"
            onClick={click(onOpenAntennaInfo)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
            title="¿Cómo funciona la Antena de ayuda?"
          >
            <span
              className={`w-8 h-8 [@media(max-height:520px)]:w-7 [@media(max-height:520px)]:h-7 rounded-xl flex items-center justify-center shrink-0 border transition ${
                playTier === 'competitive'
                  ? 'bg-amber-400/15 border-amber-300/40 text-amber-300'
                  : positioningAssist
                    ? 'bg-limefront/18 border-limefront/50 text-limefront'
                    : 'bg-white/8 border-white/15 text-slate-400'
              }`}
            >
              {playTier === 'competitive' ? (
                <Lock className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
              ) : (
                <Radio className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
              )}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs [@media(max-height:520px)]:text-[11px] font-extrabold text-white group-hover:text-limefront truncate transition">
                  Antena de ayuda
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[8.5px] font-extrabold uppercase tracking-wider shrink-0 ${
                    playTier === 'competitive'
                      ? 'bg-amber-400/20 text-amber-200'
                      : positioningAssist
                        ? 'bg-limefront/20 text-limefront'
                        : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {playTier === 'competitive'
                    ? 'Solo Casual'
                    : positioningAssist
                      ? 'Activa'
                      : 'Apagada'}
                </span>
              </div>
              <p className="text-[10.5px] [@media(max-height:520px)]:hidden text-slate-300 truncate mt-0.5">
                {playTier === 'competitive'
                  ? 'Desactivada en Competitivo · Ver detalles'
                  : 'Guía suave hacia el bote · Toca para ver cómo funciona'}
              </p>
            </div>
          </button>

          <ToggleSwitch
            checked={playTier !== 'competitive' && positioningAssist}
            disabled={playTier === 'competitive'}
            accent={playTier === 'competitive' ? 'amber' : 'lime'}
            ariaLabel={
              playTier === 'competitive'
                ? 'Antena de ayuda bloqueada en Competitivo'
                : 'Activar o desactivar Antena de ayuda'
            }
            onChange={(next) => {
              soundEngine.unlock();
              soundEngine.playUiClick();
              onTogglePositioningAssist(next);
            }}
          />
        </div>
        <button
          type="button"
          data-pad-autofocus="true"
          onClick={click(onSolo)}
          className="group w-full p-3.5 sm:p-4 [@media(max-height:520px)]:p-2.5 rounded-2xl [@media(max-height:520px)]:rounded-xl bg-limefront text-slate-950 text-left shadow-hud hover:brightness-105 hover:-translate-y-0.5 active:scale-[0.99] transition flex items-center justify-between gap-3 animate-pulse-lime"
        >
          <div className="flex items-center gap-3.5 [@media(max-height:520px)]:gap-2.5">
            <div className="w-12 h-12 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl [@media(max-height:520px)]:rounded-lg bg-slate-950/15 flex items-center justify-center shrink-0">
              <Bot className="w-6 h-6 [@media(max-height:520px)]:w-5 [@media(max-height:520px)]:h-5" />
            </div>
            <div>
              <div className="font-display font-extrabold text-xl [@media(max-height:520px)]:text-base tracking-tight leading-none">
                VS COM
              </div>
              <div className="flex items-center gap-1.5 mt-1.5 [@media(max-height:520px)]:mt-1">
                <span className="px-1.5 py-0.5 rounded bg-slate-950/15 text-[10px] [@media(max-height:520px)]:text-[9px] font-extrabold uppercase">
                  1v1
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-950/15 text-[10px] [@media(max-height:520px)]:text-[9px] font-extrabold uppercase">
                  2v2
                </span>
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 opacity-70 group-hover:translate-x-0.5 transition" />
        </button>

        <button
          type="button"
          onClick={click(onMultiplayer)}
          className="group w-full p-3.5 sm:p-4 [@media(max-height:520px)]:p-2.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass-bright text-white text-left shadow-hud hover:-translate-y-0.5 active:scale-[0.99] transition flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3.5 [@media(max-height:520px)]:gap-2.5">
            <div className="w-12 h-12 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl [@media(max-height:520px)]:rounded-lg bg-cyan-400/20 text-cyan-300 flex items-center justify-center shrink-0">
              <Globe className="w-6 h-6 [@media(max-height:520px)]:w-5 [@media(max-height:520px)]:h-5" />
            </div>
            <div>
              <div className="font-display font-extrabold text-xl [@media(max-height:520px)]:text-base tracking-tight leading-none flex items-center gap-2">
                ONLINE
                <span
                  className={`w-2 h-2 rounded-full ${
                    serverOnline ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              </div>
              <div className="flex items-center gap-1.5 mt-1.5 [@media(max-height:520px)]:mt-1">
                <span className="px-1.5 py-0.5 rounded bg-cyan-400/15 text-cyan-200 text-[10px] [@media(max-height:520px)]:text-[9px] font-bold uppercase">
                  Salas
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px] [@media(max-height:520px)]:text-[9px] font-bold uppercase">
                  Rápida
                </span>
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-cyan-300 opacity-75 group-hover:translate-x-0.5 transition" />
        </button>

        <button
          type="button"
          onClick={click(() => onOpenLoadout('character'))}
          className="group w-full p-3.5 [@media(max-height:520px)]:p-2.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass hover:border-limefront/55 text-white text-left shadow-hud hover:-translate-y-0.5 transition flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 [@media(max-height:520px)]:gap-2.5 min-w-0">
            <div className="w-11 h-11 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl [@media(max-height:520px)]:rounded-lg bg-limefront/15 border border-limefront/35 text-limefront flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base [@media(max-height:520px)]:text-sm tracking-tight leading-none flex items-center gap-2">
                EQUIPAMIENTO
                {playTier === 'competitive' && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[9px] font-extrabold uppercase tracking-wider">
                    Cosmético
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1.5 [@media(max-height:520px)]:mt-1 text-[11px] [@media(max-height:520px)]:text-[10px] font-semibold text-slate-300 truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeChar.accentColor }}
                />
                <span>{activeChar.name}</span>
                <span className="text-slate-500">·</span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeRacket.visual.accentCss }}
                />
                <span>{activeRacket.name}</span>
                <span className="text-slate-500">·</span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeCourt.accent }}
                />
                <span className="truncate">{activeCourt.label}</span>
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-limefront opacity-75 group-hover:translate-x-0.5 transition shrink-0" />
        </button>

        {/* Barra secundaria icon-first */}
        <div className="grid grid-cols-4 gap-2 [@media(max-height:520px)]:gap-1.5 pt-1 [@media(max-height:520px)]:pt-0.5">
          <button
            type="button"
            onClick={click(onPractice)}
            className="py-3 [@media(max-height:520px)]:py-2 px-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass hover:border-amber-400/55 text-white flex flex-col items-center justify-center gap-1.5 [@media(max-height:520px)]:gap-1 transition hover:-translate-y-0.5"
          >
            <Target className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 text-amber-300" />
            <span className="text-[10.5px] [@media(max-height:520px)]:text-[9.5px] font-bold tracking-wide">Práctica</span>
          </button>

          <button
            type="button"
            onClick={click(onTutorial)}
            className="py-3 [@media(max-height:520px)]:py-2 px-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass hover:border-limefront/55 text-white flex flex-col items-center justify-center gap-1.5 [@media(max-height:520px)]:gap-1 transition hover:-translate-y-0.5"
          >
            <GraduationCap className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 text-limefront" />
            <span className="text-[10.5px] [@media(max-height:520px)]:text-[9.5px] font-bold tracking-wide">Tutorial</span>
          </button>

          <button
            type="button"
            onClick={click(onRules)}
            className="py-3 [@media(max-height:520px)]:py-2 px-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass hover:border-cyan-400/55 text-white flex flex-col items-center justify-center gap-1.5 [@media(max-height:520px)]:gap-1 transition hover:-translate-y-0.5"
          >
            <BookOpen className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 text-cyan-300" />
            <span className="text-[10.5px] [@media(max-height:520px)]:text-[9.5px] font-bold tracking-wide">Reglas</span>
          </button>

          <button
            type="button"
            onClick={click(onSettings)}
            className="py-3 [@media(max-height:520px)]:py-2 px-1.5 rounded-2xl [@media(max-height:520px)]:rounded-xl hud-glass hover:border-white/40 text-white flex flex-col items-center justify-center gap-1.5 [@media(max-height:520px)]:gap-1 transition hover:-translate-y-0.5"
          >
            <Settings className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 text-slate-200" />
            <span className="text-[10.5px] [@media(max-height:520px)]:text-[9.5px] font-bold tracking-wide">Ajustes</span>
          </button>
        </div>
      </div>

      {/* Fila inferior: Consejos tácticos a la izquierda + Mini reproductor a la derecha */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 pointer-events-none shrink-0">
        {/* Tarjeta compacta de Consejos rotativos (clic abre guía completa) */}
        <div className="pointer-events-auto [@media(max-height:520px)]:hidden w-full sm:w-auto sm:max-w-md rounded-2xl hud-glass border border-white/15 hover:border-amber-300/45 shadow-hud px-3 py-2 flex items-center gap-2.5 transition">
          <button
            type="button"
            onClick={click(onTips)}
            className="flex items-start gap-2.5 min-w-0 flex-1 text-left group"
            title="Abrir todos los consejos de cancha"
          >
            <span className="w-7 h-7 rounded-xl bg-amber-400/15 border border-amber-300/35 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <Lightbulb className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.2 rounded-full border text-[8.5px] font-extrabold uppercase tracking-wider shrink-0 ${tipMeta.badgeClass}`}
                >
                  {tipMeta.label}
                </span>
                <span className="font-display text-xs font-bold text-white group-hover:text-limefront truncate transition">
                  {activeTip.title}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug line-clamp-2 sm:line-clamp-1 mt-0.5">
                {activeTip.summary}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 pl-1.5 border-l border-white/10 shrink-0">
            <button
              type="button"
              onClick={click(() => setTipIndex((i) => (i - 1 + GAME_TIPS.length) % GAME_TIPS.length))}
              className="w-6 h-6 rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Consejo anterior"
              aria-label="Consejo anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={click(() => setTipIndex((i) => (i + 1) % GAME_TIPS.length))}
              className="w-6 h-6 rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Siguiente consejo"
              aria-label="Siguiente consejo"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mini reproductor compacto en esquina inferior derecha (estilo Rocket League) */}
        <div className="flex items-center justify-end pointer-events-none [@media(max-height:520px)]:fixed [@media(max-height:520px)]:bottom-2.5 [@media(max-height:520px)]:right-2.5 [@media(max-height:520px)]:z-30">
        <div
          className="pointer-events-auto inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full hud-glass shadow-hud max-w-full"
          style={{ borderColor: `${playback.track.accentColor}44` }}
        >
          <button
            type="button"
            onClick={click(() => onOpenSoundtrack('tracks'))}
            className="flex items-center gap-2 min-w-0 text-left group"
            title="Abrir banda sonora y créditos"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${isAudiblyPlaying ? 'animate-pulse' : 'opacity-40'}`}
              style={{ backgroundColor: playback.track.accentColor }}
            />
            <span className="text-xs font-bold text-white group-hover:text-limefront truncate max-w-[140px] sm:max-w-[190px] transition">
              {playback.track.title}
            </span>
          </button>

          <div className="flex items-center gap-0.5 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={click(onPrevTrack)}
              className="w-7 h-7 rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Pista anterior"
              aria-label="Pista anterior"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={click(onTogglePlayMusic)}
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              title={isAudiblyPlaying ? 'Pausar música' : 'Reproducir música'}
              aria-label={isAudiblyPlaying ? 'Pausar música' : 'Reproducir música'}
            >
              {isAudiblyPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={click(onNextTrack)}
              className="w-7 h-7 rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Siguiente pista"
              aria-label="Siguiente pista"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={click(() => onOpenSoundtrack('tracks'))}
              className="w-7 h-7 rounded-full hover:bg-white/10 text-limefront flex items-center justify-center transition"
              title="Banda sonora y créditos"
              aria-label="Banda sonora"
            >
              <ListMusic className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
