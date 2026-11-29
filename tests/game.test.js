import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, legalActions } from '../src/engine/game.js';
import { seatView } from '../src/engine/view.js';
import { makeRng } from '../src/engine/rng.js';
import { ALL_CARDS, ROOMS, CENTER, categoryOf } from '../src/engine/cards.js';
import { DOORS } from '../src/engine/board.js';
import { game, seats, seat } from './helpers.js';

const rng = () => 0.5; // 주사위 4+4
const ok = (state, id, action) => {
  const r = applyAction(state, id, action, rng);
  assert.ok(r.ok, r.error);
  return r.state;
};
const no = (state, id, action) => assert.equal(applyAction(state, id, action, rng).ok, false, JSON.stringify(action));

test('분배', () => {
  for (const [n, hand, open] of [[3, 6, 0], [4, 4, 2], [5, 3, 3], [6, 3, 0]]) {
    const s = createGame(seats(n), makeRng(n));
    for (const id of s.order) assert.equal(s.hands[id].length, hand);
    assert.equal(s.publicCards.length, open);
    const all = [...Object.values(s.hands).flat(), ...s.publicCards, ...Object.values(s.solution)];
    assert.deepEqual([...all].sort(), [...ALL_CARDS].sort());
    for (const [cat, card] of Object.entries(s.solution)) assert.equal(categoryOf(card), cat);
  }
});

test('준비', () => {
  const s = createGame(seats(3), makeRng(2));
  // 참가자의 탐정말만 판에 있다.
  assert.deepEqual(Object.keys(s.tokens).sort(), s.seats.map((p) => p.color).sort());
  assert.ok(Object.values(s.tokens).every((p) => p.room === CENTER));
  const rooms = Object.values(s.weapons);
  assert.equal(new Set(rooms).size, 6);
  assert.ok(rooms.every((r) => ROOMS.includes(r)));
  assert.equal(s.turn.seat, s.order[0]);
  assert.throws(() => createGame(seats(2), makeRng(1)));
  assert.throws(() => createGame([...seats(6), seat('g', 0)], makeRng(1)));
  assert.throws(() => createGame([seat('a', 0), seat('b', 0), seat('c', 1)], makeRng(1)));
  assert.throws(() => createGame([seat('a', 0, { color: '플럼' }), seat('b', 1), seat('c', 2)], makeRng(1)));
});

test('이동 결과', () => {
  let s = ok(game({ at: { 보라: { x: 6, y: 2 } } }), 'a', { type: 'roll' });
  assert.deepEqual(s.turn.dice, [4, 4]);
  assert.equal(s.turn.phase, 'move');
  assert.equal(ok(s, 'a', { type: 'move', to: '식당' }).turn.phase, 'suggest');
  const cell = legalActions(s, 'a').dest.cells[0];
  const moved = ok(s, 'a', { type: 'move', to: cell });
  assert.deepEqual(moved.turn, { seat: 'b', phase: 'start', dice: null });
  s = ok(game({ at: { 보라: { x: 10, y: 7 } } }), 'a', { type: 'roll' });
  assert.equal(ok(s, 'a', { type: 'move', to: CENTER }).turn.phase, 'accuse');
});

test('갈 곳 없음', () => {
  const doors = DOORS.filter((d) => d.room === '부엌');
  const s = game({ at: { 보라: { room: '부엌' }, 하양: { x: doors[0].x, y: doors[0].y }, 빨강: { x: doors[1].x, y: doors[1].y } } });
  assert.equal(ok(s, 'a', { type: 'roll' }).turn.seat, 'b');
});

test('통로', () => {
  const s = ok(game({ at: { 보라: { room: '부엌' } } }), 'a', { type: 'passage' });
  assert.deepEqual(s.tokens['보라'], { room: '서재' });
  assert.deepEqual(s.log.at(-1), { t: 'move', seat: 'a', to: '서재', via: 'passage' });
  assert.equal(s.turn.phase, 'suggest');
  no(game({ at: { 보라: { room: '식당' } } }), 'a', { type: 'passage' });
  no(game(), 'a', { type: 'passage' });
});

test('추리는 아무 말도 옮기지 않음', () => {
  const start = game({ at: { 보라: { room: '식당' }, 하양: { x: 6, y: 6 } }, phase: 'suggest' });
  let s = ok(start, 'a', { type: 'suggest', suspect: '화이트', weapon: '렌치' });
  assert.deepEqual(s.tokens, start.tokens);
  s = ok(ok(s, 'b', { type: 'show', card: '렌치' }), 'a', { type: 'ack' });
  assert.deepEqual(legalActions(s, 'b').types, ['roll']);
  no(s, 'b', { type: 'suggestHere' });
  assert.equal(s.dragged, undefined);
});

test('머무르기', () => {
  assert.equal(ok(game({ at: { 보라: { room: '식당' } } }), 'a', { type: 'pass' }).turn.seat, 'b');
  no(game(), 'a', { type: 'pass' });
  no(game({ at: { 보라: { x: 6, y: 2 } } }), 'a', { type: 'pass' });
  no(game({ at: { 보라: { room: '식당' } }, phase: 'move' }), 'a', { type: 'pass' });
});

test('추리', () => {
  const start = game({ at: { 보라: { room: '식당' } }, phase: 'suggest' });
  start.eliminated.c = true;
  let s = ok(start, 'a', { type: 'suggest', suspect: '피콕', weapon: '단검' });
  assert.deepEqual(s.suggestion, { by: 'a', suspect: '피콕', weapon: '단검', room: '식당', asking: 'c', shownBy: null });
  assert.deepEqual(s.tokens, start.tokens);
  assert.equal(s.weapons['단검'], '식당');
  assert.ok(s.log.some((e) => e.t === 'none' && e.seat === 'b'));
  assert.deepEqual(legalActions(s, 'c').matches, ['피콕']);
  s = ok(s, 'c', { type: 'show', card: '피콕' });
  assert.equal(s.turn.phase, 'result');
  assert.deepEqual(s.priv.a.seen, [{ card: '피콕', from: 'c' }]);
  assert.deepEqual(s.priv.c.shownTo.a, ['피콕']);
  assert.deepEqual(s.priv.b.seen, []);
  assert.ok(!JSON.stringify(s.log.filter((e) => e.t === 'showed')).includes('피콕'));
  assert.equal(ok(s, 'a', { type: 'ack' }).turn.seat, 'b'); // c는 탈락, b 차례
});

test('아무도 없음', () => {
  let s = game({ at: { 보라: { room: '마당' } }, phase: 'suggest' });
  s = ok(s, 'a', { type: 'suggest', suspect: '플럼', weapon: '밧줄' });
  assert.equal(s.turn.phase, 'result');
  assert.equal(s.suggestion.shownBy, null);
  assert.ok(s.log.some((e) => e.t === 'unrefuted'));
  assert.equal(ok(s, 'a', { type: 'ack' }).turn.seat, 'b');
});

test('정답', () => {
  const right = { type: 'accuse', suspect: '플럼', weapon: '밧줄', room: '마당' };
  const wrong = { type: 'accuse', suspect: '플럼', weapon: '밧줄', room: '식당' };
  let s = ok(game({ phase: 'accuse' }), 'a', right);
  assert.equal(s.turn.phase, 'over');
  assert.equal(s.winner, 'a');

  s = ok(game({ phase: 'accuse' }), 'a', wrong);
  assert.equal(s.eliminated.a, true);
  assert.equal(s.turn.seat, 'b');
  // 틀린 사람은 결과를 확인할 수 있도록 봉투 내용을 본인만 본다.
  assert.deepEqual(s.priv.a.accusation, { suspect: '플럼', weapon: '밧줄', room: '식당', correct: false, solution: s.solution });
  assert.deepEqual(seatView(s, 'a').accusation.solution, s.solution);
  assert.equal(seatView(s, 'b').accusation, null);
  assert.equal(seatView(s, 'b').reveal, null);
  s.turn = { seat: 'b', phase: 'accuse', dice: null };
  s = ok(s, 'b', wrong);
  assert.equal(s.turn.phase, 'start'); // 한 명 남아도 계속
  assert.equal(s.turn.seat, 'c');
  s.turn = { seat: 'c', phase: 'accuse', dice: null };
  s = ok(s, 'c', wrong);
  assert.equal(s.turn.phase, 'over');
  assert.equal(s.winner, null);
});

test('차례 넘기기(skip)', () => {
  for (const phase of ['start', 'move', 'suggest', 'result', 'accuse']) {
    assert.equal(ok(game({ phase }), 'a', { type: 'skip' }).turn.seat, 'b', phase);
  }
  let s = game({ at: { 보라: { room: '식당' } }, phase: 'suggest' });
  s = ok(s, 'a', { type: 'suggest', suspect: '피콕', weapon: '렌치' });
  no(s, 'a', { type: 'skip' });
});

test('잘못된 행동', () => {
  const s = game({ at: { 보라: { x: 6, y: 2 } } });
  const before = structuredClone(s);
  no(s, 'b', { type: 'roll' });
  no(s, 'zz', { type: 'roll' });
  no(s, 'a', { type: 'ack' });
  no(s, 'a', {});
  no(s, 'a', null);
  no(s, 'a', { type: '__proto__' });
  const moving = ok(s, 'a', { type: 'roll' });
  no(moving, 'a', { type: 'move', to: '서재' });
  no(moving, 'a', { type: 'move', to: '99,99' });
  no(moving, 'a', { type: 'move' });
  const sug = game({ at: { 보라: { room: '식당' } }, phase: 'suggest' });
  no(sug, 'a', { type: 'suggest', suspect: '없는사람', weapon: '렌치' });
  no(sug, 'a', { type: 'suggest', suspect: '렌치', weapon: '피콕' });
  const dis = ok(sug, 'a', { type: 'suggest', suspect: '피콕', weapon: '렌치' });
  no(dis, 'b', { type: 'show', card: '스칼렛' });
  no(dis, 'c', { type: 'show', card: '피콕' });
  no(game({ phase: 'accuse' }), 'a', { type: 'accuse', suspect: '플럼', weapon: '밧줄' });
  assert.deepEqual(s, before);
});

test('시야', () => {
  const s = game();
  const v = seatView(s, 'a');
  assert.deepEqual(v.hand, s.hands.a);
  assert.deepEqual(v.handCounts, { a: 6, b: 6, c: 6 });
  assert.equal(v.reveal, null);
  assert.equal(v.hands, undefined);
  assert.equal(v.solution, undefined);
  assert.equal(v.priv, undefined);
  const text = JSON.stringify(v);
  for (const card of ['스칼렛', '머스타드']) assert.ok(!JSON.stringify([v.hand, v.seen, v.publicCards, v.shownTo]).includes(card));
  assert.ok(!text.includes('파이프') || Object.keys(v.weapons).includes('파이프'));
  const over = ok(game({ phase: 'accuse' }), 'a', { type: 'accuse', ...s.solution });
  assert.deepEqual(seatView(over, 'b').reveal, { solution: over.solution, hands: over.hands });
});
