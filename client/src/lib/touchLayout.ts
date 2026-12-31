export type TouchControlId =
  | 'joystick'
  | 'sprint'
  | 'forehand'
  | 'backhand'
  | 'lob'
  | 'jump'
  | 'dive'
  | 'effect'
  | 'lookBack';

export type TouchLayoutPresetId = 'default' | 'lefty' | 'compact';
export type TouchFormFactor = 'phone-landscape' | 'phone-portrait' | 'tablet';

export interface TouchControlItemConfig {
  /** Posición horizontal del centro en % del ancho de pantalla (6..94) */
  x: number;
  /** Posición vertical del centro en % del alto de pantalla (14..93) */
  y: number;
  /** Multiplicador de tamaño individual (0.65..1.5) */
  scale: number;
  /** Multiplicador de opacidad individual (0.25..1.0) */
  opacity: number;
  /** Si es true, el botón se oculta del HUD y no intercepta toques */
  hidden?: boolean;
}

export type TouchItemsMap = Record<TouchControlId, TouchControlItemConfig>;

export interface TouchLayoutConfig {
  /** Versión de esquema para migraciones suaves de defaults */
  version?: number;
  /** Opacidad global de los controles táctiles (0.20..1.0) */
  globalOpacity: number;
  /** Escala global de los controles táctiles (0.7..1.4) */
  globalScale: number;
  /** Perfiles de posición/escala/opacidad por formato de pantalla */
  profiles: Record<TouchFormFactor, TouchItemsMap>;
  /** Alias retrocompatible (apunta al perfil phone-landscape) */
  items: TouchItemsMap;
}

export const TOUCH_LAYOUT_VERSION = 3;

export const TOUCH_CONTROL_IDS: readonly TouchControlId[] = [
  'joystick',
  'sprint',
  'forehand',
  'backhand',
  'lob',
  'jump',
  'dive',
  'effect',
  'lookBack',
] as const;

export const TOUCH_FORM_FACTORS: readonly TouchFormFactor[] = [
  'phone-landscape',
  'phone-portrait',
  'tablet',
] as const;

export const TOUCH_FORM_FACTOR_LABELS: Record<TouchFormFactor, string> = {
  'phone-landscape': 'Móvil horiz.',
  'phone-portrait': 'Móvil vert.',
  tablet: 'Tablet',
};

export const TOUCH_CONTROL_LABELS: Record<TouchControlId, string> = {
  joystick: 'Joystick',
  sprint: 'Sprint',
  forehand: 'Derecha / Sacar',
  backhand: 'Revés',
  lob: 'Globo',
  jump: 'Saltar',
  dive: 'Salvar',
  effect: 'Efecto +',
  lookBack: 'Ver 180° (1P)',
};

/**
 * Clasifica el viewport actual para aplicar el arco ergonómico adecuado:
 * - tablet: lado corto >= 600px y lado largo >= 820px (iPad, Android tablet o escritorio táctil)
 * - phone-portrait: celular en vertical
 * - phone-landscape: celular en horizontal
 */
export function detectTouchFormFactor(width: number, height: number): TouchFormFactor {
  const minSide = Math.min(width, height);
  const maxSide = Math.max(width, height);
  if (minSide >= 600 && maxSide >= 820) return 'tablet';
  if (height > width) return 'phone-portrait';
  return 'phone-landscape';
}

export function getViewportTouchScale(width: number, height: number): number {
  const form = detectTouchFormFactor(width, height);
  if (form === 'tablet') {
    return Math.min(width, height) >= 800 ? 1.04 : 0.96;
  }
  if (form === 'phone-portrait') {
    return width < 380 ? 0.76 : 0.80;
  }
  // phone-landscape (en navegadores móviles las barras del navegador reducen mucho el alto útil)
  const shortSide = Math.min(width, height);
  if (shortSide < 310) return 0.70;
  if (shortSide < 365) return 0.77;
  if (shortSide < 420) return 0.84;
  return 0.92;
}

/** Celular horizontal: arco ergonómico amplio con centro despejado */
export const PHONE_LANDSCAPE_ITEMS: TouchItemsMap = {
  joystick: { x: 12, y: 76, scale: 1.0, opacity: 1.0 },
  sprint:   { x: 12, y: 48, scale: 1.0, opacity: 1.0 },
  forehand: { x: 91, y: 80, scale: 1.0, opacity: 1.0 },
  backhand: { x: 78, y: 84, scale: 1.0, opacity: 1.0 },
  lob:      { x: 80, y: 62, scale: 1.0, opacity: 1.0 },
  jump:     { x: 91, y: 56, scale: 1.0, opacity: 1.0 },
  dive:     { x: 70, y: 70, scale: 1.0, opacity: 1.0 },
  effect:   { x: 89, y: 40, scale: 1.0, opacity: 1.0 },
  lookBack: { x: 76, y: 45, scale: 1.0, opacity: 1.0 },
};

/** Celular vertical: clúster compacto en la zona inferior con separación horizontal limpia */
export const PHONE_PORTRAIT_ITEMS: TouchItemsMap = {
  joystick: { x: 17, y: 85, scale: 1.0, opacity: 1.0 },
  sprint:   { x: 17, y: 71, scale: 1.0, opacity: 1.0 },
  forehand: { x: 87, y: 86, scale: 1.0, opacity: 1.0 },
  backhand: { x: 68, y: 89, scale: 1.0, opacity: 1.0 },
  lob:      { x: 70, y: 77, scale: 1.0, opacity: 1.0 },
  jump:     { x: 88, y: 74, scale: 1.0, opacity: 1.0 },
  dive:     { x: 52, y: 84, scale: 1.0, opacity: 1.0 },
  effect:   { x: 88, y: 63, scale: 1.0, opacity: 1.0 },
  lookBack: { x: 70, y: 66, scale: 1.0, opacity: 1.0 },
};

/** Tablet (horizontal y vertical): clústeres agrupados en las esquinas inferiores al alcance real del pulgar */
export const TABLET_ITEMS: TouchItemsMap = {
  joystick: { x: 11, y: 82, scale: 1.0, opacity: 1.0 },
  sprint:   { x: 11, y: 67, scale: 1.0, opacity: 1.0 },
  forehand: { x: 91, y: 84, scale: 1.0, opacity: 1.0 },
  backhand: { x: 81, y: 86, scale: 1.0, opacity: 1.0 },
  lob:      { x: 82, y: 74, scale: 1.0, opacity: 1.0 },
  jump:     { x: 91, y: 71, scale: 1.0, opacity: 1.0 },
  dive:     { x: 73, y: 78, scale: 1.0, opacity: 1.0 },
  effect:   { x: 90, y: 60, scale: 1.0, opacity: 1.0 },
  lookBack: { x: 80, y: 63, scale: 1.0, opacity: 1.0 },
};

export const DEFAULT_ITEMS_BY_FORM: Record<TouchFormFactor, TouchItemsMap> = {
  'phone-landscape': PHONE_LANDSCAPE_ITEMS,
  'phone-portrait': PHONE_PORTRAIT_ITEMS,
  tablet: TABLET_ITEMS,
};

export const DEFAULT_TOUCH_ITEMS: TouchItemsMap = PHONE_LANDSCAPE_ITEMS;

function clampNum(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function cloneItemsMap(src: TouchItemsMap): TouchItemsMap {
  const out = {} as TouchItemsMap;
  for (const id of TOUCH_CONTROL_IDS) {
    out[id] = { ...src[id] };
  }
  return out;
}

export function buildPresetItemsForForm(
  form: TouchFormFactor,
  preset: TouchLayoutPresetId,
): TouchItemsMap {
  const baseMap = DEFAULT_ITEMS_BY_FORM[form];
  const out = {} as TouchItemsMap;
  for (const id of TOUCH_CONTROL_IDS) {
    const base = baseMap[id];
    if (preset === 'lefty') {
      out[id] = {
        x: Math.round((100 - base.x) * 10) / 10,
        y: base.y,
        scale: base.scale,
        opacity: base.opacity,
        hidden: false,
      };
    } else if (preset === 'compact') {
      const pulledX = base.x < 50 ? Math.max(8, base.x - 2) : Math.min(93, base.x + 2);
      const pulledY = Math.min(90, base.y + 3);
      out[id] = {
        x: pulledX,
        y: pulledY,
        scale: 0.92,
        opacity: 1.0,
        hidden: false,
      };
    } else {
      out[id] = { ...base, hidden: false };
    }
  }
  return out;
}

export function cloneTouchLayout(layout: TouchLayoutConfig): TouchLayoutConfig {
  const profiles: Record<TouchFormFactor, TouchItemsMap> = {
    'phone-landscape': cloneItemsMap(layout.profiles['phone-landscape']),
    'phone-portrait': cloneItemsMap(layout.profiles['phone-portrait']),
    tablet: cloneItemsMap(layout.profiles.tablet),
  };
  return {
    version: TOUCH_LAYOUT_VERSION,
    globalOpacity: layout.globalOpacity,
    globalScale: layout.globalScale,
    profiles,
    items: cloneItemsMap(profiles['phone-landscape']),
  };
}

export function getTouchLayoutPreset(preset: TouchLayoutPresetId): TouchLayoutConfig {
  const profiles: Record<TouchFormFactor, TouchItemsMap> = {
    'phone-landscape': buildPresetItemsForForm('phone-landscape', preset),
    'phone-portrait': buildPresetItemsForForm('phone-portrait', preset),
    tablet: buildPresetItemsForForm('tablet', preset),
  };
  return {
    version: TOUCH_LAYOUT_VERSION,
    globalOpacity: 1.0,
    globalScale: preset === 'compact' ? 0.88 : 1.0,
    profiles,
    items: cloneItemsMap(profiles['phone-landscape']),
  };
}

export function applyPresetToFormFactor(
  layout: TouchLayoutConfig,
  form: TouchFormFactor,
  preset: TouchLayoutPresetId,
): TouchLayoutConfig {
  const next = cloneTouchLayout(layout);
  next.version = TOUCH_LAYOUT_VERSION;
  next.profiles[form] = buildPresetItemsForForm(form, preset);
  next.globalOpacity = 1.0;
  next.globalScale = preset === 'compact' ? 0.88 : 1.0;
  if (form === 'phone-landscape') {
    next.items = cloneItemsMap(next.profiles['phone-landscape']);
  }
  return next;
}

export function getTouchItemsForForm(
  layout: TouchLayoutConfig,
  form: TouchFormFactor,
): TouchItemsMap {
  return layout.profiles?.[form] ?? DEFAULT_ITEMS_BY_FORM[form];
}

function sanitizeItemsMap(raw: unknown, defaults: TouchItemsMap): TouchItemsMap {
  const rawItems =
    raw && typeof raw === 'object'
      ? (raw as Partial<Record<TouchControlId, Partial<TouchControlItemConfig>>>)
      : {};
  const out = {} as TouchItemsMap;
  for (const id of TOUCH_CONTROL_IDS) {
    const def = defaults[id];
    const it = rawItems[id];
    out[id] = {
      x:
        typeof it?.x === 'number' && Number.isFinite(it.x)
          ? clampNum(it.x, 6, 94)
          : def.x,
      y:
        typeof it?.y === 'number' && Number.isFinite(it.y)
          ? clampNum(it.y, 14, 93)
          : def.y,
      scale:
        typeof it?.scale === 'number' && Number.isFinite(it.scale)
          ? clampNum(it.scale, 0.65, 1.5)
          : def.scale,
      opacity:
        typeof it?.opacity === 'number' && Number.isFinite(it.opacity)
          ? clampNum(it.opacity, 0.25, 1.0)
          : def.opacity,
      hidden: typeof it?.hidden === 'boolean' ? it.hidden : false,
    };
  }
  return out;
}

export function sanitizeTouchLayout(
  raw: unknown,
  legacySize?: 'compact' | 'normal' | 'large',
): TouchLayoutConfig {
  const fallback = getTouchLayoutPreset('default');
  if (legacySize === 'compact') fallback.globalScale = 0.86;
  else if (legacySize === 'large') fallback.globalScale = 1.14;

  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const obj = raw as Partial<TouchLayoutConfig>;
  const rawVersion = typeof obj.version === 'number' ? obj.version : 1;
  let globalOpacity =
    typeof obj.globalOpacity === 'number' && Number.isFinite(obj.globalOpacity)
      ? clampNum(obj.globalOpacity, 0.2, 1.0)
      : fallback.globalOpacity;
  // Migración suave: si el jugador usaba una opacidad predeterminada anterior (0.88, 0.76, 0.58 o 0.50), actualizar a 1.0 (100%)
  if (
    rawVersion < TOUCH_LAYOUT_VERSION &&
    (Math.abs(globalOpacity - 0.88) < 0.015 ||
      Math.abs(globalOpacity - 0.76) < 0.015 ||
      Math.abs(globalOpacity - 0.58) < 0.015 ||
      Math.abs(globalOpacity - 0.50) < 0.015)
  ) {
    globalOpacity = fallback.globalOpacity;
  }
  const globalScale =
    typeof obj.globalScale === 'number' && Number.isFinite(obj.globalScale)
      ? clampNum(obj.globalScale, 0.7, 1.4)
      : fallback.globalScale;

  const rawProfiles =
    obj.profiles && typeof obj.profiles === 'object'
      ? (obj.profiles as Partial<Record<TouchFormFactor, unknown>>)
      : null;

  const phoneLandscape = sanitizeItemsMap(
    rawProfiles?.['phone-landscape'] ?? obj.items,
    PHONE_LANDSCAPE_ITEMS,
  );
  const phonePortrait = sanitizeItemsMap(
    rawProfiles?.['phone-portrait'],
    PHONE_PORTRAIT_ITEMS,
  );
  const tablet = sanitizeItemsMap(rawProfiles?.tablet, TABLET_ITEMS);

  return {
    version: TOUCH_LAYOUT_VERSION,
    globalOpacity,
    globalScale,
    profiles: {
      'phone-landscape': phoneLandscape,
      'phone-portrait': phonePortrait,
      tablet,
    },
    items: cloneItemsMap(phoneLandscape),
  };
}

export function touchScaleToLegacySize(scale: number): 'compact' | 'normal' | 'large' {
  if (scale <= 0.92) return 'compact';
  if (scale >= 1.08) return 'large';
  return 'normal';
}
