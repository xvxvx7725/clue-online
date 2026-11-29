import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBackend } from '../src/store/memory.js';
import { createMemoryAccounts } from '../src/account/memory.js';
import { createTracker } from '../src/account/tracker.js';
import { runHost, startGame } from '../src/host/host.js';
import { decide } from '../src/bots/bot.js';
import { viewFromRoom } from '../src/store/codec.js';
import { makeRng } from '../src/engine/rng.js';
import { fakeClock, strip } from './helpers.js';

// humans명의 계정(또는 손님)과 bots개의 봇이 앉은 방
async function world({ humans = 2, bots = 1, guests = false } = {}) {
  const clock = fakeClock();
  const backend = createMemoryBackend({ now: clock.now });
  const players = [];
  for (let i = 0; i < humans; i++) {
    const account = createMemoryAccounts(backend);
    if (!guests) await account.signUp(`player${i}`, 'secret12', `P${i}`);
    const uid = guests ? `guest${i}` : (await account.current()).uid;
    players.push({ uid, account, store: backend.connect(uid), room: null, earned: [] });
  }
  const code = await players[0].store.createRoom('P0', { avatar: 'd2', title: '형사' });
  for (const p of players.slice(1)) await p.store.joinRoom(code, p.uid, {});
  const colors = ['파랑', '노랑', '초록', '빨강'];
  for (let i = 1; i <= bots; i++) {
    await players[0].store.update(code, { [`seats/bot-${i}`]: { name: `봇${i}`, color: colors[i - 1], isBot: true, level: 'hard', joinedAt: i } });
  }
  for (const p of players) {
    p.tracker = createTracker({ account: p.account, now: clock.now });
    p.stop = runHost(p.store, code, { rng: makeRng(3), schedule: clock.schedule });
    p.store.watch(code, (room) => { p.room = room; });
  }
  await clock.advance(10);
  await startGame(players[0].store, code, players[0].room, makeRng(4));
  await clock.advance(10);
  return { clock, backend, players, code };
}

async function playOut({ clock, players, code }) {
  const rng = makeRng(8);
  for (let i = 0; i < 4000; i++) {
    const active = players.filter((p) => !p.gone);
    for (const p of active) p.earned.push(...await p.tracker.see(code, p.room, p.uid));
    if (active[0].room.meta.status === 'over') return;
    for (const p of active) {
      const action = decide(viewFromRoom(p.room, p.uid), 'hard', rng);
      if (action) await p.store.sendAction(code, { v: p.room.public.version, ...action });
    }
    await clock.advance(1100);
  }
  assert.fail('끝나지 않음');
}

const games = async (p) => Object.values(await p.account.games());

test('판이 끝나면 계정마다 기록 하나', async () => {
  const w = await world();
  await w.players[0].tracker.see(w.code, w.players[0].room, w.players[0].uid);
  assert.equal((await games(w.players[0]))[0].state, 'playing');
  await playOut(w);
  const results = [];
  for (const p of w.players) {
    // 새로고침이나 다른 기기: 새 추적기가 다시 봐도 하나뿐이다.
    const again = createTracker({ account: p.account, now: () => 999 });
    assert.deepEqual(await again.see(w.code, p.room, p.uid), []);
    await Promise.all([p.tracker.see(w.code, p.room, p.uid), p.tracker.see(w.code, p.room, p.uid)]);
    const list = await games(p);
    assert.equal(list.length, 1);
    assert.equal(list[0].state, 'done');
    assert.notEqual(list[0].endedAt, 999);
    assert.ok(p.earned.includes('first-game'));
    assert.equal(p.earned.filter((a) => a === 'first-game').length, 1);
    results.push(list[0].result);
  }
  assert.ok(results.filter((r) => r === 'win').length <= 1);
});

test('좌석의 아바타와 칭호가 게임까지 전달됨', async () => {
  const w = await world();
  const seatsList = Object.values(strip(w.players[1].room.public).seats);
  const mine = seatsList.find((s) => s.id === w.players[0].uid);
  assert.deepEqual([mine.avatar, mine.title], ['d2', '형사']);
  const view = viewFromRoom(w.players[1].room, w.players[1].uid);
  assert.equal(view.seats.find((s) => s.id === w.players[0].uid).avatar, 'd2');
});

test('사람이 한 명이거나 손님이면 기록 없음', async () => {
  for (const options of [{ humans: 1, bots: 2 }, { guests: true }]) {
    const w = await world(options);
    await playOut(w);
    for (const p of w.players) assert.deepEqual(await games(p), []);
  }
});

test('나가면 패배이고 다시 들어와도 바뀌지 않음', async () => {
  const w = await world();
  const [, quitter] = w.players;
  await quitter.tracker.see(w.code, quitter.room, quitter.uid);
  await quitter.tracker.leave(w.code, quitter.room, quitter.uid);
  assert.equal((await games(quitter))[0].result, 'loss');
  const before = (await games(quitter))[0];
  await playOut(w);
  assert.deepEqual((await games(quitter))[0], before);
});

test('창을 닫았으면 다음 로그인 때 끝난 판만 확정', async () => {
  const w = await world();
  const [stayer, closer] = w.players;
  await closer.tracker.see(w.code, closer.room, closer.uid);
  closer.stop();
  closer.store.disconnect();
  closer.gone = true;
  const readRoom = async (code) => ({
    meta: await closer.store.read(code, 'meta'), public: await closer.store.read(code, 'public'),
  });
  const next = createTracker({ account: closer.account, now: () => 555, onError: () => {} });
  await next.settle(readRoom);
  assert.equal((await games(closer))[0].state, 'playing');
  await playOut({ ...w, players: [stayer, closer] });
  await next.settle(async () => { throw new Error('읽기 실패'); });
  assert.equal((await games(closer))[0].state, 'playing');
  await next.settle(readRoom);
  assert.deepEqual([(await games(closer))[0].state, (await games(closer))[0].result], ['done', 'loss']);
});

test('저장이 거부돼도 게임은 계속', async () => {
  const errors = [];
  const account = {
    current: async () => ({ uid: 'u' }),
    games: async () => { throw Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }); },
    saveGame: async () => {},
  };
  const tracker = createTracker({ account, now: () => 1, onError: (e) => errors.push(e) });
  const room = { meta: { status: 'playing' }, public: { order: ['u', 'v'], seats: [{ id: 'u' }, { id: 'v' }], turn: { phase: 'start' } } };
  assert.deepEqual(await tracker.see('AAAAAA', room, 'u'), []);
  await tracker.leave('AAAAAA', room, 'u');
  await tracker.settle(async () => room);
  assert.ok(errors.length >= 1);
});

test('두 기기가 동시에 확정해도 오류 없이 하나', async () => {
  const w = await world();
  const [me] = w.players;
  await me.tracker.see(w.code, me.room, me.uid);
  const first = me.tracker;
  me.tracker = { see: async () => [] };
  await playOut(w);
  me.tracker = first;
  const errors = [];
  const devices = [1, 2].map(() => createTracker({ account: me.account, now: () => 1, onError: (e) => errors.push(e) }));
  const earned = await Promise.all(devices.map((d) => d.see(w.code, me.room, me.uid)));
  assert.deepEqual(errors, []);
  assert.equal((await games(me)).length, 1);
  assert.ok(earned.every((list) => list.includes('first-game')));
});

test('저장이 계속 거부돼도 한 판에 한 번만 알림', async () => {
  const errors = [];
  const account = {
    current: async () => ({ uid: 'u' }),
    games: async () => { throw Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }); },
    saveGame: async () => {},
  };
  const tracker = createTracker({ account, now: () => 1, onError: (e) => errors.push(e) });
  const room = { meta: { status: 'playing' }, public: { order: ['u', 'v'], seats: [{ id: 'u' }, { id: 'v' }], turn: { phase: 'start' } } };
  for (let i = 0; i < 5; i++) await tracker.see('AAAAAA', room, 'u');
  assert.equal(errors.length, 1);
  await tracker.see('BBBBBB', room, 'u');
  assert.equal(errors.length, 2);
});
