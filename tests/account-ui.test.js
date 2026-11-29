import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHome } from '../src/ui/home.js';
import { buildProfile } from '../src/ui/profile.js';
import { avatarImage, seatAvatar } from '../src/ui/avatars.js';
import { createConnection } from '../src/ui/connection.js';
import { summarize } from '../src/account/records.js';

const element = (tag) => ({
  tag, attrs: {}, children: [], listeners: {}, dataset: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener(k, fn) { this.listeners[k] = fn; },
  append(...nodes) { this.children.push(...nodes); },
  replaceChildren(...nodes) { this.children = nodes; },
  focus() {},
});
globalThis.document = { createElement: element, createElementNS: (_ns, tag) => element(tag) };
const text = (n) => (typeof n === 'string' ? n : n.children.map(text).join(' '));
const find = (n, ok) => (typeof n === 'string' ? [] : [...(ok(n) ? [n] : []), ...n.children.flatMap((c) => find(c, ok))]);
const button = (n, label) => find(n, (x) => x.tag === 'button' && text(x).includes(label))[0];

function home(extra = {}) {
  let screen;
  const calls = [];
  const api = renderHome({ replaceChildren(node) { screen = node; } }, {
    name: '손님', code: '', online: true,
    onCreate: (name) => calls.push(['create', name]), onJoin() {}, onPractice() {},
    onSignIn: (...a) => calls.push(['in', ...a]), onSignUp: (...a) => calls.push(['up', ...a]),
    onSignOut: () => calls.push(['out']), onProfile: () => calls.push(['profile']), ...extra,
  });
  return { screen: () => screen, api, calls };
}
const profile = { id: 'abcd', nickname: '셜록', avatar: 'd2', title: '형사' };

test('로그아웃 상태: 아이디와 비밀번호로 로그인·가입', () => {
  const h = home();
  h.api.setAccount({ state: 'guest' });
  const [password] = find(h.screen(), (n) => n.attrs.type === 'password');
  const [id] = find(h.screen(), (n) => n.attrs.id === 'account-id');
  id.value = 'abcd';
  password.value = 'secret12';
  find(h.screen(), (n) => n.tag === 'form' && n.attrs.class === 'login')[0].listeners.submit({ preventDefault() {} });
  button(h.screen(), '가입').listeners.click();
  assert.deepEqual(h.calls, [['in', 'abcd', 'secret12'], ['up', 'abcd', 'secret12', '손님']]);
  assert.ok(text(h.screen()).includes('비밀번호 찾기는 없습니다'));
});

test('로그인 상태: 프로필과 전적, 계정 닉네임으로 방 만들기', () => {
  const h = home();
  h.api.setAccount({ state: 'in', profile, summary: summarize({ a: { state: 'done', result: 'win', humans: 2, suggestions: 9, passages: 0, wrong: 0, endedAt: 1 } }) });
  const body = text(h.screen());
  for (const word of ['셜록', '형사', '1판 1승', '100%']) assert.ok(body.includes(word), word);
  assert.equal(find(h.screen(), (n) => n.attrs.type === 'password').length, 0);
  button(h.screen(), '방 만들기').listeners.click();
  button(h.screen(), '로그아웃').listeners.click();
  assert.deepEqual(h.calls, [['create', '셜록'], ['out']]);
});

test('계정 오류가 있어도 손님으로 할 수 있음', () => {
  const h = home();
  h.api.setAccount({ state: 'error', message: '인터넷 연결을 확인해 주세요.' });
  assert.ok(text(h.screen()).includes('인터넷 연결'));
  assert.ok(!('disabled' in button(h.screen(), '방 만들기').attrs));
});

test('프로필 창: 잠긴 아바타와 없는 칭호는 고를 수 없음', () => {
  const saved = [];
  const box = buildProfile({ profile, summary: summarize({}), onSave: (p) => saved.push(p) });
  const picks = find(box, (n) => n.tag === 'button' && n.attrs.class === 'pick');
  assert.equal(picks.length, 8);
  assert.deepEqual(picks.map((p) => 'disabled' in p.attrs), [false, false, false, false, true, true, true, true]);
  assert.deepEqual(find(box, (n) => n.tag === 'option').map(text), ['칭호 없음']);
  assert.equal(find(box, (n) => n.tag === 'li' && n.attrs.class?.startsWith('achievement')).length, 8);
});

test('아바타 그림이 없으면 말 그림, 계정이 없으면 말', () => {
  for (const id of ['d1', 'd8']) assert.match(avatarImage(id, '보라').attrs.src, /token_/);
  assert.match(seatAvatar({ color: '빨강' }).attrs.src, /token_red/);
  assert.ok(seatAvatar({ color: '빨강', avatar: 'd3' }).attrs.class.includes('account'));
});

test('로그인이 바뀌면 접속을 새로 만듦', async () => {
  let made = 0;
  const connection = createConnection(async () => ++made);
  assert.equal(await connection.get(), 1);
  assert.equal(await connection.get(), 1);
  connection.reset();
  assert.equal(await connection.get(), 2);
  let fail = true;
  const flaky = createConnection(async () => { if (fail) { fail = false; throw new Error('x'); } return 'ok'; });
  await assert.rejects(flaky.get());
  assert.equal(await flaky.get(), 'ok');
});
