import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanMessage, listMessages, canChat } from '../src/chat.js';
import { createMemoryBackend } from '../src/store/memory.js';
import { readablePaths } from '../src/store/permissions.js';

test('보낼 글 정리', () => {
  assert.equal(cleanMessage('  안녕  '), '안녕');
  assert.equal(cleanMessage('두\n줄\t글'), '두 줄 글');
  assert.equal(cleanMessage('   '), '');
  assert.equal(cleanMessage(undefined), '');
  assert.equal(cleanMessage('가'.repeat(150)).length, 100);
  const emoji = cleanMessage(`${'가'.repeat(99)}😀`);
  assert.equal(emoji, '가'.repeat(99)); // 글자를 반으로 자르지 않는다
});

test('보낸 순서대로 최근 100개', () => {
  const chat = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`k${i}`, { uid: 'a', text: `${i}`, at: 1000 - i }]));
  const list = listMessages({ chat: { ...chat, broken: { uid: 'a' } } });
  assert.equal(list.length, 100);
  assert.ok(list.every((m, i) => !i || list[i - 1].at <= m.at));
  assert.equal(list.at(-1).text, '0');
  assert.deepEqual(listMessages({}), []);
});

test('탈락자는 게임이 끝날 때까지 보낼 수 없음', () => {
  const room = (status, eliminated) => ({ meta: { status }, members: { a: {} }, public: { eliminated } });
  assert.equal(canChat(room('lobby'), 'a'), true);
  assert.equal(canChat(room('playing', {}), 'a'), true);
  assert.equal(canChat(room('playing', { a: true }), 'a'), false);
  assert.equal(canChat(room('over', { a: true }), 'a'), true);
  assert.equal(canChat(room('lobby'), 'z'), false);
});

const read = (store, code) => new Promise((resolve) => {
  const stop = store.watch(code, (room) => { queueMicrotask(() => stop()); resolve(room); });
});

test('참가자만 읽고 쓰며 남의 이름·수정·삭제는 거부', async () => {
  const backend = createMemoryBackend();
  const [host, guest, outsider] = ['h', 'g', 'o'].map((u) => backend.connect(u));
  const code = await host.createRoom('방장');
  await guest.joinRoom(code, '손님');
  await guest.sendChat(code, '  안녕하세요  ');
  await guest.sendChat(code, '   '); // 빈 글은 보내지 않는다
  const messages = listMessages(await read(host, code));
  assert.equal(messages.length, 1);
  assert.deepEqual([messages[0].uid, messages[0].text], ['g', '안녕하세요']);
  assert.equal((await read(outsider, code)).chat, undefined);
  await assert.rejects(outsider.sendChat(code, '끼어들기'));
  const [id] = Object.keys((await read(host, code)).chat);
  const message = { uid: 'g', text: 'x', at: 1 };
  for (const paths of [
    { [`chat/${id}`]: message }, { [`chat/${id}`]: null },
    { 'chat/new1': { ...message, uid: 'h' } }, { 'chat/new2': { ...message, text: 'x'.repeat(101) } },
    { 'chat/new3': { ...message, text: '' } }, { 'chat/new4': { ...message, extra: 1 } },
    { 'chat/new5': { uid: 'g', text: 'x' } },
  ]) await assert.rejects(guest.update(code, paths), JSON.stringify(paths));
  // 게임 중 탈락자
  await host.update(code, { 'meta/status': 'playing' });
  await host.update(code, { public: { version: 1, eliminated: { g: true } } });
  await assert.rejects(guest.sendChat(code, '범인은'));
  await host.sendChat(code, '나는 됨');
  await host.update(code, { 'meta/status': 'over' });
  await guest.sendChat(code, '수고했어');
});

test('채팅 규칙과 구독', () => {
  const { rules } = JSON.parse(readFileSync('database.rules.json', 'utf8'));
  const chat = rules.rooms.$code.chat;
  assert.match(chat['.read'], /members'\)\.child\(auth\.uid\)\.exists\(\)/);
  const msg = chat.$msg;
  for (const part of [/!data\.exists\(\)/, /newData\.exists\(\)/, /child\('uid'\)\.val\(\) === auth\.uid/, /eliminated'\)\.child\(auth\.uid\)/]) {
    assert.match(msg['.write'], part);
  }
  assert.match(msg.text['.validate'], /length <= 100/);
  assert.equal(msg.$other['.validate'], false);
  assert.ok(readablePaths({ members: { g: {} } }, 'g').includes('chat'));
  assert.ok(!readablePaths({ members: {} }, 'g').includes('chat'));
});
