import {
  FIXED_DT,
  FrontenisMatchEngine,
  type EngineParticipant,
  type GameMode,
  type MatchConfig,
  type MatchState,
  type PlayerProfile,
  type RoomState,
  type RoomSummary,
  type Team,
} from '@frontenis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { LobbyScreen } from './components/LobbyScreen';
import { MainMenu } from './components/MainMenu';
import { MatchOverModal } from './components/MatchOverModal';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { RulesModal } from './components/RulesModal';
import { SettingsModal } from './components/SettingsModal';
import { SoloSetupModal } from './components/SoloSetupModal';
import { TutorialOverlay } from './components/TutorialOverlay';
import { FrontenisScene } from './game/FrontenisScene';
import { gamepadManager, type GamepadInfo } from './game/GamepadManager';
import { InputController, type FirstPersonLookState, type ServeChargeState } from './game/InputController';
import { getSocket, type TypedSocket } from './lib/network';
import { soundEngine, type MusicIntensity } from './lib/soundEngine';
import {
  loadSettings,
  loadTempProfile,
  saveSettings,
  saveTempProfile,
  type GameSettings,
} from './lib/storage';
import {
  TUTORIAL_STEPS,
  TUTORIAL_WAYPOINTS,
  type TutorialCheckContext,
} from './tutorial/tutorialSteps';

type Screen = 'menu' | 'lobby' | 'playing_local' | 'playing_tutorial' | 'playing_online';

function computeMatchIntensity(state: MatchState): MusicIntensity {
  const maxScore = Math.max(state.scores.A, state.scores.B);
  const target = Math.max(1, state.setTarget);
  const remaining = target - maxScore;

  // Punto de set / punto de partido o recta final de desempate -> tensión máxima (clutch)
  if (remaining <= 2 || (state.currentSet >= 3 && remaining <= 3)) {
    return 'clutch';
  }
  // Tramo medio-avanzado del set o partido disputado -> intenso
  if (
    maxScore >= Math.ceil(target * 0.56) ||
    ((state.setsWon.A > 0 || state.setsWon.B > 0) && maxScore >= Math.ceil(target * 0.42))
  ) {
    return 'intense';
  }
  return 'normal';
}

function makeLocalParticipants(profile: PlayerProfile, mode: GameMode): EngineParticipant[] {
  if (mode === '2v2') {
    return [
      { profile, team: 'A', role: 'delantero', isBot: false },
      {
        profile: { id: 'bot_ally', nickname: 'COM Socio', avatarId: 2, kitColor: 'emerald' },
        team: 'A',
        role: 'zaguero',
        isBot: true,
      },
      {
        profile: { id: 'bot_b1', nickname: 'COM Norte', avatarId: 1, kitColor: 'white' },
        team: 'B',
        role: 'delantero',
        isBot: true,
      },
      {
        profile: { id: 'bot_b2', nickname: 'COM Puerto', avatarId: 3, kitColor: 'crimson' },
        team: 'B',
        role: 'zaguero',
        isBot: true,
      },
    ];
  }
  return [
    { profile, team: 'A', role: 'solo', isBot: false },
    {
      profile: { id: 'bot_rival', nickname: 'COM Veracruz', avatarId: 1, kitColor: 'white' },
      team: 'B',
      role: 'solo',
      isBot: true,
    },
  ];
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FrontenisScene | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const localEngineRef = useRef<FrontenisMatchEngine | null>(null);
  const onlineStateRef = useRef<MatchState | null>(null);
  const socketRef = useRef<TypedSocket | null>(null);
  const screenRef = useRef<Screen>('menu');

  const [screen, setScreen] = useState<Screen>('menu');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadTempProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSoloModal, setShowSoloModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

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
  const prevPhaseRef = useRef<string>('serve_ready');
  const lastIntensityRef = useRef<MusicIntensity>('normal');
  const profileRef = useRef(profile);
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
    return gamepadManager.subscribe((info) => {
      setGamepadInfo(info);
    });
  }, []);

  useEffect(() => {
    screenRef.current = screen;
    const isPlaying =
      screen === 'playing_local' || screen === 'playing_tutorial' || screen === 'playing_online';
    inputRef.current?.setEnabled(isPlaying);
    if (!isPlaying) {
      sceneRef.current?.setTutorialTarget(null);
      soundEngine.setChargeAudio(false, 0);
    }
    soundEngine.setMusicTrack(isPlaying ? 'match' : 'menu');
  }, [screen]);

  useEffect(() => {
    soundEngine.setMuted(settings.muted);
    soundEngine.setMusicEnabled(settings.musicEnabled);
    soundEngine.setMusicVolume(settings.musicVolume);
    soundEngine.setSfxVolume(settings.sfxVolume);
    inputRef.current?.setScheme(settings.controlScheme);
    inputRef.current?.setSensitivity(settings.mouseSensitivity);
    inputRef.current?.setDeadzone(settings.gamepadDeadzone);
    inputRef.current?.setCameraMode(settings.cameraMode);
    vibrationRef.current = settings.gamepadVibration;
    sceneRef.current?.setCameraMode(settings.cameraMode);
    saveSettings(settings);
  }, [settings]);

  // Atajo rápido "V" para alternar vista Tercera Persona (3P) <-> Primera Persona (1P)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== 'KeyV') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const cur = screenRef.current;
      if (cur === 'playing_local' || cur === 'playing_tutorial' || cur === 'playing_online') {
        soundEngine.playUiClick();
        setSettings((s) => ({
          ...s,
          cameraMode: s.cameraMode === 'first-person' ? 'third-person' : 'first-person',
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
      prevPhaseRef.current = state.phase;
      const initIntensity = computeMatchIntensity(state);
      lastIntensityRef.current = initIntensity;
      soundEngine.randomizeMatchSong(false, initIntensity);
      setMatchState(state);
      setScreen('playing_online');
      soundEngine.unlock();
    };
    const onMatchState = (state: MatchState) => {
      onlineStateRef.current = state;
    };
    const onMatchSfx = (ev: Parameters<typeof soundEngine.play>[0]) => {
      soundEngine.play(ev);
      const kind = typeof ev === 'string' ? ev : ev.kind;
      if (kind === 'hit_smash') {
        gamepadManager.rumble(0.85, 130, vibrationRef.current);
      } else if (kind === 'hit_perfect') {
        gamepadManager.rumble(0.55, 80, vibrationRef.current);
      } else if (kind === 'hit_weak') {
        gamepadManager.rumble(0.18, 40, vibrationRef.current);
      } else if (kind === 'swing_miss') {
        gamepadManager.rumble(0.28, 70, vibrationRef.current);
      } else if (kind === 'hit_rasante' || kind === 'hit_alta' || kind === 'hit_effect') {
        gamepadManager.rumble(kind === 'hit_effect' ? 0.48 : 0.34, 65, vibrationRef.current);
      } else if (kind === 'chapa') {
        gamepadManager.rumble(0.75, 160, vibrationRef.current);
      }
    };
    const onMatchPoint = ({ winner }: { winner: Team }) => {
      const won = winner === localTeamRef.current;
      soundEngine.play(won ? 'point_win' : 'point_lose');
      gamepadManager.rumble(won ? 0.45 : 0.65, won ? 110 : 180, vibrationRef.current);
    };
    const onMatchOver = () => {
      soundEngine.play('match_over');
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

    const scene = new FrontenisScene(host);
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
        setShowSettingsModal((open) => !open);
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

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      const curScreen = screenRef.current;

      if (curScreen === 'menu' || curScreen === 'lobby') {
        scene.renderIdleBackground(dt);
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
      inputCtrl.setChargeContext(canChargeServe, canChargeRally, localPlayerObj?.z ?? 18.0);

      const sampled = inputCtrl.sample(dt);
      const fpLook = inputCtrl.getFirstPersonLook();
      const serveCharge = inputCtrl.getServeChargeState();
      soundEngine.setChargeAudio(serveCharge.charging, serveCharge.power);

      if (curScreen === 'playing_local' || curScreen === 'playing_tutorial') {
        const engine = localEngineRef.current;
        if (!engine) return;

        engine.setPlayerInput(pid, sampled);

        accumulator += dt;
        while (accumulator >= FIXED_DT) {
          engine.step(FIXED_DT);
          accumulator -= FIXED_DT;
        }

        const snap = engine.state;
        // Música adaptativa por puntaje + cambio aleatorio entre puntos dentro del nivel de tensión
        const nextIntensity = computeMatchIntensity(snap);
        if (nextIntensity !== lastIntensityRef.current) {
          lastIntensityRef.current = nextIntensity;
          soundEngine.setMatchIntensity(nextIntensity);
        } else if (prevPhaseRef.current === 'point_over' && snap.phase === 'serve_ready') {
          soundEngine.randomizeMatchSong(true, nextIntensity);
        }
        prevPhaseRef.current = snap.phase;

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
        netSendThrottle += dt;
        if (sock?.connected && (sampled.shotRequest || netSendThrottle >= 0.033)) {
          netSendThrottle = 0;
          sock.emit('match:input', sampled);
        }

        const state = onlineStateRef.current;
        if (state) {
          const nextIntensity = computeMatchIntensity(state);
          if (nextIntensity !== lastIntensityRef.current) {
            lastIntensityRef.current = nextIntensity;
            soundEngine.setMatchIntensity(nextIntensity);
          } else if (prevPhaseRef.current === 'point_over' && state.phase === 'serve_ready') {
            soundEngine.randomizeMatchSong(true, nextIntensity);
          }
          prevPhaseRef.current = state.phase;
          scene.syncAndRender(
            state,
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
            setMatchState({
              ...state,
              scores: { ...state.scores },
              setsWon: { ...state.setsWon },
              players: state.players.map((p) => ({ ...p })),
              ball: { ...state.ball },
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

  const startLocalMatch = useCallback(
    (config: MatchConfig, isTutorial = false) => {
      soundEngine.unlock();
      if (!isTutorial) setLastSoloConfig(config);
      const participants = makeLocalParticipants(profileRef.current, config.mode);
      const engine = new FrontenisMatchEngine(config, participants, {
        onSfx: (ev) => {
          soundEngine.play(ev);
          const kind = typeof ev === 'string' ? ev : ev.kind;
          if (kind === 'hit_smash') {
            gamepadManager.rumble(0.85, 130, vibrationRef.current);
          } else if (kind === 'hit_perfect') {
            gamepadManager.rumble(0.55, 80, vibrationRef.current);
          } else if (kind === 'hit_weak') {
            gamepadManager.rumble(0.18, 40, vibrationRef.current);
          } else if (kind === 'swing_miss') {
            gamepadManager.rumble(0.28, 70, vibrationRef.current);
          } else if (kind === 'hit_rasante' || kind === 'hit_alta' || kind === 'hit_effect') {
            gamepadManager.rumble(kind === 'hit_effect' ? 0.48 : 0.34, 65, vibrationRef.current);
          } else if (kind === 'chapa') {
            gamepadManager.rumble(0.75, 160, vibrationRef.current);
          }
        },
        onPoint: (winner) => {
          soundEngine.play(winner === 'A' ? 'point_win' : 'point_lose');
          gamepadManager.rumble(winner === 'A' ? 0.45 : 0.65, winner === 'A' ? 110 : 180, vibrationRef.current);
        },
        onMatchOver: () => soundEngine.play('match_over'),
      });
      localEngineRef.current = engine;
      prevPhaseRef.current = engine.state.phase;
      lastIntensityRef.current = 'normal';
      soundEngine.randomizeMatchSong(false, 'normal');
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
        setScreen('playing_tutorial');
      } else {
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
          serverOnline={serverOnline}
          pingMs={pingMs}
          musicEnabled={settings.musicEnabled}
          muted={settings.muted}
          gamepadConnected={gamepadInfo.connected}
          gamepadName={gamepadInfo.name}
          onToggleMusic={() => {
            soundEngine.unlock();
            setSettings((s) => ({
              ...s,
              muted: s.muted ? false : s.muted,
              musicEnabled: s.muted ? true : !s.musicEnabled,
            }));
          }}
          onSolo={() => setShowSoloModal(true)}
          onMultiplayer={() => setScreen('lobby')}
          onTutorial={handleStartTutorial}
          onRules={() => setShowRulesModal(true)}
          onSettings={() => setShowSettingsModal(true)}
          onEditProfile={() => setShowProfileModal(true)}
        />
      )}

      {screen === 'lobby' && (
        <LobbyScreen
          profile={profile}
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
          onStartMatch={handleStartOnlineMatch}
          onBack={() => setScreen('menu')}
        />
      )}

      {(screen === 'playing_local' ||
        screen === 'playing_tutorial' ||
        screen === 'playing_online') &&
        matchState && (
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
            onToggleMusic={() => {
              soundEngine.unlock();
              setSettings((s) => ({
                ...s,
                muted: s.muted ? false : s.muted,
                musicEnabled: s.muted ? true : !s.musicEnabled,
              }));
            }}
            onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
            onOpenSettings={() => setShowSettingsModal(true)}
            onExit={handleExitToMenu}
            onQuickShot={(type, side) => inputRef.current?.triggerShot(type, side)}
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
          onSave={handleSaveProfile}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showSoloModal && (
        <SoloSetupModal
          onStart={(cfg) => startLocalMatch(cfg, false)}
          onClose={() => setShowSoloModal(false)}
        />
      )}

      {showRulesModal && <RulesModal onClose={() => setShowRulesModal(false)} />}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          gamepadInfo={gamepadInfo}
          onChange={setSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}
