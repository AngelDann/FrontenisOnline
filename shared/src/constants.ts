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
export const JUMP_STAMINA_COST = STAMINA_MAX * 0.5; // saltar consume exactamente la mitad de la estamina
export const JUMP_STAMINA_REGEN_DELAY = 0.85; // pausa de regeneración tras el esfuerzo del salto
export const JUMP_VELOCITY = 6.4; // m/s impulso vertical (altura pico ~1.09 m, ~0.68 s en aire)
export const PLAYER_GRAVITY = 18.8; // m/s² gravedad del salto del pelotari
export const JUMP_AIR_ACCEL_MULT = 0.28; // control aéreo reducido: obliga a posicionarse antes de saltar
export const JUMP_LANDING_RECOVERY = 0.65; // s de recuperación lenta al caer tras saltar
export const JUMP_LANDING_RECOVERY_SMASH = 0.85; // s de recuperación más lenta tras ejecutar remate aéreo
export const JUMP_LANDING_MIN_SPEED_MULT = 0.22; // velocidad inicial al tocar piso (vulnerable)
export const JUMP_SMASH_MIN_PLAYER_Y = 0.2; // altura mínima del salto para conectar golpe aéreo
export const JUMP_SMASH_APEX_PLAYER_Y = 0.48; // zona óptima amplia en la parte media-alta del salto
export const JUMP_SMASH_REACH_XZ = 2.05; // rango horizontal amplio para remate aéreo (ligeramente menor a 2.3 m en piso)
export const JUMP_SMASH_SWEET_XZ = 1.48; // punto dulce horizontal amplio para potencia máxima de remate
export const JUMP_SMASH_MIN_REL_Y = PLAYER_HEIGHT; // solo pelotas estrictamente por arriba de la cabeza del jugador (1.65 m)
export const JUMP_SMASH_MAX_REL_Y = PLAYER_HEIGHT + 1.65; // alcance generoso sobre la cabeza (3.30 m sobre los pies)
export const JUMP_SMASH_IDEAL_REL_Y = PLAYER_HEIGHT + 0.75; // altura óptima de impacto aéreo sobre la cabeza (2.40 m)
export const JUMP_SMASH_BUFFER_SECONDS = 0.16; // ventana de timing más cómoda en el aire
export const JUMP_SMASH_CENTER_TOLERANCE = 0.34; // tolerancia central cómoda para rematar con ambas manos
// Mecánica de Salvar la pelota (plancha/lanzarse al suelo): mayor hitbox abajo, poca fuerza, recuperación lenta, 50% estamina
export const DIVE_STAMINA_COST = STAMINA_MAX * 0.5; // lanzarse al suelo consume exactamente la mitad de la estamina
export const DIVE_STAMINA_REGEN_DELAY = 1.0; // pausa de regeneración tras lanzarse al suelo
export const DIVE_DURATION = 0.46; // s de plancha/deslizamiento activo sobre el piso
export const DIVE_RECOVERY_DURATION = 1.05; // s de recuperación lenta al levantarse del suelo (vulnerable)
export const DIVE_RECOVERY_MIN_SPEED_MULT = 0.14; // velocidad mínima al empezar a levantarse (muy vulnerable)
export const DIVE_LAUNCH_SPEED = 11.8; // m/s impulso inicial hacia la pelota / dirección elegida
export const DIVE_REACH_XZ = 3.05; // hitbox horizontal ampliada al estirarse en el suelo (vs 2.3 m normal)
export const DIVE_MIN_BALL_Y = 0.02; // captura pelotas casi rozando el suelo
export const DIVE_MAX_BALL_Y = 1.25; // hitbox enfocada en pelotas bajas
export const DIVE_SWING_CENTER_TOLERANCE = 0.95; // tolerancia amplia en salvada desesperada
export const DIVE_HIT_BUFFER_SECONDS = 0.28; // ventana generosa para alcanzar la pelota baja
export const DIVE_POWER_MULT = 0.56; // golpe notablemente más débil (solo para salvar el punto)
export const DIVE_MAX_LAUNCH_SPEED_Z = 38.0; // tope de velocidad de salida de una salvada
export const CHARGE_MOVE_SPEED_MAX = 0.62; // velocidad al iniciar carga de golpe
export const CHARGE_MOVE_SPEED_MIN = 0.38; // velocidad plantado a carga máxima
export const PLAYER_REACH_XZ = 2.3; // Alcance lateral + brazo + raqueta de 0.68 m
export const PLAYER_REACH_Y = 2.95; // Alcance vertical (1.65 m + brazo + raqueta + salto leve)
export const SWING_SIDE_CENTER_TOLERANCE = 0.28; // Tolerancia central donde ambos lados conectan
export const SWING_ANIM_DURATION = 0.42; // Duración del swing completo (4 fases)
export const SHOT_BUFFER_SECONDS = 0.22;

// Física realista de la pelota (gravedad universal, arrastre cuadrático puro, concreto y pavimento)
export const GRAVITY = 9.81;
export const BALL_RADIUS = 0.11; // Radio visual base en 3D (mantenido para legibilidad en 40 m)
export const BALL_PHYSICAL_RADIUS = 0.0235; // Radio físico real Olímpica (47 mm / 2)
export const AIR_DENSITY = 1.225; // Densidad del aire a nivel del mar (kg/m³)
export const AIR_DRAG_LINEAR = 0.0;
export const AIR_DRAG_QUADRATIC = 0.01249; // k_D = ρ·C_D·A / (2m) para 47 mm, 40 g, C_D = 0.47
export const AIR_DRAG = AIR_DRAG_LINEAR;
export const FLOOR_RESTITUTION = 0.84;
export const FLOOR_FRICTION = 0.72;
export const FRONTIS_RESTITUTION = 0.87;
export const FRONTIS_TANGENTIAL_FRICTION = 0.62;
export const SIDE_WALL_RESTITUTION = 0.87;
export const BACK_WALL_RESTITUTION = 0.87;
export const PHYSICS_HZ = 60;
export const FIXED_DT = 1 / PHYSICS_HZ;
export const PHYSICS_SUBSTEPS = 4;

// Tiempos de transiciones de estado
export const MATCH_INTRO_SECONDS = 13.0;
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
