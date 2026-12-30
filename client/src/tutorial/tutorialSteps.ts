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
  lastShotType: 'rasante' | 'alta' | null;
  lastShotHadEffect: boolean;
  validServes: number;
  rasanteHits: number;
  altaHits: number;
  effectHits: number;
  maxTutorialRally: number;
}

export const TUTORIAL_WAYPOINTS = [
  { x: 2.8, z: 14.5 },
  { x: 7.4, z: 19.2 },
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
    id: 'serve',
    index: 2,
    title: 'Saque',
    shortGoal: 'Mantén y suelta entre C3 y C5',
    glyphs: ['backhand', 'forehand'],
    holdPrompt: true,
    check: (ctx) => ctx.validServes >= 1,
  },
  {
    id: 'rasante',
    index: 3,
    title: 'Revés / Derecha',
    shortGoal: 'Devuelve según el lado',
    glyphs: ['backhand', 'forehand'],
    check: (ctx) => ctx.rasanteHits >= 1,
  },
  {
    id: 'alta',
    index: 4,
    title: 'Globo',
    shortGoal: 'Golpe alto hacia el fondo',
    glyphs: ['lob'],
    check: (ctx) => ctx.altaHits >= 1,
  },
  {
    id: 'effect',
    index: 5,
    title: 'Efecto +',
    shortGoal: 'Cortada de bote bajo',
    glyphs: ['effect', 'forehand'],
    combineWithPlus: true,
    check: (ctx) => ctx.effectHits >= 1,
  },
  {
    id: 'rally',
    index: 6,
    title: 'Rally ×4',
    shortGoal: '4 golpes seguidos o 1 punto',
    glyphs: ['move', 'forehand'],
    check: (ctx) => ctx.maxTutorialRally >= 4 || ctx.state.scores.A >= 1,
  },
];
