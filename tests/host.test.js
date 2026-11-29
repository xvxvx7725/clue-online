import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction } from '../src/engine/game.js';
import { makeRng } from '../src/engine/rng.js';
import { decide } from '../src/bots/bot.js';
import { cleanName, canStart, nextStep, nextHost } from '../src/host/rules.js';
import { runHost, startGame } from '../src/host/host.js';
import { viewFromRoom } from '../src/store/codec.js';
import { createMemoryBackend } from '../src/store/memory.js';
import { game, fakeClock } from './helpers.js';

const s = (suspect, isBot = false) => ({ name: 'x', suspect, isBot, level: isBot ? 'hard' : null });

test('로비', () => {
  assert.equal(cleanName(''), '손님');
  assert.equal(cleanName('   '), '손님');
  assert.equal(cleanName(undefined), '손님');
  assert.equal(cleanName('가'.repeat(20)), '가'.repeat(12));
  assert.equal(cleanName(' <img> '), '<img>');
  assert.ok(canStart({ a: s('플럼'), b: s('그린', true), c: s('피콕', true) }).ok);
  assert.equal(canStart({ a: s('플럼'), b: s('그린') }).ok, false);
  const seven = Object.fromEntries(['플럼', '화이트', '스칼렛', '그린', '머스타드', '피콕', '플럼'].map((x, i) => [i, s(x)]));
  assert.equal(canStart(seven).ok, false);
  assert.equal(canStart({ a: s('플럼'), b: s('플럼'), c: s('피콕') }).ok, false);
  assert.equal(canStart({ a: s(undefined), b: s('그린'), c: s('피콕') }).ok, false);
  assert.equal(canStart({ a: s('플럼', true), b: s('그린', true), c: s('피콕', true) }).ok, false);
});

test('끊김', () => {
  const state = game({ at: { 플럼: { room: '식당' } }, phase: 'suggest' });
  const asked = applyAction(state, 'a', { type: 'suggest', suspect: '피콕', weapon: '렌치' }, () => 0).state;
  const off = (id) => ({ [id]: { online: false, at: 0 } });
  const step = (st, presence, now) => nextStep(st, st.seats, presence, now, makeRng(1));
  assert.equal(step(asked, off('b'), 29_000), null);
  assert.deepEqual(step(asked, off('b'), 30_000), { seat: 'b', action: { type: 'show', card: '렌치' }, delayMs: 0 });
  assert.equal(step(state, off('a'), 59_000), null);
  assert.deepEqual(step(state, off('a'), 60_000), { seat: 'a', action: { type: 'skip' }, delayMs: 0 });
  assert.equal(step(state, { a: { online: true, at: 0 } }, 999_000), null);
  state.seats[0].isBot = true;
  state.seats[0].level = 'normal';
  const bot = step(state, {}, 0);
  assert.equal(bot.action.type, 'suggest');
  assert.equal(bot.delayMs, 1000);
});

test('방장 교체', () => {
  const room = {
    meta: { hostUid: 'b' },
    public: { order: ['a', 'b', 'c', 'bot-1'] },
    seats: { a: s('플럼'), b: s('그린'), c: s('피콕'), 'bot-1': s('화이트', true) },
    presence: { a: { online: true, at: 0 }, b: { online: false, at: 0 }, c: { online: true, at: 0 } },
  };
  assert.equal(nextHost(room, 29_000), null);
  assert.equal(nextHost(room, 30_000), 'c');
  room.presence.c.online = false;
  assert.equal(nextHost(room, 30_000), 'a');
  room.presence.a.online = false;
  assert.equal(nextHost(room, 30_000), null);
});

async function setup(users, bots) {
  const clock = fakeClock();
  const backend = createMemoryBackend({ now: clock.now });
  const players = users.map((uid) => ({ uid, store: backend.connect(uid), room: null }));
  const [first] = players;
  const code = await first.store.createRoom(first.uid);
  for (const p of players.slice(1)) await p.store.joinRoom(code, p.uid);
  const free = ['화이트', '스칼렛', '머스타드', '피콕'];
  for (let i = 1; i <= bots; i++) {
    await first.store.update(code, { [`seats/bot-${i}`]: { name: `봇${i}`, suspect: free.pop(), isBot: true, level: 'hard', joinedAt: i } });
  }
  for (const p of players) {
    p.stop = runHost(p.store, code, { rng: makeRng(7), schedule: clock.schedule });
    p.store.watch(code, (room) => { p.room = room; });
  }
  await clock.advance(10);
  return { clock, backend, players, code };
}
const send = (p, code, action) => p.store.sendAction(code, { v: p.room.public.version, ...action });

async function playOut({ clock, players, code }, rng) {
  for (let i = 0; i < 4000; i++) {
    const active = players.filter((p) => !p.gone);
    if (active[0].room.meta.status === 'over') return true;
    for (const p of active) {
      const view = viewFromRoom(p.room, p.uid);
      const action = decide(view, 'hard', rng);
      if (action) await send(p, code, action);
    }
    await clock.advance(1100);
  }
  return false;
}

test('통합', async () => {
  const world = await setup(['u1'], 2);
  await startGame(world.players[0].store, world.code, world.players[0].room, makeRng(5));
  assert.equal(await playOut(world, makeRng(9)), true);
  assert.ok(world.players[0].room.public.reveal);
});

test('중복 행동과 잘못된 행동', async () => {
  const world = await setup(['u1'], 2);
  const [me] = world.players;
  await startGame(me.store, world.code, me.room, makeRng(5));
  for (let i = 0; i < 200 && me.room.public.turn.seat !== 'u1'; i++) await world.clock.advance(1100);
  while (me.room.public.turn.seat !== 'u1' || me.room.public.turn.phase !== 'start') await world.clock.advance(1100);
  const rolls = () => me.room.public.log.filter((e) => e.t === 'roll' && e.seat === 'u1').length;
  const before = rolls();
  const v = me.room.public.version;
  await me.store.sendAction(world.code, { v, type: 'zzz' });
  await world.clock.advance(10);
  await me.store.sendAction(world.code, { v, type: 'skip' });
  await world.clock.advance(10);
  assert.equal(me.room.public.version, v);
  assert.equal(me.room.actions?.u1, undefined);
  await me.store.sendAction(world.code, { v, type: 'roll' });
  await world.clock.advance(10);
  await me.store.sendAction(world.code, { v, type: 'roll' });
  await world.clock.advance(10);
  assert.equal(rolls(), before + 1);
  assert.equal(me.room.actions?.u1, undefined);
});

test('로비 이탈', async () => {
  const world = await setup(['u1', 'u2'], 1);
  const [host, guest] = world.players;
  guest.stop();
  guest.store.disconnect();
  await world.clock.advance(28_000);
  assert.ok(host.room.seats.u2);
  await world.clock.advance(4_000);
  assert.equal(host.room.seats.u2, undefined);
  assert.equal(host.room.members.u2, undefined);

  const playing = await setup(['u1', 'u2'], 1);
  await startGame(playing.players[0].store, playing.code, playing.players[0].room, makeRng(5));
  playing.players[1].stop();
  playing.players[1].store.disconnect();
  await playing.clock.advance(40_000);
  assert.ok(playing.players[0].room.seats.u2);
});

test('인계', async () => {
  const world = await setup(['u1', 'u2'], 1);
  const [first, second] = world.players;
  await startGame(first.store, world.code, first.room, makeRng(5));
  await world.clock.advance(5_000);
  first.stop();
  first.store.disconnect();
  first.gone = true;
  await world.clock.advance(32_000);
  assert.equal(second.room.meta.hostUid, 'u2');
  assert.equal(await playOut(world, makeRng(11)), true);
});
