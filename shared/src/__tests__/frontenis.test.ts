import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BALL_IDS,
  BALL_RADIUS,
  BALL_ROSTER,
  CHARACTER_ROSTER,
  COMBINED_MODIFIER_CLAMPS,
  RACKET_ROSTER,
  CHAPA_HEIGHT,
  COURT_LENGTH,
  COURT_WIDTH,
  CUADRO_11_Z,
  CUADRO_3_Z,
  CUADRO_5_Z,
  DIVE_MAX_BALL_Y,
  DIVE_REACH_XZ,
  DIVE_RECOVERY_DURATION,
  DIVE_STAMINA_COST,
  FIXED_DT,
  FrontenisMatchEngine,
  JUMP_SMASH_REACH_XZ,
  JUMP_STAMINA_COST,
  PLAYER_HEIGHT,
  PLAYER_MAX_Z,
  PLAYER_REACH_XZ,
  PLAYER_SPEED,
  STAMINA_MAX,
  WALL_HEIGHT,
  aimToFrontisPoint,
  applyPasa,
  applyPoint,
  computeBotInput,
  computePositioningAssist,
  computeShotVelocity,
  createInitialBall,
  evaluateShotQuality,
  frontisPointToAim,
  getBallDef,
  getBallPhysics,
  getCharacterModifiers,
  getCombinedModifiers,
  getEffectiveModifiers,
  getLoadoutSynergy,
  getRacketModifiers,
  getRequiredSwingSide,
  NEUTRAL_MODIFIERS,
  resolvePlayTier,
  getPerformanceScore,
  getRankForPoints,
  getRankProgress,
  getSetTarget,
  RANK_TIERS,
  buildRankingUpdate,
  calculateMatchPoints,
  createEmptyPlayerMatchStats,
  speedToKmh,
  stepBallPhysics,
} from '../index.js';

function createTestEngine(overrides?: Partial<{ mode: '1v1' | '2v2'; ruleSet: 'olimpico' | 'preolimpico'; format: 'quick7' | 'set15' | 'official_bo3' }>) {
  const mode = overrides?.mode ?? '1v1';
  const ruleSet = overrides?.ruleSet ?? 'olimpico';
  const format = overrides?.format ?? 'official_bo3';

  const participants =
    mode === '1v1'
      ? [
          { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A' as const, role: 'solo' as const, isBot: true },
          { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B' as const, role: 'solo' as const, isBot: true },
        ]
      : [
          { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A' as const, role: 'delantero' as const, isBot: true },
          { profile: { id: 'p2', nickname: 'Bet', avatarId: 2, kitColor: 'dark' }, team: 'A' as const, role: 'zaguero' as const, isBot: true },
          { profile: { id: 'p3', nickname: 'Cam', avatarId: 1, kitColor: 'white' }, team: 'B' as const, role: 'delantero' as const, isBot: true },
          { profile: { id: 'p4', nickname: 'Dan', avatarId: 3, kitColor: 'white' }, team: 'B' as const, role: 'zaguero' as const, isBot: true },
        ];

  return new FrontenisMatchEngine(
    { mode, ruleSet, format, botDifficulty: 'medio' },
    participants,
  );
}

test('Chapa inferior (<1m) genera falta de chapa', () => {
  const ball = createInitialBall(5.0, CHAPA_HEIGHT - 0.35, 1.0);
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = -20;
  ball.isServeBall = false;

  const res = stepBallPhysics(ball, 0.08, 'olimpico');
  assert.equal(res.fault, 'chapa');
});

test('Pelota fuera a la derecha del frontis (>10m) genera fuera_frontis', () => {
  const ball = createInitialBall(COURT_WIDTH + 0.5, 3.0, 0.8);
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = -20;
  ball.isServeBall = false;

  const res = stepBallPhysics(ball, 0.08, 'olimpico');
  assert.equal(res.fault, 'fuera_frontis');
});

test('Saque corto antes de Cuadro 3 (10.5m) es falta_saque', () => {
  const ball = createInitialBall(4.0, 0.5, CUADRO_3_Z - 1.5);
  ball.hitFrontis = true;
  ball.isServeBall = true;
  ball.bouncesAfterFrontis = 0;
  ball.vy = -12;
  ball.vz = 5;

  const res = stepBallPhysics(ball, 0.08, 'olimpico');
  assert.equal(res.fault, 'falta_saque');
});

test('Saque largo más allá de Cuadro 5 (17.5m) es pasa en Olímpico y válido en Preolímpico', () => {
  const ballOli = createInitialBall(4.5, 0.4, CUADRO_5_Z + 2.2);
  ballOli.hitFrontis = true;
  ballOli.isServeBall = true;
  ballOli.bouncesAfterFrontis = 0;
  ballOli.vy = -12;
  ballOli.vz = 4;
  const resOli = stepBallPhysics(ballOli, 0.08, 'olimpico');
  assert.equal(resOli.pasa, true);
  assert.equal(resOli.fault, null);

  const ballPre = createInitialBall(4.5, 0.4, CUADRO_5_Z + 2.2);
  ballPre.hitFrontis = true;
  ballPre.isServeBall = true;
  ballPre.bouncesAfterFrontis = 0;
  ballPre.vy = -12;
  ballPre.vz = 4;
  const resPre = stepBallPhysics(ballPre, 0.08, 'preolimpico');
  assert.equal(resPre.pasa, false);
  assert.equal(resPre.fault, null);
});

test('Bote en contracancha (>10m) marca fuera_contracancha', () => {
  const ball = createInitialBall(COURT_WIDTH + 0.6, BALL_RADIUS + 0.2, 12.0);
  ball.hitFrontis = true;
  ball.isServeBall = false;
  ball.vy = -12;

  const res = stepBallPhysics(ball, 0.06, 'olimpico');
  assert.equal(res.fault, 'fuera_contracancha');
});

test('Doble bote tras frontis marca doble_bote', () => {
  const ball = createInitialBall(4.0, BALL_RADIUS + 0.2, 14.0);
  ball.hitFrontis = true;
  ball.isServeBall = false;
  ball.bouncesAfterFrontis = 1;
  ball.vy = -12;

  const res = stepBallPhysics(ball, 0.06, 'olimpico');
  assert.equal(res.fault, 'doble_bote');
});

test('Saque calibrado en Olímpico cae válido entre Cuadro 3 y Cuadro 5', () => {
  const shot = computeShotVelocity({
    x: 3.8,
    y: 1.0,
    z: CUADRO_5_Z + 0.55,
    shotType: 'rasante',
    aimX: 0,
    aimY: 0,
    effectActive: false,
    isServe: true,
    ruleSet: 'olimpico',
  });

  const ball = createInitialBall(3.8, 1.0, CUADRO_5_Z + 0.55);
  ball.vx = shot.vx;
  ball.vy = shot.vy;
  ball.vz = shot.vz;
  ball.spinX = shot.spinX;
  ball.spinY = shot.spinY;
  ball.spinZ = shot.spinZ;
  ball.isServeBall = true;

  let hitFrontis = false;
  let validBounce = false;
  for (let i = 0; i < 240; i++) {
    const res = stepBallPhysics(ball, FIXED_DT, 'olimpico');
    assert.equal(res.fault, null, `No debería haber falta en el saque: ${res.fault}`);
    assert.equal(res.pasa, false, 'No debería ser pasa en saque neutro');
    if (ball.hitFrontis) hitFrontis = true;
    if (ball.bouncesAfterFrontis === 1) {
      validBounce = true;
      assert.ok(ball.z >= CUADRO_3_Z && ball.z <= CUADRO_5_Z, `Bote fuera de zona: z=${ball.z}`);
      break;
    }
  }
  assert.ok(hitFrontis, 'El saque debe tocar el frontis');
  assert.ok(validBounce, 'El saque debe dar su primer bote válido');
});

test('Regla de 1ra pasa repite saque y 2da pasa da tanto al rival', () => {
  const engine = createTestEngine({ ruleSet: 'olimpico' });
  const first = applyPasa(engine.state);
  assert.equal(first.isDoublePasa, false);
  assert.equal(engine.state.phase, 'pasa_notice');
  assert.equal(engine.state.scores.B, 0);

  const second = applyPasa(engine.state);
  assert.equal(second.isDoublePasa, true);
  assert.equal(second.winner, 'B');
  assert.equal(engine.state.scores.B, 1);
  assert.equal(engine.state.lastPointReason, 'doble_pasa');
});

test('Puntuación oficial FIPV al mejor de 3 sets (15 / 15 / 10)', () => {
  const engine = createTestEngine({ format: 'official_bo3' });
  assert.equal(getSetTarget('official_bo3', 1), 15);
  assert.equal(getSetTarget('official_bo3', 3), 10);

  for (let i = 0; i < 15; i++) applyPoint(engine.state, 'A', 'doble_bote');
  assert.equal(engine.state.setsWon.A, 1);
  assert.equal(engine.state.currentSet, 2);
  assert.equal(engine.state.scores.A, 0);

  for (let i = 0; i < 15; i++) applyPoint(engine.state, 'B', 'chapa');
  assert.equal(engine.state.setsWon.B, 1);
  assert.equal(engine.state.currentSet, 3);
  assert.equal(engine.state.setTarget, 10);

  for (let i = 0; i < 10; i++) applyPoint(engine.state, 'A', 'doble_bote');
  assert.equal(engine.state.phase, 'match_over');
  assert.equal(engine.state.matchWinner, 'A');
});

test('Simulación de rally 2v2 con COM bots progresa sin errores ni NaN', () => {
  const engine = createTestEngine({ mode: '2v2', ruleSet: 'olimpico', format: 'quick7' });
  let maxRally = 0;
  for (let i = 0; i < 60 * 14; i++) {
    engine.step(FIXED_DT);
    assert.ok(Number.isFinite(engine.state.ball.x) && Number.isFinite(engine.state.ball.y) && Number.isFinite(engine.state.ball.z));
    if (engine.state.rallyCount > maxRally) maxRally = engine.state.rallyCount;
  }
  assert.ok(maxRally >= 2, `Los bots 2v2 deberían intercambiar al menos 2 golpes (fue ${maxRally})`);
});

test('Proyección canónica frontisPointToAim / aimToFrontisPoint es reversible', () => {
  const pts = [
    { x: 0.45, y: 1.25 },
    { x: 5.0, y: 2.6 },
    { x: 9.55, y: 8.6 },
    { x: 2.1, y: 5.75 },
    { x: 8.2, y: 1.8 },
  ];
  for (const pt of pts) {
    const aim = frontisPointToAim(pt.x, pt.y);
    const back = aimToFrontisPoint(aim.aimX, aim.aimY);
    assert.ok(Math.abs(back.x - pt.x) < 1e-6, `x mismatch for ${pt.x}: got ${back.x}`);
    assert.ok(Math.abs(back.y - pt.y) < 1e-6, `y mismatch for ${pt.y}: got ${back.y}`);
  }
});

test('Velocidades por calidad estrictamente ordenadas: remate > perfecto > bueno > regular > malo', () => {
  const qualities = ['remate', 'perfecto', 'bueno', 'regular', 'malo'] as const;
  const speeds = qualities.map((quality) => {
    const shot = computeShotVelocity({
      x: 4.5,
      y: 1.35,
      z: 15.0,
      shotType: 'rasante',
      aimX: 0,
      aimY: 0,
      effectActive: false,
      isServe: false,
      ruleSet: 'olimpico',
      swingSide: 'forehand',
      quality,
    });
    return speedToKmh(shot.vx, shot.vy, shot.vz);
  });
  for (let i = 0; i < speeds.length - 1; i++) {
    assert.ok(
      speeds[i] > speeds[i + 1],
      `Esperado ${qualities[i]} (${speeds[i]}) > ${qualities[i + 1]} (${speeds[i + 1]})`,
    );
  }
});

test('Coincidencia Derecha/Revés produce mejor calidad que golpear con lado contrario', () => {
  const ballOnLeft = {
    isServe: false,
    distXZ: 0.9,
    ballX: 3.1,
    ballY: 1.15,
    ballZ: 15.0,
    playerX: 4.0,
    playerZ: 15.1,
    shotType: 'rasante' as const,
    bouncesAfterFrontis: 1,
  };
  const backhandOk = evaluateShotQuality({ ...ballOnLeft, swingSide: 'backhand' });
  const forehandWrong = evaluateShotQuality({ ...ballOnLeft, swingSide: 'forehand' });
  const rank = { malo: 0, regular: 1, bueno: 2, perfecto: 3, remate: 4 };
  assert.ok(
    rank[backhandOk] > rank[forehandWrong],
    `Revés (${backhandOk}) debería superar Derecha (${forehandWrong}) cuando la pelota está a la izquierda`,
  );
});

test('Barra de potencia de saque: baja=falta, óptima=válida, sobrepotencia=pasa en Olímpico', () => {
  const simulateServe = (power: number) => {
    const shot = computeShotVelocity({
      x: 3.8,
      y: 1.0,
      z: CUADRO_5_Z + 0.55,
      shotType: 'rasante',
      aimX: 0,
      aimY: 0,
      effectActive: false,
      isServe: true,
      ruleSet: 'olimpico',
      servePower: power,
      swingSide: 'forehand',
    });
    const ball = createInitialBall(3.8, 1.0, CUADRO_5_Z + 0.55);
    ball.vx = shot.vx;
    ball.vy = shot.vy;
    ball.vz = shot.vz;
    ball.spinX = shot.spinX;
    ball.spinY = shot.spinY;
    ball.spinZ = shot.spinZ;
    ball.isServeBall = true;
    for (let i = 0; i < 300; i++) {
      const res = stepBallPhysics(ball, FIXED_DT, 'olimpico');
      if (res.fault) return { result: res.fault, z: ball.z };
      if (res.pasa) return { result: 'pasa' as const, z: ball.z };
      if (ball.bouncesAfterFrontis === 1) return { result: 'valid' as const, z: ball.z };
    }
    return { result: 'timeout' as const, z: ball.z };
  };

  const weak = simulateServe(0.08);
  assert.equal(weak.result, 'falta_saque', `Potencia 0.08 debería ser falta_saque, fue ${weak.result} (z=${weak.z})`);

  const sweet = simulateServe(0.78);
  assert.equal(sweet.result, 'valid', `Potencia 0.78 debería ser válida, fue ${sweet.result} (z=${sweet.z})`);
  assert.ok(sweet.z >= CUADRO_3_Z && sweet.z <= CUADRO_5_Z, `Bote fuera de zona: z=${sweet.z}`);

  const over = simulateServe(0.98);
  assert.equal(over.result, 'pasa', `Potencia 0.98 en Olímpico debería ser pasa, fue ${over.result} (z=${over.z})`);
});

test('Mecánica principal Derecha/Revés: lado incorrecto falla (swing_miss) y lado correcto golpea', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );

  const p1 = engine.state.players[0];
  p1.x = 5.0;
  p1.z = 16.0;
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.bouncesAfterFrontis = 1;
  engine.state.ball.x = 6.0; // Lado derecho (+1.0 m) -> exige forehand
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 15.6;
  engine.state.ball.vx = 0;
  engine.state.ball.vy = 0;
  engine.state.ball.vz = 10;

  // Intentar Revés con pelota a la derecha -> debe fallar
  engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: 'rasante', swingSide: 'backhand' });
  engine.step(FIXED_DT);
  assert.ok(p1.wrongSideTimer > 0, 'Debe activar wrongSideTimer al usar Revés con bola a la derecha');
  assert.equal(p1.expectedSide, 'forehand');
  assert.ok(sfx.includes('swing_miss'), 'Debe emitir swing_miss');
  assert.ok(engine.state.ball.vz > 0, 'La pelota no debe ser golpeada al fallar de lado');

  // Avanzar cooldown y golpear con Derecha -> debe conectar
  p1.hitCooldown = 0;
  engine.state.ball.x = 6.0;
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 15.6;
  engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: 'rasante', swingSide: 'forehand' });
  engine.step(FIXED_DT);
  assert.ok(engine.state.ball.vz < 0, 'Derecha debe golpear hacia el frontis');
  assert.equal(p1.wrongSideTimer, 0);

  // Pelota a la izquierda -> Derecha falla, Revés golpea
  sfx.length = 0;
  p1.hitCooldown = 0;
  engine.state.activeTeam = 'A';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.x = 4.0; // -1.0 m -> exige backhand
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 15.6;
  engine.state.ball.vz = 10;
  engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: 'rasante', swingSide: 'forehand' });
  engine.step(FIXED_DT);
  assert.ok(p1.wrongSideTimer > 0, 'Debe activar wrongSideTimer al usar Derecha con bola a la izquierda');
  assert.equal(p1.expectedSide, 'backhand');
  assert.ok(sfx.includes('swing_miss'));

  p1.hitCooldown = 0;
  engine.state.ball.x = 4.0;
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 15.6;
  engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: 'rasante', swingSide: 'backhand' });
  engine.step(FIXED_DT);
  assert.ok(engine.state.ball.vz < 0, 'Revés debe golpear hacia el frontis');

  // Pelota en el centro (±0.28 m) -> ambos lados conectan
  for (const side of ['forehand', 'backhand'] as const) {
    p1.hitCooldown = 0;
    engine.state.activeTeam = 'A';
    engine.state.ball.hitFrontis = true;
    engine.state.ball.x = 5.1;
    engine.state.ball.y = 1.2;
    engine.state.ball.z = 15.6;
    engine.state.ball.vz = 10;
    engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: 'rasante', swingSide: side });
    engine.step(FIXED_DT);
    assert.ok(engine.state.ball.vz < 0, `En el centro, ${side} debe conectar`);
  }
});

test('Al voltear la vista hacia atrás (lookYaw), el personaje gira y el lado de golpeo se invierte acorde', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  engine.state.ball.hitFrontis = true;

  const p1 = engine.state.players.find((p) => p.id === 'p1')!;
  p1.x = 5.0;
  p1.y = 0;
  p1.z = 16.0;
  p1.vx = 0;
  p1.vz = 0;
  p1.hitCooldown = 0;

  // Voltear 180° (ver hacia el rebote / +Z): Derecha pasa a -X, Revés pasa a +X
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.1,
    aimDirZ: 1,
    lookYaw: Math.PI,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.ok(Math.abs(p1.facingX) < 0.01, `facingX debe ser ~0 mirando atrás, fue ${p1.facingX}`);
  assert.ok(p1.facingZ > 0.99, `facingZ debe ser +1 mirando atrás, fue ${p1.facingZ}`);

  // Pelota en -X (a la derecha visual del jugador volteado): Revés debe fallar, Derecha debe conectar
  engine.state.ball.x = 4.0;
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 16.5;
  engine.state.ball.vx = 0;
  engine.state.ball.vy = 0;
  engine.state.ball.vz = -10;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.1,
    aimDirZ: 1,
    lookYaw: Math.PI,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'backhand',
  });
  engine.step(FIXED_DT);
  assert.ok(p1.wrongSideTimer > 0, 'Revés debe fallar cuando la bola está a la derecha (-X) mirando atrás');
  assert.equal(p1.expectedSide, 'forehand');
  assert.ok(sfx.includes('swing_miss'));

  p1.hitCooldown = 0;
  engine.state.ball.x = 4.0;
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 16.5;
  engine.state.ball.vz = -10;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.1,
    aimDirZ: 1,
    lookYaw: Math.PI,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
  });
  engine.step(FIXED_DT);
  assert.equal(p1.wrongSideTimer, 0, 'Derecha debe conectar en -X mirando atrás');
  assert.ok(engine.state.ball.vz > 0, 'La pelota debe salir en la dirección libre (+Z) apuntada hacia atrás');

  // Pelota en +X (a la izquierda visual del jugador volteado): Revés conecta
  p1.hitCooldown = 0;
  engine.state.activeTeam = 'A';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.x = 6.0;
  engine.state.ball.y = 1.2;
  engine.state.ball.z = 16.5;
  engine.state.ball.vz = -10;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.1,
    aimDirZ: 1,
    lookYaw: Math.PI,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'backhand',
  });
  engine.step(FIXED_DT);
  assert.equal(p1.wrongSideTimer, 0, 'Revés debe conectar en +X mirando atrás');
  assert.ok(engine.state.ball.vz > 0);

  // Giro de 90° (mirando a pared izquierda -X): -Z es Derecha, +Z es Revés
  assert.equal(getRequiredSwingSide(4.5, 5.0, undefined, -1, 0, 15.0, 16.0), 'forehand');
  assert.equal(getRequiredSwingSide(4.5, 5.0, undefined, -1, 0, 17.0, 16.0), 'backhand');

  // Inclinación leve lateral en postura normal hacia el frontis mantiene eje X puro
  assert.equal(getRequiredSwingSide(5.0, 5.0, undefined, 0.41, -0.91, 14.0, 16.0), 'either');
});

test('Cancha ampliada hasta Cuadro 11 (40 m)', () => {
  assert.equal(CUADRO_11_Z, 38.5);
  assert.ok(COURT_LENGTH >= 38.5, `COURT_LENGTH debe cubrir Cuadro 11, fue ${COURT_LENGTH}`);
  assert.ok(PLAYER_MAX_Z >= CUADRO_11_Z, `PLAYER_MAX_Z debe permitir llegar al Cuadro 11`);
});

test('Velocidad no lineal (arrastre cuadrático): frena más fuerte al inicio y pierde velocidad en frontis y piso', () => {
  const ball = createInitialBall(5.0, 2.2, 26.0);
  ball.vx = 0;
  ball.vy = 2.0;
  ball.vz = -48.0; // ~173 km/h inicial
  ball.isServeBall = false;

  const v0 = Math.hypot(ball.vx, ball.vy, ball.vz);
  for (let i = 0; i < 15; i++) stepBallPhysics(ball, FIXED_DT, 'olimpico'); // 0.25 s
  const v1 = Math.hypot(ball.vx, ball.vy, ball.vz);
  for (let i = 0; i < 15; i++) stepBallPhysics(ball, FIXED_DT, 'olimpico'); // otros 0.25 s
  const v2 = Math.hypot(ball.vx, ball.vy, ball.vz);

  const drop1 = v0 - v1;
  const drop2 = v1 - v2;
  assert.ok(drop1 > 4.0, `La pelota debería perder velocidad apreciable en 0.25 s (perdió ${drop1.toFixed(2)} m/s)`);
  assert.ok(drop1 > drop2, `La decaída debe ser exponencial/no lineal: drop1 (${drop1.toFixed(2)}) > drop2 (${drop2.toFixed(2)})`);
});

test('Barra de carga en rally: golpe cargado al 100% sale mucho más rápido que dejada al 18%', () => {
  const soft = computeShotVelocity({
    x: 4.5,
    y: 1.25,
    z: 16.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: -0.3,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.18,
  });
  const full = computeShotVelocity({
    x: 4.5,
    y: 1.25,
    z: 16.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: -0.3,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 1.0,
  });
  const softKmh = speedToKmh(soft.vx, soft.vy, soft.vz);
  const fullKmh = speedToKmh(full.vx, full.vy, full.vz);
  assert.ok(fullKmh > softKmh + 40, `Carga 100% (${fullKmh} km/h) debería superar por >40 km/h a carga 18% (${softKmh} km/h)`);
});

test('Dos paredes (pared izquierda -> frontis): tiro bien angulado rebota en pared izq y llega válido al frontis', () => {
  const shot = computeShotVelocity({
    x: 4.0,
    y: 1.35,
    z: 16.0,
    shotType: 'rasante',
    aimX: -1,
    aimY: 0.1,
    aimWall: 'left_wall',
    aimWallZ: 4.5,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'backhand',
    quality: 'perfecto',
    shotPower: 0.85,
  });

  const ball = createInitialBall(4.0, 1.35, 16.0);
  ball.vx = shot.vx;
  ball.vy = shot.vy;
  ball.vz = shot.vz;
  ball.spinX = shot.spinX;
  ball.spinY = shot.spinY;
  ball.spinZ = shot.spinZ;
  ball.isServeBall = false;

  let hitSideFirst = false;
  let reachedFrontis = false;
  for (let i = 0; i < 240; i++) {
    const res = stepBallPhysics(ball, FIXED_DT, 'olimpico');
    assert.equal(res.fault, null, `Dos paredes bien ejecutado no debería hacer falta: ${res.fault}`);
    if (ball.touchedSideWall && !ball.hitFrontis) hitSideFirst = true;
    if (ball.hitFrontis) {
      reachedFrontis = true;
      break;
    }
  }
  assert.ok(hitSideFirst, 'La pelota debe tocar primero la pared izquierda');
  assert.ok(reachedFrontis, 'Tras rebotar en la pared izquierda, la pelota debe impactar el frontis');
});

test('Dos paredes con ángulo demasiado cerrado a la pared izquierda sale fuera del frontis', () => {
  const shot = computeShotVelocity({
    x: 8.8,
    y: 1.35,
    z: 14.0,
    shotType: 'rasante',
    aimX: -1,
    aimY: 0.15,
    aimWall: 'left_wall',
    aimWallZ: 12.2,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.9,
  });

  const ball = createInitialBall(8.8, 1.35, 14.0);
  ball.vx = shot.vx;
  ball.vy = shot.vy;
  ball.vz = shot.vz;
  ball.isServeBall = false;

  let fault: string | null = null;
  for (let i = 0; i < 240; i++) {
    const res = stepBallPhysics(ball, FIXED_DT, 'olimpico');
    if (res.fault) {
      fault = res.fault;
      break;
    }
  }
  assert.ok(
    fault === 'fuera_frontis' || fault === 'fuera_contracancha' || fault === 'no_llego',
    `Un ángulo imposible en pared izquierda debería fallar, fue: ${fault}`,
  );
});

test('Sprint con estamina: acelera sobre PLAYER_SPEED, agota estamina y luego se regenera', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  engine.state.phase = 'rally';
  const p1 = engine.state.players[0];
  p1.x = 2.0;
  p1.z = 25.0;
  assert.equal(p1.stamina, STAMINA_MAX);

  // Correr durante 0.5 s -> velocidad debe superar PLAYER_SPEED y bajar estamina
  for (let i = 0; i < 30; i++) {
    engine.state.ball.y = 5.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 1, moveZ: 0, aimX: 0, aimY: 0, sprintHeld: true, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
  }
  assert.ok(p1.sprinting, 'Debe estar en estado sprinting');
  assert.ok(Math.hypot(p1.vx, p1.vz) > PLAYER_SPEED + 2.0, `Sprint debería superar PLAYER_SPEED (fue ${Math.hypot(p1.vx, p1.vz).toFixed(2)})`);
  assert.ok(p1.stamina < 75, `La estamina corta debería bajar de 75% en 0.5 s (fue ${p1.stamina.toFixed(1)})`);

  // Agotar por completo la estamina (~1.1 s adicionales)
  for (let i = 0; i < 120; i++) {
    p1.x = 2.0;
    engine.state.ball.y = 5.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 1, moveZ: 0, aimX: 0, aimY: 0, sprintHeld: true, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
    if (p1.staminaExhausted) break;
  }
  assert.equal(p1.stamina, 0);
  assert.equal(p1.staminaExhausted, true, 'Debe marcar staminaExhausted al llegar a 0');
  assert.equal(p1.sprinting, false, 'No puede seguir corriendo con estamina agotada');

  // Soltar sprint 1.6 s -> debe regenerar y salir de agotado
  for (let i = 0; i < 96; i++) {
    engine.state.ball.y = 5.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, sprintHeld: false, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
  }
  const recoveredStamina = engine.state.players[0].stamina;
  assert.ok(recoveredStamina > 18, `La estamina debe regenerarse tras soltar sprint (fue ${recoveredStamina.toFixed(1)})`);
  assert.equal(engine.state.players[0].staminaExhausted, false);
});

test('Instancia de carga de golpe: frena al jugador e impide sprintar', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  const p1 = engine.state.players[0];
  p1.x = 3.0;
  p1.z = 18.0;

  for (let i = 0; i < 25; i++) {
    engine.setPlayerInput('p1', {
      moveX: 1,
      moveZ: 0,
      aimX: 0,
      aimY: 0,
      sprintHeld: true,
      chargeActive: true,
      chargeLevel: 1.0,
      effectHeld: false,
      shotRequest: null,
    });
    engine.step(FIXED_DT);
  }
  const speed = Math.hypot(p1.vx, p1.vz);
  assert.equal(p1.sprinting, false, 'No debe sprintar mientras carga un golpe');
  assert.ok(speed < PLAYER_SPEED * 0.5, `Velocidad al cargar al 100% debe ser lenta (<50%), fue ${speed.toFixed(2)} m/s`);
});

test('Cancha descubierta (sin techo): globo >10m en vuelo sobre la cancha es válido', () => {
  const ball = createInitialBall(5.0, WALL_HEIGHT + 2.5, 18.0);
  ball.vx = 0;
  ball.vy = 2.0;
  ball.vz = 4.0;
  ball.hitFrontis = true;
  ball.isServeBall = false;

  const res = stepBallPhysics(ball, 0.1, 'olimpico');
  assert.equal(res.fault, null, 'En frontón descubierto no hay techo: volar sobre 10m dentro de la cancha no es falta');
});

test('Rebasar el frontis por arriba (>10m) marca fuera_arriba sin sonido de impacto en frontis', () => {
  const ball = createInitialBall(5.0, WALL_HEIGHT + 0.6, 0.6);
  ball.vx = 0;
  ball.vy = 1.0;
  ball.vz = -20;
  ball.isServeBall = false;

  const res = stepBallPhysics(ball, 0.08, 'olimpico');
  assert.equal(res.fault, 'fuera_arriba');
  assert.equal(
    res.events.some((e) => e.kind === 'wall_frontis'),
    false,
    'No debe emitir sonido de golpe contra frontis si la pelota pasó por encima',
  );
});

test('Rebasar pared izquierda o rebote (>10m): sin bote es falta del golpeador; tras 1er bote válido es tanto del golpeador', () => {
  // Sin bote -> fuera_arriba
  const ballAir = createInitialBall(5.0, WALL_HEIGHT + 0.5, COURT_LENGTH - 0.4);
  ballAir.hitFrontis = true;
  ballAir.bouncesAfterFrontis = 0;
  ballAir.isServeBall = false;
  ballAir.vz = 15;
  const resAir = stepBallPhysics(ballAir, 0.08, 'olimpico');
  assert.equal(resAir.fault, 'fuera_arriba');

  // Tras 1er bote válido en cancha -> salio_tras_bote y el motor da el punto al golpeador (Equipo A)
  const engine = createTestEngine({ mode: '1v1', ruleSet: 'olimpico', format: 'quick7' });
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'B';
  engine.state.ball.lastHitterTeam = 'A';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.bouncesAfterFrontis = 1;
  engine.state.ball.isServeBall = false;
  engine.state.ball.x = 5.0;
  engine.state.ball.y = WALL_HEIGHT + 0.6;
  engine.state.ball.z = COURT_LENGTH - 0.2;
  engine.state.ball.vx = 0;
  engine.state.ball.vy = 0;
  engine.state.ball.vz = 15;

  engine.step(FIXED_DT);
  assert.equal(engine.state.lastPointReason, 'salio_tras_bote');
  assert.equal(engine.state.lastPointWinner, 'A');
  assert.equal(engine.state.scores.A, 1);
  assert.equal(engine.state.scores.B, 0);
});

test('Segundo bote en contracancha tras 1er bote válido es doble_bote (tanto del golpeador)', () => {
  const ball = createInitialBall(COURT_WIDTH + 1.2, BALL_RADIUS + 0.2, 16.0);
  ball.hitFrontis = true;
  ball.bouncesAfterFrontis = 1;
  ball.isServeBall = false;
  ball.vy = -12;

  const res = stepBallPhysics(ball, 0.06, 'olimpico');
  assert.equal(res.fault, 'doble_bote');
});

test('Modo repetición: pasa de point_over a replay y solo quien hizo el punto puede saltar', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '2v2', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'a1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'delantero', isBot: false },
      { profile: { id: 'a2', nickname: 'Luis', avatarId: 1, kitColor: 'emerald' }, team: 'A', role: 'zaguero', isBot: false },
      { profile: { id: 'b1', nickname: 'Sol', avatarId: 2, kitColor: 'white' }, team: 'B', role: 'delantero', isBot: false },
      { profile: { id: 'b2', nickname: 'Max', avatarId: 3, kitColor: 'crimson' }, team: 'B', role: 'zaguero', isBot: false },
    ],
  );
  engine.setReplayEnabled(true);
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'B';
  engine.state.ball.lastHitterTeam = 'A';
  engine.state.ball.lastHitterId = 'a1';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.bouncesAfterFrontis = 1;
  engine.state.ball.isServeBall = false;
  engine.state.ball.x = 5.0;
  engine.state.ball.y = 0.15;
  engine.state.ball.z = 16.0;
  engine.state.ball.vy = -12;

  // Forzar el punto de a1 por doble bote del equipo B
  engine.step(FIXED_DT);
  assert.equal(engine.state.phase, 'point_over');
  assert.equal(engine.state.lastPointWinner, 'A');
  assert.equal(engine.state.lastPointScorerId, 'a1');

  // Avanzar el breve banner de punto para entrar en 'replay'
  for (let i = 0; i < 100 && engine.state.phase === 'point_over'; i++) {
    engine.step(FIXED_DT);
  }
  assert.equal(engine.state.phase, 'replay');
  assert.ok(engine.state.replayDuration >= 4.0);

  // En online: requiere consenso de todos los jugadores humanos para saltar
  assert.equal(engine.skipReplay('a1'), false);
  assert.equal(engine.state.phase, 'replay');
  assert.equal(engine.skipReplay('a2'), false);
  assert.equal(engine.skipReplay('b1'), false);
  assert.equal(engine.skipReplay('b2'), true);
  assert.equal(engine.state.phase, 'serve_ready');
});

test('Salto (Espacio): consume 50% de estamina, eleva al jugador y se bloquea con <50%', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );
  engine.state.phase = 'rally';
  const p1 = engine.state.players[0];
  p1.stamina = STAMINA_MAX;
  assert.equal(JUMP_STAMINA_COST, STAMINA_MAX * 0.5);

  // Pulsar Espacio para saltar
  engine.state.ball.y = 6.0;
  engine.state.ball.vy = 0;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    jumpRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);

  assert.equal(p1.isJumping, true, 'Debe estar saltando tras pulsar Espacio');
  assert.ok(p1.y > 0, 'La altura del jugador debe subir de 0');
  assert.equal(p1.stamina, STAMINA_MAX - JUMP_STAMINA_COST, 'Saltar debe consumir exactamente la mitad de la estamina');
  assert.ok(sfx.includes('jump_takeoff'), 'Debe emitir jump_takeoff');

  // Esperar a que aterrice y termine su recuperación
  for (let i = 0; i < 120; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
  }
  assert.equal(p1.isJumping, false);
  assert.equal(p1.landingRecoveryTimer, 0);

  // Intentar saltar con menos del 50% de estamina -> debe bloquearse
  sfx.length = 0;
  p1.stamina = 40;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    jumpRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.equal(p1.isJumping, false, 'No puede saltar con menos de 50% de estamina');
  assert.equal(p1.y, 0);
  assert.ok(p1.jumpDeniedTimer > 0, 'Debe activar jumpDeniedTimer al rechazar salto');
  assert.ok(sfx.includes('stamina_low'), 'Debe emitir stamina_low');
});

test('Recuperación lenta al caer tras salto: deja al jugador lento (vulnerable) y bloquea sprint/salto', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );
  engine.state.phase = 'rally';
  const p1 = engine.state.players[0];
  p1.x = 3.0;
  p1.z = 18.0;

  // Saltar
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    jumpRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.equal(p1.isJumping, true);

  // Simular hasta el aterrizaje exacto
  let landed = false;
  for (let i = 0; i < 80; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
    if (!p1.isJumping) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true, 'El jugador debe aterrizar');
  assert.ok(sfx.includes('jump_land'), 'Debe emitir jump_land al tocar suelo');
  assert.ok(p1.landingRecoveryTimer > 0.5, `Debe iniciar recuperación al caer (fue ${p1.landingRecoveryTimer})`);

  // Durante la recuperación: intentar sprintar y volver a saltar debe fallar y la velocidad debe ser reducida
  p1.stamina = STAMINA_MAX;
  for (let i = 0; i < 6; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', {
      moveX: 1,
      moveZ: 0,
      aimX: 0,
      aimY: 0,
      sprintHeld: true,
      jumpRequested: true,
      effectHeld: false,
      shotRequest: null,
    });
    engine.step(FIXED_DT);
  }
  const recoverySpeed = Math.hypot(p1.vx, p1.vz);
  assert.equal(p1.isJumping, false, 'No puede volver a saltar durante recuperación');
  assert.equal(p1.sprinting, false, 'No puede sprintar durante recuperación');
  assert.ok(
    recoverySpeed < PLAYER_SPEED * 0.55,
    `Durante recuperación al caer el jugador debe moverse lento (<55% velocidad base), fue ${recoverySpeed.toFixed(2)} m/s`,
  );
});

test('Remate aéreo: rango estricto anti-abuso, funciona con ambas manos (Derecha y Revés) y da mayor potencia', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );
  const p1 = engine.state.players[0];

  // Helper para colocar al jugador cerca del pico del salto
  const setupApexJump = () => {
    engine.state.phase = 'rally';
    engine.state.activeTeam = 'A';
    p1.x = 5.0;
    p1.z = 16.0;
    p1.y = 0.85;
    p1.vy = 0.2;
    p1.isJumping = true;
    p1.airSwingUsed = false;
    p1.hitCooldown = 0;
    p1.landingRecoveryTimer = 0;
    p1.landingRecoveryDuration = 0;
    engine.state.ball.hitFrontis = true;
    engine.state.ball.bouncesAfterFrontis = 0;
    engine.state.ball.vx = 0;
    engine.state.ball.vy = 0;
    engine.state.ball.vz = 8;
  };

  // 1) Rango estricto: pelota a 1.95 m (alcanzable en suelo <2.3 m, pero fuera del rango aéreo estricto 1.55 m) debe fallar
  setupApexJump();
  engine.state.ball.x = 5.0 + JUMP_SMASH_REACH_XZ + 0.4;
  engine.state.ball.y = p1.y + PLAYER_HEIGHT + 0.55;
  engine.state.ball.z = 15.8;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: -0.2,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
  });
  engine.step(FIXED_DT);
  assert.ok(engine.state.ball.vz > 0, 'Fuera del rango estricto aéreo no debe conectar el remate');
  assert.equal(p1.airSwingUsed, true, 'El intento aéreo consume el único swing del salto');

  // 1b) Pelota por debajo o al nivel de la cabeza del jugador (<= player.y + PLAYER_HEIGHT) NO se puede rematar
  setupApexJump();
  engine.state.ball.x = 5.55;
  engine.state.ball.y = p1.y + PLAYER_HEIGHT - 0.1; // debajo de la coronilla
  engine.state.ball.z = 15.6;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: -0.2,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
  });
  engine.step(FIXED_DT);
  assert.ok(
    engine.state.ball.vz > 0,
    'No se debe poder rematar una pelota que no esté por arriba de la cabeza del jugador',
  );

  // 2) Remate aéreo con DERECHA (forehand) arriba de la cabeza -> conecta como remate y emite jump_smash
  sfx.length = 0;
  setupApexJump();
  engine.state.ball.x = 5.65; // derecha (+0.65 m)
  engine.state.ball.y = p1.y + PLAYER_HEIGHT + 0.6; // arriba de la cabeza (ideal ~3.10 m)
  engine.state.ball.z = 15.6;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: -0.2,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
  });
  engine.step(FIXED_DT);
  assert.ok(engine.state.ball.vz < 0, 'Remate aéreo de Derecha debe golpear hacia el frontis');
  assert.equal(engine.state.ball.lastShotQuality, 'remate');
  assert.equal(engine.state.ball.lastShotSide, 'forehand');
  assert.ok(sfx.includes('jump_smash'), 'Debe emitir SFX jump_smash');
  const forehandJumpSpeed = engine.state.ball.speedKmh;

  // 3) Remate aéreo con REVÉS (backhand) arriba de la cabeza -> también conecta con gran fuerza
  sfx.length = 0;
  setupApexJump();
  engine.state.ball.x = 4.35; // izquierda (-0.65 m)
  engine.state.ball.y = p1.y + PLAYER_HEIGHT + 0.6; // arriba de la cabeza (ideal ~3.10 m)
  engine.state.ball.z = 15.6;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: -0.2,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'backhand',
  });
  engine.step(FIXED_DT);
  assert.ok(engine.state.ball.vz < 0, 'Remate aéreo de Revés debe golpear hacia el frontis');
  assert.equal(engine.state.ball.lastShotQuality, 'remate');
  assert.equal(engine.state.ball.lastShotSide, 'backhand');
  assert.ok(sfx.includes('jump_smash'), 'Revés aéreo también debe emitir SFX jump_smash');
  const backhandJumpSpeed = engine.state.ball.speedKmh;

  // 4) Comparar contra un golpe normal (bueno) y remate normal desde el suelo
  const groundNormal = computeShotVelocity({
    x: 5.65,
    y: 1.35,
    z: 15.6,
    shotType: 'rasante',
    aimX: 0,
    aimY: -0.2,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'remate',
  });
  const groundRemateKmh = speedToKmh(groundNormal.vx, groundNormal.vy, groundNormal.vz);
  assert.ok(
    forehandJumpSpeed > groundRemateKmh,
    `Remate aéreo de Derecha (${forehandJumpSpeed} km/h) debe superar a remate en suelo (${groundRemateKmh} km/h)`,
  );
  assert.ok(
    backhandJumpSpeed > groundRemateKmh,
    `Remate aéreo de Revés (${backhandJumpSpeed} km/h) debe superar a remate en suelo (${groundRemateKmh} km/h)`,
  );
});

test('Remate en rally es exclusivo del salto aéreo: golpes en suelo llegan como máximo a perfecto y el COM salta antes de golpear', () => {
  // Un golpe perfecto desde el suelo (isAirborne = false) nunca debe devolver 'remate'
  const groundBest = evaluateShotQuality({
    isServe: false,
    shotPower: 1.0,
    distXZ: 0.9,
    ballX: 5.7,
    ballY: 1.9,
    ballZ: 14.0,
    playerX: 5.0,
    playerZ: 14.2,
    shotType: 'rasante',
    swingSide: 'forehand',
    bouncesAfterFrontis: 0,
    bufferFreshness: 1,
    isAirborne: false,
    playerY: 0,
  });
  assert.equal(groundBest, 'perfecto', `Desde el suelo el máximo debe ser 'perfecto', fue ${groundBest}`);

  // Si el COM decide saltar para un remate aéreo, nunca debe disparar un golpe en el piso en el mismo tick
  const engine = createTestEngine({ mode: '1v1', ruleSet: 'olimpico', format: 'quick7' });
  engine.state.config.botDifficulty = 'dificil';
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'B';
  const bot = engine.state.players[1];
  bot.x = 5.0;
  bot.z = 15.0;
  bot.y = 0;
  bot.isJumping = false;
  bot.stamina = STAMINA_MAX;
  engine.state.ball.hitFrontis = true;
  engine.state.ball.x = 5.6;
  engine.state.ball.y = 2.4;
  engine.state.ball.z = 14.6;

  let sawJumpWithoutSameTickShot = false;
  for (let t = 0; t < 120; t++) {
    engine.state.tick = t;
    const inp = computeBotInput(engine.state, bot, 'dificil', 0);
    if (inp.jumpRequested) {
      assert.equal(inp.shotRequest, null, 'El COM no debe golpear en el suelo en el mismo tick que inicia el salto');
      sawJumpWithoutSameTickShot = true;
      break;
    }
  }
  assert.equal(sawJumpWithoutSameTickShot, true, 'El COM difícil debe iniciar salto ante bola alta sin golpear en piso');
});

test('Salvar la pelota (plancha al suelo): consume 50% de estamina, hitbox baja ampliada, poca fuerza y recuperación vulnerable', () => {
  const sfx: string[] = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (e) => sfx.push(e.kind) },
  );
  const p1 = engine.state.players[0];

  // 1) Consistencia de constante: exactamente 50% de la estamina máxima
  assert.equal(DIVE_STAMINA_COST, STAMINA_MAX * 0.5);
  assert.ok(DIVE_REACH_XZ > PLAYER_REACH_XZ, 'La hitbox de plancha debe ser mayor horizontalmente que la normal');

  // 2) Pelota baja y lejana (fuera de alcance normal PLAYER_REACH_XZ=2.3, dentro de DIVE_REACH_XZ=3.05) -> salvada exitosa
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  p1.x = 5.0;
  p1.z = 16.0;
  p1.stamina = STAMINA_MAX;
  engine.state.ball.hitFrontis = true;
  engine.state.ball.bouncesAfterFrontis = 1;
  engine.state.ball.x = 5.0 + PLAYER_REACH_XZ + 0.35; // 2.65 m > alcance normal
  engine.state.ball.y = 0.28; // baja, cerca del suelo
  engine.state.ball.z = 16.0;
  engine.state.ball.vx = 0;
  engine.state.ball.vy = 0;
  engine.state.ball.vz = 6;

  engine.setPlayerInput('p1', {
    moveX: 1,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    diveRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);

  assert.equal(p1.isDiving, true, 'Debe iniciar la plancha/salvada');
  assert.equal(p1.stamina, STAMINA_MAX - DIVE_STAMINA_COST, 'Debe consumir exactamente la mitad de la estamina');
  assert.ok(sfx.includes('dive_start'), 'Debe emitir dive_start');
  assert.ok(sfx.includes('dive_save'), 'Debe conectar la salvada con la hitbox baja ampliada y emitir dive_save');
  assert.ok(engine.state.ball.vz < 0, 'La pelota salvada debe dirigirse hacia el frontis');
  assert.ok(engine.state.ball.lastShotLabel.startsWith('¡Salvada!'), `Etiqueta esperada de salvada, fue ${engine.state.ball.lastShotLabel}`);

  // 3) Comparar fuerza: una salvada es notablemente más débil que un golpe bueno normal
  const diveSpeedKmh = engine.state.ball.speedKmh;
  const normalGood = computeShotVelocity({
    x: 5.5,
    y: 1.2,
    z: 16.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: 0,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
  });
  const normalGoodKmh = speedToKmh(normalGood.vx, normalGood.vy, normalGood.vz);
  assert.ok(
    diveSpeedKmh < normalGoodKmh * 0.8,
    `Salvada (${diveSpeedKmh} km/h) debe ser claramente más débil que un golpe bueno (${normalGoodKmh} km/h)`,
  );

  // 4) Verificar que la salvada sí llega legalmente al frontis sin hacer chapa ni quedarse corta
  let hitFrontis = false;
  for (let i = 0; i < 180; i++) {
    const res = stepBallPhysics(engine.state.ball, FIXED_DT, 'olimpico');
    assert.equal(res.fault, null, `Una salvada válida desde z=16m no debería hacer falta: ${res.fault}`);
    if (engine.state.ball.hitFrontis) {
      hitFrontis = true;
      break;
    }
  }
  assert.equal(hitFrontis, true, 'La salvada debe alcanzar el frontis legalmente');

  // 5) Esperar a que termine el deslizamiento -> entra en recuperación lenta (vulnerable) y bloquea salto/sprint
  for (let i = 0; i < 60 && p1.isDiving; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null });
    engine.step(FIXED_DT);
  }
  assert.equal(p1.isDiving, false);
  assert.ok(p1.diveRecoveryTimer > DIVE_RECOVERY_DURATION * 0.85, `Debe activar recuperación lenta tras plancha (fue ${p1.diveRecoveryTimer})`);

  p1.stamina = STAMINA_MAX;
  for (let i = 0; i < 6; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', {
      moveX: 1,
      moveZ: 0,
      aimX: 0,
      aimY: 0,
      sprintHeld: true,
      jumpRequested: true,
      diveRequested: true,
      effectHeld: false,
      shotRequest: null,
    });
    engine.step(FIXED_DT);
  }
  assert.equal(p1.isJumping, false, 'No puede saltar mientras se levanta tras lanzarse');
  assert.equal(p1.isDiving, false, 'No puede encadenar otra plancha mientras se levanta');
  assert.equal(p1.sprinting, false, 'No puede sprintar mientras se levanta');
  assert.ok(
    Math.hypot(p1.vx, p1.vz) < PLAYER_SPEED * 0.45,
    `Durante recuperación de plancha debe moverse muy lento (<45% base), fue ${Math.hypot(p1.vx, p1.vz).toFixed(2)} m/s`,
  );

  // 6) Pelota alta (> DIVE_MAX_BALL_Y) no debe ser alcanzada por la hitbox baja de la plancha
  p1.diveRecoveryTimer = 0;
  p1.diveRecoveryDuration = 0;
  p1.hitCooldown = 0;
  p1.stamina = STAMINA_MAX;
  p1.x = 5.0;
  p1.z = 16.0;
  sfx.length = 0;
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  engine.state.ball.hitFrontis = true;
  engine.state.ball.x = 5.6;
  engine.state.ball.y = DIVE_MAX_BALL_Y + 0.5;
  engine.state.ball.z = 16.0;
  engine.state.ball.vx = 0;
  engine.state.ball.vy = 0;
  engine.state.ball.vz = 6;

  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    diveRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.equal(p1.isDiving, true);
  assert.equal(sfx.includes('dive_save'), false, 'La hitbox baja de plancha no debe conectar pelotas altas');

  // 7) Sin estamina suficiente (<50%) no permite lanzarse
  p1.isDiving = false;
  p1.diveTimer = 0;
  p1.diveRecoveryTimer = 0;
  p1.stamina = 35;
  sfx.length = 0;
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    diveRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.equal(p1.isDiving, false, 'No puede lanzarse con menos del 50% de estamina');
  assert.ok(p1.jumpDeniedTimer > 0, 'Debe avisar falta de estamina con jumpDeniedTimer');
  assert.ok(sfx.includes('stamina_low'), 'Debe emitir stamina_low');
});

test('Prioridad de deslizamiento sobre sprint: cancela el sprint inmediatamente incluso manteniendo Shift', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  const p1 = engine.state.players[0];
  engine.state.phase = 'rally';
  engine.state.activeTeam = 'A';
  p1.x = 5.0;
  p1.z = 22.0;
  p1.stamina = STAMINA_MAX;

  // 1) Correr con Sprint durante varios ticks para entrar en estado sprinting
  for (let i = 0; i < 10; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', {
      moveX: 0,
      moveZ: -1,
      aimX: 0,
      aimY: 0,
      sprintHeld: true,
      effectHeld: false,
      shotRequest: null,
    });
    engine.step(FIXED_DT);
  }
  assert.equal(p1.sprinting, true, 'El jugador debe estar haciendo sprint');
  const staminaBeforeDive = p1.stamina;

  // 2) Pulsar deslizar/plancha manteniendo Shift y movimiento -> detiene sprint y da prioridad al deslizamiento
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: -1,
    aimX: 0,
    aimY: 0,
    sprintHeld: true,
    diveRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);

  assert.equal(p1.isDiving, true, 'Debe iniciar el deslizamiento aun estando en sprint');
  assert.equal(p1.sprinting, false, 'El sprint debe detenerse inmediatamente al deslizarse');
  assert.equal(
    p1.stamina,
    Math.max(0, staminaBeforeDive - DIVE_STAMINA_COST),
    'Debe descontar el costo de estamina de la plancha',
  );

  // 3) Mientras sigue manteniendo Shift durante el deslizamiento, el sprint NO se reactiva
  for (let i = 0; i < 6; i++) {
    engine.state.ball.y = 6.0;
    engine.state.ball.vy = 0;
    engine.setPlayerInput('p1', {
      moveX: 0,
      moveZ: -1,
      aimX: 0,
      aimY: 0,
      sprintHeld: true,
      effectHeld: false,
      shotRequest: null,
    });
    engine.step(FIXED_DT);
    assert.equal(p1.sprinting, false, 'El sprint no debe reactivarse mientras se desliza');
  }

  // 4) Estando en sprint con menos del 50% de estamina (p.ej. 30%), aún prioriza deslizarse y queda agotado
  p1.isDiving = false;
  p1.diveTimer = 0;
  p1.diveRecoveryTimer = 0;
  p1.diveRecoveryDuration = 0;
  p1.staminaExhausted = false;
  p1.stamina = 30;
  p1.sprinting = true;
  engine.setPlayerInput('p1', {
    moveX: 1,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    sprintHeld: true,
    diveRequested: true,
    effectHeld: false,
    shotRequest: null,
  });
  engine.step(FIXED_DT);
  assert.equal(p1.isDiving, true, 'En sprint con <50% estamina debe priorizar el deslizamiento');
  assert.equal(p1.sprinting, false, 'El sprint debe detenerse');
  assert.equal(p1.stamina, 0, 'Debe agotar la estamina restante');
  assert.equal(p1.staminaExhausted, true, 'Debe quedar en estado agotado tras deslizarse con poca estamina');
});

test('SfxEvent diferencia intensidad, potencia y tipo de golpe entre toque suave, normal, globo y remate', () => {
  const sfxEvents: Array<import('../types.js').SfxEvent> = [];
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
    { onSfx: (ev) => sfxEvents.push(ev) },
  );

  const p1 = engine.state.players[0];
  p1.x = 5.0;
  p1.z = 16.0;
  engine.state.ball.x = 5.6;
  engine.state.ball.y = 1.15;
  engine.state.ball.z = 15.8;

  // 1) Dejada / toque suave (poca carga)
  engine.executeShot(p1, 'rasante', false, 'forehand', 0.12, 0.9, false, false);
  const weakEv = sfxEvents.at(-1)!;
  assert.equal(weakEv.shotType, 'rasante');
  assert.ok((weakEv.speedKmh ?? 0) > 40);
  assert.ok((weakEv.intensity ?? 1) < 0.4, `Toque suave debe tener intensidad baja, got ${weakEv.intensity}`);

  // 2) Rasante media/normal
  engine.executeShot(p1, 'rasante', false, 'forehand', 0.62, 0.95, false, false);
  const midEv = sfxEvents.at(-1)!;
  assert.ok((midEv.intensity ?? 0) > (weakEv.intensity ?? 1), 'Rasante normal debe sonar más fuerte que dejada');

  // 3) Globo (alta)
  engine.executeShot(p1, 'alta', false, 'backhand', 0.55, 0.9, false, false);
  const lobEv = sfxEvents.at(-1)!;
  assert.equal(lobEv.shotType, 'alta');
  assert.equal(lobEv.swingSide, 'backhand');

  // 4) Remate aéreo
  p1.y = 0.72;
  engine.state.ball.y = p1.y + PLAYER_HEIGHT + 0.55;
  engine.state.ball.x = 5.55;
  engine.state.ball.z = 15.85;
  engine.executeShot(p1, 'rasante', false, 'forehand', 1.0, 1.0, true, false);
  const smashEv = sfxEvents.at(-1)!;
  assert.equal(smashEv.kind, 'jump_smash');
  assert.equal(smashEv.isAirborne, true);
  assert.ok((smashEv.intensity ?? 0) > (midEv.intensity ?? 0), 'Remate aéreo debe superar claramente a rasante normal');
  assert.ok((smashEv.intensity ?? 0) >= 0.9, `Remate aéreo debe rozar intensidad máxima, got ${smashEv.intensity}`);

  // 5) Frontis: pelota lenta vs rápida deben producir intensidades distintas
  const slowBall = createInitialBall(5.0, 2.5, 0.2);
  slowBall.vz = -18;
  const slowRes = stepBallPhysics(slowBall, 0.04, 'olimpico');
  const slowWall = slowRes.events.find((e) => e.kind === 'wall_frontis')!;

  const fastBall = createInitialBall(5.0, 2.5, 0.2);
  fastBall.vz = -48;
  const fastRes = stepBallPhysics(fastBall, 0.04, 'olimpico');
  const fastWall = fastRes.events.find((e) => e.kind === 'wall_frontis')!;

  assert.ok(slowWall && fastWall, 'Ambas pelotas deben generar evento wall_frontis');
  assert.ok((fastWall.intensity ?? 0) > (slowWall.intensity ?? 1) + 0.35, 'Frontis rápido debe sonar notablemente más fuerte que lento');
  assert.ok((fastWall.speedKmh ?? 0) > (slowWall.speedKmh ?? 0));
});

test('Roster de 4 personajes balanceados a 13 puntos con modificadores consistentes', () => {
  assert.equal(CHARACTER_ROSTER.length, 4);
  const expected: Record<string, { speed: number; power: number; stamina: number; control: number }> = {
    pelotari: { speed: 4, power: 3, stamina: 4, control: 2 },
    alba: { speed: 3, power: 5, stamina: 2, control: 3 },
    kai: { speed: 3, power: 2, stamina: 3, control: 5 },
    bruno: { speed: 2, power: 4, stamina: 4, control: 3 },
  };
  for (const char of CHARACTER_ROSTER) {
    assert.ok(expected[char.id], `Personaje inesperado: ${char.id}`);
    assert.deepEqual(char.stats, expected[char.id]);
    const sum = char.stats.speed + char.stats.power + char.stats.stamina + char.stats.control;
    assert.equal(sum, 13, `${char.name} debe sumar 13 pts`);
    assert.equal(char.total, 13);
  }

  const pelotari = getCharacterModifiers('pelotari');
  const alba = getCharacterModifiers('alba');
  const kai = getCharacterModifiers('kai');
  const bruno = getCharacterModifiers('bruno');

  assert.ok(pelotari.speedMult > alba.speedMult && pelotari.speedMult > bruno.speedMult);
  assert.ok(alba.powerMult > bruno.powerMult && bruno.powerMult > pelotari.powerMult && pelotari.powerMult > kai.powerMult);
  assert.ok(kai.spinMult > alba.spinMult && alba.spinMult > pelotari.spinMult);
  assert.ok(pelotari.staminaDrainMult === bruno.staminaDrainMult && bruno.staminaDrainMult < kai.staminaDrainMult && kai.staminaDrainMult < alba.staminaDrainMult);
});

test('Roster de 5 raquetas con modificadores menores al personaje, tope global y sinergias', () => {
  assert.equal(RACKET_ROSTER.length, 5);
  const expectedDeltas: Record<string, { speed: number; power: number; stamina: number; control: number }> = {
    clasica: { speed: 0, power: 0, stamina: 0, control: 0 },
    canon: { speed: -1, power: 2, stamina: -1, control: 0 },
    bisturi: { speed: 0, power: -1, stamina: 0, control: 1 },
    pluma: { speed: 1, power: -1, stamina: 1, control: -1 },
    muro: { speed: -1, power: 1, stamina: 1, control: -1 },
  };
  for (const r of RACKET_ROSTER) {
    assert.deepEqual(r.deltas, expectedDeltas[r.id], `Deltas inesperados para ${r.id}`);
  }

  // Un punto de raqueta debe mover menos que un nivel de personaje
  const pluma = getRacketModifiers('pluma');
  const bisturi = getRacketModifiers('bisturi');
  const muro = getRacketModifiers('muro');
  assert.ok(pluma.speedMult > 1 && pluma.speedMult < 1.05, 'Velocidad +1 de raqueta debe ser ~3-4%');
  assert.ok(muro.powerMult > 1 && muro.powerMult < 1.05, 'Potencia +1 de raqueta debe ser ~3-4%');
  assert.ok(bisturi.spinMult > 1 && bisturi.spinMult < 1.12, 'Control +1 de raqueta debe ser menor al de personaje');

  // Tope global (clamp): Alba (Pot 5) + Cañón (+2) no supera +14% de potencia
  const albaCanon = getCombinedModifiers('alba', 'canon');
  assert.equal(albaCanon.powerMult, COMBINED_MODIFIER_CLAMPS.powerMult.max);
  assert.equal(albaCanon.powerMult, 1.14);
  assert.equal(albaCanon.cappedStats.power, true);

  // Sinergias
  const albaPluma = getCombinedModifiers('alba', 'pluma');
  const albaBase = getCombinedModifiers('alba', 'clasica');
  assert.ok(albaPluma.staminaDrainMult < albaBase.staminaDrainMult, 'Pluma debe mejorar la estamina de Alba');
  assert.equal(getLoadoutSynergy('alba', 'pluma')?.kind, 'compensate');
  assert.equal(getLoadoutSynergy('kai', 'bisturi')?.kind, 'specialize');

  const kaiBisturi = getCombinedModifiers('kai', 'bisturi');
  const kaiBase = getCombinedModifiers('kai', 'clasica');
  assert.ok(kaiBisturi.spinMult > kaiBase.spinMult, 'Bisturí debe potenciar el efecto de Kai');
  assert.ok(kaiBisturi.powerMult < kaiBase.powerMult, 'Bisturí debe reducir ligeramente la potencia');
});

test('Tipos de pelota (Olímpica, Preolímpica, Bicolor): tamaños, velocidades, botes y efectos diferenciados', () => {
  assert.equal(BALL_ROSTER.length, 3);
  assert.deepEqual([...BALL_IDS], ['olimpica', 'preolimpica', 'bicolor']);

  const olimp = getBallDef('olimpica');
  const preo = getBallDef('preolimpica');
  const bico = getBallDef('bicolor');

  // Tamaños físicos y visuales crecientes: Olímpica < Bicolor < Preolímpica
  assert.ok(olimp.physics.radius < bico.physics.radius && bico.physics.radius < preo.physics.radius);
  assert.ok(olimp.physics.visualScale < bico.physics.visualScale && bico.physics.visualScale < preo.physics.visualScale);
  assert.equal(bico.visual.pattern, 'bicolor');

  // Velocidades de salida en rally: Olímpica > Bicolor > Preolímpica
  const speedFor = (ballType: 'olimpica' | 'preolimpica' | 'bicolor') => {
    const shot = computeShotVelocity({
      x: 4.5,
      y: 1.3,
      z: 16.0,
      shotType: 'rasante',
      aimX: 0,
      aimY: 0,
      effectActive: false,
      isServe: false,
      ruleSet: 'olimpico',
      ballType,
      swingSide: 'forehand',
      quality: 'perfecto',
      shotPower: 0.85,
    });
    return speedToKmh(shot.vx, shot.vy, shot.vz);
  };
  const vOlimp = speedFor('olimpica');
  const vBico = speedFor('bicolor');
  const vPreo = speedFor('preolimpica');
  assert.ok(
    vOlimp > vBico && vBico > vPreo,
    `Velocidades esperadas Olímpica (${vOlimp}) > Bicolor (${vBico}) > Preolímpica (${vPreo})`,
  );

  // Efecto lateral / Magnus + frontis: Bicolor desvía más que Olímpica y Preolímpica
  const lateralShiftWithEffect = (ballType: 'olimpica' | 'preolimpica' | 'bicolor') => {
    const shot = computeShotVelocity({
      x: 5.0,
      y: 1.3,
      z: 15.0,
      shotType: 'rasante',
      aimX: -0.35,
      aimY: 0,
      effectActive: true,
      isServe: false,
      ruleSet: 'olimpico',
      ballType,
      swingSide: 'backhand',
      quality: 'bueno',
      shotPower: 0.7,
    });
    const ball = createInitialBall(5.0, 1.3, 15.0);
    ball.vx = shot.vx;
    ball.vy = shot.vy;
    ball.vz = shot.vz;
    ball.spinX = shot.spinX;
    ball.spinY = shot.spinY;
    ball.spinZ = shot.spinZ;
    ball.isServeBall = false;
    for (let i = 0; i < 120; i++) {
      stepBallPhysics(ball, FIXED_DT, 'olimpico', ballType);
      if (ball.bouncesAfterFrontis >= 1) break;
    }
    return Math.abs(shot.spinX);
  };
  assert.ok(
    lateralShiftWithEffect('bicolor') > lateralShiftWithEffect('olimpica') &&
      lateralShiftWithEffect('olimpica') > lateralShiftWithEffect('preolimpica'),
    'Bicolor debe generar mayor spin que Olímpica y Preolímpica',
  );

  // Bote en piso: Olímpica bota más alto que Bicolor y Preolímpica desde la misma caída
  const bounceHeight = (ballType: 'olimpica' | 'preolimpica' | 'bicolor') => {
    const bp = getBallPhysics(ballType);
    const ball = createInitialBall(5.0, 2.0, 15.0);
    ball.hitFrontis = true;
    ball.isServeBall = false;
    ball.vy = -8.0;
    ball.vz = 6.0;
    let peakAfterBounce = 0;
    for (let i = 0; i < 90; i++) {
      stepBallPhysics(ball, FIXED_DT, 'olimpico', ballType);
      if (ball.bouncesAfterFrontis === 1 && ball.y - bp.radius > peakAfterBounce) {
        peakAfterBounce = ball.y - bp.radius;
      }
    }
    return peakAfterBounce;
  };
  const hOlimp = bounceHeight('olimpica');
  const hBico = bounceHeight('bicolor');
  const hPreo = bounceHeight('preolimpica');
  assert.ok(
    hOlimp > hBico && hOlimp > hPreo,
    `Bote Olímpica (${hOlimp.toFixed(2)}m) debe superar a Bicolor (${hBico.toFixed(2)}m) y Preolímpica (${hPreo.toFixed(2)}m)`,
  );
});

test('Saques calibrados y rallies con bots funcionan correctamente con las 3 pelotas', () => {
  for (const ballType of BALL_IDS) {
    const shot = computeShotVelocity({
      x: 3.8,
      y: 1.0,
      z: CUADRO_5_Z + 0.55,
      shotType: 'rasante',
      aimX: 0,
      aimY: 0,
      effectActive: false,
      isServe: true,
      ruleSet: 'olimpico',
      ballType,
    });
    const ball = createInitialBall(3.8, 1.0, CUADRO_5_Z + 0.55);
    ball.vx = shot.vx;
    ball.vy = shot.vy;
    ball.vz = shot.vz;
    ball.spinX = shot.spinX;
    ball.spinY = shot.spinY;
    ball.spinZ = shot.spinZ;
    ball.isServeBall = true;

    let validBounce = false;
    for (let i = 0; i < 280; i++) {
      const res = stepBallPhysics(ball, FIXED_DT, 'olimpico', ballType);
      assert.equal(res.fault, null, `Saque neutro (${ballType}) no debe hacer falta: ${res.fault}`);
      assert.equal(res.pasa, false, `Saque neutro (${ballType}) no debe ser pasa (z=${ball.z})`);
      if (ball.bouncesAfterFrontis === 1) {
        validBounce = true;
        assert.ok(
          ball.z >= CUADRO_3_Z && ball.z <= CUADRO_5_Z,
          `Saque (${ballType}) botó fuera de C3–C5: z=${ball.z.toFixed(2)}`,
        );
        break;
      }
    }
    assert.ok(validBounce, `Saque (${ballType}) debe dar un primer bote válido`);

    // Simular rally 1v1 con bots
    const engine = new FrontenisMatchEngine(
      { mode: '1v1', ruleSet: 'olimpico', ballType, format: 'quick7', botDifficulty: 'medio' },
      [
        { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: true },
        { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
      ],
    );
    let maxRally = 0;
    for (let i = 0; i < 60 * 12; i++) {
      engine.step(FIXED_DT);
      assert.ok(Number.isFinite(engine.state.ball.x) && Number.isFinite(engine.state.ball.y));
      if (engine.state.rallyCount > maxRally) maxRally = engine.state.rallyCount;
    }
    assert.ok(maxRally >= 2, `Bots con pelota ${ballType} deberían lograr rally >= 2 (fue ${maxRally})`);
  }
});

test('Sistema de 4 rangos de Rookie a Maestro cubre umbrales correctamente', () => {
  assert.equal(RANK_TIERS.length, 4);
  assert.equal(RANK_TIERS[0].name, 'Rookie');
  assert.equal(RANK_TIERS[3].name, 'Maestro');

  assert.equal(getRankForPoints(0).id, 'rookie');
  assert.equal(getRankForPoints(999).id, 'rookie');
  assert.equal(getRankForPoints(1000).id, 'competidor');
  assert.equal(getRankForPoints(2499).id, 'competidor');
  assert.equal(getRankForPoints(2500).id, 'veterano');
  assert.equal(getRankForPoints(4999).id, 'veterano');
  assert.equal(getRankForPoints(5000).id, 'maestro');
  assert.equal(getRankForPoints(12000).id, 'maestro');

  const prog = getRankProgress(500);
  assert.equal(prog.current.id, 'rookie');
  assert.equal(prog.next?.id, 'competidor');
  assert.equal(prog.pointsToNext, 500);
  assert.equal(prog.progressPct, 50);

  const maxProg = getRankProgress(6200);
  assert.equal(maxProg.current.id, 'maestro');
  assert.equal(maxProg.next, null);
  assert.equal(maxProg.progressPct, 100);
});

test('Cálculo de puntos de partida y detección de ascenso de rango', () => {
  const stats = createEmptyPlayerMatchStats('u1', 'A');
  stats.shotsTotal = 18;
  stats.shotsGood = 14;
  stats.shotsPerfect = 4;
  stats.shotsSmash = 2;
  stats.winners = 6;
  stats.unforcedErrors = 2;
  stats.maxSpeedKmh = 138;

  const breakdown = calculateMatchPoints({
    won: true,
    isOnline: true,
    playTier: 'competitive',
    format: 'set15',
    setsWon: 1,
    currentPoints: 920,
    stats,
  });
  assert.ok(breakdown.totalDelta > 150, `Victoria destacada online competitiva debería dar >150 pts (fue ${breakdown.totalDelta})`);

  const update = buildRankingUpdate('u1', 920, breakdown);
  assert.equal(update.previousRank, 'rookie');
  assert.equal(update.newRank, 'competidor');
  assert.equal(update.promoted, true);
  assert.equal(update.demoted, false);

  const casualBreakdown = calculateMatchPoints({
    won: true,
    isOnline: true,
    playTier: 'casual',
    format: 'set15',
    setsWon: 1,
    currentPoints: 920,
    stats,
  });
  assert.equal(casualBreakdown.totalDelta, 0, 'Online casual no debe otorgar puntos de ELO');

  const unspecifiedTierBreakdown = calculateMatchPoints({
    won: true,
    isOnline: true,
    format: 'set15',
    setsWon: 1,
    currentPoints: 920,
    stats,
  });
  assert.equal(unspecifiedTierBreakdown.totalDelta, 0, 'Online sin playTier competitivo no debe otorgar puntos de ELO');

  const soloBreakdown = calculateMatchPoints({
    won: true,
    isOnline: false,
    playTier: 'competitive',
    format: 'set15',
    botDifficulty: 'medio',
    setsWon: 1,
    currentPoints: 0,
    stats,
  });
  assert.equal(soloBreakdown.totalDelta, 0, 'VS COM no debe otorgar puntos de ELO');
});

test('FrontenisMatchEngine registra estadísticas por jugador durante el partido', () => {
  const engine = createTestEngine({ mode: '1v1', ruleSet: 'olimpico', format: 'quick7' });
  for (let i = 0; i < 60 * 10; i++) {
    engine.step(FIXED_DT);
  }
  const stats = engine.getPlayerMatchStats();
  const totalShots = Object.values(stats).reduce((acc, s) => acc + s.shotsTotal, 0);
  const maxSpeed = Math.max(...Object.values(stats).map((s) => s.maxSpeedKmh));
  assert.ok(totalShots >= 2, `Debería registrar al menos 2 tiros en 10s (fue ${totalShots})`);
  assert.ok(maxSpeed > 20, `Debería registrar velocidad máxima > 20 km/h (fue ${maxSpeed})`);
});

test('Modo Casual vs Competitivo: personajes y raquetas solo cosméticos en Competitivo', () => {
  assert.equal(resolvePlayTier(undefined), 'casual');
  assert.equal(resolvePlayTier('casual'), 'casual');
  assert.equal(resolvePlayTier('competitive'), 'competitive');

  // Casual conserva modificadores reales de personaje + raqueta
  const casualAlba = getEffectiveModifiers('alba', 'canon', 'casual');
  const rawAlba = getCombinedModifiers('alba', 'canon');
  assert.deepEqual(casualAlba, rawAlba);
  assert.ok(casualAlba.powerMult > 1.1);

  // Competitivo neutraliza todos los modificadores a 1.0x sin topes activos
  const compAlba = getEffectiveModifiers('alba', 'canon', 'competitive');
  const compKai = getEffectiveModifiers('kai', 'pluma', 'competitive');
  assert.deepEqual(compAlba, NEUTRAL_MODIFIERS);
  assert.deepEqual(compKai, NEUTRAL_MODIFIERS);
  assert.equal(compAlba.speedMult, 1);
  assert.equal(compAlba.accelMult, 1);
  assert.equal(compAlba.powerMult, 1);
  assert.equal(compAlba.staminaDrainMult, 1);
  assert.equal(compAlba.staminaRegenMult, 1);
  assert.equal(compAlba.spinMult, 1);
  assert.deepEqual(compAlba.cappedStats, {
    speed: false,
    power: false,
    stamina: false,
    control: false,
  });

  // En el motor, dos jugadores con combos opuestos tienen exactamente la misma velocidad de movimiento y golpe en Competitivo
  const makeCompEngine = (characterId: 'alba' | 'kai', racketId: 'canon' | 'pluma') =>
    new FrontenisMatchEngine(
      {
        mode: '1v1',
        playTier: 'competitive',
        ruleSet: 'olimpico',
        format: 'quick7',
        botDifficulty: 'medio',
      },
      [
        {
          profile: { id: 'p1', nickname: 'A', avatarId: 0, kitColor: 'dark', characterId, racketId },
          team: 'A',
          role: 'solo',
          isBot: false,
        },
        {
          profile: { id: 'p2', nickname: 'B', avatarId: 1, kitColor: 'white', characterId: 'pelotari', racketId: 'clasica' },
          team: 'B',
          role: 'solo',
          isBot: true,
        },
      ],
    );

  const engAlba = makeCompEngine('alba', 'canon');
  const engKai = makeCompEngine('kai', 'pluma');
  assert.equal(engAlba.state.config.playTier, 'competitive');
  assert.equal(engKai.state.config.playTier, 'competitive');

  for (let i = 0; i < 30; i++) {
    const move = { moveX: 1, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null, sprintHeld: true };
    engAlba.setPlayerInput('p1', move);
    engKai.setPlayerInput('p1', move);
    engAlba.step(FIXED_DT);
    engKai.step(FIXED_DT);
  }
  const pAlba = engAlba.state.players.find((p) => p.id === 'p1')!;
  const pKai = engKai.state.players.find((p) => p.id === 'p1')!;
  assert.equal(pAlba.x, pKai.x, 'En Competitivo ambos combos deben recorrer la misma distancia');
  assert.equal(pAlba.stamina, pKai.stamina, 'En Competitivo ambos combos deben consumir la misma estamina');

  engAlba.executeShot(pAlba, 'rasante', true, 'forehand', 0.8);
  engKai.executeShot(pKai, 'rasante', true, 'forehand', 0.8);
  assert.equal(
    engAlba.state.ball.speedKmh,
    engKai.state.ball.speedKmh,
    'En Competitivo ambos combos deben imprimir la misma velocidad de pelota',
  );
});

test('getPerformanceScore ordena de mejor desempeño a peor desempeño', () => {
  const best = getPerformanceScore({
    matchesPlayed: 10,
    wins: 9,
    shotsTotal: 100,
    shotsGood: 88,
    shotsPerfect: 30,
    shotsSmash: 15,
    winners: 42,
    unforcedErrors: 6,
    jumpSmashes: 12,
    diveSaves: 8,
  });
  const mid = getPerformanceScore({
    matchesPlayed: 10,
    wins: 5,
    shotsTotal: 100,
    shotsGood: 60,
    shotsPerfect: 12,
    shotsSmash: 4,
    winners: 20,
    unforcedErrors: 20,
    jumpSmashes: 3,
    diveSaves: 2,
  });
  const worst = getPerformanceScore({
    matchesPlayed: 10,
    wins: 1,
    shotsTotal: 100,
    shotsGood: 30,
    shotsPerfect: 2,
    shotsSmash: 0,
    winners: 5,
    unforcedErrors: 35,
    jumpSmashes: 0,
    diveSaves: 0,
  });
  assert.ok(best > mid && mid > worst, `Esperado best(${best}) > mid(${mid}) > worst(${worst})`);
  assert.ok(best <= 100 && worst >= 0, 'El índice de desempeño debe permanecer entre 0 y 100');
});

test('Efecto lateral (spinX y dir) sigue el lado del golpe: derecha (+) y revés (-)', () => {
  for (const aimX of [-0.6, 0, 0.6]) {
    for (const shotType of ['rasante', 'alta'] as const) {
      const fh = computeShotVelocity({
        x: 5.0,
        y: 1.3,
        z: 15.0,
        shotType,
        aimX,
        aimY: 0,
        effectActive: true,
        isServe: false,
        ruleSet: 'olimpico',
        swingSide: 'forehand',
        quality: 'bueno',
        shotPower: 0.7,
      });
      const bh = computeShotVelocity({
        x: 5.0,
        y: 1.3,
        z: 15.0,
        shotType,
        aimX,
        aimY: 0,
        effectActive: true,
        isServe: false,
        ruleSet: 'olimpico',
        swingSide: 'backhand',
        quality: 'bueno',
        shotPower: 0.7,
      });
      assert.ok(fh.spinX > 0, `Derecha (${shotType}, aimX=${aimX}) debe dar spinX positivo, dio ${fh.spinX}`);
      assert.ok(bh.spinX < 0, `Revés (${shotType}, aimX=${aimX}) debe dar spinX negativo, dio ${bh.spinX}`);
      assert.equal(fh.dir, 'down-right');
      assert.equal(bh.dir, 'down-left');
      assert.ok(
        Math.abs(Math.abs(fh.spinX) - Math.abs(bh.spinX)) < 1e-6,
        `Efecto debe ser simétrico en magnitud: fh=${fh.spinX}, bh=${bh.spinX}`,
      );
    }

    const fhServe = computeShotVelocity({
      x: 5.0,
      y: 1.2,
      z: 14.0,
      shotType: 'rasante',
      aimX,
      aimY: 0,
      effectActive: true,
      isServe: true,
      ruleSet: 'olimpico',
      swingSide: 'forehand',
      shotPower: 0.7,
    });
    const bhServe = computeShotVelocity({
      x: 5.0,
      y: 1.2,
      z: 14.0,
      shotType: 'rasante',
      aimX,
      aimY: 0,
      effectActive: true,
      isServe: true,
      ruleSet: 'olimpico',
      swingSide: 'backhand',
      shotPower: 0.7,
    });
    assert.ok(fhServe.spinX > 0, `Saque Derecha (aimX=${aimX}) debe dar spinX positivo`);
    assert.ok(bhServe.spinX < 0, `Saque Revés (aimX=${aimX}) debe dar spinX negativo`);
    assert.equal(fhServe.dir, 'down-right');
    assert.equal(bhServe.dir, 'down-left');
  }
});

test('Magnus 3D real: topspin cae más bajo en vuelo y cortada flota más alta que plana', () => {
  const flyToFrontis = (spinY: number) => {
    const ball = createInitialBall(5.0, 1.5, 18.0);
    ball.vx = 0;
    ball.vy = 2.6;
    ball.vz = -42.0;
    ball.spinY = spinY;
    ball.isServeBall = false;
    for (let i = 0; i < 180; i++) {
      const res = stepBallPhysics(ball, FIXED_DT, 'olimpico', 'olimpica');
      if (ball.hitFrontis || res.fault) break;
    }
    return ball.y;
  };
  const yFlat = flyToFrontis(0);
  const yTopspin = flyToFrontis(220);
  const ySlice = flyToFrontis(-260);
  assert.ok(yTopspin < yFlat, `Topspin (${yTopspin.toFixed(2)}m) debe llegar más bajo que plana (${yFlat.toFixed(2)}m)`);
  assert.ok(ySlice > yFlat, `Cortada (${ySlice.toFixed(2)}m) debe flotar más alta que plana (${yFlat.toFixed(2)}m)`);
});

test('Rebote Rod Cross en frontis de concreto: acoplamiento giro-velocidad y COR dependiente de velocidad', () => {
  const hitFrontis = (vz: number, vy: number, spinY: number) => {
    const bp = getBallPhysics('olimpica');
    const ball = createInitialBall(5.0, 2.5, bp.radius + 0.05);
    ball.vx = 0;
    ball.vy = vy;
    ball.vz = vz;
    ball.spinY = spinY;
    ball.isServeBall = false;
    for (let i = 0; i < 6 && !ball.hitFrontis; i++) {
      stepBallPhysics(ball, FIXED_DT, 'olimpico', 'olimpica');
    }
    return { vz: ball.vz, vy: ball.vy, spinY: ball.spinY };
  };

  const flat = hitFrontis(-40, 2.5, 0);
  const topspin = hitFrontis(-40, 2.5, 220);
  const slice = hitFrontis(-40, 2.5, -320);
  assert.ok(topspin.vy > flat.vy, `Topspin (${topspin.vy.toFixed(2)}) debe salir más alto que plana (${flat.vy.toFixed(2)})`);
  assert.ok(slice.vy < flat.vy, `Cortada (${slice.vy.toFixed(2)}) debe caer más picada que plana (${flat.vy.toFixed(2)})`);
  assert.ok(Math.abs(flat.spinY) > 10, `Una bola plana subiendo debe adquirir giro natural en el frontis (spinY=${flat.spinY.toFixed(1)})`);

  // COR dependiente de velocidad: impacto rápido pierde proporcionalmente más energía que impacto lento
  const slow = hitFrontis(-8, 0, 0);
  const fast = hitFrontis(-50, 0, 0);
  const eSlow = slow.vz / 8;
  const eFast = fast.vz / 50;
  assert.ok(eFast < eSlow, `COR a 50 m/s (${eFast.toFixed(3)}) debe ser menor que a 8 m/s (${eSlow.toFixed(3)})`);
});

test('Rebote Rod Cross en pavimento: topspin acelera, spinZ desvía lateralmente y globo conserva buen bote', () => {
  const bp = getBallPhysics('olimpica');
  const bounceFloor = (spinY: number, spinZ = 0, vz = 14, vy = -10) => {
    const ball = createInitialBall(5.0, bp.radius + 0.08, 16.0);
    ball.hitFrontis = true;
    ball.isServeBall = false;
    ball.vx = 0;
    ball.vy = vy;
    ball.vz = vz;
    ball.spinY = spinY;
    ball.spinZ = spinZ;
    stepBallPhysics(ball, FIXED_DT, 'olimpico', 'olimpica');
    return { vx: ball.vx, vy: ball.vy, vz: ball.vz };
  };

  // Viniendo hacia el jugador (+Z), topspin real hacia adelante es ω_x > 0 => spinY < 0
  const forwardTopspin = bounceFloor(-240);
  const forwardBackspin = bounceFloor(240);
  assert.ok(
    forwardTopspin.vz > forwardBackspin.vz,
    `Topspin hacia adelante (vz=${forwardTopspin.vz.toFixed(2)}) debe acelerar más que backspin (vz=${forwardBackspin.vz.toFixed(2)})`,
  );

  // Alabeo/roll (spinZ) desvía lateralmente en pavimento horizontal
  const rollPos = bounceFloor(0, 240);
  const rollNeg = bounceFloor(0, -240);
  assert.ok(rollPos.vx < -1.0, `spinZ positivo debe desviar a la izquierda (vx=${rollPos.vx.toFixed(2)})`);
  assert.ok(rollNeg.vx > 1.0, `spinZ negativo debe desviar a la derecha (vx=${rollNeg.vx.toFixed(2)})`);

  // Globo defensivo (alta, sin efecto) no debe sufrir recorte artificial de 40% en el bote
  const lobShot = computeShotVelocity({
    x: 5.0,
    y: 1.3,
    z: 18.0,
    shotType: 'alta',
    aimX: 0,
    aimY: 0.4,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.65,
  });
  assert.ok(lobShot.spinY >= 0, `Globo sin efecto no debe nacer con backspin artificial (spinY=${lobShot.spinY.toFixed(1)})`);
  const neutralBounce = bounceFloor(0, 0, 12, -9);
  const lobBounce = bounceFloor(lobShot.spinY, 0, 12, -9);
  assert.ok(
    lobBounce.vy > neutralBounce.vy * 0.9,
    `Globo debe botar vivo (${lobBounce.vy.toFixed(2)} vs neutro ${neutralBounce.vy.toFixed(2)})`,
  );
});

test('Pared izquierda de concreto (dos paredes): el giro lateral spinX modifica la velocidad de salida en Z', () => {
  const hitLeftWall = (spinX: number) => {
    const ball = createInitialBall(0.18, 2.0, 10.0);
    ball.vx = -16.0;
    ball.vy = 1.2;
    ball.vz = -28.0;
    ball.spinX = spinX;
    ball.isServeBall = false;
    stepBallPhysics(ball, FIXED_DT, 'olimpico', 'olimpica');
    return ball.vz;
  };
  const vzPos = hitLeftWall(220);
  const vzNeg = hitLeftWall(-220);
  assert.ok(
    Math.abs(vzPos - vzNeg) > 1.5,
    `El giro lateral debe alterar notablemente la salida de la pared izquierda (vzPos=${vzPos.toFixed(2)}, vzNeg=${vzNeg.toFixed(2)})`,
  );
});

test('Votación de escenario: elige 2 canchas distintas excluyendo la actual y resuelve votos/empate/aleatorio', async () => {
  const {
    COURT_THEME_IDS,
    pickRandomCourtVoteOptions,
    resolveCourtVoteWinner,
  } = await import('../types.js');

  for (const current of COURT_THEME_IDS) {
    const [a, b] = pickRandomCourtVoteOptions(current);
    assert.ok(COURT_THEME_IDS.includes(a), `Opción A válida: ${a}`);
    assert.ok(COURT_THEME_IDS.includes(b), `Opción B válida: ${b}`);
    assert.notEqual(a, b, 'Las 2 opciones deben ser distintas');
    assert.notEqual(a, current, 'Opción A no debe repetir la cancha actual');
    assert.notEqual(b, current, 'Opción B no debe repetir la cancha actual');
  }

  // Ganador claro
  const clear = resolveCourtVoteWinner(
    {
      options: ['pelotari', 'kai'],
      votes: { p1: 'kai', p2: 'kai', p3: 'pelotari' },
      resolvedTheme: null,
      resolvedByRandom: false,
    },
    'clasica',
  );
  assert.equal(clear.theme, 'kai');
  assert.equal(clear.byRandom, false);
  assert.equal(clear.hadVotes, true);

  // Voto aleatorio
  const rnd = resolveCourtVoteWinner(
    {
      options: ['pelotari', 'kai'],
      votes: { p1: 'random', p2: 'random', p3: 'pelotari' },
      resolvedTheme: null,
      resolvedByRandom: false,
    },
    'clasica',
    () => 0.4,
  );
  assert.ok(COURT_THEME_IDS.includes(rnd.theme));
  assert.equal(rnd.byRandom, true);
  assert.equal(rnd.hadVotes, true);

  // Sin votos mantiene fallback
  const empty = resolveCourtVoteWinner(
    {
      options: ['alba', 'bruno'],
      votes: {},
      resolvedTheme: null,
      resolvedByRandom: false,
    },
    'pelotari',
  );
  assert.equal(empty.theme, 'pelotari');
  assert.equal(empty.hadVotes, false);

  // Engine normaliza courtTheme en su snapshot inicial
  const eng = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  assert.equal(eng.state.config.courtTheme, 'clasica');
  assert.equal(eng.getNetworkSnapshot().config.courtTheme, 'clasica');
  assert.equal(eng.state.config.lightingPreset, undefined);
});

test('Momento del día online: normalización, selección aleatoria y propagación en snapshot', async () => {
  const {
    LIGHTING_PRESETS,
    pickRandomLightingPreset,
    resolveLightingPreset,
  } = await import('../types.js');

  assert.equal(resolveLightingPreset('morning'), 'morning');
  assert.equal(resolveLightingPreset('golden'), 'golden');
  assert.equal(resolveLightingPreset('night'), 'night');
  assert.equal(resolveLightingPreset('rain'), 'rain');
  assert.equal(resolveLightingPreset('snow'), 'snow');
  assert.equal(resolveLightingPreset('invalid'), 'golden');
  assert.equal(resolveLightingPreset(undefined), 'golden');

  assert.equal(pickRandomLightingPreset(() => 0.0), 'morning');
  assert.equal(pickRandomLightingPreset(() => 0.25), 'golden');
  assert.equal(pickRandomLightingPreset(() => 0.5), 'night');
  assert.equal(pickRandomLightingPreset(() => 0.7), 'rain');
  assert.equal(pickRandomLightingPreset(() => 0.99), 'snow');

  for (const preset of LIGHTING_PRESETS) {
    const eng = new FrontenisMatchEngine(
      { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio', lightingPreset: preset },
      [
        { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
        { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
      ],
    );
    assert.equal(eng.state.config.lightingPreset, preset);
    assert.equal(eng.getNetworkSnapshot().config.lightingPreset, preset);
  }
});

test('replaceParticipant reemplaza COM en vivo conservando equipo/posición y limpiando estado de carga', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', playTier: 'casual', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'bot-1', nickname: 'COM Alba', avatarId: 1, kitColor: 'white', characterId: 'alba', racketId: 'canon' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  const bot = engine.state.players[1];
  bot.x = 6.4;
  bot.z = 19.2;
  bot.chargeActive = true;
  bot.chargeLevel = 0.72;
  bot.serveCharging = true;
  bot.wrongSideTimer = 0.4;
  engine.state.serverPlayerId = 'bot-1';
  engine.state.ball.lastHitterId = 'bot-1';

  const replaced = engine.replaceParticipant('bot-1', {
    id: 'p2',
    nickname: 'Carlos',
    avatarId: 2,
    kitColor: 'emerald',
    characterId: 'kai',
    racketId: 'bisturi',
  });
  assert.equal(replaced, true);

  const p2 = engine.state.players[1];
  assert.equal(p2.id, 'p2');
  assert.equal(p2.nickname, 'Carlos');
  assert.equal(p2.isBot, false);
  assert.equal(p2.inactive ?? false, false);
  assert.equal(p2.team, 'B');
  assert.equal(p2.role, 'solo');
  assert.equal(p2.x, 6.4);
  assert.equal(p2.z, 19.2);
  assert.equal(p2.characterId, 'kai');
  assert.equal(p2.racketId, 'bisturi');
  assert.equal(p2.chargeActive, false);
  assert.equal(p2.chargeLevel, 0);
  assert.equal(p2.serveCharging, false);
  assert.equal(p2.wrongSideTimer, 0);
  assert.equal(engine.state.serverPlayerId, 'p2');
  assert.equal(engine.state.ball.lastHitterId, 'p2');

  const stats = engine.getPlayerMatchStats();
  assert.ok(stats['p2'], 'Debe crear estadísticas nuevas para el jugador entrante');
  assert.equal(stats['bot-1'], undefined, 'El bot saliente no debe seguir activo en estadísticas');
  assert.equal(stats['left:bot-1'], undefined, 'getPlayerMatchStats omite claves archivadas left:*');
});

test('Cámara libre (aimWall: free): respeta la dirección exacta sin redirigir al frontis', () => {
  // 1) Tiro hacia la contracancha derecha (+X)
  const rightShot = computeShotVelocity({
    x: 5.0,
    y: 1.3,
    z: 18.0,
    shotType: 'rasante',
    aimX: 1,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 1,
    aimDirY: 0.05,
    aimDirZ: 0,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.7,
  });
  assert.ok(rightShot.vx > 20, `Debe salir hacia la derecha (+X), vx=${rightShot.vx.toFixed(2)}`);
  assert.ok(Math.abs(rightShot.vz) < 1e-3, `No debe redirigirse al frontis, vz=${rightShot.vz.toFixed(3)}`);

  const rightBall = createInitialBall(5.0, 1.3, 18.0);
  rightBall.vx = rightShot.vx;
  rightBall.vy = rightShot.vy;
  rightBall.vz = rightShot.vz;
  rightBall.isServeBall = false;
  let rightFault: string | null = null;
  for (let i = 0; i < 120; i++) {
    const res = stepBallPhysics(rightBall, FIXED_DT, 'olimpico', 'olimpica');
    if (res.fault) {
      rightFault = res.fault;
      break;
    }
  }
  assert.equal(rightFault, 'fuera_contracancha');

  // 2) Tiro hacia atrás (rebote trasero, +Z) debe rebotar con sonido wall_back y marcar no_llego
  const backShot = computeShotVelocity({
    x: 5.0,
    y: 1.5,
    z: 22.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: 0.05,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.12,
    aimDirZ: 1,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.75,
  });
  assert.ok(backShot.vz > 20, `Debe ir hacia el rebote (+Z), vz=${backShot.vz.toFixed(2)}`);
  const backBall = createInitialBall(5.0, 1.5, 22.0);
  backBall.vx = backShot.vx;
  backBall.vy = backShot.vy;
  backBall.vz = backShot.vz;
  backBall.isServeBall = false;
  let backFault: string | null = null;
  let sawBackWallEvent = false;
  for (let i = 0; i < 180; i++) {
    const res = stepBallPhysics(backBall, FIXED_DT, 'olimpico', 'olimpica');
    if (res.events.some((e) => e.kind === 'wall_back')) sawBackWallEvent = true;
    if (res.fault) {
      backFault = res.fault;
      break;
    }
  }
  assert.equal(backFault, 'no_llego');
  assert.equal(sawBackWallEvent, true, 'Debe emitir sonido wall_back al impactar el rebote');

  // 3) Tiro hacia el piso (-Y) y hacia el cielo (+Y)
  const floorShot = computeShotVelocity({
    x: 5.0,
    y: 1.4,
    z: 18.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: -1,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: -0.9,
    aimDirZ: -0.4,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.7,
  });
  assert.ok(floorShot.vy < -15, `Debe picar directo al suelo, vy=${floorShot.vy.toFixed(2)}`);

  const skyShot = computeShotVelocity({
    x: 5.0,
    y: 1.4,
    z: 18.0,
    shotType: 'rasante',
    aimX: 0,
    aimY: 1,
    aimWall: 'free',
    aimDirX: 0,
    aimDirY: 0.95,
    aimDirZ: -0.3,
    effectActive: false,
    isServe: false,
    ruleSet: 'olimpico',
    swingSide: 'forehand',
    quality: 'bueno',
    shotPower: 0.7,
  });
  assert.ok(skyShot.vy > 20, `Debe subir directo al cielo, vy=${skyShot.vy.toFixed(2)}`);

  // 4) Saque en cámara libre también respeta la dirección libre en el motor y snapshot
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'p1', nickname: 'Ana', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
      { profile: { id: 'p2', nickname: 'Luis', avatarId: 1, kitColor: 'white' }, team: 'B', role: 'solo', isBot: true },
    ],
  );
  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    aimX: 0.9,
    aimY: 0,
    aimWall: 'free',
    aimDirX: 0.98,
    aimDirY: 0.05,
    aimDirZ: 0.15,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
    shotPower: 0.68,
  });
  engine.step(FIXED_DT);
  const netPlayer = engine.getNetworkSnapshot().players.find((p) => p.id === 'p1');
  assert.equal(netPlayer?.aimWall, 'free');
  assert.ok((netPlayer?.aimDirX ?? 0) > 0.9);
  assert.ok(engine.state.ball.vx > 15, `El saque libre no debe redirigirse al frontis, vx=${engine.state.ball.vx.toFixed(2)}`);
  assert.ok(engine.state.ball.vz > 0, `El saque libre debe conservar componente +Z, vz=${engine.state.ball.vz.toFixed(2)}`);
});

test('Asistencia de posicionamiento: jugador inmóvil se acerca suavemente y escala por distancia', () => {
  const engine = createTestEngine({ ruleSet: 'olimpico' });
  const state = engine.state;
  const p1 = state.players.find((p) => p.id === 'p1')!;
  state.phase = 'rally';
  state.activeTeam = 'A';
  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 0;
  state.ball.x = 6.8;
  state.ball.y = 2.0;
  state.ball.z = 12.0;
  state.ball.vz = 14.0;
  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    effectHeld: false,
    shotRequest: null as null,
  };

  // Lejos del bote: empuja con fuerza suave (menor que COM fácil 0.72)
  p1.x = 2.0;
  p1.z = 22.0;
  const farRes = computePositioningAssist({
    state,
    player: p1,
    input: idle,
    predictedBounce: { x: 6.8, z: 18.0, time: 0.7, valid: true, kind: 'normal' },
    enabled: true,
    isCompetitive: false,
  });
  const farMag = Math.hypot(farRes.moveX, farRes.moveZ);
  assert.equal(farRes.active, true);
  assert.equal(farRes.phase, 'first_bounce');
  assert.ok(farRes.moveX > 0.3, `Debe mover hacia +X (moveX=${farRes.moveX})`);
  assert.ok(farMag > 0.65 && farMag <= 0.85, `Velocidad asistida esperada <= 0.85, got ${farMag}`);

  // Cerca del bote (pero fuera de deadzone): empuje proporcionalmente menor
  p1.x = 5.4;
  p1.z = 19.0;
  const nearRes = computePositioningAssist({
    state,
    player: p1,
    input: idle,
    predictedBounce: { x: 6.8, z: 18.0, time: 0.7, valid: true, kind: 'normal' },
    enabled: true,
    isCompetitive: false,
  });
  const nearMag = Math.hypot(nearRes.moveX, nearRes.moveZ);
  assert.ok(nearMag < farMag, `Cerca (${nearMag.toFixed(3)}) debe asistir menos que lejos (${farMag.toFixed(3)})`);

  // Ya en la zona (deadzone): asistencia apagada
  p1.x = 6.8;
  p1.z = 19.1;
  const atZoneRes = computePositioningAssist({
    state,
    player: p1,
    input: idle,
    predictedBounce: { x: 6.8, z: 18.0, time: 0.7, valid: true, kind: 'normal' },
    enabled: true,
    isCompetitive: false,
  });
  assert.equal(atZoneRes.active, false);
  assert.equal(atZoneRes.moveX, 0);
  assert.equal(atZoneRes.moveZ, 0);
});

test('Asistencia de posicionamiento: se desactiva en Competitivo, off, serve_ready, salto, plancha, carga y turno rival', () => {
  const engine = createTestEngine({ ruleSet: 'olimpico' });
  const state = engine.state;
  const p1 = state.players.find((p) => p.id === 'p1')!;
  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimY: 0,
    effectHeld: false,
    shotRequest: null as null,
  };
  const pred = { x: 7.5, z: 18.0, time: 0.65, valid: true, kind: 'normal' as const };
  p1.x = 2.0;
  p1.z = 22.0;
  state.phase = 'rally';
  state.activeTeam = 'A';
  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 0;

  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: false }).active,
    false,
  );
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true, isCompetitive: true }).active,
    false,
  );
  state.activeTeam = 'B';
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true }).active,
    false,
  );
  state.activeTeam = 'A';
  state.phase = 'serve_ready';
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true }).active,
    false,
  );
  state.phase = 'rally';
  p1.isJumping = true;
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true }).active,
    false,
  );
  p1.isJumping = false;
  p1.isDiving = true;
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true }).active,
    false,
  );
  p1.isDiving = false;
  p1.chargeActive = true;
  assert.equal(
    computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true }).active,
    false,
  );
});

test('Asistencia de posicionamiento: no pelea contra input opuesto y conserva magnitud manual', () => {
  const engine = createTestEngine({ ruleSet: 'olimpico' });
  const state = engine.state;
  const p1 = state.players.find((p) => p.id === 'p1')!;
  state.phase = 'rally';
  state.activeTeam = 'A';
  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 0;
  state.ball.x = 8.0;
  state.ball.y = 2.0;
  state.ball.z = 12.0;
  state.ball.vz = 14.0;
  p1.x = 1.0;
  p1.z = 19.0;
  const pred = { x: 8.0, z: 18.0, time: 0.7, valid: true, kind: 'normal' as const };

  // Fuera de la circunferencia de retención, empujar fuerte en contra (-X): debe respetarse intacto
  const opp = computePositioningAssist({
    state,
    player: p1,
    input: { moveX: -1, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null },
    predictedBounce: pred,
    enabled: true,
  });
  assert.equal(opp.active, false);
  assert.equal(opp.moveX, -1);
  assert.equal(opp.moveZ, 0);

  // Dentro de la circunferencia de retención (HIT_ZONE_OUTER_R), frena la salida radial
  p1.x = 2.0;
  const retained = computePositioningAssist({
    state,
    player: p1,
    input: { moveX: -1, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null },
    predictedBounce: pred,
    enabled: true,
  });
  assert.equal(retained.active, true);
  assert.ok(retained.moveX > -1, `La retención debe frenar la salida radial (moveX=${retained.moveX})`);

  // Empujar en dirección parecida: guía ángulo sin alterar magnitud
  const aligned = computePositioningAssist({
    state,
    player: p1,
    input: { moveX: 0.7, moveZ: -0.7, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null },
    predictedBounce: pred,
    enabled: true,
  });
  assert.equal(aligned.active, true);
  const inMag = Math.hypot(0.7, -0.7);
  const outMag = Math.hypot(aligned.moveX, aligned.moveZ);
  assert.ok(Math.abs(outMag - inMag) < 0.01, `Debe preservar magnitud manual (${inMag.toFixed(3)} vs ${outMag.toFixed(3)})`);
});

test('Asistencia de posicionamiento: distingue pre-frontis vs rebote trasero (2.º bote)', () => {
  const engine = createTestEngine({ ruleSet: 'olimpico' });
  const state = engine.state;
  const p1 = state.players.find((p) => p.id === 'p1')!;
  state.phase = 'rally';
  state.activeTeam = 'A';
  p1.x = 2.5;
  p1.z = 22.0;
  const idle = { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null as null };
  const pred = { x: 7.2, z: 32.0, time: 0.9, valid: true, kind: 'normal' as const };

  // Pre-frontis: anticipación más suave que tras el frontis
  state.ball.hitFrontis = false;
  state.ball.bouncesAfterFrontis = 0;
  const preRes = computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true });

  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 0;
  const postRes = computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true });

  assert.equal(preRes.phase, 'pre_frontis');
  assert.equal(postRes.phase, 'first_bounce');
  assert.ok(
    Math.hypot(preRes.moveX, preRes.moveZ) < Math.hypot(postRes.moveX, postRes.moveZ),
    'Pre-frontis debe ser más suave que post-frontis',
  );

  // Tras 1.er bote con bola que ya rebotó de la pared trasera: adelanta ligeramente frente al 2.º bote
  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 1;
  state.ball.touchedBackWall = true;
  state.ball.vz = -10.5;
  const reboundRes = computePositioningAssist({ state, player: p1, input: idle, predictedBounce: pred, enabled: true });
  assert.equal(reboundRes.phase, 'back_wall_rebound');
  assert.equal(reboundRes.active, true);
  assert.ok(reboundRes.targetZ < pred.z, `Tras rebote trasero debe colocarse delante del 2.º bote (${reboundRes.targetZ} < ${pred.z})`);
});

test('Asistencia de posicionamiento en 2v2: respeta zona delantero vs zaguero', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '2v2', playTier: 'casual', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio' },
    [
      { profile: { id: 'a1', nickname: 'DelA', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'delantero', isBot: false },
      { profile: { id: 'a2', nickname: 'ZagA', avatarId: 1, kitColor: 'dark' }, team: 'A', role: 'zaguero', isBot: false },
      { profile: { id: 'b1', nickname: 'DelB', avatarId: 2, kitColor: 'white' }, team: 'B', role: 'delantero', isBot: true },
      { profile: { id: 'b2', nickname: 'ZagB', avatarId: 3, kitColor: 'white' }, team: 'B', role: 'zaguero', isBot: true },
    ],
  );
  const state = engine.state;
  const delA = state.players.find((p) => p.id === 'a1')!;
  const zagA = state.players.find((p) => p.id === 'a2')!;
  delA.x = 2.0;
  delA.z = 12.0;
  zagA.x = 5.5;
  zagA.z = 22.0;
  state.phase = 'rally';
  state.activeTeam = 'A';
  state.ball.hitFrontis = true;
  state.ball.bouncesAfterFrontis = 0;
  state.ball.x = 7.5;
  state.ball.z = 24.0;
  state.ball.vz = 12.0;

  const deepPred = { x: 7.5, z: 25.0, time: 0.7, valid: true, kind: 'normal' as const };
  const idle = { moveX: 0, moveZ: 0, aimX: 0, aimY: 0, effectHeld: false, shotRequest: null as null };

  const delRes = computePositioningAssist({ state, player: delA, input: idle, predictedBounce: deepPred, enabled: true });
  const zagRes = computePositioningAssist({ state, player: zagA, input: idle, predictedBounce: deepPred, enabled: true });

  assert.equal(delRes.active, false, 'Delantero no debe ser arrastrado al fondo cuando cubre el zaguero');
  assert.equal(zagRes.active, true, 'Zaguero sí debe ser asistido en pelota profunda');
});

test('Modo tutorial por fases: setTutorialShotLock impide sacar accidentalmente y positionPlayer reubica limpio', () => {
  const engine = new FrontenisMatchEngine(
    { mode: '1v1', playTier: 'casual', ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'facil' },
    [
      { profile: { id: 'p1', nickname: 'Alumno', avatarId: 0, kitColor: 'dark' }, team: 'A', role: 'solo', isBot: false },
    ],
  );
  engine.setPracticeMode(true, true);
  engine.setTutorialShotLock(true);
  engine.positionPlayer('p1', 5.0, 14.0);

  engine.setPlayerInput('p1', {
    moveX: 0,
    moveZ: -1,
    aimX: 0,
    aimY: 0,
    effectHeld: false,
    shotRequest: 'rasante',
    swingSide: 'forehand',
    shotPower: 0.7,
    chargeActive: true,
    chargeLevel: 0.7,
  });
  for (let i = 0; i < 15; i++) {
    engine.step(FIXED_DT);
  }

  const p1 = engine.state.players[0];
  assert.equal(engine.state.phase, 'serve_ready', 'No debe iniciar rally mientras tutorialShotLock está activo');
  assert.ok(p1.z < 14.0, 'Debe permitir desplazarse libremente más allá de la línea de saque en ejercicios de movimiento');
  assert.equal(p1.serveCharging, false, 'No debe cargar saque mientras está bloqueado');

  engine.setTutorialShotLock(false);
  engine.positionPlayer('p1', 4.5, 18.5);
  assert.equal(p1.x, 4.5);
  assert.equal(p1.z, 18.5);
  assert.equal(p1.stamina, STAMINA_MAX);
});
