import type { ControlScheme } from '@frontenis/shared';

export type ControlAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'jump'
  | 'dive'
  | 'backhand'
  | 'forehand'
  | 'lob'
  | 'effect'
  | 'lookBack'
  | 'turnLeft'
  | 'turnRight'
  | 'freelook'
  | 'centerCam'
  | 'toggleCam'
  | 'scoreboard'
  | 'help'
  | 'pause';

export type InputBinding =
  | { kind: 'key'; code: string }
  | { kind: 'mouse'; button: number }
  | { kind: 'padButton'; index: number }
  | { kind: 'padCombo'; mod: number; index: number };

export type SchemeBindings = Partial<Record<ControlAction, InputBinding | null>>;

export type ControlBindings = Record<ControlScheme, SchemeBindings>;

export const DEFAULT_CONTROL_BINDINGS: ControlBindings = {
  'mouse-keyboard': {
    moveUp: { kind: 'key', code: 'KeyW' },
    moveDown: { kind: 'key', code: 'KeyS' },
    moveLeft: { kind: 'key', code: 'KeyA' },
    moveRight: { kind: 'key', code: 'KeyD' },
    sprint: { kind: 'key', code: 'ShiftLeft' },
    jump: { kind: 'key', code: 'Space' },
    dive: { kind: 'key', code: 'KeyC' },
    backhand: { kind: 'mouse', button: 0 },
    forehand: { kind: 'mouse', button: 2 },
    lob: { kind: 'key', code: 'KeyU' },
    effect: { kind: 'key', code: 'KeyG' },
    lookBack: { kind: 'key', code: 'KeyR' },
    turnLeft: { kind: 'key', code: 'KeyQ' },
    turnRight: { kind: 'key', code: 'KeyE' },
    freelook: { kind: 'key', code: 'KeyF' },
    centerCam: { kind: 'key', code: 'KeyY' },
    toggleCam: { kind: 'key', code: 'KeyV' },
    scoreboard: { kind: 'key', code: 'Tab' },
    help: { kind: 'key', code: 'KeyH' },
  },
  'keyboard-only': {
    moveUp: { kind: 'key', code: 'KeyW' },
    moveDown: { kind: 'key', code: 'KeyS' },
    moveLeft: { kind: 'key', code: 'KeyA' },
    moveRight: { kind: 'key', code: 'KeyD' },
    sprint: { kind: 'key', code: 'ShiftLeft' },
    jump: { kind: 'key', code: 'Space' },
    dive: { kind: 'key', code: 'KeyC' },
    backhand: { kind: 'key', code: 'KeyJ' },
    forehand: { kind: 'key', code: 'KeyK' },
    lob: { kind: 'key', code: 'KeyU' },
    effect: { kind: 'key', code: 'KeyL' },
    lookBack: { kind: 'key', code: 'KeyR' },
    turnLeft: { kind: 'key', code: 'KeyQ' },
    turnRight: { kind: 'key', code: 'KeyE' },
    freelook: { kind: 'key', code: 'KeyF' },
    centerCam: { kind: 'key', code: 'KeyY' },
    toggleCam: { kind: 'key', code: 'KeyV' },
    scoreboard: { kind: 'key', code: 'Tab' },
    help: { kind: 'key', code: 'KeyH' },
  },
  gamepad: {
    sprint: { kind: 'padButton', index: 4 }, // LB: correr manteniendo LS con el pulgar izq
    jump: { kind: 'padButton', index: 0 }, // A / ✕: salto / remate aéreo (estándar)
    dive: { kind: 'padButton', index: 1 }, // B / ○: lanzarse / plancha en un solo botón
    backhand: { kind: 'padButton', index: 6 }, // LT / L2: revés
    forehand: { kind: 'padButton', index: 7 }, // RT / R2: derecha
    lob: { kind: 'padButton', index: 3 }, // Y / △: globo (botón superior = tiro alto)
    effect: { kind: 'padButton', index: 5 }, // RB / R1: efecto + sin soltar RS
    lookBack: { kind: 'padButton', index: 2 }, // X / □: ver atrás 180° sin soltar LS
    centerCam: { kind: 'padButton', index: 11 }, // R3: centrar mira / cámara
    toggleCam: { kind: 'padButton', index: 12 }, // D↑: alternar 1P / 3P
    scoreboard: { kind: 'padButton', index: 8 }, // VIEW / SELECT: tabla del partido
    help: { kind: 'padButton', index: 15 }, // D→: mapa de controles
    pause: { kind: 'padButton', index: 9 }, // MENU / START: pausa
  },
};

const LEGACY_V1_GAMEPAD_DEFAULTS: SchemeBindings = {
  sprint: { kind: 'padButton', index: 4 },
  jump: { kind: 'padButton', index: 3 },
  dive: { kind: 'padCombo', mod: 5, index: 3 },
  backhand: { kind: 'padButton', index: 6 },
  forehand: { kind: 'padButton', index: 7 },
  lob: { kind: 'padButton', index: 1 },
  effect: { kind: 'padButton', index: 5 },
  lookBack: { kind: 'padButton', index: 10 },
  centerCam: { kind: 'padButton', index: 11 },
  toggleCam: { kind: 'padButton', index: 8 },
  scoreboard: { kind: 'padButton', index: 2 },
  pause: { kind: 'padButton', index: 9 },
};

function isLegacyV1GamepadDefaults(raw: Record<string, unknown>): boolean {
  const keys = Object.keys(LEGACY_V1_GAMEPAD_DEFAULTS) as ControlAction[];
  for (const action of keys) {
    const expected = LEGACY_V1_GAMEPAD_DEFAULTS[action];
    const candidate = raw[action];
    if (!isValidBinding(candidate) || !isSameBinding(candidate, expected)) {
      return false;
    }
  }
  return raw.help === undefined;
}

export function cloneDefaultBindings(): ControlBindings {
  return {
    'mouse-keyboard': { ...DEFAULT_CONTROL_BINDINGS['mouse-keyboard'] },
    'keyboard-only': { ...DEFAULT_CONTROL_BINDINGS['keyboard-only'] },
    gamepad: { ...DEFAULT_CONTROL_BINDINGS.gamepad },
  };
}

export function isSameBinding(a?: InputBinding | null, b?: InputBinding | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'key' && b.kind === 'key') return a.code === b.code;
  if (a.kind === 'mouse' && b.kind === 'mouse') return a.button === b.button;
  if (a.kind === 'padButton' && b.kind === 'padButton') return a.index === b.index;
  if (a.kind === 'padCombo' && b.kind === 'padCombo') {
    return a.mod === b.mod && a.index === b.index;
  }
  return false;
}

function isValidBinding(raw: unknown): raw is InputBinding {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'key' && typeof obj.code === 'string' && obj.code.length > 0) return true;
  if (obj.kind === 'mouse' && typeof obj.button === 'number' && obj.button >= 0 && obj.button <= 9) {
    return true;
  }
  if (
    obj.kind === 'padButton' &&
    typeof obj.index === 'number' &&
    obj.index >= 0 &&
    obj.index <= 20
  ) {
    return true;
  }
  if (
    obj.kind === 'padCombo' &&
    typeof obj.mod === 'number' &&
    typeof obj.index === 'number' &&
    obj.mod >= 0 &&
    obj.index >= 0
  ) {
    return true;
  }
  return false;
}

export function sanitizeControlBindings(raw: unknown): ControlBindings {
  const result = cloneDefaultBindings();
  if (!raw || typeof raw !== 'object') return result;
  const src = raw as Record<string, unknown>;

  for (const scheme of ['mouse-keyboard', 'keyboard-only', 'gamepad'] as const) {
    const schemeRaw = src[scheme];
    if (!schemeRaw || typeof schemeRaw !== 'object') continue;
    // Migrar automáticamente el mapeo antiguo v1 (sin sobrescribir remapeos personalizados)
    if (scheme === 'gamepad' && isLegacyV1GamepadDefaults(schemeRaw as Record<string, unknown>)) {
      result.gamepad = { ...DEFAULT_CONTROL_BINDINGS.gamepad };
      continue;
    }
    const defaults = DEFAULT_CONTROL_BINDINGS[scheme];
    for (const action of Object.keys(defaults) as ControlAction[]) {
      const candidate = (schemeRaw as Record<string, unknown>)[action];
      if (candidate === null) {
        result[scheme][action] = null;
      } else if (isValidBinding(candidate)) {
        if (scheme === 'keyboard-only' && candidate.kind === 'mouse') continue;
        if (scheme === 'gamepad' && (candidate.kind === 'key' || candidate.kind === 'mouse')) continue;
        if (scheme !== 'gamepad' && (candidate.kind === 'padButton' || candidate.kind === 'padCombo')) {
          continue;
        }
        result[scheme][action] = candidate;
      }
    }
  }
  return result;
}

export function getBinding(
  bindings: ControlBindings | undefined,
  scheme: ControlScheme,
  action: ControlAction,
): InputBinding | undefined {
  if (bindings && scheme in bindings && action in bindings[scheme]) {
    const value = bindings[scheme][action];
    if (value === null) return undefined;
    if (value !== undefined) return value;
  }
  return DEFAULT_CONTROL_BINDINGS[scheme][action] ?? undefined;
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'ESPACIO';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Enter':
      return 'ENTER';
    case 'Tab':
      return 'TAB';
    case 'Backspace':
      return 'RETRO';
    case 'CapsLock':
      return 'BLOQ';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'Backslash':
      return '\\';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    default:
      return code.toUpperCase().slice(0, 7);
  }
}

export function formatMouseButton(button: number): string {
  switch (button) {
    case 0:
      return 'CLIC IZQ';
    case 1:
      return 'CLIC MED';
    case 2:
      return 'CLIC DER';
    case 3:
      return 'BOTÓN 4';
    case 4:
      return 'BOTÓN 5';
    default:
      return `RATÓN ${button + 1}`;
  }
}

export function formatPadButton(index: number): {
  label: string;
  shape: 'pill' | 'circle' | 'stick';
} {
  switch (index) {
    case 0:
      return { label: 'A', shape: 'circle' };
    case 1:
      return { label: 'B', shape: 'circle' };
    case 2:
      return { label: 'X', shape: 'circle' };
    case 3:
      return { label: 'Y', shape: 'circle' };
    case 4:
      return { label: 'LB', shape: 'pill' };
    case 5:
      return { label: 'RB', shape: 'pill' };
    case 6:
      return { label: 'LT', shape: 'pill' };
    case 7:
      return { label: 'RT', shape: 'pill' };
    case 8:
      return { label: 'VIEW', shape: 'pill' };
    case 9:
      return { label: 'MENU', shape: 'pill' };
    case 10:
      return { label: 'L3', shape: 'stick' };
    case 11:
      return { label: 'R3', shape: 'stick' };
    case 12:
      return { label: 'D↑', shape: 'pill' };
    case 13:
      return { label: 'D↓', shape: 'pill' };
    case 14:
      return { label: 'D←', shape: 'pill' };
    case 15:
      return { label: 'D→', shape: 'pill' };
    default:
      return { label: `B${index}`, shape: 'pill' };
  }
}
