import { CUADRO_3_Z, CUADRO_5_Z } from './constants.js';
import type { MatchFormat, MatchState, PointReason, RuleSet, Team } from './types.js';

export function otherTeam(team: Team): Team {
  return team === 'A' ? 'B' : 'A';
}

export function getSetTarget(format: MatchFormat, currentSet: number): number {
  if (format === 'quick7') return 7;
  if (format === 'set15') return 15;
  // Oficial FIPV al mejor de 3 sets: 15, 15, desempate a 10
  return currentSet >= 3 ? 10 : 15;
}

export function getSetsNeededToWin(format: MatchFormat): number {
  return format === 'official_bo3' ? 2 : 1;
}

export function getServeLineZ(ruleSet: RuleSet): number {
  // Olímpico: saque desde cuadro 5 (17.5 m). Preolímpico: saque desde cuadro 3 (10.5 m).
  return ruleSet === 'olimpico' ? CUADRO_5_Z : CUADRO_3_Z;
}

/**
 * Elige al siguiente sacador del equipo ganador del tanto.
 * En 2v2 prioriza al delantero (o alterna si se cambia de equipo).
 */
export function pickServerForTeam(state: MatchState, team: Team): string {
  const activePlayers = state.players.filter((p) => p.team === team && !p.inactive);
  const teamPlayers = activePlayers.length > 0 ? activePlayers : state.players.filter((p) => p.team === team);
  if (teamPlayers.length === 0) return state.players[0].id;
  if (teamPlayers.length === 1) return teamPlayers[0].id;

  // En 2v2, cuando un equipo recupera el saque alterna entre sus dos integrantes
  const prev = state.serverPlayerId;
  const idx = teamPlayers.findIndex((p) => p.id === prev);
  if (idx >= 0) return teamPlayers[idx].id; // Mantiene saque quien ganó el tanto
  const delantero = teamPlayers.find((p) => p.role === 'delantero');
  return delantero ? delantero.id : teamPlayers[0].id;
}

export interface PointResolution {
  matchEnded: boolean;
  setWon: boolean;
  winner: Team;
  reason: PointReason;
}

/**
 * Resuelve un tanto oficial y actualiza sets/puntuación/saque.
 */
export function applyPoint(
  state: MatchState,
  winner: Team,
  reason: PointReason,
): PointResolution {
  state.scores[winner] += 1;
  state.lastPointWinner = winner;
  state.lastPointReason = reason;
  state.servePasaCount = 0;
  state.activeTeam = winner;
  state.servingTeam = winner;
  state.serverPlayerId = pickServerForTeam(state, winner);

  if (state.rallyCount > state.longestRally) {
    state.longestRally = state.rallyCount;
  }

  const target = state.setTarget;
  const setWon = state.scores[winner] >= target;
  let matchEnded = false;

  if (setWon) {
    state.setsWon[winner] += 1;
    const needed = getSetsNeededToWin(state.config.format);
    if (state.setsWon[winner] >= needed) {
      matchEnded = true;
      state.matchWinner = winner;
      state.phase = 'match_over';
      state.phaseTimer = 0;
    } else {
      state.currentSet += 1;
      state.setTarget = getSetTarget(state.config.format, state.currentSet);
      state.scores = { A: 0, B: 0 };
      state.phase = 'point_over';
    }
  } else {
    state.phase = 'point_over';
  }

  return { matchEnded, setWon, winner, reason };
}

/**
 * Evalúa si la primera pasa repite saque o la segunda pasa da el tanto al rival.
 */
export function applyPasa(state: MatchState): { isDoublePasa: boolean; winner?: Team } {
  state.servePasaCount += 1;
  if (state.servePasaCount >= 2) {
    const winner = otherTeam(state.servingTeam);
    applyPoint(state, winner, 'doble_pasa');
    return { isDoublePasa: true, winner };
  }
  state.phase = 'pasa_notice';
  return { isDoublePasa: false };
}
