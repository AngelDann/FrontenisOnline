import { GameRoom } from '../src/gameRoom.js';

const io: any = { to: () => ({ emit: () => {}, volatile: { emit: () => {} } }) };
const mk = (id: string): any => ({ id, nickname: id, avatarId: 0, kitColor: 'dark', characterId: 'pelotari', racketId: 'pluma' });
const cfg = (tier: string): any => ({ mode: '1v1', playTier: tier, ruleSet: 'olimpico', format: 'quick7', botDifficulty: 'medio', ballType: 'olimpica' });
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

// CASUAL con cola
{
  let result: any = null;
  const r = new GameRoom(io, 'C1', mk('a'), cfg('casual'), true, (x) => { result = x; return {}; }, true, 8);
  r.addPlayer(mk('b')); r.addPlayer(mk('q1'));
  r.startMatch();
  r.handleDisconnect('a');
  ok(r.slots[0].isBot && r.slots[0].reservedFor === 'a', 'casual: COM cubre y reserva');
  ok(!r.isPaused, 'casual: no se pausa');
  r.addPlayer(mk('a'));
  ok(!r.slots[0].isBot && r.slots[0].player?.id === 'a', 'casual: reconecta y recupera control');
  r.handleDisconnect('a');
  (r as any).clearTicket('a'); (r as any).expireCasualTicket('a');
  ok(r.slots[0].player?.id === 'q1' && !r.slots[0].isBot, 'casual: tras la reserva entra la cola');
  r.stopLoop(); r.destroy();
}
// CASUAL sin cola
{
  const r = new GameRoom(io, 'C2', mk('a'), cfg('casual'), true, undefined, false);
  r.addPlayer(mk('b')); r.startMatch();
  r.handleDisconnect('b'); (r as any).expireCasualTicket('b');
  ok(r.slots[1].isBot && r.slots[1].reservedFor === 'b', 'casual sin cola: COM sigue y lugar reservado');
  r.addPlayer(mk('b'));
  ok(!r.slots[1].isBot, 'casual sin cola: aun puede volver');
  r.removePlayer('b');
  ok(r.slots[1].isBot, 'casual: salida voluntaria deja COM');
  r.stopLoop(); r.destroy();
}
// COMPETITIVO
{
  let result: any = null;
  const r = new GameRoom(io, 'K1', mk('a'), cfg('competitive'), true, (x) => { result = x; return {}; }, true, 8);
  r.addPlayer(mk('b')); r.addPlayer(mk('q1'));
  ok(!r.toggleBot(1, 'a'), 'competitivo: sin bots') ;
  r.startMatch();
  ok(r.slots.every((s) => !s.isBot && s.player), 'competitivo: slots humanos');
  r.handleDisconnect('b');
  ok(r.isPaused && !r.slots[1].isBot, 'competitivo: pausa y sin COM');
  r.addPlayer(mk('b'));
  ok(!r.isPaused, 'competitivo: reconecta, reanuda');
  r.handleDisconnect('b');
  (r as any).expireCompetitiveTicket('b');
  ok(r.status === 'finished' && result?.forfeit && result.winner === 'A' && result.abandonedIds[0] === 'b', 'competitivo: abandono = derrota');
  ok(r.slots.some((s) => s.player?.id === 'q1'), 'competitivo: cola ocupa el lugar tras la partida');
  r.stopLoop(); r.destroy();
}
// COMPETITIVO sin jugadores no inicia
{
  const r = new GameRoom(io, 'K2', mk('a'), cfg('competitive'), true, undefined, false);
  ok(!r.startMatch().ok, 'competitivo: no inicia sin rival (sin COM)');
  r.destroy();
}
// COMPETITIVO 2v2: si se va uno, el compañero sigue jugando solo (1v2)
{
  let result: any = null;
  const cfg2v2 = { ...cfg('competitive'), mode: '2v2' };
  const r = new GameRoom(io, 'K3', mk('a1'), cfg2v2, true, (x) => { result = x; return {}; }, false);
  r.addPlayer(mk('b1')); r.addPlayer(mk('a2')); r.addPlayer(mk('b2'));
  ok(r.startMatch().ok, 'competitivo 2v2: inicia con 4 humanos');
  r.removePlayer('a2');
  ok(r.status === 'playing' && !result, 'competitivo 2v2: si sale uno, la partida sigue');
  const snap = r.getCurrentMatchSnapshot()!;
  const a2 = snap.players.find((p) => p.id === 'a2')!;
  ok(Boolean(a2.inactive) && !a2.isBot, 'competitivo 2v2: el ausente queda inactivo sin COM');
  // Si el que queda solo se rinde antes de 60 s no procede
  r.handleSurrenderVote('a1', true);
  ok(r.status === 'playing', 'rendición: bloqueada antes de 60 s');
  // Al pasar 60 s, como está solo, se rinde de inmediato
  (r as any).engine.state.elapsedMatchSec = 65;
  r.handleSurrenderVote('a1', true);
  ok(r.status === 'finished' && result?.winner === 'B', 'rendición 1v2: se rinde de inmediato tras 60 s');
  r.stopLoop(); r.destroy();
}
// COMPETITIVO 2v2: rendición en equipo requiere ambos votos
{
  let result: any = null;
  const cfg2v2 = { ...cfg('competitive'), mode: '2v2' };
  const r = new GameRoom(io, 'K4', mk('a1'), cfg2v2, true, (x) => { result = x; return {}; }, false);
  r.addPlayer(mk('b1')); r.addPlayer(mk('a2')); r.addPlayer(mk('b2'));
  r.startMatch();
  (r as any).engine.state.elapsedMatchSec = 65;
  r.handleSurrenderVote('a1', true);
  ok(r.status === 'playing' && r.toState().surrenderVote?.yesIds.length === 1, 'rendición 2v2: 1 voto abre votación');
  r.handleSurrenderVote('a2', false);
  ok(r.status === 'playing' && !r.toState().surrenderVote, 'rendición 2v2: rechazo cancela votación');
  r.handleSurrenderVote('a1', true);
  r.handleSurrenderVote('a2', true);
  ok(r.status === 'finished' && result?.winner === 'B', 'rendición 2v2: 2 votos rinden al equipo');
  r.stopLoop(); r.destroy();
}
// TIEMPO LÍMITE: líder gana al acabarse el tiempo; empate activa muerte súbita
{
  let result: any = null;
  const cfgT = { ...cfg('casual'), timeLimitSec: 180 };
  const r = new GameRoom(io, 'T1', mk('a'), cfgT, true, (x) => { result = x; return {}; }, false);
  r.addPlayer(mk('b')); r.startMatch();
  const eng = (r as any).engine;
  eng.state.phase = 'serve_ready';
  eng.state.elapsedMatchSec = 180;
  eng.step(0.016);
  ok(eng.state.suddenDeath === true && r.status === 'playing', 'tiempo límite: empate activa muerte súbita');
  eng.state.scores.A = 2;
  eng.state.scores.B = 1;
  eng.state.suddenDeath = false;
  eng.state.phase = 'serve_ready';
  eng.step(0.016);
  ok(r.status === 'finished' && result?.winner === 'A', 'tiempo límite: gana quien va adelante');
  r.stopLoop(); r.destroy();
}
// LOBBY: recarga / caída breve conserva lugar y anfitrión
{
  const r = new GameRoom(io, 'L1', mk('host'), cfg('casual'), true, undefined, true, 8);
  r.addPlayer(mk('p2'));
  r.handleDisconnect('host');
  ok(r.hostId === 'host' && r.canReconnect('host'), 'lobby: desconexión reserva lugar y host');
  ok(Boolean(r.slots[0].disconnectedUntil) && r.slots[0].reservedFor === 'host', 'lobby: marca reserva temporal');
  const rejoined = r.addPlayer(mk('host'));
  ok(rejoined.ok && rejoined.reconnected && r.hostId === 'host' && !r.slots[0].disconnectedUntil, 'lobby: reconecta sin perder host');
  r.handleDisconnect('host');
  (r as any).clearTicket('host'); (r as any).expireLobbyTicket('host');
  ok(r.hostId === 'p2' && !r.hasPlayer('host'), 'lobby: al vencer reserva transfiere host y libera slot');
  r.removePlayer('p2');
  r.destroy();
}
console.log(fails ? `${fails} FALLOS` : 'TODO OK');
process.exit(fails ? 1 : 0);


