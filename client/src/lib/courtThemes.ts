import type { CourtTheme } from './storage';

export interface CourtThemeInfo {
  id: CourtTheme;
  label: string;
  style: string;
  /** Fondo CSS de la tarjeta de previsualización */
  gradient: string;
  /** Color de acento para el borde activo / icono */
  accent: string;
}

export const COURT_THEME_INFO: readonly CourtThemeInfo[] = [
  {
    id: 'clasica',
    label: 'Clásica',
    style: 'Parque · Oficial',
    gradient: 'linear-gradient(135deg,#3f9e7a 0%,#246c51 55%,#1d4ed8 100%)',
    accent: '#facc15',
  },
  {
    id: 'pelotari',
    label: 'Pelotari',
    style: 'Fuego · Neón naranja',
    gradient: 'linear-gradient(135deg,#0b0b0d 0%,#3b1405 45%,#fb923c 100%)',
    accent: '#fb923c',
  },
  {
    id: 'alba',
    label: 'Alba',
    style: 'Punk · Industrial',
    gradient: 'linear-gradient(135deg,#2b2b2e 0%,#6b6b66 55%,#e5e5e5 100%)',
    accent: '#e5e7eb',
  },
  {
    id: 'kai',
    label: 'Kai',
    style: 'Synthwave · Retro audio',
    gradient: 'linear-gradient(135deg,#1b0a3d 0%,#7c1fa8 50%,#22d3ee 100%)',
    accent: '#22d3ee',
  },
  {
    id: 'bruno',
    label: 'Bruno',
    style: 'Táctico · Camuflaje',
    gradient: 'linear-gradient(135deg,#2e3a22 0%,#5b6b3a 55%,#a8996a 100%)',
    accent: '#a3b86c',
  },
] as const;

export function getCourtThemeInfo(id: CourtTheme): CourtThemeInfo {
  return COURT_THEME_INFO.find((t) => t.id === id) ?? COURT_THEME_INFO[0];
}
