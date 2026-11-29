import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction } from '../src/engine/game.js';
import { seatView } from '../src/engine/view.js';
import { makeRng } from '../src/engine/rng.js';
import { deduce } from '../src/bots/knowledge.js';
import { decide } from '../src/bots/bot.js';
import { game, seats } from './helpers.js';

const sug = (seat, suspect, weapon, room) => ({ t: 'suggest', seat, suspect, weapon, room });

test('보통은 본 카드만 지움', () => {
  const s = game();
  s.log = [sug('a', '플럼', '밧줄', '마당'), { t: 'none', seat: 'b' }, { t: 'none', seat: 'c' }];
  s.priv.a.seen = [{ card: '스칼렛', from: 'b' }];
  const k = deduce(seatView(s, 'a'), 'normal');
  assert.ok(!k.candidates.suspect.includes('스칼렛'));
  assert.ok(k.candidates.suspect.includes('플럼') && k.candidates.suspect.length > 1);
  assert.equal(k.owner['플럼'], undefined);
});

test('어려움 소거', () => {
  const s = game();
  s.log = [sug('a', '플럼', '밧줄', '마당'), { t: 'none', seat: 'b' }, { t: 'none', seat: 'c' }];
  const k = deduce(seatView(s, 'a'), 'hard');
  for (const card of ['플럼', '밧줄', '마당']) assert.equal(k.owner[card], 'envelope', card);
  assert.deepEqual(k.candidates, { suspect: ['플럼'], weapon: ['밧줄'], room: ['마당'] });
});

test('어려움 연쇄', () => {
  const s = game();
  // a가 단검과 서재를 갖고 있으므로 b가 보여줄 수 있는 것은 스칼렛뿐
  s.log = [sug('c', '스칼렛', '단검', '서재'), { t: 'showed', seat: 'b', to: 'c' }];
  assert.equal(deduce(seatView(s, 'a'), 'hard').owner['스칼렛'], 'b');
  assert.equal(deduce(seatView(s, 'a'), 'normal').owner['스칼렛'], undefined);
});

test('선언 조건', () => {
  const s = game({ at: { 플럼: { x: 10, y: 7 } } });
  const rolled = applyAction(s, 'a', { type: 'roll' }, () => 0.5).state;
  for (const level of ['normal', 'hard']) {
    const action = decide(seatView(rolled, 'a'), level, makeRng(1));
    assert.equal(action.type, 'move');
    assert.notEqual(action.to, '중앙');
  }
  assert.equal(decide(seatView(s, 'b'), 'hard', makeRng(1)), null);
});

test('보여주기', () => {
  const s = game({ phase: 'disprove' });
  s.suggestion = { by: 'a', suspect: '스칼렛', weapon: '렌치', room: '거실', asking: 'b', shownBy: null };
  s.priv.b.shownTo = { a: ['렌치'] };
  for (let seed = 1; seed <= 20; seed++) {
    assert.deepEqual(decide(seatView(s, 'b'), 'hard', makeRng(seed)), { type: 'show', card: '렌치' });
  }
});

function play(seed, levels) {
  const rng = makeRng(seed);
  let state = createGame(seats(levels.length, { isBot: true }), rng);
  const levelOf = Object.fromEntries(state.seats.map((s) => [s.id, levels['abcdef'.indexOf(s.id)]]));
  for (let i = 0; i < 3000; i++) {
    if (state.turn.phase === 'over') return { winner: state.winner, level: levelOf[state.winner], state };
    const id = state.turn.phase === 'disprove' ? state.suggestion.asking : state.turn.seat;
    const view = seatView(state, id);
    const { candidates } = deduce(view, levelOf[id]);
    for (const [cat, card] of Object.entries(state.solution)) {
      assert.ok(candidates[cat].includes(card), `seed ${seed}: ${levelOf[id]} 가 정답 ${card}를 제외`);
    }
    const action = decide(view, levelOf[id], rng);
    const result = applyAction(state, id, action, rng);
    assert.ok(result.ok, `seed ${seed}: ${JSON.stringify(action)} ${result.error}`);
    state = result.state;
  }
  assert.fail(`seed ${seed}: 3000행동 안에 끝나지 않음`);
}

test('자동 대국', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const n = 3 + (seed % 4);
    const { winner, state } = play(seed, Array.from({ length: n }, (_, i) => ((seed + i) % 2 ? 'hard' : 'normal')));
    assert.ok(winner, `seed ${seed}`);
    assert.ok(!state.log.some((e) => e.t === 'accuse' && !e.correct), `seed ${seed}: 틀린 선언`);
  }
});

test('난이도 차이', () => {
  let hard = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const levels = seed % 2 ? ['hard', 'normal', 'hard', 'normal'] : ['normal', 'hard', 'normal', 'hard'];
    if (play(seed + 1000, levels).level === 'hard') hard++;
  }
  console.log(`어려움 승률 ${hard}/300`);
  assert.ok(hard > 180, `${hard}/300`);
});

test('보통도 아무도 못 보여준 내 추리는 기억함', () => {
  const s = game();
  s.log = [sug('a', '플럼', '단검', '마당'), { t: 'none', seat: 'b' }, { t: 'none', seat: 'c' }, { t: 'unrefuted', seat: 'a' }];
  const k = deduce(seatView(s, 'a'), 'normal');
  assert.deepEqual(k.candidates.suspect, ['플럼']);
  assert.deepEqual(k.candidates.room, ['마당']);
  assert.ok(k.candidates.weapon.length > 1); // 단검은 내 카드
  assert.ok(deduce(seatView(s, 'b'), 'normal').candidates.suspect.length > 1);
});

test('같은 난이도끼리도 끝남', () => {
  for (const level of ['normal', 'hard']) {
    for (let seed = 1; seed <= 100; seed++) {
      const n = 3 + (seed % 4);
      assert.ok(play(seed, Array(n).fill(level)).winner, `${level} ${seed}`);
    }
  }
});
