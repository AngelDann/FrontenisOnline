import {
  clamp,
  type CameraMode,
  type ControlScheme,
  type PlayerInput,
  type ShotType,
  type SwingSide,
} from '@frontenis/shared';
import { gamepadManager } from './GamepadManager';

export interface InputActionCallbacks {
  onToggleCamera?: () => void;
  onToggleSettings?: () => void;
}

export interface AimResolverCallbacks {
  screenToAim?: (ndcX: number, ndcY: number) => { aimX: number; aimY: number } | null;
  centerToAim?: () => { aimX: number; aimY: number } | null;
}

export interface ServeChargeState {
  charging: boolean;
  power: number;
  side: SwingSide;
}

export interface FirstPersonLookState {
  yaw: number;
  pitch: number;
  pointerLocked: boolean;
  lookingBack: boolean;
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class InputController {
  private keys = new Set<string>();
  private scheme: ControlScheme;
  private cameraMode: CameraMode = 'third-person';
  private sensitivity = 1.0;
  private deadzone = 0.16;

  // Apuntado exacto con mouse (NDC -1..1 proyectado en 3D sobre el frontis)
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private hasMousePos = false;
  private mouseAimX = 0;
  private mouseAimY = 0;

  // Solicitud de golpe pendiente
  private pendingShot: { type: ShotType; side?: SwingSide; servePower?: number } | null = null;
  private element: HTMLElement | null = null;
  private enabled = true;
  private callbacks: InputActionCallbacks = {};
  private aimResolvers: AimResolverCallbacks = {};

  // Estado de barra de potencia de saque
  private canChargeServe = false;
  private serveCharging = false;
  private serveCharge = 0.15;
  private serveChargeDir = 1;
  private serveChargeHoldSeconds = 0;
  private serveChargeSide: SwingSide = 'forehand';
  private serveChargeType: ShotType = 'rasante';
  private serveChargeSource: 'mouse' | 'key' | 'pad' | null = null;
  private serveChargeKeyCode: string | null = null;

  // Cámara libre 360° en primera persona
  private fpYaw = 0;
  private fpPitch = 0.06;
  private fpLookBackBlend = 0;
  private pointerLocked = false;

  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private onMouseMoveBound = (e: MouseEvent) => this.handleMouseMove(e);
  private onMouseDownBound = (e: MouseEvent) => this.handleMouseDown(e);
  private onMouseUpBound = (e: MouseEvent) => this.handleMouseUp(e);
  private onContextMenuBound = (e: MouseEvent) => {
    if (this.enabled) {
      e.preventDefault();
    }
  };
  private onPointerLockChangeBound = () => {
    this.pointerLocked = document.pointerLockElement === this.element;
  };
  private onBlurBound = () => {
    this.keys.clear();
    this.cancelServeCharge();
  };

  constructor(scheme: ControlScheme, sensitivity = 1.0, deadzone = 0.16) {
    this.scheme = scheme;
    this.sensitivity = sensitivity;
    this.deadzone = deadzone;
  }

  public setScheme(scheme: ControlScheme): void {
    this.scheme = scheme;
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.resetFirstPersonLook();
    if (mode !== 'first-person' && document.pointerLockElement === this.element) {
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }
    }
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

  public setAimResolvers(resolvers: AimResolverCallbacks): void {
    this.aimResolvers = resolvers;
  }

  public setServeContext(canChargeServe: boolean): void {
    this.canChargeServe = canChargeServe;
    if (!canChargeServe && this.serveCharging) {
      this.cancelServeCharge();
    }
  }

  public getServeChargeState(): ServeChargeState {
    return {
      charging: this.serveCharging,
      power: this.serveCharge,
      side: this.serveChargeSide,
    };
  }

  public resetFirstPersonLook(): void {
    this.fpYaw = 0;
    this.fpPitch = 0.06;
    this.fpLookBackBlend = 0;
  }

  public togglePointerLock(): void {
    if (!this.element || this.cameraMode !== 'first-person') return;
    try {
      if (document.pointerLockElement === this.element) {
        document.exitPointerLock?.();
      } else {
        this.element.requestPointerLock?.();
      }
    } catch {
      // Navegador no soporta pointer lock o lo bloqueó
    }
  }

  public getFirstPersonLook(): FirstPersonLookState {
    const effYaw = wrapAngle(this.fpYaw + this.fpLookBackBlend * Math.PI);
    return {
      yaw: effYaw,
      pitch: this.fpPitch,
      pointerLocked: this.pointerLocked,
      lookingBack: this.fpLookBackBlend > 0.35 || Math.abs(effYaw) > Math.PI * 0.62,
    };
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.pendingShot = null;
      this.cancelServeCharge();
      if (this.element && document.pointerLockElement === this.element) {
        try {
          document.exitPointerLock?.();
        } catch {
          // ignore
        }
      }
    }
  }

  public attach(el: HTMLElement): void {
    this.element = el;
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    el.addEventListener('mousemove', this.onMouseMoveBound);
    el.addEventListener('mousedown', this.onMouseDownBound);
    el.addEventListener('contextmenu', this.onContextMenuBound);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    if (this.element) {
      this.element.removeEventListener('mousemove', this.onMouseMoveBound);
      this.element.removeEventListener('mousedown', this.onMouseDownBound);
      this.element.removeEventListener('contextmenu', this.onContextMenuBound);
      this.element = null;
    }
    this.keys.clear();
    this.cancelServeCharge();
  }

  public triggerShot(type: ShotType, side?: SwingSide): void {
    if (!this.enabled) return;
    this.pendingShot = {
      type,
      side,
      servePower: this.canChargeServe ? 0.68 : undefined,
    };
  }

  private startServeCharge(
    source: 'mouse' | 'key' | 'pad',
    type: ShotType,
    side: SwingSide,
    keyCode?: string,
  ): void {
    this.serveCharging = true;
    this.serveCharge = 0.15;
    this.serveChargeDir = 1;
    this.serveChargeHoldSeconds = 0;
    this.serveChargeSide = side;
    this.serveChargeType = type;
    this.serveChargeSource = source;
    this.serveChargeKeyCode = keyCode ?? null;
  }

  private releaseServeCharge(): void {
    if (!this.serveCharging) return;
    const power = this.serveChargeHoldSeconds < 0.09 ? 0.58 : this.serveCharge;
    this.pendingShot = {
      type: this.serveChargeType,
      side: this.serveChargeSide,
      servePower: clamp(power, 0.05, 1.0),
    };
    this.cancelServeCharge();
  }

  private cancelServeCharge(): void {
    this.serveCharging = false;
    this.serveChargeHoldSeconds = 0;
    this.serveChargeSource = null;
    this.serveChargeKeyCode = null;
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

    if (e.repeat) return;

    // Controles de cámara 1P
    if (code === 'KeyF' && this.cameraMode === 'first-person') {
      this.togglePointerLock();
      return;
    }
    if (code === 'KeyC' && this.cameraMode === 'first-person') {
      this.resetFirstPersonLook();
      return;
    }

    // Teclas de golpe: 1/J/Z (izquierda) = Revés, 2/K/X (derecha) = Derecha, 3/U = Globo
    let shot: { type: ShotType; side: SwingSide } | null = null;
    if (code === 'Digit1' || code === 'KeyJ' || code === 'KeyZ') {
      shot = { type: 'rasante', side: 'backhand' };
    } else if (code === 'Digit2' || code === 'KeyK' || code === 'KeyX') {
      shot = { type: 'rasante', side: 'forehand' };
    } else if (code === 'Digit3' || code === 'KeyU') {
      shot = { type: 'alta', side: 'forehand' };
    }

    if (shot) {
      if (this.canChargeServe) {
        if (!this.serveCharging) {
          this.startServeCharge('key', shot.type, shot.side, code);
        }
      } else {
        this.pendingShot = shot;
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (
      this.serveCharging &&
      this.serveChargeSource === 'key' &&
      this.serveChargeKeyCode === e.code
    ) {
      this.releaseServeCharge();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.element) return;

    if (this.pointerLocked && this.cameraMode === 'first-person') {
      const rotSpeed = 0.0028 * this.sensitivity;
      this.fpYaw = wrapAngle(this.fpYaw - e.movementX * rotSpeed);
      this.fpPitch = clamp(this.fpPitch - e.movementY * rotSpeed, -1.15, 1.15);
      return;
    }

    if (this.scheme !== 'mouse-keyboard') return;
    const rect = this.element.getBoundingClientRect();
    this.mouseNdcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.mouseNdcY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
    this.hasMousePos = true;

    // Respaldo inmediato si aún no hay resolver 3D
    const projected = this.aimResolvers.screenToAim?.(this.mouseNdcX, this.mouseNdcY);
    if (projected) {
      this.mouseAimX = projected.aimX;
      this.mouseAimY = projected.aimY;
    } else if (this.cameraMode !== 'first-person') {
      this.mouseAimX = clamp(this.mouseNdcX, -1, 1);
      this.mouseAimY = clamp(this.mouseNdcY, -1, 1);
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled) return;

    // Botón central alterna captura de mira 360° en primera persona
    if (e.button === 1 && this.cameraMode === 'first-person') {
      e.preventDefault();
      this.togglePointerLock();
      return;
    }

    if (this.scheme !== 'mouse-keyboard') return;

    // Clic izquierdo = Revés (pelota a la izquierda) · Clic derecho = Derecha (pelota a la derecha)
    let side: SwingSide | null = null;
    if (e.button === 0) {
      side = 'backhand';
    } else if (e.button === 2) {
      e.preventDefault();
      side = 'forehand';
    }
    if (!side) return;

    const shotType: ShotType = this.mouseAimY > 0.35 || e.altKey ? 'alta' : 'rasante';

    if (this.canChargeServe) {
      if (!this.serveCharging) {
        this.startServeCharge('mouse', shotType, side);
      }
    } else {
      this.pendingShot = { type: shotType, side };
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (this.serveCharging && this.serveChargeSource === 'mouse') {
      if (e.button === 0 || e.button === 2) {
        this.releaseServeCharge();
      }
    }
  }

  public sample(dt = 1 / 60): PlayerInput {
    const pad = gamepadManager.poll(this.deadzone);

    if (!this.enabled) {
      return {
        moveX: 0,
        moveZ: 0,
        aimX: 0,
        aimY: 0,
        effectHeld: false,
        shotRequest: null,
        serveCharging: false,
      };
    }

    if (pad.toggleCameraPressed) {
      this.callbacks.onToggleCamera?.();
    }
    if (pad.toggleSettingsPressed) {
      this.callbacks.onToggleSettings?.();
    }
    if (pad.centerCameraPressed && this.cameraMode === 'first-person') {
      this.resetFirstPersonLook();
    }

    // Actualizar rotación libre 360° en primera persona
    if (this.cameraMode === 'first-person') {
      const lookBackActive = this.keys.has('KeyR') || pad.lookBackHeld;
      const targetBlend = lookBackActive ? 1 : 0;
      this.fpLookBackBlend += (targetBlend - this.fpLookBackBlend) * Math.min(1, dt * 12);

      // Teclas Q / E giran continuamente 360°
      const turnLeft = this.keys.has('KeyQ') ? 1 : 0;
      const turnRight = this.keys.has('KeyE') ? 1 : 0;
      if (turnLeft !== turnRight) {
        this.fpYaw = wrapAngle(this.fpYaw + (turnLeft - turnRight) * 2.45 * dt);
      }

      // Stick derecho del mando gira libremente 360°
      if (pad.connected && pad.hasRightStickAim) {
        this.fpYaw = wrapAngle(this.fpYaw - pad.rawRightX * 2.8 * dt);
        this.fpPitch = clamp(this.fpPitch + pad.rawRightY * 2.0 * dt, -1.15, 1.15);
      }

      // Si no está bloqueado el mouse y el usuario no está usando Q/E/stick, permitir vistazo suave con cursor
      if (!this.pointerLocked && this.scheme === 'mouse-keyboard' && this.hasMousePos) {
        const glanceLimitYaw = 0.55;
        const targetYaw = -this.mouseNdcX * glanceLimitYaw;
        const targetPitch = clamp(0.06 + this.mouseNdcY * 0.35, -0.45, 0.55);
        // Solo si no giró manualmente fuera de la zona frontal
        if (Math.abs(this.fpYaw) < 0.72 && turnLeft === turnRight && !pad.hasRightStickAim) {
          this.fpYaw += (targetYaw - this.fpYaw) * Math.min(1, dt * 7.5);
          this.fpPitch += (targetPitch - this.fpPitch) * Math.min(1, dt * 7.5);
        }
      }
    }

    // Re-proyectar puntero 3D en cada frame para correspondencia exacta 1:1 aunque la cámara se mueva
    if (this.cameraMode === 'first-person' && this.pointerLocked) {
      const centerAim = this.aimResolvers.centerToAim?.();
      if (centerAim) {
        this.mouseAimX = centerAim.aimX;
        this.mouseAimY = centerAim.aimY;
      }
    } else if (this.scheme === 'mouse-keyboard' && this.hasMousePos) {
      const projected = this.aimResolvers.screenToAim?.(this.mouseNdcX, this.mouseNdcY);
      if (projected) {
        this.mouseAimX = projected.aimX;
        this.mouseAimY = projected.aimY;
      }
    }

    // Avanzar barra de potencia de saque si está cargando
    if (this.canChargeServe) {
      if (pad.shotRequest && !this.serveCharging) {
        this.startServeCharge('pad', pad.shotRequest, pad.swingSide ?? 'forehand');
      } else if (this.serveCharging && this.serveChargeSource === 'pad' && pad.shotJustReleased) {
        this.releaseServeCharge();
      }

      if (this.serveCharging) {
        this.serveChargeHoldSeconds += dt;
        this.serveCharge += this.serveChargeDir * 0.95 * dt;
        if (this.serveCharge >= 1.0) {
          this.serveCharge = 1.0;
          this.serveChargeDir = -1;
        } else if (this.serveCharge <= 0.15) {
          this.serveCharge = 0.15;
          this.serveChargeDir = 1;
        }
      }
    } else if (this.serveCharging) {
      this.cancelServeCharge();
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

    const pending = this.pendingShot;
    this.pendingShot = null;

    // Priorizar mando si está seleccionado O si el jugador lo está usando activamente (plug-and-play)
    const usePadMove =
      this.scheme === 'gamepad' ||
      (pad.connected && (Math.abs(pad.moveX) > 0.01 || Math.abs(pad.moveZ) > 0.01));
    const usePadAim =
      this.scheme === 'gamepad' || (pad.connected && pad.hasRightStickAim);

    let moveX =
      usePadMove && (Math.abs(pad.moveX) > 0.01 || this.scheme === 'gamepad')
        ? pad.moveX
        : keyMoveX;
    let moveZ =
      usePadMove && (Math.abs(pad.moveZ) > 0.01 || this.scheme === 'gamepad')
        ? pad.moveZ
        : keyMoveZ;

    // En primera persona, el movimiento WASD/stick se orienta según la dirección real de la cámara
    if (this.cameraMode === 'first-person') {
      const effYaw = wrapAngle(this.fpYaw + this.fpLookBackBlend * Math.PI);
      const cos = Math.cos(effYaw);
      const sin = Math.sin(effYaw);
      const worldMoveX = moveX * cos + moveZ * sin;
      const worldMoveZ = -moveX * sin + moveZ * cos;
      moveX = clamp(worldMoveX, -1, 1);
      moveZ = clamp(worldMoveZ, -1, 1);
    }

    const aimX =
      this.cameraMode === 'first-person' && this.pointerLocked
        ? this.mouseAimX
        : usePadAim && this.cameraMode !== 'first-person'
          ? pad.aimX
          : this.scheme === 'mouse-keyboard'
            ? this.mouseAimX
            : clamp(moveX * 0.85, -1, 1);
    const aimY =
      this.cameraMode === 'first-person' && this.pointerLocked
        ? this.mouseAimY
        : usePadAim && this.cameraMode !== 'first-person'
          ? pad.aimY
          : this.scheme === 'mouse-keyboard'
            ? this.mouseAimY
            : clamp(-moveZ * 0.55, -0.7, 0.8);

    const effectHeld = keyEffectHeld || pad.effectHeld;

    let shotRequest: ShotType | null = null;
    let swingSide: SwingSide | undefined;
    let servePower: number | undefined;

    if (pending) {
      shotRequest = pending.type;
      swingSide = pending.side;
      servePower = pending.servePower;
    } else if (!this.canChargeServe && pad.shotRequest) {
      shotRequest = pad.shotRequest;
      swingSide = pad.swingSide;
    }

    return {
      moveX,
      moveZ,
      aimX,
      aimY,
      effectHeld,
      shotRequest,
      swingSide,
      servePower,
      serveCharging: this.serveCharging,
    };
  }
}
