import { clamp, type ShotType, type SwingSide } from '@frontenis/shared';
import {
  DEFAULT_CONTROL_BINDINGS,
  type ControlAction,
  type InputBinding,
  type SchemeBindings,
} from '../lib/controls';

export interface GamepadInfo {
  connected: boolean;
  name: string | null;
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

function cleanPadName(raw: string): string {
  const trimmed = raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!trimmed) return 'Mando estándar';
  return trimmed.length > 26 ? `${trimmed.slice(0, 25)}…` : trimmed;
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
 * - Y/△ (3): Globo · X/□ (2): Ver atrás 180° (sin soltar LS)
 * - R3 (11): Centrar mira / vista · View/Select (8): Tabla del partido
 * - Menu/Start (9): Pausa / Ajustes · D↑ (12): 1P/3P · D→ (15): Mapa controles
 */
export class GamepadManager {
  private prevButtons = new Map<number, boolean[]>();
  private prevLtHeld = new Map<number, boolean>();
  private prevRtHeld = new Map<number, boolean>();
  private listeners = new Set<StatusListener>();
  private lastInfo: GamepadInfo = { connected: false, name: null };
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
    }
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
    const pads = this.getPads();
    if (this.activePadIndex !== null) {
      const preferred = pads[this.activePadIndex];
      if (preferred && preferred.connected) return preferred;
    }
    const first = pads.find((p) => p && p.connected) ?? null;
    this.activePadIndex = first ? first.index : null;
    return first;
  }

  public getInfo(hintPad?: Gamepad): GamepadInfo {
    const pad = this.findActivePad() ?? (hintPad && hintPad.connected ? hintPad : null);
    if (!pad) return { connected: false, name: null };
    return { connected: true, name: cleanPadName(pad.id) };
  }

  public refreshInfo(hintPad?: Gamepad): void {
    const next = this.getInfo(hintPad);
    if (next.connected !== this.lastInfo.connected || next.name !== this.lastInfo.name) {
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

    if (!this.lastInfo.connected || this.lastInfo.name !== cleanPadName(pad.id)) {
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

    const isBindHeld = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnHeld(b.index);
      if (b.kind === 'padCombo') return isBtnHeld(b.mod) && isBtnHeld(b.index);
      return false;
    };
    const isBindJustPressed = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnJustPressed(b.index);
      if (b.kind === 'padCombo') return isBtnHeld(b.mod) && isBtnJustPressed(b.index);
      return false;
    };
    const isBindJustReleased = (b?: InputBinding): boolean => {
      if (!b) return false;
      if (b.kind === 'padButton') return isBtnJustReleased(b.index);
      if (b.kind === 'padCombo') {
        return (isBtnJustReleased(b.index) && isBtnHeld(b.mod)) || (isBtnJustReleased(b.mod) && isBtnHeld(b.index));
      }
      return false;
    };

    const forehandBind = getPadBind('forehand');
    const backhandBind = getPadBind('backhand');
    const lobBind = getPadBind('lob');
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
    } else if (isBindJustPressed(lobBind)) {
      shotRequest = 'alta';
      swingSide = 'forehand';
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
    } else if (isBindHeld(lobBind)) {
      shotHeld = true;
      shotHeldSide = 'forehand';
      shotHeldType = 'alta';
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
    } else if (isBindJustReleased(lobBind)) {
      shotJustReleased = true;
      releasedSide = 'forehand';
      releasedType = 'alta';
    }

    const sprintHeld = isBindHeld(getPadBind('sprint'));
    const effectHeld = isBindHeld(getPadBind('effect'));
    const divePressed = isBindJustPressed(diveBind);
    const diveBlocksJump =
      diveBind?.kind === 'padCombo' &&
      jumpBind?.kind === 'padButton' &&
      diveBind.index === jumpBind.index &&
      isBtnHeld(diveBind.mod);
    const jumpPressed = !diveBlocksJump && isBindJustPressed(jumpBind);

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

    const pad = this.findActivePad();
    if (!pad) return;
    try {
      const actuator = (
        pad as Gamepad & {
          vibrationActuator?: {
            playEffect?: (
              type: string,
              params: {
                startDelay?: number;
                duration: number;
                weakMagnitude: number;
                strongMagnitude: number;
              },
            ) => Promise<unknown>;
          };
        }
      ).vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: dur,
            weakMagnitude: weakClamped,
            strongMagnitude: strongClamped,
          })
          .catch(() => {});
      }
    } catch {
      // Navegador o mando sin soporte de vibración
    }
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
