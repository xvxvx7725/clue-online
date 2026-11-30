import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRulebook } from '../src/ui/rulebook.js';
import { renderHome } from '../src/ui/home.js';
import { ALL_CARDS, PASSAGES } from '../src/engine/cards.js';
import { SHOW_TIMEOUT, TURN_TIMEOUT } from '../src/host/rules.js';

const element = (tag) => ({
  tag, attrs: {}, children: [], listeners: {}, dataset: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener(k, fn) { this.listeners[k] = fn; },
  append(...nodes) { this.children.push(...nodes); },
});
globalThis.document = { createElement: element, createElementNS: (_ns, tag) => element(tag) };
const text = (node) => (typeof node === 'string' ? node : node.children.map(text).join(' '));
const all = (node, tag) => (typeof node === 'string' ? [] : [
  ...(node.tag === tag ? [node] : []), ...node.children.flatMap((c) => all(c, tag)),
]);

test('룰북에 모든 카드와 게임이 강제하는 규칙이 있음', () => {
  const book = buildRulebook();
  assert.equal(book.tag, 'dialog');
  const body = text(book);
  for (const card of ALL_CARDS) assert.ok(body.includes(card), card);
  for (const [from, to] of Object.entries(PASSAGES)) {
    assert.ok(body.includes(`${from}↔${to}`) || body.includes(`${to}↔${from}`), `${from} ${to}`);
  }
  assert.ok(body.includes(`${SHOW_TIMEOUT / 1000}초`));
  assert.ok(body.includes(`${TURN_TIMEOUT / 1000}초`));
  assert.ok(!body.includes('끌려'));
  for (const word of ['회원가입', '전적', '2명 이상', '탐정', '3~6명', '1장만', '탈락', '✕', '중앙']) assert.ok(body.includes(word), word);
});

test('시작 화면에서 룰북을 열 수 있음', () => {
  let screen;
  const root = { replaceChildren(node) { screen = node; } };
  renderHome(root, { name: '', code: '', online: true, onCreate() {}, onJoin() {}, onPractice() {} });
  const open = all(screen, 'button').find((b) => text(b) === '룰북 보기');
  assert.ok(open);
  let shown = 0;
  all(screen, 'dialog')[0].showModal = () => { shown++; };
  open.listeners.click();
  assert.equal(shown, 1);
});
