import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readablePaths } from '../src/store/permissions.js';

test('보안 규칙은 루트와 방 목록을 열지 않음', () => {
  const { rules } = JSON.parse(readFileSync('database.rules.json', 'utf8'));
  for (const node of [rules, rules.rooms]) {
    assert.ok(!node['.read'] || node['.read'] === false);
    assert.ok(!node['.write'] || node['.write'] === false);
  }
  const room = rules.rooms.$code;
  assert.ok(!room['.read'] && !room['.write']);
  assert.match(room.secret['.read'], /hostUid/);
  assert.match(room.hands.$key['.read'], /auth\.uid === \$key/);
  assert.match(room.public['.write'], /version/);
  assert.match(room.meta.hostUid['.write'], /30000/);
});

test('경로는 모두 상대 경로', () => {
  const files = ['index.html', ...readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`)];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /(from\s+|import\(|src=|href=)\s*['"]\/(?!\/)/, file);
  }
});

test('구독 경로', () => {
  const room = { meta: { hostUid: 'h' }, members: { h: {}, g: {} } };
  const open = ['meta', 'members', 'seats', 'presence'];
  assert.deepEqual(readablePaths(room, 'o'), open);
  assert.deepEqual(readablePaths({}, 'g'), open);
  assert.deepEqual(readablePaths(room, 'g'), [...open, 'public', 'chat', 'notes/g', 'hands/g', 'private/g', 'actions/g']);
  assert.deepEqual(readablePaths(room, 'h'), [...open, 'public', 'chat', 'notes/h', 'hands', 'private', 'actions', 'secret']);
});

test('계정 규칙', () => {
  const { rules } = JSON.parse(readFileSync('database.rules.json', 'utf8'));
  const user = rules.users.$uid;
  assert.ok(!rules.users['.read'] && !rules.users['.write'] && !user['.write']);
  assert.match(user['.read'], /auth\.uid === \$uid/);
  for (const rule of [user.profile['.write'], user.games.$game['.write']]) {
    assert.match(rule, /sign_in_provider === 'password'/);
    assert.match(rule, /auth\.uid === \$uid/);
    assert.match(rule, /newData\.exists\(\)/);
  }
  const game = user.games.$game['.write'];
  assert.match(game, /child\('members'\)\.child\(auth\.uid\)\.exists\(\)/);
  assert.match(game, /data\.child\('state'\)\.val\(\) === 'playing'/);
  assert.match(game, /child\('winner'\)\.val\(\) === auth\.uid/);
});
