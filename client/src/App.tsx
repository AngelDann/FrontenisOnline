import {
  CHARACTER_IDS,
  FIXED_DT,
  FrontenisMatchEngine,
  resolveCharacterId,
  resolveRacketId,
  type EngineParticipant,
  type GameMode,
  type MatchConfig,
  type MatchState,
  type PlayerProfile,
  type ReplayCameraAngle,
  type ReplaySpeed,
  type RoomState,
  type RoomSummary,
  type SfxEvent,
  type SfxKind,
  type Team,
} from '@frontenis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlsOverlay } from './components/ControlsOverlay';
import { GameHUD } from './components/GameHUD';
import { LoadoutScreen, type LoadoutPreviewState, type LoadoutTab } from './components/LoadoutScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { MainMenu } from './components/MainMenu';
import { MATCH_INTRO_DURATION, MatchIntroOverlay } from './components/MatchIntroOverlay';
import { MatchOverModal } from './components/MatchOverModal';
import { PauseModal } from './components/PauseModal';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { ReplayOverlay } from './components/ReplayOverlay';
import { RulesModal } from './components/RulesModal';
import { SettingsModal } from './components/SettingsModal';
import { SoloSetupModal } from './components/SoloSetupModal';
import { SoundtrackModal, type MusicPlaybackSnapshot } from './components/SoundtrackModal';
import { TutorialOverlay } from './components/TutorialOverlay';
import { FrontenisScene } from './game/FrontenisScene';
import { gamepadManager, type GamepadInfo } from './game/GamepadManager';
import { InputController, type FirstPersonLookState, type ServeChargeState } from './game/InputController';
import {
  OnlineStatePredictor,
  quantizePlayerInput,
  shouldSendInputNow,
} from './game/OnlineStatePredictor';
import {
  REPLAY_CAMERA_PRESETS,
  ReplayRecorder,
  collectReplaySfx,
  resolveDirectorCamera,
  resolveReplaySpeed,
  sampleReplayState,
  type PointReplayClip,
} from './game/ReplaySystem';
import { getSocket, type TypedSocket } from './lib/network';
import { soundEngine, type MusicIntensity } from './lib/soundEngine';
import type { SoundtrackTrack } from './lib/soundtrack';
import {
  loadSettings,
  loadTempProfile,
  saveSettings,
  saveTempProfile,
  type GameSettings,
  type LightingPreset,
} from './lib/storage';
import {
  TUTORIAL_STEPS,
  TUTORIAL_WAYPOINTS,
  type TutorialCheckContext,
} from './tutorial/tutorialSteps';

type Screen = 'menu' | 'locker' | 'lobby' | 'playing_local' | 'playing_tutorial' | 'playing_online';

function makeLocalParticipants(profile: PlayerProfile, mode: GameMode): EngineParticipant[] {
  const userChar = resolveCharacterId(profile.characterId);
  const userRacket = resolveRacketId(profile.racketId);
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

function triggerEventVibration(ev: SfxEvent | SfxKind, enabled: boolean): void {
  const kind = typeof ev === 'string' ? ev : ev.kind;
  const intensity = typeof ev === 'string' ? 0.72 : (ev.intensity ?? 0.72);
  const power = typeof ev === 'string' ? intensity : (ev.power ?? intensity);

  if (kind === 'jump_smash') {
    gamepadManager.rumble(1.0, 220, enabled);
  } else if (kind === 'hit_smash') {
    gamepadManager.rumble(0.92, 170, enabled);
  } else if (kind === 'hit_perfect') {
    gamepadManager.rumble(Math.min(1, 0.48 + intensity * 0.3), 105, enabled);
  } else if (kind === 'hit_rasante' || kind === 'hit_alta' || kind === 'hit_effect') {
    const scaled = Math.min(0.82, Math.max(0.18, Math.max(intensity, power * 0.85) * 0.82));
    const ms = Math.round(45 + intensity * 85);
    gamepadManager.rumble(scaled, ms, enabled);
  } else if (kind === 'wall_frontis') {
    if (intensity >= 0.48) {
      gamepadManager.rumble(Math.min(0.75, 0.28 + intensity * 0.45), Math.round(55 + intensity * 65), enabled);
    }
  } else if (kind === 'wall_back' && intensity >= 0.6) {
    gamepadManager.rumble(Math.min(0.55, 0.22 + intensity * 0.3), 70, enabled);
  } else if (kind === 'chapa') {
    gamepadManager.rumble(0.8, 175, enabled);
  } else if (kind === 'jump_takeoff') {
    gamepadManager.rumble(0.32, 65, enabled);
  } else if (kind === 'jump_land') {
    gamepadManager.rumble(0.42 + intensity * 0.14, 110, enabled);
  } else if (kind === 'dive_start') {
    gamepadManager.rumble(0.55, 130, enabled);
  } else if (kind === 'dive_save') {
    gamepadManager.rumble(0.45, 95, enabled);
  } else if (kind === 'hit_weak') {
    gamepadManager.rumble(0.14, 38, enabled);
  } else if (kind === 'swing_miss') {
    gamepadManager.rumble(0.28, 70, enabled);
  }
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FrontenisScene | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const localEngineRef = useRef<FrontenisMatchEngine | null>(null);
  const onlineStateRef = useRef<MatchState | null>(null);
  const onlinePredictorRef = useRef<OnlineStatePredictor>(new OnlineStatePredictor());
  const socketRef = useRef<TypedSocket | null>(null);
  const screenRef = useRef<Screen>('menu');

  const [screen, setScreen] = useState<Screen>('menu');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadTempProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSoloModal, setShowSoloModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [showControlsOverlay, setShowControlsOverlay] = useState(false);
  const [showSoundtrackModal, setShowSoundtrackModal] = useState(false);
  const [soundtrackTab, setSoundtrackTab] = useState<'tracks' | 'credits'>('tracks');
  const [lockerInitialTab, setLockerInitialTab] = useState<LoadoutTab>('character');
  const lockerReturnRef = useRef<'menu' | 'lobby'>('menu');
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
  const [gamepadInfo, setGamepadInfo] = useState<GamepadInfo>({ connected: false, name: null });
  const [room, setRoom] = useState<RoomState | null>(null);
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [effectActiveUI, setEffectActiveUI] = useState(false);
  const [localAimXUI, setLocalAimXUI] = useState(0);
  const [localAimWallUI, setLocalAimWallUI] = useState<'frontis' | 'left_wall'>('frontis');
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
  const [lastSoloConfig, setLastSoloConfig] = useState<MatchConfig>({
    mode: '1v1',
    ruleSet: 'olimpico',
    format: 'quick7',
    botDifficulty: 'medio',
  });

  // Estado del tutorial interactivo
  const [tutStepIdx, setTutStepIdx] = useState(0);
  const [tutCompleted, setTutCompleted] = useState(false);
  const [tutMoveCount, setTutMoveCount] = useState(0);
  const tutCtxRef = useRef<{
    stepIdx: number;
    completed: boolean;
    reachedMoveTargets: number;
    lastShotType: 'rasante' | 'alta' | null;
    lastShotHadEffect: boolean;
    validServes: number;
    rasanteHits: number;
    altaHits: number;
    effectHits: number;
    maxTutorialRally: number;
    prevBallOwner: string | null;
    prevPhase: string;
  }>({
    stepIdx: 0,
    completed: false,
    reachedMoveTargets: 0,
    lastShotType: null,
    lastShotHadEffect: false,
    validServes: 0,
    rasanteHits: 0,
    altaHits: 0,
    effectHits: 0,
    maxTutorialRally: 0,
    prevBallOwner: null,
    prevPhase: 'serve_ready',
  });

  const localTeamRef = useRef<Team>('A');
  const vibrationRef = useRef(settings.gamepadVibration);
  const profileRef = useRef(profile);
  const replayRecorderRef = useRef<ReplayRecorder>(new ReplayRecorder());
  const replaySessionRef = useRef<{
    active: boolean;
    clip: PointReplayClip | null;
    clipIndex: number;
    time: number;
    holdTimer: number;
    camera: ReplayCameraAngle;
    speed: ReplaySpeed;
  }>({
    active: false,
    clip: null,
    clipIndex: 0,
    time: 0,
    holdTimer: 0,
    camera: 'auto',
    speed: 'auto',
  });
  const [replayUI, setReplayUI] = useState<{
    clip: PointReplayClip;
    clipIndex: number;
    totalClips: number;
    playbackTime: number;
    activeCamera: Exclude<ReplayCameraAngle, 'auto'>;
    selectedCamera: ReplayCameraAngle;
    speedSetting: ReplaySpeed;
    effectiveSpeed: number;
    canSkip: boolean;
    waitingForName: string;
  } | null>(null);
  const replayActiveRef = useRef(false);
  useEffect(() => {
    replayActiveRef.current = replayUI !== null;
  }, [replayUI]);
  const introActiveRef = useRef(false);
  const introTimeRef = useRef(0);
  const [introUI, setIntroUI] = useState<number | null>(null);
  const [introWaitingOthers, setIntroWaitingOthers] = useState(false);
  const startMatchIntro = useCallback(() => {
    introActiveRef.current = true;
    introTimeRef.current = 0;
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
    introActiveRef.current = false;
    introTimeRef.current = 0;
    setIntroWaitingOthers(false);
    setIntroUI(null);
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
      setGamepadInfo(info);
    });
  }, []);

  const isMatchOverlayOpen =
    showPauseModal ||
    showSettingsModal ||
    showRulesModal ||
    showControlsOverlay ||
    showSoundtrackModal;

  useEffect(() => {
    isPausedRef.current = isMatchOverlayOpen;
  }, [isMatchOverlayOpen]);

  const isReplayActive = replayUI !== null;
  const isIntroActive = introUI !== null;
  useEffect(() => {
    screenRef.current = screen;
    const isPlaying =
      screen === 'playing_local' || screen === 'playing_tutorial' || screen === 'playing_online';
    inputRef.current?.setEnabled(
      isPlaying && !isMatchOverlayOpen && !isReplayActive && !isIntroActive,
    );
    if ((isReplayActive || isIntroActive) && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    if (!isPlaying) {
      sceneRef.current?.setTutorialTarget(null);
      soundEngine.setChargeAudio(false, 0);
      setShowPauseModal(false);
      setShowControlsOverlay(false);
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      introActiveRef.current = false;
      introTimeRef.current = 0;
      setIntroWaitingOthers(false);
      setIntroUI(null);
    }
    soundEngine.setMusicTrack(isPlaying ? 'match' : 'menu');
  }, [screen, isMatchOverlayOpen, isReplayActive, isIntroActive]);

  useEffect(() => {
    soundEngine.setMuted(settings.muted);
    soundEngine.setMusicEnabled(settings.musicEnabled);
    soundEngine.setMusicVolume(settings.musicVolume);
    soundEngine.setMusicShuffle(settings.musicShuffle);
    soundEngine.setMusicAdaptive(settings.musicAdaptive);
    soundEngine.setSfxVolume(settings.sfxVolume);
    inputRef.current?.setScheme(settings.controlScheme);
    inputRef.current?.setSensitivity(settings.mouseSensitivity);
    inputRef.current?.setDeadzone(settings.gamepadDeadzone);
    inputRef.current?.setCameraMode(settings.cameraMode);
    vibrationRef.current = settings.gamepadVibration;
    sceneRef.current?.setCameraMode(settings.cameraMode);
    sceneRef.current?.setGraphicsQuality(settings.graphicsQuality);
    sceneRef.current?.setCourtTheme(settings.courtTheme);
    sceneRef.current?.setLightingPreset(settings.lightingPreset);
    saveSettings(settings);
  }, [settings]);

  const cycleLightingPreset = useCallback(() => {
    const order: LightingPreset[] = ['morning', 'golden', 'night'];
    setSettings((s) => {
      const idx = order.indexOf(s.lightingPreset);
      const next = order[(idx + 1) % order.length];
      return { ...s, lightingPreset: next };
    });
  }, []);

  const computeReplaySkipInfo = useCallback(
    (clip: PointReplayClip, state: MatchState | null, isOnline: boolean) => {
      const pid = profileRef.current.id;
      const scorerObj =
        (clip.scorerId ? state?.players.find((p) => p.id === clip.scorerId) : undefined) ??
        state?.players.find((p) => p.team === clip.winner);
      const waitingForName = scorerObj?.nickname ?? clip.scorerName;

      if (!isOnline) {
        return { canSkip: true, waitingForName };
      }

      const localPlayer = state?.players.find((p) => p.id === pid);
      if (!localPlayer || localPlayer.team !== clip.winner) {
        return { canSkip: false, waitingForName };
      }

      if (clip.scorerId) {
        const scorer = state?.players.find((p) => p.id === clip.scorerId);
        if (scorer && !scorer.isBot && scorer.team === clip.winner) {
          return { canSkip: scorer.id === pid, waitingForName };
        }
      }
      return { canSkip: true, waitingForName };
    },
    [],
  );

  const handleSkipReplay = useCallback(() => {
    const rs = replaySessionRef.current;
    if (!rs.active || !rs.clip) return;
    const cur = screenRef.current;

    if (cur === 'playing_online') {
      const info = computeReplaySkipInfo(rs.clip, onlineStateRef.current, true);
      if (!info.canSkip) return;
      soundEngine.playUiClick();
      socketRef.current?.emit('match:skip_replay');
      return;
    }

    if (cur === 'playing_local') {
      soundEngine.playUiClick();
      localEngineRef.current?.skipReplay();
      rs.active = false;
      rs.clip = null;
      rs.time = 0;
      rs.holdTimer = 0;
      sceneRef.current?.resetBallTrail();
      setReplayUI(null);
      if (localEngineRef.current) {
        setMatchState(localEngineRef.current.getSnapshot());
      }
    }
  }, [computeReplaySkipInfo]);

  const handleSelectReplayCamera = useCallback((angle: ReplayCameraAngle) => {
    replaySessionRef.current.camera = angle;
    soundEngine.playUiClick();
  }, []);

  const handleSelectReplaySpeed = useCallback((speed: ReplaySpeed) => {
    replaySessionRef.current.speed = speed;
    soundEngine.playUiClick();
  }, []);

  const handleRestartReplay = useCallback(() => {
    const rs = replaySessionRef.current;
    if (!rs.active) return;
    rs.time = 0;
    rs.holdTimer = 0;
    sceneRef.current?.resetBallTrail();
    soundEngine.playUiClick();
  }, []);

  const handleSeekReplay = useCallback((targetTime: number) => {
    const rs = replaySessionRef.current;
    if (!rs.active || !rs.clip) return;
    rs.time = Math.max(0, Math.min(rs.clip.duration, targetTime));
    rs.holdTimer = 0;
    sceneRef.current?.resetBallTrail();
  }, []);

  const handleSelectReplayClipIndex = useCallback((nextIdx: number) => {
    const clips = replayRecorderRef.current.getClips();
    if (nextIdx < 0 || nextIdx >= clips.length) return;
    const rs = replaySessionRef.current;
    rs.clip = clips[nextIdx];
    rs.clipIndex = nextIdx;
    rs.time = 0;
    rs.holdTimer = 0;
    sceneRef.current?.resetBallTrail();
    soundEngine.playUiClick();
  }, []);

  // Atajos rápidos globales en partida: V (1P/3P), H (Controles), Esc (Pausa / Cerrar modales)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const cur = screenRef.current;
      const inMatch =
        cur === 'playing_local' || cur === 'playing_tutorial' || cur === 'playing_online';

      // Atajo para saltar la presentación inicial de cancha y equipos
      if (introActiveRef.current && inMatch && !isPausedRef.current) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleSkipIntro();
          return;
        }
      }

      // Atajos durante modo Repetición: 1-6 cámaras, C ciclar, R reiniciar, Espacio/Enter saltar
      if (replayActiveRef.current && inMatch && !isPausedRef.current) {
        const camDigitIdx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(
          e.code,
        );
        if (camDigitIdx >= 0 && REPLAY_CAMERA_PRESETS[camDigitIdx]) {
          handleSelectReplayCamera(REPLAY_CAMERA_PRESETS[camDigitIdx].id);
          return;
        }
        if (e.code === 'KeyC') {
          const curIdx = REPLAY_CAMERA_PRESETS.findIndex(
            (p) => p.id === replaySessionRef.current.camera,
          );
          const next = REPLAY_CAMERA_PRESETS[(curIdx + 1) % REPLAY_CAMERA_PRESETS.length];
          handleSelectReplayCamera(next.id);
          return;
        }
        if (e.code === 'KeyR') {
          handleRestartReplay();
          return;
        }
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleSkipReplay();
          return;
        }
      }

      if (e.code === 'KeyV' && inMatch && !isPausedRef.current && !replayActiveRef.current) {
        soundEngine.playUiClick();
        setSettings((s) => ({
          ...s,
          cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
        }));
        return;
      }

      if (e.code === 'KeyN') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        soundEngine.playNextTrack();
        return;
      }

      if (e.code === 'KeyB') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        soundEngine.playPrevTrack();
        return;
      }

      if (e.code === 'KeyM') {
        soundEngine.unlock();
        soundEngine.playUiClick();
        setSoundtrackTab('tracks');
        setShowSoundtrackModal((open) => !open);
        return;
      }

      if (e.code === 'KeyH' && inMatch) {
        soundEngine.playUiClick();
        setShowControlsOverlay((open) => !open);
        return;
      }

      if (e.code === 'Escape') {
        if (document.pointerLockElement) return;
        if (showSoundtrackModal) {
          setShowSoundtrackModal(false);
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
          sceneRef.current?.setCourtTheme(settings.courtTheme);
          setScreen(lockerReturnRef.current);
          return;
        }
        if (inMatch) {
          soundEngine.playUiClick();
          setShowPauseModal((open) => !open);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSoundtrackModal,
    showControlsOverlay,
    showSettingsModal,
    showRulesModal,
    showProfileModal,
    showSoloModal,
    handleSelectReplayCamera,
    handleRestartReplay,
    handleSkipReplay,
    handleSkipIntro,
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
    };
    const onDisconnect = () => {
      setServerOnline(false);
      setPingMs(null);
    };
    const onRoomUpdated = (nextRoom: RoomState) => {
      setRoom(nextRoom);
      setLobbyError(null);
    };
    const onMatchStarted = (state: MatchState) => {
      onlineStateRef.current = state;
      onlinePredictorRef.current.reset();
      onlinePredictorRef.current.onServerState(state, profileRef.current.id);
      replayRecorderRef.current.resetAll();
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      sceneRef.current?.resetBallTrail();
      setMatchState(state);
      startMatchIntro();
      setScreen('playing_online');
      soundEngine.unlock();
    };
    const onMatchState = (state: MatchState) => {
      onlineStateRef.current = state;
      onlinePredictorRef.current.onServerState(state, profileRef.current.id);
    };
    const onMatchSfx = (ev: Parameters<typeof soundEngine.play>[0]) => {
      soundEngine.play(ev);
      sceneRef.current?.onGameEvent(ev);
      replayRecorderRef.current.recordSfx(typeof ev === 'string' ? { kind: ev } : ev);
      triggerEventVibration(ev, vibrationRef.current);
    };
    const onMatchPoint = ({ winner }: { winner: Team }) => {
      const won = winner === localTeamRef.current;
      const ev = won ? 'point_win' : 'point_lose';
      soundEngine.play(ev);
      sceneRef.current?.onGameEvent(ev);
      gamepadManager.rumble(won ? 0.45 : 0.65, won ? 110 : 180, vibrationRef.current);
    };
    const onMatchOver = ({ winner }: { winner: Team }) => {
      const won = winner === localTeamRef.current;
      soundEngine.playMatchOver(won);
      sceneRef.current?.onGameEvent(won ? 'match_over' : 'point_lose');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:updated', onRoomUpdated);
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
      socket.off('room:updated', onRoomUpdated);
      socket.off('match:started', onMatchStarted);
      socket.off('match:state', onMatchState);
      socket.off('match:sfx', onMatchSfx);
      socket.off('match:point', onMatchPoint);
      socket.off('match:over', onMatchOver);
    };
  }, []);

  // Montar escena 3D Three.js + bucle principal de render y simulación
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new FrontenisScene(
      host,
      settings.courtTheme,
      settings.graphicsQuality,
      settings.lightingPreset,
    );
    scene.setCameraMode(settings.cameraMode);
    sceneRef.current = scene;

    const inputCtrl = new InputController(
      settings.controlScheme,
      settings.mouseSensitivity,
      settings.gamepadDeadzone,
    );
    inputCtrl.setCameraMode(settings.cameraMode);
    inputCtrl.setAimResolvers({
      screenToAim: (ndcX, ndcY, playerZ, allowLeftWall) =>
        scene.projectScreenToCourtAim(ndcX, ndcY, playerZ, allowLeftWall),
      centerToAim: (playerZ, allowLeftWall) =>
        scene.projectCameraCenterToCourtAim(playerZ, allowLeftWall),
    });
    inputCtrl.setActionCallbacks({
      onToggleCamera: () => {
        soundEngine.playUiClick();
        setSettings((s) => ({
          ...s,
          cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
        }));
      },
      onToggleSettings: () => {
        soundEngine.playUiClick();
        const cur = screenRef.current;
        if (cur === 'playing_local' || cur === 'playing_tutorial' || cur === 'playing_online') {
          setShowPauseModal((open) => !open);
        } else {
          setShowSettingsModal((open) => !open);
        }
      },
    });
    inputCtrl.attach(host);
    inputCtrl.setEnabled(false);
    inputRef.current = inputCtrl;

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let uiThrottle = 0;
    let netSendThrottle = 0;
    let lastSentInput: ReturnType<typeof quantizePlayerInput> | null = null;
    let pauseRenderThrottle = 0;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      // No gastar GPU/CPU renderizando cuando la pestaña está oculta
      if (document.hidden) {
        accumulator = 0;
        return;
      }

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
      inputCtrl.setChargeContext(
        canChargeServe,
        canChargeRally && !localPlayerObj?.isDiving && (localPlayerObj?.diveRecoveryTimer ?? 0) <= 0,
        localPlayerObj?.z ?? 18.0,
        Boolean(localPlayerObj?.isJumping),
      );

      const sampled = inputCtrl.sample(dt);
      const fpLook = inputCtrl.getFirstPersonLook();
      const serveCharge = inputCtrl.getServeChargeState();
      soundEngine.setChargeAudio(serveCharge.charging, serveCharge.power);

      if (curScreen === 'playing_local' || curScreen === 'playing_tutorial') {
        const engine = localEngineRef.current;
        if (!engine) return;

        // Presentación cinemática inicial (3 tomas de dron + alineación de equipos)
        if (curScreen === 'playing_local' && introActiveRef.current) {
          soundEngine.setChargeAudio(false, 0);
          if (!isPausedRef.current) {
            introTimeRef.current += dt;
            if (introTimeRef.current >= MATCH_INTRO_DURATION) {
              introActiveRef.current = false;
              introTimeRef.current = 0;
              setIntroUI(null);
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

        // Presentación final: ganadores celebrando y perdedores con animación de derrota
        if (engine.state.phase === 'match_over') {
          soundEngine.setChargeAudio(false, 0);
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
            : resolveReplaySpeed(clip, prevT, rs.speed);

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
              if (rs.holdTimer >= 0.85) {
                engine.skipReplay();
                rs.active = false;
                rs.clip = null;
                rs.time = 0;
                rs.holdTimer = 0;
                scene.resetBallTrail();
                setReplayUI(null);
                setMatchState(engine.getSnapshot());
                return;
              }
            }
          }

          const replayState = sampleReplayState(clip, rs.time);
          const activeCam =
            rs.camera === 'auto' ? resolveDirectorCamera(clip, rs.time) : rs.camera;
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
            const clips = replayRecorderRef.current.getClips();
            const skipInfo = computeReplaySkipInfo(clip, engine.state, false);
            setReplayUI({
              clip,
              clipIndex: rs.clipIndex,
              totalClips: clips.length,
              playbackTime: rs.time,
              activeCamera: activeCam,
              selectedCamera: rs.camera,
              speedSetting: rs.speed,
              effectiveSpeed: effSpeed || 1,
              canSkip: skipInfo.canSkip,
              waitingForName: skipInfo.waitingForName,
            });
          }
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
              const clips = replayRecorderRef.current.getClips();
              rs.active = true;
              rs.clip = clipToPlay;
              rs.clipIndex = Math.max(0, clips.length - 1);
              rs.time = 0;
              rs.holdTimer = 0;
              scene.resetBallTrail();
              const activeCam =
                rs.camera === 'auto' ? resolveDirectorCamera(clipToPlay, 0) : rs.camera;
              const skipInfo = computeReplaySkipInfo(clipToPlay, snap, false);
              setReplayUI({
                clip: clipToPlay,
                clipIndex: rs.clipIndex,
                totalClips: clips.length,
                playbackTime: 0,
                activeCamera: activeCam,
                selectedCamera: rs.camera,
                speedSetting: rs.speed,
                effectiveSpeed: resolveReplaySpeed(clipToPlay, 0, rs.speed),
                canSkip: skipInfo.canSkip,
                waitingForName: skipInfo.waitingForName,
              });
              scene.syncReplayAndRender(
                sampleReplayState(clipToPlay, 0),
                pid,
                activeCam,
                dt,
                clipToPlay.scorerId,
              );
              return;
            } else {
              engine.skipReplay();
            }
          }
        }

        // Lógica de progreso del tutorial interactivo
        if (curScreen === 'playing_tutorial' && !tutCtxRef.current.completed) {
          const tc = tutCtxRef.current;
          const localPlayer = snap.players.find((p) => p.id === pid);

          // Paso 1: waypoints de movimiento
          if (tc.stepIdx === 0 && localPlayer && tc.reachedMoveTargets < TUTORIAL_WAYPOINTS.length) {
            const wp = TUTORIAL_WAYPOINTS[tc.reachedMoveTargets];
            scene.setTutorialTarget(wp);
            if (Math.hypot(localPlayer.x - wp.x, localPlayer.z - wp.z) < 1.35) {
              tc.reachedMoveTargets += 1;
              setTutMoveCount(tc.reachedMoveTargets);
              soundEngine.play('point_win');
            }
          } else {
            scene.setTutorialTarget(null);
          }

          // Detectar nuevo golpe ejecutado por el jugador local
          if (
            snap.ball.lastHitterId === pid &&
            (tc.prevBallOwner !== pid || (tc.prevPhase === 'serve_ready' && snap.phase === 'rally'))
          ) {
            if (tc.prevPhase === 'serve_ready') {
              tc.validServes += 1;
            }
            if (localPlayer?.swingType === 'rasante') tc.rasanteHits += 1;
            if (localPlayer?.swingType === 'alta') tc.altaHits += 1;
            if (snap.ball.spinY < -2 || localPlayer?.effectActive) tc.effectHits += 1;
          }
          if (snap.rallyCount > tc.maxTutorialRally) tc.maxTutorialRally = snap.rallyCount;
          tc.prevBallOwner = snap.ball.lastHitterId;
          tc.prevPhase = snap.phase;

          const currentStep = TUTORIAL_STEPS[tc.stepIdx];
          if (currentStep) {
            const checkCtx: TutorialCheckContext = {
              state: snap,
              localId: pid,
              input: sampled,
              reachedMoveTargets: tc.reachedMoveTargets,
              lastShotType: tc.lastShotType,
              lastShotHadEffect: tc.lastShotHadEffect,
              validServes: tc.validServes,
              rasanteHits: tc.rasanteHits,
              altaHits: tc.altaHits,
              effectHits: tc.effectHits,
              maxTutorialRally: tc.maxTutorialRally,
            };
            if (currentStep.check(checkCtx)) {
              soundEngine.play('point_win');
              if (tc.stepIdx + 1 >= TUTORIAL_STEPS.length) {
                tc.completed = true;
                setTutCompleted(true);
              } else {
                tc.stepIdx += 1;
                setTutStepIdx(tc.stepIdx);
              }
            }
          }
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
          // Presentación cinemática inicial sincronizada por el servidor en online
          if (state.phase === 'intro') {
            soundEngine.setChargeAudio(false, 0);
            const serverIntroTime = Math.max(
              0,
              Math.min(MATCH_INTRO_DURATION, MATCH_INTRO_DURATION - state.phaseTimer),
            );
            introActiveRef.current = true;
            introTimeRef.current = serverIntroTime;
            scene.syncIntroAndRender(
              state,
              pid,
              serverIntroTime,
              isPausedRef.current ? 0 : dt,
            );
            uiThrottle += dt;
            if (uiThrottle >= 0.05) {
              uiThrottle = 0;
              setMatchState({
                ...state,
                scores: { ...state.scores },
                setsWon: { ...state.setsWon },
                players: state.players.map((p) => ({ ...p })),
                ball: { ...state.ball },
              });
              setIntroUI(serverIntroTime);
            }
            return;
          } else if (introActiveRef.current) {
            introActiveRef.current = false;
            introTimeRef.current = 0;
            setIntroWaitingOthers(false);
            setIntroUI(null);
          }

          // Presentación final online mostrando ganadores y perdedores
          if (state.phase === 'match_over') {
            soundEngine.setChargeAudio(false, 0);
            introActiveRef.current = false;
            setIntroUI(null);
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

          const newClip = replayRecorderRef.current.recordState(state, dt);

          // Entrar en modo repetición cuando el servidor cambia a 'replay'
          if (state.phase === 'replay' && !rs.active) {
            const clipToPlay = newClip ?? replayRecorderRef.current.getLatestClip();
            if (clipToPlay) {
              const clips = replayRecorderRef.current.getClips();
              rs.active = true;
              rs.clip = clipToPlay;
              rs.clipIndex = Math.max(0, clips.length - 1);
              rs.time = 0;
              rs.holdTimer = 0;
              scene.resetBallTrail();
            }
          } else if (state.phase !== 'replay' && rs.active) {
            rs.active = false;
            rs.clip = null;
            rs.time = 0;
            rs.holdTimer = 0;
            scene.resetBallTrail();
            setReplayUI(null);
          }

          if (rs.active && rs.clip && state.phase === 'replay') {
            soundEngine.setChargeAudio(false, 0);
            const clip = rs.clip;
            const prevT = rs.time;
            const effSpeed = isPausedRef.current
              ? 0
              : resolveReplaySpeed(clip, prevT, rs.speed);

            if (!isPausedRef.current && rs.time < clip.duration) {
              rs.time = Math.min(clip.duration, rs.time + dt * effSpeed);
              const sfxList = collectReplaySfx(clip, prevT, rs.time);
              for (const ev of sfxList) {
                scene.onGameEvent(ev);
                soundEngine.play({ ...ev, intensity: (ev.intensity ?? 0.7) * 0.85 });
              }
            }

            const activeCam =
              rs.camera === 'auto' ? resolveDirectorCamera(clip, rs.time) : rs.camera;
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
              const clips = replayRecorderRef.current.getClips();
              const skipInfo = computeReplaySkipInfo(clip, state, true);
              setReplayUI({
                clip,
                clipIndex: rs.clipIndex,
                totalClips: clips.length,
                playbackTime: rs.time,
                activeCamera: activeCam,
                selectedCamera: rs.camera,
                speedSetting: rs.speed,
                effectiveSpeed: effSpeed || 1,
                canSkip: skipInfo.canSkip,
                waitingForName: skipInfo.waitingForName,
              });
            }
            return;
          }

          netSendThrottle += dt;
          if (sock?.connected) {
            const qInput = quantizePlayerInput(sampled);
            if (shouldSendInputNow(qInput, lastSentInput, netSendThrottle)) {
              netSendThrottle = 0;
              lastSentInput = qInput;
              sock.emit('match:input', qInput);
            }
          }

          // Render 3D a 60–144 FPS con predicción local (0 ms al moverse) y dead-reckoning de pelota
          const predictedState =
            onlinePredictorRef.current.sampleRenderState(dt, pid, sampled) ?? state;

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
        } else {
          scene.renderIdleBackground(dt);
        }
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      inputCtrl.detach();
      scene.dispose();
      sceneRef.current = null;
      inputRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveProfile = useCallback((next: PlayerProfile) => {
    setProfile(next);
    saveTempProfile(next);
    socketRef.current?.emit('profile:set', next);
  }, []);

  const handleOpenLoadout = useCallback(
    (tab: LoadoutTab = 'character', returnTo?: 'menu' | 'lobby') => {
      lockerReturnRef.current =
        returnTo ?? (screenRef.current === 'lobby' ? 'lobby' : 'menu');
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
    },
    [settings.courtTheme],
  );

  const handleLoadoutPreviewChange = useCallback((preview: LoadoutPreviewState) => {
    lockerPreviewRef.current = preview;
  }, []);

  const startLocalMatch = useCallback(
    (config: MatchConfig, isTutorial = false) => {
      soundEngine.unlock();
      if (!isTutorial) setLastSoloConfig(config);
      const participants = makeLocalParticipants(profileRef.current, config.mode);
      const engine = new FrontenisMatchEngine(config, participants, {
        onSfx: (ev) => {
          soundEngine.play(ev);
          sceneRef.current?.onGameEvent(ev);
          if (!isTutorial) {
            replayRecorderRef.current.recordSfx(typeof ev === 'string' ? { kind: ev } : ev);
          }
          triggerEventVibration(ev, vibrationRef.current);
        },
        onPoint: (winner) => {
          const ev = winner === 'A' ? 'point_win' : 'point_lose';
          soundEngine.play(ev);
          sceneRef.current?.onGameEvent(ev);
          gamepadManager.rumble(winner === 'A' ? 0.45 : 0.65, winner === 'A' ? 110 : 180, vibrationRef.current);
        },
        onMatchOver: (winner) => {
          const won = winner === 'A';
          soundEngine.playMatchOver(won);
          sceneRef.current?.onGameEvent(won ? 'match_over' : 'point_lose');
        },
      });
      engine.setReplayEnabled(!isTutorial);
      replayRecorderRef.current.resetAll();
      replaySessionRef.current.active = false;
      replaySessionRef.current.clip = null;
      setReplayUI(null);
      sceneRef.current?.resetBallTrail();
      localEngineRef.current = engine;
      setMatchState(engine.getSnapshot());
      setShowSoloModal(false);

      if (isTutorial) {
        tutCtxRef.current = {
          stepIdx: 0,
          completed: false,
          reachedMoveTargets: 0,
          lastShotType: null,
          lastShotHadEffect: false,
          validServes: 0,
          rasanteHits: 0,
          altaHits: 0,
          effectHits: 0,
          maxTutorialRally: 0,
          prevBallOwner: null,
          prevPhase: 'serve_ready',
        };
        setTutStepIdx(0);
        setTutCompleted(false);
        setTutMoveCount(0);
        introActiveRef.current = false;
        setIntroUI(null);
        setScreen('playing_tutorial');
      } else {
        startMatchIntro();
        setScreen('playing_local');
      }
    },
    [],
  );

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

  const handleExitToMenu = useCallback(() => {
    if (screenRef.current === 'playing_online') {
      socketRef.current?.emit('room:leave');
      setRoom(null);
      onlineStateRef.current = null;
    }
    localEngineRef.current = null;
    introActiveRef.current = false;
    introTimeRef.current = 0;
    setIntroUI(null);
    setMatchState(null);
    setScreen('menu');
  }, []);

  const handleRefreshRooms = useCallback(() => {
    socketRef.current?.emit('room:list', (list) => {
      setPublicRooms(list);
    });
  }, []);

  const handleCreateRoom = useCallback((config: MatchConfig, isPublic: boolean) => {
    setLobbyError(null);
    socketRef.current?.emit(
      'room:create',
      { config, isPublic, profile: profileRef.current },
      (res) => {
        if (!res.ok) setLobbyError(res.error ?? 'Error al crear la sala.');
        else if (res.room) setRoom(res.room);
      },
    );
  }, []);

  const handleJoinRoom = useCallback((code: string) => {
    setLobbyError(null);
    socketRef.current?.emit('room:join', { code, profile: profileRef.current }, (res) => {
      if (!res.ok) setLobbyError(res.error ?? 'No se pudo entrar.');
      else if (res.room) setRoom(res.room);
    });
  }, []);

  const handleQuickMatch = useCallback((mode: GameMode) => {
    setLobbyError(null);
    socketRef.current?.emit('room:quick_match', { mode, profile: profileRef.current }, (res) => {
      if (!res.ok) setLobbyError(res.error ?? 'No se encontró partida.');
      else if (res.room) setRoom(res.room);
    });
  }, []);

  const handleLeaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    setRoom(null);
    setLobbyError(null);
  }, []);

  const handleStartOnlineMatch = useCallback(() => {
    setLobbyError(null);
    socketRef.current?.emit('room:start', (res) => {
      if (!res.ok) setLobbyError(res.error ?? 'No se pudo iniciar la partida.');
    });
  }, []);

  const handleRematch = useCallback(() => {
    if (screen === 'playing_online') {
      socketRef.current?.emit('room:rematch');
    } else if (screen === 'playing_local') {
      startLocalMatch(lastSoloConfig, false);
    } else if (screen === 'playing_tutorial') {
      handleStartTutorial();
    }
  }, [screen, lastSoloConfig, startLocalMatch, handleStartTutorial]);

  const isHostOnline = room ? room.hostId === profile.id : false;

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* Canvas 3D Three.js a pantalla completa */}
      <div ref={canvasHostRef} className="absolute inset-0 z-0 cursor-crosshair" />

      {/* Gradiente sutil en menú para legibilidad */}
      {(screen === 'menu' || screen === 'lobby') && (
        <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent" />
      )}

      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          courtTheme={settings.courtTheme}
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
          onMultiplayer={() => setScreen('lobby')}
          onTutorial={handleStartTutorial}
          onRules={() => setShowRulesModal(true)}
          onSettings={() => setShowSettingsModal(true)}
          onEditProfile={() => setShowProfileModal(true)}
        />
      )}

      {screen === 'locker' && (
        <LoadoutScreen
          characterId={resolveCharacterId(profile.characterId)}
          racketId={resolveRacketId(profile.racketId)}
          courtTheme={settings.courtTheme}
          lightingPreset={settings.lightingPreset}
          initialTab={lockerInitialTab}
          onChangeCharacter={(characterId) =>
            handleSaveProfile({ ...profileRef.current, characterId })
          }
          onChangeRacket={(racketId) =>
            handleSaveProfile({ ...profileRef.current, racketId })
          }
          onChangeCourtTheme={(courtTheme) => setSettings((s) => ({ ...s, courtTheme }))}
          onChangeLighting={(lightingPreset) => setSettings((s) => ({ ...s, lightingPreset }))}
          onPreviewChange={handleLoadoutPreviewChange}
          onBack={() => {
            sceneRef.current?.setCourtTheme(settings.courtTheme);
            setScreen(lockerReturnRef.current);
          }}
        />
      )}

      {screen === 'lobby' && (
        <LobbyScreen
          profile={profile}
          courtTheme={settings.courtTheme}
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
          onOpenLoadout={(tab) => handleOpenLoadout(tab, 'lobby')}
          onStartMatch={handleStartOnlineMatch}
          onBack={() => setScreen('menu')}
        />
      )}

      {(screen === 'playing_local' ||
        screen === 'playing_tutorial' ||
        screen === 'playing_online') &&
        matchState &&
        !replayUI &&
        introUI === null &&
        matchState.phase !== 'match_over' && (
          <GameHUD
            state={matchState}
            localPlayerId={profile.id}
            localTeam={localTeam}
            controlScheme={settings.controlScheme}
            cameraMode={settings.cameraMode}
            showControlsHint={settings.showControlsHint}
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
            onToggleCamera={() => {
              soundEngine.playUiClick();
              setSettings((s) => ({
                ...s,
                cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
              }));
            }}
            onTogglePointerLock={() => inputRef.current?.togglePointerLock()}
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
            onOpenControls={() => {
              soundEngine.playUiClick();
              setShowControlsOverlay(true);
            }}
            onOpenPause={() => {
              soundEngine.playUiClick();
              setShowPauseModal(true);
            }}
            onQuickShot={(type, side) => inputRef.current?.triggerShot(type, side)}
          />
        )}

      {(screen === 'playing_local' || screen === 'playing_online') &&
        matchState &&
        introUI !== null && (
          <MatchIntroOverlay
            state={matchState}
            courtTheme={settings.courtTheme}
            introTime={introUI}
            waitingForOthers={screen === 'playing_online' && introWaitingOthers}
            onSkip={handleSkipIntro}
          />
        )}

      {(screen === 'playing_local' || screen === 'playing_online') && replayUI && (
        <ReplayOverlay
          clip={replayUI.clip}
          clipIndex={replayUI.clipIndex}
          totalClips={replayUI.totalClips}
          playbackTime={replayUI.playbackTime}
          activeCamera={replayUI.activeCamera}
          selectedCamera={replayUI.selectedCamera}
          speedSetting={replayUI.speedSetting}
          effectiveSpeed={replayUI.effectiveSpeed}
          localTeam={localTeam}
          canSkip={replayUI.canSkip}
          waitingForName={replayUI.waitingForName}
          onSelectCamera={handleSelectReplayCamera}
          onSelectSpeed={handleSelectReplaySpeed}
          onRestart={handleRestartReplay}
          onSeek={handleSeekReplay}
          onSelectClipIndex={handleSelectReplayClipIndex}
          onSkip={handleSkipReplay}
        />
      )}

      {showPauseModal &&
        (screen === 'playing_local' ||
          screen === 'playing_tutorial' ||
          screen === 'playing_online') && (
          <PauseModal
            cameraMode={settings.cameraMode}
            controlScheme={settings.controlScheme}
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
          />
        )}

      {showControlsOverlay && (
        <ControlsOverlay
          scheme={settings.controlScheme}
          onClose={() => setShowControlsOverlay(false)}
        />
      )}

      {screen === 'playing_tutorial' && (
        <TutorialOverlay
          stepIndex={tutStepIdx}
          completed={tutCompleted}
          controlScheme={settings.controlScheme}
          reachedMoveTargets={tutMoveCount}
          onSkipStep={() => {
            if (tutStepIdx + 1 >= TUTORIAL_STEPS.length) {
              tutCtxRef.current.completed = true;
              setTutCompleted(true);
            } else {
              tutCtxRef.current.stepIdx = tutStepIdx + 1;
              setTutStepIdx(tutStepIdx + 1);
            }
          }}
          onFinish={handleExitToMenu}
        />
      )}

      {matchState?.phase === 'match_over' && (
        <MatchOverModal
          state={matchState}
          localTeam={localTeam}
          canRematch={screen !== 'playing_online' || isHostOnline}
          onRematch={handleRematch}
          onExit={handleExitToMenu}
        />
      )}

      {showProfileModal && (
        <ProfileSetupModal
          profile={profile}
          courtTheme={settings.courtTheme}
          onOpenLoadout={handleOpenLoadout}
          onSave={handleSaveProfile}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showSoloModal && (
        <SoloSetupModal
          profile={profile}
          lightingPreset={settings.lightingPreset}
          onChangeLighting={(lightingPreset) => setSettings((s) => ({ ...s, lightingPreset }))}
          courtTheme={settings.courtTheme}
          onChangeCourtTheme={(courtTheme) => setSettings((s) => ({ ...s, courtTheme }))}
          onOpenLoadout={handleOpenLoadout}
          onStart={(cfg) => startLocalMatch(cfg, false)}
          onClose={() => setShowSoloModal(false)}
        />
      )}

      {showRulesModal && <RulesModal onClose={() => setShowRulesModal(false)} />}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          gamepadInfo={gamepadInfo}
          matchActive={
            screen === 'playing_local' ||
            screen === 'playing_tutorial' ||
            screen === 'playing_online'
          }
          onChange={setSettings}
          onOpenSoundtrack={() => {
            setSoundtrackTab('tracks');
            setShowSoundtrackModal(true);
          }}
          onClose={() => setShowSettingsModal(false)}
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
    </div>
  );
}
