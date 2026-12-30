import {
  POINT_REASON_LABELS,
  SHOT_QUALITY_META,
  getRequiredSwingSide,
  type CameraMode,
  type ControlScheme,
  type MatchState,
  type SwingSide,
  type Team,
} from '@frontenis/shared';
import { Compass, Eye, Flame, Lock, Music, Settings, Unlock, Video, Volume2, VolumeX, X, Zap } from 'lucide-react';
import type { FirstPersonLookState, ServeChargeState } from '../game/InputController';
import type { MusicIntensity } from '../lib/soundEngine';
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
  localAimX: number;
  localAimWall: 'frontis' | 'left_wall';
  currentTrackName: string;
  musicIntensity: MusicIntensity;
  serveChargeState: ServeChargeState;
  fpLook: FirstPersonLookState;
  onToggleCamera: () => void;
  onTogglePointerLock: () => void;
  onToggleMusic: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  onQuickShot?: (type: 'rasante' | 'alta', side?: SwingSide) => void;
}

function headingLabelFromYaw(yaw: number): string {
  const deg = (yaw * 180) / Math.PI;
  const norm = ((deg % 360) + 360) % 360;
  // yaw 0 = frontis (-Z), +90 = izquierda (-X), 180 = rebote (+Z), 270 = derecha (+X)
  if (norm < 45 || norm >= 315) return 'FRONTIS';
  if (norm >= 45 && norm < 135) return 'PARED IZQ';
  if (norm >= 135 && norm < 225) return 'REBOTE · ATRÁS';
  return 'CONTRACANCHA';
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
  localAimX,
  localAimWall,
  currentTrackName,
  musicIntensity,
  serveChargeState,
  fpLook,
  onToggleCamera,
  onTogglePointerLock,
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

  const isMyServe = state.phase === 'serve_ready' && state.serverPlayerId === localPlayerId;
  const isMyTurn = isMyServe || (state.phase === 'rally' && state.activeTeam === localTeam);

  const reasonMeta = state.lastPointReason ? POINT_REASON_LABELS[state.lastPointReason] : null;
  const didIWinPoint = state.lastPointWinner === localTeam;

  const localPlayer = state.players.find((p) => p.id === localPlayerId);
  const ballBehindInFP =
    cameraMode === 'first-person' &&
    state.phase === 'rally' &&
    localPlayer !== undefined &&
    state.ball.z > localPlayer.z + 0.8;

  const showSideCue =
    state.phase === 'rally' &&
    state.activeTeam === localTeam &&
    state.ball.hitFrontis &&
    localPlayer !== undefined;
  const requiredSide = showSideCue
    ? getRequiredSwingSide(state.ball.x, localPlayer.x)
    : 'either';

  const modeLabel = state.config.mode === '2v2' ? '2 VS 2' : '1 VS 1';
  const netLabel = isOnline
    ? `WSS · ${pingMs !== null ? `${pingMs} MS` : '-- MS'}`
    : `LOCAL · ${state.config.botDifficulty.toUpperCase()}`;

  const qualityMeta = SHOT_QUALITY_META[state.ball.lastShotQuality ?? 'bueno'];
  const sideLabel = state.ball.lastShotSide === 'backhand' ? 'Revés' : 'Derecha';

  const servePowerPct = Math.round(
    (serveChargeState.charging ? serveChargeState.power : 0.15) * 100,
  );
  const serveDirLabel =
    localAimX < -0.25 ? '← Pared' : localAimX > 0.25 ? '→ Derecha' : '↑ Centro';
  const headingLabel = headingLabelFromYaw(fpLook.yaw);

  const rallyPowerPct = Math.round(
    (serveChargeState.charging && serveChargeState.mode === 'rally' ? serveChargeState.power : 0) *
      100,
  );
  const rallyPowerLabel =
    rallyPowerPct === 0
      ? 'Mantén clic / gatillo para cargar fuerza'
      : rallyPowerPct < 30
        ? 'SUAVE · Dejada'
        : rallyPowerPct < 68
          ? 'MEDIO · Control'
          : rallyPowerPct < 88
            ? 'FUERTE · Drive'
            : '¡MÁXIMA POTENCIA!';

  const staminaPct = Math.round(localPlayer?.stamina ?? 100);
  const isSprinting = Boolean(localPlayer?.sprinting);
  const isExhausted = Boolean(localPlayer?.staminaExhausted);
  const sprintSpeedRatio = localPlayer
    ? Math.min(1, Math.max(0, (Math.hypot(localPlayer.vx, localPlayer.vz) - 7.5) / 4.7))
    : 0;
  const sprintBlurOpacity = isSprinting ? Math.max(0.55, sprintSpeedRatio) : 0;

  const chargeVignetteOpacity = serveChargeState.charging
    ? Math.min(0.62, 0.18 + serveChargeState.power * 0.44)
    : 0;
  const chargeVignetteColor =
    serveChargeState.power >= 0.88
      ? 'rgba(249, 115, 22, 0.55)'
      : serveChargeState.side === 'backhand'
        ? 'rgba(14, 165, 233, 0.48)'
        : 'rgba(132, 204, 22, 0.46)';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* Motion blur radial periférico + líneas de velocidad al hacer sprint */}
      <div
        className="fixed inset-0 pointer-events-none sprint-motion-blur transition-opacity duration-150"
        style={{ opacity: sprintBlurOpacity }}
      />
      <div
        className="fixed inset-0 pointer-events-none sprint-speed-lines transition-opacity duration-150"
        style={{ opacity: sprintBlurOpacity * 0.85 }}
      />

      {/* Viñeta cinematográfica de enfoque al cargar un golpe */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-150"
        style={{
          opacity: chargeVignetteOpacity,
          background: `radial-gradient(circle at center, rgba(0,0,0,0) 44%, ${chargeVignetteColor} 82%, rgba(5, 10, 22, 0.85) 100%)`,
        }}
      />

      {/* Barra de estamina centrada un poco abajo del centro de la pantalla con alta opacidad */}
      <div className="fixed left-1/2 -translate-x-1/2 top-[62%] z-20 pointer-events-none">
        <div
          className={`w-56 px-3.5 py-2 rounded-xl bg-slate-950/95 backdrop-blur-md border-2 shadow-[0_8px_28px_rgba(0,0,0,0.65)] transition-transform duration-150 ${
            isExhausted
              ? 'border-rose-400/95 shadow-[0_0_22px_rgba(244,63,94,0.55)]'
              : isSprinting
                ? 'border-cyan-300/95 scale-105 shadow-[0_0_24px_rgba(34,211,238,0.55)]'
                : 'border-white/40'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold mb-1.5">
            <span
              className={`flex items-center gap-1 uppercase tracking-wider ${
                isExhausted
                  ? 'text-rose-300 animate-pulse'
                  : isSprinting
                    ? 'text-cyan-200'
                    : 'text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              {isExhausted ? 'Sin estamina' : isSprinting ? 'Sprint' : 'Estamina'}
            </span>
            <span className="font-mono text-white tabular-nums">{staminaPct}%</span>
          </div>
          <div className="h-3 rounded-full bg-slate-900 overflow-hidden border border-white/25">
            <div
              className="h-full transition-all duration-75"
              style={{
                width: `${staminaPct}%`,
                background: isExhausted
                  ? 'linear-gradient(90deg, #ef4444, #fb7185)'
                  : staminaPct < 35
                    ? 'linear-gradient(90deg, #f59e0b, #fde047)'
                    : isSprinting
                      ? 'linear-gradient(90deg, #0ea5e9, #67e8f9)'
                      : 'linear-gradient(90deg, #84cc16, #d9ff3f)',
              }}
            />
          </div>
        </div>
      </div>
      {/* Crosshair sutil al centro cuando la mira libre 360° está activa */}
      {fpLook.pointerLocked && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-2.5 h-2.5 rounded-full border-2 border-limefront bg-white/70 shadow-[0_0_8px_rgba(217,255,63,0.9)]" />
        </div>
      )}

      {/* FILA SUPERIOR */}
      <div className="flex items-start justify-between gap-3">
        {/* Sup. izquierda: Logo + Velocímetro + Brújula 1P */}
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

          {musicEnabled && !muted && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full hud-glass text-[11px] font-semibold w-fit whitespace-nowrap border ${
                musicIntensity === 'clutch'
                  ? 'text-rose-200 border-rose-400/60 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
                  : musicIntensity === 'intense'
                    ? 'text-amber-200 border-amber-400/45'
                    : 'text-slate-200 border-white/15'
              }`}
            >
              {musicIntensity === 'clutch' ? (
                <Flame className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
              ) : (
                <Music className="w-3 h-3 text-limefront" />
              )}
              <span>{currentTrackName}</span>
              {musicIntensity !== 'normal' && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold uppercase tracking-wider ${
                    musicIntensity === 'clutch'
                      ? 'bg-rose-500/35 text-rose-200'
                      : 'bg-amber-400/25 text-amber-200'
                  }`}
                >
                  {musicIntensity === 'clutch' ? 'CLUTCH' : 'TENSO'}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 pointer-events-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full hud-glass text-[11px] font-bold text-cyan-200 border border-cyan-400/35">
              <Compass className="w-3.5 h-3.5" />
              <span>{headingLabel}</span>
            </div>
            <button
              type="button"
              onClick={onTogglePointerLock}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full hud-glass text-[11px] font-bold transition ${
                fpLook.pointerLocked
                  ? 'text-limefront border-limefront/50'
                  : 'text-white hover:border-cyan-400/50'
              }`}
              title="Alternar cámara libre 360° con mouse (tecla F)"
            >
              {fpLook.pointerLocked ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span>360° Activo · Esc</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3" />
                  <span>Cámara 360° (F)</span>
                </>
              )}
            </button>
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

      {/* FILA INFERIOR: Barra de potencia de saque, indicador de lado, calidad de golpe y controles */}
      <div className="flex flex-col items-center gap-2">
        {/* Aviso de golpe fallado por lado incorrecto */}
        {localPlayer && localPlayer.wrongSideTimer > 0 && localPlayer.expectedSide && (
          <div className="px-4 py-1.5 rounded-full bg-rose-600/85 border border-rose-300/80 backdrop-blur-md text-xs font-extrabold text-white shadow-lg animate-pop-in">
            {localPlayer.expectedSide === 'forehand'
              ? '¡LADO INCORRECTO! Pelota a tu DERECHA → Clic Der / RT'
              : '¡LADO INCORRECTO! Pelota a tu IZQUIERDA ← Clic Izq / LT'}
          </div>
        )}

        {/* Barra de carga de fuerza de golpe durante el rally */}
        {state.phase === 'rally' && state.activeTeam === localTeam && (
          <div
            className={`w-[320px] max-w-[90vw] px-3.5 py-2 rounded-2xl hud-glass border transition-all ${
              serveChargeState.charging && serveChargeState.mode === 'rally'
                ? 'border-amber-300/65 shadow-[0_0_20px_rgba(250,204,21,0.3)]'
                : 'border-white/15 opacity-90'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-bold mb-1">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-200 uppercase tracking-wider">Fuerza de golpe</span>
                {serveChargeState.charging && serveChargeState.mode === 'rally' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${
                      serveChargeState.side === 'backhand'
                        ? 'bg-cyan-400/25 text-cyan-200'
                        : 'bg-limefront/25 text-limefront'
                    }`}
                  >
                    {serveChargeState.side === 'backhand' ? '← Revés' : 'Derecha →'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className={localAimWall === 'left_wall' ? 'text-cyan-300 font-extrabold' : 'text-slate-300'}>
                  {localAimWall === 'left_wall' ? '🧱 2 Paredes (Izq)' : serveDirLabel}
                </span>
                <span className="font-mono text-white tabular-nums">{rallyPowerPct}%</span>
              </div>
            </div>

            <div className="relative h-3 rounded-full overflow-hidden bg-slate-950/90 border border-white/15">
              <div className="absolute inset-0 flex opacity-25">
                <div className="w-[30%] bg-sky-400" />
                <div className="w-[38%] bg-lime-400" />
                <div className="w-[20%] bg-amber-400" />
                <div className="w-[12%] bg-rose-500" />
              </div>
              {serveChargeState.charging && serveChargeState.mode === 'rally' && (
                <div
                  className="absolute inset-y-0 left-0 transition-none"
                  style={{
                    width: `${rallyPowerPct}%`,
                    background:
                      rallyPowerPct < 30
                        ? 'linear-gradient(90deg, #38bdf8, #67e8f9)'
                        : rallyPowerPct < 68
                          ? 'linear-gradient(90deg, #84cc16, #d9ff3f)'
                          : rallyPowerPct < 88
                            ? 'linear-gradient(90deg, #facc15, #fb923c)'
                            : 'linear-gradient(90deg, #f97316, #f43f5e)',
                  }}
                />
              )}
              {serveChargeState.charging && serveChargeState.mode === 'rally' && (
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_#fff]"
                  style={{ left: `calc(${rallyPowerPct}% - 2px)` }}
                />
              )}
            </div>

            <div className="flex justify-between items-center text-[9px] font-bold mt-1">
              <span className="text-sky-300">Dejada</span>
              <span className="text-slate-200">{rallyPowerLabel}</span>
              <span className="text-rose-300">Máx</span>
            </div>
          </div>
        )}

        {/* Indicador principal Derecha / Revés según dónde esté la pelota */}
        {showSideCue && (
          <div className="flex items-center gap-2.5">
            <div
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold tracking-wide border transition-all ${
                requiredSide === 'backhand'
                  ? 'bg-cyan-400/90 text-slate-950 border-white scale-105 shadow-[0_0_18px_rgba(34,211,238,0.65)]'
                  : requiredSide === 'either'
                    ? 'hud-glass text-cyan-200 border-cyan-400/45'
                    : 'bg-slate-950/55 text-slate-400 border-white/10 opacity-60'
              }`}
            >
              ← REVÉS ({controlScheme === 'gamepad' ? 'LT / X' : controlScheme === 'keyboard-only' ? 'J / 1' : 'Clic Izq'})
            </div>
            <div
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold tracking-wide border transition-all ${
                requiredSide === 'forehand'
                  ? 'bg-limefront text-slate-950 border-white scale-105 shadow-[0_0_18px_rgba(217,255,63,0.65)]'
                  : requiredSide === 'either'
                    ? 'hud-glass text-limefront border-limefront/45'
                    : 'bg-slate-950/55 text-slate-400 border-white/10 opacity-60'
              }`}
            >
              DERECHA ({controlScheme === 'gamepad' ? 'RT / A' : controlScheme === 'keyboard-only' ? 'K / 2' : 'Clic Der'}) →
            </div>
          </div>
        )}

        {/* Aviso compacto en primera persona cuando la pelota pasa atrás */}
        {ballBehindInFP && !fpLook.lookingBack && (
          <div className="px-4 py-1.5 rounded-full bg-amber-500/25 border border-amber-300/60 backdrop-blur-md text-xs font-bold text-amber-100 shadow-md animate-pulse">
            ↩ Pelota atrás · Mantén R o gira con Q / E / Mouse
          </div>
        )}

        {/* Toast estilo Nintendo Sports de calidad de golpe durante el rally */}
        {state.phase === 'rally' && state.ball.lastShotId > 0 && (
          <div
            key={state.ball.lastShotId}
            className="px-4 py-1.5 rounded-full hud-glass flex items-center gap-2.5 shadow-md animate-pop-in"
            style={{
              borderColor: `${qualityMeta.color}88`,
              boxShadow:
                state.ball.lastShotQuality === 'remate'
                  ? `0 0 22px ${qualityMeta.glowColor}55`
                  : state.ball.lastShotQuality === 'perfecto'
                    ? `0 0 16px ${qualityMeta.glowColor}44`
                    : undefined,
            }}
          >
            <span
              className="font-display font-black italic text-sm tracking-wide"
              style={{ color: qualityMeta.color }}
            >
              {qualityMeta.label}
            </span>
            <span className="text-slate-400 text-xs">·</span>
            <span className="text-xs font-bold text-white">{sideLabel}</span>
            <span className="text-slate-400 text-xs">·</span>
            <span className="text-xs font-mono font-bold text-slate-200">
              {state.lastShotSpeedKmh} km/h
            </span>
          </div>
        )}

        {/* Barra de potencia de saque (solo visible para el sacador) */}
        {isMyServe && (
          <div className="w-[340px] max-w-[92vw] px-4 py-3 rounded-2xl hud-glass border border-white/20 shadow-hud">
            <div className="flex items-center justify-between text-[11px] font-bold mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-limefront uppercase tracking-wider">Potencia de saque</span>
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-white text-[10px]">
                  {serveChargeState.side === 'backhand' ? 'Revés' : 'Derecha'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-200">
                <span>{serveDirLabel}</span>
                <span className="font-mono text-white tabular-nums">{servePowerPct}%</span>
              </div>
            </div>

            <div className="relative h-4 rounded-full overflow-hidden bg-slate-950/90 border border-white/20">
              {/* Zonas coloreadas: FALTA | SEGURO | PERFECTO | PASA/MÁX */}
              <div className="absolute inset-0 flex opacity-45">
                <div className="w-[25%] bg-rose-500" />
                <div className="w-[47%] bg-lime-400" />
                <div className="w-[18%] bg-cyan-400" />
                <div className="w-[10%] bg-orange-500" />
              </div>

              {/* Relleno activo */}
              {serveChargeState.charging && (
                <div
                  className="absolute inset-y-0 left-0 transition-none"
                  style={{
                    width: `${servePowerPct}%`,
                    background:
                      servePowerPct < 25
                        ? 'linear-gradient(90deg, #f43f5e, #fb7185)'
                        : servePowerPct < 72
                          ? 'linear-gradient(90deg, #a3e635, #d9ff3f)'
                          : servePowerPct <= 90
                            ? 'linear-gradient(90deg, #38bdf8, #facc15)'
                            : 'linear-gradient(90deg, #f97316, #ef4444)',
                  }}
                />
              )}

              {/* Aguja marcadora */}
              <div
                className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `calc(${servePowerPct}% - 2px)` }}
              />
            </div>

            <div className="flex justify-between text-[9px] font-bold tracking-wider uppercase mt-1 px-0.5">
              <span className="text-rose-300">Falta</span>
              <span className="text-lime-300">Seguro</span>
              <span className="text-cyan-300">Perfecto</span>
              <span className="text-orange-300">
                {state.config.ruleSet === 'olimpico' ? 'Pasa' : 'Máx'}
              </span>
            </div>

            <div className="text-center text-[10px] text-slate-300 mt-1">
              {controlScheme === 'gamepad'
                ? 'Mantén LT (Revés) / RT (Derecha) y suelta para sacar'
                : 'Mantén Clic Izq (Revés) / Clic Der (Derecha) y suelta para sacar'}
            </div>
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
              ? isMyServe
                ? 'Tu saque · Apunta y carga potencia'
                : `Saque de ${state.players.find((p) => p.id === state.serverPlayerId)?.nickname ?? 'rival'}`
              : isMyTurn
                ? 'Tu turno · Derecha / Revés'
                : 'Turno del rival'}
          </span>
          {effectActive && isMyTurn && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-400/25 text-cyan-200 text-xs">
              ↙ Efecto +
            </span>
          )}
        </div>

        {/* Guía compacta + botones rápidos */}
        {showControlsHint && (
          <div className="flex flex-wrap items-center justify-center gap-2 pointer-events-auto">
            <div className="px-3 py-1 rounded-full bg-slate-950/70 border border-white/10 text-[11px] text-slate-300">
              {'Q/E Cámara 360° · R Atrás · C Centrar · '}
              {controlScheme === 'gamepad'
                ? 'Stick Izq Mover · LB Correr · RB Efecto+ · Stick Der Mira (2 Paredes) · Mantén LT/RT Cargar Revés/Derecha'
                : controlScheme === 'mouse-keyboard'
                  ? 'WASD Mover · Shift Correr · Espacio Efecto+ · Mouse Mira (Frontis/Pared Izq) · Mantén Clic Izq/Der Cargar golpe · V 1P/3P'
                  : 'WASD Mover · Shift Correr · Espacio/L Efecto+ · Mantén J/1 (Revés) / K/2 (Derecha) cargar · U/3 Globo · V 1P/3P'}
            </div>

            {onQuickShot && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onQuickShot('rasante', 'backhand')}
                  className="px-3 py-1 rounded-full bg-cyan-300 text-slate-950 text-[11px] font-extrabold hover:brightness-110 transition"
                >
                  Revés
                </button>
                <button
                  type="button"
                  onClick={() => onQuickShot('rasante', 'forehand')}
                  className="px-3 py-1 rounded-full bg-limefront text-slate-950 text-[11px] font-extrabold hover:brightness-110 transition"
                >
                  Derecha
                </button>
                <button
                  type="button"
                  onClick={() => onQuickShot('alta', 'forehand')}
                  className="px-3 py-1 rounded-full bg-white text-slate-950 text-[11px] font-extrabold hover:brightness-95 transition"
                >
                  Globo
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
