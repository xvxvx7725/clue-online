import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeId, emailFor, authMessage } from '../src/account/ids.js';
import { ACHIEVEMENTS, AVATARS, countsForRecord, recordFrom, summarize } from '../src/account/records.js';
import { createGame, applyAction } from '../src/engine/game.js';
import { seatView } from '../src/engine/view.js';
import { makeRng } from '../src/engine/rng.js';
import { decide } from '../src/bots/bot.js';
import { toPaths } from '../src/store/codec.js';
import { seats, strip } from './helpers.js';

test('아이디 규칙', () => {
  assert.equal(normalizeId('abc'), null);
  assert.equal(normalizeId('abcd'), 'abcd');
  assert.equal(normalizeId('  AbC123  '), 'abc123');
  assert.equal(normalizeId('a'.repeat(16)), 'a'.repeat(16));
  assert.equal(normalizeId('a'.repeat(17)), null);
  for (const bad of ['ab cd', '한글아이디', 'ab.cd', 'ab@cd', '', null, undefined]) assert.equal(normalizeId(bad), null, String(bad));
  assert.equal(emailFor('abcd'), 'abcd@clue.example.com');
});

test('계정 오류 안내', () => {
  const m = (code) => authMessage({ code });
  assert.match(m('auth/email-already-in-use'), /이미 있는 아이디/);
  for (const code of ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials']) {
    assert.equal(m(code), '아이디 또는 비밀번호가 틀렸습니다.', code);
  }
  assert.match(m('auth/operation-not-allowed'), /켜져 있지/);
  assert.match(m('auth/weak-password'), /6자/);
  assert.match(m('auth/too-many-requests'), /잠시 뒤/);
  assert.match(m('auth/network-request-failed'), /인터넷/);
  assert.match(m('PERMISSION_DENIED'), /보안 규칙/);
  assert.match(authMessage(new Error('Permission denied')), /보안 규칙/);
  assert.match(m('auth/unknown'), /처리하지 못했습니다/);
});

const rec = (result, extra = {}, endedAt = 1) => ({
  state: 'done', result, humans: 2, hardBot: false, suggestions: 9, passages: 0, wrong: 0, endedAt, ...extra,
});
const sum = (list) => summarize(Object.fromEntries(list.map((r, i) => [`G${i}`, { endedAt: i + 1, ...r }])));
const many = (n, make) => Array.from({ length: n }, (_, i) => ({ ...make(i), endedAt: i + 1 }));

test('전적 합계', () => {
  const none = summarize({});
  assert.deepEqual([none.played, none.wins, none.rate, none.wrong], [0, 0, 0, 0]);
  assert.deepEqual(none.unlocked, []);
  assert.deepEqual(none.avatars, ['d1', 'd2', 'd3', 'd4']);
  const s = sum([rec('win'), rec('loss', { wrong: 1 }), rec('loss'), { state: 'playing', humans: 2, hardBot: false }]);
  assert.deepEqual([s.played, s.wins, s.rate, s.wrong], [3, 1, 33, 1]);
});

test('업적 조건', () => {
  const has = (list, id) => sum(list).unlocked.includes(id);
  assert.equal(ACHIEVEMENTS.length, 8);
  assert.ok(has([rec('loss')], 'first-game'));
  assert.ok(!has([rec('loss')], 'first-win') && has([rec('win')], 'first-win'));
  assert.ok(!has([rec('win', { suggestions: 4 })], 'quick') && has([rec('win', { suggestions: 3 })], 'quick'));
  assert.ok(!has([rec('loss', { suggestions: 1 })], 'quick'));
  assert.ok(!has(many(2, () => rec('win')), 'streak') && has(many(3, () => rec('win')), 'streak'));
  assert.ok(!has(many(4, (i) => rec(i === 2 ? 'loss' : 'win')), 'streak'));
  // 목록 순서가 아니라 끝난 시각 순서로 본다
  const outOfOrder = { a: rec('win', {}, 1), b: rec('win', {}, 3), c: rec('win', {}, 4), d: rec('loss', {}, 2) };
  assert.ok(!summarize(outOfOrder).unlocked.includes('streak'));
  assert.ok(!has(many(19, () => rec('loss')), 'veteran') && has(many(20, () => rec('loss')), 'veteran'));
  assert.ok(!has([rec('loss', { hardBot: true })], 'hard') && has([rec('win', { hardBot: true })], 'hard'));
  assert.ok(!has([rec('win', { passages: 2 }), rec('win', { passages: 2 })], 'passage') && has([rec('loss', { passages: 3 })], 'passage'));
  assert.ok(!has(many(4, () => rec('loss', { wrong: 1 })), 'hasty') && has(many(5, () => rec('loss', { wrong: 1 })), 'hasty'));
});

test('칭호와 아바타 해금', () => {
  const s = sum([rec('win', { suggestions: 2 })]);
  assert.deepEqual(s.titles, ['수습 탐정', '형사', '천재 탐정']);
  assert.deepEqual(s.avatars, ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']);
  assert.deepEqual(AVATARS.map((a) => a.needs), [null, null, null, null, 'first-win', 'quick', 'streak', 'veteran']);
});

test('봇 자동 대국에서 기록 계산', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const rng = makeRng(seed);
    const people = seats(3 + (seed % 4), { isBot: true, level: 'hard' });
    people[0].isBot = false;
    people[1].isBot = false;
    let state = createGame(people, rng);
    let passed = 0;
    while (state.turn.phase !== 'over') {
      const id = state.turn.phase === 'disprove' ? state.suggestion.asking : state.turn.seat;
      const action = decide(seatView(state, id), 'hard', rng);
      if (action.type === 'passage' && id === 'a') passed++;
      state = applyAction(state, id, action, rng).state;
    }
    const pub = strip(toPaths(state).public);
    assert.equal(countsForRecord(pub), true);
    for (const id of state.order) {
      const r = recordFrom(pub, id, { now: 77 });
      assert.equal(r.result, state.winner === id ? 'win' : 'loss');
      assert.equal(r.suggestions, state.log.filter((e) => e.t === 'suggest' && e.seat === id).length);
      assert.deepEqual([r.state, r.humans, r.hardBot, r.endedAt], ['done', 2, people.length > 2, 77]);
    }
    assert.equal(recordFrom(pub, 'a', { now: 1 }).passages, passed);
    assert.equal(recordFrom(pub, state.winner, { left: true, now: 1 }).result, 'loss');
  }
  assert.equal(countsForRecord({ seats: [{ isBot: false }, { isBot: true }, { isBot: true }] }), false);
});
