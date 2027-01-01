import {
  POINT_REASON_LABELS,
  getBallDef,
  getRacketDef,
  getRequiredSwingSide,
  resolveBallType,
  resolvePlayTier,
  type AimWall,
  type CameraMode,
  type ControlScheme,
  type MatchState,
  type SwingSide,
  type Team,
} from '@frontenis/shared';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Compass,
  CornerUpLeft,
  Eye,
  Flame,
  Gauge,
  GraduationCap,
  HelpCircle,
  ListMusic,
  Lock,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  RotateCcw,
  Shield,
  SkipBack,
  SkipForward,
  Sparkles,
  Trophy,
  Unlock,
  Video,
  Zap,
} from 'lucide-react';
import { useEffect, useState, type MutableRefObject } from 'react';
import type { FirstPersonLookState, ServeChargeState } from '../game/InputController';
import { isKeyboardLockSupported } from '../lib/browserGuard';
import type { ControlBindings } from '../lib/controls';
import type { MusicIntensity } from '../lib/soundEngine';
import type { SoundtrackTrack } from '../lib/soundtrack';
import { AvatarBadge } from './AvatarBadge';
import { BallIcon } from './BallTypePicker';
import { ActionGlyph } from './InputGlyph';
import { OffscreenBallIndicator, type OffscreenBallUpdater } from './OffscreenBallIndicator';
import { useTouchViewport } from './TouchControls';

interface GameHUDProps {
  state: MatchState;
  localPlayerId: string;
  localTeam: Team;
  controlScheme: ControlScheme;
  controlBindings?: ControlBindings;
  cameraMode: CameraMode;
  showControlsHint: boolean;
  /** false = modo experto: sin mira, medidores de fuerza ni consejos. */
  assistsEnabled?: boolean;
  muted: boolean;
  musicEnabled: boolean;
  isOnline: boolean;
  pingMs: number | null;
  effectActive: boolean;
  localAimX: number;
  localAimWall: AimWall;
  currentTrackName: string;
  currentTrackArtist: string;
  currentTrackAccent: string;
  currentTrackLicense: string;
  trackToast: SoundtrackTrack | null;
  musicIntensity: MusicIntensity;
  serveChargeState: ServeChargeState;
  fpLook: FirstPersonLookState;
  touchControlsActive?: boolean;
  isTutorialMode?: boolean;
  tutorialBadgeLabel?: string;
  offscreenBallUpdaterRef?: MutableRefObject<OffscreenBallUpdater | null>;
  onToggleCamera: () => void;
  onTogglePointerLock: () => void;
  onRecenterCamera?: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onOpenSoundtrack: () => void;
  onOpenLeaderboard: () => void;
  onOpenControls: () => void;
  onOpenPause: () => void;
}

function shortHeadingFromYaw(yaw: number): string {
  const deg = (yaw * 180) / Math.PI;
  const norm = ((deg % 360) + 360) % 360;
  if (norm < 45 || norm >= 315) return 'FRONTIS';
  if (norm >= 45 && norm < 135) return 'IZQ';
  if (norm >= 135 && norm < 225) return 'ATRÁS';
  return 'DER';
}

export function GameHUD({
  state,
  localPlayerId,
  localTeam,
  controlScheme,
  controlBindings,
  cameraMode,
  showControlsHint,
  assistsEnabled = true,
  muted,
  musicEnabled,
  isOnline,
  pingMs,
  effectActive,
  localAimX,
  localAimWall,
  currentTrackName,
  currentTrackArtist,
  currentTrackAccent,
  currentTrackLicense,
  trackToast,
  musicIntensity,
  serveChargeState,
  fpLook,
  touchControlsActive = false,
  isTutorialMode = false,
  tutorialBadgeLabel,
  offscreenBallUpdaterRef,
  onToggleCamera,
  onTogglePointerLock,
  onRecenterCamera,
  onPrevTrack,
  onNextTrack,
  onOpenSoundtrack,
  onOpenLeaderboard,
  onOpenControls,
  onOpenPause,
}: GameHUDProps) {
  // Toast fugaz de música (solo 3.8 s en PC, 2.0 s en móvil al cambiar de pista o subir a clutch)
  const { formFactor: touchFormFactor, width: vpWidth, height: vpHeight } = useTouchViewport();
  const useCompactHud = touchControlsActive || vpWidth < 640 || vpHeight < 460;
  const isCompactMobile = useCompactHud && touchFormFactor !== 'tablet';
  const isPhonePortrait = useCompactHud && vpHeight > vpWidth;
  const isShortLandscape = useCompactHud && !isPhonePortrait && vpHeight < 420;

  const canFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const supportsKeyboardLock = isKeyboardLockSupported();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    if (!canFullscreen) return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [canFullscreen]);

  const handleToggleFullscreen = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        void document.documentElement.requestFullscreen?.();
      }
    } catch {
      // Navegador no permite pantalla completa
    }
  };

  const [showTrackToast, setShowTrackToast] = useState(false);
  useEffect(() => {
    if (!musicEnabled || muted || (!currentTrackName && !trackToast)) {
      setShowTrackToast(false);
      return;
    }
    setShowTrackToast(true);
    const duration = isCompactMobile ? 2000 : 3800;
    const id = window.setTimeout(() => setShowTrackToast(false), duration);
    return () => window.clearTimeout(id);
  }, [currentTrackName, trackToast?.id, musicIntensity, musicEnabled, muted, isCompactMobile]);

  // Aviso visible para TODOS los jugadores cuando alguien ejecuta un Remate o una Salvada (propio, COM o rival)
  const [smashCallout, setSmashCallout] = useState<{
    shotId: number;
    hitterName: string;
    isAlly: boolean;
    speedKmh: number;
    label: string;
    kind: 'remate' | 'salvada';
  } | null>(null);

  useEffect(() => {
    const isRemate = state.ball.lastShotQuality === 'remate';
    const isSalvada = state.ball.lastShotLabel.startsWith('¡Salvada!');
    if (
      state.phase !== 'rally' ||
      state.ball.lastShotId <= 0 ||
      (!isRemate && !isSalvada)
    ) {
      return;
    }
    const hitter = state.players.find((p) => p.id === state.ball.lastHitterId);
    const hitterName = hitter?.nickname ?? (state.ball.lastHitterTeam === 'A' ? 'Equipo A' : 'Equipo B');
    const isAlly = state.ball.lastHitterTeam === localTeam;
    setSmashCallout({
      shotId: state.ball.lastShotId,
      hitterName,
      isAlly,
      speedKmh: state.lastShotSpeedKmh || state.ball.speedKmh,
      label: state.ball.lastShotLabel || (isSalvada ? '¡SALVADA!' : '¡REMATE!'),
      kind: isSalvada ? 'salvada' : 'remate',
    });
    const timer = window.setTimeout(() => {
      setSmashCallout((cur) => (cur?.shotId === state.ball.lastShotId ? null : cur));
    }, 1450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ball.lastShotId, state.ball.lastShotQuality, state.ball.lastShotLabel]);

  const teamAPlayers = state.players.filter((p) => p.team === 'A');
  const teamBPlayers = state.players.filter((p) => p.team === 'B');
  const teamALabel =
    teamAPlayers.length > 1
      ? `${teamAPlayers[0].nickname.slice(0, 6)} / ${teamAPlayers[1].nickname.slice(0, 6)}`
      : teamAPlayers[0]?.nickname ?? 'A';
  const teamBLabel =
    teamBPlayers.length > 1
      ? `${teamBPlayers[0].nickname.slice(0, 6)} / ${teamBPlayers[1].nickname.slice(0, 6)}`
      : teamBPlayers[0]?.nickname ?? 'B';

  const isMyServe = state.phase === 'serve_ready' && state.serverPlayerId === localPlayerId;
  const isMyTurn = isMyServe || (state.phase === 'rally' && state.activeTeam === localTeam);
  const isChargingRally = serveChargeState.charging && serveChargeState.mode === 'rally';

  const reasonMeta = state.lastPointReason ? POINT_REASON_LABELS[state.lastPointReason] : null;
  const didIWinPoint = state.lastPointWinner === localTeam;

  const localPlayer = state.players.find((p) => p.id === localPlayerId);
  const localRacket = getRacketDef(localPlayer?.racketId);
  const activeBallType = resolveBallType(state.config.ballType);
  const activeBallDef = getBallDef(activeBallType);
  const ballBehindInFP =
    assistsEnabled &&
    cameraMode === 'first-person' &&
    state.phase === 'rally' &&
    localPlayer !== undefined &&
    state.ball.z > localPlayer.z + 0.8;

  const showSideCue =
    assistsEnabled &&
    state.phase === 'rally' &&
    state.activeTeam === localTeam &&
    state.ball.hitFrontis &&
    localPlayer !== undefined;
  const requiredSide = showSideCue
    ? getRequiredSwingSide(
        state.ball.x,
        localPlayer.x,
        undefined,
        localPlayer.facingX,
        localPlayer.facingZ,
        state.ball.z,
        localPlayer.z,
      )
    : 'either';

  const wrongSideActive = Boolean(localPlayer && localPlayer.wrongSideTimer > 0 && localPlayer.expectedSide);
  const wrongSideExpected = localPlayer?.expectedSide ?? null;

  const servePowerPct = Math.round(
    (serveChargeState.charging ? serveChargeState.power : 0.15) * 100,
  );
  const rallyPowerPct = Math.round((isChargingRally ? serveChargeState.power : 0) * 100);

  const staminaPct = Math.round(localPlayer?.stamina ?? 100);
  const isSprinting = Boolean(localPlayer?.sprinting);
  const isExhausted = Boolean(localPlayer?.staminaExhausted);
  const isJumping = Boolean(localPlayer?.isJumping);
  const isDiving = Boolean(localPlayer?.isDiving);
  const diveRecoveryRatio =
    localPlayer && localPlayer.diveRecoveryTimer > 0 && localPlayer.diveRecoveryDuration > 0
      ? Math.min(1, Math.max(0, localPlayer.diveRecoveryTimer / localPlayer.diveRecoveryDuration))
      : 0;
  const recoveryRatio =
    localPlayer && localPlayer.landingRecoveryTimer > 0 && localPlayer.landingRecoveryDuration > 0
      ? Math.min(1, Math.max(0, localPlayer.landingRecoveryTimer / localPlayer.landingRecoveryDuration))
      : 0;
  const isRecovering = recoveryRatio > 0.01 || diveRecoveryRatio > 0.01;
  const activeRecoveryRatio = Math.max(recoveryRatio, diveRecoveryRatio);
  const jumpDenied = Boolean(localPlayer && localPlayer.jumpDeniedTimer > 0);
  const showStaminaBar =
    isSprinting ||
    isExhausted ||
    isJumping ||
    isDiving ||
    isRecovering ||
    jumpDenied ||
    staminaPct < 99;

  const sprintSpeedRatio = localPlayer
    ? Math.min(1, Math.max(0, (Math.hypot(localPlayer.vx, localPlayer.vz) - 7.5) / 4.7))
    : 0;
  const sprintBlurOpacity = isSprinting ? Math.max(0.55, sprintSpeedRatio) : 0;

  const chargeVignetteOpacity = assistsEnabled && serveChargeState.charging
    ? Math.min(0.58, 0.16 + serveChargeState.power * 0.42)
    : 0;
  const chargeVignetteColor =
    serveChargeState.power >= 0.88
      ? 'rgba(249, 115, 22, 0.52)'
      : serveChargeState.side === 'backhand'
        ? 'rgba(14, 165, 233, 0.45)'
        : 'rgba(132, 204, 22, 0.44)';

  const showCompass =
    assistsEnabled &&
    (cameraMode === 'first-person' || fpLook.pointerLocked || Math.abs(fpLook.yaw) > 0.25);
  const cameraOffCenter =
    Math.abs(fpLook.yaw) > 0.14 || Math.abs(fpLook.pitch - 0.06) > 0.18;
  const isBestOf3 = state.config.format === 'official_bo3';
  const showSpeedChip = state.phase === 'rally' && state.lastShotSpeedKmh > 0;

  // Barra ultra-delgada de SAQUE / POTENCIA para móvil (nunca tapa el centro)
  const renderMobileChargeStrip = () => {
    if (!assistsEnabled) return null;
    if (isChargingRally) {
      return (
        <div className="w-44 max-w-[52vw] px-2.5 py-1 rounded-full hud-glass-subtle border border-amber-300/50 flex items-center gap-2 animate-pop-in">
          <span
            className={`text-[9px] font-black uppercase tracking-wider shrink-0 ${
              serveChargeState.side === 'backhand' ? 'text-cyan-300' : 'text-limefront'
            }`}
          >
            {serveChargeState.side === 'backhand' ? 'REV' : 'DER'}
          </span>
          <div className="relative flex-1 h-2 rounded-full overflow-hidden bg-slate-950/80 border border-white/15">
            <div className="absolute inset-0 flex opacity-30">
              <div className="w-[30%] bg-sky-400" />
              <div className="w-[38%] bg-lime-400" />
              <div className="w-[20%] bg-amber-400" />
              <div className="w-[12%] bg-rose-500" />
            </div>
            <div
              className="absolute inset-y-0 left-0"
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
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_#fff]"
              style={{ left: `calc(${rallyPowerPct}% - 1px)` }}
            />
          </div>
          <span className="font-mono text-[10px] font-bold text-white tabular-nums shrink-0 w-7 text-right">
            {rallyPowerPct}%
          </span>
        </div>
      );
    }

    if (isMyServe) {
      return (
        <div
          className={`w-44 max-w-[54vw] px-2 py-0.5 rounded-full hud-glass-subtle border transition-opacity duration-150 flex items-center gap-1.5 ${
            serveChargeState.charging
              ? 'border-limefront/75 opacity-100'
              : 'border-limefront/25 opacity-55'
          }`}
        >
          <span className="text-[8.5px] font-black uppercase tracking-wider text-limefront shrink-0">
            Saque
          </span>
          <div className="relative flex-1 h-1.5 rounded-full overflow-hidden bg-slate-950/75 border border-white/15">
            <div className="absolute inset-0 flex opacity-50">
              <div className="w-[25%] bg-rose-500" />
              <div className="w-[47%] bg-lime-400" />
              <div className="w-[18%] bg-cyan-400" />
              <div className="w-[10%] bg-orange-500" />
            </div>
            {serveChargeState.charging && (
              <div
                className="absolute inset-y-0 left-0"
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
            <div
              className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_6px_#fff]"
              style={{ left: `calc(${servePowerPct}% - 2px)` }}
            />
          </div>
          <span className="font-mono text-[9.5px] font-bold text-white tabular-nums shrink-0 w-7 text-right">
            {servePowerPct}%
          </span>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className={`fixed inset-0 z-30 pointer-events-none flex flex-col justify-between safe-area-inset ${
        isCompactMobile ? 'p-1.5' : 'p-2.5 sm:p-3.5 md:p-5'
      }`}
    >
      {/* Meta UI: Sprint motion blur + líneas de velocidad */}
      <div
        className="fixed inset-0 pointer-events-none sprint-motion-blur transition-opacity duration-150"
        style={{ opacity: sprintBlurOpacity * 0.25 }}
      />
      <div
        className="fixed inset-0 pointer-events-none sprint-speed-lines transition-opacity duration-150"
        style={{ opacity: sprintBlurOpacity * 0.85 }}
      />

      {/* Meta UI: Viñeta de enfoque al cargar golpe */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-150"
        style={{
          opacity: chargeVignetteOpacity,
          background: `radial-gradient(circle at center, rgba(0,0,0,0) 46%, ${chargeVignetteColor} 84%, rgba(5, 10, 22, 0.82) 100%)`,
        }}
      />

      {/* Indicador direccional de pelota fuera de campo de visión (1P y 3P, desactivado sin ayudas) */}
      {offscreenBallUpdaterRef && (
        <OffscreenBallIndicator
          enabled={assistsEnabled}
          ballType={activeBallType}
          updaterRef={offscreenBallUpdaterRef}
          isCompactMobile={isCompactMobile}
          isPhonePortrait={isPhonePortrait}
          touchControlsActive={touchControlsActive}
        />
      )}

      {/* Crosshair mínimo en cámara 360° bloqueada, mando o mira táctil móvil */}
      {assistsEnabled && (fpLook.pointerLocked || touchControlsActive || controlScheme === 'gamepad') && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div
            className={`w-2.5 h-2.5 rounded-full border-2 transition-colors ${
              localAimWall === 'left_wall'
                ? 'border-cyan-300 bg-cyan-200/80 shadow-[0_0_10px_rgba(34,211,238,0.95)]'
                : localAimWall === 'free'
                  ? 'border-rose-400 bg-rose-200/80 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                  : 'border-limefront bg-white/80 shadow-[0_0_8px_rgba(217,255,63,0.9)]'
            }`}
          />
        </div>
      )}

      {/* FILA SUPERIOR */}
      {useCompactHud ? (
        <div className="relative flex flex-col items-center gap-1 w-full">
          <div className="flex items-center justify-between gap-1.5 w-full min-w-0 opacity-85">
            {/* Izquierda: Scorebug táctil ultra-compacto (o pill de Entrenamiento en tutorial) + brújula */}
            <div className="flex items-center gap-1.5 min-w-0 pointer-events-auto">
              {isTutorialMode ? (
                <div
                  className={`${
                    isShortLandscape ? 'h-7 px-2' : 'h-8 px-2.5'
                  } rounded-full hud-glass-subtle border border-limefront/40 flex items-center gap-1.5 shrink-0`}
                >
                  <GraduationCap className="w-3.5 h-3.5 text-limefront shrink-0" />
                  <span className="font-display text-[11px] font-extrabold uppercase tracking-wide text-white truncate max-w-[140px]">
                    {tutorialBadgeLabel ?? 'Tutorial'}
                  </span>
                </div>
              ) : (
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className={`${
                  isShortLandscape ? 'h-7 px-2' : 'h-8 px-2.5'
                } rounded-full hud-glass-subtle flex items-center gap-1.5 active:scale-95 transition shrink-0`}
                title="Ver tabla del partido"
                aria-label="Marcador y tabla del partido"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                    state.servingTeam === 'A'
                      ? 'bg-limefront shadow-[0_0_6px_#d9ff3f] opacity-100'
                      : 'bg-limefront/30 opacity-60'
                  }`}
                />
                <span className="font-display text-sm sm:text-base font-extrabold leading-none tabular-nums flex items-center gap-1">
                  <span className={localTeam === 'A' ? 'text-limefront' : 'text-white'}>
                    {state.scores.A}
                  </span>
                  <span className="text-slate-400 text-[11px]">–</span>
                  <span className={localTeam === 'B' ? 'text-limefront' : 'text-white'}>
                    {state.scores.B}
                  </span>
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                    state.servingTeam === 'B'
                      ? 'bg-orange-400 shadow-[0_0_6px_#fb923c] opacity-100'
                      : 'bg-orange-400/30 opacity-60'
                  }`}
                />
                {isBestOf3 && !isShortLandscape && (
                  <span className="inline-flex items-center gap-0.5 ml-0.5 text-[9px] text-slate-300 font-bold">
                    {state.setsWon.A}-{state.setsWon.B}
                  </span>
                )}
                {(state.suddenDeath || (state.config.timeLimitSec ?? 0) > 0) && (() => {
                  const limit = state.config.timeLimitSec ?? 0;
                  const rem = Math.max(0, Math.ceil(limit - (state.elapsedMatchSec ?? 0)));
                  const mm = Math.floor(rem / 60);
                  const ss = String(rem % 60).padStart(2, '0');
                  return (
                    <span
                      className={`ml-0.5 px-1 rounded text-[9px] font-mono font-bold ${
                        state.suddenDeath
                          ? 'bg-rose-500/30 text-rose-200 animate-pulse'
                          : rem <= 30
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'text-slate-200'
                      }`}
                    >
                      {state.suddenDeath ? 'MS' : `${mm}:${ss}`}
                    </span>
                  );
                })()}
                {isOnline && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-300 font-mono ml-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    {pingMs ?? '--'}
                  </span>
                )}
              </button>
              )}

              {cameraOffCenter && onRecenterCamera && (
                <button
                  type="button"
                  onClick={onRecenterCamera}
                  className="h-7 px-2 rounded-full hud-glass-subtle border-cyan-400/45 text-[9.5px] font-bold text-cyan-200 inline-flex items-center gap-1 active:scale-95 transition shrink-0"
                  title="Centrar cámara al frontis"
                  aria-label="Centrar cámara"
                >
                  <Compass className="w-3 h-3" />
                  <span>{shortHeadingFromYaw(fpLook.yaw)}</span>
                  <RotateCcw className="w-2.5 h-2.5 opacity-80" />
                </button>
              )}
            </div>

            {/* Derecha: Cámara + Pantalla completa (si aplica) + Pausa — SIEMPRE accesibles en vertical y horizontal */}
            <div className="flex items-center gap-1 shrink-0 pointer-events-auto">
              <button
                type="button"
                onClick={onToggleCamera}
                className={`${
                  isShortLandscape ? 'h-7 px-2 text-[10px]' : 'h-8 px-2.5 text-[11px]'
                } rounded-full hud-glass-subtle flex items-center gap-1 font-extrabold active:scale-95 transition ${
                  cameraMode === 'first-person'
                    ? 'text-cyan-200 border-cyan-400/50'
                    : 'text-white'
                }`}
                title={cameraMode === 'first-person' ? 'Tercera persona' : 'Primera persona'}
                aria-label="Alternar vista de cámara"
              >
                {cameraMode === 'first-person' ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <Video className="w-3.5 h-3.5" />
                )}
                <span>{cameraMode === 'first-person' ? '1P' : '3P'}</span>
              </button>

              {canFullscreen && (
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className={`${
                    isShortLandscape ? 'w-7 h-7' : 'w-8 h-8'
                  } rounded-full hud-glass-subtle flex items-center justify-center text-slate-200 active:scale-95 transition`}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                  aria-label="Alternar pantalla completa"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenPause}
                className={`${
                  isShortLandscape ? 'w-7 h-7' : 'w-8 h-8'
                } rounded-full hud-glass-subtle flex items-center justify-center text-white active:scale-95 transition`}
                title="Pausa"
                aria-label="Pausa"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* En móvil VERTICAL, la barra de saque/potencia va arriba (en la zona de cielo) para nunca tapar el frontis */}
          {isPhonePortrait && renderMobileChargeStrip()}

          {/* Telemetría mínima de rally en móvil */}
          {showSpeedChip && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full hud-glass-subtle text-[10px] font-bold text-white tabular-nums animate-pop-in">
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-2.5 h-2.5 text-cyan-300" />
                {state.lastShotSpeedKmh}
                <span className="text-[8.5px] font-medium text-slate-300">km/h</span>
              </span>
              {state.rallyCount >= 2 && (
                <>
                  <span className="text-slate-500">|</span>
                  <span className="inline-flex items-center gap-0.5 text-limefront">
                    <Flame className="w-2.5 h-2.5" />×{state.rallyCount}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Aviso breve de Remate o Salvada */}
          {smashCallout && state.phase === 'rally' && (
            <div
              key={smashCallout.shotId}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full hud-glass-subtle border text-[10px] font-extrabold uppercase tracking-wider animate-pop-in ${
                smashCallout.kind === 'salvada'
                  ? 'border-cyan-300/70 text-cyan-200'
                  : smashCallout.isAlly
                    ? 'border-amber-300/70 text-amber-200'
                    : 'border-rose-400/75 text-rose-200'
              }`}
            >
              {smashCallout.kind === 'salvada' ? (
                <Shield className="w-3 h-3 shrink-0 text-cyan-300" />
              ) : (
                <Flame
                  className={`w-3 h-3 shrink-0 ${
                    smashCallout.isAlly ? 'text-amber-300' : 'text-rose-400'
                  }`}
                />
              )}
              <span>{smashCallout.kind === 'salvada' ? '¡SALVADA!' : '¡REMATE!'}</span>
              <span className="font-mono text-white tabular-nums">{smashCallout.speedKmh} km/h</span>
            </div>
          )}

          {/* Toast fugaz de música flotante (absoluto, nunca empuja ni tapa el encabezado) */}
          {showTrackToast && (
            <button
              type="button"
              onClick={onOpenSoundtrack}
              className="pointer-events-auto absolute top-9 left-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-full hud-glass-subtle text-[10px] font-semibold text-slate-200 animate-toast-in max-w-[190px]"
              style={
                musicIntensity !== 'clutch'
                  ? { borderColor: `${currentTrackAccent}55` }
                  : undefined
              }
            >
              <Music className="w-3 h-3 shrink-0" style={{ color: currentTrackAccent }} />
              <span className="truncate">{trackToast?.title ?? currentTrackName}</span>
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        {/* Izquierda: SOLO contextual (Brújula 1P/360° o toast fugaz de música) */}
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          {showCompass && (
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hud-glass text-[11px] font-bold text-cyan-200 border border-cyan-400/35">
                <Compass className="w-3.5 h-3.5" />
                <span>{shortHeadingFromYaw(fpLook.yaw)}</span>
              </div>
              <button
                type="button"
                onClick={onTogglePointerLock}
                title={fpLook.pointerLocked ? 'Liberar cámara (Esc)' : 'Cámara libre 360° (F)'}
                aria-label="Cámara libre 360"
                className={`h-7 px-2 rounded-full hud-glass inline-flex items-center gap-1 text-[10px] font-bold transition ${
                  fpLook.pointerLocked
                    ? 'text-limefront border-limefront/55'
                    : 'text-slate-200 hover:border-cyan-400/50'
                }`}
              >
                {fpLook.pointerLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>360°</span>
              </button>
            </div>
          )}

          {showTrackToast && (
            <div
              className={`pointer-events-auto inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl hud-glass text-[11px] font-semibold animate-toast-in border shadow-hud max-w-[270px] ${
                musicIntensity === 'clutch'
                  ? 'text-rose-200 border-rose-400/55'
                  : 'text-slate-200 border-white/15'
              }`}
              style={
                musicIntensity !== 'clutch'
                  ? { borderColor: `${currentTrackAccent}66` }
                  : undefined
              }
            >
              {musicIntensity === 'clutch' ? (
                <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0 animate-pulse" />
              ) : (
                <div className="flex items-end gap-[2px] h-3 shrink-0">
                  <span
                    className="w-[2px] h-3 rounded-full eq-bar-1"
                    style={{ backgroundColor: currentTrackAccent }}
                  />
                  <span
                    className="w-[2px] h-3 rounded-full eq-bar-2"
                    style={{ backgroundColor: currentTrackAccent }}
                  />
                  <span
                    className="w-[2px] h-3 rounded-full eq-bar-3"
                    style={{ backgroundColor: currentTrackAccent }}
                  />
                </div>
              )}
              <button
                type="button"
                onClick={onOpenSoundtrack}
                className="text-left min-w-0 flex-1 hover:text-limefront transition"
                title="Abrir banda sonora y créditos (M)"
              >
                <div className="text-[11px] font-bold leading-tight truncate text-white">
                  {trackToast?.title ?? currentTrackName}
                </div>
                <div className="text-[9px] text-slate-300 truncate leading-tight">
                  {trackToast?.artist ?? currentTrackArtist} · {trackToast?.license ?? currentTrackLicense}
                </div>
              </button>
              <button
                type="button"
                onClick={onPrevTrack}
                className="p-0.5 rounded-md text-slate-300 hover:text-white hover:bg-white/15 transition shrink-0"
                title="Anterior (B)"
                aria-label="Pista anterior"
              >
                <SkipBack className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                className="p-0.5 rounded-md text-slate-300 hover:text-white hover:bg-white/15 transition shrink-0"
                title="Siguiente (N)"
                aria-label="Siguiente pista"
              >
                <SkipForward className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onOpenSoundtrack}
                className="p-0.5 rounded-md text-slate-300 hover:text-limefront hover:bg-white/15 transition shrink-0"
                title="Pistas y créditos (M)"
                aria-label="Abrir banda sonora"
              >
                <ListMusic className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Centro: Scorebug compacto estilo TV Broadcast (o pill de Entrenamiento en tutorial) */}
        <div className="flex flex-col items-center">
          {isTutorialMode ? (
            <div className="flex items-center gap-2 px-4 py-1.5 rounded-full hud-glass border border-limefront/40 shadow-hud">
              <GraduationCap className="w-4 h-4 text-limefront shrink-0" />
              <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                Entrenamiento
              </span>
              {tutorialBadgeLabel && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono text-xs font-bold text-cyan-300">
                    {tutorialBadgeLabel}
                  </span>
                </>
              )}
            </div>
          ) : (
          <div className="flex items-center gap-2 sm:gap-3 md:gap-4 px-2.5 sm:px-3.5 md:px-4 py-1 sm:py-1.5 rounded-full hud-glass shadow-hud">
            {/* Equipo A */}
            <div className="flex items-center gap-2">
              <AvatarBadge
                avatarId={teamAPlayers[0]?.avatarId ?? 0}
                size="sm"
                ringColor="#d9ff3f"
              />
              <span className="hidden sm:inline font-display font-bold text-xs text-white max-w-[96px] truncate">
                {teamALabel}
              </span>
              {/* Bolita de saque */}
              <span
                className={`w-2 h-2 rounded-full transition-opacity ${
                  state.servingTeam === 'A'
                    ? 'bg-limefront shadow-[0_0_8px_#d9ff3f] opacity-100'
                    : 'opacity-0'
                }`}
                title="Saque Equipo A"
              />
            </div>

            {/* Marcador + Sets */}
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5 sm:gap-2 font-display text-xl sm:text-2xl md:text-3xl font-extrabold leading-none text-white tabular-nums">
                <span className={localTeam === 'A' ? 'text-limefront' : 'text-white'}>
                  {state.scores.A}
                </span>
                <span className="text-slate-500 text-base">–</span>
                <span className={localTeam === 'B' ? 'text-limefront' : 'text-white'}>
                  {state.scores.B}
                </span>
              </div>

              {/* Pips de sets + modo competitivo + ping online */}
              <div className="flex items-center gap-2 mt-0.5 text-[9px] font-bold text-slate-400">
                {resolvePlayTier(state.config.playTier) === 'competitive' && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-300/45 text-amber-200 uppercase tracking-wider"
                    title="Modo Competitivo: personajes y raquetas solo cosméticos · ayudas visuales desactivadas"
                  >
                    <Trophy className="w-2.5 h-2.5" />
                    Comp
                  </span>
                )}
                {isBestOf3 ? (
                  <div className="flex items-center gap-1" title={`Sets ${state.setsWon.A}–${state.setsWon.B}`}>
                    <span className="flex gap-0.5">
                      {[0, 1].map((i) => (
                        <span
                          key={i}
                          className={`w-1.5 h-1.5 rounded-full ${
                            i < state.setsWon.A ? 'bg-limefront' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="flex gap-0.5">
                      {[0, 1].map((i) => (
                        <span
                          key={i}
                          className={`w-1.5 h-1.5 rounded-full ${
                            i < state.setsWon.B ? 'bg-orange-400' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                ) : (
                  <span className="uppercase tracking-wider">
                    {state.config.mode} · {state.setTarget}
                  </span>
                )}

                <span
                  className="inline-flex items-center gap-1 text-slate-300"
                  title={`Pelota ${activeBallDef.name} (${activeBallDef.diameterMm} mm) · ${activeBallDef.tagline}`}
                >
                  <BallIcon ballType={activeBallType} size="xs" />
                  <span className="hidden sm:inline">{activeBallDef.shortName}</span>
                </span>

                {(state.suddenDeath || (state.config.timeLimitSec ?? 0) > 0) && (() => {
                  const limit = state.config.timeLimitSec ?? 0;
                  const rem = Math.max(0, Math.ceil(limit - (state.elapsedMatchSec ?? 0)));
                  const mm = Math.floor(rem / 60);
                  const ss = String(rem % 60).padStart(2, '0');
                  return (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.2 rounded font-mono font-bold ${
                        state.suddenDeath
                          ? 'bg-rose-500/25 border border-rose-400/50 text-rose-200 animate-pulse'
                          : rem <= 30
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {state.suddenDeath ? 'MUERTE SÚBITA' : `${mm}:${ss}`}
                    </span>
                  );
                })()}

                {isOnline && (
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    {pingMs ?? '--'}ms
                  </span>
                )}
              </div>
            </div>

            {/* Equipo B */}
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full transition-opacity ${
                  state.servingTeam === 'B'
                    ? 'bg-orange-400 shadow-[0_0_8px_#fb923c] opacity-100'
                    : 'opacity-0'
                }`}
                title="Saque Equipo B"
              />
              <span className="hidden sm:inline font-display font-bold text-xs text-white max-w-[96px] truncate">
                {teamBLabel}
              </span>
              <AvatarBadge
                avatarId={teamBPlayers[0]?.avatarId ?? 1}
                size="sm"
                ringColor="#f97316"
              />
            </div>
          </div>
          )}

          {/* Telemetría mínima de rally (aparece solo en intercambio activo) */}
          {showSpeedChip && (
            <div className="mt-1.5 inline-flex items-center gap-2 px-3 py-0.5 rounded-full hud-glass text-[11px] font-bold text-white tabular-nums animate-pop-in">
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-3 h-3 text-cyan-300" />
                {state.lastShotSpeedKmh}
                <span className="text-[9px] font-medium text-slate-400">km/h</span>
              </span>
              {state.rallyCount >= 2 && (
                <>
                  <span className="text-slate-600">|</span>
                  <span className="inline-flex items-center gap-0.5 text-limefront">
                    <Flame className="w-3 h-3" />×{state.rallyCount}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Aviso breve de Remate o Salvada visible para todos los jugadores (incluyendo COM y rivales) */}
          {smashCallout && state.phase === 'rally' && (
            <div
              key={smashCallout.shotId}
              className={`mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full hud-glass border text-[11px] font-extrabold uppercase tracking-wider shadow-hud animate-pop-in ${
                smashCallout.kind === 'salvada'
                  ? 'border-cyan-300/80 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.4)]'
                  : smashCallout.isAlly
                    ? 'border-amber-300/80 text-amber-200 shadow-[0_0_18px_rgba(250,204,21,0.4)]'
                    : 'border-rose-400/85 text-rose-200 shadow-[0_0_18px_rgba(244,63,94,0.45)]'
              }`}
            >
              {smashCallout.kind === 'salvada' ? (
                <Shield className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
              ) : (
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    smashCallout.isAlly ? 'text-amber-300' : 'text-rose-400'
                  }`}
                />
              )}
              <span>{smashCallout.kind === 'salvada' ? '¡SALVADA!' : '¡REMATE!'}</span>
              <span className="text-white/75 font-semibold normal-case tracking-normal">
                {smashCallout.hitterName}
              </span>
              <span className="font-mono text-white tabular-nums">{smashCallout.speedKmh} km/h</span>
            </div>
          )}
        </div>

        {/* Derecha: Solo 3 botones icónicos (Cámara, Controles, Pausa) */}
        <div className="flex items-center justify-end gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCamera}
            className={`h-9 px-2.5 rounded-xl hud-glass flex items-center gap-1 text-[11px] font-extrabold transition ${
              cameraMode === 'first-person'
                ? 'text-cyan-200 border-cyan-400/55'
                : 'text-white hover:border-limefront/50'
            }`}
            title={cameraMode === 'first-person' ? 'Tercera persona (V)' : 'Primera persona (V)'}
            aria-label="Alternar vista de cámara"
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
            onClick={onOpenLeaderboard}
            className="w-9 h-9 rounded-xl hud-glass flex items-center justify-center text-amber-300 hover:text-amber-200 hover:border-amber-400/50 transition"
            title="Tabla del partido (mantén Tab)"
            aria-label="Ver tabla del partido"
          >
            <Trophy className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenControls}
            className="w-9 h-9 rounded-xl hud-glass flex items-center justify-center text-slate-200 hover:text-white hover:border-white/35 transition"
            title="Controles (H)"
            aria-label="Ver controles"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {canFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className={`w-9 h-9 rounded-xl hud-glass flex items-center justify-center transition ${
                isFullscreen
                  ? 'text-limefront border-limefront/50'
                  : 'text-slate-200 hover:text-white hover:border-white/35'
              }`}
              title={
                isFullscreen
                  ? 'Salir de pantalla completa (o mantén Esc)'
                  : supportsKeyboardLock
                    ? 'Pantalla completa (bloquea también Ctrl+W, Ctrl+T y atajos del navegador)'
                    : 'Pantalla completa'
              }
              aria-label="Alternar pantalla completa"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenPause}
            className="w-9 h-9 rounded-xl hud-glass flex items-center justify-center text-white hover:border-limefront/50 transition"
            title="Pausa (Esc)"
            aria-label="Pausa"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>
      )}

      {/* BANNER CENTRAL BREVE DE PUNTO / PASA (oculto en tutorial por fases) */}
      {!isTutorialMode && state.phase === 'point_over' && reasonMeta && (
        <div
          className={`my-auto mx-auto rounded-2xl text-center shadow-hud animate-pop-in ${
            isCompactMobile ? 'px-4 py-2 hud-glass-subtle' : 'px-7 py-4 hud-glass'
          }`}
        >
          <div className="flex items-center justify-center gap-2">
            {didIWinPoint ? (
              <Trophy className={`${isCompactMobile ? 'w-4 h-4' : 'w-6 h-6'} text-limefront shrink-0`} />
            ) : (
              <AlertTriangle className={`${isCompactMobile ? 'w-4 h-4' : 'w-6 h-6'} text-rose-400 shrink-0`} />
            )}
            <span
              className={`font-display font-extrabold italic tracking-tight ${
                isCompactMobile ? 'text-xl' : 'text-3xl md:text-4xl'
              } ${didIWinPoint ? 'text-limefront' : 'text-rose-400'}`}
            >
              {didIWinPoint ? '¡PUNTO!' : 'RIVAL'}
            </span>
          </div>
          <div className="mt-0.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/10 text-[10px] sm:text-xs font-semibold text-slate-100">
            {reasonMeta.title}
          </div>
        </div>
      )}

      {!isTutorialMode && state.phase === 'pasa_notice' && (
        <div
          className={`my-auto mx-auto rounded-2xl text-center shadow-hud animate-pop-in border border-amber-400/55 ${
            isCompactMobile ? 'px-4 py-2 hud-glass-subtle' : 'px-7 py-3.5 hud-glass'
          }`}
        >
          <div
            className={`flex items-center justify-center gap-2 text-amber-300 font-display font-extrabold italic ${
              isCompactMobile ? 'text-lg' : 'text-2xl md:text-3xl'
            }`}
          >
            <RotateCcw className={isCompactMobile ? 'w-4 h-4' : 'w-6 h-6'} />
            <span>PASA · 1 / 2</span>
          </div>
        </div>
      )}

      {/* FILA INFERIOR: Señales contextuales mínimas (cero muros de texto) */}
      <div
        className={`relative flex flex-col items-center gap-1 sm:gap-2 transition-all ${
          useCompactHud ? 'pb-1' : ''
        }`}
      >
        {/* En móvil HORIZONTAL y TABLET, la barra de saque/potencia va pegada al borde inferior central (hueco entre joystick y botones) */}
        {useCompactHud && !isPhonePortrait && renderMobileChargeStrip()}

        {/* Aviso 1P pelota atrás: solo icono + tecla */}
        {ballBehindInFP && !fpLook.lookingBack && (
          <div className="px-2.5 py-0.5 rounded-full bg-amber-500/25 border border-amber-300/65 backdrop-blur-md flex items-center gap-1.5 text-[11px] font-extrabold text-amber-100 animate-pulse">
            <RotateCcw className="w-3 h-3" />
            {touchControlsActive ? (
              <span>180°</span>
            ) : (
              <ActionGlyph action="lookBack" scheme={controlScheme} bindings={controlBindings} size="xs" />
            )}
          </div>
        )}

        {/* Medidor de potencia en RALLY (solo PC / escritorio; en móvil usa renderMobileChargeStrip) */}
        {!useCompactHud && assistsEnabled && isChargingRally && (
          <div className="w-52 sm:w-56 px-3 py-2 rounded-2xl hud-glass border border-amber-300/60 shadow-[0_0_20px_rgba(250,204,21,0.25)] animate-pop-in">
            <div className="flex items-center justify-between mb-1.5">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-extrabold ${
                  serveChargeState.side === 'backhand' ? 'text-cyan-300' : 'text-limefront'
                }`}
              >
                {serveChargeState.side === 'backhand' ? (
                  <ChevronLeft className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                {touchControlsActive ? (
                  <span className="uppercase">
                    {serveChargeState.side === 'backhand' ? 'Revés' : 'Derecha'}
                  </span>
                ) : (
                  <ActionGlyph
                    action={serveChargeState.side === 'backhand' ? 'backhand' : 'forehand'}
                    scheme={controlScheme}
                    bindings={controlBindings}
                    size="xs"
                  />
                )}
              </span>

              {localAimWall === 'left_wall' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-cyan-300">
                  <CornerUpLeft className="w-3 h-3" />
                  2P
                </span>
              )}

              <span className="font-mono text-[11px] font-extrabold text-white tabular-nums">
                {rallyPowerPct}%
              </span>
            </div>

            <div className="relative h-2.5 rounded-full overflow-hidden bg-slate-950/90 border border-white/15">
              <div className="absolute inset-0 flex opacity-25">
                <div className="w-[30%] bg-sky-400" />
                <div className="w-[38%] bg-lime-400" />
                <div className="w-[20%] bg-amber-400" />
                <div className="w-[12%] bg-rose-500" />
              </div>
              <div
                className="absolute inset-y-0 left-0"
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
              <div
                className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `calc(${rallyPowerPct}% - 2px)` }}
              />
            </div>
          </div>
        )}

        {/* Medidor de SAQUE (solo PC / escritorio; en móvil usa renderMobileChargeStrip) */}
        {!useCompactHud && assistsEnabled && isMyServe && (
          <div
            className={`${
              touchControlsActive ? 'w-48 max-w-[46vw] px-2.5 py-1.5' : 'w-64 max-w-[90vw] px-3.5 py-2.5'
            } rounded-2xl hud-glass border border-limefront/40 shadow-hud`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                {!touchControlsActive && (
                  <ActionGlyph
                    action={serveChargeState.side === 'backhand' ? 'backhand' : 'forehand'}
                    scheme={controlScheme}
                    bindings={controlBindings}
                    size="xs"
                  />
                )}
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-limefront">
                  Saque
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-200">
                {localAimX < -0.25 ? (
                  <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
                ) : localAimX > 0.25 ? (
                  <ArrowRight className="w-3.5 h-3.5 text-limefront" />
                ) : (
                  <ArrowUp className="w-3.5 h-3.5 text-white" />
                )}
                <span className="font-mono text-[11px] font-bold text-white tabular-nums">
                  {servePowerPct}%
                </span>
              </div>
            </div>

            <div className="relative h-3 rounded-full overflow-hidden bg-slate-950/90 border border-white/20">
              <div className="absolute inset-0 flex opacity-50">
                <div className="w-[25%] bg-rose-500" />
                <div className="w-[47%] bg-lime-400" />
                <div className="w-[18%] bg-cyan-400" />
                <div className="w-[10%] bg-orange-500" />
              </div>
              {serveChargeState.charging && (
                <div
                  className="absolute inset-y-0 left-0"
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
              <div
                className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `calc(${servePowerPct}% - 2px)` }}
              />
            </div>

            <div className="flex justify-between text-[10px] font-extrabold mt-1 px-1">
              <span className="text-rose-400" title="Falta">✕</span>
              <span className="text-lime-300" title="Seguro">✓</span>
              <span className="text-cyan-300" title="Perfecto">★</span>
              <span className="text-orange-400" title={state.config.ruleSet === 'olimpico' ? 'Pasa' : 'Máximo'}>
                ⚡
              </span>
            </div>
          </div>
        )}

        {/* Señales direccionales Revés ◀ / Efecto ↙ / Derecha ▶ (en móvil los propios botones destacan el lado) */}
        {!touchControlsActive &&
          assistsEnabled && (showSideCue || wrongSideActive || (effectActive && isMyTurn)) &&
          !isMyServe && (
          <div className="flex items-center gap-2">
            {/* Revés (Izquierda) */}
            <div
              className={`px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all duration-150 ${
                wrongSideActive && wrongSideExpected === 'backhand'
                  ? 'bg-rose-500/90 text-white border-white scale-110 animate-shake-x shadow-[0_0_20px_rgba(244,63,94,0.85)]'
                  : requiredSide === 'backhand'
                    ? 'bg-cyan-400/90 text-slate-950 border-white scale-105 shadow-[0_0_18px_rgba(34,211,238,0.65)]'
                    : requiredSide === 'either'
                      ? 'hud-glass text-cyan-200 border-cyan-400/40'
                      : 'bg-slate-950/45 text-slate-500 border-white/10 opacity-45'
              }`}
              title="Revés"
            >
              <ChevronLeft className="w-4 h-4 stroke-[3]" />
              <ActionGlyph action="backhand" scheme={controlScheme} bindings={controlBindings} size="xs" />
            </div>

            {/* Indicador de Efecto + activo (dirección según el lado del golpe) */}
            {effectActive && isMyTurn && (
              <div
                className="w-8 h-8 rounded-full bg-cyan-400/25 border border-cyan-300/80 text-cyan-200 flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.55)] animate-pop-in"
                title={
                  requiredSide === 'backhand'
                    ? 'Efecto + Revés (izquierda)'
                    : 'Efecto + Derecha (derecha)'
                }
              >
                {requiredSide === 'backhand' ? (
                  <ArrowDownLeft className="w-4 h-4 stroke-[2.6]" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 stroke-[2.6]" />
                )}
              </div>
            )}

            {/* Derecha */}
            <div
              className={`px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all duration-150 ${
                wrongSideActive && wrongSideExpected === 'forehand'
                  ? 'bg-rose-500/90 text-white border-white scale-110 animate-shake-x shadow-[0_0_20px_rgba(244,63,94,0.85)]'
                  : requiredSide === 'forehand'
                    ? 'bg-limefront text-slate-950 border-white scale-105 shadow-[0_0_18px_rgba(217,255,63,0.65)]'
                    : requiredSide === 'either'
                      ? 'hud-glass text-limefront border-limefront/40'
                      : 'bg-slate-950/45 text-slate-500 border-white/10 opacity-45'
              }`}
              title="Derecha"
            >
              <ActionGlyph action="forehand" scheme={controlScheme} bindings={controlBindings} size="xs" />
              <ChevronRight className="w-4 h-4 stroke-[3]" />
            </div>
          </div>
        )}

        {/* Estado contextual de Salto / Remate aéreo, Plancha o Recuperación vulnerable */}
        {isDiving && (
          <div className="px-3 py-1 rounded-full hud-glass border border-rose-400/80 text-rose-200 shadow-[0_0_18px_rgba(244,63,94,0.35)] flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider animate-pop-in">
            <Shield className="w-3.5 h-3.5 text-rose-300 stroke-[2.6]" />
            <span>Salvada en suelo</span>
          </div>
        )}

        {isJumping && !isDiving && (
          <div className="px-3 py-1 rounded-full hud-glass border border-amber-300/75 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.35)] flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider animate-pop-in">
            <ArrowUp className="w-3.5 h-3.5 text-amber-300 stroke-[2.8]" />
            <span>Remate Aéreo</span>
          </div>
        )}

        {isRecovering && !isJumping && !isDiving && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-full hud-glass border border-orange-400/70 shadow-[0_0_14px_rgba(249,115,22,0.3)] animate-pop-in">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-orange-300">
              {diveRecoveryRatio > 0.01 ? 'Levantándose' : 'Recuperando'}
            </span>
            <div className="w-16 h-1.5 rounded-full bg-slate-950/90 overflow-hidden border border-white/15">
              <div
                className={`h-full transition-all duration-75 ${
                  diveRecoveryRatio > 0.01
                    ? 'bg-gradient-to-r from-rose-500 to-orange-300'
                    : 'bg-gradient-to-r from-orange-500 to-amber-300'
                }`}
                style={{ width: `${Math.round(activeRecoveryRatio * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Barra de estamina CONTEXTUAL (invisible al 100%, marca central de 50% para salto) */}
        <div
          className={`flex items-center gap-2 px-2.5 py-1 rounded-full hud-glass transition-all duration-200 ${
            showStaminaBar
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 pointer-events-none'
          } ${
            jumpDenied
              ? 'border-amber-400/95 animate-shake-x shadow-[0_0_18px_rgba(251,191,36,0.55)]'
              : isExhausted
                ? 'border-rose-400/90 shadow-[0_0_16px_rgba(244,63,94,0.5)]'
                : isJumping
                  ? 'border-amber-300/80 shadow-[0_0_16px_rgba(250,204,21,0.4)]'
                  : isSprinting
                    ? 'border-cyan-300/80 shadow-[0_0_16px_rgba(34,211,238,0.4)]'
                    : 'border-white/20'
          }`}
        >
          <Zap
            className={`w-3.5 h-3.5 shrink-0 ${
              jumpDenied || isExhausted
                ? 'text-rose-400 animate-pulse'
                : isJumping
                  ? 'text-amber-300'
                  : isSprinting
                    ? 'text-cyan-300'
                    : 'text-limefront'
            }`}
          />
          <div className="relative w-32 h-2 rounded-full bg-slate-950/90 overflow-hidden border border-white/15">
            <div
              className="h-full transition-all duration-75"
              style={{
                width: `${staminaPct}%`,
                background: isExhausted
                  ? 'linear-gradient(90deg, #ef4444, #fb7185)'
                  : staminaPct < 50
                    ? 'linear-gradient(90deg, #f59e0b, #fde047)'
                    : isSprinting
                      ? 'linear-gradient(90deg, #0ea5e9, #67e8f9)'
                      : 'linear-gradient(90deg, #84cc16, #d9ff3f)',
              }}
            />
            {/* Marca del 50%: umbral mínimo de estamina para saltar */}
            <div
              className="absolute top-0 bottom-0 left-1/2 w-[1.5px] bg-white/55 pointer-events-none"
              title="50% mínimo para saltar"
            />
          </div>
        </div>

        {/* Indicador de raqueta equipada y stats en partida (oculto en táctil y tutorial) */}
        {localPlayer && !touchControlsActive && !isTutorialMode && (
          <div className="hidden sm:flex items-center gap-2 fixed bottom-4 left-5 px-2.5 py-1.5 rounded-xl hud-glass border border-white/15 pointer-events-none">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: localRacket.visual.accentCss }}
            />
            <div className="flex flex-col leading-none">
              <span className="text-[10px] font-extrabold text-white tracking-wide uppercase">
                {localRacket.name}{' '}
                <span className="text-slate-400 font-semibold">· {localRacket.style}</span>
              </span>
              <div className="flex items-center gap-1.5 mt-1 text-[8.5px] font-mono font-bold">
                {(
                  [
                    ['VEL', localRacket.deltas.speed],
                    ['POT', localRacket.deltas.power],
                    ['EST', localRacket.deltas.stamina],
                    ['CON', localRacket.deltas.control],
                  ] as const
                ).map(([lbl, d]) => (
                  <span
                    key={lbl}
                    className={
                      d > 0
                        ? 'text-emerald-300'
                        : d < 0
                          ? 'text-rose-300'
                          : 'text-slate-400'
                    }
                  >
                    {lbl}
                    {d > 0 ? `+${d}` : d}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Micro-pista discreta en esquina inferior derecha (solo en PC si showControlsHint está activo) */}
        {assistsEnabled && showControlsHint && !touchControlsActive && (
          <button
            type="button"
            onClick={onOpenControls}
            className="hidden md:inline-flex items-center gap-1.5 fixed bottom-4 right-5 px-2.5 py-1.5 rounded-full hud-glass text-[11px] text-slate-300 hover:text-white hover:border-white/35 transition pointer-events-auto"
            title="Abrir mapa de controles"
          >
            <ActionGlyph action="help" scheme={controlScheme} bindings={controlBindings} size="xs" />
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
