import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction } from '../src/engine/game.js';
import { seatView } from '../src/engine/view.js';
import { makeRng } from '../src/engine/rng.js';
import { decide } from '../src/bots/bot.js';
import { toPaths, fromRoom, viewFromRoom } from '../src/store/codec.js';
import { createMemoryBackend } from '../src/store/memory.js';
import { seats, game, strip, fakeClock } from './helpers.js';

function roomFrom(state) {
  const room = {};
  for (const [path, value] of Object.entries(toPaths(state))) {
    const [a, b] = path.split('/');
    if (b) (room[a] ??= {})[b] = value; else room[a] = value;
  }
  return strip(room);
}

test('왕복', () => {
  for (const n of [3, 4]) {
    const rng = makeRng(n);
    let state = createGame(seats(n, { isBot: true }), rng);
    for (let i = 0; i < 2000; i++) {
      assert.deepEqual(fromRoom(roomFrom(state)), state, `${n}명 ${i}번째 ${state.turn.phase}`);
      if (state.turn.phase === 'over') break;
      const id = state.turn.phase === 'disprove' ? state.suggestion.asking : state.turn.seat;
      state = applyAction(state, id, decide(seatView(state, id), 'hard', rng), rng).state;
    }
    assert.equal(state.turn.phase, 'over');
    assert.deepEqual(fromRoom(roomFrom(state)), state);
  }
});

test('참가자 시야', () => {
  const state = game({ at: { 플럼: { x: 6, y: 2 } } });
  const rolled = applyAction(state, 'a', { type: 'roll' }, () => 0.5).state;
  const won = applyAction(game({ phase: 'accuse' }), 'a', { type: 'accuse', ...state.solution }, () => 0).state;
  for (const s of [state, rolled, won]) {
    for (const id of s.order) {
      const full = roomFrom(s);
      const mine = { public: full.public, hands: { [id]: full.hands[id] }, private: { [id]: full.private[id] } };
      assert.deepEqual(viewFromRoom(mine, id), seatView(s, id));
    }
  }
});

async function lobby() {
  const clock = fakeClock();
  const backend = createMemoryBackend({ now: clock.now });
  const [host, guest, outsider] = ['h', 'g', 'o'].map((u) => backend.connect(u));
  const code = await host.createRoom('방장');
  await guest.joinRoom(code, '손님');
  return { clock, backend, host, guest, outsider, code };
}
const read = (store, code) => new Promise((resolve) => {
  const stop = store.watch(code, (room) => { queueMicrotask(() => stop()); resolve(room); });
});
const startPaths = (state) => ({ ...toPaths(state), 'meta/status': 'playing' });
const twoPlayers = () => createGame([
  { id: 'h', name: '방장', suspect: '플럼', isBot: false, level: null },
  { id: 'g', name: '손님', suspect: '그린', isBot: false, level: null },
  { id: 'bot-1', name: '봇', suspect: '피콕', isBot: true, level: 'hard' },
], makeRng(3));

test('방 코드와 입장', async () => {
  const { host, guest, outsider, code } = await lobby();
  assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  const room = await read(guest, code);
  assert.deepEqual(Object.keys(room.members).sort(), ['g', 'h']);
  assert.notEqual(room.seats.h.suspect, room.seats.g.suspect);
  await assert.rejects(outsider.joinRoom('ZZZZZZ', 'x'));
  for (let i = 1; i <= 4; i++) {
    await host.update(code, { [`seats/bot-${i}`]: { name: `봇${i}`, suspect: null, isBot: true, level: 'normal', joinedAt: i } });
  }
  await assert.rejects(outsider.joinRoom(code, 'x'));
});

test('권한', async () => {
  const { clock, host, guest, outsider, code } = await lobby();
  await host.update(code, startPaths(twoPlayers()));
  const g = await read(guest, code);
  assert.ok(g.public);
  assert.deepEqual(Object.keys(g.hands), ['g']);
  assert.deepEqual(Object.keys(g.private), ['g']);
  assert.equal(g.secret, undefined);
  const o = await read(outsider, code);
  assert.equal(o.public, undefined);
  assert.equal(o.hands, undefined);
  const h = await read(host, code);
  assert.ok(h.secret && h.hands.g && h.hands['bot-1']);
  for (const paths of [{ public: { ...g.public, version: 99 } }, { 'hands/g': [] }, { secret: {} },
    { 'notes/h': { 플럼: 'x' } }, { 'actions/h': { v: 1 } }, { 'seats/h': null }, { 'members/h': null }, { 'meta/status': 'over' }]) {
    await assert.rejects(guest.update(code, paths), JSON.stringify(paths));
  }
  await guest.update(code, { 'notes/g': { 플럼: 'x' } });
  assert.equal((await read(host, code)).notes?.g, undefined);
  assert.equal(await guest.claimHost(code), false);
  host.disconnect();
  await clock.advance(29_000);
  assert.equal(await guest.claimHost(code), false);
  await clock.advance(1_000);
  assert.equal(await outsider.claimHost(code), false);
  assert.equal(await guest.claimHost(code), true);
  assert.ok((await read(guest, code)).secret);
});

test('규칙', async () => {
  const { host, code } = await lobby();
  const state = twoPlayers();
  await host.update(code, startPaths(state));
  const paths = toPaths(state);
  await assert.rejects(host.update(code, { public: paths.public }));
  await assert.rejects(host.update(code, { public: { ...paths.public, version: 0 } }));
  await host.update(code, { public: { ...paths.public, version: 2 } });
  await assert.rejects(host.update(code, { 'meta/status': 'lobby' }));
  await host.update(code, { 'meta/status': 'over' });
  await assert.rejects(host.update(code, { 'meta/status': 'playing' }));
  // 원자성: 하나라도 거절되면 아무것도 쓰지 않는다
  await assert.rejects(host.update(code, { public: { ...paths.public, version: 3 }, 'meta/status': 'lobby' }));
  assert.equal((await read(host, code)).public.version, 2);
});

test('재입장', async () => {
  const { host, guest, outsider, code } = await lobby();
  await host.update(code, startPaths(twoPlayers()));
  guest.disconnect();
  await guest.joinRoom(code, '손님');
  assert.equal((await read(guest, code)).presence.g.online, true);
  await assert.rejects(outsider.joinRoom(code, 'x'));
});
