import { seatView } from '../engine/view.js';

// Realtime Database는 빈 배열·빈 객체·null을 저장하지 않으므로 읽을 때 되살린다.
const list = (v) => (v ? Object.values(v) : []);

const privOf = (p) => ({
  seen: list(p?.seen),
  accusation: p?.accusation ?? null,
  shownTo: Object.fromEntries(Object.entries(p?.shownTo ?? {}).map(([k, v]) => [k, list(v)])),
});

export function toPaths(state) {
  const over = state.turn.phase === 'over';
  const publicNode = {
    version: state.version,
    seats: state.seats,
    order: state.order,
    tokens: state.tokens,
    weapons: state.weapons,
    publicCards: state.publicCards,
    handCounts: Object.fromEntries(state.order.map((id) => [id, state.hands[id].length])),
    turn: state.turn,
    suggestion: state.suggestion,
    dragged: state.dragged,
    eliminated: state.eliminated,
    winner: state.winner,
    log: state.log,
  };
  if (over) publicNode.reveal = { solution: state.solution, hands: state.hands };
  const paths = { public: publicNode, secret: { solution: state.solution } };
  for (const id of state.order) {
    paths[`hands/${id}`] = state.hands[id];
    // ready는 내용이 모두 비어도 노드가 남게 한다.
    paths[`private/${id}`] = { ready: true, ...state.priv[id] };
  }
  return paths;
}

function publicState(p) {
  const s = p.suggestion;
  return {
    version: p.version,
    seats: list(p.seats).map((seat) => ({ ...seat, level: seat.level ?? null })),
    order: list(p.order),
    tokens: p.tokens,
    weapons: p.weapons,
    publicCards: list(p.publicCards),
    turn: { seat: p.turn.seat, phase: p.turn.phase, dice: p.turn.dice ? list(p.turn.dice) : null },
    suggestion: s ? { ...s, asking: s.asking ?? null, shownBy: s.shownBy ?? null } : null,
    dragged: p.dragged ?? {},
    eliminated: p.eliminated ?? {},
    winner: p.winner ?? null,
    log: list(p.log).map((e) => {
      if (e.t === 'over') return { t: 'over', winner: e.winner ?? null };
      return e.dice ? { ...e, dice: list(e.dice) } : e;
    }),
  };
}

// 방장이 진행하는 데 필요한 것이 모두 도착했는지
export const isComplete = (room) => Boolean(room?.public && room.secret
  && list(room.public.order).every((id) => room.hands?.[id] && room.private?.[id]));

export function fromRoom(room) {
  const state = publicState(room.public);
  state.solution = { ...room.secret.solution };
  state.hands = Object.fromEntries(state.order.map((id) => [id, list(room.hands[id])]));
  state.priv = Object.fromEntries(state.order.map((id) => [id, privOf(room.private[id])]));
  return state;
}

// 참가자가 읽을 수 있는 칸만으로 seatView와 같은 모양을 만든다.
export function viewFromRoom(room, uid) {
  const p = room.public;
  const state = publicState(p);
  state.handCounts = p.handCounts;
  state.hands = { [uid]: list(room.hands?.[uid]) };
  state.priv = { [uid]: privOf(room.private?.[uid]) };
  if (p.reveal) {
    state.reveal = {
      solution: p.reveal.solution,
      hands: Object.fromEntries(state.order.map((id) => [id, list(p.reveal.hands[id])])),
    };
  }
  return seatView(state, uid);
}
