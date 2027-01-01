import { gamepadManager } from '../game/GamepadManager';

type Direction = 'up' | 'down' | 'left' | 'right';

export interface GamepadNavState {
  active: boolean;
  hasTabs: boolean;
  canRotate3d: boolean;
  canSkip: boolean;
}

export interface GamepadNavOptions {
  /** Si retorna true, la navegación de menús toma el control del mando. */
  isEnabled: () => boolean;
  /** Si el mando está conectado actualmente. */
  isConnected: () => boolean;
  /** Callback opcional cuando cambia la visibilidad de ayudas (tabs, rotar 3D, saltar). */
  onStateChange?: (state: GamepadNavState) => void;
  /** Muerte analógica para sticks en UI (evita drift). */
  deadzone?: () => number;
}

const FOCUSABLE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="tab"]:not([aria-disabled="true"])',
  '[role="switch"]:not([aria-disabled="true"])',
].join(',');

const INITIAL_REPEAT_MS = 320;
const REPEAT_INTERVAL_MS = 115;
const STICK_THRESHOLD = 0.56;
const SLIDER_REPEAT_MS = 95;

function parseZIndex(el: HTMLElement): number {
  const z = window.getComputedStyle(el).zIndex;
  const n = Number.parseInt(z, 10);
  return Number.isFinite(n) ? n : 0;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[aria-hidden="true"], [data-pad-ignore="true"], [hidden]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  if (style.pointerEvents === 'none') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 2 && rect.height > 2;
}

function isTextEditable(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase();
    return (
      type === 'text' ||
      type === 'password' ||
      type === 'email' ||
      type === 'search' ||
      type === 'number' ||
      type === 'url' ||
      type === 'tel'
    );
  }
  return false;
}

function getFocusableIn(root: HTMLElement): HTMLElement[] {
  const nodes = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const out: HTMLElement[] = [];
  for (const el of nodes) {
    if (el instanceof HTMLButtonElement && el.disabled) continue;
    if (isElementVisible(el)) out.push(el);
  }
  return out;
}

function findActiveScope(): HTMLElement {
  const overlays = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).filter(
    (el) => {
      if (el.hasAttribute('data-pad-overlay-ignore')) return false;
      if (el.closest('[aria-hidden="true"], [data-pad-overlay-ignore="true"]')) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
      return true;
    },
  );

  // Primero buscar modales bloqueantes (pointer-events !== none) con mayor z-index
  const blocking = overlays
    .filter((el) => window.getComputedStyle(el).pointerEvents !== 'none')
    .sort((a, b) => {
      const diff = parseZIndex(b) - parseZIndex(a);
      if (diff !== 0) return diff;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
    });

  for (const overlay of blocking) {
    if (getFocusableIn(overlay).length > 0) return overlay;
  }

  // Si no hay modal bloqueante, usar la capa de interfaz activa más alta con controles (MainMenu, Loadout, Lobby, Replay, Intro)
  const interactiveLayers = overlays
    .filter((el) => getFocusableIn(el).length > 0)
    .sort((a, b) => {
      const diff = parseZIndex(b) - parseZIndex(a);
      if (diff !== 0) return diff;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
    });

  return interactiveLayers[0] ?? document.body;
}

function pickInitialFocus(candidates: HTMLElement[]): HTMLElement | null {
  if (candidates.length === 0) return null;
  const preferred = candidates.find((el) => el.hasAttribute('data-pad-autofocus'));
  if (preferred) return preferred;
  // Evitar empezar en botones de cerrar ("×") si hay opciones principales
  const nonClose = candidates.find((el) => {
    const label = (el.getAttribute('aria-label') ?? '').toLowerCase();
    return label !== 'cerrar' && label !== 'cerrar controles';
  });
  return nonClose ?? candidates[0];
}

function setRangeValue(input: HTMLInputElement, deltaSteps: number): boolean {
  const min = input.min !== '' ? Number.parseFloat(input.min) : 0;
  const max = input.max !== '' ? Number.parseFloat(input.max) : 100;
  const rawStep = input.step && input.step !== 'any' ? Number.parseFloat(input.step) : NaN;
  const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : (max - min) / 20;
  const cur = Number.parseFloat(input.value);
  const nextRaw = (Number.isFinite(cur) ? cur : min) + deltaSteps * step;
  const decimals = (String(step).split('.')[1] ?? '').length;
  const next = Math.min(max, Math.max(min, Number(nextRaw.toFixed(Math.min(4, decimals)))));
  if (Math.abs(next - cur) < 1e-6) return false;

  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, String(next));
  } else {
    input.value = String(next);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function findScrollableAncestor(el: HTMLElement | null, scope: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    const st = window.getComputedStyle(node);
    const canScrollY =
      (st.overflowY === 'auto' || st.overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 8;
    if (canScrollY) return node;
    if (node === scope) break;
    node = node.parentElement;
  }
  // Fallback: primer contenedor scrolleable dentro del scope actual
  const candidates = scope.querySelectorAll<HTMLElement>('.overflow-y-auto, .scroll-thin');
  for (const c of candidates) {
    if (c.scrollHeight > c.clientHeight + 8 && isElementVisible(c)) return c;
  }
  return null;
}

function scoreCandidate(curRect: DOMRect, candRect: DOMRect, dir: Direction): number | null {
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;
  const tx = candRect.left + candRect.width / 2;
  const ty = candRect.top + candRect.height / 2;

  const dx = tx - cx;
  const dy = ty - cy;

  const overlapX =
    Math.min(curRect.right, candRect.right) - Math.max(curRect.left, candRect.left);
  const overlapY =
    Math.min(curRect.bottom, candRect.bottom) - Math.max(curRect.top, candRect.top);
  const minW = Math.min(curRect.width, candRect.width);
  const minH = Math.min(curRect.height, candRect.height);

  let primaryDist = 0;
  let crossDist = 0;

  if (dir === 'up') {
    if (candRect.bottom > curRect.top + 12 && overlapY > minH * 0.35) return null;
    if (dy >= -6) return null;
    primaryDist = Math.max(0, curRect.top - candRect.bottom);
    if (primaryDist === 0) primaryDist = Math.abs(dy);
    crossDist =
      overlapX > 0
        ? 0
        : Math.min(Math.abs(candRect.left - curRect.right), Math.abs(curRect.left - candRect.right));
    if (overlapX <= 0 && crossDist > Math.max(180, primaryDist * 2.2)) return null;
  } else if (dir === 'down') {
    if (candRect.top < curRect.bottom - 12 && overlapY > minH * 0.35) return null;
    if (dy <= 6) return null;
    primaryDist = Math.max(0, candRect.top - curRect.bottom);
    if (primaryDist === 0) primaryDist = Math.abs(dy);
    crossDist =
      overlapX > 0
        ? 0
        : Math.min(Math.abs(candRect.left - curRect.right), Math.abs(curRect.left - candRect.right));
    if (overlapX <= 0 && crossDist > Math.max(180, primaryDist * 2.2)) return null;
  } else if (dir === 'left') {
    if (candRect.right > curRect.left + 12 && overlapX > minW * 0.35) return null;
    if (dx >= -6) return null;
    primaryDist = Math.max(0, curRect.left - candRect.right);
    if (primaryDist === 0) primaryDist = Math.abs(dx);
    crossDist =
      overlapY > 0
        ? 0
        : Math.min(Math.abs(candRect.top - curRect.bottom), Math.abs(curRect.top - candRect.bottom));
    if (overlapY <= 0 && crossDist > Math.max(160, primaryDist * 2.0)) return null;
  } else {
    if (candRect.left < curRect.right - 12 && overlapX > minW * 0.35) return null;
    if (dx <= 6) return null;
    primaryDist = Math.max(0, candRect.left - curRect.right);
    if (primaryDist === 0) primaryDist = Math.abs(dx);
    crossDist =
      overlapY > 0
        ? 0
        : Math.min(Math.abs(candRect.top - curRect.bottom), Math.abs(curRect.top - candRect.bottom));
    if (overlapY <= 0 && crossDist > Math.max(160, primaryDist * 2.0)) return null;
  }

  return primaryDist + crossDist * 2.5;
}

export class GamepadUINavigator {
  private opts: GamepadNavOptions;
  private rafId = 0;
  private running = false;
  private currentFocusEl: HTMLElement | null = null;
  private lastButtons = new Map<number, boolean[]>();
  private lastDir: Direction | null = null;
  private nextRepeatAt = 0;
  private navVisualActive = false;
  private lastNavState: GamepadNavState = {
    active: false,
    hasTabs: false,
    canRotate3d: false,
    canSkip: false,
  };
  private lastPollAt = 0;

  private onPointerActivityBound = () => this.clearVisualFocus();

  constructor(opts: GamepadNavOptions) {
    this.opts = opts;
  }

  public start(): void {
    if (this.running || typeof window === 'undefined') return;
    this.running = true;
    window.addEventListener('pointermove', this.onPointerActivityBound, { passive: true });
    window.addEventListener('pointerdown', this.onPointerActivityBound, { passive: true });
    window.addEventListener('touchstart', this.onPointerActivityBound, { passive: true });
    this.lastPollAt = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.onPointerActivityBound);
      window.removeEventListener('pointerdown', this.onPointerActivityBound);
      window.removeEventListener('touchstart', this.onPointerActivityBound);
    }
    this.clearVisualFocus();
  }

  private clearVisualFocus(): void {
    if (this.currentFocusEl) {
      this.currentFocusEl.removeAttribute('data-pad-focus');
    }
    if (this.navVisualActive) {
      this.navVisualActive = false;
      delete document.documentElement.dataset.gamepadNav;
    }
  }

  private applyFocus(el: HTMLElement, showRing = true): void {
    if (this.currentFocusEl && this.currentFocusEl !== el) {
      this.currentFocusEl.removeAttribute('data-pad-focus');
    }
    this.currentFocusEl = el;
    if (showRing) {
      this.navVisualActive = true;
      document.documentElement.dataset.gamepadNav = 'true';
      el.setAttribute('data-pad-focus', 'true');
    }
    try {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    } catch {
      // ignore
    }
  }

  private emitState(next: GamepadNavState): void {
    if (
      next.active !== this.lastNavState.active ||
      next.hasTabs !== this.lastNavState.hasTabs ||
      next.canRotate3d !== this.lastNavState.canRotate3d ||
      next.canSkip !== this.lastNavState.canSkip
    ) {
      this.lastNavState = next;
      this.opts.onStateChange?.(next);
    }
  }

  private readActivePad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    try {
      const pads = navigator.getGamepads() ?? [];
      return Array.from(pads).find((p) => p && p.connected) ?? null;
    } catch {
      return null;
    }
  }

  private snapshotButtons(pad: Gamepad): void {
    this.lastButtons.set(
      pad.index,
      pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.45))),
    );
  }

  private dispatchEscape(): void {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
  }

  private getDirection(pad: Gamepad): Direction | null {
    const upBtn = Boolean(pad.buttons[12]?.pressed);
    const downBtn = Boolean(pad.buttons[13]?.pressed);
    const leftBtn = Boolean(pad.buttons[14]?.pressed);
    const rightBtn = Boolean(pad.buttons[15]?.pressed);

    if (upBtn && !downBtn) return 'up';
    if (downBtn && !upBtn) return 'down';
    if (leftBtn && !rightBtn) return 'left';
    if (rightBtn && !leftBtn) return 'right';

    const dz = Math.max(STICK_THRESHOLD, this.opts.deadzone?.() ?? 0.16);
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    if (Math.hypot(ax, ay) < dz) return null;
    if (Math.abs(ax) > Math.abs(ay)) {
      return ax < 0 ? 'left' : 'right';
    }
    return ay < 0 ? 'up' : 'down';
  }

  private handleDirection(dir: Direction, scope: HTMLElement, candidates: HTMLElement[]): void {
    const cur =
      this.currentFocusEl &&
      scope.contains(this.currentFocusEl) &&
      isElementVisible(this.currentFocusEl)
        ? this.currentFocusEl
        : null;

    if (!cur) {
      const initial = pickInitialFocus(candidates);
      if (initial) {
        this.applyFocus(initial, true);
        gamepadManager.rumbleUi('click');
      }
      return;
    }

    // Ajustar sliders con izquierda/derecha
    if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
      const changed = setRangeValue(cur, dir === 'right' ? 1 : -1);
      if (changed) {
        gamepadManager.rumbleUi('click');
      }
      this.applyFocus(cur, true);
      return;
    }

    // No secuestrar flechas mientras el usuario escribe en un campo de texto
    if (isTextEditable(document.activeElement) && (dir === 'left' || dir === 'right')) {
      return;
    }

    const curRect = cur.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let bestScore = Infinity;

    for (const cand of candidates) {
      if (cand === cur) continue;
      const score = scoreCandidate(curRect, cand.getBoundingClientRect(), dir);
      if (score !== null && score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) {
      this.applyFocus(best, true);
      gamepadManager.rumbleUi('click');
    } else if (this.navVisualActive) {
      // Asegurar que el anillo siga visible si tocó un borde
      this.applyFocus(cur, true);
    }
  }

  private cycleTabs(delta: -1 | 1, scope: HTMLElement): void {
    const tabs = Array.from(scope.querySelectorAll<HTMLElement>('[role="tab"]')).filter(
      (el) => !(el instanceof HTMLButtonElement && el.disabled) && isElementVisible(el),
    );
    if (tabs.length < 2) return;
    const activeIdx = tabs.findIndex((el) => el.getAttribute('aria-selected') === 'true');
    const baseIdx = activeIdx >= 0 ? activeIdx : 0;
    const nextIdx = (baseIdx + delta + tabs.length) % tabs.length;
    const nextTab = tabs[nextIdx];
    nextTab.click();
    this.applyFocus(nextTab, true);
    gamepadManager.rumbleUi('click');
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastPollAt) / 1000));
    this.lastPollAt = now;

    if (!this.opts.isConnected()) {
      this.clearVisualFocus();
      this.lastDir = null;
      this.emitState({ active: false, hasTabs: false, canRotate3d: false, canSkip: false });
      return;
    }

    const pad = this.readActivePad();
    if (!pad) {
      this.clearVisualFocus();
      this.lastDir = null;
      this.emitState({ active: false, hasTabs: false, canRotate3d: false, canSkip: false });
      return;
    }

    const enabled = this.opts.isEnabled();
    const remapPaused = Boolean(document.querySelector('[data-gamepad-nav-paused="true"]'));

    if (!enabled || remapPaused) {
      this.snapshotButtons(pad);
      this.lastDir = null;
      if (!enabled) {
        this.clearVisualFocus();
      }
      this.emitState({ active: false, hasTabs: false, canRotate3d: false, canSkip: false });
      return;
    }

    const prev = this.lastButtons.get(pad.index);
    const cur = pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.45)));
    this.lastButtons.set(pad.index, cur);

    // Si es la primera lectura tras abrir menú, no disparar botones que ya venían mantenidos
    if (!prev) {
      const scope = findActiveScope();
      const hasTabs =
        Array.from(scope.querySelectorAll<HTMLElement>('[role="tab"]')).filter(isElementVisible)
          .length >= 2;
      this.emitState({
        active: true,
        hasTabs,
        canRotate3d: Boolean(scope.querySelector('[data-pad-rotate-stage="true"]')),
        canSkip: Boolean(scope.querySelector('[data-pad-skip="true"]')),
      });
      return;
    }

    const justPressed = (idx: number) => Boolean(cur[idx] && !prev[idx]);
    const scope = findActiveScope();
    const candidates = getFocusableIn(scope);

    // Mantener el foco válido si el DOM cambió (ej. modal abierto/cerrado)
    if (
      this.currentFocusEl &&
      (!scope.contains(this.currentFocusEl) || !isElementVisible(this.currentFocusEl))
    ) {
      this.currentFocusEl.removeAttribute('data-pad-focus');
      this.currentFocusEl = null;
    }

    const hasTabs =
      Array.from(scope.querySelectorAll<HTMLElement>('[role="tab"]')).filter(isElementVisible)
        .length >= 2;
    const canRotate3d = Boolean(scope.querySelector('[data-pad-rotate-stage="true"]'));
    const skipBtn = scope.querySelector<HTMLElement>('[data-pad-skip="true"]');
    const canSkip = Boolean(skipBtn && isElementVisible(skipBtn));

    this.emitState({ active: true, hasTabs, canRotate3d, canSkip });

    // Navegación direccional con auto-repeat suave
    const dir = this.getDirection(pad);
    if (dir) {
      const curIsRange =
        this.currentFocusEl instanceof HTMLInputElement &&
        this.currentFocusEl.type === 'range' &&
        (dir === 'left' || dir === 'right');
      if (dir !== this.lastDir) {
        this.lastDir = dir;
        this.nextRepeatAt = now + (curIsRange ? 220 : INITIAL_REPEAT_MS);
        this.handleDirection(dir, scope, candidates);
      } else if (now >= this.nextRepeatAt) {
        this.nextRepeatAt = now + (curIsRange ? SLIDER_REPEAT_MS : REPEAT_INTERVAL_MS);
        this.handleDirection(dir, scope, candidates);
      }
    } else {
      this.lastDir = null;
    }

    // Stick derecho (RS): rotar personaje 3D en Equipamiento o hacer scroll en listas/modales
    const rx = pad.axes[2] ?? 0;
    const ry = pad.axes[3] ?? 0;
    const rsDz = Math.max(0.22, this.opts.deadzone?.() ?? 0.16);
    if (canRotate3d && Math.abs(rx) > rsDz) {
      window.dispatchEvent(
        new CustomEvent('frontenis:gamepad-rotate', { detail: { dx: rx * 3.1 * dt } }),
      );
    }
    if (Math.abs(ry) > rsDz) {
      const scroller = findScrollableAncestor(this.currentFocusEl, scope);
      if (scroller) {
        scroller.scrollTop += ry * 620 * dt;
      }
    }

    // LB / RB: cambiar pestañas
    if (justPressed(4) && hasTabs) {
      this.cycleTabs(-1, scope);
    } else if (justPressed(5) && hasTabs) {
      this.cycleTabs(1, scope);
    }

    // A / ✕: confirmar o activar control
    if (justPressed(0)) {
      if (canSkip && skipBtn && candidates.length <= 2) {
        skipBtn.click();
        gamepadManager.rumbleUi('confirm');
        gamepadManager.syncButtons(200);
        return;
      }
      const curEl =
        this.currentFocusEl && scope.contains(this.currentFocusEl)
          ? this.currentFocusEl
          : null;
      if (!curEl) {
        const initial = pickInitialFocus(candidates);
        if (initial) {
          this.applyFocus(initial, true);
          gamepadManager.rumbleUi('click');
        }
      } else if (curEl instanceof HTMLInputElement && curEl.type === 'range') {
        this.applyFocus(curEl, true);
      } else if (isTextEditable(curEl)) {
        curEl.focus();
        gamepadManager.rumbleUi('click');
      } else if (curEl instanceof HTMLSelectElement) {
        curEl.focus();
        try {
          (curEl as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
        } catch {
          // ignore unsupported browsers
        }
        gamepadManager.rumbleUi('click');
      } else {
        curEl.click();
        gamepadManager.rumbleUi('confirm');
        gamepadManager.syncButtons(180);
      }
    }

    // B / ○: volver atrás / cerrar modal / quitar foco de texto
    if (justPressed(1)) {
      if (isTextEditable(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
        gamepadManager.rumbleUi('click');
      } else {
        this.dispatchEscape();
        gamepadManager.rumbleUi('click');
        gamepadManager.syncButtons(180);
      }
    }

    // Start / Menu: saltar intro/repetición o cerrar pausa/modal con Escape
    if (justPressed(9)) {
      if (canSkip && skipBtn) {
        skipBtn.click();
        gamepadManager.rumbleUi('confirm');
        gamepadManager.syncButtons(200);
      } else if (scope !== document.body && candidates.length > 0) {
        this.dispatchEscape();
        gamepadManager.rumbleUi('click');
        gamepadManager.syncButtons(200);
      }
    }
  };
}
