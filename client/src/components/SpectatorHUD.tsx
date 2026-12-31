import {
  POINT_REASON_LABELS,
  getBallDef,
  resolveBallType,
  type MatchState,
  type RoomState,
  type SpectatorCameraMode,
} from '@frontenis/shared';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Gauge,
  LogOut,
  Pause,
  Sparkles,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { useState } from 'react';
import { soundEngine } from '../lib/soundEngine';
import { AvatarBadge } from './AvatarBadge';
import { BallIcon } from './BallTypePicker';
import { KeyCap } from './InputGlyph';

interface SpectatorHUDProps {
  state: MatchState;
  room: RoomState | null;
  localPlayerId: string;
  pingMs: number | null;
  cameraMode: SpectatorCameraMode;
  activeAutoAngle: Exclude<SpectatorCameraMode, 'auto'>;
  onSelectCamera: (mode: SpectatorCameraMode) => void;
  onToggleQueueStatus: () => void;
  onOpenPause: () => void;
  onLeave: () => void;
}

const CAMERA_OPTIONS: Array<{ id: SpectatorCameraMode; label: string; keyHint: string }> = [
  { id: 'auto', label: 'Auto', keyHint: '1' },
  { id: 'stands', label: 'Gradas', keyHint: '2' },
  { id: 'tv', label: 'TV', keyHint: '3' },
  { id: 'frontis', label: 'Frontis', keyHint: '4' },
  { id: 'behind', label: 'Fondo', keyHint: '5' },
  { id: 'aerial', label: 'Aérea', keyHint: '6' },
  { id: 'ball', label: 'Pelota', keyHint: '7' },
];

const ANGLE_LABELS: Record<Exclude<SpectatorCameraMode, 'auto'>, string> = {
  stands: 'Gradas',
  tv: 'TV',
  frontis: 'Frontis',
  behind: 'Fondo',
  aerial: 'Aérea',
  ball: 'Pelota',
};

export function SpectatorHUD({
  state,
  room,
  localPlayerId,
  pingMs,
  cameraMode,
  activeAutoAngle,
  onSelectCamera,
  onToggleQueueStatus,
  onOpenPause,
  onLeave,
}: SpectatorHUDProps) {
  const [queueOpen, setQueueOpen] = useState(false);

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

  const queue = room?.queue ?? [];
  const waitingEntries = queue.filter((q) => q.inQueue);
  const myQueueEntry = queue.find((q) => q.player.id === localPlayerId);
  const myQueuePos = myQueueEntry?.inQueue
    ? waitingEntries.findIndex((q) => q.player.id === localPlayerId) + 1
    : null;
  const teamSize = state.config.mode === '2v2' ? 2 : 1;
  const isUpNext = myQueuePos !== null && myQueuePos <= teamSize;

  const reasonMeta = state.lastPointReason ? POINT_REASON_LABELS[state.lastPointReason] : null;
  const activeBallType = resolveBallType(state.config.ballType);
  const activeBallDef = getBallDef(activeBallType);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-1.5 sm:p-4 safe-area-inset">
      {/* Barra superior: Espectador + Marcador + Controles */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2 min-w-0">
        {/* Izquierda: Badge de espectador + posición en cola */}
        <div className="pointer-events-auto flex flex-col gap-1.5 min-w-0 max-w-[140px] sm:max-w-[260px]">
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full sm:rounded-xl hud-glass-subtle border border-cyan-400/35">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <Eye className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="hidden sm:inline font-display text-xs font-extrabold uppercase tracking-wider text-white">
              Espectador
            </span>
            {room && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-200 truncate">
                {room.code}
              </span>
            )}
          </div>

          {room?.allowQueue && (
            <div className="rounded-xl hud-glass p-2 space-y-1.5 shadow-hud">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  {myQueuePos !== null ? (
                    <>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold ${
                          isUpNext
                            ? 'bg-limefront text-slate-950'
                            : 'bg-cyan-400/20 text-cyan-200'
                        }`}
                      >
                        #{myQueuePos}
                      </span>
                      <span className={isUpNext ? 'text-limefront' : 'text-slate-200'}>
                        {isUpNext ? '¡Sigues tú!' : 'En cola'}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">Solo viendo</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onToggleQueueStatus();
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition ${
                    myQueueEntry?.inQueue
                      ? 'bg-white/10 hover:bg-rose-500/25 text-slate-200 hover:text-rose-200'
                      : 'bg-limefront hover:brightness-110 text-slate-950'
                  }`}
                >
                  {myQueueEntry?.inQueue ? 'Salir cola' : 'Pedir turno'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setQueueOpen((v) => !v);
                }}
                className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-300 hover:text-white pt-1 border-t border-white/10"
              >
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3 h-3 text-cyan-300" />
                  Cola: {waitingEntries.length} · Sala: {room.slots.filter((s) => !s.isBot && s.player).length + queue.length}/{room.maxOccupancy}
                </span>
                {queueOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {queueOpen && (
                <div className="pt-1 space-y-1 max-h-40 overflow-y-auto scroll-thin">
                  {queue.length === 0 ? (
                    <div className="text-[10px] text-slate-500 py-1">Nadie más en gradas</div>
                  ) : (
                    queue.map((entry) => {
                      const pos = entry.inQueue
                        ? waitingEntries.findIndex((w) => w.player.id === entry.player.id) + 1
                        : null;
                      const nextBadge = pos !== null && pos <= teamSize;
                      return (
                        <div
                          key={entry.player.id}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg text-[11px] ${
                            entry.player.id === localPlayerId
                              ? 'bg-cyan-500/20 border border-cyan-400/35'
                              : 'bg-white/5'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <AvatarBadge avatarId={entry.player.avatarId} size="sm" />
                            <span className="truncate font-semibold text-white">
                              {entry.player.nickname}
                            </span>
                          </div>
                          {pos !== null ? (
                            <span
                              className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                nextBadge
                                  ? 'bg-limefront/25 text-limefront'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              #{pos}
                            </span>
                          ) : (
                            <span className="text-[9px] uppercase text-slate-400 shrink-0">
                              Gradas
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Centro: Marcador de transmisión */}
        <div className="flex flex-col items-center gap-1 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-3 px-2.5 sm:px-4 py-1 sm:py-2 rounded-full sm:rounded-2xl hud-glass-subtle">
            <div className="hidden sm:block text-right min-w-[72px] sm:min-w-[100px]">
              <div className="text-[10px] sm:text-xs font-bold text-limefront truncate">
                {teamALabel}
              </div>
              <div className="text-[9px] font-mono text-slate-400">
                SETS {state.setsWon.A}
              </div>
            </div>

            <div className="flex items-center gap-1.5 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full sm:rounded-xl sm:bg-white/5 sm:border sm:border-white/10 font-display text-base sm:text-2xl font-extrabold tabular-nums">
              <span className={state.servingTeam === 'A' ? 'text-limefront' : 'text-white'}>
                {state.scores.A}
              </span>
              <span className="text-slate-500 text-xs sm:text-sm">–</span>
              <span className={state.servingTeam === 'B' ? 'text-orange-400' : 'text-white'}>
                {state.scores.B}
              </span>
            </div>

            <div className="hidden sm:block text-left min-w-[72px] sm:min-w-[100px]">
              <div className="text-[10px] sm:text-xs font-bold text-orange-300 truncate">
                {teamBLabel}
              </div>
              <div className="text-[9px] font-mono text-slate-400">
                SETS {state.setsWon.B}
              </div>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 px-2.5 py-0.5 rounded-full hud-glass-subtle text-[10px] font-mono text-slate-300">
            <span className="uppercase text-slate-400">{state.config.mode}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <BallIcon ballType={activeBallType} size="xs" />
              {activeBallDef.shortName}
            </span>
            {(state.suddenDeath || (state.config.timeLimitSec ?? 0) > 0) && (() => {
              const limit = state.config.timeLimitSec ?? 0;
              const rem = Math.max(0, Math.ceil(limit - (state.elapsedMatchSec ?? 0)));
              const mm = Math.floor(rem / 60);
              const ss = String(rem % 60).padStart(2, '0');
              return (
                <>
                  <span>·</span>
                  <span className={state.suddenDeath ? 'text-rose-300 font-bold animate-pulse' : rem <= 30 ? 'text-amber-300 font-bold' : 'text-slate-200'}>
                    {state.suddenDeath ? 'MUERTE SÚBITA' : `${mm}:${ss}`}
                  </span>
                </>
              );
            })()}
            {state.rallyCount > 0 && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5 text-cyan-300">
                  <Flame className="w-3 h-3" /> ×{state.rallyCount}
                </span>
              </>
            )}
            {state.lastShotSpeedKmh > 0 && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5 text-limefront">
                  <Gauge className="w-3 h-3" /> {state.lastShotSpeedKmh} km/h
                </span>
              </>
            )}
            {pingMs !== null && (
              <>
                <span>·</span>
                <span className="text-emerald-300">{pingMs}ms</span>
              </>
            )}
          </div>

          {state.phase === 'point_over' && reasonMeta && state.lastPointWinner && (
            <div className="mt-1 px-3.5 py-1.5 rounded-xl hud-glass border border-limefront/40 text-center animate-pop-in">
              <div className="font-display text-xs sm:text-sm font-extrabold uppercase text-limefront">
                Punto Equipo {state.lastPointWinner} · {reasonMeta.title}
              </div>
            </div>
          )}
        </div>

        {/* Derecha: Pausa y Salir */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenPause();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full sm:rounded-xl hud-glass-subtle hover:bg-slate-900/70 text-white flex items-center justify-center transition"
            title="Pausa / Ajustes"
            aria-label="Pausa"
          >
            <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onLeave();
            }}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-full sm:rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 backdrop-blur-md transition"
            title="Salir de la sala"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </div>

      {/* Barra inferior: Selector de cámaras de espectador */}
      <div className="flex flex-col items-center gap-1 max-w-full">
        <div className="pointer-events-auto flex items-center gap-1 px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-full sm:rounded-2xl hud-glass-subtle max-w-full overflow-x-auto scroll-thin">
          <div className="hidden sm:flex items-center gap-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
            {cameraMode === 'auto' ? (
              <Sparkles className="w-3.5 h-3.5 text-limefront" />
            ) : (
              <Video className="w-3.5 h-3.5 text-cyan-300" />
            )}
            <span>
              {cameraMode === 'auto' ? `Auto · ${ANGLE_LABELS[activeAutoAngle]}` : 'Cámara'}
            </span>
          </div>

          {CAMERA_OPTIONS.map((opt) => {
            const selected = cameraMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onSelectCamera(opt.id);
                }}
                className={`px-2 sm:px-2.5 py-1 rounded-full sm:rounded-xl text-[10px] sm:text-[11px] font-bold flex items-center gap-1 shrink-0 transition ${
                  selected
                    ? 'bg-limefront text-slate-950 shadow-sm'
                    : 'bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white'
                }`}
              >
                {opt.id === 'stands' && <Camera className="w-3 h-3" />}
                {opt.id === 'auto' && <Sparkles className="w-3 h-3" />}
                <span>{opt.label}</span>
                <span
                  className={`hidden md:inline font-mono text-[9px] ${
                    selected ? 'text-slate-800' : 'text-slate-500'
                  }`}
                >
                  {opt.keyHint}
                </span>
              </button>
            );
          })}
        </div>

        <div className="hidden lg:flex text-[10px] text-slate-300 hud-glass-subtle px-2.5 py-1 rounded-full items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <KeyCap label="C" size="xs" />
            <span>Cámara</span>
          </span>
          <span className="text-slate-500">·</span>
          <span className="inline-flex items-center gap-1">
            <KeyCap label="1–7" size="xs" />
            <span>Ángulo</span>
          </span>
          {myQueueEntry?.inQueue && (
            <span className="inline-flex items-center gap-1 text-limefront font-semibold">
              <UserCheck className="w-3 h-3" />
              En cola
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
