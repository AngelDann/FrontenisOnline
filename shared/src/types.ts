import type { BallType } from './balls.js';
import type { CharacterId } from './characters.js';
import type { RacketId } from './rackets.js';
import type { PlayerMatchStats, PlayerRankingUpdate } from './ranking.js';

export type Team = 'A' | 'B';
export type PlayerRole = 'solo' | 'delantero' | 'zaguero';
export type GameMode = '1v1' | '2v2';
export type PlayTier = 'casual' | 'competitive';
export type RuleSet = 'olimpico' | 'preolimpico';
export type MatchFormat = 'quick7' | 'set15' | 'official_bo3';
export type ShotType = 'rasante' | 'alta';
export type SwingSide = 'forehand' | 'backhand';
export type AimWall = 'frontis' | 'left_wall' | 'free';
export type ShotQuality = 'malo' | 'regular' | 'bueno' | 'perfecto' | 'remate';
export type BotDifficulty = 'facil' | 'medio' | 'dificil';
export type ControlScheme = 'mouse-keyboard' | 'keyboard-only' | 'gamepad';
export type CameraMode = 'third-person' | 'first-person';
export type CourtThemeId = 'clasica' | 'pelotari' | 'alba' | 'kai' | 'bruno';
export type CourtVoteChoice = CourtThemeId | 'random';
export const COURT_THEME_IDS: readonly CourtThemeId[] = [
  'clasica',
  'pelotari',
  'alba',
  'kai',
  'bruno',
];
export function resolveCourtThemeId(raw: unknown): CourtThemeId {
  return typeof raw === 'string' && COURT_THEME_IDS.includes(raw as CourtThemeId)
    ? (raw as CourtThemeId)
    : 'clasica';
}

export type LightingPreset = 'morning' | 'golden' | 'night' | 'rain' | 'snow';
export const LIGHTING_PRESETS: readonly LightingPreset[] = [
  'morning',
  'golden',
  'night',
  'rain',
  'snow',
];
export function resolveLightingPreset(raw: unknown): LightingPreset {
  return typeof raw === 'string' && LIGHTING_PRESETS.includes(raw as LightingPreset)
    ? (raw as LightingPreset)
    : 'golden';
}
export function pickRandomLightingPreset(rng: () => number = Math.random): LightingPreset {
  const idx = Math.min(
    LIGHTING_PRESETS.length - 1,
    Math.max(0, Math.floor(rng() * LIGHTING_PRESETS.length)),
  );
  return LIGHTING_PRESETS[idx];
}

export interface CourtVoteState {
  /** Los 2 escenarios concretos elegidos al azar para esta votación. */
  options: [CourtThemeId, CourtThemeId];
  /** Voto actual por jugador (playerId -> courtId | 'random'). */
  votes: Record<string, CourtVoteChoice>;
  /** Escenario ganador ya resuelto (null mientras la votación sigue abierta). */
  resolvedTheme: CourtThemeId | null;
  /** true si el ganador provino de la opción aleatoria o de un desempate. */
  resolvedByRandom: boolean;
}

/** Elige 2 escenarios distintos al azar (excluyendo la cancha recién jugada cuando es posible). */
export function pickRandomCourtVoteOptions(
  currentCourt?: CourtThemeId,
  rng: () => number = Math.random,
): [CourtThemeId, CourtThemeId] {
  const normalizedCurrent = currentCourt ? resolveCourtThemeId(currentCourt) : null;
  const filtered = normalizedCurrent
    ? COURT_THEME_IDS.filter((id) => id !== normalizedCurrent)
    : [...COURT_THEME_IDS];
  const pool = filtered.length >= 2 ? [...filtered] : [...COURT_THEME_IDS];
  const firstIdx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  const [first] = pool.splice(firstIdx, 1);
  const secondIdx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  const [second] = pool.splice(secondIdx, 1);
  return [first, second];
}

/** Resuelve el escenario ganador de una votación (con desempate o tirada aleatoria). */
export function resolveCourtVoteWinner(
  vote: CourtVoteState,
  fallbackTheme?: CourtThemeId,
  rng: () => number = Math.random,
): { theme: CourtThemeId; byRandom: boolean; hadVotes: boolean } {
  const allowed = new Set<CourtVoteChoice>([vote.options[0], vote.options[1], 'random']);
  const counts = new Map<CourtVoteChoice, number>([
    [vote.options[0], 0],
    [vote.options[1], 0],
    ['random', 0],
  ]);
  let totalVotes = 0;
  for (const choice of Object.values(vote.votes)) {
    if (allowed.has(choice)) {
      counts.set(choice, (counts.get(choice) ?? 0) + 1);
      totalVotes += 1;
    }
  }
  if (totalVotes === 0) {
    return {
      theme: fallbackTheme ? resolveCourtThemeId(fallbackTheme) : vote.options[0],
      byRandom: false,
      hadVotes: false,
    };
  }
  let maxVotes = 0;
  for (const c of counts.values()) {
    if (c > maxVotes) maxVotes = c;
  }
  const winners = Array.from(counts.entries())
    .filter(([, count]) => count === maxVotes)
    .map(([choice]) => choice);

  const pickIdx = Math.min(winners.length - 1, Math.max(0, Math.floor(rng() * winners.length)));
  const pickedChoice = winners[pickIdx];
  if (pickedChoice === 'random') {
    const tIdx = Math.min(
      COURT_THEME_IDS.length - 1,
      Math.max(0, Math.floor(rng() * COURT_THEME_IDS.length)),
    );
    return { theme: COURT_THEME_IDS[tIdx], byRandom: true, hadVotes: true };
  }
  return { theme: pickedChoice, byRandom: winners.length > 1, hadVotes: true };
}
export type SpectatorCameraMode =
  | 'auto'
  | 'stands'
  | 'tv'
  | 'frontis'
  | 'behind'
  | 'aerial'
  | 'ball';

export interface ShotQualityMeta {
  label: string;
  short: string;
  color: string;
  trailColor: string;
  glowColor: string;
}

export const SHOT_QUALITY_META: Record<ShotQuality, ShotQualityMeta> = {
  malo: {
    label: 'DÉBIL',
    short: 'Débil',
    color: '#94a3b8',
    trailColor: '#94a3b8',
    glowColor: '#cbd5e1',
  },
  regular: {
    label: 'REGULAR',
    short: 'Regular',
    color: '#fef08a',
    trailColor: '#e2e8f0',
    glowColor: '#fef08a',
  },
  bueno: {
    label: '¡BUENO!',
    short: 'Bueno',
    color: '#d9ff3f',
    trailColor: '#a3e635',
    glowColor: '#d9ff3f',
  },
  perfecto: {
    label: '¡PERFECTO!',
    short: 'Perfecto',
    color: '#38bdf8',
    trailColor: '#c084fc',
    glowColor: '#38bdf8',
  },
  remate: {
    label: '¡REMATE!',
    short: 'Remate',
    color: '#fb7185',
    trailColor: '#ff4500',
    glowColor: '#facc15',
  },
};

export type MatchPhase =
  | 'intro'
  | 'serve_ready'
  | 'rally'
  | 'pasa_notice'
  | 'point_over'
  | 'replay'
  | 'match_over';

export type ReplayCameraAngle = 'auto' | 'tv' | 'frontis' | 'ball' | 'aerial' | 'player';
export type ReplaySpeed = 'auto' | 0.35 | 0.65 | 1;

export type PointReason =
  | 'doble_bote'
  | 'salio_tras_bote'
  | 'chapa'
  | 'fuera_frontis'
  | 'fuera_arriba'
  | 'fuera_contracancha'
  | 'no_llego'
  | 'falta_saque'
  | 'doble_pasa';

export interface PlayerProfile {
  id: string;
  nickname: string;
  avatarId: number;
  kitColor: string;
  characterId?: CharacterId;
  racketId?: RacketId;
  isGuest?: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  avatarId: number;
  kitColor: string;
  characterId: CharacterId;
  racketId: RacketId;
  createdAt: number;
}

export interface PersistedPracticeConfig {
  subMode: 'wall' | 'machine' | 'bot';
  drill: 'mixed' | 'low' | 'high' | 'fast';
  difficulty: BotDifficulty;
  ruleSet: RuleSet;
  ballType: BallType;
}

export interface PersistedTutorialState {
  stepIdx: number;
  completed: boolean;
}

export interface PersistedUserState {
  settings?: Record<string, unknown>;
  lastSoloConfig?: MatchConfig;
  practiceConfig?: PersistedPracticeConfig;
  tutorial?: PersistedTutorialState;
  lastRoomCode?: string | null;
  updatedAt?: number;
}

export type AuthResponse =
  | { ok: true; token: string; user: AuthUser; userState?: PersistedUserState | null }
  | { ok: false; error: string };

export type AuthMeResponse =
  | { ok: true; token?: string; user: AuthUser; userState?: PersistedUserState | null }
  | { ok: false; error: string };

export interface UserStateResponse {
  ok: boolean;
  state?: PersistedUserState | null;
  error?: string;
}

export interface CheckUsernameResponse {
  available: boolean;
  reason?: string;
}

export interface MatchConfig {
  mode: GameMode;
  playTier?: PlayTier;
  ruleSet: RuleSet;
  format: MatchFormat;
  botDifficulty: BotDifficulty;
  ballType?: BallType;
  /** Cancha seleccionada para la partida (sincronizada entre todos los jugadores). */
  courtTheme?: CourtThemeId;
  /** Momento del día efectivo de la partida (en online se sortea al iniciar). */
  lightingPreset?: LightingPreset;
  /** Límite de tiempo de juego en segundos (0 o undefined = sin límite). */
  timeLimitSec?: number;
}

export const MATCH_TIME_LIMIT_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: 'Sin límite' },
  { value: 180, label: '3 min' },
  { value: 300, label: '5 min' },
  { value: 600, label: '10 min' },
  { value: 900, label: '15 min' },
];

/** Segundos de juego activo necesarios antes de habilitar la rendición. */
export const SURRENDER_UNLOCK_SECONDS = 60;

export interface PlayerInput {
  moveX: number; // -1 izquierda (pared), +1 derecha (contracancha)
  moveZ: number; // -1 frontis, +1 rebote
  aimX: number; // -1 pared izquierda, 0 centro, +1 derecha
  aimY: number; // -1 bajo, 0 medio, +1 alto
  aimWall?: AimWall; // 'frontis', 'left_wall' (dos paredes) o 'free' (dirección 3D libre)
  aimWallZ?: number; // coordenada Z objetivo sobre la pared izquierda
  aimDirX?: number; // dirección 3D normalizada cuando aimWall === 'free'
  aimDirY?: number;
  aimDirZ?: number;
  lookYaw?: number; // orientación horizontal del cuerpo en radianes (0 = frontis -Z, ±π = atrás +Z)
  sprintHeld?: boolean; // true mientras mantiene botón de correr (Sprint)
  jumpRequested?: boolean; // true al pulsar Espacio para saltar y rematar en el aire
  diveRequested?: boolean; // true al pulsar C para lanzarse al suelo y salvar una pelota baja
  effectHeld: boolean;
  shotRequest: ShotType | null;
  swingSide?: SwingSide;
  shotPower?: number; // 0..1 fuerza cargada al soltar (rally o saque)
  chargeActive?: boolean; // true mientras el jugador mantiene carga de golpe
  chargeLevel?: number; // 0..1 nivel en vivo de la barra de carga
  servePower?: number; // alias retrocompatible para saque
  serveCharging?: boolean;
}

export interface PlayerState {
  id: string;
  nickname: string;
  avatarId: number;
  kitColor: string;
  characterId: CharacterId;
  racketId: RacketId;
  team: Team;
  role: PlayerRole;
  isBot: boolean;
  /** Jugador que abandonó en competitivo y no fue reemplazado (sigue su compañero solo). */
  inactive?: boolean;
  x: number;
  y: number; // altura sobre el suelo (0 en piso, > 0 durante salto)
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facingX: number;
  facingZ: number;
  isJumping: boolean;
  airSwingUsed: boolean;
  landingRecoveryTimer: number; // > 0 mientras se recupera al caer (vulnerable)
  landingRecoveryDuration: number;
  jumpDeniedTimer: number; // > 0 tras intentar saltar o lanzarse sin estamina suficiente
  isDiving: boolean;
  diveTimer: number; // > 0 mientras se lanza/desliza por el suelo para salvar una pelota baja
  diveDuration: number;
  diveDirX: number;
  diveDirZ: number;
  diveSwingUsed: boolean;
  diveRecoveryTimer: number; // > 0 mientras se levanta del suelo tras lanzarse (vulnerable)
  diveRecoveryDuration: number;
  swingTimer: number; // > 0 mientras ejecuta animación de golpe
  swingType: ShotType;
  swingSide: SwingSide;
  lastSwingQuality: ShotQuality;
  serveCharging: boolean;
  chargeActive: boolean;
  chargeLevel: number;
  stamina: number; // 0..100 barra de estamina para correr
  sprinting: boolean;
  staminaExhausted: boolean;
  wrongSideTimer: number; // > 0 tras fallar golpe por lado incorrecto
  expectedSide: SwingSide | null;
  aimX: number;
  aimY: number;
  aimWall: AimWall;
  aimWallZ: number;
  aimDirX?: number;
  aimDirY?: number;
  aimDirZ?: number;
  effectActive: boolean;
  hitCooldown: number;
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number; // ω_y en rad/s: giro lateral (+ derecha, - hacia pared izq tras frontis)
  spinY: number; // -ω_x en rad/s: liftada/topspin (+) / cortada/backspin (-) hacia frontis
  spinZ: number; // ω_z en rad/s: alabeo/roll (+ desvía a izq, - desvía a der en piso)
  hitFrontis: boolean;
  bouncesAfterFrontis: number;
  isServeBall: boolean;
  speedKmh: number;
  lastHitterTeam: Team | null;
  lastHitterId: string | null;
  lastShotLabel: string;
  lastShotDir: 'left' | 'center' | 'right' | 'down-left' | 'down-right';
  lastShotQuality: ShotQuality;
  lastShotSide: SwingSide;
  lastShotId: number;
  touchedSideWall: boolean;
  touchedBackWall: boolean;
}

export interface BouncePrediction {
  x: number;
  z: number;
  time: number;
  valid: boolean;
  kind: 'normal' | 'out' | 'falta' | 'pasa';
}

export interface MatchState {
  tick: number;
  config: MatchConfig;
  phase: MatchPhase;
  scores: Record<Team, number>;
  setsWon: Record<Team, number>;
  currentSet: number;
  setTarget: number;
  rallyCount: number;
  longestRally: number;
  maxSpeedKmh: number;
  lastShotSpeedKmh: number;
  activeTeam: Team;
  servingTeam: Team;
  serverPlayerId: string;
  servePasaCount: number;
  lastPointWinner: Team | null;
  lastPointScorerId: string | null;
  lastPointReason: PointReason | null;
  matchWinner: Team | null;
  phaseTimer: number;
  replayDuration: number;
  statusBanner: string;
  players: PlayerState[];
  ball: BallState;
  predictedBounce: BouncePrediction | null;
  serveZoneWarning: 'ok' | 'falta' | 'pasa';
  /** Segundos de juego activo acumulados (serve_ready + rally). */
  elapsedMatchSec: number;
  /** true cuando se agotó el tiempo en empate: el próximo punto gana el partido. */
  suddenDeath?: boolean;
  playerStats?: Record<string, PlayerMatchStats>;
}

export type SfxKind =
  | 'hit_rasante'
  | 'hit_alta'
  | 'hit_effect'
  | 'hit_smash'
  | 'jump_smash'
  | 'jump_takeoff'
  | 'jump_land'
  | 'dive_start'
  | 'dive_save'
  | 'stamina_low'
  | 'hit_perfect'
  | 'hit_weak'
  | 'swing_miss'
  | 'wall_frontis'
  | 'wall_side'
  | 'wall_back'
  | 'chapa'
  | 'bounce'
  | 'pasa'
  | 'point_win'
  | 'point_lose'
  | 'match_over';

export interface SfxEvent {
  kind: SfxKind;
  intensity?: number;
  x?: number;
  y?: number;
  z?: number;
  speedKmh?: number;
  power?: number;
  shotType?: ShotType;
  quality?: ShotQuality;
  swingSide?: SwingSide;
  effect?: boolean;
  isServe?: boolean;
  isAirborne?: boolean;
  isDiveSave?: boolean;
  hitterId?: string;
  ballType?: BallType;
}

export interface RoomSlot {
  slotIndex: number;
  team: Team;
  role: PlayerRole;
  isBot: boolean;
  player: PlayerProfile | null;
  ready: boolean;
  /** Id del jugador desconectado al que se le reserva este lugar (reconexión). */
  reservedFor?: string | null;
  /** Marca de tiempo (ms) en que vence la reserva/ventana de reconexión; null si no aplica. */
  disconnectedUntil?: number | null;
}

export interface RoomQueueEntry {
  player: PlayerProfile;
  joinedAt: number;
  /** true = esperando turno en la cola; false = solo espectador en gradas */
  inQueue: boolean;
  /** Si la persona perdió conexión, ms epoch en que pierde su lugar en la cola. */
  disconnectedUntil?: number | null;
}

export type ChatSenderRole = 'A' | 'B' | 'spectator' | 'system';

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  avatarId: number;
  role: ChatSenderRole;
  isHost?: boolean;
  text: string;
  timestamp: number;
}

export interface RoomSettings {
  allowQueue: boolean;
  /** Máximo total de personas en la sala (jugadores en cancha + espectadores/cola) */
  maxOccupancy: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  allowQueue: boolean;
  maxOccupancy: number;
  config: MatchConfig;
  status: 'lobby' | 'playing' | 'finished';
  slots: RoomSlot[];
  queue: RoomQueueEntry[];
  /** Jugadores en los nuevos slots que ya confirmaron su turno tras terminar un partido */
  turnReadyIds: string[];
  /** Segundos restantes para iniciar automáticamente el siguiente turno (null si no aplica) */
  turnCountdownSec: number | null;
  /** Partida congelada (competitivo) esperando que vuelva un jugador desconectado. */
  paused?: { playerId: string; nickname: string; until: number } | null;
  /** Votación de rendición activa de un equipo. */
  surrenderVote?: { team: Team; yesIds: string[]; startedAt: number; expiresAt: number } | null;
  /** Votación de escenario al terminar un partido (2 escenarios aleatorios + aleatorio). */
  courtVote?: CourtVoteState | null;
  chatHistory: RoomChatMessage[];
  createdAt: number;
}

export interface RoomSummary {
  code: string;
  hostName: string;
  mode: GameMode;
  playTier?: PlayTier;
  ruleSet: RuleSet;
  format: MatchFormat;
  ballType?: BallType;
  courtTheme?: CourtThemeId;
  humanCount: number;
  maxPlayers: number;
  allowQueue: boolean;
  totalHumans: number;
  maxOccupancy: number;
  queueCount: number;
  status: 'lobby' | 'playing' | 'finished';
  /** true si es una partida casual en curso con al menos un COM reemplazable sin espera. */
  canReplaceBot?: boolean;
}

export interface ClientToServerEvents {
  'profile:set': (profile: PlayerProfile) => void;
  'room:list': (cb: (rooms: RoomSummary[]) => void) => void;
  'room:create': (
    payload: {
      config: MatchConfig;
      isPublic: boolean;
      allowQueue?: boolean;
      maxOccupancy?: number;
      profile: PlayerProfile;
    },
    cb: (res: { ok: boolean; room?: RoomState; error?: string }) => void,
  ) => void;
  'room:join': (
    payload: { code: string; profile: PlayerProfile },
    cb: (res: { ok: boolean; room?: RoomState; error?: string }) => void,
  ) => void;
  'room:quick_match': (
    payload: { mode: GameMode; profile: PlayerProfile; courtTheme?: CourtThemeId },
    cb: (res: { ok: boolean; room?: RoomState; error?: string }) => void,
  ) => void;
  'room:leave': () => void;
  /** Consulta si el jugador tiene una sala/lugar reservado al que puede volver. */
  'room:find_active': (
    payload: { playerId: string },
    cb: (res: { ok: boolean; code?: string; status?: 'lobby' | 'playing' | 'finished'; reserved?: boolean; playTier?: PlayTier }) => void,
  ) => void;
  'room:switch_team': (payload: { targetSlot?: number }) => void;
  'room:toggle_bot': (payload: { slotIndex: number }) => void;
  'room:update_config': (payload: { config: Partial<MatchConfig> }) => void;
  'room:update_settings': (payload: { allowQueue?: boolean; maxOccupancy?: number }) => void;
  'room:move_to_queue': () => void;
  'room:toggle_queue_status': () => void;
  'room:turn_ready': () => void;
  'room:pass_turn': () => void;
  'room:return_to_lobby': () => void;
  'room:vote_court': (payload: { choice: CourtVoteChoice }) => void;
  'room:chat_send': (payload: { text: string }) => void;
  'room:start': (cb: (res: { ok: boolean; error?: string }) => void) => void;
  'room:rematch': () => void;
  'match:input': (input: PlayerInput) => void;
  'match:skip_intro': () => void;
  'match:skip_replay': () => void;
  'match:surrender_vote': (payload: { accept: boolean }) => void;
  'net:ping': (clientTime: number, cb: (clientTime: number, serverTime: number) => void) => void;
}

export interface ServerToClientEvents {
  'server:version': (payload: { buildId: string }) => void;
  'room:updated': (room: RoomState) => void;
  'room:closed': (reason: string) => void;
  'room:returned_to_lobby': () => void;
  'room:chat_message': (message: RoomChatMessage) => void;
  'match:started': (state: MatchState) => void;
  'match:state': (state: MatchState) => void;
  'match:sfx': (event: SfxEvent) => void;
  'match:point': (payload: { winner: Team; reason: PointReason; scores: Record<Team, number> }) => void;
  'match:over': (payload: {
    winner: Team;
    setsWon: Record<Team, number>;
    playerStats?: Record<string, PlayerMatchStats>;
    rankingUpdates?: Record<string, PlayerRankingUpdate>;
  }) => void;
}

export interface PointReasonMeta {
  title: string;
  short: string;
  description: string;
}

export const POINT_REASON_LABELS: Record<PointReason, PointReasonMeta> = {
  doble_bote: {
    title: 'Doble bote',
    short: 'Doble bote',
    description: 'La pelota botó dos veces en el piso sin ser devuelta.',
  },
  salio_tras_bote: {
    title: 'Salió tras bote',
    short: 'Salió tras bote',
    description: 'La pelota botó buena en cancha y salió del frontón sin devolución.',
  },
  chapa: {
    title: 'Chapa',
    short: 'Chapa (abajo)',
    description: 'El golpe impactó por debajo de la chapa de 1 m en el frontis.',
  },
  fuera_frontis: {
    title: 'Fuera lateral',
    short: 'Fuera frontis',
    description: 'La pelota salió a la derecha de la línea roja del frontis.',
  },
  fuera_arriba: {
    title: 'Sobre la pared',
    short: 'Arriba de pared',
    description: 'La pelota rebasó el límite superior de 10 m de la pared sin botar en cancha.',
  },
  fuera_contracancha: {
    title: 'Contracancha',
    short: 'Fuera contracancha',
    description: 'El primer bote cayó a la derecha de la línea roja en contracancha.',
  },
  no_llego: {
    title: 'No llegó',
    short: 'Botó antes',
    description: 'La pelota tocó el suelo antes de llegar al frontis.',
  },
  falta_saque: {
    title: 'Falta de saque',
    short: 'Falta (corto)',
    description: 'El saque no rebasó la línea del Cuadro 3 (10.5 m).',
  },
  doble_pasa: {
    title: 'Doble pasa',
    short: '2.ª pasa',
    description: 'Dos saques consecutivos pasaron el Cuadro 5 en modo Olímpico.',
  },
};
