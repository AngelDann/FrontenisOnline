import type { ControlScheme, MatchState, PlayerInput } from '@frontenis/shared';

export interface TutorialStep {
  id: string;
  index: number;
  title: string;
  objective: string;
  tip: string;
  keysHint: (scheme: ControlScheme) => string;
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
    title: 'Muévete por la cancha',
    objective: 'Alcanza los 2 anillos cian marcados en el piso.',
    tip: 'Colócate siempre detrás del doble aro verde de predicción para golpear cómodo.',
    keysHint: (s) =>
      s === 'gamepad' ? 'Stick Izquierdo o D-Pad para correr' : 'WASD o Flechas para correr',
    targetPos: TUTORIAL_WAYPOINTS[0],
    check: (ctx) => ctx.reachedMoveTargets >= 2,
  },
  {
    id: 'serve',
    index: 2,
    title: 'Saque reglamentario',
    objective: 'Realiza un saque válido hacia el frontis (sobre la chapa amarilla).',
    tip: 'En modo Olímpico sacas desde Cuadro 5 y la bola debe botar entre Cuadro 3 (Falta) y Cuadro 5 (Pasa). Mantén el botón para controlar la barra de potencia.',
    keysHint: (s) =>
      s === 'gamepad'
        ? 'Mantén LT (Revés) / RT (Derecha) y suelta en la zona azul/lima'
        : s === 'mouse-keyboard'
          ? 'Mantén Clic Izq (Revés) / Clic Der (Derecha) y suelta para sacar'
          : 'Mantén J/1 (Revés) / K/2 (Derecha) y suelta para sacar',
    check: (ctx) => ctx.validServes >= 1,
  },
  {
    id: 'rasante',
    index: 3,
    title: 'Derecha y Revés',
    objective: 'Devuelve la pelota usando Revés si viene a la izquierda o Derecha si viene a la derecha.',
    tip: 'Si golpeas con el lado equivocado fallarás al aire. Usa el lado correcto y buen timing para sacar golpes ¡BUENO!, ¡PERFECTO! y ¡REMATE!.',
    keysHint: (s) =>
      s === 'gamepad'
        ? 'LT / X (Revés · izq) · RT / A (Derecha · der)'
        : s === 'mouse-keyboard'
          ? 'Clic Izquierdo (Revés · izq) · Clic Derecho (Derecha · der)'
          : 'J / 1 / Z (Revés · izq) · K / 2 / X (Derecha · der)',
    check: (ctx) => ctx.rasanteHits >= 1,
  },
  {
    id: 'alta',
    index: 4,
    title: 'Golpe 2 · Alta (Globo)',
    objective: 'Ejecuta un golpe Alto para mandar la pelota al fondo (rebote).',
    tip: 'El globo te da tiempo para recuperar posición en la cancha cuando vas exigido.',
    keysHint: (s) =>
      s === 'gamepad'
        ? 'B / ○ (Derecha globo) · Y / △ (Revés globo)'
        : s === 'mouse-keyboard'
          ? 'Apunta arriba en el frontis + Clic Izq/Der (o tecla 3 / U)'
          : 'Tecla U / 3',
    check: (ctx) => ctx.altaHits >= 1,
  },
  {
    id: 'effect',
    index: 5,
    title: 'Efecto + (Bote bajo / ángulo)',
    objective: 'Golpea manteniendo Efecto + para cortar la pelota.',
    tip: 'La mira se pondrá cian (↙) y la pelota botará mucho más baja al tocar el piso.',
    keysHint: (s) =>
      s === 'gamepad'
        ? 'Mantén LB / RB + RT / LT (o A / X / B / Y)'
        : s === 'mouse-keyboard'
          ? 'Mantén Shift / Espacio + Clic Izq o Der'
          : 'Mantén Shift / Espacio / L + J / K / U',
    check: (ctx) => ctx.effectHits >= 1,
  },
  {
    id: 'rally',
    index: 6,
    title: 'Rally libre',
    objective: 'Mantén un intercambio de 4 golpes seguidos o anota un punto.',
    tip: 'Ya dominas los fundamentos del Frontenis 30 m. ¡A jugar!',
    keysHint: (s) =>
      s === 'gamepad'
        ? 'Stick Izq Mover · Stick Der Mira · A / B Golpes · LT/RT Efecto+'
        : s === 'mouse-keyboard'
          ? 'WASD + Mouse + Clic Izq / Der + Shift'
          : 'WASD + J (Rasante) / K (Alta) + L (Efecto)',
    check: (ctx) => ctx.maxTutorialRally >= 4 || ctx.state.scores.A >= 1,
  },
];
