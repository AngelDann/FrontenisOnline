import {
  CHARACTER_IDS,
  FIXED_DT,
  FrontenisMatchEngine,
  computePositioningAssist,
  getBallDef,
  getCharacterDef,
  getRacketDef,
  getRequiredSwingSide,
  resolveBallType,
  resolveCharacterId,
  resolveCourtThemeId,
  resolveLightingPreset,
  resolvePlayTier,
  resolveRacketId,
  type AimWall,
  type AuthUser,
  type BallType,
  type BotDifficulty,
  type ControlScheme,
  type CourtThemeId,
  type CourtVoteChoice,
  type EngineParticipant,
  type GameMode,
  type LeaderboardEntry,
  type MatchConfig,
  type MatchState,
  type PersistedUserState,
  type PlayTier,
  type PlayerMatchStats,
  type PlayerProfile,
  SURRENDER_UNLOCK_SECONDS,
  type PlayerRankingUpdate,
  type ReplayCameraAngle,
  type RoomChatMessage,
  type RoomState,
  type RoomSummary,
  type RuleSet,
  type SfxEvent,
  type SfxKind,
  type SpectatorCameraMode,
  type Team,
} from '@frontenis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { ControlsOverlay } from './components/ControlsOverlay';
import { GameHUD } from './components/GameHUD';
import { GamepadStatusToast, GamepadUIHintBar } from './components/GamepadUIHint';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LoadingScreen, type SceneLoadStatus } from './components/LoadingScreen';
import { LoadoutScreen, type LoadoutPreviewState, type LoadoutTab } from './components/LoadoutScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { MainMenu } from './components/MainMenu';
import { MATCH_INTRO_DURATION, MatchIntroOverlay } from './components/MatchIntroOverlay';
import { MatchOverModal } from './components/MatchOverModal';
import { MatchScoreboard } from './components/MatchScoreboard';
import { PauseModal } from './components/PauseModal';
import { PlayTierInfoModal } from './components/PlayTierInfoModal';
import {
  PracticeOverlay,
  type PracticeDrill,
  type PracticeSubMode,
} from './components/PracticeOverlay';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { ReplayOverlay } from './components/ReplayOverlay';
import { RoomChat } from './components/RoomChat';
import { RulesModal } from './components/RulesModal';
import { ScreenTransitionOverlay } from './components/ScreenTransitionOverlay';
import { SettingsModal } from './components/SettingsModal';
import { SoloSetupModal } from './components/SoloSetupModal';
import { SoundtrackModal, type MusicPlaybackSnapshot } from './components/SoundtrackModal';
import { SpectatorHUD } from './components/SpectatorHUD';
import { TouchControls } from './components/TouchControls';
import { TouchLayoutEditor } from './components/TouchLayoutEditor';
import { TutorialOverlay } from './components/TutorialOverlay';
import { FrontenisScene } from './game/FrontenisScene';
import type { OffscreenBallUpdater } from './components/OffscreenBallIndicator';
import { gamepadManager, type GamepadInfo } from './game/GamepadManager';
import { InputController, type FirstPersonLookState, type ServeChargeState } from './game/InputController';
import {
  OnlineStatePredictor,
  quantizePlayerInput,
  shouldSendInputNow,
} from './game/OnlineStatePredictor';
import {
  ReplayRecorder,
  collectReplaySfx,
  resolveDirectorCamera,
  resolveReplaySpeed,
  sampleReplayState,
  type PointReplayClip,
} from './game/ReplaySystem';
import {
  authUserToProfile,
  fetchCurrentUser,
  loadAuthToken,
  loadCachedAuthUser,
  logoutAccount,
  saveUserState,
  updateAccountProfile,
} from './lib/auth';
import { BrowserGameplayGuard, isEditableElement } from './lib/browserGuard';
import {
  clearActiveRoomCode,
  clearLocalMatchSnapshot,
  loadLocalMatchSnapshot,
  loadSessionState,
  patchSessionState,
  sanitizeMatchConfig,
  sanitizePracticeConfig,
  saveLocalMatchSnapshot,
} from './lib/sessionState';
import { getSocket, type TypedSocket } from './lib/network';
import { ConnectionBanners, type RejoinOffer } from './components/ConnectionBanners';
import { UpdateBanner } from './components/UpdateBanner';
import { fetchRemoteBuildId, isNewerBuild, reloadToLatestVersion } from './lib/appVersion';
import { fetchMyRanking, getCachedMyRanking } from './lib/leaderboard';
import { getBinding, getBindingKeyCodes, type InputBinding } from './lib/controls';
import { GamepadUINavigator, type GamepadNavState } from './lib/gamepadNav';
import { getCourtThemeInfo } from './lib/courtThemes';
import { getNextLightingPreset } from './lib/lightingPresets';
import { shouldShowTouchControls, useIsTouchDevice } from './lib/mobile';
import { soundEngine, type MusicIntensity } from './lib/soundEngine';
import type { SoundtrackTrack } from './lib/soundtrack';
import { useScreenTransition } from './lib/useScreenTransition';
import {
  loadSettings,
  loadTempProfile,
  sanitizeGameSettings,
  saveSettings,
  saveTempProfile,
  type GameSettings,
  type LightingPreset,
} from './lib/storage';
import { touchScaleToLegacySize } from './lib/touchLayout';
import {
  AntennaInfoModal,
  hasSeenAntennaIntro,
  setSeenAntennaIntro,
} from './components/AntennaInfoModal';
import { TipsModal } from './components/TipsModal';
import {
  TUTORIAL_STEPS,
  TUTORIAL_WAYPOINTS,
  getTutorialInputMode,
} from './tutorial/tutorialSteps';
import type {
  TutorialCoachPopup,
  TutorialLiveCue,
} from './components/TutorialOverlay';

type Screen =
  | 'menu'
  | 'locker'
  | 'lobby'
  | 'playing_local'
  | 'playing_practice'
  | 'playing_tutorial'
  | 'playing_online';

function makeLocalParticipants(
  profile: PlayerProfile,
  mode: GameMode,
  wallOnly = false,
): EngineParticipant[] {
  const userChar = resolveCharacterId(profile.characterId);
  const userRacket = resolveRacketId(profile.racketId);
  if (wallOnly) {
    return [
      {
        profile: { ...profile, characterId: userChar, racketId: userRacket },
        team: 'A',
        role: 'solo',
        isBot: false,
      },
    ];
  }
  const others = CHARACTER_IDS.filter((id) => id !== userChar);
  const botMeta = {
    pelotari: { nickname: 'COM Pelotari', avatarId: 0, kitColor: 'dark',    racketId: 'pluma' },
    alba:     { nickname: 'COM Alba',     avatarId: 1, kitColor: 'white',   racketId: 'canon' },
    kai:      { nickname: 'COM Kai',      avatarId: 2, kitColor: 'emerald', racketId: 'bisturi' },
    bruno:    { nickname: 'COM Bruno',    avatarId: 3, kitColor: 'crimson', racketId: 'muro' },
  } as const;
  if (mode === '2v2') {
    const [b1, b2, b3] = others;
    return [
      { profile: { ...profile, characterId: userChar, racketId: userRacket }, team: 'A', role: 'delantero', isBot: false },
      { profile: { id: 'bot_ally', ...botMeta[b1], characterId: b1 }, team: 'A', role: 'zaguero', isBot: true },
      { profile: { id: 'bot_b1', ...botMeta[b2], characterId: b2 }, team: 'B', role: 'delantero', isBot: true },
      { profile: { id: 'bot_b2', ...botMeta[b3], characterId: b3 }, team: 'B', role: 'zaguero', isBot: true },
    ];
  }
  const rival = others[0];
  return [
    { profile: { ...profile, characterId: userChar, racketId: userRacket }, team: 'A', role: 'solo', isBot: false },
    { profile: { id: 'bot_rival', ...botMeta[rival], characterId: rival }, team: 'B', role: 'solo', isBot: true },
  ];
}

function triggerEventVibration(
  ev: SfxEvent | SfxKind,
  enabled: boolean,
  localPlayerId?: string | null,
): void {
  if (!enabled) return;
  const kind = typeof ev === 'string' ? ev : ev.kind;
  const intensity = typeof ev === 'string' ? 0.72 : (ev.intensity ?? 0.72);
  const power = typeof ev === 'string' ? intensity : (ev.power ?? intensity);
  const hitterId = typeof ev === 'string' ? undefined : ev.hitterId;
  // Si el evento trae hitterId, distinguimos si fue el jugador local u otro jugador
  const isLocal = !hitterId || !localPlayerId || hitterId === localPlayerId;

  // --- Eventos de otro jugador (rival / compañero) ---
  if (!isLocal) {
    if (kind === 'jump_smash') {
      gamepadManager.rumbleDual(0.56, 0.22, 130, { enabled, priority: 0.56 });
    } else if (kind === 'hit_smash') {
      gamepadManager.rumbleDual(0.42, 0.16, 100, { enabled, priority: 0.42 });
    } else if (kind === 'hit_perfect') {
      gamepadManager.rumbleDual(0.16, 0.1, 55, { enabled, priority: 0.16 });
    } else if (kind === 'dive_save') {
      gamepadManager.rumbleDual(0.18, 0.14, 50, { enabled, priority: 0.18 });
    }
    return;
  }

  // --- Eventos del jugador local y de la cancha ---
  if (kind === 'jump_smash') {
    gamepadManager.rumblePattern(
      [
        { delayMs: 0, strong: 1.0, weak: 0.95, durationMs: 135 },
        { delayMs: 115, strong: 0.45, weak: 0.65, durationMs: 95 },
      ],
      { enabled, priority: 1.0 },
    );
  } else if (kind === 'hit_smash') {
    gamepadManager.rumbleDual(0.92, 0.85, 170, { enabled, priority: 0.92 });
  } else if (kind === 'hit_perfect') {
    gamepadManager.rumbleDual(
      Math.min(0.65, 0.34 + intensity * 0.26),
      Math.min(0.92, 0.58 + intensity * 0.3),
      105,
      { enabled, priority: 0.78 },
    );
  } else if (kind === 'hit_effect') {
    gamepadManager.rumbleDual(
      Math.min(0.45, 0.18 + power * 0.22),
      Math.min(0.75, 0.45 + intensity * 0.26),
      95,
      { enabled, priority: 0.62 },
    );
  } else if (kind === 'hit_alta') {
    gamepadManager.rumbleDual(
      Math.min(0.32, 0.12 + power * 0.18),
      Math.min(0.5, 0.28 + intensity * 0.2),
      75,
      { enabled, priority: 0.48 },
    );
  } else if (kind === 'hit_rasante') {
    const scaled = Math.min(0.78, Math.max(0.22, Math.max(intensity, power * 0.85) * 0.78));
    const ms = Math.round(48 + intensity * 72);
    gamepadManager.rumbleDual(scaled * 0.72, scaled, ms, { enabled, priority: scaled });
  } else if (kind === 'hit_weak') {
    gamepadManager.rumbleDual(0.06, 0.22, 36, { enabled, priority: 0.25 });
  } else if (kind === 'swing_miss') {
    gamepadManager.rumbleDual(0.0, 0.28, 60, { enabled, priority: 0.28 });
  } else if (kind === 'dive_start') {
    // Intento de salvada: sensación ligera y ágil de deslizamiento
    gamepadManager.rumbleDual(0.26, 0.42, 95, { enabled, priority: 0.44 });
  } else if (kind === 'dive_save') {
    // Salvada exitosa: impacto nítido distinto a un intento vacío
    gamepadManager.rumbleDual(0.42, 0.72, 115, { enabled, priority: 0.72 });
  } else if (kind === 'jump_takeoff') {
    gamepadManager.rumbleDual(0.16, 0.36, 55, { enabled, priority: 0.36 });
  } else if (kind === 'jump_land') {
    gamepadManager.rumbleDual(0.38 + intensity * 0.16, 0.12, 95, { enabled, priority: 0.52 });
  } else if (kind === 'stamina_low') {
    gamepadManager.rumblePattern(
      [
        { delayMs: 0, strong: 0.0, weak: 0.42, durationMs: 45 },
        { delayMs: 85, strong: 0.0, weak: 0.42, durationMs: 45 },
      ],
      { enabled, priority: 0.42 },
    );
  } else if (kind === 'wall_frontis') {
    if (intensity >= 0.45) {
      gamepadManager.rumbleDual(
        Math.min(0.62, 0.2 + intensity * 0.42),
        Math.min(0.28, 0.08 + intensity * 0.2),
        Math.round(50 + intensity * 55),
        { enabled, priority: 0.35 + intensity * 0.25 },
      );
    }
  } else if (kind === 'wall_back' && intensity >= 0.55) {
    gamepadManager.rumbleDual(Math.min(0.42, 0.18 + intensity * 0.24), 0.08, 65, {
      enabled,
      priority: 0.32,
    });
  } else if (kind === 'chapa') {
    gamepadManager.rumblePattern(
      [
        { delayMs: 0, strong: 0.7, weak: 0.85, durationMs: 80 },
        { delayMs: 95, strong: 0.45, weak: 0.6, durationMs: 75 },
      ],
      { enabled, priority: 0.85 },
    );
  } else if (kind === 'pasa') {
    gamepadManager.rumbleDual(0.25, 0.48, 95, { enabled, priority: 0.48 });
  }
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FrontenisScene | null>(null);
  const offscreenBallUpdaterRef = useRef<OffscreenBallUpdater | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const localEngineRef = useRef<FrontenisMatchEngine | null>(null);
  const onlineStateRef = useRef<MatchState | null>(null);
  const onlinePredictorRef = useRef<OnlineStatePredictor>(new OnlineStatePredictor());
  const socketRef = useRef<TypedSocket | null>(null);
  const screenRef = useRef<Screen>('menu');
  const initialSessionRef = useRef(loadSessionState());
  const userStateHydratedRef = useRef(false);
  const userStateSyncTimerRef = useRef<number | null>(null);
  const didRestoreScreenRef = useRef(false);
  const skipFirstNavSaveRef = useRef(true);
  const authValidatedOnceRef = useRef(false);
  const activeRoomCodeRef = useRef<string | null>(initialSessionRef.current.activeRoomCode);

  const [screen, setScreen] = useState<Screen>('menu');
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [sceneLoadState, setSceneLoadState] = useState<{
    status: SceneLoadStatus;
    progress: number;
    stage: string;
  }>({ status: 'loading', progress: 6, stage: 'Preparando pista' });
  const [sceneRetryKey, setSceneRetryKey] = useState(0);
  const isSceneReady = sceneLoadState.status === 'ready';
  const [authToken, setAuthToken] = useState<string | null>(() => loadAuthToken());
  const [authUser, setAuthUser] = useState<AuthUser | null>(() =>
    loadAuthToken() ? loadCachedAuthUser() : null,
  );
  const authTokenRef = useRef<string | null>(authToken);
  authTokenRef.current = authToken;
  const authUserRef = useRef<AuthUser | null>(authUser);
  authUserRef.current = authUser;
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const token = loadAuthToken();
    const cached = token ? loadCachedAuthUser() : null;
    return cached ? authUserToProfile(cached) : loadTempProfile();
  });
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const { transitionState, runTransition, flashRevealTransition } = useScreenTransition(
    settings.screenTransitions,
  );
  const runTransitionRef = useRef(runTransition);
  runTransitionRef.current = runTransition;
  const flashRevealRef = useRef(flashRevealTransition);
  flashRevealRef.current = flashRevealTransition;
  const [gamepadInfo, setGamepadInfo] = useState<GamepadInfo>({
    connected: false,
    name: null,
    family: 'generic',
    vibrationSupport: 'none',
  });
  const [gamepadManualOverride, setGamepadManualOverride] = useState(false);
  const [gamepadToast, setGamepadToast] = useState<{
    kind: 'connected' | 'disconnected';
    name: string | null;
  } | null>(null);
  const [gamepadNavState, setGamepadNavState] = useState<GamepadNavState>({
    active: false,
    hasTabs: false,
    canRotate3d: false,
    canSkip: false,
  });
  const gamepadConnectedRef = useRef(false);
  const gamepadToastTimerRef = useRef<number | null>(null);
  const prevGamepadConnectedRef = useRef<boolean | null>(null);

  const gamepadPriority = gamepadInfo.connected && !gamepadManualOverride;
  const effectiveControlScheme: ControlScheme = gamepadPriority
    ? 'gamepad'
    : settings.controlScheme;
  const effectiveControlSchemeRef = useRef<ControlScheme>(effectiveControlScheme);
  effectiveControlSchemeRef.current = effectiveControlScheme;
  const isTouchDevice = useIsTouchDevice();
  const touchControlsActive = shouldShowTouchControls(
    settings.touchControlsMode,
    isTouchDevice,
    gamepadPriority,
  );
  const touchControlsActiveRef = useRef(touchControlsActive);
  touchControlsActiveRef.current = touchControlsActive;
  const [showPlayTierInfo, setShowPlayTierInfo] = useState(false);
  const [showAntennaInfo, setShowAntennaInfo] = useState(false);
  const [hideAntennaOnStartup, setHideAntennaOnStartup] = useState<boolean>(() =>
    hasSeenAntennaIntro(),
  );
  const didAutoOpenAntennaRef = useRef(false);
  useEffect(() => {
    if (!isSceneReady || screen !== 'menu' || didAutoOpenAntennaRef.current) return;
    didAutoOpenAntennaRef.current = true;
    if (!hasSeenAntennaIntro()) {
      setHideAntennaOnStartup(true);
      setShowAntennaInfo(true);
    }
  }, [isSceneReady, screen]);
  const handleCloseAntennaInfo = useCallback(() => {
    setSeenAntennaIntro(hideAntennaOnStartup);
    setShowAntennaInfo(false);
  }, [hideAntennaOnStartup]);
  const handleChangePlayTier = useCallback((tier: PlayTier) => {
    setSettings((s) => {
      if (tier === 'competitive' && s.playTier !== 'competitive' && !s.hideCompetitiveInfo) {
        setShowPlayTierInfo(true);
      }
      return { ...s, playTier: tier };
    });
    if (screenRef.current === 'playing_practice' && localEngineRef.current) {
      localEngineRef.current.state.config.playTier = tier;
      setMatchState(localEngineRef.current.getSnapshot());
    }
  }, []);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSoloModal, setShowSoloModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showTipsModal, setShowTipsModal] = useState(false);
  const [practiceMenuFocused, setPracticeMenuFocused] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [showControlsOverlay, setShowControlsOverlay] = useState(false);
  const [showSoundtrackModal, setShowSoundtrackModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [showScoreboardHeld, setShowScoreboardHeld] = useState(false);
  const [showScoreboardTouch, setShowScoreboardTouch] = useState(false);
  const [showTouchEditor, setShowTouchEditor] = useState(false);
  const [myRanking, setMyRanking] = useState<LeaderboardEntry | null>(() =>
    getCachedMyRanking(profile.id),
  );
  const [lastMatchStats, setLastMatchStats] = useState<PlayerMatchStats | null>(null);
  const [allMatchStats, setAllMatchStats] = useState<Record<string, PlayerMatchStats> | null>(null);
  const [lastRankingUpdate, setLastRankingUpdate] = useState<PlayerRankingUpdate | null>(null);
  const [soundtrackTab, setSoundtrackTab] = useState<'tracks' | 'credits'>('tracks');
  const [lockerInitialTab, setLockerInitialTab] = useState<LoadoutTab>(
    () => initialSessionRef.current.lockerTab,
  );
  const lockerReturnRef = useRef<'menu' | 'lobby'>(initialSessionRef.current.lockerReturn);
  const lockerPreviewRef = useRef<LoadoutPreviewState>({
    characterId: resolveCharacterId(profile.characterId),
    racketId: resolveRacketId(profile.racketId),
    courtTheme: settings.courtTheme,
    focus: 'character',
    userYaw: 0,
  });
  const [playbackUI, setPlaybackUI] = useState<MusicPlaybackSnapshot>(() =>
    soundEngine.getMusicPlaybackSnapshot(),
  );
  const [trackToast, setTrackToast] = useState<SoundtrackTrack | null>(null);
  const lastToastTrackIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isPausedRef = useRef(false);

  const [serverOnline, setServerOnline] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const [reconnectingRoom, setReconnectingRoom] = useState<boolean>(() =>
    Boolean(
      initialSessionRef.current.activeRoomCode &&
        (initialSessionRef.current.screen === 'lobby' ||
          initialSessionRef.current.screen === 'playing_online'),
    ),
  );
  const reconnectingRoomRef = useRef(reconnectingRoom);
  reconnectingRoomRef.current = reconnectingRoom;
  const [rejoinOffer, setRejoinOffer] = useState<RejoinOffer | null>(null);
  useEffect(() => {
    roomRef.current = room;
    if (room) {
      activeRoomCodeRef.current = room.code;
      setReconnectingRoom(false);
      setRejoinOffer(null);
      patchSessionState({ activeRoomCode: room.code });
    }
  }, [room]);
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [spectatorCameraMode, setSpectatorCameraMode] = useState<SpectatorCameraMode>('auto');
  const [activeSpectatorAutoAngle, setActiveSpectatorAutoAngle] =
    useState<Exclude<SpectatorCameraMode, 'auto'>>('stands');
  const spectatorCameraModeRef = useRef<SpectatorCameraMode>('auto');
  spectatorCameraModeRef.current = spectatorCameraMode;

  const [matchState, setMatchState] = useState<MatchState | null>(null);
  // Categoría efectiva: en partida o sala manda la config del partido/sala; en menús, la preferencia local.
  const activePlayTier: PlayTier =
    (screen === 'playing_local' || screen === 'playing_online') && matchState
      ? resolvePlayTier(matchState.config.playTier)
      : screen === 'lobby' && room
        ? resolvePlayTier(room.config.playTier)
        : settings.playTier;
  const isCompetitiveMode = activePlayTier === 'competitive';
  // Cancha efectiva: en partida online o sala manda la config del partido/sala; en menús, la preferencia local.
  const activeCourtTheme: CourtThemeId =
    screen === 'playing_online' && matchState?.config.courtTheme
      ? resolveCourtThemeId(matchState.config.courtTheme)
      : screen === 'playing_online' && room?.config.courtTheme
        ? resolveCourtThemeId(room.config.courtTheme)
        : screen === 'lobby' && room?.config.courtTheme
          ? resolveCourtThemeId(room.config.courtTheme)
          : settings.courtTheme;
  const activeCourtThemeRef = useRef<CourtThemeId>(activeCourtTheme);
  activeCourtThemeRef.current = activeCourtTheme;
  // Momento del día efectivo: en partida online manda el sorteo del servidor; fuera de partida, la preferencia local.
  const activeLightingPreset: LightingPreset =
    screen === 'playing_online' && matchState?.config.lightingPreset
      ? resolveLightingPreset(matchState.config.lightingPreset)
      : screen === 'playing_online' && room?.config.lightingPreset
        ? resolveLightingPreset(room.config.lightingPreset)
        : settings.lightingPreset;
  const activeLightingPresetRef = useRef<LightingPreset>(activeLightingPreset);
  activeLightingPresetRef.current = activeLightingPreset;
  // Ayudas visuales: siempre activas en tutorial; siempre desactivadas en Competitivo; opcionales en Casual.
  const assistsEnabled =
    screen === 'playing_tutorial' || (!isCompetitiveMode && !settings.noAssists);
  const assistsEnabledRef = useRef(assistsEnabled);
  assistsEnabledRef.current = assistsEnabled;
  const [effectActiveUI, setEffectActiveUI] = useState(false);
  const [localAimXUI, setLocalAimXUI] = useState(0);
  const [localAimWallUI, setLocalAimWallUI] = useState<AimWall>('frontis');
  const [currentTrackName, setCurrentTrackName] = useState(() =>
    soundEngine.getCurrentMatchSongName(),
  );
  const [musicIntensityUI, setMusicIntensityUI] = useState<MusicIntensity>(() =>
    soundEngine.getMatchIntensity(),
  );
  const [serveChargeUI, setServeChargeUI] = useState<ServeChargeState>({
    charging: false,
    power: 0.15,
    side: 'forehand',
    mode: 'serve',
  });
  const [fpLookUI, setFpLookUI] = useState<FirstPersonLookState>({
    yaw: 0,
    pitch: 0.06,
    zoom: 10.5,
    pointerLocked: false,
    lookingBack: false,
  });
  const [lastSoloConfig, setLastSoloConfig] = useState<MatchConfig>(
    () => initialSessionRef.current.lastSoloConfig,
  );

  // Estado del modo práctica
  const [practiceSubMode, setPracticeSubMode] = useState<PracticeSubMode>(
    () => initialSessionRef.current.practiceConfig.subMode,
  );
  const [practiceDrill, setPracticeDrill] = useState<PracticeDrill>(
    () => initialSessionRef.current.practiceConfig.drill,
  );
  const [practiceDifficulty, setPracticeDifficulty] = useState<BotDifficulty>(
    () => initialSessionRef.current.practiceConfig.difficulty,
  );
  const [practiceRuleSet, setPracticeRuleSet] = useState<RuleSet>(
    () => initialSessionRef.current.practiceConfig.ruleSet,
  );
  const [practiceBallType, setPracticeBallType] = useState<BallType>(
    () => initialSessionRef.current.practiceConfig.ballType,
  );
  const practiceSubModeRef = useRef<PracticeSubMode>(initialSessionRef.current.practiceConfig.subMode);
  const practiceDrillRef = useRef<PracticeDrill>(initialSessionRef.current.practiceConfig.drill);
  const practiceDifficultyRef = useRef<BotDifficulty>(initialSessionRef.current.practiceConfig.difficulty);
  const practiceRuleSetRef = useRef<RuleSet>(initialSessionRef.current.practiceConfig.ruleSet);
  const practiceBallTypeRef = useRef<BallType>(initialSessionRef.current.practiceConfig.ballType);
  const practiceMachineTimerRef = useRef<number>(0);

  useEffect(() => {
    practiceSubModeRef.current = practiceSubMode;
  }, [practiceSubMode]);
  useEffect(() => {
    practiceDrillRef.current = practiceDrill;
  }, [practiceDrill]);
  useEffect(() => {
    practiceDifficultyRef.current = practiceDifficulty;
  }, [practiceDifficulty]);
  useEffect(() => {
    practiceRuleSetRef.current = practiceRuleSet;
  }, [practiceRuleSet]);
  useEffect(() => {
    practiceBallTypeRef.current = practiceBallType;
  }, [practiceBallType]);

  // Estado del tutorial interactivo
  const [tutStepIdx, setTutStepIdx] = useState(() => initialSessionRef.current.tutorial.stepIdx);
  const [tutSubStage, setTutSubStage] = useState(0);
  const [tutAttempts, setTutAttempts] = useState(0);
  const [tutCompleted, setTutCompleted] = useState(() => initialSessionRef.current.tutorial.completed);
  const [tutLiveCue, setTutLiveCue] = useState<TutorialLiveCue | null>(null);
  const [tutCoachPopup, setTutCoachPopup] = useState<TutorialCoachPopup | null>(null);
  const tutCtxRef = useRef<{
    stepIdx: number;
    subStage: number;
    attempts: number;
    completed: boolean;
    reachedMoveTargets: number;
    sprintTicks: number;
    drillState: 'idle' | 'prep' | 'active' | 'evaluating' | 'celebrating';
    stateTimer: number;
    pendingNextSubStage: boolean;
    pendingShot: {
      shotId: number;
      shotType: 'rasante' | 'alta';
      swingSide: 'forehand' | 'backhand';
      power: number;
      hadEffect: boolean;
      aimedLeftWall: boolean;
      wasAirborne: boolean;
      wasDiveSave: boolean;
    } | null;
    popupTimer: number;
    popupId: number;
    lastShotId: number;
    lastCueKey: string;
    wrongSideNotified: boolean;
    jumpDeniedNotified: boolean;
    prevPhase: string;
  }>({
    stepIdx: 0,
    subStage: 0,
    attempts: 0,
    completed: false,
    reachedMoveTargets: 0,
    sprintTicks: 0,
    drillState: 'idle',
    stateTimer: 0,
    pendingNextSubStage: false,
    pendingShot: null,
    popupTimer: 0,
    popupId: 0,
    lastShotId: 0,
    lastCueKey: '',
    wrongSideNotified: false,
    jumpDeniedNotified: false,
    prevPhase: 'serve_ready',
  });

  const localTeamRef = useRef<Team>('A');
  const vibrationRef = useRef(settings.gamepadVibration);
  const profileRef = useRef(profile);
  const replayRecorderRef = useRef<ReplayRecorder>(new ReplayRecorder());
  const replaySessionRef = useRef<{
    active: boolean;
    clip: PointReplayClip | null;
    time: number;
    holdTimer: number;
  }>({
    active: false,
    clip: null,
    time: 0,
    holdTimer: 0,
  });
  const [replayUI, setReplayUI] = useState<{
    clip: PointReplayClip;
    playbackTime: number;
    activeCamera: Exclude<ReplayCameraAngle, 'auto'>;
    effectiveSpeed: number;
  } | null>(null);
  const replayActiveRef = useRef(false);
  const [replayWaitingOthers, setReplayWaitingOthers] = useState(false);
  const replayEnterPendingRef = useRef(false);
  const replayExitPendingRef = useRef(false);
  const introEndingRef = useRef(false);
  const introLineupWipedRef = useRef(false);
  const matchOverRevealedRef = useRef(false);
  const matchOverTransitioningRef = useRef(false);
  const [matchOverRevealed, setMatchOverRevealed] = useState(false);
  const onlinePrevPhaseRef = useRef<MatchState['phase'] | null>(null);
  const onlineReplayAnticipatedRef = useRef(false);
  const onlineIntroAnticipatedRef = useRef(false);

  const resetMatchTransitionFlags = useCallback(() => {
    replayEnterPendingRef.current = false;
    replayExitPendingRef.current = false;
    introEndingRef.current = false;
    introLineupWipedRef.current = false;
    matchOverRevealedRef.current = false;
    matchOverTransitioningRef.current = false;
    setMatchOverRevealed(false);
    onlinePrevPhaseRef.current = null;
    onlineReplayAnticipatedRef.current = false;
    onlineIntroAnticipatedRef.current = false;
  }, []);

  useEffect(() => {
    replayActiveRef.current = replayUI !== null;
  }, [replayUI]);
  const handleSkipReplay = useCallback(() => {
    const rs = replaySessionRef.current;
    if (!rs.active || !rs.clip) return;
    soundEngine.playUiClick();
    if (screenRef.current === 'playing_online') {
      setReplayWaitingOthers(true);
      socketRef.current?.emit('match:skip_replay');
      return;
    }
    if (screenRef.current === 'playing_local') {
      if (replayExitPendingRef.current) return;
      replayExitPendingRef.current = true;
      runTransitionRef.current('replay_out', () => {
        localEngineRef.current?.skipReplay();
        rs.active = false;
        rs.clip = null;
        rs.time = 0;
        rs.holdTimer = 0;
        replayExitPendingRef.current = false;
        sceneRef.current?.resetBallTrail();
        setReplayWaitingOthers(false);
        setReplayUI(null);
        if (localEngineRef.current) {
          setMatchState(localEngineRef.current.getSnapshot());
        }
      });
    }
  }, []);
  const introActiveRef = useRef(false);
  const introTimeRef = useRef(0);
  const [introUI, setIntroUI] = useState<number | null>(null);
  const [introWaitingOthers, setIntroWaitingOthers] = useState(false);
  const startMatchIntro = useCallback(() => {
    introActiveRef.current = true;
    introTimeRef.current = 0;
    introEndingRef.current = false;
    introLineupWipedRef.current = false;
    setIntroWaitingOthers(false);
    setIntroUI(0);
  }, []);
  const handleSkipIntro = useCallback(() => {
    if (!introActiveRef.current) return;
    soundEngine.playUiClick();
    if (screenRef.current === 'playing_online') {
      setIntroWaitingOthers(true);
      socketRef.current?.emit('match:skip_intro');
      return;
    }
    if (introEndingRef.current) return;
    introEndingRef.current = true;
    runTransitionRef.current('intro_to_live', () => {
      introActiveRef.current = false;
      introTimeRef.current = 0;
      introEndingRef.current = false;
      setIntroWaitingOthers(false);
      setIntroUI(null);
    });
  }, []);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    return soundEngine.subscribeMatchSong((info) => {
      setCurrentTrackName(info.name);
      setMusicIntensityUI(info.intensity);
    });
  }, []);

  useEffect(() => {
    if (settings.preferredTrackId) {
      soundEngine.setPreferredInitialTrack(settings.preferredTrackId);
    }
    return soundEngine.subscribeMusicPlayback((snap) => {
      setPlaybackUI(snap);
      const curScreen = screenRef.current;
      const inMatch =
        curScreen === 'playing_local' ||
        curScreen === 'playing_practice' ||
        curScreen === 'playing_tutorial' ||
        curScreen === 'playing_online';
      if (inMatch && snap.track.id !== lastToastTrackIdRef.current) {
        lastToastTrackIdRef.current = snap.track.id;
        setTrackToast(snap.track);
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setTrackToast(null);
        }, 4200);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return gamepadManager.subscribe((info) => {
      const prev = prevGamepadConnectedRef.current;
      prevGamepadConnectedRef.current = info.connected;
      gamepadConnectedRef.current = info.connected;
      setGamepadInfo(info);

      if (prev !== null && prev !== info.connected) {
        // Al conectar o desconectar mando, restablecer prioridad automática
        setGamepadManualOverride(false);
        if (info.connected) {
          gamepadManager.rumbleUi('confirm');
        }
        setGamepadToast({
          kind: info.connected ? 'connected' : 'disconnected',
          name: info.name,
        });
        if (gamepadToastTimerRef.current !== null) {
          window.clearTimeout(gamepadToastTimerRef.current);
        }
        gamepadToastTimerRef.current = window.setTimeout(() => {
          setGamepadToast(null);
        }, info.connected ? 2600 : 2100);
      } else if (prev === null && info.connected) {
        setGamepadManualOverride(false);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (gamepadToastTimerRef.current !== null) {
        window.clearTimeout(gamepadToastTimerRef.current);
      }
    };
  }, []);

  const isMatchOverlayOpen =
    showPauseModal ||
    showSettingsModal ||
    showRulesModal ||
    showTipsModal ||
    showControlsOverlay ||
    showSoundtrackModal ||
    showLeaderboardModal ||
    showTouchEditor ||
    (screen === 'playing_practice' && practiceMenuFocused);

  useEffect(() => {
    if (screen !== 'playing_practice' && practiceMenuFocused) {
      setPracticeMenuFocused(false);
    }
  }, [screen, practiceMenuFocused]);

  useEffect(() => {
    isPausedRef.current = isMatchOverlayOpen;
  }, [isMatchOverlayOpen]);

  const isReplayActive = replayUI !== null;
  const isIntroActive = introUI !== null;
  const isTransitionCovering =
    transitionState.stage === 'enter' || transitionState.stage === 'hold';

  const isMatchScreen =
    screen === 'playing_local' ||
    screen === 'playing_practice' ||
    screen === 'playing_tutorial' ||
    screen === 'playing_online';
  const isMatchOver = matchState?.phase === 'match_over';
  const isAnyUiModalOpen =
    isMatchOverlayOpen ||
    showAuthModal ||
    showProfileModal ||
    showSoloModal ||
    showPlayTierInfo ||
    showAntennaInfo;
  const isBrowserGuardActive =
    isMatchScreen && !isAnyUiModalOpen && !chatOpen && !isMatchOver;
  const isMatchInProgress = isMatchScreen && !isMatchOver;
  const isUiNavActive =
    isSceneReady &&
    (!isMatchScreen ||
      isAnyUiModalOpen ||
      chatOpen ||
      isReplayActive ||
      isIntroActive ||
      isMatchOver);
  const uiNavActiveRef = useRef(isUiNavActive);
  uiNavActiveRef.current = isUiNavActive;

  useEffect(() => {
    const nav = new GamepadUINavigator({
      isEnabled: () => uiNavActiveRef.current,
      isConnected: () => gamepadConnectedRef.current,
      deadzone: () => settingsRef.current.gamepadDeadzone,
      onStateChange: (next) => setGamepadNavState(next),
    });
    nav.start();
    return () => nav.stop();
  }, []);

  const browserGuardRef = useRef<BrowserGameplayGuard | null>(null);
  const browserGuardActiveRef = useRef(isBrowserGuardActive);
  browserGuardActiveRef.current = isBrowserGuardActive;
  const matchInProgressRef = useRef(isMatchInProgress);
  matchInProgressRef.current = isMatchInProgress;
  const boundKeyCodesRef = useRef<Set<string>>(new Set());
  {
    const nextBound = new Set<string>();
    const activeSchemeBinds = settings.controlBindings[effectiveControlScheme];
    if (activeSchemeBinds) {
      for (const bind of Object.values(activeSchemeBinds)) {
        for (const code of getBindingKeyCodes(bind)) {
          nextBound.add(code);
          if (code === 'ShiftLeft') nextBound.add('ShiftRight');
        }
      }
    }
    boundKeyCodesRef.current = nextBound;
  }

  useEffect(() => {
    const guard = new BrowserGameplayGuard({
      isGameplayActive: () => browserGuardActiveRef.current,
      isMatchInProgress: () => matchInProgressRef.current,
      getBoundKeyCodes: () => boundKeyCodesRef.current,
    });
    browserGuardRef.current = guard;
    guard.attach();
    return () => {
      guard.detach();
      browserGuardRef.current = null;
    };
  }, []);

  useEffect(() => {
    browserGuardRef.current?.sync();
  }, [isBrowserGuardActive, isMatchInProgress]);

  useEffect(() => {
    screenRef.current = screen;
    const isPlaying =
      screen === 'playing_local' ||
      screen === 'playing_practice' ||
      screen === 'playing_tutorial' ||
      screen === 'playing_online';
    const shouldReleasePointerLock =
      !isPlaying || isMatchOverlayOpen || chatOpen || isMatchOver;
    inputRef.current?.setEnabled(
      isSceneReady &&
        isPlaying &&
        !isMatchOverlayOpen &&
        !chatOpen &&
        !isReplayActive &&
        !isIntroActive &&
        !isTransitionCovering,
      shouldReleasePointerLock,
    );
    if (shouldReleasePointerLock && document.pointerLockElement) {
      inputRef.current?.releasePointerLockForUi();
    }
    if (!isPlaying) {
      sceneRef.current?.setTutorialTarget(null);
      soundEngine.setChargeAudio(false, 0);
      setShowPauseModal(false);
      setShowControlsOverlay(false);
      setShowScoreboardHeld(false);
      setShowScoreboardTouch(false);
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      introActiveRef.current = false;
      introTimeRef.current = 0;
      setIntroWaitingOthers(false);
      setIntroUI(null);
      resetMatchTransitionFlags();
    }
    soundEngine.setMusicTrack(isPlaying ? 'match' : 'menu');
  }, [
    isSceneReady,
    screen,
    isMatchOverlayOpen,
    chatOpen,
    isMatchOver,
    isReplayActive,
    isIntroActive,
    isTransitionCovering,
    resetMatchTransitionFlags,
  ]);

  useEffect(() => {
    soundEngine.setMuted(settings.muted);
    soundEngine.setMusicEnabled(settings.musicEnabled);
    soundEngine.setMusicVolume(settings.musicVolume);
    soundEngine.setMusicShuffle(settings.musicShuffle);
    soundEngine.setMusicAdaptive(settings.musicAdaptive);
    soundEngine.setSfxVolume(settings.sfxVolume);
    inputRef.current?.setScheme(effectiveControlScheme);
    inputRef.current?.setBindings(settings.controlBindings);
    inputRef.current?.setSensitivity(settings.mouseSensitivity);
    inputRef.current?.setDeadzone(settings.gamepadDeadzone);
    inputRef.current?.setCameraMode(settings.cameraMode);
    inputRef.current?.setFreeLookEnabled(settings.freeLookEnabled);
    inputRef.current?.setTouchMode(touchControlsActive);
    vibrationRef.current = settings.gamepadVibration;
    gamepadManager.setVibrationEnabled(settings.gamepadVibration);
    sceneRef.current?.setCameraMode(settings.cameraMode);
    sceneRef.current?.setGraphicsQuality(settings.graphicsQuality);
    document.documentElement.dataset.perfMode =
      settings.graphicsQuality === 'performance' ? 'true' : 'false';
    if (screen !== 'locker') {
      sceneRef.current?.setCourtTheme(activeCourtTheme);
    }
    sceneRef.current?.setLightingPreset(activeLightingPreset);
    soundEngine.setWeatherAmbience(activeLightingPreset);
    sceneRef.current?.setAssistsEnabled(assistsEnabled);
    saveSettings(settings);
  }, [
    settings,
    effectiveControlScheme,
    assistsEnabled,
    touchControlsActive,
    activeCourtTheme,
    activeLightingPreset,
    screen,
  ]);

  const cycleLightingPreset = useCallback(() => {
    setSettings((s) => ({ ...s, lightingPreset: getNextLightingPreset(s.lightingPreset) }));
  }, []);

  // Atajos rápidos globales en partida: V (1P/3P), H (Controles), Esc (Pausa / Cerrar modales)
  useEffect(() => {
    const heldKeys = new Set<string>();
    const matchesShortcutKey = (bind: InputBinding | undefined, code: string): boolean => {
      if (!bind) return false;
      if (bind.kind === 'key') return bind.code === code;
      if (
        bind.kind === 'combo' &&
        bind.first.kind === 'key' &&
        bind.second.kind === 'key'
      ) {
        return (
          (bind.first.code === code && heldKeys.has(bind.second.code)) ||
          (bind.second.code === code && heldKeys.has(bind.first.code))
        );
      }
      return false;
    };
    const isShortcutHeld = (bind: InputBinding | undefined): boolean => {
      if (!bind) return false;
      if (bind.kind === 'key') return heldKeys.has(bind.code);
      if (
        bind.kind === 'combo' &&
        bind.first.kind === 'key' &&
        bind.second.kind === 'key'
      ) {
        return heldKeys.has(bind.first.code) && heldKeys.has(bind.second.code);
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      heldKeys.add(e.code);
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      const cur = screenRef.current;
      const inMatch =
        cur === 'playing_local' ||
        cur === 'playing_practice' ||
        cur === 'playing_tutorial' ||
        cur === 'playing_online';

      const scoreboardBind = getBinding(
        settings.controlBindings,
        effectiveControlScheme,
        'scoreboard',
      );
      if (matchesShortcutKey(scoreboardBind, e.code)) {
        if (
          inMatch &&
          !showPauseModal &&
          !showSettingsModal &&
          !showRulesModal &&
          !showSoundtrackModal &&
          !showLeaderboardModal &&
          !showControlsOverlay
        ) {
          e.preventDefault();
          if (!e.repeat) {
            setShowScoreboardHeld(true);
          }
          return;
        }
      }

      if (e.repeat) return;
      const hasSystemMod = e.ctrlKey || e.metaKey || e.altKey;

      // Atajos exclusivos del modo práctica: P (enfocar menú), R (reiniciar saque) / T (lanzar bola)
      if (cur === 'playing_practice' && !hasSystemMod) {
        if (e.code === 'KeyP' && !showPauseModal && !showSettingsModal && !showControlsOverlay && !showRulesModal && !showSoundtrackModal && !showTouchEditor) {
          e.preventDefault();
          soundEngine.playUiClick();
          setPracticeMenuFocused((v) => !v);
          return;
        }
        if (!isPausedRef.current) {
          if (e.code === 'KeyR') {
            e.preventDefault();
            soundEngine.playUiClick();
            localEngineRef.current?.resetPracticeServe(profileRef.current.id);
            practiceMachineTimerRef.current = 0.75;
            return;
          }
          if (e.code === 'KeyT') {
            e.preventDefault();
            soundEngine.playUiClick();
            launchPracticeDrillBallRef.current();
            return;
          }
        }
      }

      // Atajo para saltar la presentación inicial de cancha y equipos
      if (introActiveRef.current && inMatch && !isPausedRef.current) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleSkipIntro();
          return;
        }
      }

      // Atajo para saltar la repetición (en online requiere acuerdo de todos los jugadores)
      if (replayActiveRef.current && inMatch && !isPausedRef.current) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleSkipReplay();
          return;
        }
      }

      const toggleCamBind = getBinding(
        settings.controlBindings,
        effectiveControlScheme,
        'toggleCam',
      );
      if (
        matchesShortcutKey(toggleCamBind, e.code) &&
        inMatch &&
        !isPausedRef.current &&
        !replayActiveRef.current
      ) {
        soundEngine.playUiClick();
        setSettings((s) => ({
          ...s,
          cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
        }));
        return;
      }

      if (!hasSystemMod && e.code === 'KeyN') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        soundEngine.playNextTrack();
        return;
      }

      if (!hasSystemMod && e.code === 'KeyB') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        soundEngine.playPrevTrack();
        return;
      }

      if (!hasSystemMod && e.code === 'KeyM') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        setSoundtrackTab('tracks');
        setShowSoundtrackModal((open) => !open);
        return;
      }

      // Atajo T para abrir el chat de sala en partidas online (jugadores y espectadores)
      if (
        !hasSystemMod &&
        cur === 'playing_online' &&
        e.code === 'KeyT' &&
        !showPauseModal &&
        !showSettingsModal &&
        !showControlsOverlay &&
        !showRulesModal &&
        !showSoundtrackModal &&
        !showLeaderboardModal
      ) {
        e.preventDefault();
        soundEngine.playUiClick();
        setChatOpen(true);
        setChatUnread(0);
        return;
      }

      // Atajos de cámara para espectadores en partida online
      if (
        cur === 'playing_online' &&
        onlineStateRef.current &&
        !onlineStateRef.current.players.some((p) => p.id === profileRef.current.id) &&
        !showPauseModal &&
        !showSettingsModal &&
        !showControlsOverlay
      ) {
        const order: SpectatorCameraMode[] = [
          'auto',
          'stands',
          'tv',
          'frontis',
          'behind',
          'aerial',
          'ball',
        ];
        if (e.code === 'KeyC') {
          soundEngine.playUiClick();
          setSpectatorCameraMode((prev) => {
            const idx = order.indexOf(prev);
            return order[(idx + 1) % order.length];
          });
          return;
        }
        const digitMatch = /^Digit([1-7])$/.exec(e.code);
        if (digitMatch) {
          const idx = Number(digitMatch[1]) - 1;
          if (order[idx]) {
            soundEngine.playUiClick();
            setSpectatorCameraMode(order[idx]);
            return;
          }
        }
      }

      const helpBind = getBinding(settings.controlBindings, effectiveControlScheme, 'help');
      if (matchesShortcutKey(helpBind, e.code) && inMatch) {
        soundEngine.playUiClick();
        setShowControlsOverlay((open) => !open);
        return;
      }

      if (e.code === 'Escape') {
        if (document.pointerLockElement) return;
        if (chatOpenRef.current) {
          setChatOpen(false);
          return;
        }
        if (showTouchEditor) {
          setShowTouchEditor(false);
          setShowSettingsModal(true);
          return;
        }
        if (showSoundtrackModal) {
          setShowSoundtrackModal(false);
          return;
        }
        if (showLeaderboardModal) {
          setShowLeaderboardModal(false);
          return;
        }
        if (showControlsOverlay) {
          setShowControlsOverlay(false);
          return;
        }
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        if (showRulesModal) {
          setShowRulesModal(false);
          return;
        }
        if (showAntennaInfo) {
          handleCloseAntennaInfo();
          return;
        }
        if (showPlayTierInfo) {
          setShowPlayTierInfo(false);
          return;
        }
        if (showTipsModal) {
          setShowTipsModal(false);
          return;
        }
        if (cur === 'playing_practice' && practiceMenuFocused) {
          setPracticeMenuFocused(false);
          return;
        }
        if (showAuthModal) {
          setShowAuthModal(false);
          return;
        }
        if (showProfileModal) {
          setShowProfileModal(false);
          return;
        }
        if (showSoloModal) {
          setShowSoloModal(false);
          return;
        }
        if (cur === 'locker') {
          soundEngine.playUiClick();
          runTransitionRef.current('locker_close', () => {
            const target = lockerReturnRef.current;
            const restoreCourt =
              target === 'lobby' && roomRef.current?.config.courtTheme
                ? resolveCourtThemeId(roomRef.current.config.courtTheme)
                : settings.courtTheme;
            sceneRef.current?.setCourtTheme(restoreCourt);
            setScreen(target);
          });
          return;
        }
        if (inMatch) {
          soundEngine.playUiClick();
          setShowPauseModal((open) => !open);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
      const scoreboardBind = getBinding(
        settings.controlBindings,
        effectiveControlScheme,
        'scoreboard',
      );
      if (scoreboardBind && !isShortcutHeld(scoreboardBind)) {
        setShowScoreboardHeld(false);
      }
    };
    const onWindowBlur = () => {
      heldKeys.clear();
      setShowScoreboardHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    showTouchEditor,
    showSoundtrackModal,
    showLeaderboardModal,
    showControlsOverlay,
    showSettingsModal,
    showRulesModal,
    showTipsModal,
    showPlayTierInfo,
    showAntennaInfo,
    handleCloseAntennaInfo,
    showAuthModal,
    showProfileModal,
    showSoloModal,
    showPauseModal,
    handleSkipReplay,
    handleSkipIntro,
    settings.controlBindings,
    effectiveControlScheme,
  ]);

  // Soporte de botones de UI en mando (tabla mantenida + cerrar mapa de controles)
  useEffect(() => {
    if (!gamepadInfo.connected) return;
    const isPlaying =
      screen === 'playing_local' ||
      screen === 'playing_practice' ||
      screen === 'playing_tutorial' ||
      screen === 'playing_online';
    if (!isPlaying) return;
    const scoreboardBind = getBinding(settings.controlBindings, 'gamepad', 'scoreboard');
    const helpBind = getBinding(settings.controlBindings, 'gamepad', 'help');
    if (!scoreboardBind && !helpBind && screen !== 'playing_practice') return;

    const isPadBindHeld = (pad: Gamepad, bind: ReturnType<typeof getBinding>): boolean => {
      if (!bind) return false;
      if (bind.kind === 'padButton') return Boolean(pad.buttons[bind.index]?.pressed);
      if (bind.kind === 'padCombo') {
        return Boolean(pad.buttons[bind.mod]?.pressed && pad.buttons[bind.index]?.pressed);
      }
      return false;
    };

    let raf = 0;
    let lastHeld = false;
    // Ignorar si los botones ya venían pulsados al montar/cambiar estado
    let lastHelpHeld = false;
    let lastPracticeToggleHeld = false;
    const initPads = navigator.getGamepads?.() ?? [];
    for (const pad of initPads) {
      if (!pad) continue;
      if (isPadBindHeld(pad, helpBind)) lastHelpHeld = true;
      if (pad.buttons[14]?.pressed) lastPracticeToggleHeld = true;
    }
    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      let held = false;
      let helpHeld = false;
      let practiceToggleHeld = false;
      for (const pad of pads) {
        if (!pad) continue;
        if (isPadBindHeld(pad, scoreboardBind)) held = true;
        if (isPadBindHeld(pad, helpBind)) helpHeld = true;
        if (pad.buttons[14]?.pressed) practiceToggleHeld = true;
      }
      if (held !== lastHeld) {
        lastHeld = held;
        if (!isPausedRef.current) {
          setShowScoreboardHeld(held);
        } else if (!held) {
          setShowScoreboardHeld(false);
        }
      }
      if (helpHeld && !lastHelpHeld && showControlsOverlay) {
        soundEngine.playUiClick();
        setShowControlsOverlay(false);
      }
      // En modo práctica, D← enfoca el menú (navegar adentro usa D-pad/stick; cerrar usa B/Esc)
      if (
        screen === 'playing_practice' &&
        !practiceMenuFocused &&
        practiceToggleHeld &&
        !lastPracticeToggleHeld &&
        !showControlsOverlay &&
        !showPauseModal &&
        !showSettingsModal &&
        !showRulesModal &&
        !showSoundtrackModal &&
        !showTouchEditor
      ) {
        soundEngine.playUiClick();
        gamepadManager.syncButtons(180);
        setPracticeMenuFocused(true);
      }
      lastHelpHeld = helpHeld;
      lastPracticeToggleHeld = practiceToggleHeld;
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(raf);
      setShowScoreboardHeld(false);
    };
  }, [
    gamepadInfo.connected,
    screen,
    practiceMenuFocused,
    settings.controlBindings,
    showControlsOverlay,
    showPauseModal,
    showSettingsModal,
    showRulesModal,
    showSoundtrackModal,
    showTouchEditor,
  ]);

  // Desbloqueo automático de AudioContext + arranque de música en primera interacción del usuario
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Determinar equipo local (en online puede ser A o B)
  const localTeam: Team =
    matchState?.players.find((p) => p.id === profile.id)?.team ?? localTeamRef.current;

  useEffect(() => {
    localTeamRef.current = localTeam;
  }, [localTeam]);

  // Conexión Socket.IO + medición de latencia WSS en vivo
  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    const onConnect = () => {
      setServerOnline(true);
      socket.emit('profile:set', profileRef.current);
      const targetCode = roomRef.current?.code ?? activeRoomCodeRef.current;
      if (targetCode) {
        const shouldAutoRejoin =
          Boolean(roomRef.current) ||
          screenRef.current === 'lobby' ||
          screenRef.current === 'playing_online' ||
          initialSessionRef.current.screen === 'lobby' ||
          initialSessionRef.current.screen === 'playing_online';
        if (shouldAutoRejoin) {
          setReconnectingRoom(true);
          // Reconexión automática tras caída de red, recarga o cierre accidental de ventana
          socket.emit('room:join', { code: targetCode, profile: profileRef.current }, (res) => {
            setReconnectingRoom(false);
            if (res.ok && res.room) {
              activeRoomCodeRef.current = res.room.code;
              setRoom(res.room);
              setChatMessages(res.room.chatHistory ?? []);
              setLobbyError(null);
              if (res.room.status === 'lobby' && screenRef.current === 'menu') {
                setScreen('lobby');
              }
            } else {
              activeRoomCodeRef.current = null;
              clearActiveRoomCode();
              setRoom(null);
              setMatchState(null);
              if (screenRef.current === 'playing_online') {
                setScreen('menu');
              }
              if (
                screenRef.current === 'lobby' ||
                screenRef.current === 'playing_online' ||
                roomRef.current
              ) {
                setLobbyError(res.error ?? 'Ya no puedes volver a esa sala.');
              }
            }
          });
          return;
        }
      }
      // Recarga de página / otra pestaña: ¿hay un lugar reservado esperándome?
      socket.emit('room:find_active', { playerId: profileRef.current.id }, (res) => {
        if (res.ok && res.code && res.status) {
          setRejoinOffer({
            code: res.code,
            status: res.status,
            reserved: Boolean(res.reserved),
            playTier: res.playTier,
          });
        }
      });
    };
    const onDisconnect = () => {
      setServerOnline(false);
      setPingMs(null);
    };
    const onRoomUpdated = (nextRoom: RoomState) => {
      setRoom(nextRoom);
      setLobbyError(null);
      if (Array.isArray(nextRoom.chatHistory)) {
        setChatMessages((prev) => {
          if (prev.length === 0) return nextRoom.chatHistory;
          const seen = new Set(prev.map((m) => m.id));
          const merged = [...prev];
          for (const m of nextRoom.chatHistory) {
            if (!seen.has(m.id)) {
              seen.add(m.id);
              merged.push(m);
            }
          }
          return merged.slice(-60);
        });
      }
    };
    const onRoomReturnedToLobby = () => {
      if (screenRef.current !== 'playing_online') return;
      onlineStateRef.current = null;
      sceneRef.current?.clearPlayerMeshes();
      introActiveRef.current = false;
      introTimeRef.current = 0;
      setIntroUI(null);
      setMatchState(null);
      resetMatchTransitionFlags();
      setScreen('lobby');
    };
    const onRoomChatMessage = (msg: RoomChatMessage) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg].slice(-60);
      });
      if (
        screenRef.current === 'playing_online' &&
        !chatOpenRef.current &&
        msg.senderId !== profileRef.current.id
      ) {
        setChatUnread((c) => c + 1);
      }
    };
    const onMatchStarted = (state: MatchState) => {
      const isSpec = !state.players.some((p) => p.id === profileRef.current.id);
      setLastMatchStats(null);
      setAllMatchStats(null);
      setLastRankingUpdate(null);
      onlineStateRef.current = state;
      onlinePredictorRef.current.reset();
      onlinePredictorRef.current.onServerState(state, profileRef.current.id);
      replayRecorderRef.current.resetAll();
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      resetMatchTransitionFlags();
      sceneRef.current?.setCourtTheme(resolveCourtThemeId(state.config.courtTheme));
      if (state.config.lightingPreset) {
        const resolved = resolveLightingPreset(state.config.lightingPreset);
        sceneRef.current?.setLightingPreset(resolved);
        soundEngine.setWeatherAmbience(resolved);
      }
      sceneRef.current?.resetBallTrail();
      sceneRef.current?.clearPlayerMeshes();
      setMatchState(state);
      if (state.phase === 'intro') {
        startMatchIntro();
      } else {
        introActiveRef.current = false;
        introTimeRef.current = 0;
        setIntroUI(null);
        if (state.phase === 'match_over') {
          matchOverRevealedRef.current = true;
          setMatchOverRevealed(true);
        }
      }
      setScreen('playing_online');
      soundEngine.unlock();
      flashRevealRef.current('match_start', {
        title: isSpec ? 'ESPECTANDO EN VIVO' : 'PARTIDO ONLINE',
        subtitle: `${state.config.mode.toUpperCase()} · ${state.config.ruleSet === 'olimpico' ? 'OLÍMPICO' : 'PREOLÍMPICO'} · ${getBallDef(state.config.ballType).name.toUpperCase()}`,
      });
    };
    const onMatchState = (state: MatchState) => {
      onlineStateRef.current = state;
      onlinePredictorRef.current.onServerState(state, profileRef.current.id);
    };
    const onMatchSfx = (ev: Parameters<typeof soundEngine.play>[0]) => {
      soundEngine.play(ev);
      sceneRef.current?.onGameEvent(ev);
      replayRecorderRef.current.recordSfx(typeof ev === 'string' ? { kind: ev } : ev);
      triggerEventVibration(ev, vibrationRef.current, profileRef.current.id);
    };
    const onMatchPoint = ({ winner }: { winner: Team }) => {
      const isSpec = Boolean(
        onlineStateRef.current &&
          !onlineStateRef.current.players.some((p) => p.id === profileRef.current.id),
      );
      const won = isSpec ? true : winner === localTeamRef.current;
      const ev = won ? 'point_win' : 'point_lose';
      soundEngine.play(ev);
      sceneRef.current?.onGameEvent(ev);
      if (!isSpec) {
        if (won) {
          gamepadManager.rumblePattern(
            [
              { delayMs: 0, strong: 0.45, weak: 0.75, durationMs: 95 },
              { delayMs: 120, strong: 0.78, weak: 0.9, durationMs: 180 },
            ],
            { enabled: vibrationRef.current, priority: 0.92 },
          );
        } else {
          gamepadManager.rumbleDual(0.65, 0.22, 200, {
            enabled: vibrationRef.current,
            priority: 0.72,
          });
        }
      }
    };
    const onMatchOver = ({
      winner,
      playerStats,
      rankingUpdates,
    }: {
      winner: Team;
      setsWon: Record<Team, number>;
      playerStats?: Record<string, PlayerMatchStats>;
      rankingUpdates?: Record<string, PlayerRankingUpdate>;
    }) => {
      const isSpec = Boolean(
        onlineStateRef.current &&
          !onlineStateRef.current.players.some((p) => p.id === profileRef.current.id),
      );
      const won = isSpec ? true : winner === localTeamRef.current;
      soundEngine.playMatchOver(won);
      sceneRef.current?.onGameEvent(won ? 'match_over' : 'point_lose');
      const pid = profileRef.current.id;
      setLastMatchStats(playerStats?.[pid] ?? null);
      setAllMatchStats(playerStats ?? null);
      const upd = rankingUpdates?.[pid] ?? null;
      setLastRankingUpdate(upd);
      if (!isSpec) {
        void fetchMyRanking(pid, authTokenRef.current).then((entry) => {
          if (entry) setMyRanking(entry);
        });
      }
    };

    const onServerVersion = ({ buildId }: { buildId: string }) => {
      if (isNewerBuild(buildId)) {
        setUpdateAvailable(true);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('server:version', onServerVersion);
    socket.on('room:updated', onRoomUpdated);
    socket.on('room:returned_to_lobby', onRoomReturnedToLobby);
    socket.on('room:chat_message', onRoomChatMessage);
    socket.on('match:started', onMatchStarted);
    socket.on('match:state', onMatchState);
    socket.on('match:sfx', onMatchSfx);
    socket.on('match:point', onMatchPoint);
    socket.on('match:over', onMatchOver);

    if (socket.connected) onConnect();

    const pingTimer = setInterval(() => {
      if (socket.connected) {
        socket.emit('net:ping', performance.now(), (sentTime) => {
          setPingMs(Math.max(1, Math.round(performance.now() - sentTime)));
        });
      }
    }, 2200);

    return () => {
      clearInterval(pingTimer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('server:version', onServerVersion);
      socket.off('room:updated', onRoomUpdated);
      socket.off('room:returned_to_lobby', onRoomReturnedToLobby);
      socket.off('room:chat_message', onRoomChatMessage);
      socket.off('match:started', onMatchStarted);
      socket.off('match:state', onMatchState);
      socket.off('match:sfx', onMatchSfx);
      socket.off('match:point', onMatchPoint);
      socket.off('match:over', onMatchOver);
    };
  }, []);

  // Detectar despliegues nuevos al volver a la pestaña o periódicamente (incluso sin socket activo)
  useEffect(() => {
    if (updateAvailable) return;
    let active = true;
    let lastCheckedAt = 0;

    const checkVersion = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheckedAt < 30_000) return;
      lastCheckedAt = now;
      const remoteBuildId = await fetchRemoteBuildId();
      if (active && isNewerBuild(remoteBuildId)) {
        setUpdateAvailable(true);
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkVersion(true);
      }
    }, 3 * 60 * 1000);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.clearInterval(timer);
    };
  }, [updateAvailable]);

  // Sincronizar rango y puntos actuales del jugador para el menú principal
  useEffect(() => {
    let active = true;
    void fetchMyRanking(profile.id, authToken).then((entry) => {
      if (active) setMyRanking(entry);
    });
    return () => {
      active = false;
    };
  }, [profile.id, authToken, serverOnline]);

  // Montar escena 3D Three.js de forma progresiva en segundo plano + bucle principal de render y simulación
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let cancelled = false;
    let rafId = 0;
    let activeScene: FrontenisScene | null = null;

    setSceneLoadState({ status: 'loading', progress: 6, stage: 'Preparando pista' });

    const inputCtrl = new InputController(
      effectiveControlSchemeRef.current,
      settingsRef.current.mouseSensitivity,
      settingsRef.current.gamepadDeadzone,
      settingsRef.current.controlBindings,
    );
    inputCtrl.setCameraMode(settingsRef.current.cameraMode);
    inputCtrl.setFreeLookEnabled(settingsRef.current.freeLookEnabled);
    inputCtrl.setTouchMode(touchControlsActiveRef.current);
    inputCtrl.setActionCallbacks({
      onToggleCamera: () => {
        soundEngine.playUiClick();
        setSettings((s) => ({
          ...s,
          cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
        }));
      },
      onFreeLookChange: (enabled) => {
        setSettings((s) => (s.freeLookEnabled === enabled ? s : { ...s, freeLookEnabled: enabled }));
      },
      onToggleSettings: () => {
        soundEngine.playUiClick();
        const cur = screenRef.current;
        if (
          cur === 'playing_local' ||
          cur === 'playing_practice' ||
          cur === 'playing_tutorial' ||
          cur === 'playing_online'
        ) {
          setShowPauseModal((open) => !open);
        } else {
          setShowSettingsModal((open) => !open);
        }
      },
      onToggleHelp: () => {
        soundEngine.playUiClick();
        setShowControlsOverlay((open) => !open);
      },
    });
    inputCtrl.attach(host);
    inputCtrl.setEnabled(false);
    inputRef.current = inputCtrl;

    let lastTime = performance.now();
    let nextFrameAtMs = lastTime;
    let accumulator = 0;
    let uiThrottle = 0;
    let netSendThrottle = 0;
    let lastSentInput: ReturnType<typeof quantizePlayerInput> | null = null;
    let pauseRenderThrottle = 0;

    const startLoop = (scene: FrontenisScene) => {
      const loop = (now: number) => {
        if (cancelled) return;
        rafId = requestAnimationFrame(loop);

        // No gastar GPU/CPU renderizando cuando la pestaña está oculta
        if (document.hidden) {
          accumulator = 0;
          lastTime = now;
          nextFrameAtMs = now;
          return;
        }

        // Límite de FPS configurable (30 / 60 / ilimitado) sin drift en monitores de 60/120/144 Hz
        const fpsLimit = settingsRef.current.fpsLimit;
        if (fpsLimit !== 'unlimited') {
          const intervalMs = 1000 / fpsLimit;
          if (now < nextFrameAtMs - 1.5) {
            return;
          }
          nextFrameAtMs =
            now - nextFrameAtMs > intervalMs ? now + intervalMs : nextFrameAtMs + intervalMs;
        } else {
          nextFrameAtMs = now;
        }

        const rawDt = (now - lastTime) / 1000;
        lastTime = now;
        const dt = Math.min(rawDt, 0.05);

      const curScreen = screenRef.current;

      if (curScreen === 'menu' || curScreen === 'lobby') {
        scene.renderIdleBackground(dt);
        return;
      }

      if (curScreen === 'locker') {
        const preview = lockerPreviewRef.current;
        scene.setCourtTheme(preview.courtTheme);
        scene.renderShowcase(dt, {
          characterId: preview.characterId,
          racketId: preview.racketId,
          focus: preview.focus,
          userYaw: preview.userYaw,
        });
        return;
      }

      const pid = profileRef.current.id;
      const activeState =
        curScreen === 'playing_online'
          ? onlineStateRef.current
          : localEngineRef.current?.state ?? null;
      const localPlayerObj = activeState?.players.find((p) => p.id === pid);
      const canChargeServe = Boolean(
        activeState &&
          activeState.phase === 'serve_ready' &&
          activeState.serverPlayerId === pid,
      );
      const canChargeRally = Boolean(
        activeState &&
          activeState.phase === 'rally' &&
          activeState.activeTeam === localTeamRef.current,
      );
      if (localPlayerObj) {
        inputCtrl.setLocalPlayerPos(localPlayerObj.x, localPlayerObj.y, localPlayerObj.z);
      }
      inputCtrl.setChargeContext(
        canChargeServe,
        canChargeRally && !localPlayerObj?.isDiving && (localPlayerObj?.diveRecoveryTimer ?? 0) <= 0,
        localPlayerObj?.z ?? 18.0,
        Boolean(localPlayerObj?.isJumping),
      );

      const sampledRaw = inputCtrl.sample(dt);
      const assistPredBounce =
        curScreen === 'playing_online'
          ? onlinePredictorRef.current.getPredictedBounce()
          : activeState?.predictedBounce ?? null;
      const isCompetitiveTick = activeState
        ? resolvePlayTier(activeState.config.playTier) === 'competitive'
        : false;
      const assistAllowed = settingsRef.current.positioningAssist && !isCompetitiveTick;
      const assistResult =
        activeState && localPlayerObj && !isPausedRef.current
          ? computePositioningAssist({
              state: activeState,
              player: localPlayerObj,
              input: sampledRaw,
              predictedBounce: assistPredBounce,
              enabled: settingsRef.current.positioningAssist,
              isCompetitive: isCompetitiveTick,
            })
          : null;
      const sampled =
        assistResult && (assistResult.moveX !== sampledRaw.moveX || assistResult.moveZ !== sampledRaw.moveZ)
          ? { ...sampledRaw, moveX: assistResult.moveX, moveZ: assistResult.moveZ }
          : sampledRaw;
      const assistVisual = assistAllowed
        ? {
            enabled: true,
            active: Boolean(assistResult?.active),
            strength: assistResult?.strength ?? 0,
            dirX: assistResult?.dirX ?? 0,
            dirZ: assistResult?.dirZ ?? -1,
          }
        : null;
      const fpLook = inputCtrl.getFirstPersonLook();
      const serveCharge = inputCtrl.getServeChargeState();
      soundEngine.setChargeAudio(serveCharge.charging, serveCharge.power);

      if (
        curScreen === 'playing_local' ||
        curScreen === 'playing_practice' ||
        curScreen === 'playing_tutorial'
      ) {
        const engine = localEngineRef.current;
        if (!engine) return;

        // Presentación cinemática inicial (3 tomas de dron + alineación de equipos)
        if (curScreen === 'playing_local' && introActiveRef.current) {
          soundEngine.setChargeAudio(false, 0);
          if (!isPausedRef.current) {
            introTimeRef.current = Math.min(MATCH_INTRO_DURATION, introTimeRef.current + dt);
            // Corte televisivo rápido al pasar de las tomas de dron a la alineación de equipos (8.6s)
            if (introTimeRef.current >= 8.34 && !introLineupWipedRef.current) {
              introLineupWipedRef.current = true;
              runTransitionRef.current('intro_lineup', () => {});
            }
            // Transición fluida de la presentación inicial hacia el saque en vivo
            if (introTimeRef.current >= MATCH_INTRO_DURATION - 0.35 && !introEndingRef.current) {
              introEndingRef.current = true;
              runTransitionRef.current('intro_to_live', () => {
                introActiveRef.current = false;
                introTimeRef.current = 0;
                introEndingRef.current = false;
                setIntroUI(null);
              });
            }
          }
          scene.syncIntroAndRender(
            engine.state,
            pid,
            introTimeRef.current,
            isPausedRef.current ? 0 : dt,
          );
          uiThrottle += dt;
          if (introActiveRef.current && uiThrottle >= 0.05) {
            uiThrottle = 0;
            setIntroUI(introTimeRef.current);
          }
          return;
        }

        // Presentación final: transición dramática hacia ganadores celebrando y perdedores
        if (engine.state.phase === 'match_over') {
          soundEngine.setChargeAudio(false, 0);
          if (!matchOverRevealedRef.current) {
            if (!matchOverTransitioningRef.current) {
              matchOverTransitioningRef.current = true;
              const won = (engine.state.matchWinner ?? 'A') === localTeamRef.current;
              const snapOver = engine.getSnapshot();
              runTransitionRef.current(
                won ? 'match_victory' : 'match_defeat',
                () => {
                  matchOverRevealedRef.current = true;
                  matchOverTransitioningRef.current = false;
                  setMatchOverRevealed(true);
                  setMatchState(engine.getSnapshot());
                },
                {
                  subtitle: `${snapOver.scores.A} – ${snapOver.scores.B} · SETS ${snapOver.setsWon.A}–${snapOver.setsWon.B}`,
                },
              );
            }
            scene.syncAndRender(
              engine.state,
              pid,
              sampled.aimX,
              sampled.aimY,
              false,
              0,
              fpLook,
              sampled.aimWall ?? 'frontis',
              sampled.aimWallZ ?? 0,
            );
            return;
          }
          scene.syncOutroAndRender(engine.state, pid, isPausedRef.current ? 0 : dt);
          uiThrottle += dt;
          if (uiThrottle >= 0.1) {
            uiThrottle = 0;
            setMatchState(engine.getSnapshot());
          }
          return;
        }

        // Reproducción de repetición local (multi-ángulo en vivo)
        const rs = replaySessionRef.current;
        if (curScreen === 'playing_local' && rs.active && rs.clip) {
          soundEngine.setChargeAudio(false, 0);
          const clip = rs.clip;
          const prevT = rs.time;
          const effSpeed = isPausedRef.current
            ? 0
            : resolveReplaySpeed(clip, prevT, 'auto');

          if (!isPausedRef.current) {
            if (rs.time < clip.duration) {
              rs.time = Math.min(clip.duration, rs.time + dt * effSpeed);
              const sfxList = collectReplaySfx(clip, prevT, rs.time);
              for (const ev of sfxList) {
                scene.onGameEvent(ev);
                soundEngine.play({ ...ev, intensity: (ev.intensity ?? 0.7) * 0.85 });
              }
            } else {
              rs.holdTimer += dt;
              if (rs.holdTimer >= 0.72 && !replayExitPendingRef.current) {
                replayExitPendingRef.current = true;
                runTransitionRef.current('replay_out', () => {
                  engine.skipReplay();
                  rs.active = false;
                  rs.clip = null;
                  rs.time = 0;
                  rs.holdTimer = 0;
                  replayExitPendingRef.current = false;
                  scene.resetBallTrail();
                  setReplayUI(null);
                  setMatchState(engine.getSnapshot());
                });
              }
            }
          }

          const replayState = sampleReplayState(clip, rs.time);
          const activeCam = resolveDirectorCamera(clip, rs.time);
          scene.syncReplayAndRender(
            replayState,
            pid,
            activeCam,
            isPausedRef.current ? 0 : dt,
            clip.scorerId,
          );

          uiThrottle += dt;
          if (uiThrottle >= 0.04) {
            uiThrottle = 0;
            setReplayUI({
              clip,
              playbackTime: rs.time,
              activeCamera: activeCam,
              effectiveSpeed: effSpeed || 1,
            });
          }
          return;
        }

        // Mientras entra el telón de inicio de repetición, mantener el último cuadro en vivo sin cortes bruscos
        if (curScreen === 'playing_local' && replayEnterPendingRef.current) {
          soundEngine.setChargeAudio(false, 0);
          scene.syncAndRender(
            engine.state,
            pid,
            sampled.aimX,
            sampled.aimY,
            false,
            0,
            fpLook,
            sampled.aimWall ?? 'frontis',
            sampled.aimWallZ ?? 0,
          );
          return;
        }

        if (isPausedRef.current) {
          accumulator = 0;
          // En pausa basta refrescar ~12 FPS (para reflejar cambios en Ajustes sin quemar la GPU al 100%)
          pauseRenderThrottle += dt;
          if (pauseRenderThrottle >= 0.08) {
            pauseRenderThrottle = 0;
            scene.syncAndRender(
              engine.state,
              pid,
              sampled.aimX,
              sampled.aimY,
              false,
              0,
              fpLook,
              sampled.aimWall ?? 'frontis',
              sampled.aimWallZ ?? 0,
              assistVisual,
            );
          }
          return;
        }
        pauseRenderThrottle = 0.08;

        engine.setPlayerInput(pid, sampled);

        accumulator += dt;
        while (accumulator >= FIXED_DT) {
          engine.step(FIXED_DT);
          accumulator -= FIXED_DT;
        }

        const snap = engine.state;
        if (curScreen === 'playing_local') {
          const newClip = replayRecorderRef.current.recordState(snap, dt);
          if (snap.phase === 'replay') {
            const clipToPlay = newClip ?? replayRecorderRef.current.getLatestClip();
            if (clipToPlay) {
              replayEnterPendingRef.current = true;
              const speedTag =
                clipToPlay.maxSpeedKmh > 0 ? ` · ${clipToPlay.maxSpeedKmh} KM/H` : '';
              runTransitionRef.current(
                'replay_in',
                () => {
                  rs.active = true;
                  rs.clip = clipToPlay;
                  rs.time = 0;
                  rs.holdTimer = 0;
                  replayEnterPendingRef.current = false;
                  scene.resetBallTrail();
                  const activeCam = resolveDirectorCamera(clipToPlay, 0);
                  setReplayUI({
                    clip: clipToPlay,
                    playbackTime: 0,
                    activeCamera: activeCam,
                    effectiveSpeed: resolveReplaySpeed(clipToPlay, 0, 'auto'),
                  });
                },
                { subtitle: `PTO #${clipToPlay.pointNumber}${speedTag}` },
              );
              scene.syncAndRender(
                snap,
                pid,
                sampled.aimX,
                sampled.aimY,
                false,
                0,
                fpLook,
                sampled.aimWall ?? 'frontis',
                sampled.aimWallZ ?? 0,
              );
              return;
            } else {
              engine.skipReplay();
            }
          }
        }

        // Máquina lanzapelotas en modo práctica
        if (curScreen === 'playing_practice' && practiceSubModeRef.current === 'machine') {
          if (snap.phase === 'serve_ready') {
            practiceMachineTimerRef.current += dt;
            if (practiceMachineTimerRef.current >= 0.85) {
              practiceMachineTimerRef.current = 0;
              launchPracticeDrillBallRef.current();
            }
          } else {
            practiceMachineTimerRef.current = 0;
          }
        }

        // Lógica de progreso del tutorial interactivo por fases aisladas (10 ejercicios sin partido COM)
        if (curScreen === 'playing_tutorial' && !tutCtxRef.current.completed) {
          const tc = tutCtxRef.current;
          const localPlayer = snap.players.find((p) => p.id === pid);
          const currentStep = TUTORIAL_STEPS[tc.stepIdx];
          const inputMode = getTutorialInputMode(
            touchControlsActiveRef.current,
            effectiveControlSchemeRef.current,
          );

          const setCueIfChanged = (key: string, cue: TutorialLiveCue | null) => {
            if (tc.lastCueKey === key) return;
            tc.lastCueKey = key;
            setTutLiveCue(cue);
          };

          const showCoach = (
            kind: TutorialCoachPopup['kind'],
            title: string,
            message: string,
            duration = 3.2,
          ) => {
            tc.popupId += 1;
            tc.popupTimer = duration;
            setTutCoachPopup({ id: tc.popupId, kind, title, message });
          };

          const prepareCurrentDrill = (prepDelay = 0.72) => {
            if (!currentStep) return;
            const feed = currentStep.getFeed?.(tc.subStage);
            const pos = feed?.playerPos ?? currentStep.startPos;
            const lockShots =
              currentStep.drillKind === 'movement' || currentStep.drillKind === 'sprint';
            engine.setTutorialShotLock(lockShots);
            engine.resetPracticeServe(pid);
            engine.positionPlayer(pid, pos.x, pos.z);
            scene.resetBallTrail();
            tc.pendingShot = null;
            tc.wrongSideNotified = false;
            tc.jumpDeniedNotified = false;
            tc.lastShotId = engine.state.ball.lastShotId;
            if (currentStep.drillKind === 'feed') {
              tc.drillState = 'prep';
              tc.stateTimer = prepDelay;
            } else if (currentStep.drillKind === 'serve') {
              tc.drillState = 'active';
              tc.stateTimer = 0;
            } else {
              tc.drillState = 'idle';
              tc.stateTimer = 0;
            }
          };

          const triggerRetry = (title: string, specificMsg: string) => {
            if (!currentStep) return;
            tc.attempts += 1;
            setTutAttempts(tc.attempts);
            const tipMsg =
              tc.attempts >= 2
                ? `${specificMsg} Consejo: ${currentStep.struggleHint[inputMode]}`
                : specificMsg;
            showCoach('retry', title, tipMsg, tc.attempts >= 2 ? 4.2 : 3.0);
            prepareCurrentDrill(currentStep.drillKind === 'feed' ? 0.95 : 0);
          };

          const triggerSuccess = (nextSubStage: boolean, title: string, message: string) => {
            soundEngine.play('point_win');
            tc.pendingShot = null;
            tc.pendingNextSubStage = nextSubStage;
            tc.drillState = 'celebrating';
            tc.stateTimer = 1.05;
            setCueIfChanged('celebrating', {
              label: title,
              tone: 'lime',
            });
            showCoach('success', title, message, 3.0);
          };

          if (tc.popupTimer > 0) {
            tc.popupTimer = Math.max(0, tc.popupTimer - dt);
            if (tc.popupTimer === 0) setTutCoachPopup(null);
          }

          if (currentStep) {
            // Fase de celebración breve para ver el golpe completarse antes de avanzar
            if (tc.drillState === 'celebrating') {
              tc.stateTimer = Math.max(0, tc.stateTimer - dt);
              if (tc.stateTimer <= 0) {
                if (tc.pendingNextSubStage && tc.subStage + 1 < currentStep.targetCount) {
                  tc.subStage += 1;
                  tc.attempts = 0;
                  setTutSubStage(tc.subStage);
                  setTutAttempts(0);
                  prepareCurrentDrill(0.75);
                } else if (tc.stepIdx + 1 >= TUTORIAL_STEPS.length) {
                  tc.completed = true;
                  setTutCompleted(true);
                  setCueIfChanged('done', null);
                  scene.setTutorialTarget(null);
                  engine.setTutorialShotLock(true);
                } else {
                  tc.stepIdx += 1;
                  tc.subStage = 0;
                  tc.attempts = 0;
                  tc.reachedMoveTargets = 0;
                  tc.sprintTicks = 0;
                  setTutStepIdx(tc.stepIdx);
                  setTutSubStage(0);
                  setTutAttempts(0);
                  const nextStep = TUTORIAL_STEPS[tc.stepIdx];
                  const nextFeed = nextStep.getFeed?.(0);
                  const nextPos = nextFeed?.playerPos ?? nextStep.startPos;
                  engine.setTutorialShotLock(
                    nextStep.drillKind === 'movement' || nextStep.drillKind === 'sprint',
                  );
                  engine.resetPracticeServe(pid);
                  engine.positionPlayer(pid, nextPos.x, nextPos.z);
                  scene.resetBallTrail();
                  tc.pendingShot = null;
                  tc.lastShotId = engine.state.ball.lastShotId;
                  tc.drillState =
                    nextStep.drillKind === 'feed'
                      ? 'prep'
                      : nextStep.drillKind === 'serve'
                        ? 'active'
                        : 'idle';
                  tc.stateTimer = nextStep.drillKind === 'feed' ? 0.85 : 0;
                  showCoach(
                    'tip',
                    `Fase ${nextStep.index}: ${nextStep.title}`,
                    nextStep.schemeHint[inputMode],
                    3.4,
                  );
                }
              }
            } else if (currentStep.drillKind === 'movement') {
              // Fase 1: Moverse (sin bola, disparos bloqueados)
              engine.setTutorialShotLock(true);
              if (localPlayer && tc.reachedMoveTargets < TUTORIAL_WAYPOINTS.length) {
                const wp = TUTORIAL_WAYPOINTS[tc.reachedMoveTargets];
                scene.setTutorialTarget(wp);
                setCueIfChanged(`move-${tc.reachedMoveTargets}`, {
                  label: `Toca el aro ${tc.reachedMoveTargets + 1}/2`,
                  tone: 'lime',
                  glyphs: ['move'],
                });
                if (Math.hypot(localPlayer.x - wp.x, localPlayer.z - wp.z) < 1.35) {
                  tc.reachedMoveTargets += 1;
                  tc.subStage = tc.reachedMoveTargets;
                  setTutSubStage(tc.subStage);
                  if (tc.reachedMoveTargets >= TUTORIAL_WAYPOINTS.length) {
                    scene.setTutorialTarget(null);
                    triggerSuccess(false, '¡Movimiento dominado!', currentStep.whenToUse);
                  } else {
                    soundEngine.play('point_win');
                    showCoach('tip', '¡Aro 1 listo!', 'Ahora ve al segundo aro brillante.', 2.2);
                  }
                }
              }
            } else if (currentStep.drillKind === 'sprint') {
              // Fase 2: Sprint (sin bola, disparos bloqueados)
              engine.setTutorialShotLock(true);
              scene.setTutorialTarget(null);
              setCueIfChanged('sprint', {
                label: 'Mantén Sprint y muévete',
                tone: 'cyan',
                glyphs: ['sprint', 'move'],
                combineWithPlus: true,
              });
              if (localPlayer?.sprinting) {
                tc.sprintTicks += 1;
                if (tc.sprintTicks >= 16) {
                  triggerSuccess(false, '¡Sprint listo!', currentStep.whenToUse);
                }
              }
            } else if (currentStep.drillKind === 'serve') {
              // Fase 3: Saque legal (verifica que bote válido entre C3 y C5 sin falta ni pasa)
              engine.setTutorialShotLock(false);
              scene.setTutorialTarget(null);

              if (tc.drillState === 'active') {
                if (serveCharge.charging) {
                  const pct = Math.round(serveCharge.power * 100);
                  if (pct < 25) {
                    setCueIfChanged('serve-low', {
                      label: 'Carga un poco más...',
                      tone: 'amber',
                      holdPrompt: true,
                    });
                  } else if (pct <= 88) {
                    setCueIfChanged('serve-sweet', {
                      label: '¡Zona óptima! Suelta ahora',
                      tone: 'lime',
                      urgent: true,
                    });
                  } else {
                    setCueIfChanged('serve-high', {
                      label: '¡Muy fuerte! Pasará C5',
                      tone: 'rose',
                    });
                  }
                } else {
                  setCueIfChanged('serve-idle', {
                    label: 'Mantén y suelta (45%–85%)',
                    tone: 'lime',
                    glyphs: ['forehand'],
                    holdPrompt: true,
                  });
                }

                // Detectar lanzamiento del saque
                if (
                  snap.ball.lastHitterId === pid &&
                  snap.ball.lastShotId !== tc.lastShotId &&
                  snap.phase === 'rally'
                ) {
                  tc.lastShotId = snap.ball.lastShotId;
                  tc.drillState = 'evaluating';
                  tc.stateTimer = 3.2;
                  setCueIfChanged('serve-eval', {
                    label: 'Observa el bote entre C3 y C5...',
                    tone: 'neutral',
                  });
                }
              } else if (tc.drillState === 'evaluating') {
                tc.stateTimer = Math.max(0, tc.stateTimer - dt);
                if (snap.phase === 'pasa_notice') {
                  triggerRetry(
                    '¡Pasa! Demasiado fuerte',
                    'Rebasó el Cuadro 5. Suelta antes del 88% para un saque legal.',
                  );
                } else if (snap.phase === 'point_over' || snap.phase === 'serve_ready') {
                  const r = snap.lastPointReason;
                  if (r === 'falta_saque') {
                    triggerRetry(
                      'Falta (muy corto)',
                      'No llegó al Cuadro 3. Mantén pulsado un poco más (zona verde/cian).',
                    );
                  } else if (r === 'chapa') {
                    triggerRetry(
                      'Pegó en la chapa',
                      'Apunta ligeramente más arriba de la línea de 1 m.',
                    );
                  } else {
                    triggerRetry(
                      'Saque fuera',
                      'Apunta al centro del frontis y suelta entre 45% y 85%.',
                    );
                  }
                } else if (snap.ball.hitFrontis && snap.ball.bouncesAfterFrontis >= 1) {
                  triggerSuccess(false, '¡Saque legal perfecto!', currentStep.whenToUse);
                } else if (tc.stateTimer <= 0) {
                  prepareCurrentDrill(0);
                }
              }
            } else if (currentStep.drillKind === 'feed' && currentStep.getFeed) {
              // Fases 4–10: Lanzamientos guiados dedicados (sin partido COM)
              engine.setTutorialShotLock(false);
              const feed = currentStep.getFeed(tc.subStage);
              scene.setTutorialTarget(feed.guidePos ?? null);

              if (tc.drillState === 'prep') {
                tc.stateTimer = Math.max(0, tc.stateTimer - dt);
                setCueIfChanged(`prep-${currentStep.id}-${tc.subStage}`, {
                  label: `Prepárate · ${feed.label}`,
                  tone: 'neutral',
                });
                if (tc.stateTimer <= 0) {
                  engine.positionPlayer(pid, feed.playerPos.x, feed.playerPos.z);
                  scene.resetBallTrail();
                  engine.launchPracticeBall({ ...feed, hitFrontis: true });
                  soundEngine.play({ kind: 'wall_frontis', intensity: 0.55 });
                  tc.lastShotId = engine.state.ball.lastShotId;
                  tc.drillState = 'active';
                  tc.stateTimer = 4.5;
                }
              } else if (tc.drillState === 'active') {
                tc.stateTimer = Math.max(0, tc.stateTimer - dt);

                // Avisos inmediatos si falló por lado incorrecto o falta de estamina
                if (localPlayer && localPlayer.wrongSideTimer > 0 && !tc.wrongSideNotified) {
                  tc.wrongSideNotified = true;
                  const exp = localPlayer.expectedSide === 'backhand' ? 'Revés' : 'Derecha';
                  showCoach(
                    'retry',
                    `¡Lado equivocado! Usa ${exp}`,
                    'La pelota está del otro lado de tu cuerpo; usa el golpe de ese lado.',
                    2.4,
                  );
                }
                if (localPlayer && localPlayer.jumpDeniedTimer > 0 && !tc.jumpDeniedNotified) {
                  tc.jumpDeniedNotified = true;
                  showCoach(
                    'retry',
                    'Sin estamina suficiente',
                    'Necesitas al menos 50% de estamina para saltar o lanzarte en plancha.',
                    2.4,
                  );
                }

                // Señales en vivo adaptadas al momento exacto de cada fase
                if (currentStep.id === 'forehand_backhand') {
                  const isFore = tc.subStage === 0;
                  const urgent = snap.ball.bouncesAfterFrontis >= 1 || snap.ball.z >= 13.5;
                  setCueIfChanged(`fb-${tc.subStage}-${urgent ? 'now' : 'wait'}`, {
                    label: urgent
                      ? isFore
                        ? '¡DERECHA AHORA!'
                        : '¡REVÉS AHORA!'
                      : isFore
                        ? 'Espera el bote · Derecha'
                        : 'Espera el bote · Revés',
                    tone: isFore ? 'lime' : 'cyan',
                    glyphs: [isFore ? 'forehand' : 'backhand'],
                    urgent,
                  });
                } else if (currentStep.id === 'power_charge') {
                  const chargedEnough = serveCharge.charging && serveCharge.power >= 0.52;
                  setCueIfChanged(`pwr-${chargedEnough ? 'ready' : 'hold'}`, {
                    label: chargedEnough
                      ? '¡Fuerza lista! Suelta al impactar'
                      : '¡Mantén pulsado para cargar!',
                    tone: chargedEnough ? 'lime' : 'amber',
                    glyphs: ['forehand'],
                    holdPrompt: !chargedEnough,
                    urgent: chargedEnough,
                  });
                } else if (currentStep.id === 'effect') {
                  const effOn = sampled.effectHeld || Boolean(localPlayer?.effectActive);
                  setCueIfChanged(`eff-${effOn ? 'on' : 'off'}`, {
                    label: effOn ? '¡Efecto listo! Golpea ahora' : 'Activa Efecto + primero',
                    tone: 'cyan',
                    glyphs: effOn ? ['forehand'] : ['effect', 'forehand'],
                    combineWithPlus: !effOn,
                    urgent: effOn && snap.ball.bouncesAfterFrontis >= 1,
                  });
                } else if (currentStep.id === 'left_wall') {
                  const onWall = sampled.aimWall === 'left_wall';
                  setCueIfChanged(`lw-${onWall ? 'wall' : 'aim'}`, {
                    label: onWall
                      ? '¡Mira en pared! Golpea de Revés'
                      : 'Apunta a la pared izquierda',
                    tone: onWall ? 'cyan' : 'amber',
                    glyphs: onWall ? ['backhand'] : ['aim'],
                    urgent: onWall && snap.ball.bouncesAfterFrontis >= 1,
                  });
                } else if (currentStep.id === 'jump_smash') {
                  const inSmashWindow =
                    snap.ball.bouncesAfterFrontis >= 1 && snap.ball.y >= 1.35;
                  setCueIfChanged(`js-${inSmashWindow ? 'now' : 'wait'}`, {
                    label: inSmashWindow
                      ? '¡SALTA Y REMATA AHORA!'
                      : 'Espera a que el globo bote y suba...',
                    tone: 'amber',
                    glyphs: ['jump', 'forehand'],
                    combineWithPlus: true,
                    urgent: inSmashWindow,
                  });
                } else if (currentStep.id === 'dive_save') {
                  const inDiveWindow = snap.ball.bouncesAfterFrontis >= 1;
                  setCueIfChanged(`ds-${inDiveWindow ? 'now' : 'wait'}`, {
                    label: inDiveWindow
                      ? '¡LÁNZATE A SALVAR!'
                      : 'Espera el bote hacia tu derecha...',
                    tone: 'rose',
                    glyphs: ['dive'],
                    urgent: inDiveWindow,
                  });
                }

                // Detectar impacto del jugador local sobre la bola lanzada
                if (snap.ball.lastHitterId === pid && snap.ball.lastShotId !== tc.lastShotId) {
                  tc.lastShotId = snap.ball.lastShotId;
                  const estPower =
                    sampled.shotPower ??
                    (snap.ball.speedKmh >= 130 ? 0.72 : snap.ball.speedKmh >= 105 ? 0.58 : 0.32);
                  tc.pendingShot = {
                    shotId: snap.ball.lastShotId,
                    shotType: localPlayer?.swingType ?? 'rasante',
                    swingSide: snap.ball.lastShotSide,
                    power: estPower,
                    hadEffect:
                      snap.ball.spinY < -65 ||
                      Boolean(localPlayer?.effectActive) ||
                      sampled.effectHeld,
                    aimedLeftWall:
                      localPlayer?.aimWall === 'left_wall' || sampled.aimWall === 'left_wall',
                    wasAirborne:
                      Boolean(localPlayer?.isJumping) || snap.ball.lastShotQuality === 'remate',
                    wasDiveSave:
                      Boolean(localPlayer?.isDiving) ||
                      snap.ball.lastShotLabel.toLowerCase().includes('salv'),
                  };
                  tc.drillState = 'evaluating';
                  tc.stateTimer = 2.0;
                  setCueIfChanged('eval-shot', {
                    label: '¡Buen contacto!',
                    tone: 'neutral',
                  });
                } else if (
                  snap.phase === 'point_over' ||
                  snap.phase === 'serve_ready' ||
                  tc.stateTimer <= 0
                ) {
                  triggerRetry('Se escapó la bola', currentStep.schemeHint[inputMode]);
                }
              } else if (tc.drillState === 'evaluating' && tc.pendingShot) {
                tc.stateTimer = Math.max(0, tc.stateTimer - dt);
                const shot = tc.pendingShot;

                if (snap.phase === 'point_over' || snap.phase === 'serve_ready') {
                  const r = snap.lastPointReason;
                  if (r === 'chapa') {
                    triggerRetry(
                      'Pegó en la chapa',
                      'El tiro fue demasiado bajo (< 1 m). Apunta un poco más arriba en el frontis.',
                    );
                  } else if (r === 'fuera_frontis' || r === 'fuera_arriba') {
                    triggerRetry(
                      'Se fue fuera',
                      'Apunta dentro de las líneas del frontis para que cuente.',
                    );
                  } else {
                    triggerRetry('No llegó al frontis', currentStep.schemeHint[inputMode]);
                  }
                } else if (snap.ball.hitFrontis) {
                  // ¡La pelota llegó limpia al frontis! Verificar si cumplió el objetivo específico
                  if (currentStep.id === 'forehand_backhand') {
                    const expected = tc.subStage === 0 ? 'forehand' : 'backhand';
                    if (shot.swingSide === expected) {
                      triggerSuccess(
                        true,
                        tc.subStage === 0 ? '¡Derecha limpia!' : '¡Revés perfecto!',
                        tc.subStage === 0
                          ? 'Ahora probemos el Revés hacia tu izquierda.'
                          : currentStep.whenToUse,
                      );
                    } else {
                      triggerRetry(
                        tc.subStage === 0 ? 'Usa Derecha' : 'Usa Revés',
                        currentStep.schemeHint[inputMode],
                      );
                    }
                  } else if (currentStep.id === 'power_charge') {
                    if (shot.power >= 0.52 || snap.lastShotSpeedKmh >= 115) {
                      triggerSuccess(false, '¡Golpe cargado potente!', currentStep.whenToUse);
                    } else {
                      triggerRetry(
                        'Faltó cargar potencia',
                        'Mantén pulsado antes de que llegue la bola (≥55%) y suelta al impactar.',
                      );
                    }
                  } else if (currentStep.id === 'effect') {
                    if (shot.hadEffect) {
                      triggerSuccess(false, '¡Cortada con Efecto +!', currentStep.whenToUse);
                    } else {
                      triggerRetry(
                        'Faltó Efecto +',
                        'Activa o mantén Efecto + mientras ejecutas el golpe.',
                      );
                    }
                  } else if (currentStep.id === 'left_wall') {
                    if (shot.aimedLeftWall || snap.ball.touchedSideWall) {
                      triggerSuccess(false, '¡Doble pared limpia!', currentStep.whenToUse);
                    } else {
                      triggerRetry(
                        'Fue directo al frontis',
                        'Apunta primero a la pared izquierda hasta que la mira cambie a cian.',
                      );
                    }
                  } else if (currentStep.id === 'jump_smash') {
                    if (shot.wasAirborne) {
                      triggerSuccess(false, '¡REMATE AÉREO!', currentStep.whenToUse);
                    } else {
                      triggerRetry(
                        'Golpeaste desde el suelo',
                        'Espera a que el globo suba sobre tu cabeza, salta y golpea en el aire.',
                      );
                    }
                  } else if (currentStep.id === 'dive_save') {
                    if (shot.wasDiveSave) {
                      triggerSuccess(false, '¡SALVADA EN PLANCHA!', currentStep.whenToUse);
                    } else {
                      triggerRetry(
                        'Golpeaste de pie',
                        'Espera a que la bola baje hacia el aro derecho y pulsa Salvar (Plancha).',
                      );
                    }
                  }
                } else if (tc.stateTimer <= 0) {
                  prepareCurrentDrill(0.6);
                }
              }
            }
          }

          tc.prevPhase = snap.phase;
        } else {
          scene.setTutorialTarget(null);
        }

        scene.syncAndRender(
          snap,
          pid,
          sampled.aimX,
          sampled.aimY,
          sampled.effectHeld,
          dt,
          fpLook,
          sampled.aimWall ?? 'frontis',
          sampled.aimWallZ ?? 0,
          assistVisual,
        );

        uiThrottle += dt;
        if (uiThrottle >= 0.04) {
          uiThrottle = 0;
          setMatchState(engine.getSnapshot());
          setEffectActiveUI(sampled.effectHeld);
          setLocalAimXUI(sampled.aimX);
          setLocalAimWallUI(sampled.aimWall ?? 'frontis');
          setServeChargeUI(serveCharge);
          setFpLookUI(fpLook);
        }
      } else if (curScreen === 'playing_online') {
        const sock = socketRef.current;
        const state = onlineStateRef.current;
        const rs = replaySessionRef.current;

        if (state) {
          const prevOnlinePhase = onlinePrevPhaseRef.current;
          onlinePrevPhaseRef.current = state.phase;

          // Presentación cinemática inicial sincronizada por el servidor en online
          if (state.phase === 'intro') {
            soundEngine.setChargeAudio(false, 0);
            const serverIntroTime = Math.max(
              0,
              Math.min(MATCH_INTRO_DURATION, MATCH_INTRO_DURATION - state.phaseTimer),
            );
            // Avanzar localmente con dt para cámara fluida (el servidor envía intro a 10 Hz);
            // corregir suavemente solo si hay deriva apreciable o salto grande (ej. espectador o pestaña oculta).
            if (!introActiveRef.current) {
              introActiveRef.current = true;
              introTimeRef.current = serverIntroTime;
            } else {
              const drift = serverIntroTime - introTimeRef.current;
              if (Math.abs(drift) > 0.75) {
                introTimeRef.current = serverIntroTime;
              } else {
                introTimeRef.current = Math.min(MATCH_INTRO_DURATION, introTimeRef.current + dt);
                if (Math.abs(drift) > 0.25) {
                  introTimeRef.current = Math.max(
                    0,
                    Math.min(MATCH_INTRO_DURATION, introTimeRef.current + drift * Math.min(1, dt * 4)),
                  );
                }
              }
            }
            const smoothIntroTime = introTimeRef.current;
            if (smoothIntroTime >= 8.34 && !introLineupWipedRef.current) {
              introLineupWipedRef.current = true;
              runTransitionRef.current('intro_lineup', () => {});
            }
            if (
              (smoothIntroTime >= MATCH_INTRO_DURATION - 0.35 ||
                (state.phaseTimer <= 0.35 && state.phaseTimer > 0)) &&
              !onlineIntroAnticipatedRef.current
            ) {
              onlineIntroAnticipatedRef.current = true;
              runTransitionRef.current('intro_to_live', () => {});
            }
            scene.syncIntroAndRender(
              state,
              pid,
              smoothIntroTime,
              isPausedRef.current ? 0 : dt,
            );
            uiThrottle += dt;
            if (uiThrottle >= 0.05) {
              uiThrottle = 0;
              setIntroUI(smoothIntroTime);
            }
            return;
          } else if (introActiveRef.current) {
            introActiveRef.current = false;
            introTimeRef.current = 0;
            setIntroWaitingOthers(false);
            setIntroUI(null);
            if (!onlineIntroAnticipatedRef.current) {
              flashRevealRef.current('intro_to_live');
            }
            onlineIntroAnticipatedRef.current = false;
          }

          // Presentación final online mostrando ganadores y perdedores con transición dramática
          if (state.phase === 'match_over') {
            soundEngine.setChargeAudio(false, 0);
            introActiveRef.current = false;
            setIntroUI(null);
            if (!matchOverRevealedRef.current) {
              if (!matchOverTransitioningRef.current) {
                matchOverTransitioningRef.current = true;
                const isSpecOver = !state.players.some((p) => p.id === pid);
                const winnerTeamOver = state.matchWinner ?? 'A';
                const won = isSpecOver ? true : winnerTeamOver === localTeamRef.current;
                runTransitionRef.current(
                  won ? 'match_victory' : 'match_defeat',
                  () => {
                    matchOverRevealedRef.current = true;
                    matchOverTransitioningRef.current = false;
                    setMatchOverRevealed(true);
                    setMatchState({
                      ...state,
                      scores: { ...state.scores },
                      setsWon: { ...state.setsWon },
                      players: state.players.map((p) => ({ ...p })),
                      ball: { ...state.ball },
                    });
                  },
                  {
                    ...(isSpecOver ? { title: `¡EQUIPO ${winnerTeamOver} GANÓ!` } : {}),
                    subtitle: `${state.scores.A} – ${state.scores.B} · SETS ${state.setsWon.A}–${state.setsWon.B}`,
                  },
                );
              }
              scene.syncAndRender(
                state,
                pid,
                sampled.aimX,
                sampled.aimY,
                false,
                0,
                fpLook,
                sampled.aimWall ?? 'frontis',
                sampled.aimWallZ ?? 0,
              );
              return;
            }
            scene.syncOutroAndRender(state, pid, isPausedRef.current ? 0 : dt);
            uiThrottle += dt;
            if (uiThrottle >= 0.1) {
              uiThrottle = 0;
              setMatchState({
                ...state,
                scores: { ...state.scores },
                setsWon: { ...state.setsWon },
                players: state.players.map((p) => ({ ...p })),
                ball: { ...state.ball },
              });
            }
            return;
          }

          // Anticipar el barrido de entrada a repetición justo antes de que expire point_over
          if (
            state.phase === 'point_over' &&
            state.phaseTimer <= 0.36 &&
            state.phaseTimer > 0 &&
            !onlineReplayAnticipatedRef.current
          ) {
            onlineReplayAnticipatedRef.current = true;
            runTransitionRef.current('replay_in', () => {});
          } else if (state.phase === 'serve_ready' || state.phase === 'rally') {
            onlineReplayAnticipatedRef.current = false;
          }

          const newClip = replayRecorderRef.current.recordState(state, dt);

          // Entrar en modo repetición cuando el servidor cambia a 'replay'
          if (state.phase === 'replay' && !rs.active) {
            const clipToPlay = newClip ?? replayRecorderRef.current.getLatestClip();
            if (clipToPlay) {
              rs.active = true;
              rs.clip = clipToPlay;
              rs.time = 0;
              rs.holdTimer = 0;
              setReplayWaitingOthers(false);
              scene.resetBallTrail();
              if (!onlineReplayAnticipatedRef.current) {
                const speedTag =
                  clipToPlay.maxSpeedKmh > 0 ? ` · ${clipToPlay.maxSpeedKmh} KM/H` : '';
                flashRevealRef.current('replay_in', {
                  subtitle: `PTO #${clipToPlay.pointNumber}${speedTag}`,
                });
              }
              onlineReplayAnticipatedRef.current = false;
            }
          } else if (state.phase !== 'replay' && rs.active) {
            rs.active = false;
            rs.clip = null;
            rs.time = 0;
            rs.holdTimer = 0;
            setReplayWaitingOthers(false);
            scene.resetBallTrail();
            setReplayUI(null);
            if (prevOnlinePhase === 'replay') {
              flashRevealRef.current('replay_out');
            }
          }

          if (rs.active && rs.clip && state.phase === 'replay') {
            soundEngine.setChargeAudio(false, 0);
            const clip = rs.clip;
            const prevT = rs.time;
            const effSpeed = isPausedRef.current
              ? 0
              : resolveReplaySpeed(clip, prevT, 'auto');

            if (!isPausedRef.current && rs.time < clip.duration) {
              rs.time = Math.min(clip.duration, rs.time + dt * effSpeed);
              const sfxList = collectReplaySfx(clip, prevT, rs.time);
              for (const ev of sfxList) {
                scene.onGameEvent(ev);
                soundEngine.play({ ...ev, intensity: (ev.intensity ?? 0.7) * 0.85 });
              }
            }

            const activeCam = resolveDirectorCamera(clip, rs.time);
            scene.syncReplayAndRender(
              sampleReplayState(clip, rs.time),
              pid,
              activeCam,
              isPausedRef.current ? 0 : dt,
              clip.scorerId,
            );

            uiThrottle += dt;
            if (uiThrottle >= 0.04) {
              uiThrottle = 0;
              setReplayUI({
                clip,
                playbackTime: rs.time,
                activeCamera: activeCam,
                effectiveSpeed: effSpeed || 1,
              });
            }
            return;
          }

          const isSpectatingNow = !state.players.some((p) => p.id === pid);

          if (!isSpectatingNow) {
            netSendThrottle += dt;
            if (sock?.connected) {
              const qInput = quantizePlayerInput(sampled);
              if (shouldSendInputNow(qInput, lastSentInput, netSendThrottle)) {
                netSendThrottle = 0;
                lastSentInput = qInput;
                sock.emit('match:input', qInput);
              }
            }
          } else {
            soundEngine.setChargeAudio(false, 0);
          }

          // Render 3D a 60–144 FPS con predicción local (0 ms al moverse) y dead-reckoning de pelota
          const predictedState =
            onlinePredictorRef.current.sampleRenderState(dt, pid, sampled) ?? state;

          if (isSpectatingNow) {
            const resolvedAngle = scene.syncSpectatorAndRender(
              predictedState,
              spectatorCameraModeRef.current,
              dt,
            );
            uiThrottle += dt;
            if (uiThrottle >= 0.06) {
              uiThrottle = 0;
              setMatchState({
                ...predictedState,
                scores: { ...predictedState.scores },
                setsWon: { ...predictedState.setsWon },
                players: predictedState.players.map((p) => ({ ...p })),
                ball: { ...predictedState.ball },
              });
              setActiveSpectatorAutoAngle((prev) =>
                prev === resolvedAngle ? prev : resolvedAngle,
              );
            }
          } else {
            scene.syncAndRender(
              predictedState,
              pid,
              sampled.aimX,
              sampled.aimY,
              sampled.effectHeld,
              dt,
              fpLook,
              sampled.aimWall ?? 'frontis',
              sampled.aimWallZ ?? 0,
              assistVisual,
            );
            uiThrottle += dt;
            if (uiThrottle >= 0.055) {
              uiThrottle = 0;
              setMatchState({
                ...predictedState,
                scores: { ...predictedState.scores },
                setsWon: { ...predictedState.setsWon },
                players: predictedState.players.map((p) => ({ ...p })),
                ball: { ...predictedState.ball },
              });
              setEffectActiveUI(sampled.effectHeld);
              setLocalAimXUI(sampled.aimX);
              setLocalAimWallUI(sampled.aimWall ?? 'frontis');
              setServeChargeUI(serveCharge);
              setFpLookUI(fpLook);
            }
          }
        } else {
          scene.renderIdleBackground(dt);
        }
      }
      };

      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    };

    const initialSettings = settingsRef.current;
    void FrontenisScene.createAsync(host, {
      courtTheme: initialSettings.courtTheme,
      quality: initialSettings.graphicsQuality,
      lightingPreset: initialSettings.lightingPreset,
      isCancelled: () => cancelled,
      onProgress: (info) => {
        if (!cancelled) {
          setSceneLoadState({ status: 'loading', progress: info.progress, stage: info.stage });
        }
      },
    })
      .then((scene) => {
        if (!scene) return;
        if (cancelled) {
          scene.dispose();
          return;
        }
        activeScene = scene;
        sceneRef.current = scene;

        const latest = settingsRef.current;
        scene.setCameraMode(latest.cameraMode);
        scene.setGraphicsQuality(latest.graphicsQuality);
        scene.setCourtTheme(activeCourtThemeRef.current);
        scene.setLightingPreset(activeLightingPresetRef.current);
        scene.setAssistsEnabled(assistsEnabledRef.current);
        scene.setOffscreenBallCallback((ballState) => {
          offscreenBallUpdaterRef.current?.(ballState);
        });

        inputCtrl.setAimResolvers({
          screenToAim: (ndcX, ndcY, playerZ, allowLeftWall, allowFreeAim, playerPos) =>
            scene.projectScreenToCourtAim(
              ndcX,
              ndcY,
              playerZ,
              allowLeftWall,
              allowFreeAim,
              playerPos,
            ),
          centerToAim: (playerZ, allowLeftWall, allowFreeAim, playerPos) =>
            scene.projectCameraCenterToCourtAim(
              playerZ,
              allowLeftWall,
              allowFreeAim,
              playerPos,
            ),
        });

        startLoop(scene);
        setSceneLoadState({ status: 'ready', progress: 100, stage: '¡Listo!' });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[FrontenisScene] Error al inicializar la escena 3D:', err);
        setSceneLoadState({ status: 'error', progress: 0, stage: 'Error de carga' });
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      inputCtrl.detach();
      activeScene?.dispose();
      activeScene = null;
      sceneRef.current = null;
      inputRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneRetryKey]);

  const applyPersistedUserState = useCallback((userState?: PersistedUserState | null) => {
    if (!userState) return;
    if (userState.settings && typeof userState.settings === 'object') {
      setSettings((prev) => sanitizeGameSettings(userState.settings, prev));
    }
    if (userState.lastSoloConfig) {
      setLastSoloConfig(sanitizeMatchConfig(userState.lastSoloConfig));
    }
    if (userState.practiceConfig) {
      const nextP = sanitizePracticeConfig(userState.practiceConfig);
      practiceSubModeRef.current = nextP.subMode;
      practiceDrillRef.current = nextP.drill;
      practiceDifficultyRef.current = nextP.difficulty;
      practiceRuleSetRef.current = nextP.ruleSet;
      practiceBallTypeRef.current = nextP.ballType;
      setPracticeSubMode(nextP.subMode);
      setPracticeDrill(nextP.drill);
      setPracticeDifficulty(nextP.difficulty);
      setPracticeRuleSet(nextP.ruleSet);
      setPracticeBallType(nextP.ballType);
    }
    if (userState.tutorial) {
      setTutStepIdx(userState.tutorial.stepIdx);
      setTutCompleted(userState.tutorial.completed);
    }
  }, []);

  const buildPersistedUserStatePayload = useCallback((): PersistedUserState => {
    return {
      settings: settingsRef.current as unknown as Record<string, unknown>,
      lastSoloConfig: lastSoloConfigRef.current,
      practiceConfig: {
        subMode: practiceSubModeRef.current,
        drill: practiceDrillRef.current,
        difficulty: practiceDifficultyRef.current,
        ruleSet: practiceRuleSetRef.current,
        ballType: practiceBallTypeRef.current,
      },
      tutorial: {
        stepIdx: tutStepIdxRef.current,
        completed: tutCompletedRef.current,
      },
      lastRoomCode: activeRoomCodeRef.current,
    };
  }, []);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lastSoloConfigRef = useRef(lastSoloConfig);
  lastSoloConfigRef.current = lastSoloConfig;
  const tutStepIdxRef = useRef(tutStepIdx);
  tutStepIdxRef.current = tutStepIdx;
  const tutCompletedRef = useRef(tutCompleted);
  tutCompletedRef.current = tutCompleted;

  // Validar/recuperar sesión guardada (cookie HttpOnly o token local) al iniciar y al volver la conexión
  useEffect(() => {
    if (authValidatedOnceRef.current && !serverOnline) return;
    const token = loadAuthToken();
    let cancelled = false;
    void fetchCurrentUser(token).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        authValidatedOnceRef.current = true;
        const resolvedToken = res.token || token || null;
        if (resolvedToken) {
          authTokenRef.current = resolvedToken;
          setAuthToken(resolvedToken);
        }
        setAuthUser(res.user);
        const synced = authUserToProfile(res.user);
        const idChanged = profileRef.current.id !== synced.id;
        profileRef.current = synced;
        setProfile(synced);
        socketRef.current?.emit('profile:set', synced);
        applyPersistedUserState(res.userState);
        userStateHydratedRef.current = true;
        if (idChanged && socketRef.current?.connected && !roomRef.current) {
          socketRef.current.emit('room:find_active', { playerId: synced.id }, (found) => {
            if (found.ok && found.code && found.status) {
              setRejoinOffer({
                code: found.code,
                status: found.status,
                reserved: Boolean(found.reserved),
                playTier: found.playTier,
              });
            }
          });
        }
      } else if (!loadAuthToken() && res.error === 'Sesión expirada.') {
        authValidatedOnceRef.current = true;
        userStateHydratedRef.current = false;
        authTokenRef.current = null;
        setAuthToken(null);
        setAuthUser(null);
        const guest = loadTempProfile();
        profileRef.current = guest;
        setProfile(guest);
        socketRef.current?.emit('profile:set', guest);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [serverOnline, applyPersistedUserState]);

  // Persistir navegación y preferencias en caché del navegador (localStorage + sessionStorage + cookie de sala)
  useEffect(() => {
    if (skipFirstNavSaveRef.current) {
      skipFirstNavSaveRef.current = false;
      return;
    }
    if (reconnectingRoom && screen === 'menu') return;
    patchSessionState({
      screen,
      activeRoomCode: activeRoomCodeRef.current,
      lockerTab: lockerInitialTab,
      lockerReturn: lockerReturnRef.current,
      lastSoloConfig,
      practiceConfig: {
        subMode: practiceSubMode,
        drill: practiceDrill,
        difficulty: practiceDifficulty,
        ruleSet: practiceRuleSet,
        ballType: practiceBallType,
      },
      tutorial: {
        stepIdx: tutStepIdx,
        completed: tutCompleted,
      },
    });
  }, [
    screen,
    reconnectingRoom,
    lockerInitialTab,
    lastSoloConfig,
    practiceSubMode,
    practiceDrill,
    practiceDifficulty,
    practiceRuleSet,
    practiceBallType,
    tutStepIdx,
    tutCompleted,
  ]);

  // Sincronización automática (con debounce) del estado del usuario registrado hacia SQLite
  useEffect(() => {
    if (!authUser || !userStateHydratedRef.current) return;
    if (userStateSyncTimerRef.current !== null) {
      window.clearTimeout(userStateSyncTimerRef.current);
    }
    userStateSyncTimerRef.current = window.setTimeout(() => {
      userStateSyncTimerRef.current = null;
      void saveUserState(buildPersistedUserStatePayload(), authTokenRef.current);
    }, 1200);
    return () => {
      if (userStateSyncTimerRef.current !== null) {
        window.clearTimeout(userStateSyncTimerRef.current);
      }
    };
  }, [
    authUser,
    settings,
    lastSoloConfig,
    practiceSubMode,
    practiceDrill,
    practiceDifficulty,
    practiceRuleSet,
    practiceBallType,
    tutStepIdx,
    tutCompleted,
    room?.code,
    buildPersistedUserStatePayload,
  ]);

  // Guardar snapshot periódico de partida local + flush síncrono al cerrar/ocultar la pestaña
  useEffect(() => {
    const flushNow = () => {
      if (!(reconnectingRoomRef.current && screenRef.current === 'menu')) {
        patchSessionState({
          screen: screenRef.current,
          activeRoomCode: activeRoomCodeRef.current,
          lockerReturn: lockerReturnRef.current,
          lastSoloConfig: lastSoloConfigRef.current,
          practiceConfig: {
            subMode: practiceSubModeRef.current,
            drill: practiceDrillRef.current,
            difficulty: practiceDifficultyRef.current,
            ruleSet: practiceRuleSetRef.current,
            ballType: practiceBallTypeRef.current,
          },
          tutorial: {
            stepIdx: tutStepIdxRef.current,
            completed: tutCompletedRef.current,
          },
        });
      }
      if (screenRef.current === 'playing_local' && localEngineRef.current) {
        saveLocalMatchSnapshot(localEngineRef.current.getSnapshot());
      }
      if (authUserRef.current && userStateHydratedRef.current) {
        void saveUserState(buildPersistedUserStatePayload(), authTokenRef.current);
      }
    };

    const interval = window.setInterval(() => {
      if (screenRef.current === 'playing_local' && localEngineRef.current) {
        if (localEngineRef.current.state.phase === 'match_over') {
          clearLocalMatchSnapshot();
        } else {
          saveLocalMatchSnapshot(localEngineRef.current.getSnapshot());
        }
      }
    }, 1500);

    const onVisibility = () => {
      if (document.hidden) flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [buildPersistedUserStatePayload]);

  const handleSaveProfile = useCallback((next: PlayerProfile) => {
    profileRef.current = next;
    setProfile(next);
    socketRef.current?.emit('profile:set', next);
    const token = authTokenRef.current;
    if (token) {
      void updateAccountProfile(token, {
        avatarId: next.avatarId,
        kitColor: next.kitColor,
        characterId: next.characterId,
        racketId: next.racketId,
      }).then((res) => {
        if (res.ok) {
          setAuthUser(res.user);
        }
      });
    } else {
      saveTempProfile(next);
    }
  }, []);

  const handleOpenAuth = useCallback((mode: AuthModalMode = 'login') => {
    setAuthModalMode(mode);
    setShowProfileModal(false);
    setShowAuthModal(true);
  }, []);

  const handleAuthSuccess = useCallback(
    (token: string, user: AuthUser, userState?: PersistedUserState | null) => {
      authTokenRef.current = token;
      setAuthToken(token);
      setAuthUser(user);
      const nextProfile = authUserToProfile(user);
      applyPersistedUserState(userState);
      userStateHydratedRef.current = true;
      runTransition(
        'profile_save',
        () => {
          profileRef.current = nextProfile;
          setProfile(nextProfile);
          socketRef.current?.emit('profile:set', nextProfile);
          setShowAuthModal(false);
        },
        { subtitle: user.username.toUpperCase() },
      );
    },
    [runTransition, applyPersistedUserState],
  );

  const handleLogout = useCallback(() => {
    if (userStateSyncTimerRef.current !== null) {
      window.clearTimeout(userStateSyncTimerRef.current);
      userStateSyncTimerRef.current = null;
    }
    userStateHydratedRef.current = false;
    const prevToken = authTokenRef.current;
    void logoutAccount(prevToken);
    authTokenRef.current = null;
    setAuthToken(null);
    setAuthUser(null);
    const guest = loadTempProfile();
    runTransition(
      'profile_save',
      () => {
        profileRef.current = guest;
        setProfile(guest);
        socketRef.current?.emit('profile:set', guest);
        setShowProfileModal(false);
      },
      { subtitle: 'MODO INVITADO' },
    );
  }, [runTransition]);

  const handleSaveProfileWithTransition = useCallback(
    (next: PlayerProfile) => {
      runTransition(
        'profile_save',
        () => {
          handleSaveProfile(next);
          setShowProfileModal(false);
        },
        { subtitle: next.nickname.toUpperCase() },
      );
    },
    [handleSaveProfile, runTransition],
  );

  const handleOpenLoadout = useCallback(
    (tab: LoadoutTab = 'character', returnTo?: 'menu' | 'lobby') => {
      const targetReturn = returnTo ?? (screenRef.current === 'lobby' ? 'lobby' : 'menu');
      runTransition('locker_open', () => {
        lockerReturnRef.current = targetReturn;
        lockerPreviewRef.current = {
          characterId: resolveCharacterId(profileRef.current.characterId),
          racketId: resolveRacketId(profileRef.current.racketId),
          courtTheme: settings.courtTheme,
          focus: tab,
          userYaw: 0,
        };
        setLockerInitialTab(tab);
        setShowProfileModal(false);
        setShowSoloModal(false);
        setScreen('locker');
      });
    },
    [settings.courtTheme, runTransition],
  );

  const handleCloseLoadout = useCallback(
    (saved = false) => {
      const charDef = getCharacterDef(profileRef.current.characterId);
      const racketDef = getRacketDef(profileRef.current.racketId);
      const courtDef = getCourtThemeInfo(settings.courtTheme);
      runTransition(
        saved ? 'customization_save' : 'locker_close',
        () => {
          const target = lockerReturnRef.current;
          const restoreCourt =
            target === 'lobby' && roomRef.current?.config.courtTheme
              ? resolveCourtThemeId(roomRef.current.config.courtTheme)
              : settings.courtTheme;
          sceneRef.current?.setCourtTheme(restoreCourt);
          setScreen(target);
        },
        saved
          ? { subtitle: `${charDef.name} · ${racketDef.name} · ${courtDef.label}` }
          : undefined,
      );
    },
    [settings.courtTheme, runTransition],
  );

  const handleLoadoutPreviewChange = useCallback((preview: LoadoutPreviewState) => {
    lockerPreviewRef.current = preview;
  }, []);

  const startLocalMatch = useCallback(
    (config: MatchConfig, isTutorial = false) => {
      soundEngine.unlock();
      if (!isTutorial) setLastSoloConfig(config);
      setLastMatchStats(null);
      setAllMatchStats(null);
      setLastRankingUpdate(null);
      const participants = makeLocalParticipants(
        profileRef.current,
        isTutorial ? '1v1' : config.mode,
        isTutorial,
      );
      const engine = new FrontenisMatchEngine(config, participants, {
        onSfx: (ev) => {
          soundEngine.play(ev);
          sceneRef.current?.onGameEvent(ev);
          if (!isTutorial) {
            replayRecorderRef.current.recordSfx(typeof ev === 'string' ? { kind: ev } : ev);
          }
          triggerEventVibration(ev, vibrationRef.current, profileRef.current.id);
        },
        onPoint: (winner) => {
          const ev = winner === 'A' ? 'point_win' : 'point_lose';
          soundEngine.play(ev);
          sceneRef.current?.onGameEvent(ev);
          if (winner === 'A') {
            gamepadManager.rumblePattern(
              [
                { delayMs: 0, strong: 0.3, weak: 0.55, durationMs: 70 },
                { delayMs: 90, strong: 0.22, weak: 0.42, durationMs: 65 },
              ],
              { enabled: vibrationRef.current, priority: 0.62 },
            );
          } else {
            gamepadManager.rumbleDual(0.55, 0.18, 160, {
              enabled: vibrationRef.current,
              priority: 0.58,
            });
          }
        },
        onMatchOver: (winner) => {
          const won = winner === 'A';
          soundEngine.playMatchOver(won);
          sceneRef.current?.onGameEvent(won ? 'match_over' : 'point_lose');
          if (!isTutorial) {
            clearLocalMatchSnapshot();
            const p = profileRef.current;
            const statsMap = engine.getPlayerMatchStats();
            const myStats = statsMap[p.id] ?? null;
            setLastMatchStats(myStats);
            setAllMatchStats(statsMap);
            // Las partidas VS COM no cuentan para puntos de ELO ni ranking
            setLastRankingUpdate(null);
          }
        },
      });
      engine.setReplayEnabled(!isTutorial);
      if (isTutorial) {
        engine.setPracticeMode(true, true);
        engine.setTutorialShotLock(true);
        engine.resetPracticeServe(profileRef.current.id);
        engine.positionPlayer(
          profileRef.current.id,
          TUTORIAL_STEPS[0].startPos.x,
          TUTORIAL_STEPS[0].startPos.z,
        );
      }
      replayRecorderRef.current.resetAll();
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      resetMatchTransitionFlags();
      sceneRef.current?.resetBallTrail();
      sceneRef.current?.clearPlayerMeshes();
      localEngineRef.current = engine;
      setMatchState(engine.getSnapshot());
      setShowSoloModal(false);

      if (isTutorial) {
        tutCtxRef.current = {
          stepIdx: 0,
          subStage: 0,
          attempts: 0,
          completed: false,
          reachedMoveTargets: 0,
          sprintTicks: 0,
          drillState: 'idle',
          stateTimer: 0,
          pendingNextSubStage: false,
          pendingShot: null,
          popupTimer: 0,
          popupId: 0,
          lastShotId: engine.state.ball.lastShotId,
          lastCueKey: '',
          wrongSideNotified: false,
          jumpDeniedNotified: false,
          prevPhase: 'serve_ready',
        };
        setTutStepIdx(0);
        setTutSubStage(0);
        setTutAttempts(0);
        setTutCompleted(false);
        setTutLiveCue(null);
        setTutCoachPopup(null);
        introActiveRef.current = false;
        setIntroUI(null);
        setScreen('playing_tutorial');
      } else {
        startMatchIntro();
        setScreen('playing_local');
      }
    },
    [resetMatchTransitionFlags, startMatchIntro],
  );

  const handleStartSoloMatch = useCallback(
    (cfg: MatchConfig) => {
      runTransition(
        'match_start',
        () => startLocalMatch(cfg, false),
        {
          subtitle: `${cfg.mode.toUpperCase()} · ${cfg.ruleSet === 'olimpico' ? 'OLÍMPICO' : 'PREOLÍMPICO'} · ${getBallDef(cfg.ballType).name.toUpperCase()}`,
        },
      );
    },
    [runTransition, startLocalMatch],
  );

  const launchPracticeDrillBall = useCallback(() => {
    const engine = localEngineRef.current;
    if (!engine) return;
    const drill = practiceDrillRef.current;
    const startX = 2.0 + Math.random() * 5.8;
    const targetX = 2.0 + Math.random() * 5.8;
    const startZ = 1.45;
    let startY = 2.6;
    let vz = 16.5;
    let vy = 1.6;
    let spinX = 0;
    let spinY = 0;
    let spinZ = 0;
    let label = 'Lanzador';

    if (drill === 'low') {
      startY = 1.45;
      vz = 17.5 + Math.random() * 2.5;
      vy = -0.6 + Math.random() * 0.8;
      spinY = -180;
      label = 'Bola baja';
    } else if (drill === 'high') {
      startY = 3.4;
      vz = 11.2 + Math.random() * 2.0;
      vy = 5.2 + Math.random() * 1.4;
      spinY = 30;
      label = 'Globo';
    } else if (drill === 'fast') {
      startY = 2.5 + Math.random() * 0.7;
      vz = 20.0 + Math.random() * 3.0;
      vy = 0.4 + Math.random() * 1.0;
      spinX = (Math.random() - 0.5) * 280;
      spinZ = -spinX * 0.65;
      label = 'Rápida';
    } else {
      const pick = Math.random();
      if (pick < 0.25) {
        startY = 1.5;
        vz = 17 + Math.random() * 2;
        vy = -0.2 + Math.random() * 0.7;
        spinY = -120;
        label = 'Baja';
      } else if (pick < 0.5) {
        startY = 3.3;
        vz = 11.8 + Math.random() * 2.0;
        vy = 4.9 + Math.random() * 1.3;
        spinY = 25;
        label = 'Globo';
      } else {
        startY = 2.5 + Math.random() * 0.9;
        vz = 15.8 + Math.random() * 4.2;
        vy = 1.1 + Math.random() * 1.2;
        spinX = (Math.random() - 0.5) * 200;
        spinZ = -spinX * 0.55;
        label = targetX < 4.5 ? 'Revés' : 'Derecha';
      }
    }

    const estFlight = 14.5 / Math.max(8, vz * 0.86);
    const vx = (targetX - startX) / estFlight;
    const dir = targetX < 3.6 ? 'left' : targetX > 6.4 ? 'right' : 'center';

    engine.launchPracticeBall({
      x: startX,
      y: startY,
      z: startZ,
      vx,
      vy,
      vz,
      spinX,
      spinY,
      spinZ,
      hitFrontis: true,
      label,
      dir,
    });
    soundEngine.play({ kind: 'wall_frontis', intensity: 0.55 });
  }, []);

  const launchPracticeDrillBallRef = useRef(launchPracticeDrillBall);
  launchPracticeDrillBallRef.current = launchPracticeDrillBall;

  const startPracticeSession = useCallback(
    (
      subMode: PracticeSubMode = practiceSubModeRef.current,
      difficulty: BotDifficulty = practiceDifficultyRef.current,
      ruleSet: RuleSet = practiceRuleSetRef.current,
      ballType: BallType = practiceBallTypeRef.current,
    ) => {
      soundEngine.unlock();
      const wallOnly = subMode !== 'bot';
      const config: MatchConfig = {
        mode: '1v1',
        playTier: resolvePlayTier(settingsRef.current.playTier),
        ruleSet,
        ballType: resolveBallType(ballType),
        format: 'quick7',
        botDifficulty: difficulty,
      };
      const participants = makeLocalParticipants(profileRef.current, '1v1', wallOnly);
      const engine = new FrontenisMatchEngine(config, participants, {
        onSfx: (ev) => {
          soundEngine.play(ev);
          sceneRef.current?.onGameEvent(ev);
          triggerEventVibration(ev, vibrationRef.current, profileRef.current.id);
        },
      });
      engine.setPracticeMode(true, wallOnly);
      engine.resetPracticeServe(profileRef.current.id);
      replayRecorderRef.current.resetAll();
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      resetMatchTransitionFlags();
      sceneRef.current?.resetBallTrail();
      sceneRef.current?.clearPlayerMeshes();
      sceneRef.current?.setTutorialTarget(null);
      localEngineRef.current = engine;
      practiceMachineTimerRef.current = 0;
      setPracticeSubMode(subMode);
      setPracticeDifficulty(difficulty);
      setPracticeRuleSet(ruleSet);
      setPracticeBallType(resolveBallType(ballType));
      setMatchState(engine.getSnapshot());
      introActiveRef.current = false;
      setIntroUI(null);
      setScreen('playing_practice');
    },
    [resetMatchTransitionFlags],
  );

  const handleStartPracticeWithTransition = useCallback(() => {
    runTransition('tutorial_start', () => startPracticeSession(), {
      title: 'MODO PRÁCTICA',
      subtitle: 'FRONTÓN · LANZADOR · COM',
    });
  }, [runTransition, startPracticeSession]);

  const handleStartTutorial = useCallback(() => {
    startLocalMatch(
      {
        mode: '1v1',
        ruleSet: 'olimpico',
        format: 'quick7',
        botDifficulty: 'facil',
      },
      true,
    );
  }, [startLocalMatch]);

  const handleStartTutorialWithTransition = useCallback(() => {
    runTransition('tutorial_start', () => handleStartTutorial());
  }, [runTransition, handleStartTutorial]);

  const handleReturnToRoom = useCallback(() => {
    if (screenRef.current !== 'playing_online') return;
    if (room && room.hostId === profileRef.current.id && room.status === 'finished') {
      socketRef.current?.emit('room:return_to_lobby');
      return;
    }
    onlineStateRef.current = null;
    sceneRef.current?.clearPlayerMeshes();
    introActiveRef.current = false;
    introTimeRef.current = 0;
    setIntroUI(null);
    setMatchState(null);
    resetMatchTransitionFlags();
    setScreen('lobby');
  }, [room, resetMatchTransitionFlags]);

  const handleExitToMenu = useCallback(() => {
    runTransition('exit_to_menu', () => {
      if (screenRef.current === 'playing_online') {
        socketRef.current?.emit('room:leave');
        activeRoomCodeRef.current = null;
        clearActiveRoomCode();
        setRoom(null);
        setChatMessages([]);
        setChatOpen(false);
        setChatUnread(0);
        onlineStateRef.current = null;
      }
      if (screenRef.current === 'playing_local') {
        clearLocalMatchSnapshot();
      }
      localEngineRef.current = null;
      sceneRef.current?.clearPlayerMeshes();
      introActiveRef.current = false;
      introTimeRef.current = 0;
      setIntroUI(null);
      setMatchState(null);
      resetMatchTransitionFlags();
      setScreen('menu');
    });
  }, [runTransition, resetMatchTransitionFlags]);

  // Restaurar automáticamente la última pantalla o partida local tras recarga / reinicio del navegador
  useEffect(() => {
    if (didRestoreScreenRef.current) return;
    didRestoreScreenRef.current = true;
    const initial = initialSessionRef.current;
    if (initial.screen === 'playing_local') {
      const savedMatch = loadLocalMatchSnapshot();
      if (savedMatch) {
        const participants: EngineParticipant[] = savedMatch.players.map((p) => ({
          profile: {
            id: p.id,
            nickname: p.nickname,
            avatarId: p.avatarId,
            kitColor: p.kitColor,
            characterId: resolveCharacterId(p.characterId),
            racketId: resolveRacketId(p.racketId),
            isGuest: p.isBot ? false : profileRef.current.isGuest,
          },
          team: p.team,
          role: p.role,
          isBot: p.isBot,
        }));
        const engine = new FrontenisMatchEngine(savedMatch.config, participants, {
          onSfx: (ev) => {
            soundEngine.play(ev);
            sceneRef.current?.onGameEvent(ev);
            replayRecorderRef.current.recordSfx(typeof ev === 'string' ? { kind: ev } : ev);
            triggerEventVibration(ev, vibrationRef.current, profileRef.current.id);
          },
          onPoint: (winner) => {
            const ev = winner === 'A' ? 'point_win' : 'point_lose';
            soundEngine.play(ev);
            sceneRef.current?.onGameEvent(ev);
            if (winner === 'A') {
              gamepadManager.rumblePattern(
                [
                  { delayMs: 0, strong: 0.3, weak: 0.55, durationMs: 70 },
                  { delayMs: 90, strong: 0.22, weak: 0.42, durationMs: 65 },
                ],
                { enabled: vibrationRef.current, priority: 0.62 },
              );
            } else {
              gamepadManager.rumbleDual(0.55, 0.18, 160, {
                enabled: vibrationRef.current,
                priority: 0.58,
              });
            }
          },
          onMatchOver: (winner) => {
            const won = winner === 'A';
            soundEngine.playMatchOver(won);
            sceneRef.current?.onGameEvent(won ? 'match_over' : 'point_lose');
            clearLocalMatchSnapshot();
            const p = profileRef.current;
            const statsMap = engine.getPlayerMatchStats();
            setLastMatchStats(statsMap[p.id] ?? null);
            setAllMatchStats(statsMap);
            setLastRankingUpdate(null);
          },
        });
        engine.setReplayEnabled(true);
        engine.restoreSnapshot(savedMatch);
        replayRecorderRef.current.resetAll();
        replaySessionRef.current.active = false;
        replaySessionRef.current.clip = null;
        setReplayUI(null);
        resetMatchTransitionFlags();
        sceneRef.current?.resetBallTrail();
        sceneRef.current?.clearPlayerMeshes();
        localEngineRef.current = engine;
        setMatchState(engine.getSnapshot());
        introActiveRef.current = false;
        setIntroUI(null);
        setScreen('playing_local');
        setShowPauseModal(true);
      } else {
        setScreen('menu');
      }
    } else if (initial.screen === 'playing_practice') {
      startPracticeSession(
        initial.practiceConfig.subMode,
        initial.practiceConfig.difficulty,
        initial.practiceConfig.ruleSet,
        initial.practiceConfig.ballType,
      );
    } else if (initial.screen === 'playing_tutorial' && !initial.tutorial.completed) {
      handleStartTutorial();
      if (initial.tutorial.stepIdx > 0 && initial.tutorial.stepIdx < TUTORIAL_STEPS.length) {
        const restoredStep = TUTORIAL_STEPS[initial.tutorial.stepIdx];
        const eng = localEngineRef.current;
        if (eng) {
          const feed = restoredStep.getFeed?.(0);
          const pos = feed?.playerPos ?? restoredStep.startPos;
          eng.setTutorialShotLock(
            restoredStep.drillKind === 'movement' || restoredStep.drillKind === 'sprint',
          );
          eng.resetPracticeServe(profileRef.current.id);
          eng.positionPlayer(profileRef.current.id, pos.x, pos.z);
        }
        tutCtxRef.current.stepIdx = initial.tutorial.stepIdx;
        tutCtxRef.current.drillState =
          restoredStep.drillKind === 'feed'
            ? 'prep'
            : restoredStep.drillKind === 'serve'
              ? 'active'
              : 'idle';
        tutCtxRef.current.stateTimer = restoredStep.drillKind === 'feed' ? 0.75 : 0;
        setTutStepIdx(initial.tutorial.stepIdx);
      }
    } else if (initial.screen === 'locker') {
      lockerReturnRef.current = initial.lockerReturn;
      setLockerInitialTab(initial.lockerTab);
      setScreen('locker');
    } else if (initial.screen === 'lobby') {
      setScreen('lobby');
    }
  }, [handleStartTutorial, resetMatchTransitionFlags, startPracticeSession]);

  const handleRefreshRooms = useCallback(() => {
    socketRef.current?.emit('room:list', (list) => {
      setPublicRooms(list);
    });
  }, []);

  const handleCreateRoom = useCallback(
    (config: MatchConfig, isPublic: boolean, allowQueue: boolean, maxOccupancy: number) => {
      setLobbyError(null);
      socketRef.current?.emit(
        'room:create',
        { config, isPublic, allowQueue, maxOccupancy, profile: profileRef.current },
        (res) => {
          if (!res.ok) setLobbyError(res.error ?? 'Error al crear la sala.');
          else if (res.room) {
            setChatMessages(res.room.chatHistory ?? []);
            setChatUnread(0);
            setRoom(res.room);
          }
        },
      );
    },
    [],
  );

  const handleJoinRoom = useCallback((code: string) => {
    setLobbyError(null);
    socketRef.current?.emit('room:join', { code, profile: profileRef.current }, (res) => {
      if (!res.ok) setLobbyError(res.error ?? 'No se pudo entrar.');
      else if (res.room) {
        setChatMessages(res.room.chatHistory ?? []);
        setChatUnread(0);
        setRoom(res.room);
      }
    });
  }, []);

  const handleQuickMatch = useCallback((mode: GameMode) => {
    setLobbyError(null);
    socketRef.current?.emit(
      'room:quick_match',
      { mode, profile: profileRef.current, courtTheme: settings.courtTheme },
      (res) => {
        if (!res.ok) setLobbyError(res.error ?? 'No se encontró partida.');
        else if (res.room) {
          setChatMessages(res.room.chatHistory ?? []);
          setChatUnread(0);
          setRoom(res.room);
        }
      },
    );
  }, [settings.courtTheme]);

  const handleLeaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    activeRoomCodeRef.current = null;
    clearActiveRoomCode();
    setReconnectingRoom(false);
    setRoom(null);
    setChatMessages([]);
    setChatOpen(false);
    setChatUnread(0);
    setLobbyError(null);
  }, []);

  const handleSendChat = useCallback((text: string) => {
    socketRef.current?.emit('room:chat_send', { text });
  }, []);

  const handleStartOnlineMatch = useCallback(() => {
    setLobbyError(null);
    socketRef.current?.emit('room:start', (res) => {
      if (!res.ok) setLobbyError(res.error ?? 'No se pudo iniciar la partida.');
    });
  }, []);

  const handleRematch = useCallback(
    (nextCourtTheme?: CourtThemeId) => {
      if (screen === 'playing_online') {
        socketRef.current?.emit('room:rematch');
      } else if (screen === 'playing_local') {
        const nextConfig = nextCourtTheme
          ? { ...lastSoloConfig, courtTheme: nextCourtTheme }
          : lastSoloConfig;
        if (nextCourtTheme) {
          setSettings((s) => ({ ...s, courtTheme: nextCourtTheme }));
        }
        runTransition(
          'rematch',
          () => startLocalMatch(nextConfig, false),
          {
            subtitle: `${nextConfig.mode.toUpperCase()} · ${nextConfig.ruleSet === 'olimpico' ? 'OLÍMPICO' : 'PREOLÍMPICO'} · ${getBallDef(nextConfig.ballType).name.toUpperCase()}`,
          },
        );
      } else if (screen === 'playing_practice') {
        runTransition('rematch', () => startPracticeSession(), {
          title: 'REINICIAR PRÁCTICA',
          subtitle: 'FRONTÓN LIBRE',
        });
      } else if (screen === 'playing_tutorial') {
        runTransition('rematch', () => handleStartTutorial(), {
          title: 'REINICIAR TUTORIAL',
          subtitle: 'PRÁCTICA EN CANCHA',
        });
      }
    },
    [screen, lastSoloConfig, startLocalMatch, startPracticeSession, handleStartTutorial, runTransition],
  );

  const handleVoteCourt = useCallback((choice: CourtVoteChoice) => {
    socketRef.current?.emit('room:vote_court', { choice });
  }, []);

  const isHostOnline = room ? room.hostId === profile.id : false;
  const isSpectatingOnline = Boolean(
    screen === 'playing_online' &&
      matchState &&
      !matchState.players.some((p) => p.id === profile.id),
  );
  const canStartNextOnlineMatch = Boolean(
    isHostOnline ||
      (room?.allowQueue &&
        room.status === 'finished' &&
        room.slots.some((s) => !s.isBot && s.player?.id === profile.id)),
  );

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-slate-950 ${
        isBrowserGuardActive ? 'select-none' : ''
      }`}
    >
      {/* Canvas 3D Three.js a pantalla completa */}
      <div ref={canvasHostRef} className="absolute inset-0 z-0 cursor-crosshair touch-none" />

      {/* Gradiente sutil en menú para legibilidad */}
      {(screen === 'menu' || screen === 'lobby') && (
        <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent" />
      )}

      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          authUser={authUser}
          myRanking={myRanking}
          courtTheme={settings.courtTheme}
          playTier={settings.playTier}
          onChangePlayTier={handleChangePlayTier}
          onOpenTierInfo={() => setShowPlayTierInfo(true)}
          positioningAssist={settings.positioningAssist}
          onTogglePositioningAssist={(positioningAssist) =>
            setSettings((s) => ({ ...s, positioningAssist }))
          }
          onOpenAntennaInfo={() => setShowAntennaInfo(true)}
          serverOnline={serverOnline}
          pingMs={pingMs}
          lightingPreset={settings.lightingPreset}
          musicEnabled={settings.musicEnabled}
          muted={settings.muted}
          playback={playbackUI}
          gamepadConnected={gamepadInfo.connected}
          gamepadName={gamepadInfo.name}
          onCycleLighting={cycleLightingPreset}
          onToggleMusic={() => {
            soundEngine.unlock();
            setSettings((s) => ({
              ...s,
              muted: s.muted ? false : s.muted,
              musicEnabled: s.muted ? true : !s.musicEnabled,
            }));
          }}
          onTogglePlayMusic={() => {
            soundEngine.unlock();
            if (settings.muted || !settings.musicEnabled) {
              setSettings((s) => ({ ...s, muted: false, musicEnabled: true }));
            }
            soundEngine.toggleMusicPlayPause();
          }}
          onPrevTrack={() => {
            soundEngine.unlock();
            soundEngine.playPrevTrack();
          }}
          onNextTrack={() => {
            soundEngine.unlock();
            soundEngine.playNextTrack();
          }}
          onOpenSoundtrack={(tab = 'tracks') => {
            setSoundtrackTab(tab);
            setShowSoundtrackModal(true);
          }}
          onOpenLoadout={handleOpenLoadout}
          onSolo={() => setShowSoloModal(true)}
          onMultiplayer={() => runTransition('nav_forward', () => setScreen('lobby'))}
          onPractice={handleStartPracticeWithTransition}
          onTutorial={handleStartTutorialWithTransition}
          onRules={() => setShowRulesModal(true)}
          onTips={() => setShowTipsModal(true)}
          onSettings={() => setShowSettingsModal(true)}
          onLeaderboard={() => setShowLeaderboardModal(true)}
          onEditProfile={() => setShowProfileModal(true)}
          onOpenAuth={handleOpenAuth}
        />
      )}

      {screen === 'locker' && (
        <LoadoutScreen
          characterId={resolveCharacterId(profile.characterId)}
          racketId={resolveRacketId(profile.racketId)}
          courtTheme={settings.courtTheme}
          lightingPreset={settings.lightingPreset}
          initialTab={lockerInitialTab}
          playTier={settings.playTier}
          onChangeCharacter={(characterId) =>
            handleSaveProfile({ ...profileRef.current, characterId })
          }
          onChangeRacket={(racketId) =>
            handleSaveProfile({ ...profileRef.current, racketId })
          }
          onChangeCourtTheme={(courtTheme) => setSettings((s) => ({ ...s, courtTheme }))}
          onChangeLighting={(lightingPreset) => setSettings((s) => ({ ...s, lightingPreset }))}
          onChangePlayTier={handleChangePlayTier}
          onOpenTierInfo={() => setShowPlayTierInfo(true)}
          onPreviewChange={handleLoadoutPreviewChange}
          onBack={handleCloseLoadout}
        />
      )}

      {screen === 'lobby' && (
        <LobbyScreen
          profile={profile}
          courtTheme={settings.courtTheme}
          playTier={settings.playTier}
          onChangePlayTier={handleChangePlayTier}
          onOpenTierInfo={() => setShowPlayTierInfo(true)}
          noAssists={settings.noAssists}
          onChangeNoAssists={(noAssists) => setSettings((s) => ({ ...s, noAssists }))}
          room={room}
          rooms={publicRooms}
          serverOnline={serverOnline}
          errorMsg={lobbyError}
          onRefreshRooms={handleRefreshRooms}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onQuickMatch={handleQuickMatch}
          onLeaveRoom={handleLeaveRoom}
          onSwitchTeam={(targetSlot) => socketRef.current?.emit('room:switch_team', { targetSlot })}
          onToggleBot={(slotIndex) => socketRef.current?.emit('room:toggle_bot', { slotIndex })}
          onUpdateConfig={(config) => socketRef.current?.emit('room:update_config', { config })}
          onUpdateSettings={(s) => socketRef.current?.emit('room:update_settings', s)}
          onMoveToQueue={() => socketRef.current?.emit('room:move_to_queue')}
          onToggleQueueStatus={() => socketRef.current?.emit('room:toggle_queue_status')}
          chatMessages={chatMessages}
          onSendChat={handleSendChat}
          onOpenLoadout={(tab) => handleOpenLoadout(tab, 'lobby')}
          onStartMatch={handleStartOnlineMatch}
          onBack={() => runTransition('nav_back', () => setScreen('menu'))}
        />
      )}

      <ConnectionBanners
        room={room}
        inOnlineMatch={screen === 'playing_online'}
        serverOnline={serverOnline}
        reconnectingRoom={reconnectingRoom}
        rejoinOffer={rejoinOffer}
        localPlayerId={profile.id}
        localTeam={localTeam}
        onSurrenderVote={(accept) => socketRef.current?.emit('match:surrender_vote', { accept })}
        onRejoin={(code) => {
          setRejoinOffer(null);
          handleJoinRoom(code);
        }}
        onDismissRejoin={() => setRejoinOffer(null)}
      />
      {updateAvailable &&
        !updateDismissed &&
        screen !== 'playing_local' &&
        screen !== 'playing_practice' &&
        screen !== 'playing_tutorial' &&
        screen !== 'playing_online' && (
          <UpdateBanner
            onReload={reloadToLatestVersion}
            onDismiss={() => setUpdateDismissed(true)}
          />
        )}
      {screen === 'playing_online' && room && (
        <RoomChat
          messages={chatMessages}
          localPlayerId={profile.id}
          variant="floating"
          open={chatOpen}
          onOpenChange={(nextOpen) => {
            setChatOpen(nextOpen);
            if (nextOpen) setChatUnread(0);
          }}
          unreadCount={chatUnread}
          bottomOffsetClass={
            isSpectatingOnline
              ? 'bottom-20 sm:bottom-20'
              : touchControlsActive
                ? 'bottom-44 sm:bottom-20'
                : 'bottom-3 sm:bottom-4'
          }
          onSend={handleSendChat}
        />
      )}

      {isSpectatingOnline &&
        matchState &&
        !replayUI &&
        introUI === null &&
        matchState.phase !== 'match_over' && (
          <SpectatorHUD
            state={matchState}
            room={room}
            localPlayerId={profile.id}
            pingMs={pingMs}
            cameraMode={spectatorCameraMode}
            activeAutoAngle={activeSpectatorAutoAngle}
            onSelectCamera={setSpectatorCameraMode}
            onToggleQueueStatus={() => socketRef.current?.emit('room:toggle_queue_status')}
            onOpenPause={() => {
              soundEngine.playUiClick();
              setShowPauseModal(true);
            }}
            onLeave={handleExitToMenu}
          />
        )}

      {(screen === 'playing_local' ||
        screen === 'playing_practice' ||
        screen === 'playing_tutorial' ||
        screen === 'playing_online') &&
        matchState &&
        !isSpectatingOnline &&
        !replayUI &&
        introUI === null &&
        matchState.phase !== 'match_over' && (
          <GameHUD
            state={matchState}
            localPlayerId={profile.id}
            localTeam={localTeam}
            controlScheme={effectiveControlScheme}
            controlBindings={settings.controlBindings}
            cameraMode={settings.cameraMode}
            showControlsHint={settings.showControlsHint}
            assistsEnabled={assistsEnabled}
            muted={settings.muted}
            musicEnabled={settings.musicEnabled}
            isOnline={screen === 'playing_online'}
            pingMs={pingMs}
            effectActive={effectActiveUI}
            localAimX={localAimXUI}
            localAimWall={localAimWallUI}
            currentTrackName={currentTrackName}
            currentTrackArtist={playbackUI.usingFallback ? 'Frontenis Original' : playbackUI.track.artist}
            currentTrackAccent={playbackUI.track.accentColor}
            currentTrackLicense={playbackUI.usingFallback ? 'Original' : playbackUI.track.license}
            trackToast={trackToast}
            musicIntensity={musicIntensityUI}
            serveChargeState={serveChargeUI}
            fpLook={fpLookUI}
            touchControlsActive={touchControlsActive}
            isTutorialMode={screen === 'playing_tutorial'}
            tutorialBadgeLabel={
              screen === 'playing_tutorial'
                ? `${Math.min(tutStepIdx + 1, TUTORIAL_STEPS.length)}/${TUTORIAL_STEPS.length} · ${
                    TUTORIAL_STEPS[Math.min(tutStepIdx, TUTORIAL_STEPS.length - 1)]?.shortLabel ?? ''
                  }`
                : undefined
            }
            offscreenBallUpdaterRef={offscreenBallUpdaterRef}
            onToggleCamera={() => {
              soundEngine.playUiClick();
              setSettings((s) => ({
                ...s,
                cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
              }));
            }}
            onTogglePointerLock={() => inputRef.current?.togglePointerLock()}
            onRecenterCamera={() => inputRef.current?.resetFirstPersonLook()}
            onPrevTrack={() => {
              soundEngine.unlock();
              soundEngine.playUiClick();
              soundEngine.playPrevTrack();
            }}
            onNextTrack={() => {
              soundEngine.unlock();
              soundEngine.playUiClick();
              soundEngine.playNextTrack();
            }}
            onOpenSoundtrack={() => {
              soundEngine.unlock();
              soundEngine.playUiClick();
              setSoundtrackTab('tracks');
              setShowSoundtrackModal(true);
            }}
            onOpenLeaderboard={() => {
              soundEngine.playUiClick();
              setShowScoreboardTouch((open) => !open);
            }}
            onOpenControls={() => {
              soundEngine.playUiClick();
              setShowControlsOverlay(true);
            }}
            onOpenPause={() => {
              soundEngine.playUiClick();
              setShowPauseModal(true);
            }}
          />
        )}

      {touchControlsActive &&
        !isSpectatingOnline &&
        (screen === 'playing_local' ||
          screen === 'playing_practice' ||
          screen === 'playing_tutorial' ||
          screen === 'playing_online') &&
        matchState &&
        !replayUI &&
        introUI === null &&
        matchState.phase !== 'match_over' &&
        !showPauseModal &&
        !showControlsOverlay &&
        !showSettingsModal &&
        !showRulesModal &&
        !showSoundtrackModal &&
        !showTouchEditor && (() => {
          const localPlayer = matchState.players.find((p) => p.id === profile.id);
          const isMyServe =
            matchState.phase === 'serve_ready' && matchState.serverPlayerId === profile.id;
          const requiredSide =
            matchState.phase === 'rally' &&
            matchState.activeTeam === localTeam &&
            matchState.ball.hitFrontis &&
            localPlayer
              ? getRequiredSwingSide(
                  matchState.ball.x,
                  localPlayer.x,
                  undefined,
                  localPlayer.facingX,
                  localPlayer.facingZ,
                  matchState.ball.z,
                  localPlayer.z,
                )
              : 'either';
          return (
            <TouchControls
              input={inputRef.current}
              cameraMode={settings.cameraMode}
              layout={settings.touchLayout}
              sprintMode={settings.touchSprintMode}
              joystickMode={settings.touchJoystickMode}
              hapticsEnabled={settings.gamepadVibration}
              staminaPct={Math.round(localPlayer?.stamina ?? 100)}
              requiredSide={assistsEnabled ? requiredSide : 'either'}
              assistsEnabled={assistsEnabled}
              isMyServe={isMyServe}
              isAirborne={Boolean(localPlayer?.isJumping)}
              effectActive={effectActiveUI}
              isCharging={serveChargeUI.charging}
              chargingPower={serveChargeUI.power}
              chargingSide={serveChargeUI.side}
              highlightControls={
                screen === 'playing_tutorial'
                  ? (() => {
                      const step =
                        TUTORIAL_STEPS[Math.min(tutStepIdx, TUTORIAL_STEPS.length - 1)];
                      if (!step) return [];
                      if (step.id === 'forehand_backhand') {
                        return [tutSubStage === 0 ? 'forehand' : 'backhand'];
                      }
                      return step.touchHighlight;
                    })()
                  : []
              }
            />
          );
        })()}

      {(screen === 'playing_local' || screen === 'playing_online') &&
        matchState &&
        introUI !== null && (
          <MatchIntroOverlay
            state={matchState}
            courtTheme={activeCourtTheme}
            introTime={introUI}
            waitingForOthers={screen === 'playing_online' && introWaitingOthers}
            onSkip={handleSkipIntro}
          />
        )}

      {(screen === 'playing_local' || screen === 'playing_online') && replayUI && (
        <ReplayOverlay
          clip={replayUI.clip}
          playbackTime={replayUI.playbackTime}
          activeCamera={replayUI.activeCamera}
          effectiveSpeed={replayUI.effectiveSpeed}
          localTeam={localTeam}
          waitingForOthers={screen === 'playing_online' && replayWaitingOthers}
          touchControlsActive={touchControlsActive}
          onSkip={handleSkipReplay}
        />
      )}

      {showPauseModal &&
        (screen === 'playing_local' ||
          screen === 'playing_practice' ||
          screen === 'playing_tutorial' ||
          screen === 'playing_online') && (
          <PauseModal
            cameraMode={settings.cameraMode}
            controlScheme={effectiveControlScheme}
            controlBindings={settings.controlBindings}
            playTier={activePlayTier}
            onOpenTierInfo={() => setShowPlayTierInfo(true)}
            musicEnabled={settings.musicEnabled}
            muted={settings.muted}
            currentTrackTitle={playbackUI.usingFallback ? currentTrackName : playbackUI.track.title}
            currentTrackArtist={playbackUI.usingFallback ? 'Frontenis Original' : playbackUI.track.artist}
            onResume={() => setShowPauseModal(false)}
            onToggleCamera={() =>
              setSettings((s) => ({
                ...s,
                cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
              }))
            }
            onToggleMusic={() => {
              soundEngine.unlock();
              setSettings((s) => ({
                ...s,
                muted: s.muted ? false : s.muted,
                musicEnabled: s.muted ? true : !s.musicEnabled,
              }));
            }}
            onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
            onOpenControls={() => {
              setShowPauseModal(false);
              setShowControlsOverlay(true);
            }}
            onOpenSettings={() => {
              setShowPauseModal(false);
              setShowSettingsModal(true);
            }}
            onOpenSoundtrack={() => {
              setShowPauseModal(false);
              setSoundtrackTab('tracks');
              setShowSoundtrackModal(true);
            }}
            onOpenRules={() => {
              setShowPauseModal(false);
              setShowRulesModal(true);
            }}
            onExit={() => {
              setShowPauseModal(false);
              handleExitToMenu();
            }}
            onSurrender={
              screen === 'playing_online' &&
              room?.status === 'playing' &&
              Boolean(room.slots.some((s) => !s.isBot && s.player?.id === profile.id))
                ? () => socketRef.current?.emit('match:surrender_vote', { accept: true })
                : undefined
            }
            surrenderCooldownSec={Math.max(
              0,
              Math.ceil(SURRENDER_UNLOCK_SECONDS - (matchState?.elapsedMatchSec ?? 0)),
            )}
            surrenderPending={Boolean(
              room?.surrenderVote &&
                room.surrenderVote.team === localTeam &&
                room.surrenderVote.yesIds.includes(profile.id),
            )}
          />
        )}

      {showControlsOverlay && (
        <ControlsOverlay
          scheme={effectiveControlScheme}
          bindings={settings.controlBindings}
          touchControlsActive={touchControlsActive}
          onClose={() => setShowControlsOverlay(false)}
        />
      )}

      {screen === 'playing_practice' && matchState && !showPauseModal && !showControlsOverlay && !showSettingsModal && !showRulesModal && !showSoundtrackModal && !showTouchEditor && (
        <PracticeOverlay
          subMode={practiceSubMode}
          drill={practiceDrill}
          botDifficulty={practiceDifficulty}
          playTier={activePlayTier}
          ruleSet={practiceRuleSet}
          ballType={practiceBallType}
          rallyCount={matchState.rallyCount}
          longestRally={matchState.longestRally}
          lastSpeedKmh={matchState.lastShotSpeedKmh}
          onChangeSubMode={(mode) => {
            practiceSubModeRef.current = mode;
            const prevWallOnly = practiceSubMode !== 'bot';
            const nextWallOnly = mode !== 'bot';
            if (prevWallOnly !== nextWallOnly) {
              startPracticeSession(
                mode,
                practiceDifficultyRef.current,
                practiceRuleSetRef.current,
                practiceBallTypeRef.current,
              );
            } else {
              setPracticeSubMode(mode);
              practiceMachineTimerRef.current = mode === 'machine' ? 0.65 : 0;
              if (mode === 'wall') {
                localEngineRef.current?.resetPracticeServe(profileRef.current.id);
              }
            }
          }}
          onChangeDrill={(drill) => {
            practiceDrillRef.current = drill;
            setPracticeDrill(drill);
          }}
          onChangeDifficulty={(diff) => {
            practiceDifficultyRef.current = diff;
            setPracticeDifficulty(diff);
            if (localEngineRef.current) {
              localEngineRef.current.state.config.botDifficulty = diff;
            }
          }}
          onChangePlayTier={handleChangePlayTier}
          onChangeRuleSet={(rs) => {
            practiceRuleSetRef.current = rs;
            setPracticeRuleSet(rs);
            if (localEngineRef.current) {
              localEngineRef.current.state.config.ruleSet = rs;
              localEngineRef.current.resetPracticeServe(profileRef.current.id);
            }
          }}
          onChangeBallType={(bt) => {
            practiceBallTypeRef.current = bt;
            setPracticeBallType(bt);
            if (localEngineRef.current) {
              localEngineRef.current.state.config.ballType = bt;
              sceneRef.current?.resetBallTrail();
              localEngineRef.current.resetPracticeServe(profileRef.current.id);
            }
          }}
          onResetServe={() => {
            practiceMachineTimerRef.current = 0;
            localEngineRef.current?.resetPracticeServe(profileRef.current.id);
            setPracticeMenuFocused(false);
          }}
          onLaunchBall={() => {
            practiceMachineTimerRef.current = 0;
            launchPracticeDrillBall();
            setPracticeMenuFocused(false);
          }}
          menuFocused={practiceMenuFocused}
          controlScheme={effectiveControlScheme}
          onToggleFocus={() => setPracticeMenuFocused((v) => !v)}
        />
      )}

      {screen === 'playing_tutorial' && (
        <TutorialOverlay
          stepIndex={tutStepIdx}
          subStage={tutSubStage}
          attempts={tutAttempts}
          completed={tutCompleted}
          controlScheme={effectiveControlScheme}
          controlBindings={settings.controlBindings}
          touchControlsActive={touchControlsActive}
          liveCue={tutLiveCue}
          coachPopup={tutCoachPopup}
          onSelectStep={(idx) => {
            if (idx >= TUTORIAL_STEPS.length) {
              tutCtxRef.current.completed = true;
              setTutCompleted(true);
              setTutLiveCue(null);
              localEngineRef.current?.setTutorialShotLock(true);
              return;
            }
            const clamped = Math.max(0, Math.min(idx, TUTORIAL_STEPS.length - 1));
            const nextStep = TUTORIAL_STEPS[clamped];
            const eng = localEngineRef.current;
            if (eng) {
              const feed = nextStep.getFeed?.(0);
              const pos = feed?.playerPos ?? nextStep.startPos;
              eng.setTutorialShotLock(
                nextStep.drillKind === 'movement' || nextStep.drillKind === 'sprint',
              );
              eng.resetPracticeServe(profileRef.current.id);
              eng.positionPlayer(profileRef.current.id, pos.x, pos.z);
              sceneRef.current?.resetBallTrail();
            }
            tutCtxRef.current.stepIdx = clamped;
            tutCtxRef.current.subStage = 0;
            tutCtxRef.current.attempts = 0;
            tutCtxRef.current.reachedMoveTargets = 0;
            tutCtxRef.current.sprintTicks = 0;
            tutCtxRef.current.pendingShot = null;
            tutCtxRef.current.lastShotId = eng?.state.ball.lastShotId ?? 0;
            tutCtxRef.current.lastCueKey = '';
            tutCtxRef.current.wrongSideNotified = false;
            tutCtxRef.current.jumpDeniedNotified = false;
            tutCtxRef.current.drillState =
              nextStep.drillKind === 'feed'
                ? 'prep'
                : nextStep.drillKind === 'serve'
                  ? 'active'
                  : 'idle';
            tutCtxRef.current.stateTimer = nextStep.drillKind === 'feed' ? 0.6 : 0;
            setTutStepIdx(clamped);
            setTutSubStage(0);
            setTutAttempts(0);
            setTutLiveCue(null);
            setTutCoachPopup(null);
          }}
          onRepeatDrill={() => {
            const step =
              TUTORIAL_STEPS[Math.min(tutCtxRef.current.stepIdx, TUTORIAL_STEPS.length - 1)];
            const eng = localEngineRef.current;
            if (step && eng) {
              const feed = step.getFeed?.(tutCtxRef.current.subStage);
              const pos = feed?.playerPos ?? step.startPos;
              eng.setTutorialShotLock(
                step.drillKind === 'movement' || step.drillKind === 'sprint',
              );
              eng.resetPracticeServe(profileRef.current.id);
              eng.positionPlayer(profileRef.current.id, pos.x, pos.z);
              sceneRef.current?.resetBallTrail();
              tutCtxRef.current.lastShotId = eng.state.ball.lastShotId;
            }
            tutCtxRef.current.pendingShot = null;
            tutCtxRef.current.lastCueKey = '';
            tutCtxRef.current.wrongSideNotified = false;
            tutCtxRef.current.jumpDeniedNotified = false;
            tutCtxRef.current.drillState =
              step?.drillKind === 'feed'
                ? 'prep'
                : step?.drillKind === 'serve'
                  ? 'active'
                  : 'idle';
            tutCtxRef.current.stateTimer = step?.drillKind === 'feed' ? 0.45 : 0;
          }}
          onRestartAll={() => {
            const firstStep = TUTORIAL_STEPS[0];
            const eng = localEngineRef.current;
            if (eng) {
              eng.setTutorialShotLock(true);
              eng.resetPracticeServe(profileRef.current.id);
              eng.positionPlayer(profileRef.current.id, firstStep.startPos.x, firstStep.startPos.z);
              sceneRef.current?.resetBallTrail();
            }
            tutCtxRef.current = {
              stepIdx: 0,
              subStage: 0,
              attempts: 0,
              completed: false,
              reachedMoveTargets: 0,
              sprintTicks: 0,
              drillState: 'idle',
              stateTimer: 0,
              pendingNextSubStage: false,
              pendingShot: null,
              popupTimer: 0,
              popupId: 0,
              lastShotId: eng?.state.ball.lastShotId ?? 0,
              lastCueKey: '',
              wrongSideNotified: false,
              jumpDeniedNotified: false,
              prevPhase: 'serve_ready',
            };
            setTutStepIdx(0);
            setTutSubStage(0);
            setTutAttempts(0);
            setTutCompleted(false);
            setTutLiveCue(null);
            setTutCoachPopup(null);
          }}
          onFinish={handleExitToMenu}
        />
      )}

      {matchState &&
        (showScoreboardHeld || showScoreboardTouch) &&
        (screen === 'playing_local' ||
          screen === 'playing_practice' ||
          screen === 'playing_tutorial' ||
          screen === 'playing_online') &&
        matchState.phase !== 'match_over' && (
          <MatchScoreboard
            state={matchState}
            playerStats={matchState.playerStats}
            localPlayerId={profile.id}
            isOnline={screen === 'playing_online'}
            pingMs={pingMs}
            mode="overlay"
            controlScheme={effectiveControlScheme}
            controlBindings={settings.controlBindings}
            onDismiss={
              showScoreboardTouch ? () => setShowScoreboardTouch(false) : undefined
            }
            dismissLabel={
              showScoreboardTouch ? 'Toca para cerrar la tabla' : undefined
            }
          />
        )}

      {matchState?.phase === 'match_over' && matchOverRevealed && (
        <MatchOverModal
          state={matchState}
          localTeam={localTeam}
          canRematch={screen !== 'playing_online' || canStartNextOnlineMatch}
          isSpectator={isSpectatingOnline}
          isOnline={screen === 'playing_online'}
          pingMs={pingMs}
          room={screen === 'playing_online' ? room : null}
          localPlayerId={profile.id}
          localStats={isSpectatingOnline ? null : lastMatchStats}
          allMatchStats={allMatchStats ?? matchState.playerStats}
          rankingUpdate={isSpectatingOnline ? null : lastRankingUpdate}
          onRematch={handleRematch}
          onVoteCourt={screen === 'playing_online' ? handleVoteCourt : undefined}
          showLocalCourtVote={screen === 'playing_local'}
          onTurnReady={() => socketRef.current?.emit('room:turn_ready')}
          onPassTurn={() => socketRef.current?.emit('room:pass_turn')}
          onToggleQueueStatus={() => socketRef.current?.emit('room:toggle_queue_status')}
          onReturnToLobby={screen === 'playing_online' && room ? handleReturnToRoom : undefined}
          onOpenLeaderboard={() => setShowLeaderboardModal(true)}
          onExit={handleExitToMenu}
        />
      )}

      {showLeaderboardModal && (
        <LeaderboardModal
          profile={profile}
          authToken={authToken}
          onOpenProfile={() => {
            setShowLeaderboardModal(false);
            setShowProfileModal(true);
          }}
          onClose={() => setShowLeaderboardModal(false)}
        />
      )}

      {showAuthModal && (
        <AuthModal
          initialMode={authModalMode}
          currentProfile={profile}
          serverOnline={serverOnline}
          onSuccess={handleAuthSuccess}
          onContinueAsGuest={() => setShowAuthModal(false)}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {showProfileModal && (
        <ProfileSetupModal
          profile={profile}
          authUser={authUser}
          authToken={authToken}
          myRanking={myRanking}
          courtTheme={settings.courtTheme}
          onRankingLoaded={(entry) => setMyRanking(entry)}
          onOpenLoadout={handleOpenLoadout}
          onOpenLeaderboard={() => setShowLeaderboardModal(true)}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
          onSave={handleSaveProfileWithTransition}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showSoloModal && (
        <SoloSetupModal
          profile={profile}
          initialConfig={lastSoloConfig}
          lightingPreset={settings.lightingPreset}
          onChangeLighting={(lightingPreset) => setSettings((s) => ({ ...s, lightingPreset }))}
          courtTheme={settings.courtTheme}
          onChangeCourtTheme={(courtTheme) => setSettings((s) => ({ ...s, courtTheme }))}
          playTier={settings.playTier}
          onChangePlayTier={handleChangePlayTier}
          onOpenTierInfo={() => setShowPlayTierInfo(true)}
          noAssists={settings.noAssists}
          onChangeNoAssists={(noAssists) => setSettings((s) => ({ ...s, noAssists }))}
          onOpenLoadout={handleOpenLoadout}
          onStart={handleStartSoloMatch}
          onClose={() => setShowSoloModal(false)}
        />
      )}

      {showRulesModal && <RulesModal onClose={() => setShowRulesModal(false)} />}

      {showTipsModal && (
        <TipsModal
          controlScheme={effectiveControlScheme}
          controlBindings={settings.controlBindings}
          touchControlsActive={touchControlsActive}
          onClose={() => setShowTipsModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          gamepadInfo={gamepadInfo}
          isTouchDevice={isTouchDevice}
          touchControlsActive={touchControlsActive}
          effectiveControlScheme={effectiveControlScheme}
          onSelectInputDevice={(device) => {
            if (device === 'touch') {
              if (gamepadInfo.connected) {
                setGamepadManualOverride(true);
              }
              setSettings((s) => ({
                ...s,
                touchControlsMode:
                  isTouchDevice && !gamepadInfo.connected ? 'auto' : 'on',
              }));
              return;
            }
            if (gamepadInfo.connected) {
              setGamepadManualOverride(device !== 'gamepad');
            }
            setSettings((s) => ({
              ...s,
              controlScheme: device,
              touchControlsMode: isTouchDevice ? 'off' : 'auto',
            }));
          }}
          onRestoreAutoDevice={() => {
            setGamepadManualOverride(false);
            setSettings((s) => ({
              ...s,
              touchControlsMode: 'auto',
            }));
          }}
          matchActive={
            screen === 'playing_local' ||
            screen === 'playing_practice' ||
            screen === 'playing_tutorial' ||
            screen === 'playing_online'
          }
          positioningAssistLocked={isCompetitiveMode}
          onChange={(next) => {
            if (
              gamepadInfo.connected &&
              next.touchControlsMode === 'on' &&
              settings.touchControlsMode !== 'on'
            ) {
              setGamepadManualOverride(true);
            } else if (
              gamepadInfo.connected &&
              next.touchControlsMode === 'off' &&
              settings.touchControlsMode !== 'off'
            ) {
              setGamepadManualOverride(false);
            }
            setSettings(next);
          }}
          onChangePlayTier={handleChangePlayTier}
          onOpenTierInfo={() => setShowPlayTierInfo(true)}
          onOpenTouchEditor={() => {
            setShowSettingsModal(false);
            setShowTouchEditor(true);
          }}
          onOpenSoundtrack={() => {
            setSoundtrackTab('tracks');
            setShowSoundtrackModal(true);
          }}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showTouchEditor && (
        <TouchLayoutEditor
          layout={settings.touchLayout}
          onSave={(touchLayout) => {
            runTransition(
              'customization_save',
              () => {
                setSettings((s) => ({
                  ...s,
                  touchControlsSize: touchScaleToLegacySize(touchLayout.globalScale),
                  touchLayout,
                }));
                setShowTouchEditor(false);
                setShowSettingsModal(true);
              },
              { title: 'CONTROLES GUARDADOS', subtitle: 'DISEÑO TÁCTIL ACTUALIZADO' },
            );
          }}
          onClose={() => {
            setShowTouchEditor(false);
            setShowSettingsModal(true);
          }}
        />
      )}

      {showSoundtrackModal && (
        <SoundtrackModal
          playback={playbackUI}
          musicEnabled={settings.musicEnabled}
          muted={settings.muted}
          musicVolume={settings.musicVolume}
          initialTab={soundtrackTab}
          onSelectTrack={(trackId) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            if (settings.muted || !settings.musicEnabled) {
              setSettings((s) => ({
                ...s,
                muted: false,
                musicEnabled: true,
                preferredTrackId: trackId,
              }));
            } else {
              setSettings((s) => ({ ...s, preferredTrackId: trackId }));
            }
            soundEngine.selectTrackById(trackId);
          }}
          onTogglePlay={() => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            if (settings.muted || !settings.musicEnabled) {
              setSettings((s) => ({ ...s, muted: false, musicEnabled: true }));
            }
            soundEngine.toggleMusicPlayPause();
          }}
          onPrev={() => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            soundEngine.playPrevTrack();
          }}
          onNext={() => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            soundEngine.playNextTrack();
          }}
          onSeek={(sec) => soundEngine.seekMusic(sec)}
          onToggleShuffle={() => {
            soundEngine.playUiClick();
            setSettings((s) => ({ ...s, musicShuffle: !s.musicShuffle }));
          }}
          onToggleAdaptive={() => {
            soundEngine.playUiClick();
            setSettings((s) => ({ ...s, musicAdaptive: !s.musicAdaptive }));
          }}
          onVolumeChange={(volume) =>
            setSettings((s) => ({ ...s, musicVolume: volume, muted: volume === 0 ? s.muted : false }))
          }
          onToggleMute={() => {
            soundEngine.playUiClick();
            setSettings((s) => ({ ...s, muted: !s.muted }));
          }}
          onClose={() => setShowSoundtrackModal(false)}
        />
      )}

      {showAntennaInfo && (
        <AntennaInfoModal
          enabled={settings.positioningAssist}
          playTier={activePlayTier}
          hideOnStartup={hideAntennaOnStartup}
          onToggleEnabled={(positioningAssist) =>
            setSettings((s) => ({ ...s, positioningAssist }))
          }
          onToggleHideOnStartup={(hide) => {
            setHideAntennaOnStartup(hide);
            setSeenAntennaIntro(hide);
          }}
          onClose={handleCloseAntennaInfo}
        />
      )}

      {showPlayTierInfo && (
        <PlayTierInfoModal
          currentTier={activePlayTier}
          hideAutoPopup={settings.hideCompetitiveInfo}
          onToggleHideAutoPopup={(hideCompetitiveInfo) =>
            setSettings((s) => ({ ...s, hideCompetitiveInfo }))
          }
          canChangeTier={
            screen !== 'playing_local' &&
            screen !== 'playing_online' &&
            !(screen === 'lobby' && room && room.hostId !== profile.id)
          }
          onSelectTier={(tier) => {
            handleChangePlayTier(tier);
            if (screen === 'lobby' && room && room.hostId === profile.id) {
              socketRef.current?.emit('room:update_config', { config: { playTier: tier } });
            }
          }}
          onClose={() => setShowPlayTierInfo(false)}
        />
      )}

      {/* Estado y guía compacta cuando hay un mando conectado */}
      <GamepadStatusToast toast={gamepadToast} />
      <GamepadUIHintBar
        visible={gamepadNavState.active}
        hasTabs={gamepadNavState.hasTabs}
        canRotate3d={gamepadNavState.canRotate3d}
      />

      {/* Transiciones globales de barrido multicapa estilo broadcast deportivo */}
      <ScreenTransitionOverlay active={transitionState.active} stage={transitionState.stage} />

      {/* Pantalla de carga inicial mientras la escena 3D se prepara en segundo plano */}
      <LoadingScreen
        status={sceneLoadState.status}
        progress={sceneLoadState.progress}
        stage={sceneLoadState.stage}
        lightingPreset={settings.lightingPreset}
        onRetry={() => setSceneRetryKey((k) => k + 1)}
      />
    </div>
  );
}
