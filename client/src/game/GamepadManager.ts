import { clamp, type ShotType, type SwingSide } from '@frontenis/shared';
import {
  DEFAULT_CONTROL_BINDINGS,
  type ControlAction,
  type GamepadFamily,
  type InputBinding,
  type SchemeBindings,
} from '../lib/controls';
import { playStationHid } from './PlayStationHid';

export type { GamepadFamily };

export type GamepadVibrationSupport =
  | 'dual-rumble'
  | 'trigger-rumble'
  | 'haptic-pulse'
  | 'webhid-ps'
  | 'none';

export interface GamepadInfo {
  connected: boolean;
  name: string | null;
  family: GamepadFamily;
  vibrationSupport: GamepadVibrationSupport;
}

export interface GamepadPollResult {
  connected: boolean;
  active: boolean; // true cuando el jugador está moviendo sticks o pulsando botones este frame
  moveX: number;
  moveZ: number;
  aimX: number;
  aimY: number;
  rawRightX: number;
  rawRightY: number;
  hasRightStickAim: boolean;
  sprintHeld: boolean;
  jumpPressed: boolean;
  divePressed: boolean;
  effectHeld: boolean;
  shotRequest: ShotType | null;
  swingSide?: SwingSide;
  shotHeld: boolean;
  shotHeldSide: SwingSide | null;
  shotHeldType: ShotType | null;
  shotJustReleased: boolean;
  releasedSide: SwingSide | null;
  releasedType: ShotType | null;
  lookBackHeld: boolean;
  centerCameraPressed: boolean;
  toggleCameraPressed: boolean;
  toggleSettingsPressed: boolean;
  toggleHelpPressed: boolean;
}

type StatusListener = (info: GamepadInfo) => void;

const TRIGGER_PRESS_THRESHOLD = 0.35;
const TRIGGER_RELEASE_THRESHOLD = 0.18;

function applyRadialDeadzone(val: number, deadzone: number): number {
  const abs = Math.abs(val);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(val) * clamp(scaled, 0, 1);
}

interface HapticActuatorLike {
  pulse?: (value: number, duration: number) => Promise<boolean> | boolean;
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude?: number;
      strongMagnitude?: number;
      leftTrigger?: number;
      rightTrigger?: number;
    },
  ) => Promise<unknown>;
  effects?: string[];
}

type ExtendedGamepad = Gamepad & {
  vibrationActuator?: HapticActuatorLike | null;
  hapticActuators?: ReadonlyArray<HapticActuatorLike>;
};

export function detectGamepadFamily(rawId: string): GamepadFamily {
  const id = rawId.toLowerCase();
  if (
    id.includes('054c') ||
    id.includes('dualsense') ||
    id.includes('dualshock') ||
    id.includes('playstation') ||
    id.includes('ps5') ||
    id.includes('ps4') ||
    id.includes('ps3') ||
    id.includes('sony') ||
    id.includes('wireless controller')
  ) {
    return 'playstation';
  }
  if (
    id.includes('057e') ||
    id.includes('nintendo') ||
    id.includes('switch') ||
    id.includes('joy-con') ||
    id.includes('joycon') ||
    id.includes('pro controller')
  ) {
    return 'nintendo';
  }
  if (
    id.includes('045e') ||
    id.includes('xbox') ||
    id.includes('xinput') ||
    id.includes('microsoft')
  ) {
    return 'xbox';
  }
  return 'generic';
}

function cleanPadName(raw: string, family?: GamepadFamily): string {
  const id = raw.toLowerCase();
  const detected = family ?? detectGamepadFamily(raw);
  if (id.includes('0df2') || id.includes('dualsense edge')) return 'DualSense Edge (PS5)';
  if (id.includes('0ce6') || id.includes('dualsense')) return 'DualSense (PS5)';
  if (id.includes('05c4') || id.includes('09cc') || id.includes('dualshock')) {
    return 'DualShock 4 (PS4)';
  }
  if (id.includes('2009') || id.includes('pro controller')) return 'Switch Pro';
  if (id.includes('2006') || id.includes('2007') || id.includes('joy-con') || id.includes('joycon')) {
    return 'Joy-Con';
  }
  if (detected === 'xbox' && (id.includes('series') || id.includes('0b12') || id.includes('0b13'))) {
    return 'Xbox Series';
  }
  if (detected === 'xbox' && (id.includes('one') || id.includes('02dd') || id.includes('02ea'))) {
    return 'Xbox One';
  }
  const trimmed = raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    return detected === 'playstation'
      ? 'PlayStation'
      : detected === 'nintendo'
        ? 'Nintendo'
        : detected === 'xbox'
          ? 'Xbox'
          : 'Mando estándar';
  }
  return trimmed.length > 26 ? `${trimmed.slice(0, 25)}…` : trimmed;
}

function detectVibrationSupport(pad: Gamepad | null): GamepadVibrationSupport {
  // Si el usuario activó WebHID directo para DualSense/DS4, priorizarlo
  if (playStationHid.isConnected()) return 'webhid-ps';
  if (pad) {
    const ext = pad as ExtendedGamepad;
    const act = ext.vibrationActuator;
    if (act && typeof act.playEffect === 'function') {
      const effects = Array.isArray(act.effects) ? act.effects : null;
      if (!effects || effects.includes('dual-rumble')) return 'dual-rumble';
      if (effects.includes('trigger-rumble')) return 'trigger-rumble';
    }
    const haptics = ext.hapticActuators;
    if (haptics && haptics.length > 0 && typeof haptics[0]?.pulse === 'function') {
      return 'haptic-pulse';
    }
  }
  return 'none';
}

function padHasLiveInput(pad: Gamepad): boolean {
  if (pad.buttons.some((b) => Boolean(b && (b.pressed || b.value > 0.3)))) return true;
  if (pad.axes.some((a) => Math.abs(a) > 0.28)) return true;
  return false;
}

/**
 * Gestor plug-and-play para mandos PC (Xbox, PlayStation DualSense/DualShock, Switch Pro, XInput)
 * usando HTML5 Gamepad API (mapeo estándar W3C).
 * Mapeo ergonómico por defecto (agarre estándar sin soltar sticks):
 * - LS: Mover · RS: Apuntar mira (fijada en frontis / cámara libre 1P)
 * - RT/R2 (7): Derecha (forehand) · LT/L2 (6): Revés (backhand)
 * - LB/L1 (4): Sprint (mantener con índice izq mientras mueves LS)
 * - RB/R1 (5): Efecto + (mantener con índice der sin soltar RS)
 * - A/✕ (0): Saltar / Remate aéreo · B/○ (1): Lanzarse / Salvar (Plancha)
 * - X/□ (2): Ver atrás 180° (sin soltar LS) · Y/△ (3): Libre para asignar o combinar
 * - R3 (11): Centrar mira / vista · View/Select (8): Tabla del partido
 * - Menu/Start (9): Pausa / Ajustes · D↑ (12): 1P/3P · D→ (15): Mapa controles
 */
export class GamepadManager {
  private prevButtons = new Map<number, boolean[]>();
  private prevLtHeld = new Map<number, boolean>();
  private prevRtHeld = new Map<number, boolean>();
  private listeners = new Set<StatusListener>();
  private lastInfo: GamepadInfo = {
    connected: false,
    name: null,
    family: 'generic',
    vibrationSupport: 'none',
  };
  private listening = false;
  private activePadIndex: number | null = null;
  private vibrationEnabled = true;
  private lastRumbleAt = 0;
  private activeRumbleUntil = 0;
  private activeRumblePriority = 0;
  private patternTimers: number[] = [];

  private onConnectedBound = (e: GamepadEvent) => {
    if (e.gamepad && e.gamepad.connected) {
      this.activePadIndex = e.gamepad.index;
      const cur = e.gamepad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.25)));
      this.prevButtons.set(e.gamepad.index, cur);
    }
    this.refreshInfo(e.gamepad);
  };
  private onDisconnectedBound = (e: GamepadEvent) => {
    if (e.gamepad) {
      this.prevButtons.delete(e.gamepad.index);
      this.prevLtHeld.delete(e.gamepad.index);
      this.prevRtHeld.delete(e.gamepad.index);
      if (this.activePadIndex === e.gamepad.index) {
        this.activePadIndex = null;
      }
    }
    this.refreshInfo();
  };
  private onFocusBound = () => {
    this.syncButtons(80);
    this.refreshInfo();
  };
  private edgeSuppressUntil = 0;

  /**
   * Sincroniza el estado actual de botones y suprime flancos brevemente para evitar
   * que pulsar A/B/Start en un menú dispare una acción inmediata en la cancha.
   */
  public syncButtons(suppressMs = 180): void {
    const pads = this.getPads();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      this.prevButtons.set(
        pad.index,
        pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.25))),
      );
      this.prevLtHeld.set(pad.index, (pad.buttons[6]?.value ?? 0) >= TRIGGER_PRESS_THRESHOLD);
      this.prevRtHeld.set(pad.index, (pad.buttons[7]?.value ?? 0) >= TRIGGER_PRESS_THRESHOLD);
    }
    if (suppressMs > 0) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.edgeSuppressUntil = Math.max(this.edgeSuppressUntil, now + suppressMs);
    }
  }

  public setVibrationEnabled(enabled: boolean): void {
    this.vibrationEnabled = enabled;
    if (!enabled) {
      this.clearPatternTimers();
      this.activeRumbleUntil = 0;
      this.activeRumblePriority = 0;
      playStationHid.stop();
    }
  }

  public isWebHidSupported(): boolean {
    return playStationHid.isSupported();
  }

  public async requestPlayStationHid(): Promise<{ ok: boolean; error?: string }> {
    const res = await playStationHid.requestConnect();
    this.refreshInfo();
    if (res.ok) {
      this.rumblePattern(
        [
          { delayMs: 0, strong: 0.35, weak: 0.6, durationMs: 75 },
          { delayMs: 105, strong: 0.75, weak: 0.85, durationMs: 130 },
        ],
        { force: true, priority: 1 },
      );
    }
    return res;
  }

  public getFamily(): GamepadFamily {
    return this.lastInfo.family;
  }

  public isVibrationEnabled(): boolean {
    return this.vibrationEnabled;
  }

  private clearPatternTimers(): void {
    for (const id of this.patternTimers) {
      window.clearTimeout(id);
    }
    this.patternTimers = [];
  }

  private ensureListeners(): void {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    window.addEventListener('gamepadconnected', this.onConnectedBound);
    window.addEventListener('gamepaddisconnected', this.onDisconnectedBound);
    window.addEventListener('focus', this.onFocusBound);
    playStationHid.subscribe(() => {
      this.refreshInfo();
    });
  }

  private getPads(): Array<Gamepad | null> {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return [];
    }
    try {
      return Array.from(navigator.getGamepads() ?? []);
    } catch {
      return [];
    }
  }

  private findActivePad(): Gamepad | null {
    const pads = this.getPads().filter((p): p is Gamepad => Boolean(p && p.connected));
    if (pads.length === 0) {
      this.activePadIndex = null;
      return null;
    }

    // Si otro mando recibe entrada real (ej. DualSense en índice 1), cambiar automáticamente a él
    const livePad = pads.find(padHasLiveInput);
    if (livePad && livePad.index !== this.activePadIndex) {
      this.activePadIndex = livePad.index;
      return livePad;
    }

    if (this.activePadIndex !== null) {
      const preferred = pads.find((p) => p.index === this.activePadIndex);
      if (preferred) return preferred;
    }

    // Priorizar el mando más reciente con soporte nativo de vibración (evita dispositivos virtuales fantasma)
    const sorted = [...pads].sort((a, b) => {
      const aVib = detectVibrationSupport(a) !== 'none' ? 1 : 0;
      const bVib = detectVibrationSupport(b) !== 'none' ? 1 : 0;
      if (aVib !== bVib) return bVib - aVib;
      const aStd = a.mapping === 'standard' ? 1 : 0;
      const bStd = b.mapping === 'standard' ? 1 : 0;
      if (aStd !== bStd) return bStd - aStd;
      return (b.timestamp ?? 0) - (a.timestamp ?? 0);
    });
    this.activePadIndex = sorted[0].index;
    return sorted[0];
  }

  /**
   * Devuelve el mismo mando activo que usa el juego (prioriza entrada real y soporte de vibración)
   * y mantiene sincronizados los suscriptores de UI si cambió de índice o estado.
   */
  public getActiveGamepad(): Gamepad | null {
    this.ensureListeners();
    const pad = this.findActivePad();
    if (pad) {
      const nextFamily = detectGamepadFamily(pad.id);
      const nextVib = detectVibrationSupport(pad);
      if (
        !this.lastInfo.connected ||
        this.lastInfo.name !== cleanPadName(pad.id, nextFamily) ||
        this.lastInfo.family !== nextFamily ||
        this.lastInfo.vibrationSupport !== nextVib
      ) {
        this.refreshInfo(pad);
      }
    } else if (this.lastInfo.connected) {
      this.refreshInfo();
    }
    return pad;
  }

  public getInfo(hintPad?: Gamepad): GamepadInfo {
    const pad = this.findActivePad() ?? (hintPad && hintPad.connected ? hintPad : null);
    if (!pad) {
      return { connected: false, name: null, family: 'generic', vibrationSupport: 'none' };
    }
    const family = detectGamepadFamily(pad.id);
    return {
      connected: true,
      name: cleanPadName(pad.id, family),
      family,
      vibrationSupport: detectVibrationSupport(pad),
    };
  }

  public refreshInfo(hintPad?: Gamepad): void {
    const next = this.getInfo(hintPad);
    if (
      next.connected !== this.lastInfo.connected ||
      next.name !== this.lastInfo.name ||
      next.family !== this.lastInfo.family ||
      next.vibrationSupport !== this.lastInfo.vibrationSupport
    ) {
      this.lastInfo = next;
      for (const cb of this.listeners) {
        cb(next);
      }
    }
  }

  public subscribe(listener: StatusListener): () => void {
    this.ensureListeners();
    this.listeners.add(listener);
    const current = this.getInfo();
    this.lastInfo = current;
    listener(current);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public poll(deadzone = 0.16, bindings?: SchemeBindings): GamepadPollResult {
    this.ensureListeners();
    const pad = this.findActivePad();

    if (!pad) {
      if (this.lastInfo.connected) this.refreshInfo();
      return {
        connected: false,
        active: false,
        moveX: 0,
        moveZ: 0,
        aimX: 0,
        aimY: 0,
        rawRightX: 0,
        rawRightY: 0,
        hasRightStickAim: false,
        sprintHeld: false,
        jumpPressed: false,
        divePressed: false,
        effectHeld: false,
        shotRequest: null,
        swingSide: undefined,
        shotHeld: false,
        shotHeldSide: null,
        shotHeldType: null,
        shotJustReleased: false,
        releasedSide: null,
        releasedType: null,
        lookBackHeld: false,
        centerCameraPressed: false,
        toggleCameraPressed: false,
        toggleSettingsPressed: false,
        toggleHelpPressed: false,
      };
    }

    const nextFamily = detectGamepadFamily(pad.id);
    const nextVib = detectVibrationSupport(pad);
    if (
      !this.lastInfo.connected ||
      this.lastInfo.name !== cleanPadName(pad.id, nextFamily) ||
      this.lastInfo.family !== nextFamily ||
      this.lastInfo.vibrationSupport !== nextVib
    ) {
      this.refreshInfo();
    }

    const prev = this.prevButtons.get(pad.index) ?? [];
    const cur = pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.25)));
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const edgesSuppressed = nowMs < this.edgeSuppressUntil;
    const justPressed = (idx: number) => !edgesSuppressed && Boolean(cur[idx] && !prev[idx]);
    const justReleased = (idx: number) => !edgesSuppressed && Boolean(!cur[idx] && prev[idx]);
    this.prevButtons.set(pad.index, cur);

    // Gatillos analógicos con histéresis limpia (LT = Revés, RT = Derecha)
    const ltVal = pad.buttons[6]?.value ?? 0;
    const rtVal = pad.buttons[7]?.value ?? 0;
    const wasLt = this.prevLtHeld.get(pad.index) ?? false;
    const wasRt = this.prevRtHeld.get(pad.index) ?? false;
    const ltHeld = wasLt ? ltVal > TRIGGER_RELEASE_THRESHOLD : ltVal >= TRIGGER_PRESS_THRESHOLD;
    const rtHeld = wasRt ? rtVal > TRIGGER_RELEASE_THRESHOLD : rtVal >= TRIGGER_PRESS_THRESHOLD;
    const ltJustPressed = !edgesSuppressed && ltHeld && !wasLt;
    const rtJustPressed = !edgesSuppressed && rtHeld && !wasRt;
    const ltJustReleased = !edgesSuppressed && !ltHeld && wasLt;
    const rtJustReleased = !edgesSuppressed && !rtHeld && wasRt;
    this.prevLtHeld.set(pad.index, ltHeld);
    this.prevRtHeld.set(pad.index, rtHeld);

    const padBinds = bindings ?? DEFAULT_CONTROL_BINDINGS.gamepad;
    const getPadBind = (action: ControlAction): InputBinding | undefined => {
      if (action in padBinds) {
        const value = padBinds[action];
        if (value === null) return undefined;
        if (value !== undefined) return value;
      }
      const def = DEFAULT_CONTROL_BINDINGS.gamepad[action];
      return def ?? undefined;
    };

    // Solo usar el D-Pad para moverse si ningún botón del D-Pad está asignado a otra acción
    const isDpadBound = (idx: number): boolean => {
      for (const act of Object.keys(padBinds) as ControlAction[]) {
        const b = getPadBind(act);
        if (!b) continue;
        if (b.kind === 'padButton' && b.index === idx) return true;
        if (b.kind === 'padCombo' && (b.index === idx || b.mod === idx)) return true;
      }
      return false;
    };
    const anyDpadActionBound =
      isDpadBound(12) || isDpadBound(13) || isDpadBound(14) || isDpadBound(15);

    // Movimiento: Stick izquierdo (y D-Pad únicamente si no tiene acciones asignadas)
    const lx = applyRadialDeadzone(pad.axes[0] ?? 0, deadzone);
    const ly = applyRadialDeadzone(pad.axes[1] ?? 0, deadzone);
    const dpadLeft = !anyDpadActionBound && cur[14] ? -1 : 0;
    const dpadRight = !anyDpadActionBound && cur[15] ? 1 : 0;
    const dpadUp = !anyDpadActionBound && cur[12] ? -1 : 0;
    const dpadDown = !anyDpadActionBound && cur[13] ? 1 : 0;

    const moveX = clamp(lx !== 0 ? lx : dpadLeft + dpadRight, -1, 1);
    const moveZ = clamp(ly !== 0 ? ly : dpadUp + dpadDown, -1, 1);

    // Mira en frontis / Cámara libre 1P: Stick derecho
    const rawRightX = applyRadialDeadzone(pad.axes[2] ?? 0, deadzone);
    const rawRightY = applyRadialDeadzone(-(pad.axes[3] ?? 0), deadzone);
    const hasRightStickAim = Math.abs(rawRightX) > 0.01 || Math.abs(rawRightY) > 0.01;
    const aimX = clamp(rawRightX, -1, 1);
    const aimY = clamp(rawRightY, -1, 1);

    const triggerShotType: ShotType = rawRightY > 0.55 ? 'alta' : 'rasante';

    const isBtnHeld = (idx: number): boolean => {
      if (idx === 6) return ltHeld;
      if (idx === 7) return rtHeld;
      return Boolean(cur[idx]);
    };
    const isBtnJustPressed = (idx: number): boolean => {
      if (idx === 6) return ltJustPressed;
      if (idx === 7) return rtJustPressed;
      return justPressed(idx);
    };
    const isBtnJustReleased = (idx: number): boolean => {
      if (idx === 6) return ltJustReleased;
      if (idx === 7) return rtJustReleased;
      return justReleased(idx);
    };

    const isBindHeldRaw = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnHeld(b.index);
      if (b.kind === 'padCombo') return isBtnHeld(b.mod) && isBtnHeld(b.index);
      return false;
    };
    const isBindJustPressedRaw = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnJustPressed(b.index);
      if (b.kind === 'padCombo') {
        return (
          (isBtnHeld(b.mod) && isBtnJustPressed(b.index)) ||
          (isBtnHeld(b.index) && isBtnJustPressed(b.mod))
        );
      }
      return false;
    };
    const isBindJustReleased = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnJustReleased(b.index);
      if (b.kind === 'padCombo') {
        return (
          (isBtnJustReleased(b.index) && (isBtnHeld(b.mod) || isBtnJustReleased(b.mod))) ||
          (isBtnJustReleased(b.mod) && (isBtnHeld(b.index) || isBtnJustReleased(b.index)))
        );
      }
      return false;
    };

    // Si alguna acción combinada está activa (ej. △ + □ = Salvar), suprimir acciones de un solo botón
    // que compartan cualquiera de esos botones en este frame.
    const comboConsumedButtons = new Set<number>();
    for (const act of Object.keys(DEFAULT_CONTROL_BINDINGS.gamepad) as ControlAction[]) {
      const b = getPadBind(act);
      if (b?.kind === 'padCombo' && (isBindHeldRaw(b) || isBindJustPressedRaw(b))) {
        comboConsumedButtons.add(b.mod);
        comboConsumedButtons.add(b.index);
      }
    }

    const isBindHeld = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton' && comboConsumedButtons.has(b.index)) return false;
      return isBindHeldRaw(b);
    };
    const isBindJustPressed = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton' && comboConsumedButtons.has(b.index)) return false;
      return isBindJustPressedRaw(b);
    };

    const forehandBind = getPadBind('forehand');
    const backhandBind = getPadBind('backhand');
    const diveBind = getPadBind('dive');
    const jumpBind = getPadBind('jump');

    // Golpes por flanco de subida con diferenciación Derecha / Revés
    let shotRequest: ShotType | null = null;
    let swingSide: SwingSide | undefined;

    if (isBindJustPressed(forehandBind)) {
      shotRequest = triggerShotType;
      swingSide = 'forehand';
    } else if (isBindJustPressed(backhandBind)) {
      shotRequest = triggerShotType;
      swingSide = 'backhand';
    }

    // Estado mantenido / liberado (para la barra de potencia de saque y rally)
    let shotHeld = false;
    let shotHeldSide: SwingSide | null = null;
    let shotHeldType: ShotType | null = null;

    if (isBindHeld(forehandBind)) {
      shotHeld = true;
      shotHeldSide = 'forehand';
      shotHeldType = triggerShotType;
    } else if (isBindHeld(backhandBind)) {
      shotHeld = true;
      shotHeldSide = 'backhand';
      shotHeldType = triggerShotType;
    }

    let shotJustReleased = false;
    let releasedSide: SwingSide | null = null;
    let releasedType: ShotType | null = null;

    if (isBindJustReleased(forehandBind)) {
      shotJustReleased = true;
      releasedSide = 'forehand';
      releasedType = triggerShotType;
    } else if (isBindJustReleased(backhandBind)) {
      shotJustReleased = true;
      releasedSide = 'backhand';
      releasedType = triggerShotType;
    }

    const sprintHeld = isBindHeld(getPadBind('sprint'));
    const effectHeld = isBindHeld(getPadBind('effect'));
    const divePressed = isBindJustPressed(diveBind);
    const jumpPressed = isBindJustPressed(jumpBind);

    const lookBackHeld = isBindHeld(getPadBind('lookBack'));
    const centerCameraPressed = isBindJustPressed(getPadBind('centerCam'));
    const toggleCameraPressed = isBindJustPressed(getPadBind('toggleCam'));
    const toggleSettingsPressed = isBindJustPressed(getPadBind('pause'));
    const toggleHelpPressed = isBindJustPressed(getPadBind('help'));

    const anyMove = Math.abs(moveX) > 0.01 || Math.abs(moveZ) > 0.01;
    const anyButton = cur.some(Boolean) || ltHeld || rtHeld;
    const active = anyMove || hasRightStickAim || anyButton;

    return {
      connected: true,
      active,
      moveX,
      moveZ,
      aimX,
      aimY,
      rawRightX,
      rawRightY,
      hasRightStickAim,
      sprintHeld,
      jumpPressed,
      divePressed,
      effectHeld,
      shotRequest,
      swingSide,
      shotHeld,
      shotHeldSide,
      shotHeldType,
      shotJustReleased,
      releasedSide,
      releasedType,
      lookBackHeld,
      centerCameraPressed,
      toggleCameraPressed,
      toggleSettingsPressed,
      toggleHelpPressed,
    };
  }

  public rumble(
    intensity = 0.4,
    durationMs = 80,
    enabled = this.vibrationEnabled,
  ): void {
    const clamped = clamp(intensity, 0.05, 1);
    this.rumbleDual(clamped, Math.min(1, clamped * 0.8), durationMs, { enabled });
  }

  /**
   * Vibración diferenciada de doble motor (`strong` = grave/peso, `weak` = agudo/táctil).
   * Permite distinguir golpes propios, remates rivales, salvadas, alertas y clics de menú.
   */
  public rumbleDual(
    strong: number,
    weak: number,
    durationMs = 80,
    opts?: { enabled?: boolean; priority?: number; force?: boolean; allowMobile?: boolean },
  ): void {
    const enabled = opts?.force ? true : (opts?.enabled ?? this.vibrationEnabled);
    if (!enabled || (!opts?.force && !this.vibrationEnabled)) return;

    const strongClamped = clamp(strong, 0, 1);
    const weakClamped = clamp(weak, 0, 1);
    const peak = Math.max(strongClamped, weakClamped);
    if (peak <= 0.01) return;

    const dur = Math.round(clamp(durationMs, 18, 450));
    const priority = opts?.priority ?? peak;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Evitar que micro-vibraciones (ej. menú o botes) corten una vibración fuerte activa
    if (!opts?.force && now < this.activeRumbleUntil && priority + 0.05 < this.activeRumblePriority) {
      return;
    }
    // Antirrebote ligero para pulsos rápidos
    if (!opts?.force && priority <= 0.2 && now - this.lastRumbleAt < 45) {
      return;
    }
    this.lastRumbleAt = now;
    this.activeRumbleUntil = now + dur;
    this.activeRumblePriority = priority;

    // Vibración háptica del navegador / dispositivos móviles compatibles
    if (opts?.allowMobile !== false) {
      try {
        if (
          typeof navigator !== 'undefined' &&
          typeof navigator.vibrate === 'function' &&
          peak >= 0.28
        ) {
          const ms = Math.round(clamp(dur * (0.42 + peak * 0.32), 20, 140));
          if (peak >= 0.8) {
            navigator.vibrate([Math.round(ms * 0.45), 22, Math.round(ms * 0.7)]);
          } else {
            navigator.vibrate(ms);
          }
        }
      } catch {
        // Dispositivo o política del navegador sin soporte de vibración
      }
    }

    // Si el usuario activó WebHID directo (DualSense/DualShock 4), usarlo directamente
    if (playStationHid.isConnected() && playStationHid.sendRumble(strongClamped, weakClamped, dur)) {
      return;
    }

    const pad = this.findActivePad() as ExtendedGamepad | null;
    const tryFallbackRumble = () => {
      // Fallback 1: WebHID directo para DualSense (PS5 / Edge) y DualShock 4 (USB / Bluetooth)
      if (playStationHid.sendRumble(strongClamped, weakClamped, dur)) {
        return;
      }
      // Fallback 2: hapticActuators.pulse (Firefox, WebKit antiguo, mandos genéricos HID)
      const haptics = pad?.hapticActuators;
      if (haptics && haptics.length > 0 && typeof haptics[0]?.pulse === 'function') {
        try {
          void Promise.resolve(haptics[0].pulse(peak, dur)).catch(() => {});
        } catch {
          // ignore
        }
      }
    };

    if (!pad) {
      playStationHid.sendRumble(strongClamped, weakClamped, dur);
      return;
    }

    const actuator = pad.vibrationActuator;
    if (actuator && typeof actuator.playEffect === 'function') {
      const effects = Array.isArray(actuator.effects) ? actuator.effects : null;
      const canDual = !effects || effects.includes('dual-rumble');
      const canTrigger = Boolean(effects && effects.includes('trigger-rumble'));
      if (canDual) {
        try {
          actuator
            .playEffect('dual-rumble', {
              startDelay: 0,
              duration: dur,
              weakMagnitude: weakClamped,
              strongMagnitude: strongClamped,
            })
            .catch(() => {
              tryFallbackRumble();
            });
          return;
        } catch {
          tryFallbackRumble();
          return;
        }
      }
      if (canTrigger) {
        try {
          actuator
            .playEffect('trigger-rumble', {
              startDelay: 0,
              duration: dur,
              leftTrigger: strongClamped * 0.75,
              rightTrigger: weakClamped * 0.75,
            })
            .catch(() => {
              tryFallbackRumble();
            });
          return;
        } catch {
          tryFallbackRumble();
          return;
        }
      }
    }

    tryFallbackRumble();
  }

  /**
   * Secuencia breve de pulsos hápticos (ej. doble golpe en remate, alerta de estamina, victoria).
   */
  public rumblePattern(
    steps: Array<{ delayMs: number; strong: number; weak: number; durationMs: number }>,
    opts?: { enabled?: boolean; priority?: number; force?: boolean },
  ): void {
    const enabled = opts?.force ? true : (opts?.enabled ?? this.vibrationEnabled);
    if (!enabled || (!opts?.force && !this.vibrationEnabled)) return;
    this.clearPatternTimers();
    for (const step of steps) {
      if (step.delayMs <= 0) {
        this.rumbleDual(step.strong, step.weak, step.durationMs, {
          ...opts,
          allowMobile: false,
        });
      } else {
        const id = window.setTimeout(() => {
          this.patternTimers = this.patternTimers.filter((t) => t !== id);
          if (!opts?.force && !this.vibrationEnabled) return;
          this.rumbleDual(step.strong, step.weak, step.durationMs, {
            ...opts,
            allowMobile: false,
          });
        }, step.delayMs);
        this.patternTimers.push(id);
      }
    }
  }

  /** Micro-pulso discreto para navegación e interacción en menús. */
  public rumbleUi(kind: 'click' | 'confirm' = 'click'): void {
    if (!this.vibrationEnabled) return;
    if (kind === 'confirm') {
      this.rumbleDual(0.16, 0.28, 48, { priority: 0.22, allowMobile: false });
    } else {
      this.rumbleDual(0.0, 0.14, 24, { priority: 0.12, allowMobile: false });
    }
  }
}

export const gamepadManager = new GamepadManager();
