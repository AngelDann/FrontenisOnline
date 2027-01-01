import {
  AIR_DRAG_LINEAR,
  AIR_DRAG_QUADRATIC,
  BACK_WALL_RESTITUTION,
  BALL_PHYSICAL_RADIUS,
  FLOOR_FRICTION,
  FLOOR_RESTITUTION,
  FRONTIS_RESTITUTION,
  FRONTIS_TANGENTIAL_FRICTION,
  GRAVITY,
  SIDE_WALL_RESTITUTION,
} from './constants.js';

export type BallType = 'olimpica' | 'preolimpica' | 'bicolor';

export interface SurfaceMaterialProfile {
  /** Coeficiente de restitución normal a baja velocidad (e_0) */
  e0: number;
  /** Caída de COR normal por cada m/s de velocidad normal de impacto */
  ev: number;
  /** Límite inferior del COR normal a velocidades extremas */
  emin: number;
  /** Coeficiente de restitución tangencial en agarre (grip) de caucho */
  et: number;
  /** Coeficiente de fricción de Coulomb (deslizamiento) */
  mu: number;
}

export interface BallPhysicsProfile {
  /** Radio físico real de colisión e inercia en metros */
  radius: number;
  /** Escala visual relativa a BALL_RADIUS (hace evidente la diferencia de tamaño en 3D) */
  visualScale: number;
  /** Masa de la pelota en kg */
  massKg: number;
  /** Factor de inercia de cascarón esférico hueco α = I / (m·R²) */
  inertiaAlpha: number;
  /** Coeficiente de arrastre aerodinámico (esfera lisa subcrítica) */
  dragCd: number;
  /** Coeficiente máximo de sustentación Magnus C_L,max */
  magnusClMax: number;
  /** Parámetro de saturación de relación de giro S_0 en C_L(S) */
  magnusS0: number;
  /** Decaimiento aerodinámico del giro en vuelo (m⁻¹) */
  spinAirDecay: number;
  /** Propiedades de contacto contra paredes de concreto (frontis, pared izq., rebote) */
  concrete: SurfaceMaterialProfile;
  /** Propiedades de contacto contra suelo de pavimento/asfalto */
  asphalt: SurfaceMaterialProfile;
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
  /** Coeficiente de restitución base del piso (asfalto) */
  floorRestitution: number;
  /** Fricción base del piso (asfalto) */
  floorFriction: number;
  /** Coeficiente de restitución base en el frontis (concreto) */
  frontisRestitution: number;
  /** Fricción tangencial base en el frontis (concreto) */
  frontisTangentialFriction: number;
  /** Coeficiente de restitución base en pared izquierda (concreto) */
  sideWallRestitution: number;
  /** Coeficiente de restitución base en pared trasera (concreto) */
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
    diameterMm: 47,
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
      radius: BALL_PHYSICAL_RADIUS,
      visualScale: 0.94,
      massKg: 0.04,
      inertiaAlpha: 0.566,
      dragCd: 0.47,
      magnusClMax: 0.52,
      magnusS0: 0.3,
      spinAirDecay: 0.005,
      concrete: { e0: 0.87, ev: 0.003, emin: 0.66, et: 0.22, mu: 0.62 },
      asphalt: { e0: 0.84, ev: 0.003, emin: 0.63, et: 0.24, mu: 0.72 },
      shotSpeedMult: 1.32,
      serveSpeedMult: 1.0,
      maxLaunchSpeed: 89.76,
      maxSmashSpeed: 100.32,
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
      bounce: 4,
      spin: 2,
      control: 5,
    },
    physics: {
      radius: 0.028,
      visualScale: 1.26,
      massKg: 0.041,
      inertiaAlpha: 0.571,
      dragCd: 0.47,
      magnusClMax: 0.46,
      magnusS0: 0.32,
      spinAirDecay: 0.006,
      concrete: { e0: 0.84, ev: 0.0028, emin: 0.65, et: 0.18, mu: 0.58 },
      asphalt: { e0: 0.81, ev: 0.0028, emin: 0.62, et: 0.2, mu: 0.68 },
      shotSpeedMult: 1.1352,
      serveSpeedMult: 1.13,
      maxLaunchSpeed: 73.92,
      maxSmashSpeed: 84.48,
      gravity: GRAVITY,
      airDragLinear: 0.0,
      airDragQuadratic: 0.01729,
      floorRestitution: 0.81,
      floorFriction: 0.68,
      frontisRestitution: 0.84,
      frontisTangentialFriction: 0.58,
      sideWallRestitution: 0.84,
      backWallRestitution: 0.84,
      spinGenerationMult: 0.85,
      magnusMult: 0.9,
      wallSpinMult: 0.85,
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
      bounce: 3,
      spin: 5,
      control: 4,
    },
    physics: {
      radius: 0.0245,
      visualScale: 1.09,
      massKg: 0.04,
      inertiaAlpha: 0.565,
      dragCd: 0.47,
      magnusClMax: 0.62,
      magnusS0: 0.26,
      spinAirDecay: 0.004,
      concrete: { e0: 0.79, ev: 0.0034, emin: 0.58, et: 0.28, mu: 0.74 },
      asphalt: { e0: 0.75, ev: 0.0034, emin: 0.55, et: 0.3, mu: 0.84 },
      shotSpeedMult: 1.2408,
      serveSpeedMult: 1.09,
      maxLaunchSpeed: 83.16,
      maxSmashSpeed: 95.04,
      gravity: GRAVITY,
      airDragLinear: 0.0,
      airDragQuadratic: 0.01357,
      floorRestitution: 0.75,
      floorFriction: 0.84,
      frontisRestitution: 0.79,
      frontisTangentialFriction: 0.74,
      sideWallRestitution: 0.79,
      backWallRestitution: 0.79,
      spinGenerationMult: 1.32,
      magnusMult: 1.25,
      wallSpinMult: 1.3,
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
  return 'preolimpica';
}

export function getBallDef(raw?: string | null): BallDefinition {
  const id = resolveBallType(raw);
  return BALL_ROSTER.find((b) => b.id === id) ?? BALL_ROSTER[0];
}

export function getBallPhysics(raw?: string | null): BallPhysicsProfile {
  return getBallDef(raw).physics;
}
