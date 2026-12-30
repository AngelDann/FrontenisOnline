import { clamp, type ControlScheme, type PlayerInput, type ShotType } from '@frontenis/shared';
import { gamepadManager } from './GamepadManager';

export interface InputActionCallbacks {
  onToggleCamera?: () => void;
  onToggleSettings?: () => void;
}

export class InputController {
  private keys = new Set<string>();
  private scheme: ControlScheme;
  private sensitivity = 1.0;
  private deadzone = 0.16;
  private mouseAimX = 0;
  private mouseAimY = 0;
  private pendingShot: ShotType | null = null;
  private element: HTMLElement | null = null;
  private enabled = true;
  private callbacks: InputActionCallbacks = {};

  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private onMouseMoveBound = (e: MouseEvent) => this.handleMouseMove(e);
  private onMouseDownBound = (e: MouseEvent) => this.handleMouseDown(e);
  private onContextMenuBound = (e: MouseEvent) => {
    if (this.enabled && this.scheme === 'mouse-keyboard') {
      e.preventDefault();
    }
  };
  private onBlurBound = () => this.keys.clear();

  constructor(scheme: ControlScheme, sensitivity = 1.0, deadzone = 0.16) {
    this.scheme = scheme;
    this.sensitivity = sensitivity;
    this.deadzone = deadzone;
  }

  public setScheme(scheme: ControlScheme): void {
    this.scheme = scheme;
  }

  public setSensitivity(val: number): void {
    this.sensitivity = val;
  }

  public setDeadzone(val: number): void {
    this.deadzone = clamp(val, 0.05, 0.4);
  }

  public setActionCallbacks(callbacks: InputActionCallbacks): void {
    this.callbacks = callbacks;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.pendingShot = null;
    }
  }

  public attach(el: HTMLElement): void {
    this.element = el;
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    el.addEventListener('mousemove', this.onMouseMoveBound);
    el.addEventListener('mousedown', this.onMouseDownBound);
    el.addEventListener('contextmenu', this.onContextMenuBound);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    if (this.element) {
      this.element.removeEventListener('mousemove', this.onMouseMoveBound);
      this.element.removeEventListener('mousedown', this.onMouseDownBound);
      this.element.removeEventListener('contextmenu', this.onContextMenuBound);
      this.element = null;
    }
    this.keys.clear();
  }

  public triggerShot(type: ShotType): void {
    if (!this.enabled) return;
    this.pendingShot = type;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    this.keys.add(code);

    // En ambos esquemas de teclado, permitir 1/2 o J/K/Z/X como golpe rápido estilo arcade
    if (!e.repeat) {
      if (code === 'Digit1' || code === 'KeyJ' || code === 'KeyZ') {
        this.pendingShot = 'rasante';
      } else if (code === 'Digit2' || code === 'KeyK' || code === 'KeyX') {
        this.pendingShot = 'alta';
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.enabled || this.scheme !== 'mouse-keyboard' || !this.element) return;
    const rect = this.element.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
    this.mouseAimX = clamp(nx * 1.15 * this.sensitivity, -1, 1);
    this.mouseAimY = clamp(ny * 1.15 * this.sensitivity, -1, 1);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled || this.scheme !== 'mouse-keyboard') return;
    // Botón izquierdo = Golpe 1 (Rasante), Botón derecho = Golpe 2 (Alta)
    if (e.button === 0) {
      this.pendingShot = 'rasante';
    } else if (e.button === 2) {
      e.preventDefault();
      this.pendingShot = 'alta';
    }
  }

  public sample(): PlayerInput {
    // Sondear siempre el mando para flancos limpios (plug-and-play incluso sin cambiar ajuste)
    const pad = gamepadManager.poll(this.deadzone);

    if (!this.enabled) {
      return {
        moveX: 0,
        moveZ: 0,
        aimX: 0,
        aimY: 0,
        effectHeld: false,
        shotRequest: null,
      };
    }

    if (pad.toggleCameraPressed) {
      this.callbacks.onToggleCamera?.();
    }
    if (pad.toggleSettingsPressed) {
      this.callbacks.onToggleSettings?.();
    }

    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');

    const keyMoveX = (right ? 1 : 0) - (left ? 1 : 0);
    const keyMoveZ = (down ? 1 : 0) - (up ? 1 : 0);
    const keyEffectHeld =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('Space') ||
      this.keys.has('KeyL');

    const pendingKeyShot = this.pendingShot;
    this.pendingShot = null;

    // Priorizar mando si está seleccionado O si el jugador lo está usando activamente (plug-and-play)
    const usePadMove =
      this.scheme === 'gamepad' || (pad.connected && (Math.abs(pad.moveX) > 0.01 || Math.abs(pad.moveZ) > 0.01));
    const usePadAim =
      this.scheme === 'gamepad' || (pad.connected && pad.hasRightStickAim);

    const moveX = usePadMove && (Math.abs(pad.moveX) > 0.01 || this.scheme === 'gamepad')
      ? pad.moveX
      : keyMoveX;
    const moveZ = usePadMove && (Math.abs(pad.moveZ) > 0.01 || this.scheme === 'gamepad')
      ? pad.moveZ
      : keyMoveZ;

    const aimX = usePadAim
      ? pad.aimX
      : this.scheme === 'mouse-keyboard'
        ? this.mouseAimX
        : clamp(moveX * 0.85, -1, 1);
    const aimY = usePadAim
      ? pad.aimY
      : this.scheme === 'mouse-keyboard'
        ? this.mouseAimY
        : clamp(-moveZ * 0.55, -0.7, 0.8);

    const effectHeld = keyEffectHeld || pad.effectHeld;
    const shotRequest = pendingKeyShot ?? pad.shotRequest;

    return {
      moveX,
      moveZ,
      aimX,
      aimY,
      effectHeld,
      shotRequest,
    };
  }
}
