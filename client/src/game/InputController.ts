import {
  clamp,
  type AimWall,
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

export interface ProjectedCourtAim {
  aimX: number;
  aimY: number;
  aimWall: AimWall;
  aimWallZ: number;
}

export interface AimResolverCallbacks {
  screenToAim?: (
    ndcX: number,
    ndcY: number,
    playerZ: number,
    allowLeftWall: boolean,
  ) => ProjectedCourtAim | null;
  centerToAim?: (playerZ: number, allowLeftWall: boolean) => ProjectedCourtAim | null;
}

export interface ServeChargeState {
  charging: boolean;
  power: number;
  side: SwingSide;
  mode: 'serve' | 'rally';
}

export interface FirstPersonLookState {
  yaw: number;
  pitch: number;
  zoom: number;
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

  // Apuntado exacto con mouse (NDC -1..1 proyectado en 3D sobre frontis y pared izquierda)
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private hasMousePos = false;
  private mouseAimX = 0;
  private mouseAimY = 0;
  private mouseAimWall: AimWall = 'frontis';
  private mouseAimWallZ = 0;
  private localPlayerZ = 18.0;

  // Solicitud de golpe, salto y plancha/salvada pendiente
  private pendingShot: { type: ShotType; side?: SwingSide; shotPower?: number } | null = null;
  private pendingJump = false;
  private pendingDive = false;
  private localPlayerAirborne = false;
  private element: HTMLElement | null = null;
  private enabled = true;
  private callbacks: InputActionCallbacks = {};
  private aimResolvers: AimResolverCallbacks = {};

  // Estado universal de barra de carga de golpe (funciona en SAQUE y en RALLY)
  private canChargeServe = false;
  private canChargeRally = false;
  private charging = false;
  private chargeMode: 'serve' | 'rally' = 'serve';
  private chargePower = 0.16;
  private chargeDir = 1;
  private chargeHoldSeconds = 0;
  private chargeSide: SwingSide = 'forehand';
  private chargeType: ShotType = 'rasante';
  private chargeSource: 'mouse' | 'key' | 'pad' | null = null;
  private chargeKeyCode: string | null = null;
  private chargeMouseButton: number | null = null;

  // Cámara libre 360° (funciona tanto en 1P como orbitando en 3P)
  private camYaw = 0;
  private camPitch = 0.06;
  private camZoom = 10.5;
  private lookBackBlend = 0;
  private pointerLocked = false;
  private middleDragging = false;

  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private onMouseMoveBound = (e: MouseEvent) => this.handleMouseMove(e);
  private onMouseDownBound = (e: MouseEvent) => this.handleMouseDown(e);
  private onMouseUpBound = (e: MouseEvent) => this.handleMouseUp(e);
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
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
    this.middleDragging = false;
    this.pendingJump = false;
    this.pendingDive = false;
    this.cancelCharge();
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
    if (document.pointerLockElement === this.element) {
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

  public setChargeContext(
    canChargeServe: boolean,
    canChargeRally: boolean,
    playerZ = 18.0,
    isAirborne = false,
  ): void {
    this.canChargeServe = canChargeServe;
    this.canChargeRally = canChargeRally;
    this.localPlayerZ = playerZ;
    this.localPlayerAirborne = isAirborne;
    if (this.charging) {
      if (isAirborne) {
        this.cancelCharge();
      } else if (this.chargeMode === 'serve' && !canChargeServe) {
        this.cancelCharge();
      } else if (this.chargeMode === 'rally' && !canChargeRally) {
        this.cancelCharge();
      }
    }
  }

  public setServeContext(canChargeServe: boolean): void {
    this.setChargeContext(canChargeServe, this.canChargeRally, this.localPlayerZ);
  }

  public getServeChargeState(): ServeChargeState {
    return {
      charging: this.charging,
      power: this.chargePower,
      side: this.chargeSide,
      mode: this.chargeMode,
    };
  }

  public resetFirstPersonLook(): void {
    this.camYaw = 0;
    this.camPitch = 0.06;
    this.camZoom = 10.5;
    this.lookBackBlend = 0;
  }

  public togglePointerLock(): void {
    if (!this.element) return;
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
    const effYaw = wrapAngle(this.camYaw + this.lookBackBlend * Math.PI);
    return {
      yaw: effYaw,
      pitch: this.camPitch,
      zoom: this.camZoom,
      pointerLocked: this.pointerLocked,
      lookingBack: this.lookBackBlend > 0.35 || Math.abs(effYaw) > Math.PI * 0.62,
    };
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.pendingShot = null;
      this.pendingJump = false;
      this.pendingDive = false;
      this.middleDragging = false;
      this.cancelCharge();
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
    el.addEventListener('wheel', this.onWheelBound, { passive: false });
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
      this.element.removeEventListener('wheel', this.onWheelBound);
      this.element.removeEventListener('contextmenu', this.onContextMenuBound);
      this.element = null;
    }
    this.keys.clear();
    this.pendingJump = false;
    this.pendingDive = false;
    this.middleDragging = false;
    this.cancelCharge();
  }

  public triggerShot(type: ShotType, side?: SwingSide): void {
    if (!this.enabled) return;
    this.pendingShot = {
      type,
      side,
      shotPower: this.canChargeServe ? 0.68 : 0.64,
    };
  }

  private startCharge(
    mode: 'serve' | 'rally',
    source: 'mouse' | 'key' | 'pad',
    type: ShotType,
    side: SwingSide,
    keyCode?: string,
    mouseButton?: number,
  ): void {
    this.charging = true;
    this.chargeMode = mode;
    this.chargePower = mode === 'serve' ? 0.15 : 0.16;
    this.chargeDir = 1;
    this.chargeHoldSeconds = 0;
    this.chargeSide = side;
    this.chargeType = type;
    this.chargeSource = source;
    this.chargeKeyCode = keyCode ?? null;
    this.chargeMouseButton = mouseButton ?? null;
  }

  private releaseCharge(): void {
    if (!this.charging) return;
    const quickTapPower = this.chargeMode === 'serve' ? 0.58 : 0.56;
    const power = this.chargeHoldSeconds < 0.08 ? quickTapPower : this.chargePower;
    const resolvedType =
      this.chargeSource === 'mouse'
        ? this.mouseAimY > 0.35
          ? 'alta'
          : this.chargeType
        : this.chargeType;
    this.pendingShot = {
      type: resolvedType,
      side: this.chargeSide,
      shotPower: clamp(power, 0.06, 1.0),
    };
    this.cancelCharge();
  }

  private cancelCharge(): void {
    this.charging = false;
    this.chargeHoldSeconds = 0;
    this.chargeSource = null;
    this.chargeKeyCode = null;
    this.chargeMouseButton = null;
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.enabled || this.cameraMode !== 'third-person') return;
    e.preventDefault();
    this.camZoom = clamp(this.camZoom + Math.sign(e.deltaY) * 0.85, 6.8, 16.0);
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

    // Espacio = Saltar (consume 50% de estamina y habilita Remate Aéreo con ambas manos)
    if (code === 'Space') {
      if (this.charging) this.cancelCharge();
      this.pendingJump = true;
      return;
    }

    // C = Salvar la pelota / plancha al suelo (evita Ctrl+W y atajos del navegador)
    if (code === 'KeyC') {
      if (this.charging) this.cancelCharge();
      this.pendingDive = true;
      return;
    }

    // Cámara libre 360° disponible en 1P y en 3P
    if (code === 'KeyF') {
      this.togglePointerLock();
      return;
    }
    if (code === 'KeyY') {
      this.resetFirstPersonLook();
      return;
    }

    let shot: { type: ShotType; side: SwingSide } | null = null;
    if (code === 'Digit1' || code === 'KeyJ' || code === 'KeyZ') {
      shot = { type: 'rasante', side: 'backhand' };
    } else if (code === 'Digit2' || code === 'KeyK' || code === 'KeyX') {
      shot = { type: 'rasante', side: 'forehand' };
    } else if (code === 'Digit3' || code === 'KeyU') {
      shot = { type: 'alta', side: 'forehand' };
    }

    if (shot) {
      if (this.localPlayerAirborne) {
        // En el aire el remate se dispara al instante (sin carga) para timing preciso
        this.pendingShot = { type: shot.type, side: shot.side, shotPower: 1.0 };
      } else if (this.canChargeServe) {
        if (!this.charging) {
          this.startCharge('serve', 'key', shot.type, shot.side, code);
        }
      } else if (this.canChargeRally) {
        if (!this.charging) {
          this.startCharge('rally', 'key', shot.type, shot.side, code);
        } else if (this.chargeSource === 'key') {
          this.chargeSide = shot.side;
          this.chargeType = shot.type;
          this.chargeKeyCode = code;
        }
      } else {
        this.pendingShot = shot;
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (
      this.charging &&
      this.chargeSource === 'key' &&
      this.chargeKeyCode === e.code
    ) {
      this.releaseCharge();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.element) return;

    if (this.pointerLocked || this.middleDragging) {
      const rotSpeed = 0.0028 * this.sensitivity;
      this.camYaw = wrapAngle(this.camYaw - e.movementX * rotSpeed);
      this.camPitch = clamp(
        this.camPitch - e.movementY * rotSpeed,
        this.cameraMode === 'first-person' ? -1.15 : -0.65,
        this.cameraMode === 'first-person' ? 1.15 : 0.65,
      );
      return;
    }

    if (this.scheme !== 'mouse-keyboard') return;
    const rect = this.element.getBoundingClientRect();
    this.mouseNdcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.mouseNdcY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
    this.hasMousePos = true;

    const projected = this.aimResolvers.screenToAim?.(
      this.mouseNdcX,
      this.mouseNdcY,
      this.localPlayerZ,
      !this.canChargeServe,
    );
    if (projected) {
      this.mouseAimX = projected.aimX;
      this.mouseAimY = projected.aimY;
      this.mouseAimWall = projected.aimWall;
      this.mouseAimWallZ = projected.aimWallZ;
    } else if (this.cameraMode !== 'first-person') {
      this.mouseAimX = clamp(this.mouseNdcX, -1, 1);
      this.mouseAimY = clamp(this.mouseNdcY, -1, 1);
      this.mouseAimWall = 'frontis';
      this.mouseAimWallZ = 0;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled) return;

    // Botón central: en 1P alterna cámara libre 360°; en 3P permite arrastrar la cámara libremente
    if (e.button === 1) {
      e.preventDefault();
      if (this.cameraMode === 'first-person') {
        this.togglePointerLock();
      } else {
        this.middleDragging = true;
      }
      return;
    }

    if (this.scheme !== 'mouse-keyboard') return;

    // Clic izquierdo = Revés (lado izquierdo) · Clic derecho = Derecha (lado derecho)
    let side: SwingSide | null = null;
    if (e.button === 0) {
      side = 'backhand';
    } else if (e.button === 2) {
      e.preventDefault();
      side = 'forehand';
    }
    if (!side) return;

    const shotType: ShotType = this.mouseAimY > 0.35 || e.altKey ? 'alta' : 'rasante';

    if (this.localPlayerAirborne) {
      // Remate aéreo inmediato al hacer clic en el aire (Derecha o Revés)
      this.pendingShot = { type: 'rasante', side, shotPower: 1.0 };
    } else if (this.canChargeServe) {
      if (!this.charging) {
        this.startCharge('serve', 'mouse', shotType, side, undefined, e.button);
      }
    } else if (this.canChargeRally) {
      if (!this.charging) {
        this.startCharge('rally', 'mouse', shotType, side, undefined, e.button);
      } else if (this.chargeSource === 'mouse') {
        this.chargeSide = side;
        this.chargeType = shotType;
        this.chargeMouseButton = e.button;
      }
    } else {
      this.pendingShot = { type: shotType, side, shotPower: 0.56 };
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 1) {
      this.middleDragging = false;
    }
    if (this.charging && this.chargeSource === 'mouse') {
      if (this.chargeMouseButton === null || e.button === this.chargeMouseButton) {
        this.releaseCharge();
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
        aimWall: 'frontis',
        aimWallZ: 0,
        sprintHeld: false,
        jumpRequested: false,
        diveRequested: false,
        effectHeld: false,
        shotRequest: null,
        serveCharging: false,
        chargeActive: false,
        chargeLevel: 0,
      };
    }

    if (pad.toggleCameraPressed) {
      this.callbacks.onToggleCamera?.();
    }
    if (pad.toggleSettingsPressed) {
      this.callbacks.onToggleSettings?.();
    }
    if (pad.centerCameraPressed) {
      this.resetFirstPersonLook();
    }

    // Cámara libre 360° activa tanto en 1P como en 3P
    const lookBackActive = this.keys.has('KeyR') || pad.lookBackHeld;
    const targetBlend = lookBackActive ? 1 : 0;
    this.lookBackBlend += (targetBlend - this.lookBackBlend) * Math.min(1, dt * 12);

    const turnLeft = this.keys.has('KeyQ') ? 1 : 0;
    const turnRight = this.keys.has('KeyE') ? 1 : 0;
    if (turnLeft !== turnRight) {
      this.camYaw = wrapAngle(this.camYaw + (turnLeft - turnRight) * 2.45 * dt);
    }

    if (this.cameraMode === 'first-person') {
      if (pad.connected && pad.hasRightStickAim) {
        this.camYaw = wrapAngle(this.camYaw - pad.rawRightX * 2.8 * dt);
        this.camPitch = clamp(this.camPitch + pad.rawRightY * 2.0 * dt, -1.15, 1.15);
      }

      if (!this.pointerLocked && this.scheme === 'mouse-keyboard' && this.hasMousePos) {
        // Giro suave más amplio (±55°) para poder mirar y apuntar directo a la pared izquierda sin pulsar teclas extra
        const glanceLimitYaw = 0.95;
        const targetYaw = -this.mouseNdcX * glanceLimitYaw;
        const targetPitch = clamp(0.06 + this.mouseNdcY * 0.42, -0.55, 0.65);
        if (Math.abs(this.camYaw) < 1.05 && turnLeft === turnRight && !pad.hasRightStickAim) {
          this.camYaw += (targetYaw - this.camYaw) * Math.min(1, dt * 7.5);
          this.camPitch += (targetPitch - this.camPitch) * Math.min(1, dt * 7.5);
        }
      }
    }

    // Re-proyectar puntero 3D sobre frontis y pared izquierda en cada frame
    const allowLeftWall = !this.canChargeServe;
    if (this.pointerLocked) {
      const centerAim = this.aimResolvers.centerToAim?.(this.localPlayerZ, allowLeftWall);
      if (centerAim) {
        this.mouseAimX = centerAim.aimX;
        this.mouseAimY = centerAim.aimY;
        this.mouseAimWall = centerAim.aimWall;
        this.mouseAimWallZ = centerAim.aimWallZ;
      }
    } else if (this.scheme === 'mouse-keyboard' && this.hasMousePos) {
      const projected = this.aimResolvers.screenToAim?.(
        this.mouseNdcX,
        this.mouseNdcY,
        this.localPlayerZ,
        allowLeftWall,
      );
      if (projected) {
        this.mouseAimX = projected.aimX;
        this.mouseAimY = projected.aimY;
        this.mouseAimWall = projected.aimWall;
        this.mouseAimWallZ = projected.aimWallZ;
      }
    }

    // Barra de carga de golpe (Saque o Rally) con Gamepad + avance continuo
    if (!this.localPlayerAirborne && (this.canChargeServe || this.canChargeRally)) {
      const activeMode: 'serve' | 'rally' = this.canChargeServe ? 'serve' : 'rally';
      if (pad.shotRequest && !this.charging) {
        this.startCharge(activeMode, 'pad', pad.shotRequest, pad.swingSide ?? 'forehand');
      } else if (this.charging && this.chargeSource === 'pad') {
        if (
          pad.shotHeld &&
          pad.shotHeldSide &&
          pad.shotHeldSide !== this.chargeSide &&
          activeMode === 'rally'
        ) {
          this.chargeSide = pad.shotHeldSide;
        }
        if (pad.shotJustReleased && !pad.shotHeld) {
          this.releaseCharge();
        }
      }

      if (this.charging) {
        this.chargeHoldSeconds += dt;
        if (this.chargeMode === 'serve') {
          this.chargePower += this.chargeDir * 0.95 * dt;
          if (this.chargePower >= 1.0) {
            this.chargePower = 1.0;
            this.chargeDir = -1;
          } else if (this.chargePower <= 0.15) {
            this.chargePower = 0.15;
            this.chargeDir = 1;
          }
        } else {
          if (this.chargePower < 1.0 && this.chargeDir > 0) {
            this.chargePower = Math.min(1.0, this.chargePower + 1.52 * dt);
            if (this.chargePower >= 1.0) this.chargeDir = -1;
          } else {
            this.chargePower += this.chargeDir * 0.45 * dt;
            if (this.chargePower <= 0.88) {
              this.chargePower = 0.88;
              this.chargeDir = 1;
            } else if (this.chargePower >= 1.0) {
              this.chargePower = 1.0;
              this.chargeDir = -1;
            }
          }
        }
      }
    } else if (this.charging) {
      this.cancelCharge();
    }

    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');

    const keyMoveX = (right ? 1 : 0) - (left ? 1 : 0);
    const keyMoveZ = (down ? 1 : 0) - (up ? 1 : 0);
    // Shift = Correr (Sprint) · Espacio = Saltar/Remate · G / L = Efecto + (Cortada)
    const keySprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const keyEffectHeld = this.keys.has('KeyG') || this.keys.has('KeyL');

    const pending = this.pendingShot;
    this.pendingShot = null;
    const jumpRequested = this.pendingJump || pad.jumpPressed;
    this.pendingJump = false;
    const diveRequested = this.pendingDive || pad.divePressed;
    this.pendingDive = false;
    if ((jumpRequested || diveRequested) && this.charging) {
      this.cancelCharge();
    }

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

    // Orientar movimiento según cámara en 1P o cuando la cámara 3P está girada/orbitada
    const effYaw = wrapAngle(this.camYaw + this.lookBackBlend * Math.PI);
    if (this.cameraMode === 'first-person' || Math.abs(effYaw) > 0.15) {
      const cos = Math.cos(effYaw);
      const sin = Math.sin(effYaw);
      const worldMoveX = moveX * cos + moveZ * sin;
      const worldMoveZ = -moveX * sin + moveZ * cos;
      moveX = clamp(worldMoveX, -1, 1);
      moveZ = clamp(worldMoveZ, -1, 1);
    }

    let aimX: number;
    let aimY: number;
    let aimWall: AimWall = 'frontis';
    let aimWallZ = 0;

    if (this.pointerLocked) {
      aimX = this.mouseAimX;
      aimY = this.mouseAimY;
      aimWall = this.mouseAimWall;
      aimWallZ = this.mouseAimWallZ;
    } else if (usePadAim && this.cameraMode !== 'first-person') {
      aimX = pad.aimX;
      aimY = pad.aimY;
      // En mando, empujar el stick derecho a fondo a la izquierda apunta a la pared izquierda (dos paredes)
      if (allowLeftWall && pad.rawRightX < -0.88 && this.localPlayerZ > 3.0) {
        aimWall = 'left_wall';
        aimWallZ = clamp(
          2.2 + ((1 - clamp(pad.rawRightY, -1, 1)) * 0.5) * Math.min(10.0, this.localPlayerZ - 2.6),
          1.2,
          Math.max(1.6, this.localPlayerZ - 1.2),
        );
      }
    } else if (this.scheme === 'mouse-keyboard') {
      aimX = this.mouseAimX;
      aimY = this.mouseAimY;
      aimWall = this.mouseAimWall;
      aimWallZ = this.mouseAimWallZ;
    } else {
      aimX = clamp(moveX * 0.85, -1, 1);
      aimY = clamp(-moveZ * 0.55, -0.7, 0.8);
    }

    const sprintHeld = keySprintHeld || pad.sprintHeld;
    const effectHeld = keyEffectHeld || pad.effectHeld;

    let shotRequest: ShotType | null = null;
    let swingSide: SwingSide | undefined = this.charging ? this.chargeSide : undefined;
    let shotPower: number | undefined;

    if (pending) {
      shotRequest = pending.type;
      swingSide = pending.side;
      shotPower = pending.shotPower;
    } else if (this.localPlayerAirborne && pad.shotRequest) {
      shotRequest = 'rasante';
      swingSide = pad.swingSide;
      shotPower = 1.0;
    } else if (!this.canChargeServe && !this.canChargeRally && pad.shotRequest) {
      shotRequest = pad.shotRequest;
      swingSide = pad.swingSide;
    }

    return {
      moveX,
      moveZ,
      aimX,
      aimY,
      aimWall: allowLeftWall ? aimWall : 'frontis',
      aimWallZ: allowLeftWall ? aimWallZ : 0,
      sprintHeld,
      jumpRequested,
      diveRequested,
      effectHeld,
      shotRequest,
      swingSide,
      shotPower,
      chargeActive: this.charging,
      chargeLevel: this.charging ? this.chargePower : 0,
      servePower: this.canChargeServe ? shotPower : undefined,
      serveCharging: this.charging && this.chargeMode === 'serve',
    };
  }
}
