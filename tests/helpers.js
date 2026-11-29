import { createGame } from '../src/engine/game.js';
import { makeRng } from '../src/engine/rng.js';
import { SUSPECTS } from '../src/engine/cards.js';

export const seat = (id, i, extra = {}) =>
  ({ id, name: id, suspect: SUSPECTS[i], isBot: false, level: null, ...extra });

export const seats = (n, extra) => Array.from({ length: n }, (_, i) => seat('abcdef'[i], i, extra));

// a,b,c 순서의 3인 판. 정답은 플럼/밧줄/마당, 손패는 고정.
export function game(patch = {}) {
  const state = createGame(seats(patch.n ?? 3), makeRng(1));
  state.order = state.seats.map((s) => s.id).sort();
  state.seats.sort((x, y) => x.id.localeCompare(y.id));
  state.solution = { suspect: '플럼', weapon: '밧줄', room: '마당' };
  state.hands = {
    a: ['화이트', '단검', '게임룸', '서재', '식당', '차고'],
    b: ['스칼렛', '그린', '렌치', '권총', '거실', '부엌'],
    c: ['머스타드', '피콕', '촛대', '파이프', '침실', '욕실'],
  };
  state.publicCards = [];
  state.turn = { seat: 'a', phase: patch.phase ?? 'start', dice: null };
  for (const [suspect, pos] of Object.entries(patch.at ?? {})) state.tokens[suspect] = pos;
  if (patch.hands) state.hands = patch.hands;
  if (patch.solution) state.solution = patch.solution;
  return state;
}
