import {
  COMBINED_MODIFIER_CLAMPS,
  getRacketModifiers,
  resolveRacketId,
} from './rackets.js';
import type { PlayTier } from './types.js';

export type CharacterId = 'pelotari' | 'alba' | 'kai' | 'bruno';

export interface CharacterStats {
  speed: number;   // 1..5
  power: number;   // 1..5
  stamina: number; // 1..5
  control: number; // 1..5
}

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  archetype: string;
  roleHint: 'delantero' | 'zaguero' | 'solo';
  accentColor: string;
  secondaryColor: string;
  initials: string;
  stats: CharacterStats;
  total: number;
}

export const CHARACTER_ROSTER: readonly CharacterDefinition[] = [
  {
    id: 'pelotari',
    name: 'Pelotari',
    archetype: 'Velocista (delantero)',
    roleHint: 'delantero',
    accentColor: '#f27420',
    secondaryColor: '#25272b',
    initials: 'PL',
    stats: { speed: 4, power: 3, stamina: 4, control: 2 },
    total: 13,
  },
  {
    id: 'alba',
    name: 'Alba',
    archetype: 'Rematadora (ofensiva)',
    roleHint: 'delantero',
    accentColor: '#dce1e8',
    secondaryColor: '#353940',
    initials: 'AL',
    stats: { speed: 3, power: 5, stamina: 2, control: 3 },
    total: 13,
  },
  {
    id: 'kai',
    name: 'Kai',
    archetype: 'Técnico (efecto/colocación)',
    roleHint: 'solo',
    accentColor: '#3ba6a8',
    secondaryColor: '#70549d',
    initials: 'KA',
    stats: { speed: 3, power: 2, stamina: 3, control: 5 },
    total: 13,
  },
  {
    id: 'bruno',
    name: 'Bruno',
    archetype: 'Veterano (zaguero/muro)',
    roleHint: 'zaguero',
    accentColor: '#6e7850',
    secondaryColor: '#3e4234',
    initials: 'BR',
    stats: { speed: 2, power: 4, stamina: 4, control: 3 },
    total: 13,
  },
] as const;

export const CHARACTER_IDS: readonly CharacterId[] = ['pelotari', 'alba', 'kai', 'bruno'];

export function resolveCharacterId(raw?: string | null): CharacterId {
  if (raw === 'pelotari' || raw === 'alba' || raw === 'kai' || raw === 'bruno') {
    return raw;
  }
  return 'pelotari';
}

export function getCharacterDef(raw?: string | null): CharacterDefinition {
  const id = resolveCharacterId(raw);
  return CHARACTER_ROSTER.find((c) => c.id === id) ?? CHARACTER_ROSTER[0];
}

export interface CharacterModifiers {
  speedMult: number;
  accelMult: number;
  powerMult: number;
  staminaDrainMult: number;
  staminaRegenMult: number;
  spinMult: number;
}

/**
 * Convierte las estadísticas balanceadas (total 13 pts) a multiplicadores de juego
 * centrados en 3 ≈ 1.00× para que cada arquetipo se sienta distinto y competitivo.
 */
export function getCharacterModifiers(raw?: string | null): CharacterModifiers {
  const { stats } = getCharacterDef(raw);
  return {
    // Velocidad 2..5 => 0.92x .. 1.10x
    speedMult: 0.92 + (stats.speed - 2) * 0.06,
    accelMult: 0.90 + (stats.speed - 2) * 0.07,
    // Potencia 2..5 => 0.91x .. 1.075x
    powerMult: 0.91 + (stats.power - 2) * 0.055,
    // Estamina 2..5 => menor gasto (1.14x .. 0.81x) y mayor regen (0.86x .. 1.19x)
    staminaDrainMult: 1.14 - (stats.stamina - 2) * 0.11,
    staminaRegenMult: 0.86 + (stats.stamina - 2) * 0.11,
    // Control 2..5 => curva de efecto / colocación (0.82x .. 1.30x)
    spinMult: 0.82 + (stats.control - 2) * 0.16,
  };
}

function clampMod(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface CombinedModifiers extends CharacterModifiers {
  cappedStats: {
    speed: boolean;
    power: boolean;
    stamina: boolean;
    control: boolean;
  };
}

export const NEUTRAL_MODIFIERS: CombinedModifiers = {
  speedMult: 1,
  accelMult: 1,
  powerMult: 1,
  staminaDrainMult: 1,
  staminaRegenMult: 1,
  spinMult: 1,
  cappedStats: {
    speed: false,
    power: false,
    stamina: false,
    control: false,
  },
};

export function resolvePlayTier(raw?: string | null): PlayTier {
  return raw === 'competitive' ? 'competitive' : 'casual';
}

/**
 * Devuelve los modificadores efectivos según el modo de juego:
 * - Casual: aplica las estadísticas reales de personaje + raqueta (con topes).
 * - Competitivo: personaje y raqueta son únicamente cosméticos (todos 1.0×).
 */
export function getEffectiveModifiers(
  characterRaw?: string | null,
  racketRaw?: string | null,
  playTier?: PlayTier | null,
): CombinedModifiers {
  if (resolvePlayTier(playTier) === 'competitive') {
    return NEUTRAL_MODIFIERS;
  }
  return getCombinedModifiers(characterRaw, racketRaw);
}

/**
 * Combina personaje + raqueta aplicando los topes globales (clamp)
 * para evitar combos rotos (ej. Alba + Cañón queda en el techo de +14% potencia).
 */
export function getCombinedModifiers(
  characterRaw?: string | null,
  racketRaw?: string | null,
): CombinedModifiers {
  const c = getCharacterModifiers(characterRaw);
  const r = getRacketModifiers(racketRaw);

  const rawSpeed = c.speedMult * r.speedMult;
  const rawAccel = c.accelMult * r.accelMult;
  const rawPower = c.powerMult * r.powerMult;
  const rawDrain = c.staminaDrainMult * r.staminaDrainMult;
  const rawRegen = c.staminaRegenMult * r.staminaRegenMult;
  const rawSpin = c.spinMult * r.spinMult;

  const speedMult = clampMod(
    rawSpeed,
    COMBINED_MODIFIER_CLAMPS.speedMult.min,
    COMBINED_MODIFIER_CLAMPS.speedMult.max,
  );
  const accelMult = clampMod(
    rawAccel,
    COMBINED_MODIFIER_CLAMPS.accelMult.min,
    COMBINED_MODIFIER_CLAMPS.accelMult.max,
  );
  const powerMult = clampMod(
    rawPower,
    COMBINED_MODIFIER_CLAMPS.powerMult.min,
    COMBINED_MODIFIER_CLAMPS.powerMult.max,
  );
  const staminaDrainMult = clampMod(
    rawDrain,
    COMBINED_MODIFIER_CLAMPS.staminaDrainMult.min,
    COMBINED_MODIFIER_CLAMPS.staminaDrainMult.max,
  );
  const staminaRegenMult = clampMod(
    rawRegen,
    COMBINED_MODIFIER_CLAMPS.staminaRegenMult.min,
    COMBINED_MODIFIER_CLAMPS.staminaRegenMult.max,
  );
  const spinMult = clampMod(
    rawSpin,
    COMBINED_MODIFIER_CLAMPS.spinMult.min,
    COMBINED_MODIFIER_CLAMPS.spinMult.max,
  );

  return {
    speedMult,
    accelMult,
    powerMult,
    staminaDrainMult,
    staminaRegenMult,
    spinMult,
    cappedStats: {
      speed: Math.abs(rawSpeed - speedMult) > 1e-4,
      power: Math.abs(rawPower - powerMult) > 1e-4,
      stamina: Math.abs(rawDrain - staminaDrainMult) > 1e-4 || Math.abs(rawRegen - staminaRegenMult) > 1e-4,
      control: Math.abs(rawSpin - spinMult) > 1e-4,
    },
  };
}

export interface LoadoutSynergy {
  label: string;
  kind: 'compensate' | 'specialize';
  description: string;
}

export function getLoadoutSynergy(
  characterRaw?: string | null,
  racketRaw?: string | null,
): LoadoutSynergy | null {
  const c = resolveCharacterId(characterRaw);
  const r = resolveRacketId(racketRaw);
  if (c === 'alba' && r === 'pluma') {
    return {
      label: 'Comodín',
      kind: 'compensate',
      description: 'Compensa la Estamina baja de Alba y la vuelve más ágil.',
    };
  }
  if (c === 'alba' && r === 'canon') {
    return {
      label: 'Artillera',
      kind: 'specialize',
      description: 'Máxima pegada permitida (+14% tope), exige cuidar la estamina.',
    };
  }
  if (c === 'kai' && r === 'bisturi') {
    return {
      label: 'Cirujano',
      kind: 'specialize',
      description: 'Efectos extremos con bolas más lentas si no colocas bien.',
    };
  }
  if (c === 'bruno' && r === 'muro') {
    return {
      label: 'Muralla',
      kind: 'specialize',
      description: 'Devuelve bolas pesadas desde atrás sin perder aguante.',
    };
  }
  if (c === 'pelotari' && r === 'pluma') {
    return {
      label: 'Correcaminos',
      kind: 'specialize',
      description: 'Cobertura total de cancha para peloteos eternos.',
    };
  }
  return null;
}
