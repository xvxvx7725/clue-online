import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemoryBackend } from '../src/store/memory.js';
import { createMemoryAccounts } from '../src/account/memory.js';

const done = (result) => ({ state: 'done', result, humans: 2, hardBot: false, suggestions: 2, passages: 0, wrong: 0, endedAt: 1 });
const playing = { state: 'playing', humans: 2, hardBot: false };
const code = (c) => ({ code: c });
const denied = { code: 'PERMISSION_DENIED' };

async function setup() {
  const backend = createMemoryBackend();
  const me = createMemoryAccounts(backend);
  const other = createMemoryAccounts(backend);
  await me.signUp('detective1', 'secret12', '셜록');
  await other.signUp('detective2', 'secret34', '왓슨');
  const [a, b] = [await me.current(), await other.current()];
  const host = backend.connect(a.uid);
  const room = await host.createRoom('셜록');
  await backend.connect(b.uid).joinRoom(room, '왓슨');
  return { backend, me, other, a, b, host, room };
}

test('가입, 로그아웃, 로그인', async () => {
  const backend = createMemoryBackend();
  const accounts = createMemoryAccounts(backend);
  assert.equal(await accounts.current(), null);
  assert.equal(await accounts.profile(), null);
  await accounts.signUp('  Detective1 ', 'secret12', '  셜록  ');
  const first = await accounts.current();
  assert.equal(first.id, 'detective1');
  assert.deepEqual(await accounts.profile(), { id: 'detective1', nickname: '셜록', avatar: 'd1', title: null });
  await accounts.saveProfile({ avatar: 'd2' });
  await accounts.signOut();
  assert.equal(await accounts.current(), null);
  await assert.rejects(accounts.signIn('detective1', 'wrong00'), code('auth/invalid-credential'));
  await assert.rejects(accounts.signIn('nobody11', 'secret12'), code('auth/invalid-credential'));
  await assert.rejects(accounts.signUp('detective1', 'secret99', 'x'), code('auth/email-already-in-use'));
  await assert.rejects(accounts.signUp('newperson', '12345', 'x'), code('auth/weak-password'));
  await assert.rejects(accounts.signUp('a b', 'secret99', 'x'), code('auth/invalid-email'));
  await accounts.signIn('DETECTIVE1', 'secret12');
  assert.equal((await accounts.current()).uid, first.uid);
  assert.equal((await accounts.profile()).avatar, 'd2');
  assert.ok(!JSON.stringify(backend.users).includes('secret12'));
});

test('로그인하지 않으면 저장할 수 없음', async () => {
  const accounts = createMemoryAccounts(createMemoryBackend());
  await assert.rejects(accounts.saveProfile({ nickname: 'x' }), denied);
  await assert.rejects(accounts.saveGame('AAAAAA', playing), denied);
  assert.deepEqual(await accounts.games(), {});
});

test('기록 권한', async () => {
  const { backend, me, other, a, host, room } = await setup();
  await me.saveGame(room, playing);
  assert.deepEqual((await me.games())[room], playing);
  assert.deepEqual(await other.games(), {});
  // 남의 기록과 익명 접속은 거부
  const { canReadUser, canWriteUser } = await import('../src/store/permissions.js');
  const db = { rooms: {}, users: {} };
  assert.equal(canReadUser('x', `users/${a.uid}/profile`), false);
  assert.equal(canReadUser(a.uid, `users/${a.uid}/games`), true);
  assert.equal(canWriteUser(db, { uid: 'x', provider: 'password' }, `users/${a.uid}/profile`, { nickname: 'x' }), false);
  assert.equal(canWriteUser(db, { uid: a.uid, provider: 'anonymous' }, `users/${a.uid}/profile`, { nickname: 'x' }), false);
  // 승자가 아니면 승리를 쓸 수 없다
  await assert.rejects(me.saveGame(room, done('win')), denied);
  await host.update(room, { 'meta/status': 'playing' });
  await host.update(room, { public: { version: 1, winner: a.uid } });
  await assert.rejects(me.saveGame(room, done('win')), denied);
  await host.update(room, { 'meta/status': 'over' });
  await assert.rejects(other.saveGame(room, done('win')), denied);
  await me.saveGame(room, done('win'));
  // 확정한 기록은 바꾸거나 지울 수 없다
  await assert.rejects(me.saveGame(room, done('loss')), denied);
  await assert.rejects(me.saveGame(room, playing), denied);
  await assert.rejects(me.saveGame(room, null), denied);
  // 참가하지 않은 방은 기록할 수 없다
  const elsewhere = await backend.connect('stranger').createRoom('남');
  await assert.rejects(me.saveGame(elsewhere, done('loss')), denied);
  await assert.rejects(me.saveGame('ZZZZZZ', playing), denied);
});
