import type { MatchState, PlayerInput } from '@frontenis/shared';
import type { GlyphAction } from '../components/InputGlyph';

export interface TutorialStep {
  id: string;
  index: number;
  title: string;
  shortGoal: string;
  glyphs: GlyphAction[];
  holdPrompt?: boolean;
  combineWithPlus?: boolean;
  targetPos?: { x: number; z: number };
  check: (ctx: TutorialCheckContext) => boolean;
}

export interface TutorialCheckContext {
  state: MatchState;
  localId: string;
  input: PlayerInput;
  reachedMoveTargets: number;
  sprintTicks: number;
  lastShotType: 'rasante' | 'alta' | null;
  lastShotHadEffect: boolean;
  validServes: number;
  rasanteHits: number;
  altaHits: number;
  effectHits: number;
  leftWallHits: number;
  jumpCount: number;
  diveCount: number;
  maxTutorialRally: number;
}

// Waypoints dentro de la zona legal de saque (z >= C5 + 0.15 = 17.65, x <= 9.4)
// para que no queden bloqueados por la regla de línea de saque en serve_ready.
export const TUTORIAL_WAYPOINTS = [
  { x: 2.8, z: 19.2 },
  { x: 7.4, z: 22.8 },
];

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'move',
    index: 1,
    title: 'Moverse',
    shortGoal: 'Toca los 2 aros en cancha',
    glyphs: ['move'],
    targetPos: TUTORIAL_WAYPOINTS[0],
    check: (ctx) => ctx.reachedMoveTargets >= 2,
  },
  {
    id: 'sprint',
    index: 2,
    title: 'Sprint',
    shortGoal: 'Corre manteniendo Sprint (usa estamina)',
    glyphs: ['sprint', 'move'],
    combineWithPlus: true,
    check: (ctx) => ctx.sprintTicks >= 12,
  },
  {
    id: 'serve',
    index: 3,
    title: 'Saque',
    shortGoal: 'Mantén y suelta entre C3 y C5',
    glyphs: ['backhand', 'forehand'],
    holdPrompt: true,
    check: (ctx) => ctx.validServes >= 1,
  },
  {
    id: 'rasante',
    index: 4,
    title: 'Revés / Derecha',
    shortGoal: 'Devuelve según el lado (mantén para cargar)',
    glyphs: ['backhand', 'forehand'],
    check: (ctx) => ctx.rasanteHits >= 1,
  },
  {
    id: 'alta',
    index: 5,
    title: 'Globo',
    shortGoal: 'Golpe alto hacia el fondo',
    glyphs: ['lob'],
    check: (ctx) => ctx.altaHits >= 1,
  },
  {
    id: 'effect',
    index: 6,
    title: 'Efecto +',
    shortGoal: 'Cortada de bote bajo',
    glyphs: ['effect', 'forehand'],
    combineWithPlus: true,
    check: (ctx) => ctx.effectHits >= 1,
  },
  {
    id: 'left_wall',
    index: 7,
    title: 'Dos paredes',
    shortGoal: 'Apunta a la pared izquierda y golpea',
    glyphs: ['aim', 'backhand'],
    combineWithPlus: true,
    check: (ctx) => ctx.leftWallHits >= 1,
  },
  {
    id: 'jump',
    index: 8,
    title: 'Salto / Remate',
    shortGoal: 'Salta en rally (50% estamina) para rematar alto',
    glyphs: ['jump', 'forehand'],
    combineWithPlus: true,
    check: (ctx) => ctx.jumpCount >= 1,
  },
  {
    id: 'dive',
    index: 9,
    title: 'Salvar (Plancha)',
    shortGoal: 'Lánzate al suelo en rally (50% estamina)',
    glyphs: ['dive'],
    check: (ctx) => ctx.diveCount >= 1,
  },
  {
    id: 'rally',
    index: 10,
    title: 'Rally ×4',
    shortGoal: '4 golpes seguidos o 1 punto',
    glyphs: ['move', 'forehand'],
    check: (ctx) => ctx.maxTutorialRally >= 4 || ctx.state.scores.A >= 1,
  },
];
