import {
  CloudRain,
  Moon,
  Snowflake,
  Sun,
  Sunset,
  type LucideIcon,
} from 'lucide-react';
import type { LightingPreset } from './storage';

export interface LightingPresetInfo {
  id: LightingPreset;
  label: string;
  icon: LucideIcon;
  /** Clases del botón activo en modales (SoloSetup / Settings) */
  activeClass: string;
  /** Color semántico del icono */
  iconClass: string;
  /** Clases del botón pill de ciclo rápido en MainMenu */
  pillTone: string;
  /** Clases del botón activo en LoadoutScreen */
  loadoutTone: string;
  /** Resplandor ambiental en LoadingScreen */
  ambientGlow: string;
}

export const LIGHTING_PRESET_INFO: readonly LightingPresetInfo[] = [
  {
    id: 'morning',
    label: 'Mañana',
    icon: Sun,
    activeClass: 'border-sky-300 bg-sky-400/20 text-white',
    iconClass: 'text-sky-300',
    pillTone: 'text-sky-300 border-sky-300/45 hover:border-sky-300',
    loadoutTone: 'text-sky-300 border-sky-300 bg-sky-400/20',
    ambientGlow: 'rgba(56, 189, 248, 0.14)',
  },
  {
    id: 'golden',
    label: 'Tarde',
    icon: Sunset,
    activeClass: 'border-amber-300 bg-amber-400/20 text-white',
    iconClass: 'text-amber-300',
    pillTone: 'text-amber-300 border-amber-300/45 hover:border-amber-300',
    loadoutTone: 'text-amber-300 border-amber-300 bg-amber-400/20',
    ambientGlow: 'rgba(251, 191, 36, 0.13)',
  },
  {
    id: 'night',
    label: 'Noche',
    icon: Moon,
    activeClass: 'border-indigo-300 bg-indigo-500/25 text-white',
    iconClass: 'text-indigo-300',
    pillTone: 'text-indigo-300 border-indigo-400/50 hover:border-indigo-300',
    loadoutTone: 'text-indigo-300 border-indigo-300 bg-indigo-500/25',
    ambientGlow: 'rgba(99, 102, 241, 0.18)',
  },
  {
    id: 'rain',
    label: 'Lluvia',
    icon: CloudRain,
    activeClass: 'border-cyan-300 bg-cyan-500/22 text-white',
    iconClass: 'text-cyan-300',
    pillTone: 'text-cyan-300 border-cyan-400/50 hover:border-cyan-300',
    loadoutTone: 'text-cyan-300 border-cyan-300 bg-cyan-500/22',
    ambientGlow: 'rgba(34, 211, 238, 0.15)',
  },
  {
    id: 'snow',
    label: 'Nieve',
    icon: Snowflake,
    activeClass: 'border-slate-100 bg-sky-200/22 text-white',
    iconClass: 'text-sky-100',
    pillTone: 'text-sky-100 border-sky-200/50 hover:border-white',
    loadoutTone: 'text-sky-100 border-sky-200 bg-sky-200/20',
    ambientGlow: 'rgba(186, 230, 253, 0.16)',
  },
] as const;

export function getLightingPresetInfo(id: LightingPreset): LightingPresetInfo {
  return LIGHTING_PRESET_INFO.find((p) => p.id === id) ?? LIGHTING_PRESET_INFO[1];
}

export function getNextLightingPreset(current: LightingPreset): LightingPreset {
  const idx = LIGHTING_PRESET_INFO.findIndex((p) => p.id === current);
  return LIGHTING_PRESET_INFO[(idx + 1) % LIGHTING_PRESET_INFO.length].id;
}
