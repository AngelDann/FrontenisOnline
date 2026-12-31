import type { ControlScheme } from '@frontenis/shared';
import type { GlyphAction } from '../components/InputGlyph';
import type { TouchControlId } from '../lib/touchLayout';

export type TutorialInputMode = 'touch' | ControlScheme;

export type TutorialDrillKind = 'movement' | 'sprint' | 'serve' | 'feed';

export interface TutorialBallFeed {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX?: number;
  spinY?: number;
  spinZ?: number;
  label: string;
  dir: 'left' | 'center' | 'right' | 'down-left' | 'down-right';
  /** Posición sugerida del jugador al iniciar este lanzamiento. */
  playerPos: { x: number; z: number };
  /** Aro guía 3D opcional en cancha (zona de impacto/posición). */
  guidePos?: { x: number; z: number };
}

export interface TutorialStep {
  id:
    | 'move'
    | 'sprint'
    | 'serve'
    | 'forehand_backhand'
    | 'power_charge'
    | 'lob'
    | 'effect'
    | 'left_wall'
    | 'jump_smash'
    | 'dive_save';
  index: number;
  title: string;
  shortLabel: string;
  shortGoal: string;
  drillKind: TutorialDrillKind;
  /** Número de objetivos/sub-lanzamientos para completar esta fase. */
  targetCount: number;
  glyphs: GlyphAction[];
  touchHighlight: TouchControlId[];
  holdPrompt?: boolean;
  combineWithPlus?: boolean;
  /** Posición inicial del jugador en la fase (para fases sin feed o por defecto). */
  startPos: { x: number; z: number };
  /** Consejo táctico breve sobre cuándo usar esta técnica en partido real. */
  whenToUse: string;
  /** Consejos adaptados al esquema de control actual. */
  schemeHint: Record<TutorialInputMode, string>;
  /** Consejo extra cuando el usuario lleva varios intentos fallidos (2+). */
  struggleHint: Record<TutorialInputMode, string>;
  /** Genera el lanzamiento de pelota para el sub-objetivo actual (si drillKind === 'feed'). */
  getFeed?: (subStage: number) => TutorialBallFeed;
}

export const TUTORIAL_WAYPOINTS = [
  { x: 3.0, z: 14.8 },
  { x: 7.4, z: 20.4 },
] as const;

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'move',
    index: 1,
    title: 'Moverse',
    shortLabel: 'Mover',
    shortGoal: 'Toca los 2 aros iluminados en cancha',
    drillKind: 'movement',
    targetCount: 2,
    glyphs: ['move'],
    touchHighlight: ['joystick'],
    startPos: { x: 5.0, z: 18.0 },
    whenToUse: 'Colócate siempre al centro de la cancha tras cada golpe para cubrir ambos lados.',
    schemeHint: {
      touch: 'Desliza el joystick izquierdo hacia el aro brillante.',
      'mouse-keyboard': 'Usa tus teclas de movimiento para caminar hasta cada aro.',
      'keyboard-only': 'Usa tus teclas de movimiento para caminar hasta cada aro.',
      gamepad: 'Mueve el stick izquierdo (LS) hacia el aro brillante.',
    },
    struggleHint: {
      touch: 'Mantén el pulgar en el joystick izquierdo y acércate al aro verde en el piso.',
      'mouse-keyboard': 'Camina hacia el aro brillante del piso hasta pasar sobre él.',
      'keyboard-only': 'Camina hacia el aro brillante del piso hasta pasar sobre él.',
      gamepad: 'Empuja el stick izquierdo hasta pasar por encima del aro verde.',
    },
  },
  {
    id: 'sprint',
    index: 2,
    title: 'Sprint y Estamina',
    shortLabel: 'Sprint',
    shortGoal: 'Corre con Sprint (observa la barra ⚡)',
    drillKind: 'sprint',
    targetCount: 1,
    glyphs: ['sprint', 'move'],
    touchHighlight: ['joystick', 'sprint'],
    combineWithPlus: true,
    startPos: { x: 5.0, z: 18.0 },
    whenToUse: 'Úsalo para alcanzar bolas lejanas, pero guarda 50% de barra para saltar o salvarte.',
    schemeHint: {
      touch: 'Mantén el botón Sprint mientras mueves el joystick (o llévalo al borde).',
      'mouse-keyboard': 'Mantén Sprint mientras te desplazas por la cancha.',
      'keyboard-only': 'Mantén Sprint mientras te desplazas por la cancha.',
      gamepad: 'Mantén Sprint (LB) mientras empujas el stick izquierdo.',
    },
    struggleHint: {
      touch: 'Pulsa Sprint y mueve el joystick al mismo tiempo por un instante.',
      'mouse-keyboard': 'Mantén pulsado Sprint + una tecla de dirección a la vez.',
      'keyboard-only': 'Mantén pulsado Sprint + una tecla de dirección a la vez.',
      gamepad: 'Mantén presionado LB mientras empujas el stick izquierdo.',
    },
  },
  {
    id: 'serve',
    index: 3,
    title: 'Saque Legal',
    shortLabel: 'Saque',
    shortGoal: 'Mantén y suelta para botar entre C3 y C5',
    drillKind: 'serve',
    targetCount: 1,
    glyphs: ['forehand', 'backhand'],
    touchHighlight: ['forehand'],
    holdPrompt: true,
    startPos: { x: 3.8, z: 18.05 },
    whenToUse: 'Un saque entre 50% y 85% entra seguro; muy corto es falta y muy largo es pasa.',
    schemeHint: {
      touch: 'Mantén pulsado el botón Sacar y suelta cuando la barra llegue a zona verde/cian.',
      'mouse-keyboard': 'Mantén clic para cargar la barra y suelta en la zona verde o cian.',
      'keyboard-only': 'Mantén la tecla de Derecha o Revés y suelta en zona verde o cian.',
      gamepad: 'Mantén RT o LT para cargar y suelta en la zona verde o cian.',
    },
    struggleHint: {
      touch: 'Mantén Sacar ~0.5 s (entre 45% y 85%) y suelta: evitarás falta y pasa.',
      'mouse-keyboard': 'Suelta entre 45% y 85% de la barra (zona ✓ o ★) para botar entre C3 y C5.',
      'keyboard-only': 'Suelta entre 45% y 85% de la barra (zona ✓ o ★) para botar entre C3 y C5.',
      gamepad: 'Suelta RT entre 45% y 85% (zona ✓ o ★) para que el saque entre limpio.',
    },
  },
  {
    id: 'forehand_backhand',
    index: 4,
    title: 'Derecha y Revés',
    shortLabel: 'Der / Rev',
    shortGoal: 'Devuelve 1 Derecha y 1 Revés al frontis',
    drillKind: 'feed',
    targetCount: 2,
    glyphs: ['forehand', 'backhand'],
    touchHighlight: ['forehand', 'backhand'],
    startPos: { x: 4.5, z: 18.5 },
    whenToUse: 'Responde siempre con el lado hacia donde cae la pelota o fallarás el golpe al aire.',
    schemeHint: {
      touch: 'Usa el botón verde (Der) si la bola va a tu derecha y cian (Revés) a tu izquierda.',
      'mouse-keyboard': 'Bola a tu derecha = Derecha; bola a tu izquierda = Revés.',
      'keyboard-only': 'Usa Derecha cuando la bola viene a tu derecha y Revés a tu izquierda.',
      gamepad: 'RT para Derecha y LT para Revés según el lado de la pelota.',
    },
    struggleHint: {
      touch: 'Espera el primer bote cerca del aro y toca el botón resaltado cuando la bola se acerque.',
      'mouse-keyboard': 'Deja botar la bola una vez y pulsa el clic del lado indicado cuando llegue a ti.',
      'keyboard-only': 'Deja botar la bola una vez y pulsa la tecla del lado resaltado al acercarse.',
      gamepad: 'Espera el primer bote y pulsa el gatillo resaltado cuando la bola entre en tu alcance.',
    },
    getFeed: (subStage) =>
      subStage === 0
        ? {
            // Bola hacia la derecha del jugador (jugador en x=4.5, bola llega a x≈5.6, z≈18.5)
            x: 5.2,
            y: 2.8,
            z: 1.2,
            vx: 0.35,
            vy: 2.2,
            vz: 15.8,
            label: 'Pase · Derecha',
            dir: 'right',
            playerPos: { x: 4.5, z: 18.5 },
            guidePos: { x: 5.55, z: 18.4 },
          }
        : {
            // Bola hacia la izquierda del jugador (jugador en x=5.5, bola llega a x≈4.4, z≈18.5)
            x: 4.8,
            y: 2.8,
            z: 1.2,
            vx: -0.35,
            vy: 2.2,
            vz: 15.8,
            label: 'Pase · Revés',
            dir: 'left',
            playerPos: { x: 5.5, z: 18.5 },
            guidePos: { x: 4.45, z: 18.4 },
          },
  },
  {
    id: 'power_charge',
    index: 5,
    title: 'Cargar Potencia',
    shortLabel: 'Fuerza',
    shortGoal: 'Mantén pulsado (≥55%) y suelta al llegar la bola',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['forehand'],
    touchHighlight: ['forehand'],
    holdPrompt: true,
    startPos: { x: 4.5, z: 18.5 },
    whenToUse: 'Carga temprano para tiros rápidos y rasantes; un toque breve sirve para dejadas cortas.',
    schemeHint: {
      touch: 'Mantén presionado Der mientras se acerca la bola y suelta cuando esté cerca.',
      'mouse-keyboard': 'Mantén pulsado Derecha antes de que llegue la bola y suelta al impactar.',
      'keyboard-only': 'Mantén pulsado Derecha antes de que llegue la bola y suelta al impactar.',
      gamepad: 'Mantén RT mientras llega la bola y suéltalo justo al golpear.',
    },
    struggleHint: {
      touch: 'Empieza a mantener Der en cuanto bote la bola; suelta cuando el aro pase del 55%.',
      'mouse-keyboard': 'Empieza a cargar justo cuando la bola bota en el piso y suelta al llegar a ti.',
      'keyboard-only': 'Empieza a cargar justo cuando la bola bota en el piso y suelta al llegar a ti.',
      gamepad: 'Empieza a mantener RT justo al ver el bote y suelta al entrar la bola en tu zona.',
    },
    getFeed: () => ({
      x: 5.2,
      y: 2.8,
      z: 1.2,
      vx: 0.35,
      vy: 2.2,
      vz: 15.6,
      label: 'Pase · Carga fuerza',
      dir: 'right',
      playerPos: { x: 4.5, z: 18.5 },
      guidePos: { x: 5.55, z: 18.4 },
    }),
  },
  {
    id: 'lob',
    index: 6,
    title: 'Globo (Golpe Alto)',
    shortLabel: 'Globo',
    shortGoal: 'Envía un globo alto y curveado al frontis',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['lob'],
    touchHighlight: ['lob'],
    startPos: { x: 4.5, z: 18.5 },
    whenToUse: 'Úsalo cuando estás en apuros para ganar tiempo o pasar por arriba al delantero rival.',
    schemeHint: {
      touch: 'Pulsa el botón Globo (ámbar/blanco) cuando la bola bote hacia ti.',
      'mouse-keyboard': 'Pulsa la tecla de Globo cuando la pelota entre en tu alcance.',
      'keyboard-only': 'Pulsa la tecla de Globo cuando la pelota entre en tu alcance.',
      gamepad: 'Pulsa Y / △ (Globo) cuando la pelota llegue tras el bote.',
    },
    struggleHint: {
      touch: 'Deja botar la bola y toca Globo (flecha arriba) justo cuando suba a tu altura.',
      'mouse-keyboard': 'No uses clic normal: pulsa específicamente la tecla de Globo tras el bote.',
      'keyboard-only': 'Usa la tecla de Globo (no Derecha/Revés) justo cuando llegue la bola.',
      gamepad: 'Pulsa Y / △ en lugar de los gatillos para lanzar la curva alta.',
    },
    getFeed: () => ({
      x: 5.2,
      y: 2.8,
      z: 1.2,
      vx: 0.32,
      vy: 2.2,
      vz: 15.6,
      label: 'Pase · Globo',
      dir: 'center',
      playerPos: { x: 4.5, z: 18.5 },
      guidePos: { x: 5.5, z: 18.4 },
    }),
  },
  {
    id: 'effect',
    index: 7,
    title: 'Efecto + (Cortada)',
    shortLabel: 'Efecto',
    shortGoal: 'Golpea con Efecto + para un bote bajo y corto',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['effect', 'forehand'],
    touchHighlight: ['effect', 'forehand'],
    combineWithPlus: true,
    startPos: { x: 4.5, z: 18.5 },
    whenToUse: 'Ideal cuando el rival espera al fondo: la bola frena tras el frontis y bota muy bajo.',
    schemeHint: {
      touch: 'Activa el botón Efecto (queda encendido en cian) y luego golpea con Der.',
      'mouse-keyboard': 'Mantén Efecto + mientras golpeas con Derecha.',
      'keyboard-only': 'Mantén Efecto + mientras golpeas con Derecha.',
      gamepad: 'Mantén RB (Efecto +) mientras golpeas con RT.',
    },
    struggleHint: {
      touch: 'Primero toca Efecto una vez (debe brillar cian) y después devuelve con Der.',
      'mouse-keyboard': 'Deja presionada la tecla de Efecto + antes de soltar tu golpe de Derecha.',
      'keyboard-only': 'Deja presionada la tecla de Efecto + al mismo tiempo que pulsas Derecha.',
      gamepad: 'Mantén presionado RB antes de apretar RT al llegar la bola.',
    },
    getFeed: () => ({
      x: 5.2,
      y: 2.8,
      z: 1.2,
      vx: 0.35,
      vy: 2.2,
      vz: 15.6,
      label: 'Pase · Efecto +',
      dir: 'right',
      playerPos: { x: 4.5, z: 18.5 },
      guidePos: { x: 5.55, z: 18.4 },
    }),
  },
  {
    id: 'left_wall',
    index: 8,
    title: 'Doble Pared',
    shortLabel: '2 Paredes',
    shortGoal: 'Apunta a la pared izquierda (mira cian) y golpea',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['aim', 'backhand'],
    touchHighlight: ['backhand'],
    combineWithPlus: true,
    startPos: { x: 4.4, z: 17.8 },
    whenToUse: 'Rompe el ritmo y abre la cancha hacia la derecha cuando el rival cubre la pared.',
    schemeHint: {
      touch: 'Arrastra la pantalla hacia la pared izquierda hasta ver la mira cian y toca Revés.',
      'mouse-keyboard': 'Mueve el ratón hacia la pared izquierda (mira cian) y golpea de Revés.',
      'keyboard-only': 'Mantén Izquierda (A) para llevar la mira a la pared izquierda y golpea Revés.',
      gamepad: 'Apunta con el stick derecho (RS) a la pared izquierda (mira cian) y pulsa LT.',
    },
    struggleHint: {
      touch: 'Desliza tu dedo en el área libre de la pantalla hacia la izquierda hasta que la retícula sea cian.',
      'mouse-keyboard': 'Apunta bien a la izquierda sobre la pared lateral (la mira cambia a cian) antes de golpear.',
      'keyboard-only': 'Acércate un poco a la izquierda y mantén A mientras pulsas Revés para apuntar a la pared.',
      gamepad: 'Empuja RS totalmente a la izquierda hasta ver la mira cian sobre la pared lateral.',
    },
    getFeed: () => ({
      // Bola cerca de la izquierda (x≈3.3) para jugador en x=4.4 -> Revés cómodo hacia pared izquierda
      x: 3.7,
      y: 2.8,
      z: 1.2,
      vx: -0.32,
      vy: 2.2,
      vz: 15.6,
      label: 'Pase · Doble pared',
      dir: 'left',
      playerPos: { x: 4.4, z: 17.8 },
      guidePos: { x: 3.35, z: 17.8 },
    }),
  },
  {
    id: 'jump_smash',
    index: 9,
    title: 'Salto y Remate',
    shortLabel: 'Remate',
    shortGoal: 'Salta cuando la bola suba sobre tu cabeza y remata',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['jump', 'forehand'],
    touchHighlight: ['jump', 'forehand'],
    combineWithPlus: true,
    startPos: { x: 5.0, z: 20.6 },
    whenToUse: 'Castiga los globos altos del rival con un remate aéreo explosivo e imparable.',
    schemeHint: {
      touch: 'Cuando el globo bote y suba sobre ti, toca Saltar y luego Der en el aire.',
      'mouse-keyboard': 'Espera a que el globo bote y suba sobre tu cabeza: pulsa Saltar y golpea en el aire.',
      'keyboard-only': 'Espera el bote alto del globo: pulsa Saltar y golpea en el aire.',
      gamepad: 'Espera el bote alto: pulsa A (Saltar) y RT en el punto más alto del salto.',
    },
    struggleHint: {
      touch: 'No saltes antes del bote: espera a que la bola bote frente a ti y suba sobre tu cabeza, luego Saltar + Der.',
      'mouse-keyboard': 'Deja que el globo bote frente a ti; justo cuando suba sobre tu cabeza salta y haz clic en el aire.',
      'keyboard-only': 'Espera al bote: cuando la bola flote arriba de tu cabeza, salta y golpea en el aire.',
      gamepad: 'Deja botar el globo; al subir arriba de tu cabeza presiona A y enseguida RT.',
    },
    getFeed: () => ({
      // Globo alto que bota en z≈17.0 y flota lentamente a y=2.45..2.93 m justo en z≈19.8..21.5
      x: 5.0,
      y: 3.6,
      z: 1.2,
      vx: 0.0,
      vy: 6.2,
      vz: 10.6,
      label: 'Globo · ¡Remata!',
      dir: 'center',
      playerPos: { x: 5.0, z: 20.6 },
      guidePos: { x: 5.0, z: 20.5 },
    }),
  },
  {
    id: 'dive_save',
    index: 10,
    title: 'Salvar (Plancha)',
    shortLabel: 'Salvar',
    shortGoal: 'Lánzate al suelo para salvar la bola baja lateral',
    drillKind: 'feed',
    targetCount: 1,
    glyphs: ['dive'],
    touchHighlight: ['dive'],
    startPos: { x: 4.3, z: 15.2 },
    whenToUse: 'Último recurso ante bolas bajas lejos de tu alcance; te deja vulnerable unos instantes al levantarte.',
    schemeHint: {
      touch: 'Cuando la bola baja pase a tu derecha tras el bote, pulsa el botón rosa Salvar.',
      'mouse-keyboard': 'Cuando la bola baja se acerque a tu derecha tras el bote, pulsa Salvar.',
      'keyboard-only': 'Cuando la bola baja se acerque a tu derecha tras el bote, pulsa Salvar.',
      gamepad: 'Cuando la bola baja cruce a tu derecha tras el bote, pulsa B / ○ (Salvar).',
    },
    struggleHint: {
      touch: 'Espera a que la bola dé el primer bote y baje hacia el aro derecho, entonces toca Salvar (no hace falta golpear aparte).',
      'mouse-keyboard': 'Solo pulsa Salvar cuando la bola baje cerca del aro a tu derecha: la plancha rescata la bola automáticamente.',
      'keyboard-only': 'Pulsa Salvar (sin moverte lejos) justo cuando la bola baje cerca del aro derecho: se rescata sola.',
      gamepad: 'Pulsa B / ○ cuando la bola caiga cerca del aro a tu derecha: te lanzarás hacia ella automáticamente.',
    },
    getFeed: () => ({
      // Bola corta cortada que bota en (6.33, 9.45) y planea baja (y=0.95..0.15 m) por (6.7, 14.5..16.5)
      x: 5.6,
      y: 1.7,
      z: 1.2,
      vx: 1.25,
      vy: 0.6,
      vz: 14.2,
      spinY: -190,
      label: 'Bola baja · ¡Salva!',
      dir: 'down-right',
      playerPos: { x: 4.3, z: 15.2 },
      guidePos: { x: 6.72, z: 15.1 },
    }),
  },
];

export function getTutorialInputMode(
  touchControlsActive: boolean,
  scheme: ControlScheme,
): TutorialInputMode {
  return touchControlsActive ? 'touch' : scheme;
}
