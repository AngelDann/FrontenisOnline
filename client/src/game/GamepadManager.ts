import { clamp, type ShotType } from '@frontenis/shared';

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
  hasRightStickAim: boolean;
  effectHeld: boolean;
  shotRequest: ShotType | null;
  toggleCameraPressed: boolean;
  toggleSettingsPressed: boolean;
}

type StatusListener = (info: GamepadInfo) => void;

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
 */
export class GamepadManager {
  private prevButtons = new Map<number, boolean[]>();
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

  public poll(deadzone = 0.16): GamepadPollResult {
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
        hasRightStickAim: false,
        effectHeld: false,
        shotRequest: null,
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
    this.prevButtons.set(pad.index, cur);

    // Movimiento: Stick izquierdo + D-Pad
    const lx = applyRadialDeadzone(pad.axes[0] ?? 0, deadzone);
    const ly = applyRadialDeadzone(pad.axes[1] ?? 0, deadzone);
    const dpadLeft = cur[14] ? -1 : 0;
    const dpadRight = cur[15] ? 1 : 0;
    const dpadUp = cur[12] ? -1 : 0;
    const dpadDown = cur[13] ? 1 : 0;

    const moveX = clamp(lx !== 0 ? lx : dpadLeft + dpadRight, -1, 1);
    const moveZ = clamp(ly !== 0 ? ly : dpadUp + dpadDown, -1, 1);

    // Mira en frontis: Stick derecho (o seguimiento suave del stick izquierdo si está en reposo)
    const rx = applyRadialDeadzone(pad.axes[2] ?? 0, deadzone);
    const ry = applyRadialDeadzone(-(pad.axes[3] ?? 0), deadzone);
    const hasRightStickAim = Math.abs(rx) > 0.01 || Math.abs(ry) > 0.01;
    const aimX = hasRightStickAim ? clamp(rx * 1.1, -1, 1) : clamp(moveX * 0.85, -1, 1);
    const aimY = hasRightStickAim ? clamp(ry * 1.0, -1, 1) : clamp(-moveZ * 0.55, -0.7, 0.8);

    // Golpes: flanco de subida para respuesta nítida sin repetición involuntaria
    let shotRequest: ShotType | null = null;
    // A/✕ (0), X/□ (2), RB/R1 (5) => Rasante
    if (justPressed(0) || justPressed(2) || justPressed(5)) {
      shotRequest = 'rasante';
    }
    // B/○ (1), Y/△ (3) => Alta / Globo
    if (justPressed(1) || justPressed(3)) {
      shotRequest = 'alta';
    }

    // Efecto +: mantener LT/L2 (6), RT/R2 (7) o LB/L1 (4)
    const ltVal = pad.buttons[6]?.value ?? 0;
    const rtVal = pad.buttons[7]?.value ?? 0;
    const effectHeld = Boolean(ltVal > 0.25 || rtVal > 0.25 || cur[4]);

    // Vista 1P/3P: View/Select (8) o R3 (11)
    const toggleCameraPressed = justPressed(8) || justPressed(11);

    // Pausa / Ajustes: Menu/Start (9)
    const toggleSettingsPressed = justPressed(9);

    const anyMove = Math.abs(moveX) > 0.01 || Math.abs(moveZ) > 0.01;
    const anyButton = cur.some(Boolean);
    const active = anyMove || hasRightStickAim || anyButton;

    return {
      connected: true,
      active,
      moveX,
      moveZ,
      aimX,
      aimY,
      hasRightStickAim,
      effectHeld,
      shotRequest,
      toggleCameraPressed,
      toggleSettingsPressed,
    };
  }

  public rumble(intensity = 0.4, durationMs = 80, enabled = true): void {
    if (!enabled) return;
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
        const clamped = clamp(intensity, 0.05, 1);
        actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: clamped * 0.75,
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
