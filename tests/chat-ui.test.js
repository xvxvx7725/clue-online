import test from 'node:test';
import assert from 'node:assert/strict';
import { createChat } from '../src/ui/chat.js';

const element = (tag) => ({
  tag, attrs: {}, children: [], listeners: {}, dataset: {}, value: '',
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener(k, fn) { this.listeners[k] = fn; },
  append(...nodes) { this.children.push(...nodes); },
  replaceChildren(...nodes) { this.children = nodes; },
});
globalThis.document = { createElement: element };
const text = (n) => (typeof n === 'string' ? n : n.children.map(text).join(''));
const find = (n, ok) => (typeof n === 'string' ? [] : [...(ok(n) ? [n] : []), ...n.children.flatMap((c) => find(c, ok))]);
const people = { me: { name: '나리', color: '보라' }, you: { name: '<b>친구</b>', color: '빨강' } };
const msg = (id, uid, body) => ({ id, uid, text: body, at: 1 });

function setup() {
  const sent = [];
  let time = 10_000;
  const chat = createChat({ uid: 'me', send: async (t) => { sent.push(t); }, now: () => time });
  const input = find(chat.node, (n) => n.tag === 'input')[0];
  const form = find(chat.node, (n) => n.tag === 'form')[0];
  const submit = () => form.listeners.submit({ preventDefault() {} });
  return { chat, input, submit, sent, wait: (ms) => { time += ms; } };
}

test('글을 보내면 칸을 비우고 너무 빠른 연속 전송은 막음', async () => {
  const { input, submit, sent, wait } = setup();
  input.value = '  안녕  ';
  await submit();
  assert.deepEqual([sent, input.value], [['안녕'], '']);
  input.value = '또';
  await submit();
  assert.deepEqual([sent.length, input.value], [1, '또']);
  wait(800);
  await submit();
  assert.deepEqual(sent, ['안녕', '또']);
  input.value = '   ';
  wait(800);
  await submit();
  assert.equal(sent.length, 2);
});

test('전송에 실패하면 글이 남음', async () => {
  const chat = createChat({ uid: 'me', send: async () => { throw new Error('거절'); } });
  const input = find(chat.node, (n) => n.tag === 'input')[0];
  input.value = '남아라';
  await assert.rejects(find(chat.node, (n) => n.tag === 'form')[0].listeners.submit({ preventDefault() {} }));
  assert.equal(input.value, '남아라');
});

test('한글 조합 중의 Enter는 보내지 않음', () => {
  const { input } = setup();
  let prevented = 0;
  const key = (extra) => input.listeners.keydown({ key: 'Enter', preventDefault: () => { prevented++; }, ...extra });
  key({ isComposing: true });
  key({ keyCode: 229 });
  assert.equal(prevented, 2);
  key({ isComposing: false, keyCode: 13 });
  assert.equal(prevented, 2);
});

test('닉네임과 글은 글자 그대로, 입력 칸은 갱신해도 그대로', () => {
  const { chat, input } = setup();
  input.value = '쓰는 중';
  chat.update({ messages: [msg('1', 'you', '<img>'), msg('2', 'gone', '잘 있어')], people, canSend: true });
  const body = text(chat.node);
  for (const part of ['<b>친구</b>', '<img>', '나간 사람', '잘 있어']) assert.ok(body.includes(part), part);
  assert.equal(find(chat.node, (n) => n.tag === 'input')[0], input);
  assert.equal(input.value, '쓰는 중');
});

test('보낼 수 없으면 칸을 막고 이유를 보여줌', () => {
  const { chat, input, submit, sent } = setup();
  chat.update({ messages: [], people, canSend: false });
  assert.equal(input.disabled, true);
  assert.ok(input.placeholder.includes('탈락'));
  input.value = '몰래';
  submit();
  assert.equal(sent.length, 0);
  chat.update({ messages: [], people, canSend: true });
  assert.equal(input.disabled, false);
});

test('보지 않는 동안 온 남의 글만 셈', () => {
  const { chat } = setup();
  const update = (messages) => chat.update({ messages, people, canSend: true });
  chat.setVisible(false);
  update([msg('1', 'you', '이전 글')]); // 처음 받은 것은 세지 않는다
  assert.equal(chat.unread(), 0);
  update([msg('1', 'you', '이전 글'), msg('2', 'you', '새 글'), msg('3', 'me', '내 글')]);
  update([msg('1', 'you', '이전 글'), msg('2', 'you', '새 글'), msg('3', 'me', '내 글')]);
  assert.equal(chat.unread(), 1);
  chat.setVisible(true);
  assert.equal(chat.unread(), 0);
});
