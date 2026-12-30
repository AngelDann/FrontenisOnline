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
 * - RT/R2 (7): Derecha (forehand)
 * - LT/L2 (6): Revés (backhand)
 * - LB/L1 (4) y RB/R1 (5): Efecto +
 * - A/✕ (0): Derecha rasante · X/□ (2): Revés rasante
 * - B/○ (1): Derecha globo · Y/△ (3): Revés globo
 * - L3 (10): Vista atrás 180° (mantener) · R3 (11): Centrar cámara 1P
 * - View/Select (8): Alternar 1P/3P · Start/Menu (9): Ajustes
 */
export class GamepadManager {
  private prevButtons = new Map<number, boolean[]>();
  private prevLtHeld = new Map<number, boolean>();
  private prevRtHeld = new Map<number, boolean>();
  private listeners = new Set<StatusListener>();
  private lastInfo: GamepadInfo = { connected: false, name: null };
  private listening = false;
  private activePadIndex: number | null = null;

  private onConnectedBound = () => this.refreshInfo();
  private onDisconnectedBound = () => this.refreshInfo();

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

  public getInfo(): GamepadInfo {
    const pad = this.findActivePad();
    if (!pad) return { connected: false, name: null };
    return { connected: true, name: cleanPadName(pad.id) };
  }

  public refreshInfo(): void {
    const next = this.getInfo();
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
      };
    }

    if (!this.lastInfo.connected || this.lastInfo.name !== cleanPadName(pad.id)) {
      this.refreshInfo();
    }

    const prev = this.prevButtons.get(pad.index) ?? [];
    const cur = pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.25)));
    const justPressed = (idx: number) => Boolean(cur[idx] && !prev[idx]);
    const justReleased = (idx: number) => Boolean(!cur[idx] && prev[idx]);
    this.prevButtons.set(pad.index, cur);

    // Gatillos analógicos con histéresis limpia (LT = Revés, RT = Derecha)
    const ltVal = pad.buttons[6]?.value ?? 0;
    const rtVal = pad.buttons[7]?.value ?? 0;
    const wasLt = this.prevLtHeld.get(pad.index) ?? false;
    const wasRt = this.prevRtHeld.get(pad.index) ?? false;
    const ltHeld = wasLt ? ltVal > TRIGGER_RELEASE_THRESHOLD : ltVal >= TRIGGER_PRESS_THRESHOLD;
    const rtHeld = wasRt ? rtVal > TRIGGER_RELEASE_THRESHOLD : rtVal >= TRIGGER_PRESS_THRESHOLD;
    const ltJustPressed = ltHeld && !wasLt;
    const rtJustPressed = rtHeld && !wasRt;
    const ltJustReleased = !ltHeld && wasLt;
    const rtJustReleased = !rtHeld && wasRt;
    this.prevLtHeld.set(pad.index, ltHeld);
    this.prevRtHeld.set(pad.index, rtHeld);

    // Movimiento: Stick izquierdo + D-Pad
    const lx = applyRadialDeadzone(pad.axes[0] ?? 0, deadzone);
    const ly = applyRadialDeadzone(pad.axes[1] ?? 0, deadzone);
    const dpadLeft = cur[14] ? -1 : 0;
    const dpadRight = cur[15] ? 1 : 0;
    const dpadUp = cur[12] ? -1 : 0;
    const dpadDown = cur[13] ? 1 : 0;

    const moveX = clamp(lx !== 0 ? lx : dpadLeft + dpadRight, -1, 1);
    const moveZ = clamp(ly !== 0 ? ly : dpadUp + dpadDown, -1, 1);

    // Mira en frontis / Cámara libre 1P: Stick derecho
    const rawRightX = applyRadialDeadzone(pad.axes[2] ?? 0, deadzone);
    const rawRightY = applyRadialDeadzone(-(pad.axes[3] ?? 0), deadzone);
    const hasRightStickAim = Math.abs(rawRightX) > 0.01 || Math.abs(rawRightY) > 0.01;
    const aimX = hasRightStickAim ? clamp(rawRightX * 1.1, -1, 1) : clamp(moveX * 0.85, -1, 1);
    const aimY = hasRightStickAim ? clamp(rawRightY * 1.0, -1, 1) : clamp(-moveZ * 0.55, -0.7, 0.8);

    const triggerShotType: ShotType = rawRightY > 0.55 ? 'alta' : 'rasante';

    const padBinds = bindings ?? DEFAULT_CONTROL_BINDINGS.gamepad;
    const getPadBind = (action: ControlAction): InputBinding | undefined =>
      padBinds[action] ?? DEFAULT_CONTROL_BINDINGS.gamepad[action];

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

    const isButtonUsedElsewhere = (idx: number): boolean => {
      for (const [act, b] of Object.entries(padBinds)) {
        if (act === 'forehand' || act === 'backhand' || !b) continue;
        if (b.kind === 'padButton' && b.index === idx) return true;
        if (b.kind === 'padCombo' && (b.index === idx || b.mod === idx)) return true;
      }
      return false;
    };

    const forehandBind = getPadBind('forehand');
    const backhandBind = getPadBind('backhand');
    const lobBind = getPadBind('lob');
    const diveBind = getPadBind('dive');
    const jumpBind = getPadBind('jump');

    const extraForehandPressed = !isButtonUsedElsewhere(0) && justPressed(0);
    const extraBackhandPressed = !isButtonUsedElsewhere(2) && justPressed(2);
    const extraForehandHeld = !isButtonUsedElsewhere(0) && Boolean(cur[0]);
    const extraBackhandHeld = !isButtonUsedElsewhere(2) && Boolean(cur[2]);
    const extraForehandReleased = !isButtonUsedElsewhere(0) && justReleased(0);
    const extraBackhandReleased = !isButtonUsedElsewhere(2) && justReleased(2);

    // Golpes por flanco de subida con diferenciación Derecha / Revés
    let shotRequest: ShotType | null = null;
    let swingSide: SwingSide | undefined;

    if (isBindJustPressed(forehandBind)) {
      shotRequest = triggerShotType;
      swingSide = 'forehand';
    } else if (isBindJustPressed(backhandBind)) {
      shotRequest = triggerShotType;
      swingSide = 'backhand';
    } else if (extraForehandPressed) {
      shotRequest = 'rasante';
      swingSide = 'forehand';
    } else if (extraBackhandPressed) {
      shotRequest = 'rasante';
      swingSide = 'backhand';
    } else if (isBindJustPressed(lobBind)) {
      shotRequest = 'alta';
      swingSide = 'forehand';
    }

    // Estado mantenido / liberado (para la barra de potencia de saque)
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
    } else if (extraForehandHeld) {
      shotHeld = true;
      shotHeldSide = 'forehand';
      shotHeldType = 'rasante';
    } else if (extraBackhandHeld) {
      shotHeld = true;
      shotHeldSide = 'backhand';
      shotHeldType = 'rasante';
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
    } else if (extraForehandReleased) {
      shotJustReleased = true;
      releasedSide = 'forehand';
      releasedType = 'rasante';
    } else if (extraBackhandReleased) {
      shotJustReleased = true;
      releasedSide = 'backhand';
      releasedType = 'rasante';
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
    };
  }

  public rumble(intensity = 0.4, durationMs = 80, enabled = true): void {
    if (!enabled) return;
    const clamped = clamp(intensity, 0.05, 1);

    // Vibración háptica del navegador / dispositivos móviles compatibles
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.vibrate === 'function' &&
        clamped >= 0.28
      ) {
        const ms = Math.round(clamp(durationMs * (0.42 + clamped * 0.32), 20, 140));
        if (clamped >= 0.8) {
          navigator.vibrate([Math.round(ms * 0.45), 22, Math.round(ms * 0.7)]);
        } else {
          navigator.vibrate(ms);
        }
      }
    } catch {
      // Dispositivo o política del navegador sin soporte de vibración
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
            duration: durationMs,
            weakMagnitude: Math.min(1, clamped * 0.8),
            strongMagnitude: clamped,
          })
          .catch(() => {});
      }
    } catch {
      // Navegador o mando sin soporte de vibración
    }
  }
}

export const gamepadManager = new GamepadManager();
