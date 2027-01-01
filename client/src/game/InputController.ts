import {
  clamp,
  type AimWall,
  type CameraMode,
  type ControlScheme,
  type PlayerInput,
  type ShotType,
  type SwingSide,
} from '@frontenis/shared';
import {
  cloneDefaultBindings,
  DEFAULT_CONTROL_BINDINGS,
  getBinding,
  type ControlAction,
  type ControlBindings,
  type InputBinding,
  type PcInputAtom,
} from '../lib/controls';
import { gamepadManager } from './GamepadManager';

export interface InputActionCallbacks {
  onToggleCamera?: () => void;
  onToggleSettings?: () => void;
  onToggleHelp?: () => void;
  onFreeLookChange?: (enabled: boolean) => void;
}

export interface ProjectedCourtAim {
  aimX: number;
  aimY: number;
  aimWall: AimWall;
  aimWallZ: number;
  aimDirX?: number;
  aimDirY?: number;
  aimDirZ?: number;
}

export interface AimResolverCallbacks {
  screenToAim?: (
    ndcX: number,
    ndcY: number,
    playerZ: number,
    allowLeftWall: boolean,
    allowFreeAim?: boolean,
    playerPos?: { x: number; y: number; z: number },
  ) => ProjectedCourtAim | null;
  centerToAim?: (
    playerZ: number,
    allowLeftWall: boolean,
    allowFreeAim?: boolean,
    playerPos?: { x: number; y: number; z: number },
  ) => ProjectedCourtAim | null;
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
  private mouseButtons = new Set<number>();
  private scheme: ControlScheme;
  private bindings: ControlBindings = cloneDefaultBindings();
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
  private mouseAimDirX = 0;
  private mouseAimDirY = 0;
  private mouseAimDirZ = -1;
  private localPlayerX = 5.0;
  private localPlayerY = 0;
  private localPlayerZ = 18.0;

  // Indica que el jugador usó el stick derecho del mando para mover la vista/mira
  private padAimActive = false;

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
  private chargeSource: 'mouse' | 'key' | 'pad' | 'touch' | null = null;
  private chargeKeyCode: string | null = null;
  private chargeMouseButton: number | null = null;
  private chargeBinding: InputBinding | null = null;

  // Estado de controles táctiles (móvil / tablet)
  private touchActive = false;
  private touchModeEnabled = false;
  private lastTouchTime = 0;
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprintHeld = false;
  private touchEffectHeld = false;
  private touchLookBackHeld = false;
  private touchAimActive = false;
  private touchNdcX = 0;
  private touchNdcY = 0;
  private touchAimX = 0;
  private touchAimY = 0;
  private touchAimWall: AimWall = 'frontis';
  private touchAimWallZ = 0;
  private touchAimDirX = 0;
  private touchAimDirY = 0;
  private touchAimDirZ = -1;

  // Cámara libre 360° (funciona tanto en 1P como orbitando en 3P)
  private camYaw = 0;
  private camPitch = 0.06;
  private camZoom = 10.5;
  private lookBackBlend = 0;
  private pointerLocked = false;
  private freeLookEnabled = false;
  private exitingPointerLockInternally = false;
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
    const wasLocked = this.pointerLocked;
    const nowLocked = document.pointerLockElement === this.element;
    this.pointerLocked = nowLocked;
    if (nowLocked) {
      this.exitingPointerLockInternally = false;
    } else if (wasLocked) {
      const internal = this.exitingPointerLockInternally;
      this.exitingPointerLockInternally = false;
      // Si el usuario salió manualmente (ej. Esc en juego activo), desactivar cámara libre persistente
      if (!internal && this.enabled && this.freeLookEnabled) {
        this.freeLookEnabled = false;
        this.callbacks.onFreeLookChange?.(false);
      }
    }
  };
  private onTouchStartWindowBound = () => {
    this.lastTouchTime = performance.now();
    // Si el mando está activo como prioridad, no dejar que un toque incidental en UI/móvil secuestre la mira
    if (!this.touchModeEnabled || this.scheme === 'gamepad') return;
    this.touchActive = true;
    this.hasMousePos = false;
  };
  private onBlurBound = () => {
    this.keys.clear();
    this.mouseButtons.clear();
    this.middleDragging = false;
    this.pendingJump = false;
    this.pendingDive = false;
    this.clearTouchState();
    this.cancelCharge();
  };

  constructor(
    scheme: ControlScheme,
    sensitivity = 1.0,
    deadzone = 0.16,
    bindings?: ControlBindings,
  ) {
    this.scheme = scheme;
    this.sensitivity = sensitivity;
    this.deadzone = deadzone;
    if (bindings) this.bindings = bindings;
  }

  public setScheme(scheme: ControlScheme): void {
    this.scheme = scheme;
    if (scheme === 'gamepad') {
      this.touchActive = false;
      this.touchAimActive = false;
      this.hasMousePos = false;
      this.padAimActive = true;
    }
  }

  public setTouchMode(active: boolean): void {
    this.touchModeEnabled = active;
    if (active) {
      this.touchActive = true;
      this.hasMousePos = false;
    } else {
      this.touchActive = false;
      this.touchAimActive = false;
      this.clearTouchState();
    }
  }

  public setBindings(bindings: ControlBindings): void {
    this.bindings = bindings;
  }

  private getActiveBind(action: ControlAction): InputBinding | undefined {
    return getBinding(this.bindings, this.scheme, action);
  }

  private isKeyBoundAnywhere(code: string): boolean {
    const schemeBinds = this.bindings[this.scheme];
    for (const b of Object.values(schemeBinds)) {
      if (b?.kind === 'key' && b.code === code) return true;
      if (
        b?.kind === 'combo' &&
        ((b.first.kind === 'key' && b.first.code === code) ||
          (b.second.kind === 'key' && b.second.code === code))
      ) {
        return true;
      }
    }
    return false;
  }

  private isMouseBoundAnywhere(button: number): boolean {
    const schemeBinds = this.bindings[this.scheme];
    for (const b of Object.values(schemeBinds)) {
      if (b?.kind === 'mouse' && b.button === button) return true;
      if (
        b?.kind === 'combo' &&
        ((b.first.kind === 'mouse' && b.first.button === button) ||
          (b.second.kind === 'mouse' && b.second.button === button))
      ) {
        return true;
      }
    }
    return false;
  }

  private matchesPcAtomKey(atom: PcInputAtom, code: string): boolean {
    if (atom.kind !== 'key') return false;
    if (atom.code === code) return true;
    if (atom.code === 'ShiftLeft' && code === 'ShiftRight' && !this.isKeyBoundAnywhere('ShiftRight')) {
      return true;
    }
    return false;
  }

  private matchesPcAtomMouse(atom: PcInputAtom, button: number): boolean {
    return atom.kind === 'mouse' && atom.button === button;
  }

  private isPcAtomHeld(atom: PcInputAtom): boolean {
    if (atom.kind === 'key') {
      if (this.keys.has(atom.code)) return true;
      if (
        atom.code === 'ShiftLeft' &&
        this.keys.has('ShiftRight') &&
        !this.isKeyBoundAnywhere('ShiftRight')
      ) {
        return true;
      }
      return false;
    }
    return this.scheme === 'mouse-keyboard' && this.mouseButtons.has(atom.button);
  }

  private isBindingHeld(b?: InputBinding | null): boolean {
    if (!b) return false;
    if (b.kind === 'key' || b.kind === 'mouse') return this.isPcAtomHeld(b);
    if (b.kind === 'combo') return this.isPcAtomHeld(b.first) && this.isPcAtomHeld(b.second);
    return false;
  }

  private matchesKey(action: ControlAction, code: string): boolean {
    const b = this.getActiveBind(action);
    if (b?.kind !== 'key') return false;
    return this.matchesPcAtomKey(b, code);
  }

  private matchesMouse(action: ControlAction, button: number): boolean {
    const b = this.getActiveBind(action);
    return b?.kind === 'mouse' && b.button === button;
  }

  private matchesComboKey(action: ControlAction, code: string): boolean {
    const b = this.getActiveBind(action);
    if (b?.kind !== 'combo') return false;
    return (
      (this.matchesPcAtomKey(b.first, code) && this.isPcAtomHeld(b.second)) ||
      (this.matchesPcAtomKey(b.second, code) && this.isPcAtomHeld(b.first))
    );
  }

  private matchesComboMouse(action: ControlAction, button: number): boolean {
    if (this.scheme !== 'mouse-keyboard') return false;
    const b = this.getActiveBind(action);
    if (b?.kind !== 'combo') return false;
    return (
      (this.matchesPcAtomMouse(b.first, button) && this.isPcAtomHeld(b.second)) ||
      (this.matchesPcAtomMouse(b.second, button) && this.isPcAtomHeld(b.first))
    );
  }

  private isAtomConsumedByActiveCombo(atom: PcInputAtom): boolean {
    const defaults = DEFAULT_CONTROL_BINDINGS[this.scheme];
    for (const act of Object.keys(defaults) as ControlAction[]) {
      const b = this.getActiveBind(act);
      if (b?.kind !== 'combo') continue;
      if (this.isPcAtomHeld(b.first) && this.isPcAtomHeld(b.second)) {
        const matchesFirst =
          atom.kind === 'key'
            ? this.matchesPcAtomKey(b.first, atom.code)
            : this.matchesPcAtomMouse(b.first, atom.button);
        const matchesSecond =
          atom.kind === 'key'
            ? this.matchesPcAtomKey(b.second, atom.code)
            : this.matchesPcAtomMouse(b.second, atom.button);
        if (matchesFirst || matchesSecond) return true;
      }
    }
    return false;
  }

  private isActionHeld(action: ControlAction): boolean {
    const b = this.getActiveBind(action);
    if (!b) return false;
    if (b.kind === 'combo') {
      return this.isPcAtomHeld(b.first) && this.isPcAtomHeld(b.second);
    }
    if (b.kind === 'key' || b.kind === 'mouse') {
      if (this.isAtomConsumedByActiveCombo(b)) return false;
      return this.isPcAtomHeld(b);
    }
    return false;
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.resetFirstPersonLook();
    if (!this.freeLookEnabled && document.pointerLockElement === this.element) {
      this.exitPointerLockInternal();
    }
  }

  public setFreeLookEnabled(enabled: boolean): void {
    this.freeLookEnabled = enabled;
    if (!enabled && this.element && document.pointerLockElement === this.element) {
      this.exitPointerLockInternal();
    } else if (enabled && this.enabled && !this.pointerLocked && !this.touchModeEnabled) {
      this.requestPointerLockSafe();
    }
  }

  private requestPointerLockSafe(): void {
    if (!this.element || this.touchModeEnabled) return;
    if (document.pointerLockElement === this.element) return;
    try {
      const maybePromise = this.element.requestPointerLock?.() as unknown;
      if (
        maybePromise &&
        typeof maybePromise === 'object' &&
        'catch' in maybePromise &&
        typeof (maybePromise as Promise<void>).catch === 'function'
      ) {
        (maybePromise as Promise<void>).catch(() => {
          // Navegador requiere gesto del usuario; se reintentará en el siguiente clic/tecla
        });
      }
    } catch {
      // Navegador no soporta pointer lock o lo bloqueó
    }
  }

  private exitPointerLockInternal(): void {
    if (!this.element || document.pointerLockElement !== this.element) return;
    this.exitingPointerLockInternally = true;
    try {
      document.exitPointerLock?.();
    } catch {
      this.exitingPointerLockInternally = false;
    }
  }

  public releasePointerLockForUi(): void {
    this.exitPointerLockInternal();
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
    if (document.pointerLockElement === this.element) {
      this.freeLookEnabled = false;
      this.callbacks.onFreeLookChange?.(false);
      this.exitPointerLockInternal();
    } else {
      this.freeLookEnabled = true;
      this.callbacks.onFreeLookChange?.(true);
      this.requestPointerLockSafe();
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

  public setEnabled(enabled: boolean, releasePointerLock = true): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.pendingShot = null;
      this.pendingJump = false;
      this.pendingDive = false;
      this.middleDragging = false;
      this.clearTouchState();
      this.cancelCharge();
      if (releasePointerLock) {
        this.exitPointerLockInternal();
      }
    } else if (this.freeLookEnabled && !this.pointerLocked && !this.touchModeEnabled) {
      this.requestPointerLockSafe();
    }
  }

  public attach(el: HTMLElement): void {
    this.element = el;
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('touchstart', this.onTouchStartWindowBound, { passive: true });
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
    window.removeEventListener('touchstart', this.onTouchStartWindowBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    if (this.element) {
      this.element.removeEventListener('mousemove', this.onMouseMoveBound);
      this.element.removeEventListener('mousedown', this.onMouseDownBound);
      this.element.removeEventListener('wheel', this.onWheelBound);
      this.element.removeEventListener('contextmenu', this.onContextMenuBound);
      this.element = null;
    }
    this.keys.clear();
    this.mouseButtons.clear();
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

  public setTouchMove(x: number, z: number): void {
    this.touchActive = true;
    this.touchMoveX = clamp(x, -1, 1);
    this.touchMoveZ = clamp(z, -1, 1);
  }

  public setTouchSprint(held: boolean): void {
    this.touchActive = true;
    this.touchSprintHeld = held;
  }

  public setTouchEffect(held: boolean): void {
    this.touchActive = true;
    this.touchEffectHeld = held;
  }

  public setTouchLookBack(held: boolean): void {
    this.touchActive = true;
    this.touchLookBackHeld = held;
  }

  public triggerTouchJump(): void {
    if (!this.enabled) return;
    this.touchActive = true;
    if (this.charging) this.cancelCharge();
    this.pendingJump = true;
  }

  public triggerTouchDive(): void {
    if (!this.enabled) return;
    this.touchActive = true;
    if (this.charging) this.cancelCharge();
    this.pendingDive = true;
  }

  public startTouchShot(type: ShotType, side: SwingSide): void {
    if (!this.enabled) return;
    this.touchActive = true;
    if (this.localPlayerAirborne) {
      this.pendingShot = { type: 'rasante', side, shotPower: 1.0 };
      return;
    }
    if (this.canChargeServe) {
      if (!this.charging) {
        this.startCharge('serve', 'touch', type, side);
      }
    } else if (this.canChargeRally) {
      if (!this.charging) {
        this.startCharge('rally', 'touch', type, side);
      } else if (this.chargeSource === 'touch') {
        this.chargeSide = side;
        this.chargeType = type;
      }
    } else {
      this.pendingShot = { type, side, shotPower: 0.62 };
    }
  }

  public releaseTouchShot(side?: SwingSide): void {
    if (this.charging && this.chargeSource === 'touch') {
      if (!side || this.chargeSide === side) {
        this.releaseCharge();
      }
    }
  }

  public cancelTouchShot(): void {
    if (this.charging && this.chargeSource === 'touch') {
      this.cancelCharge();
    }
  }

  public setLocalPlayerPos(x: number, y: number, z: number): void {
    this.localPlayerX = x;
    this.localPlayerY = y;
    this.localPlayerZ = z;
  }

  private getLocalPlayerPos(): { x: number; y: number; z: number } {
    return { x: this.localPlayerX, y: this.localPlayerY, z: this.localPlayerZ };
  }

  private isFreeCamActive(): boolean {
    const effYaw = wrapAngle(this.camYaw + this.lookBackBlend * Math.PI);
    return (
      this.pointerLocked ||
      this.freeLookEnabled ||
      this.cameraMode === 'first-person' ||
      Math.abs(effYaw) > 0.08 ||
      Math.abs(this.camPitch - 0.06) > 0.08
    );
  }

  private applyProjectedMouseAim(projected: ProjectedCourtAim): void {
    this.mouseAimX = projected.aimX;
    this.mouseAimY = projected.aimY;
    this.mouseAimWall = projected.aimWall;
    this.mouseAimWallZ = projected.aimWallZ;
    if (projected.aimWall === 'free') {
      this.mouseAimDirX = projected.aimDirX ?? 0;
      this.mouseAimDirY = projected.aimDirY ?? 0;
      this.mouseAimDirZ = projected.aimDirZ ?? -1;
    } else {
      this.mouseAimDirX = 0;
      this.mouseAimDirY = 0;
      this.mouseAimDirZ = -1;
    }
  }

  private applyProjectedTouchAim(projected: ProjectedCourtAim): void {
    this.touchAimX = projected.aimX;
    this.touchAimY = projected.aimY;
    this.touchAimWall = projected.aimWall;
    this.touchAimWallZ = projected.aimWallZ;
    if (projected.aimWall === 'free') {
      this.touchAimDirX = projected.aimDirX ?? 0;
      this.touchAimDirY = projected.aimDirY ?? 0;
      this.touchAimDirZ = projected.aimDirZ ?? -1;
    } else {
      this.touchAimDirX = 0;
      this.touchAimDirY = 0;
      this.touchAimDirZ = -1;
    }
  }

  public setTouchAimScreen(clientX: number, clientY: number): void {
    if (!this.enabled || !this.element) return;
    this.touchActive = true;
    this.padAimActive = false;
    const rect = this.element.getBoundingClientRect();
    this.touchNdcX = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1, 1);
    this.touchNdcY = clamp(1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2, -1, 1);
    this.touchAimActive = true;

    const projected = this.aimResolvers.screenToAim?.(
      this.touchNdcX,
      this.touchNdcY,
      this.localPlayerZ,
      !this.canChargeServe,
      this.isFreeCamActive(),
      this.getLocalPlayerPos(),
    );
    if (projected) {
      this.applyProjectedTouchAim(projected);
    } else {
      this.touchAimX = clamp(this.touchNdcX, -1, 1);
      this.touchAimY = clamp(this.touchNdcY, -1, 1);
      this.touchAimWall = 'frontis';
      this.touchAimWallZ = 0;
      this.touchAimDirX = 0;
      this.touchAimDirY = 0;
      this.touchAimDirZ = -1;
    }
  }

  public addTouchCameraDelta(dx: number, dy: number): void {
    if (!this.enabled) return;
    this.touchActive = true;
    this.touchAimActive = false;
    const rotSpeed = 0.0052 * this.sensitivity;
    this.camYaw = wrapAngle(this.camYaw - dx * rotSpeed);
    this.camPitch = clamp(
      this.camPitch - dy * rotSpeed,
      this.cameraMode === 'first-person' ? -1.15 : -0.65,
      this.cameraMode === 'first-person' ? 1.15 : 0.65,
    );
  }

  public clearTouchState(): void {
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprintHeld = false;
    this.touchEffectHeld = false;
    this.touchLookBackHeld = false;
    if (this.chargeSource === 'touch') {
      this.cancelCharge();
    }
  }

  private startCharge(
    mode: 'serve' | 'rally',
    source: 'mouse' | 'key' | 'pad' | 'touch',
    type: ShotType,
    side: SwingSide,
    keyCode?: string,
    mouseButton?: number,
    binding?: InputBinding | null,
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
    this.chargeBinding = binding ?? null;
  }

  private releaseCharge(): void {
    if (!this.charging) return;
    const quickTapPower = this.chargeMode === 'serve' ? 0.58 : 0.56;
    const power = this.chargeHoldSeconds < 0.08 ? quickTapPower : this.chargePower;
    const resolvedType =
      this.chargeSource === 'mouse' && this.mouseAimWall !== 'free'
        ? this.mouseAimY > 0.35
          ? 'alta'
          : this.chargeType
        : this.chargeSource === 'touch' && this.touchAimWall !== 'free'
          ? this.touchAimY > 0.35
            ? 'alta'
            : this.chargeType
          : this.chargeSource === 'pad' &&
              this.mouseAimWall === 'frontis' &&
              this.mouseAimY > 0.55
            ? 'alta'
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
    this.chargeBinding = null;
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.enabled || this.cameraMode !== 'third-person') return;
    e.preventDefault();
    this.camZoom = clamp(this.camZoom + Math.sign(e.deltaY) * 0.85, 6.8, 16.0);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'AltLeft' ||
      code === 'AltRight' ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      this.isKeyBoundAnywhere(code)
    ) {
      if ((code !== 'F11' && code !== 'F12') || this.isKeyBoundAnywhere(code)) {
        e.preventDefault();
      }
    }

    this.keys.add(code);

    if (e.repeat) return;

    // Prioridad 1: asignaciones combinadas (ej. Shift + C, Q + E, Shift + Clic)
    if (this.matchesComboKey('jump', code)) {
      if (this.charging) this.cancelCharge();
      this.pendingJump = true;
      return;
    }
    if (this.matchesComboKey('dive', code)) {
      if (this.charging) this.cancelCharge();
      this.pendingDive = true;
      return;
    }
    if (this.matchesComboKey('freelook', code)) {
      this.togglePointerLock();
      return;
    }
    if (this.matchesComboKey('centerCam', code)) {
      this.resetFirstPersonLook();
      return;
    }

    let comboShot: { type: ShotType; side: SwingSide; binding?: InputBinding } | null = null;
    if (this.matchesComboKey('backhand', code)) {
      comboShot = { type: 'rasante', side: 'backhand', binding: this.getActiveBind('backhand') };
    } else if (this.matchesComboKey('forehand', code)) {
      comboShot = { type: 'rasante', side: 'forehand', binding: this.getActiveBind('forehand') };
    }
    if (comboShot) {
      this.triggerPcShot('key', comboShot.type, comboShot.side, code, undefined, comboShot.binding);
      return;
    }

    // Prioridad 2: asignaciones simples
    if (this.matchesKey('jump', code)) {
      if (this.charging) this.cancelCharge();
      this.pendingJump = true;
      return;
    }

    if (this.matchesKey('dive', code)) {
      if (this.charging) this.cancelCharge();
      this.pendingDive = true;
      return;
    }

    if (this.matchesKey('freelook', code)) {
      this.togglePointerLock();
      return;
    }
    if (this.freeLookEnabled && !this.pointerLocked && !this.touchModeEnabled && code !== 'Escape') {
      this.requestPointerLockSafe();
    }
    if (this.matchesKey('centerCam', code)) {
      this.resetFirstPersonLook();
      return;
    }

    let shot: { type: ShotType; side: SwingSide; binding?: InputBinding } | null = null;
    if (
      this.matchesKey('backhand', code) ||
      (!this.isKeyBoundAnywhere(code) && (code === 'Digit1' || code === 'KeyZ'))
    ) {
      shot = { type: 'rasante', side: 'backhand', binding: this.getActiveBind('backhand') };
    } else if (
      this.matchesKey('forehand', code) ||
      (!this.isKeyBoundAnywhere(code) && (code === 'Digit2' || code === 'KeyX'))
    ) {
      shot = { type: 'rasante', side: 'forehand', binding: this.getActiveBind('forehand') };
    }

    if (shot) {
      this.triggerPcShot('key', shot.type, shot.side, code, undefined, shot.binding);
    }
  }

  private triggerPcShot(
    source: 'key' | 'mouse',
    type: ShotType,
    side: SwingSide,
    keyCode?: string,
    mouseButton?: number,
    binding?: InputBinding,
  ): void {
    if (this.localPlayerAirborne) {
      // En el aire el remate se dispara al instante (sin carga) para timing preciso
      this.pendingShot = { type: 'rasante', side, shotPower: 1.0 };
    } else if (this.canChargeServe) {
      if (!this.charging) {
        this.startCharge('serve', source, type, side, keyCode, mouseButton, binding);
      }
    } else if (this.canChargeRally) {
      if (!this.charging) {
        this.startCharge('rally', source, type, side, keyCode, mouseButton, binding);
      } else if (this.chargeSource === source) {
        this.chargeSide = side;
        this.chargeType = type;
        this.chargeKeyCode = keyCode ?? null;
        this.chargeMouseButton = mouseButton ?? null;
        this.chargeBinding = binding ?? null;
      }
    } else {
      this.pendingShot = { type, side, shotPower: source === 'mouse' ? 0.56 : 0.62 };
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (!this.charging) return;
    if (this.chargeBinding?.kind === 'combo') {
      if (!this.isBindingHeld(this.chargeBinding)) {
        this.releaseCharge();
      }
      return;
    }
    if (this.chargeSource === 'key' && this.chargeKeyCode === e.code) {
      this.releaseCharge();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.element) return;
    // Ignorar eventos mouse sintéticos que emiten navegadores móviles tras un toque táctil
    if (this.touchModeEnabled || performance.now() - this.lastTouchTime < 1200) return;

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
    this.padAimActive = false;
    const rect = this.element.getBoundingClientRect();
    this.mouseNdcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.mouseNdcY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
    this.hasMousePos = true;

    const projected = this.aimResolvers.screenToAim?.(
      this.mouseNdcX,
      this.mouseNdcY,
      this.localPlayerZ,
      !this.canChargeServe,
      this.isFreeCamActive(),
      this.getLocalPlayerPos(),
    );
    if (projected) {
      this.applyProjectedMouseAim(projected);
    } else if (this.cameraMode !== 'first-person') {
      this.mouseAimX = clamp(this.mouseNdcX, -1, 1);
      this.mouseAimY = clamp(this.mouseNdcY, -1, 1);
      this.mouseAimWall = 'frontis';
      this.mouseAimWallZ = 0;
      this.mouseAimDirX = 0;
      this.mouseAimDirY = 0;
      this.mouseAimDirZ = -1;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled) return;
    if (this.touchModeEnabled || performance.now() - this.lastTouchTime < 1200) return;
    this.mouseButtons.add(e.button);

    // Botón central: en 1P alterna cámara libre 360°; en 3P permite arrastrar la cámara libremente (si no está reasignado)
    if (e.button === 1 && !this.isMouseBoundAnywhere(1)) {
      e.preventDefault();
      if (this.cameraMode === 'first-person') {
        this.togglePointerLock();
      } else {
        this.middleDragging = true;
      }
      return;
    }

    if (this.scheme !== 'mouse-keyboard') return;

    // Prioridad 1: asignaciones combinadas con botón de mouse
    if (this.matchesComboMouse('jump', e.button)) {
      e.preventDefault();
      if (this.charging) this.cancelCharge();
      this.pendingJump = true;
      return;
    }
    if (this.matchesComboMouse('dive', e.button)) {
      e.preventDefault();
      if (this.charging) this.cancelCharge();
      this.pendingDive = true;
      return;
    }
    if (this.matchesComboMouse('freelook', e.button)) {
      e.preventDefault();
      this.togglePointerLock();
      return;
    }
    if (this.matchesComboMouse('centerCam', e.button)) {
      e.preventDefault();
      this.resetFirstPersonLook();
      return;
    }

    let comboSide: SwingSide | null = null;
    let comboBinding: InputBinding | undefined;
    if (this.matchesComboMouse('backhand', e.button)) {
      comboSide = 'backhand';
      comboBinding = this.getActiveBind('backhand');
    } else if (this.matchesComboMouse('forehand', e.button)) {
      comboSide = 'forehand';
      comboBinding = this.getActiveBind('forehand');
    }
    if (comboSide) {
      if (e.button === 2 || e.button === 3 || e.button === 4) e.preventDefault();
      const shotType: ShotType =
        (this.mouseAimWall !== 'free' && this.mouseAimY > 0.35) || e.altKey ? 'alta' : 'rasante';
      this.triggerPcShot('mouse', shotType, comboSide, undefined, e.button, comboBinding);
      return;
    }

    // Prioridad 2: asignaciones simples
    if (this.matchesMouse('jump', e.button)) {
      e.preventDefault();
      if (this.charging) this.cancelCharge();
      this.pendingJump = true;
      return;
    }
    if (this.matchesMouse('dive', e.button)) {
      e.preventDefault();
      if (this.charging) this.cancelCharge();
      this.pendingDive = true;
      return;
    }
    if (this.matchesMouse('freelook', e.button)) {
      e.preventDefault();
      this.togglePointerLock();
      return;
    }
    if (this.freeLookEnabled && !this.pointerLocked && !this.touchModeEnabled) {
      this.requestPointerLockSafe();
    }
    if (this.matchesMouse('centerCam', e.button)) {
      e.preventDefault();
      this.resetFirstPersonLook();
      return;
    }

    let side: SwingSide | null = null;
    let shotBinding: InputBinding | undefined;
    if (this.matchesMouse('backhand', e.button)) {
      side = 'backhand';
      shotBinding = this.getActiveBind('backhand');
    } else if (this.matchesMouse('forehand', e.button)) {
      side = 'forehand';
      shotBinding = this.getActiveBind('forehand');
    }
    if (!side) return;
    if (e.button === 2 || e.button === 3 || e.button === 4) e.preventDefault();

    const shotType: ShotType =
      (this.mouseAimWall !== 'free' && this.mouseAimY > 0.35) || e.altKey ? 'alta' : 'rasante';
    this.triggerPcShot('mouse', shotType, side, undefined, e.button, shotBinding);
  }

  private handleMouseUp(e: MouseEvent): void {
    this.mouseButtons.delete(e.button);
    if (e.button === 1) {
      this.middleDragging = false;
    }
    if (!this.charging) return;
    if (this.chargeBinding?.kind === 'combo') {
      if (!this.isBindingHeld(this.chargeBinding)) {
        this.releaseCharge();
      }
      return;
    }
    if (this.chargeSource === 'mouse') {
      if (this.chargeMouseButton === null || e.button === this.chargeMouseButton) {
        this.releaseCharge();
      }
    }
  }

  public sample(dt = 1 / 60): PlayerInput {
    const pad = gamepadManager.poll(this.deadzone, this.bindings.gamepad);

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
    if (pad.toggleHelpPressed) {
      this.callbacks.onToggleHelp?.();
    }
    if (pad.centerCameraPressed) {
      this.resetFirstPersonLook();
    }

    // Cámara libre 360° activa tanto en 1P como en 3P
    const lookBackActive =
      this.isActionHeld('lookBack') || pad.lookBackHeld || this.touchLookBackHeld;
    const targetBlend = lookBackActive ? 1 : 0;
    this.lookBackBlend += (targetBlend - this.lookBackBlend) * Math.min(1, dt * 12);

    const turnLeft = this.isActionHeld('turnLeft') ? 1 : 0;
    const turnRight = this.isActionHeld('turnRight') ? 1 : 0;
    if (turnLeft !== turnRight) {
      this.camYaw = wrapAngle(this.camYaw + (turnLeft - turnRight) * 2.45 * dt);
    }

    if (pad.connected && pad.hasRightStickAim) {
      this.padAimActive = true;
    }
    const usePadAimEarly =
      this.scheme === 'gamepad' || (pad.connected && this.padAimActive);

    // En mando, RS gira la cámara libremente (igual que el área de vista móvil) tanto en 1P como en 3P,
    // permitiendo apuntar naturalmente al frontis, pared izquierda (doble pared) o dirección libre.
    const allowLeftWall = !this.canChargeServe;
    if (usePadAimEarly && pad.connected && pad.hasRightStickAim) {
      const curveX = Math.sign(pad.rawRightX) * Math.pow(Math.abs(pad.rawRightX), 1.35);
      const curveY = Math.sign(pad.rawRightY) * Math.pow(Math.abs(pad.rawRightY), 1.35);
      const sens = clamp(this.sensitivity, 0.5, 2.2);
      const yawSpeed = (this.cameraMode === 'first-person' ? 2.8 : 2.35) * sens;
      const pitchSpeed = (this.cameraMode === 'first-person' ? 2.0 : 1.55) * sens;
      this.camYaw = wrapAngle(this.camYaw - curveX * yawSpeed * dt);
      this.camPitch = clamp(
        this.camPitch + curveY * pitchSpeed * dt,
        this.cameraMode === 'first-person' ? -1.15 : -0.55,
        this.cameraMode === 'first-person' ? 1.15 : 0.65,
      );
    }

    if (
      this.cameraMode === 'first-person' &&
      !this.pointerLocked &&
      !this.touchActive &&
      !this.touchModeEnabled &&
      this.scheme === 'mouse-keyboard' &&
      this.hasMousePos
    ) {
      // Giro suave más amplio (±55°) para poder mirar y apuntar directo a la pared izquierda sin pulsar teclas extra
      const glanceLimitYaw = 0.95;
      const targetYaw = -this.mouseNdcX * glanceLimitYaw;
      const targetPitch = clamp(0.06 + this.mouseNdcY * 0.42, -0.55, 0.65);
      if (Math.abs(this.camYaw) < 1.05 && turnLeft === turnRight && !pad.hasRightStickAim) {
        this.camYaw += (targetYaw - this.camYaw) * Math.min(1, dt * 7.5);
        this.camPitch += (targetPitch - this.camPitch) * Math.min(1, dt * 7.5);
      }
    }

    // Re-proyectar puntero 3D sobre frontis, pared izquierda o dirección libre en cada frame
    const allowFreeAim = this.isFreeCamActive();
    const playerPos = this.getLocalPlayerPos();
    if (
      this.pointerLocked ||
      (this.touchActive && !this.touchAimActive) ||
      usePadAimEarly
    ) {
      const centerAim = this.aimResolvers.centerToAim?.(
        this.localPlayerZ,
        allowLeftWall,
        allowFreeAim,
        playerPos,
      );
      if (centerAim) {
        this.applyProjectedMouseAim(centerAim);
        this.applyProjectedTouchAim(centerAim);
      }
    } else if (this.touchAimActive) {
      const projected = this.aimResolvers.screenToAim?.(
        this.touchNdcX,
        this.touchNdcY,
        this.localPlayerZ,
        allowLeftWall,
        allowFreeAim,
        playerPos,
      );
      if (projected) {
        this.applyProjectedTouchAim(projected);
      }
    } else if (this.scheme === 'mouse-keyboard' && this.hasMousePos) {
      const projected = this.aimResolvers.screenToAim?.(
        this.mouseNdcX,
        this.mouseNdcY,
        this.localPlayerZ,
        allowLeftWall,
        allowFreeAim,
        playerPos,
      );
      if (projected) {
        this.applyProjectedMouseAim(projected);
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

    const left =
      this.isActionHeld('moveLeft') ||
      (!this.isKeyBoundAnywhere('ArrowLeft') && this.keys.has('ArrowLeft'));
    const right =
      this.isActionHeld('moveRight') ||
      (!this.isKeyBoundAnywhere('ArrowRight') && this.keys.has('ArrowRight'));
    const up =
      this.isActionHeld('moveUp') ||
      (!this.isKeyBoundAnywhere('ArrowUp') && this.keys.has('ArrowUp'));
    const down =
      this.isActionHeld('moveDown') ||
      (!this.isKeyBoundAnywhere('ArrowDown') && this.keys.has('ArrowDown'));

    const keyMoveX = (right ? 1 : 0) - (left ? 1 : 0);
    const keyMoveZ = (down ? 1 : 0) - (up ? 1 : 0);
    const keySprintHeld = this.isActionHeld('sprint');
    const keyEffectHeld = this.isActionHeld('effect');

    const pending = this.pendingShot;
    this.pendingShot = null;
    const jumpRequested = this.pendingJump || pad.jumpPressed;
    this.pendingJump = false;
    const diveRequested = this.pendingDive || pad.divePressed;
    this.pendingDive = false;
    if ((jumpRequested || diveRequested) && this.charging) {
      this.cancelCharge();
    }

    const useTouchMove = !pad.connected && Math.hypot(this.touchMoveX, this.touchMoveZ) > 0.01;
    const usePadMove =
      this.scheme === 'gamepad' ||
      (pad.connected && (Math.abs(pad.moveX) > 0.01 || Math.abs(pad.moveZ) > 0.01));
    const useTouchMoveFallback =
      pad.connected &&
      this.scheme !== 'gamepad' &&
      !usePadMove &&
      Math.hypot(this.touchMoveX, this.touchMoveZ) > 0.01;
    const usePadAim =
      this.scheme === 'gamepad' || (pad.connected && this.padAimActive);

    let moveX = useTouchMove
      ? this.touchMoveX
      : usePadMove && (Math.abs(pad.moveX) > 0.01 || this.scheme === 'gamepad')
        ? pad.moveX
        : useTouchMoveFallback
          ? this.touchMoveX
          : keyMoveX;
    let moveZ = useTouchMove
      ? this.touchMoveZ
      : usePadMove && (Math.abs(pad.moveZ) > 0.01 || this.scheme === 'gamepad')
        ? pad.moveZ
        : useTouchMoveFallback
          ? this.touchMoveZ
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
    let aimDirX: number | undefined;
    let aimDirY: number | undefined;
    let aimDirZ: number | undefined;

    if (this.pointerLocked || usePadAim) {
      aimX = this.mouseAimX;
      aimY = this.mouseAimY;
      aimWall = this.mouseAimWall;
      aimWallZ = this.mouseAimWallZ;
      if (aimWall === 'free') {
        aimDirX = this.mouseAimDirX;
        aimDirY = this.mouseAimDirY;
        aimDirZ = this.mouseAimDirZ;
      }
    } else if (this.touchActive && !this.touchAimActive) {
      aimX = this.touchAimX;
      aimY = this.touchAimY;
      aimWall = this.touchAimWall;
      aimWallZ = this.touchAimWallZ;
      if (aimWall === 'free') {
        aimDirX = this.touchAimDirX;
        aimDirY = this.touchAimDirY;
        aimDirZ = this.touchAimDirZ;
      }
    } else if (this.touchAimActive) {
      aimX = this.touchAimX;
      aimY = this.touchAimY;
      aimWall = this.touchAimWall;
      aimWallZ = this.touchAimWallZ;
      if (aimWall === 'free') {
        aimDirX = this.touchAimDirX;
        aimDirY = this.touchAimDirY;
        aimDirZ = this.touchAimDirZ;
      }
    } else if (this.touchActive) {
      aimX = clamp(moveX * 0.85, -1, 1);
      aimY = clamp(-moveZ * 0.45, -0.6, 0.7);
    } else if (this.scheme === 'mouse-keyboard') {
      aimX = this.mouseAimX;
      aimY = this.mouseAimY;
      aimWall = this.mouseAimWall;
      aimWallZ = this.mouseAimWallZ;
      if (aimWall === 'free') {
        aimDirX = this.mouseAimDirX;
        aimDirY = this.mouseAimDirY;
        aimDirZ = this.mouseAimDirZ;
      }
    } else {
      aimX = clamp(moveX * 0.85, -1, 1);
      aimY = clamp(-moveZ * 0.55, -0.7, 0.8);
    }

    const sprintHeld = keySprintHeld || pad.sprintHeld || this.touchSprintHeld;
    const effectHeld = keyEffectHeld || pad.effectHeld || this.touchEffectHeld;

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

    const resolvedAimWall: AimWall =
      aimWall === 'free' && allowFreeAim
        ? 'free'
        : allowLeftWall && aimWall === 'left_wall'
          ? 'left_wall'
          : 'frontis';
    // Voltear el cuerpo al pulsar "Ver atrás" o girar la cámara fuera del ángulo de vistazo natural (±60°)
    const lookYaw = this.lookBackBlend > 0.02 || Math.abs(effYaw) > 1.05 ? effYaw : undefined;

    return {
      moveX,
      moveZ,
      aimX,
      aimY,
      aimWall: resolvedAimWall,
      aimWallZ: resolvedAimWall === 'left_wall' ? aimWallZ : 0,
      ...(resolvedAimWall === 'free' ? { aimDirX, aimDirY, aimDirZ } : {}),
      ...(lookYaw !== undefined ? { lookYaw } : {}),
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
