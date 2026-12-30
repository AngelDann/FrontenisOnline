import {
  AIR_DRAG_LINEAR,
  AIR_DRAG_QUADRATIC,
  BACK_WALL_RESTITUTION,
  BALL_RADIUS,
  FLOOR_FRICTION,
  FLOOR_RESTITUTION,
  FRONTIS_RESTITUTION,
  FRONTIS_TANGENTIAL_FRICTION,
  GRAVITY,
  SIDE_WALL_RESTITUTION,
} from './constants.js';

export type BallType = 'olimpica' | 'preolimpica' | 'bicolor';

export interface BallPhysicsProfile {
  /** Radio físico de colisión en metros (base 0.11 m para Olímpica) */
  radius: number;
  /** Escala visual relativa a BALL_RADIUS (hace evidente la diferencia de tamaño en 3D) */
  visualScale: number;
  /** Multiplicador de velocidad de salida en golpes de rally */
  shotSpeedMult: number;
  /** Multiplicador de velocidad de salida en saque (calibrado para C3–C5) */
  serveSpeedMult: number;
  /** Velocidad máxima de lanzamiento en golpe normal (m/s) */
  maxLaunchSpeed: number;
  /** Velocidad máxima de lanzamiento en remate aéreo (m/s) */
  maxSmashSpeed: number;
  /** Gravedad efectiva (m/s²) */
  gravity: number;
  /** Arrastre aerodinámico lineal */
  airDragLinear: number;
  /** Arrastre aerodinámico cuadrático */
  airDragQuadratic: number;
  /** Coeficiente de restitución del piso (altura de bote) */
  floorRestitution: number;
  /** Retención de velocidad horizontal al botar en el piso */
  floorFriction: number;
  /** Coeficiente de restitución en el frontis */
  frontisRestitution: number;
  /** Fricción tangencial en el frontis */
  frontisTangentialFriction: number;
  /** Coeficiente de restitución en pared izquierda */
  sideWallRestitution: number;
  /** Coeficiente de restitución en pared trasera (rebote) */
  backWallRestitution: number;
  /** Multiplicador de giro/efecto generado al golpear */
  spinGenerationMult: number;
  /** Multiplicador del efecto Magnus en vuelo */
  magnusMult: number;
  /** Multiplicador de desvío/corte por spin en frontis y piso */
  wallSpinMult: number;
  /** Bonificación de alcance horizontal por tamaño de pelota (m) */
  reachBonusXZ: number;
  /** Multiplicador de tono acústico de impacto (>1 agudo/presurizado, <1 grave/hueco) */
  audioPitchMult: number;
}

export interface BallVisualProfile {
  /** Color principal (hemisferio A en bicolor) */
  primaryColor: string;
  /** Color secundario (hemisferio B en bicolor; costura/detalle en sólidas) */
  secondaryColor: string;
  /** Color de la costura de caucho */
  seamColor: string;
  /** Color emisivo suave para visibilidad en todos los horarios */
  emissiveColor: string;
  /** Intensidad emisiva base */
  emissiveIntensity: number;
  /** Color de acento para UI / badges */
  accentColor: string;
  /** Color de estela por defecto en golpes regulares/buenos */
  trailCoreColor: string;
  trailOuterColor: string;
  /** Patrón visual de superficie */
  pattern: 'solid' | 'bicolor';
}

export interface BallStatRatings {
  size: number;     // 1..5 (2 chica, 3 media, 5 grande)
  speed: number;    // 1..5
  bounce: number;   // 1..5
  spin: number;     // 1..5
  control: number;  // 1..5
}

export interface BallDefinition {
  id: BallType;
  name: string;
  shortName: string;
  nickname: string;
  diameterMm: number;
  tagline: string;
  description: string;
  stats: BallStatRatings;
  physics: BallPhysicsProfile;
  visual: BallVisualProfile;
}

export const BALL_ROSTER: readonly BallDefinition[] = [
  {
    id: 'olimpica',
    name: 'Olímpica',
    shortName: 'Olímpica',
    nickname: 'Bola chica',
    diameterMm: 45,
    tagline: 'Rápida · Bote vivo',
    description:
      'Pequeña y presurizada. Velocidad explosiva, bote alto y rebote eléctrico en paredes; exige reflejos y precisión.',
    stats: {
      size: 2,
      speed: 5,
      bounce: 5,
      spin: 3,
      control: 3,
    },
    physics: {
      radius: BALL_RADIUS,
      visualScale: 0.94,
      shotSpeedMult: 1.0,
      serveSpeedMult: 1.0,
      maxLaunchSpeed: 68.0,
      maxSmashSpeed: 78.0,
      gravity: GRAVITY,
      airDragLinear: AIR_DRAG_LINEAR,
      airDragQuadratic: AIR_DRAG_QUADRATIC,
      floorRestitution: FLOOR_RESTITUTION,
      floorFriction: FLOOR_FRICTION,
      frontisRestitution: FRONTIS_RESTITUTION,
      frontisTangentialFriction: FRONTIS_TANGENTIAL_FRICTION,
      sideWallRestitution: SIDE_WALL_RESTITUTION,
      backWallRestitution: BACK_WALL_RESTITUTION,
      spinGenerationMult: 1.0,
      magnusMult: 1.0,
      wallSpinMult: 1.0,
      reachBonusXZ: 0,
      audioPitchMult: 1.12,
    },
    visual: {
      primaryColor: '#f4f8ff',
      secondaryColor: '#cbd5e1',
      seamColor: '#334155',
      emissiveColor: '#93c5fd',
      emissiveIntensity: 0.36,
      accentColor: '#38bdf8',
      trailCoreColor: '#e0f2fe',
      trailOuterColor: '#38bdf8',
      pattern: 'solid',
    },
  },
  {
    id: 'preolimpica',
    name: 'Preolímpica',
    shortName: 'Preolímpica',
    nickname: 'Bola gorda',
    diameterMm: 56,
    tagline: 'Grande · Rallies largos',
    description:
      'Más grande y con mayor arrastre en el aire. Velocidad moderada, bote noble y control total para juego táctico y globos.',
    stats: {
      size: 5,
      speed: 3,
      bounce: 3,
      spin: 2,
      control: 5,
    },
    physics: {
      radius: 0.135,
      visualScale: 1.26,
      shotSpeedMult: 0.85,
      serveSpeedMult: 1.1,
      maxLaunchSpeed: 56.0,
      maxSmashSpeed: 65.0,
      gravity: 14.6,
      airDragLinear: 0.19,
      airDragQuadratic: 0.0165,
      floorRestitution: 0.6,
      floorFriction: 0.76,
      frontisRestitution: 0.7,
      frontisTangentialFriction: 0.9,
      sideWallRestitution: 0.71,
      backWallRestitution: 0.6,
      spinGenerationMult: 0.85,
      magnusMult: 0.85,
      wallSpinMult: 0.82,
      reachBonusXZ: 0.18,
      audioPitchMult: 0.82,
    },
    visual: {
      primaryColor: '#d9ff3f',
      secondaryColor: '#bef264',
      seamColor: '#3f6212',
      emissiveColor: '#93c800',
      emissiveIntensity: 0.52,
      accentColor: '#d9ff3f',
      trailCoreColor: '#d9ff3f',
      trailOuterColor: '#84cc16',
      pattern: 'solid',
    },
  },
  {
    id: 'bicolor',
    name: 'Bicolor',
    shortName: 'Bicolor',
    nickname: 'Efecto y corte',
    diameterMm: 49,
    tagline: 'Efecto · Bote bajo',
    description:
      'Tamaño intermedio en dos colores para leer el giro. Toma muchísimo efecto en el aire y pica raso y cortante al botar.',
    stats: {
      size: 3,
      speed: 4,
      bounce: 4,
      spin: 5,
      control: 4,
    },
    physics: {
      radius: 0.121,
      visualScale: 1.09,
      shotSpeedMult: 0.94,
      serveSpeedMult: 1.03,
      maxLaunchSpeed: 63.0,
      maxSmashSpeed: 73.0,
      gravity: 16.4,
      airDragLinear: 0.155,
      airDragQuadratic: 0.0128,
      floorRestitution: 0.61,
      floorFriction: 0.86,
      frontisRestitution: 0.75,
      frontisTangentialFriction: 0.87,
      sideWallRestitution: 0.81,
      backWallRestitution: 0.66,
      spinGenerationMult: 1.45,
      magnusMult: 1.55,
      wallSpinMult: 1.5,
      reachBonusXZ: 0.06,
      audioPitchMult: 0.98,
    },
    visual: {
      primaryColor: '#ff4726',
      secondaryColor: '#fef08a',
      seamColor: '#1e293b',
      emissiveColor: '#fb923c',
      emissiveIntensity: 0.42,
      accentColor: '#fb923c',
      trailCoreColor: '#fde047',
      trailOuterColor: '#ff5722',
      pattern: 'bicolor',
    },
  },
] as const;

export const BALL_IDS: readonly BallType[] = ['olimpica', 'preolimpica', 'bicolor'];

export function resolveBallType(raw?: string | null): BallType {
  if (raw === 'olimpica' || raw === 'preolimpica' || raw === 'bicolor') {
    return raw;
  }
  return 'olimpica';
}

export function getBallDef(raw?: string | null): BallDefinition {
  const id = resolveBallType(raw);
  return BALL_ROSTER.find((b) => b.id === id) ?? BALL_ROSTER[0];
}

export function getBallPhysics(raw?: string | null): BallPhysicsProfile {
  return getBallDef(raw).physics;
}
