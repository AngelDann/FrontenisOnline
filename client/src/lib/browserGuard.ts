/**
 * Protecciones contra comandos y atajos accidentales del navegador durante una partida activa.
 *
 * - Intercepta en fase `capture` atajos con Ctrl/Alt/Meta/Shift, Tab (incl. repetición),
 *   teclas de función F1-F10, navegación y teclas vinculadas al juego (sin usar stopPropagation,
 *   para que InputController y los atajos del juego sigan recibiendo todos los eventos).
 * - Bloquea menú contextual, clic central/botones laterales, zoom Ctrl+rueda y selección/arrastre.
 * - Quita el foco residual de botones del HUD para que Espacio/Enter no los reactiven.
 * - Usa Keyboard Lock API (`navigator.keyboard.lock`) en pantalla completa (Chromium) para
 *   capturar incluso Ctrl+W, Ctrl+T, Ctrl+N, Ctrl+Tab y Escape accidental.
 * - Activa confirmación `beforeunload` mientras hay una partida en curso sin terminar.
 */

interface NavigatorKeyboardLike {
  lock?: (keyCodes?: string[]) => Promise<void>;
  unlock?: () => void;
}

type NavigatorWithKeyboard = Navigator & {
  keyboard?: NavigatorKeyboardLike;
};

export interface BrowserGuardOptions {
  /** Verdadero cuando el jugador está jugando activamente (sin modales ni chat abierto). */
  isGameplayActive: () => boolean;
  /** Verdadero cuando hay una partida en curso (aún sin terminar) para proteger con beforeunload. */
  isMatchInProgress: () => boolean;
  /** Códigos de teclado (`KeyboardEvent.code`) actualmente asignados a controles del juego. */
  getBoundKeyCodes?: () => ReadonlySet<string>;
}

const ALWAYS_BLOCKED_GAMEPLAY_CODES = new Set<string>([
  'Tab',
  'Space',
  'Enter',
  'NumpadEnter',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'Backspace',
  'Slash',
  'Quote',
  'Backquote',
  'ContextMenu',
  'AltLeft',
  'AltRight',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'BrowserBack',
  'BrowserForward',
  'BrowserRefresh',
  'BrowserSearch',
  'BrowserFavorites',
  'BrowserHome',
]);

const KEYUP_BLOCKED_CODES = new Set<string>([
  'AltLeft',
  'AltRight',
  'ContextMenu',
  'Tab',
]);

export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type?.toLowerCase() ?? 'text';
    return (
      type !== 'range' &&
      type !== 'checkbox' &&
      type !== 'radio' &&
      type !== 'button' &&
      type !== 'submit' &&
      type !== 'reset' &&
      type !== 'color'
    );
  }
  return false;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('button, a, input, textarea, select, [role="button"], [contenteditable="true"]'),
  );
}

function blurFocusedButtonOrLink(): void {
  const active = document.activeElement;
  if (
    active instanceof HTMLButtonElement ||
    active instanceof HTMLAnchorElement
  ) {
    active.blur();
  }
}

export function isKeyboardLockSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithKeyboard;
  return typeof nav.keyboard?.lock === 'function';
}

export class BrowserGameplayGuard {
  private readonly options: BrowserGuardOptions;
  private attached = false;
  private keyboardLocked = false;

  private readonly onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private readonly onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private readonly onContextMenuBound = (e: MouseEvent) => this.handleContextMenu(e);
  private readonly onMouseDownBound = (e: MouseEvent) => this.handleMouseDown(e);
  private readonly onMouseUpBound = (e: MouseEvent) => this.handleMouseUp(e);
  private readonly onAuxClickBound = (e: MouseEvent) => this.handleAuxClick(e);
  private readonly onClickBound = () => this.handleClick();
  private readonly onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private readonly onSelectStartBound = (e: Event) => this.handleSelectOrDrag(e);
  private readonly onDragStartBound = (e: DragEvent) => this.handleSelectOrDrag(e);
  private readonly onBeforeUnloadBound = (e: BeforeUnloadEvent) => this.handleBeforeUnload(e);
  private readonly onFullscreenChangeBound = () => this.syncKeyboardLock();
  private readonly onVisibilityOrFocusBound = () => this.syncKeyboardLock();

  constructor(options: BrowserGuardOptions) {
    this.options = options;
  }

  public attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    this.attached = true;

    window.addEventListener('keydown', this.onKeyDownBound, { capture: true });
    window.addEventListener('keyup', this.onKeyUpBound, { capture: true });
    window.addEventListener('contextmenu', this.onContextMenuBound, { capture: true });
    window.addEventListener('mousedown', this.onMouseDownBound, { capture: true });
    window.addEventListener('mouseup', this.onMouseUpBound, { capture: true });
    window.addEventListener('auxclick', this.onAuxClickBound, { capture: true });
    window.addEventListener('click', this.onClickBound);
    window.addEventListener('wheel', this.onWheelBound, { capture: true, passive: false });
    document.addEventListener('selectstart', this.onSelectStartBound, { capture: true });
    document.addEventListener('dragstart', this.onDragStartBound, { capture: true });
    window.addEventListener('beforeunload', this.onBeforeUnloadBound);
    document.addEventListener('fullscreenchange', this.onFullscreenChangeBound);
    document.addEventListener('visibilitychange', this.onVisibilityOrFocusBound);
    window.addEventListener('focus', this.onVisibilityOrFocusBound);

    this.sync();
  }

  public detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    this.attached = false;

    window.removeEventListener('keydown', this.onKeyDownBound, { capture: true });
    window.removeEventListener('keyup', this.onKeyUpBound, { capture: true });
    window.removeEventListener('contextmenu', this.onContextMenuBound, { capture: true });
    window.removeEventListener('mousedown', this.onMouseDownBound, { capture: true });
    window.removeEventListener('mouseup', this.onMouseUpBound, { capture: true });
    window.removeEventListener('auxclick', this.onAuxClickBound, { capture: true });
    window.removeEventListener('click', this.onClickBound);
    window.removeEventListener('wheel', this.onWheelBound, { capture: true });
    document.removeEventListener('selectstart', this.onSelectStartBound, { capture: true });
    document.removeEventListener('dragstart', this.onDragStartBound, { capture: true });
    window.removeEventListener('beforeunload', this.onBeforeUnloadBound);
    document.removeEventListener('fullscreenchange', this.onFullscreenChangeBound);
    document.removeEventListener('visibilitychange', this.onVisibilityOrFocusBound);
    window.removeEventListener('focus', this.onVisibilityOrFocusBound);

    this.releaseKeyboardLock();
  }

  /**
   * Sincroniza foco y Keyboard Lock cuando cambia el estado del juego
   * (entrar/salir de partida, abrir/cerrar pausa, chat o modales).
   */
  public sync(): void {
    if (!this.attached) return;
    if (this.options.isGameplayActive()) {
      blurFocusedButtonOrLink();
    }
    this.syncKeyboardLock();
  }

  private syncKeyboardLock(): void {
    if (typeof document === 'undefined' || typeof navigator === 'undefined') return;
    const shouldLock =
      this.options.isGameplayActive() &&
      Boolean(document.fullscreenElement) &&
      !document.hidden;

    if (shouldLock) {
      this.acquireKeyboardLock();
    } else {
      this.releaseKeyboardLock();
    }
  }

  private acquireKeyboardLock(): void {
    const kb = (navigator as NavigatorWithKeyboard).keyboard;
    if (!kb?.lock) return;
    // En Chromium, volver a llamar lock() tras recuperar foco/visibilidad asegura el bloqueo.
    try {
      const promise = kb.lock();
      this.keyboardLocked = true;
      void promise?.catch(() => {
        this.keyboardLocked = false;
      });
    } catch {
      this.keyboardLocked = false;
    }
  }

  private releaseKeyboardLock(): void {
    if (!this.keyboardLocked) return;
    this.keyboardLocked = false;
    const kb = (navigator as NavigatorWithKeyboard).keyboard;
    try {
      kb?.unlock?.();
    } catch {
      // ignore
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;

    const code = e.code;
    const boundKeys = this.options.getBoundKeyCodes?.();
    const isBoundKey = Boolean(boundKeys?.has(code));

    // Permitir F11 (pantalla completa) y F12 (DevTools) salvo si fueron asignadas como tecla del juego.
    if ((code === 'F11' || code === 'F12') && !isBoundKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      return;
    }

    const hasBrowserModifier = e.ctrlKey || e.metaKey || e.altKey;
    const shouldBlock =
      hasBrowserModifier ||
      ALWAYS_BLOCKED_GAMEPLAY_CODES.has(code) ||
      isBoundKey;

    if (shouldBlock) {
      e.preventDefault();
      blurFocusedButtonOrLink();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;

    if (KEYUP_BLOCKED_CODES.has(e.code)) {
      e.preventDefault();
    }
  }

  private handleContextMenu(e: MouseEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (isEditableElement(e.target)) return;
    e.preventDefault();
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (isEditableElement(e.target)) return;

    // Clic central (scroll automático) y botones laterales (Atrás / Adelante)
    if (e.button === 1 || e.button === 3 || e.button === 4) {
      e.preventDefault();
      return;
    }

    // Shift/Ctrl/Alt/Meta + clic fuera de botones del HUD evita selección de texto o acciones de enlace/navegador
    if (
      (e.button === 0 || e.button === 2) &&
      (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) &&
      !isInteractiveControl(e.target)
    ) {
      e.preventDefault();
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (e.button === 3 || e.button === 4) {
      e.preventDefault();
    }
  }

  private handleAuxClick(e: MouseEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (e.button === 1 || e.button === 3 || e.button === 4) {
      e.preventDefault();
    }
  }

  private handleClick(): void {
    if (!this.options.isGameplayActive()) return;
    queueMicrotask(() => {
      if (this.options.isGameplayActive()) {
        blurFocusedButtonOrLink();
      }
    });
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.options.isGameplayActive()) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      e.preventDefault();
    }
  }

  private handleSelectOrDrag(e: Event): void {
    if (!this.options.isGameplayActive()) return;
    if (isEditableElement(e.target)) return;
    e.preventDefault();
  }

  private handleBeforeUnload(e: BeforeUnloadEvent): void {
    if (!this.options.isMatchInProgress()) return;
    e.preventDefault();
    e.returnValue = '';
  }
}
