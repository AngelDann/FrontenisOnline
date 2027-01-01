import {
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Compass,
  Crosshair,
  Eye,
  Gamepad2,
  HelpCircle,
  Infinity as InfinityIcon,
  Keyboard,
  Layers,
  ListMusic,
  Lock,
  Monitor,
  Mouse,
  Move,
  Music,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Trophy,
  Vibrate,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { gamepadManager, type GamepadInfo } from '../game/GamepadManager';
import {
  DEFAULT_CONTROL_BINDINGS,
  getBinding,
  isSameBinding,
  isSamePcAtom,
  type ControlAction,
  type InputBinding,
  type PcInputAtom,
} from '../lib/controls';
import { soundEngine } from '../lib/soundEngine';
import type { GameSettings } from '../lib/storage';
import {
  TOUCH_CONTROL_IDS,
  TOUCH_FORM_FACTOR_LABELS,
  getTouchItemsForForm,
  getTouchLayoutPreset,
  touchScaleToLegacySize,
  type TouchLayoutPresetId,
} from '../lib/touchLayout';
import { ActionGlyph, BindingGlyph, ToggleSwitch } from './InputGlyph';
import { PlayTierPicker } from './PlayTierPicker';
import { useTouchViewport } from './TouchControls';

export type ActiveInputDevice = 'mouse-keyboard' | 'keyboard-only' | 'gamepad' | 'touch';

interface SettingsModalProps {
  settings: GameSettings;
  gamepadInfo: GamepadInfo;
  /** true cuando el navegador reporta pantalla táctil principal (móvil/tablet). */
  isTouchDevice?: boolean;
  /** true cuando los controles táctiles están activos actualmente. */
  touchControlsActive?: boolean;
  /** Esquema efectivo activo (ej. 'gamepad' cuando el mando tiene prioridad automática). */
  effectiveControlScheme?: GameSettings['controlScheme'];
  /** Notifica cuando el usuario selecciona con qué dispositivo jugar. */
  onSelectInputDevice?: (device: ActiveInputDevice) => void;
  /** Restaura la detección automática del dispositivo (mando / táctil / PC). */
  onRestoreAutoDevice?: () => void;
  matchActive?: boolean;
  /** true si la partida actual o el modo seleccionado es Competitivo (bloquea la asistencia de movimiento). */
  positioningAssistLocked?: boolean;
  onChange: (next: GameSettings) => void;
  onChangePlayTier?: (tier: GameSettings['playTier']) => void;
  onOpenTierInfo?: () => void;
  onOpenTouchEditor?: () => void;
  onOpenSoundtrack?: () => void;
  onClose: () => void;
}

type SettingsTab = 'controls' | 'video' | 'audio';

interface RemapItem {
  action: ControlAction;
  label: string;
  icon: typeof Move;
  tone: string;
}

interface RemapGroup {
  id: string;
  title: string;
  items: RemapItem[];
}

const KEYBOARD_REMAP_GROUPS: RemapGroup[] = [
  {
    id: 'shots',
    title: 'Golpes',
    items: [
      { action: 'backhand', label: 'Revés', icon: ArrowDownLeft, tone: 'text-cyan-300' },
      { action: 'forehand', label: 'Derecha', icon: ArrowUpRight, tone: 'text-limefront' },
      { action: 'effect', label: 'Efecto +', icon: Sparkles, tone: 'text-cyan-300' },
    ],
  },
  {
    id: 'movement',
    title: 'Movimiento',
    items: [
      { action: 'moveUp', label: 'Arriba', icon: ArrowUp, tone: 'text-white' },
      { action: 'moveDown', label: 'Abajo', icon: ArrowDown, tone: 'text-white' },
      { action: 'moveLeft', label: 'Izquierda', icon: ArrowLeft, tone: 'text-white' },
      { action: 'moveRight', label: 'Derecha', icon: ArrowRight, tone: 'text-white' },
      { action: 'sprint', label: 'Sprint', icon: Zap, tone: 'text-cyan-300' },
      { action: 'jump', label: 'Saltar / Remate', icon: ArrowUp, tone: 'text-amber-300' },
      { action: 'dive', label: 'Salvar (Plancha)', icon: Shield, tone: 'text-rose-300' },
    ],
  },
  {
    id: 'camera',
    title: 'Cámara y HUD',
    items: [
      { action: 'turnLeft', label: 'Girar izq.', icon: Compass, tone: 'text-slate-300' },
      { action: 'turnRight', label: 'Girar der.', icon: Compass, tone: 'text-slate-300' },
      { action: 'lookBack', label: 'Ver atrás 180°', icon: RotateCcw, tone: 'text-amber-300' },
      { action: 'freelook', label: 'Cámara libre', icon: Crosshair, tone: 'text-slate-300' },
      { action: 'centerCam', label: 'Centrar vista', icon: Crosshair, tone: 'text-slate-300' },
      { action: 'toggleCam', label: 'Cambiar 1P / 3P', icon: Eye, tone: 'text-slate-300' },
      { action: 'scoreboard', label: 'Tabla partido', icon: Layers, tone: 'text-amber-300' },
      { action: 'help', label: 'Mapa controles', icon: HelpCircle, tone: 'text-cyan-300' },
    ],
  },
];

const GAMEPAD_REMAP_GROUPS: RemapGroup[] = [
  {
    id: 'shots',
    title: 'Golpes',
    items: [
      { action: 'backhand', label: 'Revés', icon: ArrowDownLeft, tone: 'text-cyan-300' },
      { action: 'forehand', label: 'Derecha', icon: ArrowUpRight, tone: 'text-limefront' },
      { action: 'effect', label: 'Efecto +', icon: Sparkles, tone: 'text-cyan-300' },
    ],
  },
  {
    id: 'movement',
    title: 'Acciones',
    items: [
      { action: 'sprint', label: 'Sprint', icon: Zap, tone: 'text-cyan-300' },
      { action: 'jump', label: 'Saltar / Remate', icon: ArrowUp, tone: 'text-amber-300' },
      { action: 'dive', label: 'Salvar (Plancha)', icon: Shield, tone: 'text-rose-300' },
    ],
  },
  {
    id: 'camera',
    title: 'Cámara y HUD',
    items: [
      { action: 'lookBack', label: 'Ver atrás 180°', icon: RotateCcw, tone: 'text-amber-300' },
      { action: 'centerCam', label: 'Centrar vista', icon: Crosshair, tone: 'text-slate-300' },
      { action: 'toggleCam', label: 'Cambiar 1P / 3P', icon: Eye, tone: 'text-slate-300' },
      { action: 'scoreboard', label: 'Tabla partido', icon: Layers, tone: 'text-amber-300' },
      { action: 'help', label: 'Mapa controles', icon: HelpCircle, tone: 'text-cyan-300' },
      { action: 'pause', label: 'Pausa / Ajustes', icon: Pause, tone: 'text-slate-300' },
    ],
  },
];

export function SettingsModal({
  settings,
  gamepadInfo,
  isTouchDevice = false,
  touchControlsActive = false,
  effectiveControlScheme,
  onSelectInputDevice,
  onRestoreAutoDevice,
  matchActive = false,
  positioningAssistLocked = false,
  onChange,
  onChangePlayTier,
  onOpenTierInfo,
  onOpenTouchEditor,
  onOpenSoundtrack,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('controls');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const [pendingChordFirst, setPendingChordFirst] = useState<InputBinding | null>(null);
  const [hidError, setHidError] = useState<string | null>(null);
  const { formFactor } = useTouchViewport();

  const activeScheme = effectiveControlScheme ?? settings.controlScheme;
  const activeDevice: ActiveInputDevice = touchControlsActive ? 'touch' : activeScheme;
  const detectedDevice: ActiveInputDevice = gamepadInfo.connected
    ? 'gamepad'
    : isTouchDevice
      ? 'touch'
      : settings.controlScheme;
  const isOverridingDetected =
    (gamepadInfo.connected && activeDevice !== 'gamepad') ||
    (!gamepadInfo.connected && isTouchDevice && activeDevice !== 'touch') ||
    (!gamepadInfo.connected && !isTouchDevice && activeDevice === 'touch');

  const hiddenTouchCount = TOUCH_CONTROL_IDS.filter(
    (id) => getTouchItemsForForm(settings.touchLayout, formFactor)[id]?.hidden,
  ).length;

  const update = (patch: Partial<GameSettings>) => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    onChange({ ...settings, ...patch });
  };

  const handleSelectDevice = (device: ActiveInputDevice) => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    setListeningAction(null);
    setPendingChordFirst(null);
    if (onSelectInputDevice) {
      onSelectInputDevice(device);
      return;
    }
    if (device === 'touch') {
      onChange({ ...settings, touchControlsMode: 'on' });
    } else {
      onChange({
        ...settings,
        controlScheme: device,
        touchControlsMode: isTouchDevice ? 'off' : 'auto',
      });
    }
  };

  const applyNewBinding = useCallback(
    (action: ControlAction, nextBinding: InputBinding) => {
      if (activeDevice === 'touch') return;
      const scheme = activeDevice;
      const currentSchemeBinds = {
        ...DEFAULT_CONTROL_BINDINGS[scheme],
        ...settings.controlBindings[scheme],
      };
      const prevBinding = currentSchemeBinds[action];

      // Si otra acción usa exactamente el mismo botón o la misma combinación, intercambiarlas.
      // Una combinación (ej. △ + □) no reemplaza acciones de un solo botón (ej. □).
      for (const [otherAct, otherBind] of Object.entries(currentSchemeBinds) as Array<
        [ControlAction, InputBinding | null | undefined]
      >) {
        if (otherAct !== action && isSameBinding(otherBind, nextBinding)) {
          currentSchemeBinds[otherAct] = prevBinding ?? null;
          break;
        }
      }
      currentSchemeBinds[action] = nextBinding;

      soundEngine.unlock();
      soundEngine.playUiClick();
      onChange({
        ...settings,
        controlBindings: {
          ...settings.controlBindings,
          [scheme]: currentSchemeBinds,
        },
      });
      setListeningAction(null);
      setPendingChordFirst(null);
    },
    [onChange, settings, activeDevice],
  );

  const handleClearBinding = useCallback(
    (action: ControlAction) => {
      if (activeDevice === 'touch') return;
      const scheme = activeDevice;
      const currentSchemeBinds = {
        ...DEFAULT_CONTROL_BINDINGS[scheme],
        ...settings.controlBindings[scheme],
      };
      currentSchemeBinds[action] = null;

      soundEngine.unlock();
      soundEngine.playUiClick();
      onChange({
        ...settings,
        controlBindings: {
          ...settings.controlBindings,
          [scheme]: currentSchemeBinds,
        },
      });
      setListeningAction(null);
      setPendingChordFirst(null);
    },
    [onChange, settings, activeDevice],
  );

  const handleResetBindings = () => {
    if (activeDevice === 'touch') return;
    const scheme = activeDevice;
    setListeningAction(null);
    setPendingChordFirst(null);
    update({
      controlBindings: {
        ...settings.controlBindings,
        [scheme]: { ...DEFAULT_CONTROL_BINDINGS[scheme] },
      },
    });
  };

  // Captura interactiva de botón simple o combinación (ej. △ + □, Shift + C, Shift + Clic)
  useEffect(() => {
    if (!listeningAction || activeDevice === 'touch') {
      setPendingChordFirst(null);
      return;
    }
    const scheme = activeDevice;
    let committed = false;
    let firstPcAtom: PcInputAtom | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningAction(null);
        setPendingChordFirst(null);
        return;
      }
      if (scheme === 'gamepad' || e.repeat || committed) return;
      const atom: PcInputAtom = { kind: 'key', code: e.code };
      if (!firstPcAtom) {
        firstPcAtom = atom;
        setPendingChordFirst(atom);
      } else if (!isSamePcAtom(firstPcAtom, atom)) {
        committed = true;
        applyNewBinding(listeningAction, {
          kind: 'combo',
          first: firstPcAtom,
          second: atom,
        });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (scheme === 'gamepad' || committed) return;
      if (firstPcAtom?.kind === 'key' && firstPcAtom.code === e.code) {
        e.preventDefault();
        e.stopPropagation();
        committed = true;
        applyNewBinding(listeningAction, firstPcAtom);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-cancel-rebind="true"]')) {
        return;
      }
      if (scheme !== 'mouse-keyboard' || committed) return;
      e.preventDefault();
      e.stopPropagation();
      const atom: PcInputAtom = { kind: 'mouse', button: e.button };
      if (!firstPcAtom) {
        firstPcAtom = atom;
        setPendingChordFirst(atom);
      } else if (!isSamePcAtom(firstPcAtom, atom)) {
        committed = true;
        applyNewBinding(listeningAction, {
          kind: 'combo',
          first: firstPcAtom,
          second: atom,
        });
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (scheme !== 'mouse-keyboard' || committed) return;
      if (firstPcAtom?.kind === 'mouse' && firstPcAtom.button === e.button) {
        e.preventDefault();
        e.stopPropagation();
        committed = true;
        applyNewBinding(listeningAction, firstPcAtom);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (scheme === 'mouse-keyboard') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('contextmenu', onContextMenu, true);

    let rafId = 0;
    if (scheme === 'gamepad') {
      const baselinePressed = new Set<number>();
      const padsInit = navigator.getGamepads?.() ?? [];
      for (const p of padsInit) {
        if (!p || !p.connected) continue;
        p.buttons.forEach((b, idx) => {
          if (b && (b.pressed || b.value > 0.45)) baselinePressed.add(idx);
        });
      }

      let firstPadBtn: number | null = null;

      const pollLoop = () => {
        if (committed) return;
        const pads = navigator.getGamepads?.() ?? [];
        const currentDown = new Set<number>();
        for (const p of pads) {
          if (!p || !p.connected) continue;
          for (let i = 0; i < p.buttons.length; i++) {
            const b = p.buttons[i];
            if (b && (b.pressed || b.value > 0.5)) {
              currentDown.add(i);
            }
          }
        }

        // Liberar del baseline los botones que ya se soltaron
        for (const baseIdx of Array.from(baselinePressed)) {
          if (!currentDown.has(baseIdx)) {
            baselinePressed.delete(baseIdx);
          }
        }

        const freshDown = Array.from(currentDown).filter((idx) => !baselinePressed.has(idx));

        if (firstPadBtn === null) {
          if (freshDown.length >= 2) {
            committed = true;
            gamepadManager.syncButtons(280);
            applyNewBinding(listeningAction, {
              kind: 'padCombo',
              mod: freshDown[0],
              index: freshDown[1],
            });
            return;
          }
          if (freshDown.length === 1) {
            firstPadBtn = freshDown[0];
            setPendingChordFirst({ kind: 'padButton', index: firstPadBtn });
          }
        } else {
          const secondBtn = freshDown.find((idx) => idx !== firstPadBtn);
          if (secondBtn !== undefined) {
            committed = true;
            gamepadManager.syncButtons(280);
            applyNewBinding(listeningAction, {
              kind: 'padCombo',
              mod: firstPadBtn,
              index: secondBtn,
            });
            return;
          }
          if (!currentDown.has(firstPadBtn)) {
            committed = true;
            gamepadManager.syncButtons(220);
            applyNewBinding(listeningAction, { kind: 'padButton', index: firstPadBtn });
            return;
          }
        }

        rafId = requestAnimationFrame(pollLoop);
      };
      rafId = requestAnimationFrame(pollLoop);
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [listeningAction, activeDevice, applyNewBinding]);

  const handleTestSfx = () => {
    soundEngine.unlock();
    soundEngine.play({
      kind: 'hit_weak',
      intensity: 0.2,
      power: 0.16,
      shotType: 'rasante',
      x: 4.5,
      y: 1.0,
      z: 16,
    });
    window.setTimeout(() => {
      soundEngine.play({
        kind: 'jump_smash',
        intensity: 0.96,
        power: 1.0,
        shotType: 'rasante',
        quality: 'remate',
        swingSide: 'forehand',
        x: 5.5,
        y: 2.3,
        z: 17,
      });
    }, 360);
    window.setTimeout(() => {
      soundEngine.play({
        kind: 'wall_frontis',
        intensity: 0.92,
        speedKmh: 175,
        x: 4.0,
        y: 2.2,
        z: 0,
      });
    }, 580);
  };

  const deviceOptions: Array<{
    id: ActiveInputDevice;
    label: string;
    icon: typeof Mouse;
    accent: string;
    detected: boolean;
  }> = [
    {
      id: 'mouse-keyboard',
      label: 'Mouse',
      icon: Mouse,
      accent: 'text-limefront',
      detected: detectedDevice === 'mouse-keyboard',
    },
    {
      id: 'keyboard-only',
      label: 'Teclado',
      icon: Keyboard,
      accent: 'text-cyan-300',
      detected: detectedDevice === 'keyboard-only',
    },
    {
      id: 'gamepad',
      label: 'Mando',
      icon: Gamepad2,
      accent: 'text-emerald-300',
      detected: gamepadInfo.connected,
    },
    {
      id: 'touch',
      label: 'Táctil',
      icon: Smartphone,
      accent: 'text-amber-300',
      detected: isTouchDevice,
    },
  ];

  const remapGroups =
    activeDevice === 'gamepad' ? GAMEPAD_REMAP_GROUPS : KEYBOARD_REMAP_GROUPS;

  const activeDeviceLabel =
    activeDevice === 'touch'
      ? 'Táctil'
      : activeDevice === 'gamepad'
        ? 'Mando'
        : activeDevice === 'keyboard-only'
          ? 'Teclado'
          : 'Mouse + Teclado';

  const detectedSummary = gamepadInfo.connected
    ? gamepadInfo.name ?? 'Mando conectado'
    : isTouchDevice
      ? `Táctil · ${TOUCH_FORM_FACTOR_LABELS[formFactor]}`
      : 'PC';

  return (
    <div
      data-gamepad-nav-paused={listeningAction ? 'true' : undefined}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight">
            Ajustes
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center transition"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pestañas icónicas */}
        <div
          role="tablist"
          aria-label="Secciones de ajustes"
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-950/75 border border-white/10 mb-3.5"
        >
          {(
            [
              { id: 'controls', label: 'Controles', icon: Gamepad2 },
              { id: 'video', label: 'Video', icon: Monitor },
              { id: 'audio', label: 'Audio', icon: Volume2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                soundEngine.playUiClick();
                setListeningAction(null);
                setPendingChordFirst(null);
                setTab(id);
              }}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === id
                  ? 'bg-limefront text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Contenido de pestaña */}
        <div className="overflow-y-auto scroll-thin space-y-3.5 pr-0.5">
          {tab === 'controls' && (
            <>
              {/* SECCIÓN 1: GENERALES */}
              <section className="rounded-xl bg-slate-900/65 border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    <Sliders className="w-3 h-3 text-limefront" />
                    <span>Generales</span>
                  </span>
                  {settings.playTier === 'competitive' && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[9px] font-extrabold uppercase">
                      Solo cosmético
                    </span>
                  )}
                </div>

                {/* Modo Casual vs Competitivo */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    <span>Modo de juego</span>
                  </div>
                  <PlayTierPicker
                    value={settings.playTier}
                    onChange={(tier) => {
                      if (onChangePlayTier) onChangePlayTier(tier);
                      else update({ playTier: tier });
                    }}
                    onOpenInfo={onOpenTierInfo}
                    readOnly={matchActive}
                  />
                  {matchActive && (
                    <p className="text-[10px] text-slate-400 leading-snug">
                      No cambia durante una partida en curso.
                    </p>
                  )}
                </div>

                {/* Aviso competitivo */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-slate-300">
                  <span>Aviso al activar Competitivo</span>
                  <ToggleSwitch
                    checked={!settings.hideCompetitiveInfo}
                    onChange={(show) => update({ hideCompetitiveInfo: !show })}
                    ariaLabel="Mostrar aviso al activar modo Competitivo"
                  />
                </div>

                {/* Antena de ayuda */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-2 min-w-0">
                    {positioningAssistLocked ? (
                      <Lock className="w-4 h-4 shrink-0 text-amber-300" />
                    ) : (
                      <Radio className="w-4 h-4 shrink-0 text-amber-300" />
                    )}
                    <div className="flex flex-col leading-tight min-w-0">
                      <span className="text-xs font-bold text-white truncate">
                        Antena de ayuda
                      </span>
                      <span className="text-[10px] text-slate-400 truncate">
                        {positioningAssistLocked
                          ? 'Bloqueado en Competitivo'
                          : 'Posición automática suave'}
                      </span>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={positioningAssistLocked ? false : settings.positioningAssist}
                    disabled={positioningAssistLocked}
                    accent={positioningAssistLocked ? 'amber' : 'lime'}
                    ariaLabel={
                      positioningAssistLocked
                        ? 'Antena de ayuda bloqueada en Competitivo'
                        : 'Antena de ayuda'
                    }
                    onChange={(v) => update({ positioningAssist: v })}
                  />
                </div>
              </section>

              {/* SECCIÓN 2: DISPOSITIVO DE JUEGO */}
              <section className="rounded-xl bg-slate-900/65 border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Dispositivo
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300 truncate max-w-[175px]">
                      {detectedSummary}
                    </span>
                    {isOverridingDetected && onRestoreAutoDevice && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          setListeningAction(null);
                          setPendingChordFirst(null);
                          onRestoreAutoDevice();
                        }}
                        className="px-2 py-0.5 rounded-md bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-[10px] font-extrabold text-cyan-200 transition shrink-0"
                        title="Volver al dispositivo detectado automáticamente"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {deviceOptions.map(({ id, label, icon: Icon, accent, detected }) => {
                    const selected = activeDevice === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectDevice(id)}
                        className={`relative py-2.5 px-1.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                          selected
                            ? 'border-limefront bg-limefront/15 text-white shadow-sm'
                            : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${accent}`} />
                        <span className="text-[11px] font-bold leading-none">{label}</span>
                        {(id === 'gamepad' || id === 'touch') && detected && (
                          <span
                            className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                              id === 'gamepad'
                                ? 'bg-emerald-400 animate-pulse'
                                : 'bg-cyan-400'
                            }`}
                            title={id === 'gamepad' ? gamepadInfo.name ?? 'Conectado' : 'Detectado'}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* SECCIÓN 3: SOLO CONTROLES DEL DISPOSITIVO SELECCIONADO / RECONOCIDO */}
              {activeDevice === 'touch' ? (
                <section className="rounded-xl bg-slate-900/65 border border-white/10 p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Smartphone className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="text-xs font-bold text-white">Controles Táctiles</span>
                      <span className="px-1.5 py-0.5 rounded bg-cyan-400/15 border border-cyan-400/35 text-cyan-200 text-[9px] font-extrabold uppercase leading-none">
                        {TOUCH_FORM_FACTOR_LABELS[formFactor]}
                      </span>
                      {hiddenTouchCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/35 text-amber-200 text-[9px] font-extrabold uppercase leading-none">
                          {hiddenTouchCount} ocultos
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'on', label: 'Sí' },
                          { id: 'off', label: 'No' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update({ touchControlsMode: opt.id })}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold transition ${
                            settings.touchControlsMode === opt.id
                              ? 'bg-limefront text-slate-950'
                              : 'bg-white/5 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sliders */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                        <span className="font-semibold">Tamaño</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {Math.round(settings.touchLayout.globalScale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.7}
                        max={1.4}
                        step={0.05}
                        value={settings.touchLayout.globalScale}
                        onChange={(e) => {
                          const globalScale = Number(e.target.value);
                          onChange({
                            ...settings,
                            touchControlsSize: touchScaleToLegacySize(globalScale),
                            touchLayout: { ...settings.touchLayout, globalScale },
                          });
                        }}
                        className="w-full accent-cyan-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                        <span className="font-semibold">Opacidad</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {Math.round(settings.touchLayout.globalOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1.0}
                        step={0.02}
                        value={settings.touchLayout.globalOpacity}
                        onChange={(e) =>
                          onChange({
                            ...settings,
                            touchLayout: {
                              ...settings.touchLayout,
                              globalOpacity: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-[#d9ff3f]"
                      />
                    </div>
                  </div>

                  {/* Comportamiento táctil */}
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">Joystick</span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'dynamic' as const, label: 'Dinámico' },
                            { id: 'fixed' as const, label: 'Fijo' },
                          ]
                        ).map((opt) => {
                          const active = settings.touchJoystickMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => update({ touchJoystickMode: opt.id })}
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${
                                active
                                  ? 'bg-limefront text-slate-950 border-limefront'
                                  : 'bg-white/5 hover:bg-white/15 border-white/10 text-slate-200 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">Sprint</span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'joystick' as const, label: 'Joystick' },
                            { id: 'button' as const, label: 'Botón' },
                          ]
                        ).map((opt) => {
                          const active = settings.touchSprintMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => update({ touchSprintMode: opt.id })}
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${
                                active
                                  ? 'bg-limefront text-slate-950 border-limefront'
                                  : 'bg-white/5 hover:bg-white/15 border-white/10 text-slate-200 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">Distribución</span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'default', label: 'Diestro' },
                            { id: 'lefty', label: 'Zurdo' },
                            { id: 'compact', label: 'Compacto' },
                          ] as Array<{ id: TouchLayoutPresetId; label: string }>
                        ).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              const nextLayout = getTouchLayoutPreset(preset.id);
                              update({
                                touchControlsSize: touchScaleToLegacySize(nextLayout.globalScale),
                                touchLayout: nextLayout,
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-bold text-slate-200 hover:text-white transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Editor táctil */}
                  {onOpenTouchEditor && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        onOpenTouchEditor();
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-limefront/15 hover:bg-limefront/25 border border-limefront/45 text-limefront text-xs font-extrabold flex items-center justify-center gap-2 transition"
                    >
                      <Move className="w-3.5 h-3.5" />
                      <span>Editar controles táctiles</span>
                    </button>
                  )}
                </section>
              ) : (
                <>
                  {/* Ajustes específicos del dispositivo activo */}
                  <section className="rounded-xl bg-slate-900/65 border border-white/10 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Ajustes · {activeDeviceLabel}
                      </span>
                      {activeDevice === 'gamepad' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                            gamepadInfo.connected
                              ? 'bg-emerald-400/15 text-emerald-200 border border-emerald-400/35'
                              : 'bg-white/5 text-slate-400 border border-white/10'
                          }`}
                        >
                          {gamepadInfo.connected
                            ? gamepadInfo.name ?? 'Conectado'
                            : 'Sin conectar'}
                        </span>
                      )}
                    </div>

                    {activeDevice === 'mouse-keyboard' && (
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                          <span className="font-semibold">Sensibilidad</span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {settings.mouseSensitivity.toFixed(1)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={1.6}
                          step={0.1}
                          value={settings.mouseSensitivity}
                          onChange={(e) =>
                            onChange({ ...settings, mouseSensitivity: Number(e.target.value) })
                          }
                          className="w-full accent-[#d9ff3f]"
                        />
                      </div>
                    )}

                    {activeDevice === 'gamepad' && (
                      <>
                        <div>
                          <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                            <span className="font-semibold">Zona muerta</span>
                            <span className="font-mono font-bold text-white tabular-nums">
                              {Math.round(settings.gamepadDeadzone * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={0.4}
                            step={0.01}
                            value={settings.gamepadDeadzone}
                            onChange={(e) =>
                              onChange({ ...settings, gamepadDeadzone: Number(e.target.value) })
                            }
                            className="w-full accent-[#d9ff3f]"
                          />
                        </div>

                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Vibrate className="w-4 h-4 text-emerald-300 shrink-0" />
                              <span className="text-xs font-semibold text-white">Vibración</span>
                              {gamepadInfo.connected && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase truncate ${
                                    gamepadInfo.vibrationSupport === 'none'
                                      ? 'bg-amber-400/15 text-amber-200 border border-amber-400/35'
                                      : 'bg-emerald-400/15 text-emerald-200 border border-emerald-400/35'
                                  }`}
                                  title={gamepadInfo.name ?? undefined}
                                >
                                  {gamepadInfo.family === 'playstation'
                                    ? 'PS'
                                    : gamepadInfo.family === 'nintendo'
                                      ? 'Switch'
                                      : gamepadInfo.family === 'xbox'
                                        ? 'Xbox'
                                        : 'Genérico'}
                                  {gamepadInfo.vibrationSupport === 'webhid-ps'
                                    ? ' · HID'
                                    : gamepadInfo.vibrationSupport === 'none'
                                      ? ' · Sin vib.'
                                      : ''}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {gamepadInfo.connected && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    gamepadManager.rumblePattern(
                                      [
                                        { delayMs: 0, strong: 0.4, weak: 0.65, durationMs: 85 },
                                        { delayMs: 115, strong: 0.8, weak: 0.9, durationMs: 140 },
                                      ],
                                      { force: true, priority: 1 },
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition"
                                  title="Probar vibración"
                                  aria-label="Probar vibración"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                </button>
                              )}
                              <ToggleSwitch
                                checked={settings.gamepadVibration}
                                onChange={(v) => update({ gamepadVibration: v })}
                                ariaLabel="Vibración"
                              />
                            </div>
                          </div>

                          {gamepadInfo.connected &&
                            gamepadInfo.vibrationSupport !== 'webhid-ps' &&
                            gamepadManager.isWebHidSupported() &&
                            (gamepadInfo.family === 'playstation' ||
                              (gamepadInfo.family === 'generic' &&
                                gamepadInfo.vibrationSupport === 'none')) && (
                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                                <span className="text-[10px] text-amber-200/90 leading-tight">
                                  {hidError ??
                                    (gamepadInfo.vibrationSupport === 'none'
                                      ? 'Sin vibración directa (USB/BT)'
                                      : '¿No vibra tu DualSense/DS4?')}
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setHidError(null);
                                    const res = await gamepadManager.requestPlayStationHid();
                                    if (!res.ok && res.error) {
                                      setHidError(res.error);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-400/50 text-[10px] font-extrabold text-cyan-200 shrink-0 transition"
                                >
                                  Activar PS
                                </button>
                              </div>
                            )}

                          {gamepadInfo.connected &&
                            gamepadInfo.vibrationSupport === 'none' &&
                            !gamepadManager.isWebHidSupported() && (
                              <p className="text-[10px] text-amber-200/80 pt-1 border-t border-white/10">
                                Usa Chrome/Edge o conecta el mando por USB.
                              </p>
                            )}
                        </div>
                      </>
                    )}

                    {/* Toggle pista rápida [H] / botón mapa */}
                    <div
                      className={`flex items-center justify-between gap-2 ${
                        activeDevice !== 'keyboard-only' ? 'pt-2 border-t border-white/10' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <HelpCircle className="w-4 h-4 text-cyan-300" />
                        <span>Atajo controles</span>
                        <ActionGlyph
                          action="help"
                          scheme={activeDevice}
                          bindings={settings.controlBindings}
                          size="xs"
                        />
                      </span>
                      <ToggleSwitch
                        checked={settings.showControlsHint}
                        onChange={(v) => update({ showControlsHint: v })}
                        accent="cyan"
                        ariaLabel="Mostrar atajo de controles"
                      />
                    </div>
                  </section>

                  {/* Asignación de botones (seccionada + soporte de combinaciones) */}
                  <section className="rounded-xl bg-slate-900/65 border border-white/10 p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                          Asignaciones · {activeDeviceLabel}
                        </div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            listeningAction ? 'text-limefront' : 'text-slate-400'
                          }`}
                        >
                          {listeningAction
                            ? pendingChordFirst
                              ? 'Suelta para asignar o pulsa otro para combinar'
                              : activeDevice === 'gamepad'
                                ? 'Pulsa 1 botón o 2 a la vez (ej. △ + □)'
                                : activeDevice === 'mouse-keyboard'
                                  ? 'Pulsa tecla/clic o mantén + otro para combinar'
                                  : 'Pulsa tecla o mantén + otra para combinar'
                            : 'Toca para cambiar · mantén + otro para combinar'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {listeningAction ? (
                          <>
                            <button
                              type="button"
                              data-cancel-rebind="true"
                              onClick={() => handleClearBinding(listeningAction)}
                              className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 transition"
                              title="Dejar este control sin asignar"
                            >
                              Sin asignar
                            </button>
                            <button
                              type="button"
                              data-cancel-rebind="true"
                              onClick={() => {
                                setListeningAction(null);
                                setPendingChordFirst(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30 transition"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={handleResetBindings}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-300 hover:text-white transition"
                            title="Restablecer controles por defecto"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restablecer</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      {remapGroups.map((group) => (
                        <div key={group.id} className="space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                            {group.title}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {group.items.map(({ action, label, icon: Icon, tone }) => {
                              const isListening = listeningAction === action;
                              const binding = getBinding(
                                settings.controlBindings,
                                activeDevice,
                                action,
                              );
                              return (
                                <button
                                  key={action}
                                  type="button"
                                  onClick={() => {
                                    soundEngine.playUiClick();
                                    setPendingChordFirst(null);
                                    setListeningAction(isListening ? null : action);
                                  }}
                                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition ${
                                    isListening
                                      ? 'border-limefront bg-limefront/20 ring-1 ring-limefront/60'
                                      : binding
                                        ? 'bg-slate-950/65 border-white/10 hover:border-white/30 hover:bg-slate-800/75'
                                        : 'bg-slate-950/40 border-dashed border-white/15 opacity-75 hover:opacity-100 hover:border-white/30'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Icon className={`w-3.5 h-3.5 shrink-0 ${tone}`} />
                                    <span className="text-[11px] font-semibold text-slate-200 truncate">
                                      {label}
                                    </span>
                                  </div>
                                  {isListening ? (
                                    pendingChordFirst ? (
                                      <span className="inline-flex items-center gap-1 shrink-0">
                                        <BindingGlyph
                                          binding={pendingChordFirst}
                                          accent="cyan"
                                          size="xs"
                                        />
                                        <span className="text-[10px] font-extrabold text-limefront animate-pulse">
                                          + ?
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-extrabold text-limefront animate-pulse shrink-0">
                                        Pulsa...
                                      </span>
                                    )
                                  ) : binding ? (
                                    <span className="shrink-0">
                                      <BindingGlyph binding={binding} size="xs" />
                                    </span>
                                  ) : (
                                    <span
                                      className="inline-flex items-center justify-center h-5 px-1.5 rounded border border-dashed border-white/20 text-[10px] font-mono font-bold text-slate-500 shrink-0"
                                      title="Sin asignar"
                                    >
                                      —
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {tab === 'video' && (
            <>
              {/* Cámara */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Cámara
                  </span>
                  <ActionGlyph
                    action="toggleCam"
                    scheme={activeScheme}
                    bindings={settings.controlBindings}
                    touchMode={activeDevice === 'touch'}
                    size="xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => update({ cameraMode: 'third-person' })}
                    className={`py-3.5 px-3 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                      settings.cameraMode === 'third-person'
                        ? 'border-limefront bg-limefront/15 text-white'
                        : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Video className="w-5 h-5 text-limefront" />
                    <span className="font-display font-bold text-sm">3.ª Persona</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => update({ cameraMode: 'first-person' })}
                    className={`py-3.5 px-3 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                      settings.cameraMode === 'first-person'
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Eye className="w-5 h-5 text-cyan-300" />
                    <span className="font-display font-bold text-sm">1.ª Persona</span>
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/60 border border-white/10">
                  <span className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Crosshair className="w-4 h-4 text-cyan-300" />
                    Cámara libre
                    <ActionGlyph
                      action="freelook"
                      scheme={activeScheme}
                      bindings={settings.controlBindings}
                      touchMode={activeDevice === 'touch'}
                      size="xs"
                    />
                  </span>
                  <ToggleSwitch
                    checked={settings.freeLookEnabled}
                    onChange={(v) => update({ freeLookEnabled: v })}
                    ariaLabel="Cámara libre"
                  />
                </div>
              </div>

              {/* Calidad gráfica sin jerga interna */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Gráficos
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1.5">
                  {(
                    [
                      { id: 'ultra', label: 'Ultra', stars: 3, isPerf: false },
                      { id: 'high', label: 'Alto', stars: 2, isPerf: false },
                      { id: 'medium', label: 'Fluido', stars: 1, isPerf: false },
                      { id: 'performance', label: 'Rendimiento', stars: 0, isPerf: true },
                    ] as const
                  ).map((opt) => {
                    const active = settings.graphicsQuality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => update({ graphicsQuality: opt.id })}
                        className={`py-3 px-2 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                          active
                            ? opt.isPerf
                              ? 'border-limefront bg-limefront/15 text-white'
                              : 'border-amber-300 bg-amber-400/15 text-white'
                            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {opt.isPerf ? (
                          <Zap className="w-3.5 h-3.5 text-limefront" />
                        ) : (
                          <div className="flex items-center gap-0.5 text-amber-300">
                            {Array.from({ length: opt.stars }).map((_, i) => (
                              <Sparkles key={i} className="w-3.5 h-3.5" />
                            ))}
                          </div>
                        )}
                        <span className="font-bold text-xs leading-none">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Límite de FPS para ahorrar recursos */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Límite FPS
                </span>
                <div className="grid grid-cols-3 gap-2 mt-1.5">
                  {(
                    [
                      { id: 30, label: 'FPS' },
                      { id: 60, label: 'FPS' },
                      { id: 'unlimited', label: 'Ilimitado' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={String(opt.id)}
                      type="button"
                      onClick={() => update({ fpsLimit: opt.id })}
                      aria-pressed={settings.fpsLimit === opt.id}
                      className={`py-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
                        settings.fpsLimit === opt.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {opt.id === 'unlimited' ? (
                        <InfinityIcon className="w-4 h-4 text-cyan-300" />
                      ) : (
                        <span className="font-display font-extrabold text-base leading-none text-cyan-300 tabular-nums">
                          {opt.id}
                        </span>
                      )}
                      <span className="font-bold text-xs leading-none">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Transiciones de pantalla estilo broadcast */}
              <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-900/60 border border-white/10">
                <span className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Layers className="w-4 h-4 text-limefront" />
                  Transiciones de pantalla
                </span>
                <ToggleSwitch
                  checked={settings.screenTransitions}
                  onChange={(v) => update({ screenTransitions: v })}
                  ariaLabel="Transiciones de pantalla"
                />
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="space-y-3">
              {/* Silenciar todo */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-white/10">
                <span className="flex items-center gap-2 text-xs font-bold text-white">
                  {settings.muted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-limefront" />
                  )}
                  Silenciar todo
                </span>
                <ToggleSwitch
                  checked={settings.muted}
                  onChange={(v) => update({ muted: v })}
                  accent="rose"
                  ariaLabel="Silenciar todo"
                />
              </div>

              {/* Música */}
              <div className="rounded-xl bg-slate-900/60 border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-bold text-white">
                    <Music className="w-4 h-4 text-limefront" />
                    Música
                  </span>
                  <ToggleSwitch
                    checked={settings.musicEnabled}
                    onChange={(v) => update({ musicEnabled: v })}
                    ariaLabel="Música"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.musicVolume}
                    disabled={!settings.musicEnabled || settings.muted}
                    onChange={(e) =>
                      onChange({ ...settings, musicVolume: Number(e.target.value) })
                    }
                    className="flex-1 accent-[#d9ff3f] disabled:opacity-40"
                  />
                  <span className="w-9 text-right font-mono text-xs font-bold text-slate-200 tabular-nums">
                    {Math.round(settings.musicVolume * 100)}%
                  </span>
                </div>
              </div>

              {/* Efectos SFX */}
              <div className="rounded-xl bg-slate-900/60 border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-bold text-white">
                    <Volume2 className="w-4 h-4 text-cyan-300" />
                    Efectos
                  </span>
                  <button
                    type="button"
                    onClick={handleTestSfx}
                    disabled={settings.muted}
                    className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 text-[11px] font-bold text-slate-100 flex items-center gap-1 transition"
                    title="Probar sonido"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Test
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    disabled={settings.muted}
                    onChange={(e) =>
                      onChange({ ...settings, sfxVolume: Number(e.target.value) })
                    }
                    className="flex-1 accent-cyan-400 disabled:opacity-40"
                  />
                  <span className="w-9 text-right font-mono text-xs font-bold text-slate-200 tabular-nums">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
              </div>

              {onOpenSoundtrack && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onOpenSoundtrack();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-2 transition"
                >
                  <ListMusic className="w-4 h-4 text-limefront" />
                  Banda sonora y créditos
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
