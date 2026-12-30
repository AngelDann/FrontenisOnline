// Medidas oficiales Frontón Largo de 11 Cuadros (1 unidad = 1 metro)
// Escala real 1:1 tomando como referencia un jugador de 1.65 m de estatura
export const CUADRO_SPACING = 3.5;
export const CUADRO_COUNT = 11;
export const CUADRO_3_Z = CUADRO_SPACING * 3; // 10.5 m (falta / saque preolímpico)
export const CUADRO_5_Z = CUADRO_SPACING * 5; // 17.5 m (saque olímpico / pasa)
export const CUADRO_7_Z = CUADRO_SPACING * 7; // 24.5 m
export const CUADRO_11_Z = CUADRO_SPACING * CUADRO_COUNT; // 38.5 m (marca del cuadro 11)
export const COURT_LENGTH = 40.0; // z = 0 (frontis) -> z = 40 (rebote detrás del cuadro 11)
export const COURT_WIDTH = 10.0; // x = 0 (pared izquierda) -> x = 10 (línea roja contracancha)
export const CONTRACANCHA_WIDTH = 4.5;
export const CONTRACANCHA_MAX_X = COURT_WIDTH + CONTRACANCHA_WIDTH; // 14.5 m espacio exterior
export const WALL_HEIGHT = 10.0; // Altura reglamentaria frontis / pared izquierda
export const CHAPA_HEIGHT = 1.0; // Chapa inferior horizontal a 1 m en frontis

// Proporciones reales del jugador y equipo (1 unidad = 1 m)
export const PLAYER_HEIGHT = 1.65; // Estatura total de suela a coronilla
export const PLAYER_EYE_HEIGHT = 1.53; // Altura real de ojos (cámara en primera persona)
export const RACKET_LENGTH = 0.68; // Longitud reglamentaria raqueta frontenis (68 cm)

// Límites de movimiento de los jugadores (a escala de 1.65 m)
export const PLAYER_MIN_X = 0.55;
export const PLAYER_MAX_X = 13.7;
export const PLAYER_MIN_Z = 1.9;
export const PLAYER_MAX_Z = 39.0;
export const PLAYER_RADIUS = 0.36;
export const PLAYER_SPEED = 8.2; // m/s velocidad base de desplazamiento
export const PLAYER_SPRINT_SPEED = 12.2; // m/s velocidad corriendo (Sprint)
export const PLAYER_ACCEL = 42.0;
export const PLAYER_SPRINT_ACCEL = 54.0;
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN_PER_SEC = 66; // ~1.5 s de sprint explosivo
export const STAMINA_REGEN_PER_SEC = 26; // recuperación gradual al dejar de correr
export const STAMINA_REGEN_DELAY = 0.5; // breve pausa antes de recuperar estamina
export const STAMINA_EXHAUST_RECOVERY = 22; // umbral mínimo tras agotarse para volver a correr
export const CHARGE_MOVE_SPEED_MAX = 0.62; // velocidad al iniciar carga de golpe
export const CHARGE_MOVE_SPEED_MIN = 0.38; // velocidad plantado a carga máxima
export const PLAYER_REACH_XZ = 2.3; // Alcance lateral + brazo + raqueta de 0.68 m
export const PLAYER_REACH_Y = 2.95; // Alcance vertical (1.65 m + brazo + raqueta + salto leve)
export const SWING_SIDE_CENTER_TOLERANCE = 0.28; // Tolerancia central donde ambos lados conectan
export const SWING_ANIM_DURATION = 0.42; // Duración del swing completo (4 fases)
export const SHOT_BUFFER_SECONDS = 0.22;

// Física realista de la pelota (arrastre aerodinámico cuadrático + fricción en paredes y suelo)
export const GRAVITY = 15.8;
export const BALL_RADIUS = 0.11;
export const AIR_DRAG_LINEAR = 0.14;
export const AIR_DRAG_QUADRATIC = 0.0115; // a_drag = -(k_lin + k_quad * |v|) * v (decaída exponencial/no lineal)
export const AIR_DRAG = AIR_DRAG_LINEAR;
export const FLOOR_RESTITUTION = 0.68;
export const FLOOR_FRICTION = 0.80;
export const FRONTIS_RESTITUTION = 0.78;
export const FRONTIS_TANGENTIAL_FRICTION = 0.92;
export const SIDE_WALL_RESTITUTION = 0.78;
export const BACK_WALL_RESTITUTION = 0.70;
export const PHYSICS_HZ = 60;
export const FIXED_DT = 1 / PHYSICS_HZ;
export const PHYSICS_SUBSTEPS = 4;

// Tiempos de transiciones de estado
export const POINT_BANNER_SECONDS = 2.15;
export const PASA_BANNER_SECONDS = 1.65;

// Valores por defecto de cuenta temporal
export const AVATAR_OPTIONS = [
  { id: 0, name: 'Veracruz', color: '#f59e0b', bg: '#1e293b', initials: 'VZ' },
  { id: 1, name: 'Relámpago', color: '#38bdf8', bg: '#0f172a', initials: 'RL' },
  { id: 2, name: 'Víbora', color: '#d9ff3f', bg: '#14261c', initials: 'VB' },
  { id: 3, name: 'Titan', color: '#fb7185', bg: '#2c1019', initials: 'TT' },
  { id: 4, name: 'Águila', color: '#a78bfa', bg: '#1e1635', initials: 'AG' },
  { id: 5, name: 'Sol', color: '#fb923c', bg: '#2b180b', initials: 'SL' },
] as const;

export const KIT_COLORS = [
  { id: 'dark', label: 'Negro / Rojo', primary: '#1e2430', secondary: '#ef4444' },
  { id: 'white', label: 'Blanco / Azul', primary: '#f1f5f9', secondary: '#1d4ed8' },
  { id: 'emerald', label: 'Verde / Lima', primary: '#0f4c3a', secondary: '#d9ff3f' },
  { id: 'navy', label: 'Marino / Oro', primary: '#10254a', secondary: '#f59e0b' },
  { id: 'crimson', label: 'Rojo / Negro', primary: '#b91c1c', secondary: '#111827' },
  { id: 'violet', label: 'Morado / Cian', primary: '#5b21b6', secondary: '#22d3ee' },
] as const;
