import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BALL_RADIUS,
  CHAPA_HEIGHT,
  COURT_LENGTH,
  COURT_WIDTH,
  CUADRO_11_Z,
  CUADRO_3_Z,
  CUADRO_5_Z,
  FIXED_DT,
  FrontenisMatchEngine,
  PLAYER_MAX_Z,
  PLAYER_SPEED,
  STAMINA_MAX,
  aimToFrontisPoint,
  applyPasa,
  applyPoint,
  computeShotVelocity,
  createInitialBall,
  evaluateShotQuality,
  frontisPointToAim,
  getSetTarget,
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
