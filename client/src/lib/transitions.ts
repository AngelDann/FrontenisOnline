export type TransitionDirection = 'ltr' | 'rtl';

export type TransitionSfxKind =
  | 'wipe'
  | 'replay'
  | 'match'
  | 'save'
  | 'victory'
  | 'defeat'
  | 'silent';

export type TransitionBadgeIcon =
  | 'none'
  | 'ball'
  | 'rec'
  | 'live'
  | 'check'
  | 'trophy'
  | 'flag'
  | 'sparkles'
  | 'graduation';

export type TransitionPresetId =
  | 'match_start'
  | 'rematch'
  | 'tutorial_start'
  | 'intro_lineup'
  | 'intro_to_live'
  | 'replay_in'
  | 'replay_out'
  | 'match_victory'
  | 'match_defeat'
  | 'locker_open'
  | 'locker_close'
  | 'customization_save'
  | 'profile_save'
  | 'nav_forward'
  | 'nav_back'
  | 'exit_to_menu';

export interface TransitionPalette {
  /** Franja frontal de alto contraste (ej. #d9ff3f lima, #f43f5e REC) */
  leadColor: string;
  /** Segunda franja dinámica complementaria */
  midColor: string;
  /** Color superior del telón principal */
  panelFrom: string;
  /** Color inferior del telón principal */
  panelTo: string;
  /** Borde luminoso final al abrir la escena */
  trailColor: string;
  /** Color principal del emblema y etiqueta central */
  accentText: string;
}

export interface TransitionPreset {
  id: TransitionPresetId;
  direction: TransitionDirection;
  /** Duración del barrido de entrada hasta cubrir 100% (ms) */
  enterMs: number;
  /** Pausa breve en cobertura total para el corte limpio y lectura del stinger (ms) */
  holdMs: number;
  /** Duración del barrido de salida revelando la nueva escena (ms) */
  exitMs: number;
  palette: TransitionPalette;
  sfx: TransitionSfxKind;
  badgeIcon: TransitionBadgeIcon;
  title?: string;
  subtitle?: string;
  /** Si es true, reduce el peso visual (ej. cortes rápidos entre tomas de intro o menús) */
  compact?: boolean;
}

export interface TransitionOverrides {
  title?: string;
  subtitle?: string;
  direction?: TransitionDirection;
  palette?: Partial<TransitionPalette>;
}

export interface ActiveTransition {
  key: number;
  preset: TransitionPreset;
  /** 'full' = entra -> cubre (midpoint) -> sale; 'reveal' = cubre al instante -> sale */
  mode: 'full' | 'reveal';
  reducedMotion: boolean;
}

const PALETTES: Record<string, TransitionPalette> = {
  match: {
    leadColor: '#d9ff3f',
    midColor: '#22d3ee',
    panelFrom: '#061423',
    panelTo: '#0c2d2a',
    trailColor: '#d9ff3f',
    accentText: '#d9ff3f',
  },
  rematch: {
    leadColor: '#f59e0b',
    midColor: '#d9ff3f',
    panelFrom: '#160f06',
    panelTo: '#0b1c2c',
    trailColor: '#fbbf24',
    accentText: '#d9ff3f',
  },
  replayIn: {
    leadColor: '#f43f5e',
    midColor: '#d9ff3f',
    panelFrom: '#090d1a',
    panelTo: '#1f0b17',
    trailColor: '#38bdf8',
    accentText: '#fb7185',
  },
  replayOut: {
    leadColor: '#38bdf8',
    midColor: '#d9ff3f',
    panelFrom: '#061322',
    panelTo: '#0d2538',
    trailColor: '#d9ff3f',
    accentText: '#38bdf8',
  },
  victory: {
    leadColor: '#d9ff3f',
    midColor: '#facc15',
    panelFrom: '#0b1d14',
    panelTo: '#1e2708',
    trailColor: '#fde047',
    accentText: '#d9ff3f',
  },
  defeat: {
    leadColor: '#fb7185',
    midColor: '#f97316',
    panelFrom: '#1a0910',
    panelTo: '#0b1220',
    trailColor: '#f43f5e',
    accentText: '#fda4af',
  },
  save: {
    leadColor: '#34d399',
    midColor: '#d9ff3f',
    panelFrom: '#051c17',
    panelTo: '#0a1e2e',
    trailColor: '#6ee7b7',
    accentText: '#d9ff3f',
  },
  locker: {
    leadColor: '#d9ff3f',
    midColor: '#38bdf8',
    panelFrom: '#091121',
    panelTo: '#13223b',
    trailColor: '#d9ff3f',
    accentText: '#d9ff3f',
  },
  nav: {
    leadColor: '#38bdf8',
    midColor: '#d9ff3f',
    panelFrom: '#071120',
    panelTo: '#0d1d34',
    trailColor: '#38bdf8',
    accentText: '#38bdf8',
  },
  tutorial: {
    leadColor: '#a3e635',
    midColor: '#2dd4bf',
    panelFrom: '#071c19',
    panelTo: '#0b1d2e',
    trailColor: '#d9ff3f',
    accentText: '#d9ff3f',
  },
  lineup: {
    leadColor: '#38bdf8',
    midColor: '#fb923c',
    panelFrom: '#08101f',
    panelTo: '#111b30',
    trailColor: '#d9ff3f',
    accentText: '#ffffff',
  },
};

export const TRANSITION_PRESETS: Record<TransitionPresetId, TransitionPreset> = {
  match_start: {
    id: 'match_start',
    direction: 'ltr',
    enterMs: 440,
    holdMs: 440,
    exitMs: 480,
    palette: PALETTES.match,
    sfx: 'match',
    badgeIcon: 'ball',
    title: 'INICIO DE PARTIDO',
  },
  rematch: {
    id: 'rematch',
    direction: 'ltr',
    enterMs: 400,
    holdMs: 400,
    exitMs: 440,
    palette: PALETTES.rematch,
    sfx: 'match',
    badgeIcon: 'ball',
    title: 'REVANCHA',
  },
  tutorial_start: {
    id: 'tutorial_start',
    direction: 'ltr',
    enterMs: 400,
    holdMs: 380,
    exitMs: 440,
    palette: PALETTES.tutorial,
    sfx: 'match',
    badgeIcon: 'graduation',
    title: 'TUTORIAL',
    subtitle: 'PRÁCTICA EN CANCHA',
  },
  intro_lineup: {
    id: 'intro_lineup',
    direction: 'ltr',
    enterMs: 260,
    holdMs: 140,
    exitMs: 300,
    palette: PALETTES.lineup,
    sfx: 'wipe',
    badgeIcon: 'none',
    compact: true,
  },
  intro_to_live: {
    id: 'intro_to_live',
    direction: 'ltr',
    enterMs: 350,
    holdMs: 300,
    exitMs: 380,
    palette: PALETTES.match,
    sfx: 'match',
    badgeIcon: 'live',
    title: '¡A JUGAR!',
    subtitle: 'EN VIVO',
  },
  replay_in: {
    id: 'replay_in',
    direction: 'ltr',
    enterMs: 360,
    holdMs: 360,
    exitMs: 400,
    palette: PALETTES.replayIn,
    sfx: 'replay',
    badgeIcon: 'rec',
    title: 'REPETICIÓN',
    subtitle: 'CÁMARA TV · 60 FPS',
  },
  replay_out: {
    id: 'replay_out',
    direction: 'rtl',
    enterMs: 330,
    holdMs: 280,
    exitMs: 370,
    palette: PALETTES.replayOut,
    sfx: 'wipe',
    badgeIcon: 'live',
    title: 'EN VIVO',
    subtitle: 'SIGUIENTE SAQUE',
  },
  match_victory: {
    id: 'match_victory',
    direction: 'ltr',
    enterMs: 460,
    holdMs: 480,
    exitMs: 500,
    palette: PALETTES.victory,
    sfx: 'victory',
    badgeIcon: 'trophy',
    title: '¡VICTORIA!',
    subtitle: 'FINAL DEL PARTIDO',
  },
  match_defeat: {
    id: 'match_defeat',
    direction: 'ltr',
    enterMs: 460,
    holdMs: 460,
    exitMs: 500,
    palette: PALETTES.defeat,
    sfx: 'defeat',
    badgeIcon: 'flag',
    title: 'FINAL DEL PARTIDO',
    subtitle: 'RESUMEN DE ENCUENTRO',
  },
  locker_open: {
    id: 'locker_open',
    direction: 'ltr',
    enterMs: 340,
    holdMs: 240,
    exitMs: 370,
    palette: PALETTES.locker,
    sfx: 'wipe',
    badgeIcon: 'sparkles',
    title: 'EQUIPAMIENTO',
    compact: true,
  },
  locker_close: {
    id: 'locker_close',
    direction: 'rtl',
    enterMs: 290,
    holdMs: 150,
    exitMs: 330,
    palette: PALETTES.nav,
    sfx: 'wipe',
    badgeIcon: 'none',
    compact: true,
  },
  customization_save: {
    id: 'customization_save',
    direction: 'rtl',
    enterMs: 340,
    holdMs: 360,
    exitMs: 380,
    palette: PALETTES.save,
    sfx: 'save',
    badgeIcon: 'check',
    title: 'EQUIPAMIENTO GUARDADO',
  },
  profile_save: {
    id: 'profile_save',
    direction: 'ltr',
    enterMs: 340,
    holdMs: 350,
    exitMs: 380,
    palette: PALETTES.save,
    sfx: 'save',
    badgeIcon: 'check',
    title: 'PERFIL GUARDADO',
  },
  nav_forward: {
    id: 'nav_forward',
    direction: 'ltr',
    enterMs: 290,
    holdMs: 150,
    exitMs: 330,
    palette: PALETTES.nav,
    sfx: 'wipe',
    badgeIcon: 'none',
    compact: true,
  },
  nav_back: {
    id: 'nav_back',
    direction: 'rtl',
    enterMs: 290,
    holdMs: 150,
    exitMs: 330,
    palette: PALETTES.nav,
    sfx: 'wipe',
    badgeIcon: 'none',
    compact: true,
  },
  exit_to_menu: {
    id: 'exit_to_menu',
    direction: 'rtl',
    enterMs: 340,
    holdMs: 240,
    exitMs: 370,
    palette: PALETTES.nav,
    sfx: 'wipe',
    badgeIcon: 'ball',
    title: 'MENÚ PRINCIPAL',
    compact: true,
  },
};

export function resolveTransitionPreset(
  id: TransitionPresetId,
  overrides?: TransitionOverrides,
): TransitionPreset {
  const base = TRANSITION_PRESETS[id];
  if (!overrides) return base;
  return {
    ...base,
    direction: overrides.direction ?? base.direction,
    title: overrides.title !== undefined ? overrides.title : base.title,
    subtitle: overrides.subtitle !== undefined ? overrides.subtitle : base.subtitle,
    palette: overrides.palette ? { ...base.palette, ...overrides.palette } : base.palette,
  };
}
