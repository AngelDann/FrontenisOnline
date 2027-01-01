import {
  BALL_ROSTER,
  MATCH_TIME_LIMIT_OPTIONS,
  getBallDef,
  getCharacterDef,
  getRacketDef,
  resolveBallType,
  resolveCourtThemeId,
  resolveCharacterId,
  resolvePlayTier,
  type BallType,
  type CharacterId,
  type GameMode,
  type MatchConfig,
  type MatchFormat,
  type PlayTier,
  type PlayerProfile,
  type RoomChatMessage,
  type RoomState,
  type RoomSummary,
  type RuleSet,
} from '@frontenis/shared';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Eye,
  Globe,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { loadSessionState, patchSessionState } from '../lib/sessionState';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme } from '../lib/storage';
import { AvatarBadge } from './AvatarBadge';
import { BallIcon, BallTypePicker } from './BallTypePicker';
import { CourtThemePicker } from './CourtThemePicker';
import { ToggleSwitch } from './InputGlyph';
import type { LoadoutTab } from './LoadoutScreen';
import { RoomChat } from './RoomChat';
import { NoAssistsToggle } from './NoAssistsToggle';
import { PlayTierPicker } from './PlayTierPicker';

interface LobbyScreenProps {
  profile: PlayerProfile;
  courtTheme: CourtTheme;
  playTier: PlayTier;
  onChangePlayTier: (tier: PlayTier) => void;
  onOpenTierInfo: () => void;
  noAssists: boolean;
  onChangeNoAssists: (value: boolean) => void;
  room: RoomState | null;
  rooms: RoomSummary[];
  serverOnline: boolean;
  errorMsg: string | null;
  onRefreshRooms: () => void;
  onCreateRoom: (
    config: MatchConfig,
    isPublic: boolean,
    allowQueue: boolean,
    maxOccupancy: number,
  ) => void;
  onJoinRoom: (code: string) => void;
  onQuickMatch: (mode: GameMode) => void;
  onLeaveRoom: () => void;
  onSwitchTeam: (targetSlot?: number) => void;
  onToggleBot: (slotIndex: number) => void;
  onUpdateConfig: (partial: Partial<MatchConfig>) => void;
  onUpdateSettings: (settings: { allowQueue?: boolean; maxOccupancy?: number }) => void;
  onMoveToQueue: () => void;
  onToggleQueueStatus: () => void;
  chatMessages: RoomChatMessage[];
  onSendChat: (text: string) => void;
  onOpenLoadout: (tab?: LoadoutTab) => void;
  onStartMatch: () => void;
  onBack: () => void;
}

export function LobbyScreen({
  profile,
  courtTheme,
  playTier,
  onChangePlayTier,
  onOpenTierInfo,
  noAssists,
  onChangeNoAssists,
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
  onUpdateSettings,
  onMoveToQueue,
  onToggleQueueStatus,
  chatMessages,
  onSendChat,
  onOpenLoadout,
  onStartMatch,
  onBack,
}: LobbyScreenProps) {
  const myChar = getCharacterDef(profile.characterId);
  const myRacket = getRacketDef(profile.racketId);
  const myCourt = getCourtThemeInfo(courtTheme);
  const [initialDraft] = useState(() => loadSessionState().lobbyDraft);
  const [joinCode, setJoinCode] = useState(initialDraft.joinCode);
  const [mode, setMode] = useState<GameMode>(initialDraft.mode);
  const [ruleSet, setRuleSet] = useState<RuleSet>(initialDraft.ruleSet);
  const [ballType, setBallType] = useState<BallType>(resolveBallType(initialDraft.ballType));
  const [newRoomCourt, setNewRoomCourt] = useState<CourtTheme>(courtTheme);
  const [format, setFormat] = useState<MatchFormat>(initialDraft.format);
  const [timeLimitSec, setTimeLimitSec] = useState<number>(initialDraft.timeLimitSec);
  const [isPublic, setIsPublic] = useState(initialDraft.isPublic);
  const [allowQueue, setAllowQueue] = useState(initialDraft.allowQueue);
  const [maxOccupancy, setMaxOccupancy] = useState(initialDraft.maxOccupancy);
  const [copied, setCopied] = useState(false);
  const [showAdvancedCreate, setShowAdvancedCreate] = useState(false);
  const [roomConfigOpen, setRoomConfigOpen] = useState(false);
  const [roomSideTab, setRoomSideTab] = useState<'chat' | 'queue'>('chat');

  useEffect(() => {
    patchSessionState({
      lobbyDraft: {
        mode,
        ruleSet,
        ballType,
        format,
        timeLimitSec,
        isPublic,
        allowQueue,
        maxOccupancy,
        joinCode,
      },
    });
  }, [mode, ruleSet, ballType, format, timeLimitSec, isPublic, allowQueue, maxOccupancy, joinCode]);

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
    const roomPlayTier = resolvePlayTier(room.config.playTier);
    const isRoomCompetitive = roomPlayTier === 'competitive';
    const teamASlots = room.slots.filter((s) => s.team === 'A');
    const teamBSlots = room.slots.filter((s) => s.team === 'B');

    // Detectar personajes repetidos en equipos distintos (silueta azul/roja) o mismo equipo (uno opaco)
    const charTeams = new Map<CharacterId, Set<'A' | 'B'>>();
    const sameTeamDupIds = new Set<string>();
    const byTeamChar = new Map<string, Array<{ id: string; isLocal: boolean }>>();

    for (const s of room.slots) {
      if (!s.player) continue;
      const cid = resolveCharacterId(s.player.characterId);
      let teams = charTeams.get(cid);
      if (!teams) {
        teams = new Set();
        charTeams.set(cid, teams);
      }
      teams.add(s.team);

      const key = `${s.team}:${cid}`;
      let list = byTeamChar.get(key);
      if (!list) {
        list = [];
        byTeamChar.set(key, list);
      }
      list.push({ id: s.player.id, isLocal: s.player.id === profile.id });
    }

    for (const list of byTeamChar.values()) {
      if (list.length > 1) {
        const sorted = [...list].sort((a, b) => Number(b.isLocal) - Number(a.isLocal));
        for (let i = 1; i < sorted.length; i++) {
          sameTeamDupIds.add(sorted[i].id);
        }
      }
    }

    const showQueueTab = room.allowQueue || isHost;
    const activeSideTab = showQueueTab ? roomSideTab : 'chat';
    const roomHumanCount = room.slots.filter((s) => !s.isBot && s.player).length + room.queue.length;
    const roomFormatLabel =
      room.config.format === 'official_bo3'
        ? 'BO3'
        : room.config.format === 'set15'
          ? '15'
          : '7';
    const roomBallDef = getBallDef(room.config.ballType);

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-4 safe-area-inset">
        <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in space-y-3.5">
          {/* Cabecera limpia de sala */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onLeaveRoom();
                }}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center justify-center transition"
                aria-label="Salir de la sala"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 rounded-xl bg-limefront/20 border border-limefront/40 text-limefront font-mono font-extrabold text-base tracking-widest">
                {room.code}
              </span>
              <button
                type="button"
                onClick={copyCode}
                className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition"
                title="Copiar código"
                aria-label="Copiar código"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-limefront" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Resumen compacto de config + botón Ajustes (solo host) */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <PlayTierPicker
                value={roomPlayTier}
                onChange={() => {}}
                onOpenInfo={onOpenTierInfo}
                compact
                readOnly
              />
              <span className="px-2 py-1 rounded-lg bg-white/10 font-mono font-bold text-white uppercase">
                {room.config.mode}
              </span>
              <span className="px-2 py-1 rounded-lg bg-cyan-400/15 text-cyan-200 font-mono font-bold">
                {room.config.ruleSet === 'olimpico' ? 'C5' : 'C3'}
              </span>
              <span className="px-2 py-1 rounded-lg bg-amber-400/15 text-amber-200 font-mono font-bold">
                {roomFormatLabel}
              </span>
              {(room.config.timeLimitSec ?? 0) > 0 && (
                <span className="px-2 py-1 rounded-lg bg-emerald-400/15 text-emerald-200 font-mono font-bold">
                  {Math.round((room.config.timeLimitSec ?? 0) / 60)}m
                </span>
              )}
              <span className="px-2 py-1 rounded-lg bg-white/10 text-white font-bold inline-flex items-center gap-1">
                <BallIcon ballType={resolveBallType(room.config.ballType)} size="xs" />
                <span className="hidden sm:inline">{roomBallDef.shortName}</span>
              </span>
              <span
                className="px-2 py-1 rounded-lg bg-white/10 text-white font-bold inline-flex items-center gap-1.5"
                title={`Cancha de la sala: ${getCourtThemeInfo(resolveCourtThemeId(room.config.courtTheme)).label}`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: getCourtThemeInfo(resolveCourtThemeId(room.config.courtTheme)).accent,
                  }}
                />
                <span className="truncate max-w-[78px] sm:max-w-none">
                  {getCourtThemeInfo(resolveCourtThemeId(room.config.courtTheme)).label}
                </span>
              </span>
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setRoomConfigOpen((v) => !v);
                  }}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition ${
                    roomConfigOpen
                      ? 'bg-limefront text-slate-950 border-limefront'
                      : 'bg-white/10 hover:bg-white/15 text-white border-white/15'
                  }`}
                  aria-expanded={roomConfigOpen}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Ajustes</span>
                </button>
              )}
            </div>
          </div>

          {/* Panel plegable de configuración del host */}
          {isHost && roomConfigOpen && (
            <div className="rounded-xl bg-slate-900/75 border border-white/15 p-3.5 space-y-3 animate-pop-in">
              <PlayTierPicker
                value={roomPlayTier}
                onChange={(tier) => {
                  onChangePlayTier(tier);
                  onUpdateConfig({ playTier: tier });
                }}
                onOpenInfo={onOpenTierInfo}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Modo
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 mt-1">
                    {(['1v1', '2v2'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          onUpdateConfig({ mode: m });
                        }}
                        className={`py-1.5 rounded-lg font-bold text-xs uppercase transition ${
                          room.config.mode === m
                            ? 'bg-limefront text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Saque
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 mt-1">
                    {(['olimpico', 'preolimpico'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          onUpdateConfig({ ruleSet: r });
                        }}
                        className={`py-1.5 rounded-lg font-bold text-xs transition ${
                          room.config.ruleSet === r
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                        title={r === 'olimpico' ? 'Olímpico (C5)' : 'Preolímpico (C3)'}
                      >
                        {r === 'olimpico' ? 'C5' : 'C3'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Formato
                  </span>
                  <div className="grid grid-cols-3 gap-1 mt-1">
                    {(
                      [
                        { id: 'quick7', label: '7' },
                        { id: 'set15', label: '15' },
                        { id: 'official_bo3', label: 'BO3' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          onUpdateConfig({ format: f.id });
                        }}
                        className={`py-1.5 rounded-lg font-bold text-xs transition ${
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tiempo límite
                  </span>
                  <div className="grid grid-cols-5 gap-1 mt-1">
                    {MATCH_TIME_LIMIT_OPTIONS.map((opt) => {
                      const active = (room.config.timeLimitSec ?? 0) === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            onUpdateConfig({ timeLimitSec: opt.value });
                          }}
                          className={`py-1.5 rounded-lg font-bold text-[11px] transition ${
                            active
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-white/5 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {opt.value === 0 ? '∞' : opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Pelota
                  </span>
                  <div className="grid grid-cols-3 gap-1 mt-1">
                    {BALL_ROSTER.map((b) => {
                      const active = resolveBallType(room.config.ballType) === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            onUpdateConfig({ ballType: b.id });
                          }}
                          className={`py-1.5 px-1.5 rounded-lg font-bold text-[11px] inline-flex items-center justify-center gap-1 transition border ${
                            active
                              ? 'bg-white/15 text-white border-white/35'
                              : 'bg-white/5 text-slate-400 hover:bg-white/10 border-transparent'
                          }`}
                          title={`${b.name} (${b.diameterMm} mm)`}
                        >
                          <BallIcon ballType={b.id} size="xs" />
                          <span className="truncate">{b.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Cancha de la sala
                </span>
                <div className="mt-1">
                  <CourtThemePicker
                    value={resolveCourtThemeId(room.config.courtTheme)}
                    onChange={(nextTheme) => {
                      soundEngine.playUiClick();
                      onUpdateConfig({ courtTheme: nextTheme });
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {isRoomCompetitive && (
            <div className="px-3 py-2 rounded-xl bg-amber-400/12 border border-amber-300/40 text-amber-100 text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 min-w-0 font-semibold">
                <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">Competitivo · solo cosmético · sin ayudas</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenTierInfo();
                }}
                className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline shrink-0"
              >
                Info
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          {/* Equipos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(
              [
                { label: 'Equipo A', color: 'border-limefront/40', slots: teamASlots, badge: 'text-limefront' },
                { label: 'Equipo B', color: 'border-orange-400/40', slots: teamBSlots, badge: 'text-orange-300' },
              ] as const
            ).map((teamCol) => (
              <div
                key={teamCol.label}
                className={`rounded-xl bg-slate-900/65 border ${teamCol.color} p-3`}
              >
                <div className={`font-display font-bold text-xs uppercase tracking-wider mb-2 ${teamCol.badge}`}>
                  {teamCol.label}
                </div>
                <div className="space-y-2">
                  {teamCol.slots.map((slot) => {
                    const RoleIcon =
                      slot.role === 'delantero'
                        ? Swords
                        : slot.role === 'zaguero'
                          ? Shield
                          : User;
                    const charDef = slot.player ? getCharacterDef(slot.player.characterId) : null;
                    const racketDef = slot.player ? getRacketDef(slot.player.racketId) : null;
                    const hasCrossTeamDup = Boolean(
                      slot.player && (charTeams.get(resolveCharacterId(slot.player.characterId))?.size ?? 0) > 1,
                    );
                    const isMutedDup = Boolean(slot.player && sameTeamDupIds.has(slot.player.id));

                    return (
                      <div
                        key={slot.slotIndex}
                        className={`flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5 border transition ${
                          hasCrossTeamDup
                            ? slot.team === 'A'
                              ? 'border-blue-400/70'
                              : 'border-rose-400/70'
                            : 'border-white/10'
                        } ${isMutedDup ? 'opacity-65' : ''}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {slot.player && charDef && racketDef ? (
                            <>
                              <AvatarBadge
                                avatarId={slot.player.avatarId}
                                size="sm"
                                ringColor={
                                  hasCrossTeamDup
                                    ? slot.team === 'A'
                                      ? '#3b82f6'
                                      : '#ef4444'
                                    : slot.isBot
                                      ? '#38bdf8'
                                      : slot.team === 'A'
                                        ? '#d9ff3f'
                                        : '#fb923c'
                                }
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                                  <span className="truncate">{slot.player.nickname}</span>
                                  {slot.player.id === room.hostId && (
                                    <Crown className="w-3.5 h-3.5 text-limefront shrink-0" />
                                  )}
                                  {slot.isBot && (
                                    <Bot className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-300 mt-0.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: charDef.accentColor }}
                                    />
                                    <span>{charDef.name}</span>
                                  </span>
                                  <span className="text-slate-600">·</span>
                                  <span className="inline-flex items-center gap-1 text-slate-400">
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: racketDef.visual.accentCss }}
                                    />
                                    <span>{racketDef.name}</span>
                                  </span>
                                  {hasCrossTeamDup && (
                                    <span
                                      className={`px-1 py-0.5 rounded text-[8px] font-extrabold uppercase leading-none ${
                                        slot.team === 'A'
                                          ? 'bg-blue-500/25 text-blue-300'
                                          : 'bg-rose-500/25 text-rose-300'
                                      }`}
                                      title="Personaje repetido en ambos equipos: silueta de color"
                                    >
                                      {slot.team === 'A' ? 'Azul' : 'Rojo'}
                                    </span>
                                  )}
                                  {isMutedDup && (
                                    <span
                                      className="px-1 py-0.5 rounded bg-white/10 text-slate-300 text-[8px] font-extrabold uppercase leading-none"
                                      title="Mismo personaje en el mismo equipo: se atenúa"
                                    >
                                      Opaco
                                    </span>
                                  )}
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-slate-500 py-1.5 pl-1">
                              <RoleIcon className="w-3.5 h-3.5" />
                              <span>Libre</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!slot.player && (
                            <button
                              type="button"
                              onClick={() => onSwitchTeam(slot.slotIndex)}
                              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition"
                              title="Cambiar a este lugar"
                            >
                              <Repeat2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isHost && !isRoomCompetitive && (!slot.player || slot.isBot) && (
                            <button
                              type="button"
                              onClick={() => onToggleBot(slot.slotIndex)}
                              className={`h-7 px-2 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                                slot.isBot
                                  ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                                  : 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30'
                              }`}
                              title={slot.isBot ? 'Quitar COM' : 'Añadir COM'}
                            >
                              {slot.isBot ? <X className="w-3 h-3" /> : <Bot className="w-3 h-3" />}
                              <span>{slot.isBot ? '' : '+IA'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Panel unificado: Chat | Gradas y Cola (sin apilar ambos bloques) */}
          {showQueueTab ? (
            <div className="space-y-2">
              <div
                role="tablist"
                aria-label="Panel de sala"
                className="inline-flex p-1 rounded-xl bg-slate-900/75 border border-white/10 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSideTab === 'chat'}
                  onClick={() => {
                    soundEngine.playUiClick();
                    setRoomSideTab('chat');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    activeSideTab === 'chat'
                      ? 'bg-limefront text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat</span>
                  {chatMessages.length > 0 && (
                    <span className="font-mono text-[10px] opacity-80">
                      {chatMessages.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSideTab === 'queue'}
                  onClick={() => {
                    soundEngine.playUiClick();
                    setRoomSideTab('queue');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    activeSideTab === 'queue'
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Gradas</span>
                  <span className="font-mono text-[10px] opacity-80">
                    {roomHumanCount}/{room.maxOccupancy}
                  </span>
                </button>
              </div>

              {activeSideTab === 'chat' ? (
                <RoomChat
                  messages={chatMessages}
                  localPlayerId={profile.id}
                  variant="embedded"
                  onSend={onSendChat}
                />
              ) : (
                <div className="rounded-xl bg-slate-900/65 border border-cyan-400/25 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-cyan-200">
                      {roomHumanCount}/{room.maxOccupancy} en sala
                    </span>

                    {isHost && (
                      <div className="flex items-center gap-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                          <span>Cola</span>
                          <ToggleSwitch
                            checked={room.allowQueue}
                            onChange={(checked) => onUpdateSettings({ allowQueue: checked })}
                            ariaLabel="Permitir cola y espectadores"
                          />
                        </div>
                        {room.allowQueue && (
                          <div className="flex items-center gap-1">
                            {[4, 6, 8, 10, 12]
                              .filter((n) => n >= (room.config.mode === '2v2' ? 4 : 2))
                              .map((cap) => (
                                <button
                                  key={cap}
                                  type="button"
                                  onClick={() => {
                                    soundEngine.playUiClick();
                                    onUpdateSettings({ maxOccupancy: cap });
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition ${
                                    room.maxOccupancy === cap
                                      ? 'bg-cyan-400 text-slate-950'
                                      : 'bg-white/5 text-slate-400 hover:bg-white/10'
                                  }`}
                                  title={`Máximo ${cap} personas en la sala`}
                                >
                                  {cap}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {room.allowQueue ? (
                    room.queue.length === 0 ? (
                      <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                        <span>Sin jugadores en gradas.</span>
                        {room.slots.some((s) => !s.isBot && s.player?.id === profile.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playUiClick();
                              onMoveToQueue();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-cyan-200 shrink-0 transition"
                          >
                            Ir a gradas
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {room.queue.map((entry) => {
                          const waiting = room.queue.filter((q) => q.inQueue);
                          const pos = entry.inQueue
                            ? waiting.findIndex((q) => q.player.id === entry.player.id) + 1
                            : null;
                          const isMe = entry.player.id === profile.id;
                          return (
                            <div
                              key={entry.player.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                                isMe
                                  ? 'bg-cyan-500/15 border-cyan-400/40'
                                  : 'bg-white/5 border-white/10'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <AvatarBadge avatarId={entry.player.avatarId} size="sm" />
                                <span className="text-xs font-bold text-white truncate">
                                  {entry.player.nickname}
                                </span>
                                {pos !== null ? (
                                  <span className="px-1.5 py-0.5 rounded bg-limefront/20 text-limefront font-mono text-[10px] font-bold">
                                    #{pos}
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px] font-semibold">
                                    Espectador
                                  </span>
                                )}
                              </div>
                              {isMe && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundEngine.playUiClick();
                                    onToggleQueueStatus();
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white transition"
                                >
                                  {entry.inQueue ? 'Solo ver' : 'Entrar'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {room.slots.some((s) => !s.isBot && s.player?.id === profile.id) && (
                          <div className="flex justify-end pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playUiClick();
                                onMoveToQueue();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-cyan-200 transition"
                            >
                              Ir a gradas
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      Cola desactivada.
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <RoomChat
              messages={chatMessages}
              localPlayerId={profile.id}
              variant="embedded"
              onSend={onSendChat}
            />
          )}

          <NoAssistsToggle
            value={noAssists}
            onChange={onChangeNoAssists}
            lockedByCompetitive={isRoomCompetitive}
            onOpenTierInfo={onOpenTierInfo}
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onOpenLoadout('character');
              }}
              className="h-10 px-3 rounded-xl bg-slate-900/75 hover:bg-slate-900 border border-white/15 hover:border-limefront/55 flex items-center gap-2 text-xs font-bold text-white transition"
              title="Cambiar personaje, raqueta o cancha"
            >
              <Sparkles className="w-3.5 h-3.5 text-limefront shrink-0" />
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: myChar.accentColor }}
              />
              <span>{myChar.name}</span>
              <span className="text-slate-500">·</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: myRacket.visual.accentCss }}
              />
              <span>{myRacket.name}</span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-slate-300 hidden sm:inline">{myCourt.label}</span>
            </button>

            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onStartMatch();
                }}
                className="px-6 py-2.5 rounded-xl bg-limefront hover:brightness-110 text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center gap-2 transition"
              >
                <Play className="w-4 h-4 fill-current" />
                Iniciar
              </button>
            ) : (
              <div className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 font-semibold flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-limefront" />
                Esperando al host
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Vista principal del lobby
  const selectedBallDef = getBallDef(ballType);
  const timeSummary =
    timeLimitSec === 0 ? '∞' : (MATCH_TIME_LIMIT_OPTIONS.find((o) => o.value === timeLimitSec)?.label ?? `${Math.round(timeLimitSec / 60)}m`);
  const advancedSummary = [
    timeSummary,
    selectedBallDef.shortName,
    isPublic ? 'Pública' : 'Privada',
    ...(allowQueue ? [`Cola ${maxOccupancy}`] : []),
  ].join(' · ');

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-4 safe-area-inset">
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onBack();
              }}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center justify-center transition"
              aria-label="Volver"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-cyan-300" />
              <h2 className="font-display text-xl font-bold text-white uppercase tracking-tight">
                Online
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  serverOnline
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    serverOnline ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                {serverOnline ? 'En línea' : 'Sin conexión'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onOpenLoadout('character');
              }}
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 hover:border-limefront/50 text-xs font-bold text-white flex items-center gap-1.5 transition"
              title="Cambiar personaje, raqueta o cancha"
            >
              <Sparkles className="w-3.5 h-3.5 text-limefront" />
              <span className="hidden sm:inline">{myChar.name} · {myRacket.name}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onRefreshRooms();
              }}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center justify-center transition"
              title="Actualizar salas"
              aria-label="Actualizar salas"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Acción principal destacada: Partida rápida */}
        <div className="rounded-xl bg-cyan-500/[0.08] border border-cyan-400/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-display font-extrabold uppercase tracking-wider text-cyan-200">
            <Zap className="w-4 h-4 text-cyan-300" />
            <span>Partida rápida</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!serverOnline}
              onClick={() => onQuickMatch('1v1')}
              className="px-4 py-1.5 rounded-lg bg-cyan-400 hover:brightness-110 disabled:opacity-40 text-slate-950 font-display font-extrabold text-xs uppercase transition"
            >
              1v1
            </button>
            <button
              type="button"
              disabled={!serverOnline}
              onClick={() => onQuickMatch('2v2')}
              className="px-4 py-1.5 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-300/45 disabled:opacity-40 text-cyan-100 font-display font-extrabold text-xs uppercase transition"
            >
              2v2
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Crear sala (limpia, con etiquetas claras y acordeón avanzado) */}
          <div className="rounded-xl bg-slate-900/65 border border-white/10 p-4 space-y-3">
            <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-slate-200">
              <Plus className="w-4 h-4 text-limefront" />
              Nueva sala
            </div>

            <PlayTierPicker
              value={playTier}
              onChange={onChangePlayTier}
              onOpenInfo={onOpenTierInfo}
            />

            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Modo
              </span>
              <div className="grid grid-cols-2 gap-2 mt-1">
                {(['1v1', '2v2'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setMode(m);
                    }}
                    className={`py-2 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                      mode === m
                        ? 'border-limefront bg-limefront/15 text-white'
                        : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    {m === '1v1' ? <User className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Saque
                </span>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  {(['olimpico', 'preolimpico'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setRuleSet(r);
                      }}
                      title={r === 'olimpico' ? 'Olímpico (C5)' : 'Preolímpico (C3)'}
                      className={`py-2 rounded-xl border font-bold text-xs transition ${
                        ruleSet === r
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      {r === 'olimpico' ? 'C5' : 'C3'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Formato
                </span>
                <div className="grid grid-cols-3 gap-1 mt-1">
                  {(
                    [
                      { id: 'quick7', label: '7' },
                      { id: 'set15', label: '15' },
                      { id: 'official_bo3', label: 'BO3' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setFormat(f.id);
                      }}
                      className={`py-2 rounded-xl border font-display font-bold text-xs transition ${
                        format === f.id
                          ? 'border-amber-400 bg-amber-400/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Acordeón de opciones avanzadas */}
            <div className="rounded-xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setShowAdvancedCreate((v) => !v);
                }}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition"
                aria-expanded={showAdvancedCreate}
              >
                <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                  <span>Más opciones</span>
                </span>
                <span className="flex items-center gap-1.5 min-w-0">
                  {!showAdvancedCreate && (
                    <span className="text-[10px] font-mono text-slate-400 truncate">
                      {advancedSummary}
                    </span>
                  )}
                  {showAdvancedCreate ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </span>
              </button>

              {showAdvancedCreate && (
                <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Tiempo límite
                    </span>
                    <div className="grid grid-cols-5 gap-1.5 mt-1">
                      {MATCH_TIME_LIMIT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            soundEngine.playUiClick();
                            setTimeLimitSec(opt.value);
                          }}
                          className={`py-1.5 rounded-lg border font-bold text-[11px] transition ${
                            timeLimitSec === opt.value
                              ? 'border-emerald-400 bg-emerald-400/20 text-white'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          {opt.value === 0 ? '∞' : opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Pelota
                    </span>
                    <BallTypePicker
                      value={ballType}
                      onChange={(bt) => {
                        soundEngine.playUiClick();
                        setBallType(bt);
                      }}
                      compact
                      showDetails={false}
                    />
                  </div>

                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Cancha
                    </span>
                    <CourtThemePicker
                      value={newRoomCourt}
                      onChange={(next) => {
                        soundEngine.playUiClick();
                        setNewRoomCourt(next);
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-300 pt-0.5">
                    <span className="font-semibold">Sala pública</span>
                    <ToggleSwitch
                      checked={isPublic}
                      onChange={setIsPublic}
                      ariaLabel="Sala pública"
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-cyan-300" />
                      Cola y gradas
                    </span>
                    <ToggleSwitch
                      checked={allowQueue}
                      onChange={(checked) => {
                        setAllowQueue(checked);
                        if (checked && maxOccupancy < (mode === '2v2' ? 6 : 4)) {
                          setMaxOccupancy(8);
                        }
                      }}
                      ariaLabel="Permitir cola y espectadores"
                    />
                  </div>

                  {allowQueue && (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                      <span className="font-semibold">Capacidad</span>
                      <div className="flex items-center gap-1">
                        {[4, 6, 8, 10, 12]
                          .filter((n) => n >= (mode === '2v2' ? 4 : 2))
                          .map((cap) => (
                            <button
                              key={cap}
                              type="button"
                              onClick={() => {
                                soundEngine.playUiClick();
                                setMaxOccupancy(cap);
                              }}
                              className={`px-2 py-1 rounded-lg font-mono text-[11px] font-bold transition ${
                                maxOccupancy === cap
                                  ? 'bg-cyan-400 text-slate-950'
                                  : 'bg-white/5 text-slate-400 hover:bg-white/10'
                              }`}
                            >
                              {cap}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!serverOnline}
              onClick={() =>
                onCreateRoom(
                  { mode, playTier, ruleSet, ballType, courtTheme: newRoomCourt, format, botDifficulty: 'medio', timeLimitSec },
                  isPublic,
                  allowQueue,
                  allowQueue ? Math.max(maxOccupancy, mode === '2v2' ? 4 : 2) : mode === '2v2' ? 4 : 2,
                )
              }
              className="w-full py-2.5 rounded-xl bg-limefront disabled:opacity-40 text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide hover:brightness-110 transition"
            >
              Crear sala
            </button>
          </div>

          {/* Unirse + salas públicas */}
          <div className="rounded-xl bg-slate-900/65 border border-white/10 p-4 flex flex-col gap-3.5">
            <div>
              <div className="font-display font-bold text-xs uppercase tracking-wider text-slate-200 mb-2">
                Código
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
                  placeholder="AB7K2"
                  className="flex-1 rounded-xl bg-slate-950/90 border border-white/15 px-3 py-2 text-sm font-mono uppercase tracking-widest text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
                />
                <button
                  type="submit"
                  disabled={!serverOnline || joinCode.trim().length < 3}
                  className="w-10 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white flex items-center justify-center transition"
                  aria-label="Unirse por código"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>

            <div className="flex-1 min-h-[160px] flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-bold text-xs uppercase tracking-wider text-slate-200">
                  Salas abiertas
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] font-bold text-slate-300">
                  {rooms.length}
                </span>
              </div>
              {rooms.length === 0 ? (
                <div className="flex-1 rounded-xl border border-dashed border-white/15 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500 p-4">
                  <Globe className="w-5 h-5 opacity-50" />
                  <span>Sin salas</span>
                </div>
              ) : (
                <div className="space-y-2 overflow-y-auto scroll-thin max-h-60 pr-1">
                  {rooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                          <span className="truncate">{r.hostName}</span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-limefront/20 text-limefront">
                            {r.code}
                          </span>
                          {r.status === 'playing' && r.canReplaceBot ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-limefront/20 text-limefront text-[9px] font-extrabold uppercase">
                              <Bot className="w-2.5 h-2.5" />
                              VS COM
                            </span>
                          ) : r.status === 'playing' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 text-[9px] font-extrabold uppercase">
                              <Eye className="w-2.5 h-2.5" />
                              En vivo
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1 font-mono flex-wrap">
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-sans text-[9px] font-extrabold uppercase ${
                              resolvePlayTier(r.playTier) === 'competitive'
                                ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                                : 'bg-limefront/15 text-limefront border border-limefront/30'
                            }`}
                          >
                            {resolvePlayTier(r.playTier) === 'competitive' ? (
                              <>
                                <Trophy className="w-2.5 h-2.5" />
                                Comp
                              </>
                            ) : (
                              'Casual'
                            )}
                          </span>
                          <span className="uppercase">{r.mode}</span>
                          <span>{r.ruleSet === 'olimpico' ? 'C5' : 'C3'}</span>
                          <span className="inline-flex items-center gap-1 font-sans text-slate-300">
                            <BallIcon ballType={resolveBallType(r.ballType)} size="xs" />
                            {getBallDef(r.ballType).shortName}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-cyan-300">
                            <Users className="w-3 h-3" />
                            {r.allowQueue
                              ? `${r.totalHumans}/${r.maxOccupancy}`
                              : `${r.humanCount}/${r.maxPlayers}`}
                          </span>
                          {r.allowQueue && r.queueCount > 0 && (
                            <span className="px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-sans text-[9px] font-bold">
                              +{r.queueCount}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.code)}
                        className={`h-8 px-2.5 rounded-lg flex items-center justify-center gap-1 font-bold text-[11px] hover:brightness-110 transition shrink-0 ${
                          r.status === 'playing' && !r.canReplaceBot
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-limefront text-slate-950'
                        }`}
                        title={
                          r.status === 'playing' && r.canReplaceBot
                            ? 'Reemplazar COM'
                            : r.status === 'playing'
                              ? 'Ver partido'
                              : 'Unirse'
                        }
                        aria-label={
                          r.status === 'playing' && r.canReplaceBot
                            ? 'Reemplazar COM'
                            : r.status === 'playing'
                              ? 'Ver partido'
                              : 'Unirse'
                        }
                      >
                        {r.status === 'playing' && !r.canReplaceBot ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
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
