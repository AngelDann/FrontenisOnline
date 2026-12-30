export type RacketId = 'clasica' | 'canon' | 'bisturi' | 'pluma' | 'muro';

export interface RacketStatDeltas {
  speed: number;   // -1..+1
  power: number;   // -1..+2
  stamina: number; // -1..+1
  control: number; // -1..+1
}

export interface RacketVisualPalette {
  frameHex: number;
  frameCss: string;
  accentHex: number;
  accentCss: string;
  gripHex: number;
  stringsHex: number;
  stringsCss: string;
  bumperHex: number;
  glowHex: number;
  /** Escala de la cabeza respecto al estándar (1.0 = base) */
  headScaleX: number;
  headScaleY: number;
  /** Grosor del marco (tubo del toro) */
  frameThickness: number;
  /** Barra estabilizadora transversal en el cuello (ej. Muro) */
  hasBridgeBar?: boolean;
  /** Perfil del cuello */
  throatStyle: 'classic' | 'heavy' | 'slim' | 'open' | 'reinforced';
}

export interface RacketDefinition {
  id: RacketId;
  name: string;
  subtitle: string;
  style: string;
  idealFor: string;
  initials: string;
  deltas: RacketStatDeltas;
  visual: RacketVisualPalette;
}

export const RACKET_ROSTER: readonly RacketDefinition[] = [
  {
    id: 'clasica',
    name: 'Clásica',
    subtitle: 'Base',
    style: 'Equilibrada',
    idealFor: 'Aprender y no sacrificar nada.',
    initials: 'CL',
    deltas: { speed: 0, power: 0, stamina: 0, control: 0 },
    visual: {
      frameHex: 0x2d3036,
      frameCss: '#2d3036',
      accentHex: 0xd9ff3f,
      accentCss: '#d9ff3f',
      gripHex: 0x181c22,
      stringsHex: 0xe5e7eb,
      stringsCss: '#e5e7eb',
      bumperHex: 0xd9ff3f,
      glowHex: 0xd9ff3f,
      headScaleX: 1.0,
      headScaleY: 1.0,
      frameThickness: 1.0,
      throatStyle: 'classic',
    },
  },
  {
    id: 'canon',
    name: 'Cañón',
    subtitle: 'Cabeza pesada',
    style: 'Ofensiva',
    idealFor: 'Remates y juego rápido al frontis.',
    initials: 'CN',
    deltas: { speed: -1, power: 2, stamina: -1, control: 0 },
    visual: {
      frameHex: 0x1f191a,
      frameCss: '#1f191a',
      accentHex: 0xff4d2e,
      accentCss: '#ff4d2e',
      gripHex: 0x1c1414,
      stringsHex: 0xfdba74,
      stringsCss: '#fdba74',
      bumperHex: 0xf97316,
      glowHex: 0xff4500,
      headScaleX: 1.08,
      headScaleY: 1.06,
      frameThickness: 1.28,
      throatStyle: 'heavy',
    },
  },
  {
    id: 'bisturi',
    name: 'Bisturí',
    subtitle: 'Tensión alta',
    style: 'Precisión',
    idealFor: 'Efecto, dos paredes y tiros perfectos.',
    initials: 'BS',
    deltas: { speed: 0, power: -1, stamina: 0, control: 1 },
    visual: {
      frameHex: 0x0f2a33,
      frameCss: '#0f2a33',
      accentHex: 0x22d3ee,
      accentCss: '#22d3ee',
      gripHex: 0x0b1720,
      stringsHex: 0xa5f3fc,
      stringsCss: '#a5f3fc',
      bumperHex: 0x38bdf8,
      glowHex: 0x22d3ee,
      headScaleX: 0.91,
      headScaleY: 1.05,
      frameThickness: 0.84,
      throatStyle: 'slim',
    },
  },
  {
    id: 'pluma',
    name: 'Pluma',
    subtitle: 'Ultraligera',
    style: 'Agilidad',
    idealFor: 'Llegar a todo y aguantar peloteos largos.',
    initials: 'PL',
    deltas: { speed: 1, power: -1, stamina: 1, control: -1 },
    visual: {
      frameHex: 0xe2e8f0,
      frameCss: '#e2e8f0',
      accentHex: 0x38bdf8,
      accentCss: '#38bdf8',
      gripHex: 0xf1f5f9,
      stringsHex: 0xf8fafc,
      stringsCss: '#f8fafc',
      bumperHex: 0x7dd3fc,
      glowHex: 0xbae6fd,
      headScaleX: 0.96,
      headScaleY: 0.96,
      frameThickness: 0.78,
      throatStyle: 'open',
    },
  },
  {
    id: 'muro',
    name: 'Muro',
    subtitle: 'Estable',
    style: 'Defensiva',
    idealFor: 'Zagueros: devolver bolas pesadas desde atrás con aguante.',
    initials: 'MR',
    deltas: { speed: -1, power: 1, stamina: 1, control: -1 },
    visual: {
      frameHex: 0x33382c,
      frameCss: '#33382c',
      accentHex: 0xd4a03e,
      accentCss: '#d4a03e',
      gripHex: 0x262920,
      stringsHex: 0xfde68a,
      stringsCss: '#fde68a',
      bumperHex: 0xb4842c,
      glowHex: 0xfacc15,
      headScaleX: 1.1,
      headScaleY: 1.0,
      frameThickness: 1.24,
      hasBridgeBar: true,
      throatStyle: 'reinforced',
    },
  },
] as const;

export const RACKET_IDS: readonly RacketId[] = [
  'clasica',
  'canon',
  'bisturi',
  'pluma',
  'muro',
];

export function resolveRacketId(raw?: string | null): RacketId {
  if (
    raw === 'clasica' ||
    raw === 'canon' ||
    raw === 'bisturi' ||
    raw === 'pluma' ||
    raw === 'muro'
  ) {
    return raw;
  }
  return 'clasica';
}

export function getRacketDef(raw?: string | null): RacketDefinition {
  const id = resolveRacketId(raw);
  return RACKET_ROSTER.find((r) => r.id === id) ?? RACKET_ROSTER[0];
}

export interface RacketModifiers {
  speedMult: number;
  accelMult: number;
  powerMult: number;
  staminaDrainMult: number;
  staminaRegenMult: number;
  spinMult: number;
}

/**
 * Cada punto de raqueta mueve ~3.5% en velocidad/potencia (vs ~5.5–6% en personaje),
 * ~5% en estamina y ~8% en efecto/control, para afinar el estilo sin eclipsar al personaje.
 */
export function getRacketModifiers(raw?: string | null): RacketModifiers {
  const { deltas } = getRacketDef(raw);
  return {
    speedMult: 1 + deltas.speed * 0.035,
    accelMult: 1 + deltas.speed * 0.035,
    powerMult: 1 + deltas.power * 0.035,
    staminaDrainMult: 1 - deltas.stamina * 0.05,
    staminaRegenMult: 1 + deltas.stamina * 0.05,
    spinMult: 1 + deltas.control * 0.08,
  };
}

/**
 * Topes globales para evitar combinaciones rotas (ej. Alba + Cañón no supera +14% de potencia).
 */
export const COMBINED_MODIFIER_CLAMPS = {
  speedMult: { min: 0.86, max: 1.14 },
  accelMult: { min: 0.84, max: 1.18 },
  powerMult: { min: 0.86, max: 1.14 },
  staminaDrainMult: { min: 0.76, max: 1.24 },
  staminaRegenMult: { min: 0.78, max: 1.28 },
  spinMult: { min: 0.70, max: 1.42 },
} as const;
