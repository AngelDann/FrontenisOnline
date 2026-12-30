import {
  POINT_REASON_LABELS,
  type CameraMode,
  type ControlScheme,
  type MatchState,
  type Team,
} from '@frontenis/shared';
import { Eye, Music, Settings, Video, Volume2, VolumeX, X } from 'lucide-react';
import { AvatarBadge } from './AvatarBadge';

interface GameHUDProps {
  state: MatchState;
  localPlayerId: string;
  localTeam: Team;
  controlScheme: ControlScheme;
  cameraMode: CameraMode;
  showControlsHint: boolean;
  muted: boolean;
  musicEnabled: boolean;
  isOnline: boolean;
  pingMs: number | null;
  effectActive: boolean;
  onToggleCamera: () => void;
  onToggleMusic: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  onQuickShot?: (type: 'rasante' | 'alta') => void;
}

export function GameHUD({
  state,
  localPlayerId,
  localTeam,
  controlScheme,
  cameraMode,
  showControlsHint,
  muted,
  musicEnabled,
  isOnline,
  pingMs,
  effectActive,
  onToggleCamera,
  onToggleMusic,
  onToggleMute,
  onOpenSettings,
  onExit,
  onQuickShot,
}: GameHUDProps) {
  const teamAPlayers = state.players.filter((p) => p.team === 'A');
  const teamBPlayers = state.players.filter((p) => p.team === 'B');
  const teamALabel =
    teamAPlayers.length > 1
      ? `${teamAPlayers[0].nickname.slice(0, 7)} / ${teamAPlayers[1].nickname.slice(0, 7)}`
      : teamAPlayers[0]?.nickname ?? 'Equipo A';
  const teamBLabel =
    teamBPlayers.length > 1
      ? `${teamBPlayers[0].nickname.slice(0, 7)} / ${teamBPlayers[1].nickname.slice(0, 7)}`
      : teamBPlayers[0]?.nickname ?? 'Equipo B';

  const isMyTurn =
    (state.phase === 'serve_ready' && state.serverPlayerId === localPlayerId) ||
    (state.phase === 'rally' && state.activeTeam === localTeam);

  const reasonMeta = state.lastPointReason ? POINT_REASON_LABELS[state.lastPointReason] : null;
  const didIWinPoint = state.lastPointWinner === localTeam;

  const localPlayer = state.players.find((p) => p.id === localPlayerId);
  const ballBehindInFP =
    cameraMode === 'first-person' &&
    state.phase === 'rally' &&
    localPlayer !== undefined &&
    state.ball.z > localPlayer.z + 0.8;

  const modeLabel = state.config.mode === '2v2' ? '2 VS 2' : '1 VS 1';
  const netLabel = isOnline
    ? `WSS · ${pingMs !== null ? `${pingMs} MS` : '-- MS'}`
    : `LOCAL · ${state.config.botDifficulty.toUpperCase()}`;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* FILA SUPERIOR (fiel al estilo del video) */}
      <div className="flex items-start justify-between gap-3">
        {/* Sup. izquierda: Logo + Velocímetro */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 drop-shadow-md">
            <svg viewBox="0 0 32 32" className="w-7 h-7">
              <circle cx="16" cy="16" r="12" fill="#d9ff3f" />
              <path
                d="M7 10 C15 12, 17 20, 25 22"
                stroke="#0f172a"
                strokeWidth="2.8"
                fill="none"
                strokeLinecap="round"
              />
              <path
                d="M25 10 C17 12, 15 20, 7 22"
                stroke="#0f172a"
                strokeWidth="2.8"
                fill="none"
                strokeLinecap="round"
              />
            </svg>
            <span className="font-display text-xl font-bold italic tracking-tight text-white">
              FRONTENIS
            </span>
          </div>

          <div className="inline-flex items-center px-4 py-2 rounded-full hud-glass text-sm font-bold text-white shadow-hud w-fit whitespace-nowrap">
            <span>{state.lastShotSpeedKmh} km/h</span>
            <span className="mx-2 text-slate-400">·</span>
            <span className="text-limefront">
              {state.rallyCount} {state.rallyCount === 1 ? 'golpe' : 'golpes'}
            </span>
          </div>
        </div>

        {/* Sup. centro: Marcador principal + subcápsula SETS/MODO/PING */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-3 md:gap-5 px-4 md:px-6 py-2 rounded-full hud-glass shadow-hud">
            <div className="flex items-center gap-2.5">
              <AvatarBadge
                avatarId={teamAPlayers[0]?.avatarId ?? 0}
                size="md"
                ringColor="#d9ff3f"
              />
              <span className="hidden sm:inline font-display font-bold text-sm text-white max-w-[130px] truncate">
                {teamALabel}
              </span>
            </div>

            <div className="flex items-center gap-2 font-display text-3xl md:text-4xl font-bold leading-none text-white tabular-nums">
              <span>{state.scores.A}</span>
              <span className="text-slate-400 text-xl">-</span>
              <span>{state.scores.B}</span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden sm:inline font-display font-bold text-sm text-white max-w-[130px] truncate">
                {teamBLabel}
              </span>
              <AvatarBadge
                avatarId={teamBPlayers[0]?.avatarId ?? 1}
                size="md"
                ringColor="#f97316"
              />
            </div>
          </div>

          <div className="mt-1.5 px-4 py-1 rounded-full hud-glass text-[11px] font-bold tracking-wider text-slate-200 uppercase">
            SETS {state.setsWon.A}–{state.setsWon.B} · {modeLabel} · {netLabel}
          </div>
        </div>

        {/* Sup. derecha: Vista 1P/3P / Música / Audio / Controles / Salir */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCamera}
            className={`h-10 px-2.5 rounded-xl hud-glass flex items-center justify-center gap-1 text-[11px] font-bold transition ${
              cameraMode === 'first-person'
                ? 'text-cyan-200 border-cyan-400/55 hover:border-cyan-300'
                : 'text-white hover:border-limefront/50'
            }`}
            title={
              cameraMode === 'first-person'
                ? 'Cambiar a tercera persona (V)'
                : 'Cambiar a primera persona (V)'
            }
            aria-label={
              cameraMode === 'first-person'
                ? 'Cambiar a tercera persona'
                : 'Cambiar a primera persona'
            }
          >
            {cameraMode === 'first-person' ? (
              <Eye className="w-4 h-4" />
            ) : (
              <Video className="w-4 h-4" />
            )}
            <span>{cameraMode === 'first-person' ? '1P' : '3P'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMusic}
            className={`w-10 h-10 rounded-xl hud-glass flex items-center justify-center transition ${
              musicEnabled && !muted
                ? 'text-limefront border-limefront/40 hover:border-limefront'
                : 'text-slate-400 hover:border-white/40'
            }`}
            title={musicEnabled && !muted ? 'Apagar música' : 'Activar música'}
            aria-label={musicEnabled && !muted ? 'Apagar música' : 'Activar música'}
          >
            <Music className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="w-10 h-10 rounded-xl hud-glass flex items-center justify-center text-white hover:border-limefront/50 transition"
            title={muted ? 'Activar sonido' : 'Silenciar'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-300" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-xl hud-glass flex items-center justify-center text-white hover:border-cyan-400/50 transition"
            title="Controles y ajustes"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onExit}
            className="w-10 h-10 rounded-xl hud-glass flex items-center justify-center text-white hover:border-rose-400/60 hover:bg-rose-500/20 transition"
            title="Salir al menú"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BANNER CENTRAL DE PUNTO / PASA */}
      {state.phase === 'point_over' && reasonMeta && (
        <div className="my-auto mx-auto px-8 py-5 rounded-2xl hud-glass text-center shadow-hud animate-pop-in">
          <div
            className={`font-display text-3xl md:text-4xl font-extrabold italic tracking-tight ${
              didIWinPoint ? 'text-limefront' : 'text-rose-400'
            }`}
          >
            {didIWinPoint ? '¡PUNTO PARA TI!' : '¡PUNTO RIVAL!'}
          </div>
          <div className="text-sm font-semibold text-white mt-1">
            {reasonMeta.title} · {state.servingTeam === localTeam ? 'Tu saque' : 'Saca rival'}
          </div>
        </div>
      )}

      {state.phase === 'pasa_notice' && (
        <div className="my-auto mx-auto px-8 py-4 rounded-2xl hud-glass text-center shadow-hud animate-pop-in border border-amber-400/50">
          <div className="font-display text-3xl font-extrabold italic text-amber-300">
            ¡PASA! (1 / 2)
          </div>
          <div className="text-xs font-semibold text-slate-200 mt-1">
            El saque rebasó el Cuadro 5 · Se repite el saque
          </div>
        </div>
      )}

      {/* FILA INFERIOR: Cápsulas de turno / golpe + guía PC */}
      <div className="flex flex-col items-center gap-2">
        {/* Aviso compacto en primera persona cuando la pelota pasa atrás */}
        {ballBehindInFP && (
          <div className="px-4 py-1.5 rounded-full bg-amber-500/25 border border-amber-300/60 backdrop-blur-md text-xs font-bold text-amber-100 shadow-md animate-pulse">
            ↩ Pelota atrás · Rebote
          </div>
        )}

        {/* Cápsula de último golpe cuando el balón vuela */}
        {state.phase === 'rally' && state.ball.lastShotLabel && (
          <div className="px-4 py-1.5 rounded-full hud-glass text-xs font-bold text-white shadow-md">
            {state.ball.lastShotLabel}
          </div>
        )}

        {/* Cápsula principal de turno */}
        <div
          className={`px-5 py-2 rounded-full text-sm font-bold flex items-center gap-2 transition ${
            effectActive && isMyTurn
              ? 'hud-glass-bright text-cyan-200'
              : isMyTurn
                ? 'hud-glass text-limefront border-limefront/40'
                : 'hud-glass text-slate-200'
          }`}
        >
          <span>
            {state.phase === 'serve_ready'
              ? state.serverPlayerId === localPlayerId
                ? 'Tu saque · Elige tu golpe'
                : `Saque de ${state.players.find((p) => p.id === state.serverPlayerId)?.nickname ?? 'rival'}`
              : isMyTurn
                ? 'Elige tu golpe'
                : 'Turno del rival'}
          </span>
          {effectActive && isMyTurn && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-400/25 text-cyan-200 text-xs">
              ↙ Efecto +
            </span>
          )}
        </div>

        {/* Guía compacta + botones rápidos opcionales (1 / 2) */}
        {showControlsHint && (
          <div className="flex flex-wrap items-center justify-center gap-2 pointer-events-auto">
            <div className="px-3 py-1 rounded-full bg-slate-950/70 border border-white/10 text-[11px] text-slate-300">
              {controlScheme === 'gamepad'
                ? 'Stick Izq Mover · Stick Der Mira · A/✕ Rasante · B/○ Alta · LT/RT Efecto+ · View/R3 1P/3P'
                : controlScheme === 'mouse-keyboard'
                  ? 'WASD Mover · Mouse Mira · Clic Izq Rasante · Clic Der Alta · Shift/Espacio Efecto+ · V Vista 1P/3P'
                  : 'WASD Mover y Dirigir · J/1 Rasante · K/2 Alta · L/Shift/Espacio Efecto+ · V Vista 1P/3P'}
            </div>

            {onQuickShot && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onQuickShot('rasante')}
                  className="px-3 py-1 rounded-full bg-limefront text-slate-950 text-[11px] font-extrabold hover:brightness-110 transition"
                >
                  1 Rasante
                </button>
                <button
                  type="button"
                  onClick={() => onQuickShot('alta')}
                  className="px-3 py-1 rounded-full bg-white text-slate-950 text-[11px] font-extrabold hover:brightness-95 transition"
                >
                  2 Alta
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
