import { SUSPECTS, WEAPONS, ROOMS, CENTER, PASSAGES } from './cards.js';
import { reachable } from './board.js';
import { shuffle } from './rng.js';

const clone = (v) => structuredClone(v);

export function createGame(seats, rng) {
  if (seats.length < 3 || seats.length > 6) throw new Error('인원은 3~6명이어야 합니다');
  const suspects = new Set(seats.map((s) => s.suspect));
  if (suspects.size !== seats.length || !seats.every((s) => SUSPECTS.includes(s.suspect))) {
    throw new Error('캐릭터는 서로 달라야 합니다');
  }
  const ordered = shuffle(seats, rng).map((s) => ({ ...s }));
  const order = ordered.map((s) => s.id);
  const decks = [SUSPECTS, WEAPONS, ROOMS].map((d) => shuffle(d, rng));
  const solution = { suspect: decks[0][0], weapon: decks[1][0], room: decks[2][0] };
  const rest = shuffle(decks.flatMap((d) => d.slice(1)), rng);
  const each = Math.floor(rest.length / order.length);
  const hands = {};
  order.forEach((id, i) => { hands[id] = rest.slice(i * each, (i + 1) * each); });
  const weaponRooms = shuffle(ROOMS, rng);
  return {
    version: 1,
    seats: ordered,
    order,
    tokens: Object.fromEntries(SUSPECTS.map((s) => [s, { room: CENTER }])),
    weapons: Object.fromEntries(WEAPONS.map((w, i) => [w, weaponRooms[i]])),
    solution,
    hands,
    publicCards: rest.slice(each * order.length),
    turn: { seat: order[0], phase: 'start', dice: null },
    suggestion: null,
    dragged: {},
    eliminated: {},
    winner: null,
    log: [],
    priv: Object.fromEntries(order.map((id) => [id, { seen: [], accusation: null, shownTo: {} }])),
  };
}

const suspectOf = (state, id) => state.seats.find((s) => s.id === id).suspect;
const posOf = (state, id) => state.tokens[suspectOf(state, id)];

function matchesFor(state, id) {
  const s = state.suggestion;
  if (!s) return [];
  return (state.hands[id] ?? []).filter((c) => c === s.suspect || c === s.weapon || c === s.room);
}

function destinations(state, id) {
  const mine = suspectOf(state, id);
  const blocked = new Set(Object.entries(state.tokens)
    .filter(([s, p]) => s !== mine && !p.room)
    .map(([, p]) => `${p.x},${p.y}`));
  if (!state.turn.dice) return { cells: [], rooms: [] };
  const [a, b] = state.turn.dice;
  return reachable(posOf(state, id), a + b, blocked);
}

export function legalActions(state, seatId) {
  const none = { types: [], dest: null, matches: [] };
  const { turn } = state;
  if (!state.order.includes(seatId) || turn.phase === 'over') return none;
  if (turn.phase === 'disprove') {
    return state.suggestion.asking === seatId
      ? { types: ['show'], dest: null, matches: matchesFor(state, seatId) }
      : none;
  }
  if (turn.seat !== seatId) return none;
  if (turn.phase === 'move') return { types: ['move'], dest: destinations(state, seatId), matches: [] };
  if (turn.phase === 'suggest') return { ...none, types: ['suggest'] };
  if (turn.phase === 'result') return { ...none, types: ['ack'] };
  if (turn.phase === 'accuse') return { ...none, types: ['accuse'] };
  const room = posOf(state, seatId).room;
  const types = ['roll'];
  if (room && room !== CENTER) {
    if (PASSAGES[room]) types.push('passage');
    if (state.dragged[seatId]) types.push('suggestHere');
    types.push('pass');
  }
  return { ...none, types };
}

function nextTurn(state) {
  const { order } = state;
  const current = state.turn.seat;
  delete state.dragged[current];
  state.suggestion = null;
  const from = order.indexOf(current);
  for (let i = 1; i <= order.length; i++) {
    const id = order[(from + i) % order.length];
    if (!state.eliminated[id]) {
      state.turn = { seat: id, phase: 'start', dice: null };
      return;
    }
  }
  finish(state, null);
}

function finish(state, winner) {
  state.winner = winner;
  state.suggestion = null;
  state.turn = { ...state.turn, phase: 'over' };
  state.log.push({ t: 'over', winner });
}

function suggest(state, seatId, suspect, weapon) {
  const room = posOf(state, seatId).room;
  state.log.push({ t: 'suggest', seat: seatId, suspect, weapon, room });
  const target = state.seats.find((s) => s.suspect === suspect);
  if (target && target.id !== seatId && state.tokens[suspect].room !== room) state.dragged[target.id] = true;
  state.tokens[suspect] = { room };
  state.weapons[weapon] = room;
  state.suggestion = { by: seatId, suspect, weapon, room, asking: null, shownBy: null };
  const from = state.order.indexOf(seatId);
  for (let i = 1; i < state.order.length; i++) {
    const id = state.order[(from + i) % state.order.length];
    if (matchesFor(state, id).length) {
      state.suggestion.asking = id;
      state.turn.phase = 'disprove';
      return;
    }
    state.log.push({ t: 'none', seat: id });
  }
  state.log.push({ t: 'unrefuted', seat: seatId });
  state.turn.phase = 'result';
}

// 각 처리기는 state를 직접 바꾸고, 거절할 때는 사유 문자열을 돌려준다.
const handlers = {
  roll(state, id, _action, rng) {
    const dice = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
    state.turn = { seat: id, phase: 'move', dice };
    state.log.push({ t: 'roll', seat: id, dice });
    const dest = destinations(state, id);
    if (!dest.cells.length && !dest.rooms.length) nextTurn(state);
  },
  move(state, id, { to }, _rng, legal) {
    const suspect = suspectOf(state, id);
    if (legal.dest.rooms.includes(to)) {
      state.tokens[suspect] = { room: to };
      state.log.push({ t: 'move', seat: id, to });
      state.turn.phase = to === CENTER ? 'accuse' : 'suggest';
    } else if (legal.dest.cells.includes(to)) {
      const [x, y] = to.split(',').map(Number);
      state.tokens[suspect] = { x, y };
      state.log.push({ t: 'move', seat: id, to });
      nextTurn(state);
    } else return '갈 수 없는 곳입니다';
  },
  passage(state, id) {
    const to = PASSAGES[posOf(state, id).room];
    state.tokens[suspectOf(state, id)] = { room: to };
    state.log.push({ t: 'move', seat: id, to });
    state.turn.phase = 'suggest';
  },
  suggestHere(state) { state.turn.phase = 'suggest'; },
  pass(state) { nextTurn(state); },
  suggest(state, id, { suspect, weapon }) {
    if (!SUSPECTS.includes(suspect) || !WEAPONS.includes(weapon)) return '용의자와 도구를 골라 주세요';
    suggest(state, id, suspect, weapon);
  },
  show(state, id, { card }, _rng, legal) {
    if (!legal.matches.includes(card)) return '보여줄 수 없는 카드입니다';
    const { by } = state.suggestion;
    state.priv[by].seen.push({ card, from: id });
    const shown = (state.priv[id].shownTo[by] ??= []);
    if (!shown.includes(card)) shown.push(card);
    state.suggestion.shownBy = id;
    state.suggestion.asking = null;
    state.log.push({ t: 'showed', seat: id, to: by });
    state.turn.phase = 'result';
  },
  ack(state) { nextTurn(state); },
  accuse(state, id, { suspect, weapon, room }) {
    if (!SUSPECTS.includes(suspect) || !WEAPONS.includes(weapon) || !ROOMS.includes(room)) {
      return '세 가지를 모두 골라 주세요';
    }
    const s = state.solution;
    const correct = s.suspect === suspect && s.weapon === weapon && s.room === room;
    // 틀린 사람은 결과를 확인할 수 있게 봉투 내용을 본인 칸에만 적는다.
    state.priv[id].accusation = { suspect, weapon, room, correct, ...(correct ? {} : { solution: { ...s } }) };
    state.log.push({ t: 'accuse', seat: id, suspect, weapon, room, correct });
    if (correct) return finish(state, id);
    state.eliminated[id] = true;
    nextTurn(state);
  },
};

export function applyAction(state, seatId, action, rng) {
  const type = action?.type;
  if (type === 'skip') {
    // 진행기 전용: 끊긴 사람의 차례를 넘긴다. 카드 보여주기는 먼저 해결해야 한다.
    if (seatId !== state.turn.seat || ['over', 'disprove'].includes(state.turn.phase)) {
      return { ok: false, error: '넘길 수 없습니다' };
    }
    const next = clone(state);
    next.log.push({ t: 'skip', seat: seatId });
    nextTurn(next);
    next.version++;
    return { ok: true, state: next };
  }
  const legal = legalActions(state, seatId);
  if (typeof type !== 'string' || !legal.types.includes(type)) return { ok: false, error: '지금은 할 수 없습니다' };
  const next = clone(state);
  const error = handlers[type](next, seatId, action, rng, legal);
  if (error) return { ok: false, error };
  next.version++;
  return { ok: true, state: next };
}
