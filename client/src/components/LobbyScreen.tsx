import type {
  GameMode,
  MatchConfig,
  MatchFormat,
  PlayerProfile,
  RoomState,
  RoomSummary,
  RuleSet,
} from '@frontenis/shared';
import {
  ArrowLeft,
  Bot,
  Copy,
  Check,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  Users,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AvatarBadge } from './AvatarBadge';
import { soundEngine } from '../lib/soundEngine';

interface LobbyScreenProps {
  profile: PlayerProfile;
  room: RoomState | null;
  rooms: RoomSummary[];
  serverOnline: boolean;
  errorMsg: string | null;
  onRefreshRooms: () => void;
  onCreateRoom: (config: MatchConfig, isPublic: boolean) => void;
  onJoinRoom: (code: string) => void;
  onQuickMatch: (mode: GameMode) => void;
  onLeaveRoom: () => void;
  onSwitchTeam: (targetSlot?: number) => void;
  onToggleBot: (slotIndex: number) => void;
  onUpdateConfig: (partial: Partial<MatchConfig>) => void;
  onStartMatch: () => void;
  onBack: () => void;
}

export function LobbyScreen({
  profile,
  room,
  rooms,
  serverOnline,
  errorMsg,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onQuickMatch,
  onLeaveRoom,
  onSwitchTeam,
  onToggleBot,
  onUpdateConfig,
  onStartMatch,
  onBack,
}: LobbyScreenProps) {
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState<GameMode>('1v1');
  const [ruleSet, setRuleSet] = useState<RuleSet>('olimpico');
  const [format, setFormat] = useState<MatchFormat>('quick7');
  const [isPublic, setIsPublic] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!room) {
      onRefreshRooms();
    }
  }, [room, onRefreshRooms]);

  const copyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    soundEngine.playUiClick();
    setTimeout(() => setCopied(false), 1600);
  };

  if (room) {
    const isHost = room.hostId === profile.id;
    const teamASlots = room.slots.filter((s) => s.team === 'A');
    const teamBSlots = room.slots.filter((s) => s.team === 'B');

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
        <div className="w-full max-w-3xl rounded-2xl hud-glass p-6 shadow-hud animate-pop-in">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onLeaveRoom();
                }}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  Sala Online
                  <span className="px-2.5 py-0.5 rounded-lg bg-limefront/20 text-limefront font-mono text-base tracking-widest">
                    {room.code}
                  </span>
                </h2>
                <p className="text-xs text-slate-300">
                  {room.config.mode === '2v2' ? 'Dúos (2 vs 2)' : 'Solos (1 vs 1)'} ·{' '}
                  {room.config.ruleSet === 'olimpico' ? 'Olímpico' : 'Preolímpico'} ·{' '}
                  {room.config.format === 'official_bo3'
                    ? 'Oficial 15/15/10'
                    : room.config.format === 'set15'
                      ? 'Set a 15'
                      : 'Rápido a 7'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={copyCode}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-2 transition"
            >
              {copied ? <Check className="w-4 h-4 text-limefront" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Código copiado' : 'Copiar código'}
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          {/* Configuración rápida para anfitrión */}
          {isHost && (
            <div className="flex flex-wrap gap-2 mb-4 p-3 rounded-xl bg-slate-900/60 border border-white/10 text-xs">
              <div className="flex items-center gap-1">
                {(['1v1', '2v2'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateConfig({ mode: m })}
                    className={`px-2.5 py-1 rounded-lg font-bold transition ${
                      room.config.mode === m
                        ? 'bg-limefront text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {(['olimpico', 'preolimpico'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onUpdateConfig({ ruleSet: r })}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                      room.config.ruleSet === r
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {r === 'olimpico' ? 'Olímpico' : 'Preolímpico'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {([
                  { id: 'quick7', label: 'A 7' },
                  { id: 'set15', label: 'A 15' },
                  { id: 'official_bo3', label: '15/15/10' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onUpdateConfig({ format: f.id })}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                      room.config.format === f.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Equipos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {([
              { label: 'Equipo A', color: 'border-limefront/40', slots: teamASlots, badge: 'text-limefront' },
              { label: 'Equipo B', color: 'border-orange-400/40', slots: teamBSlots, badge: 'text-orange-300' },
            ] as const).map((teamCol) => (
              <div key={teamCol.label} className={`rounded-xl bg-slate-900/60 border ${teamCol.color} p-4`}>
                <div className={`font-display font-bold text-sm mb-3 ${teamCol.badge}`}>
                  {teamCol.label}
                </div>
                <div className="space-y-2.5">
                  {teamCol.slots.map((slot) => (
                    <div
                      key={slot.slotIndex}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {slot.player ? (
                          <>
                            <AvatarBadge
                              avatarId={slot.player.avatarId}
                              size="sm"
                              ringColor={slot.isBot ? '#38bdf8' : slot.team === 'A' ? '#d9ff3f' : '#fb923c'}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                                {slot.player.nickname}
                                {slot.player.id === room.hostId && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-limefront/20 text-limefront">
                                    HOST
                                  </span>
                                )}
                                {slot.isBot && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300">
                                    COM
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                                {slot.role === 'solo' ? 'Jugador' : slot.role}
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-slate-400 italic py-1.5 pl-1">
                            Espacio libre ({slot.role === 'solo' ? 'jugador' : slot.role})
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!slot.player && (
                          <button
                            type="button"
                            onClick={() => onSwitchTeam(slot.slotIndex)}
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs"
                            title="Moverme aquí"
                          >
                            <Repeat2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isHost && (!slot.player || slot.isBot) && (
                          <button
                            type="button"
                            onClick={() => onToggleBot(slot.slotIndex)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                              slot.isBot
                                ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                                : 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30'
                            }`}
                          >
                            <Bot className="w-3 h-3" />
                            {slot.isBot ? 'Quitar' : '+ COM'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-300">
              Los espacios vacíos se rellenan automáticamente con COM al iniciar.
            </p>
            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onStartMatch();
                }}
                className="px-6 py-3 rounded-xl bg-limefront hover:brightness-110 text-slate-950 font-display font-bold text-sm flex items-center gap-2 transition"
              >
                <Play className="w-4 h-4 fill-current" />
                Iniciar partida
              </button>
            ) : (
              <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 font-medium">
                Esperando a que el anfitrión inicie...
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Vista principal del lobby: crear / unirse / salas públicas
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl hud-glass p-6 shadow-hud animate-pop-in">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onBack();
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Multijugador Online</h2>
              <p className="text-xs text-slate-300">
                {serverOnline
                  ? 'Conectado al servidor Socket.IO · Salas 1 vs 1 y 2 vs 2'
                  : 'Sin conexión al servidor. Asegúrate de correr el backend en :3001.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onRefreshRooms();
            }}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Columna izquierda: Crear sala */}
          <div className="rounded-xl bg-slate-900/65 border border-white/10 p-4 space-y-3.5">
            <div className="flex items-center gap-2 font-display font-bold text-white">
              <Plus className="w-4 h-4 text-limefront" />
              Crear nueva sala
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['1v1', '2v2'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`py-2.5 rounded-xl border font-bold text-xs transition ${
                    mode === m
                      ? 'border-limefront bg-limefront/15 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  {m === '1v1' ? 'Solos (1 vs 1)' : 'Dúos (2 vs 2)'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['olimpico', 'preolimpico'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRuleSet(r)}
                  className={`py-2 rounded-xl border font-semibold text-xs transition ${
                    ruleSet === r
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  {r === 'olimpico' ? 'Olímpico (C5)' : 'Preolímpico (C3)'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'quick7', label: 'A 7' },
                { id: 'set15', label: 'Set 15' },
                { id: 'official_bo3', label: '15/15/10' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`py-2 rounded-xl border font-semibold text-xs transition ${
                    format === f.id
                      ? 'border-amber-400 bg-amber-400/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
              <span>Mostrar en lista pública</span>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="accent-[#d9ff3f] w-4 h-4"
              />
            </label>

            <button
              type="button"
              disabled={!serverOnline}
              onClick={() =>
                onCreateRoom({ mode, ruleSet, format, botDifficulty: 'medio' }, isPublic)
              }
              className="w-full py-3 rounded-xl bg-limefront disabled:opacity-40 text-slate-950 font-display font-bold text-sm hover:brightness-110 transition"
            >
              Crear sala
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={!serverOnline}
                onClick={() => onQuickMatch('1v1')}
                className="py-2.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-cyan-500/30 disabled:opacity-40 transition"
              >
                <Zap className="w-3.5 h-3.5" />
                Rápida 1v1
              </button>
              <button
                type="button"
                disabled={!serverOnline}
                onClick={() => onQuickMatch('2v2')}
                className="py-2.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-cyan-500/30 disabled:opacity-40 transition"
              >
                <Users className="w-3.5 h-3.5" />
                Rápida 2v2
              </button>
            </div>
          </div>

          {/* Columna derecha: Unirse por código + lista pública */}
          <div className="rounded-xl bg-slate-900/65 border border-white/10 p-4 flex flex-col gap-4">
            <div>
              <div className="font-display font-bold text-white text-sm mb-2">
                Entrar con código de sala
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim().length >= 3) onJoinRoom(joinCode);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="EJ. AB7K2"
                  className="flex-1 rounded-xl bg-slate-950/90 border border-white/15 px-3 py-2.5 text-sm font-mono uppercase text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
                />
                <button
                  type="submit"
                  disabled={!serverOnline || joinCode.trim().length < 3}
                  className="px-4 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white font-bold text-xs transition"
                >
                  Entrar
                </button>
              </form>
            </div>

            <div className="flex-1 min-h-[170px] flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-bold text-white text-sm">Salas públicas</span>
                <span className="text-[11px] text-slate-400">{rooms.length} disponibles</span>
              </div>
              {rooms.length === 0 ? (
                <div className="flex-1 rounded-xl border border-dashed border-white/15 flex items-center justify-center text-xs text-slate-400 text-center p-4">
                  No hay salas públicas abiertas ahora. ¡Crea una o usa Partida Rápida!
                </div>
              ) : (
                <div className="space-y-2 overflow-y-auto max-h-56 pr-1">
                  {rooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white/5 border border-white/10"
                    >
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          {r.hostName}
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-limefront/20 text-limefront">
                            {r.code}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5">
                          {r.mode.toUpperCase()} · {r.ruleSet === 'olimpico' ? 'Olímpico' : 'Preolímpico'} ·{' '}
                          {r.humanCount}/{r.maxPlayers}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.code)}
                        className="px-3 py-1.5 rounded-lg bg-limefront text-slate-950 text-xs font-bold hover:brightness-110 transition"
                      >
                        Unirse
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
