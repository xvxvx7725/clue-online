import { legalActions } from './game.js';

// 한 자리에서 볼 수 있는 정보만 담는다.
export function seatView(state, seatId) {
  const priv = state.priv[seatId] ?? { seen: [], accusation: null, shownTo: {} };
  const over = state.turn.phase === 'over';
  return structuredClone({
    me: seatId,
    seats: state.seats,
    order: state.order,
    tokens: state.tokens,
    weapons: state.weapons,
    publicCards: state.publicCards,
    hand: state.hands[seatId] ?? [],
    handCounts: state.handCounts
      ?? Object.fromEntries(state.order.map((id) => [id, state.hands[id].length])),
    turn: state.turn,
    suggestion: state.suggestion,
    dragged: Boolean(state.dragged[seatId]),
    eliminated: state.eliminated,
    winner: state.winner,
    log: state.log,
    seen: priv.seen,
    accusation: priv.accusation,
    shownTo: priv.shownTo,
    legal: legalActions(state, seatId),
    reveal: over ? state.reveal ?? { solution: state.solution, hands: state.hands } : null,
  });
}
