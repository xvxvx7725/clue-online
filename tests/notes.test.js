import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNotes } from '../src/ui/notes.js';
import { ALL_CARDS } from '../src/engine/cards.js';

// 노트를 그리는 데 필요한 만큼만 흉내 낸 문서
const element = (tag) => ({
  tag, attrs: {}, children: [], listeners: {}, dataset: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener(k, fn) { this.listeners[k] = fn; },
  append(...nodes) { this.children.push(...nodes); },
});
const all = (node, tag) => (typeof node === 'string' ? [] : [
  ...(node.tag === tag ? [node] : []), ...node.children.flatMap((c) => all(c, tag)),
]);

function draw(marks, onChange = () => {}) {
  globalThis.document = { createElement: element };
  return all(renderNotes(marks, onChange), 'li');
}

test('아무것도 자동으로 지우지 않고 모든 카드를 직접 표시', () => {
  const rows = draw({});
  assert.equal(rows.length, ALL_CARDS.length);
  for (const row of rows) {
    assert.equal(all(row, 'button').length, 1);
    assert.deepEqual(all(row, 'button')[0].children, ['']);
    assert.ok(!row.attrs.class);
  }
});

test('✕로 표시한 카드만 줄이 그어짐', () => {
  const rows = draw({ 플럼: '✕', 밧줄: '○', 마당: '?' });
  const struck = rows.filter((r) => r.attrs.class === 'struck').map((r) => all(r, 'span')[0].children[0]);
  assert.deepEqual(struck, ['플럼']);
});

test('누를 때마다 ✕, ?, ○, 빈칸 순서', () => {
  let marks = {};
  const order = [];
  for (let i = 0; i < 4; i++) {
    const row = draw(marks, (next) => { marks = next; })[0];
    all(row, 'button')[0].listeners.click();
    order.push(marks['플럼']);
  }
  assert.deepEqual(order, ['✕', '?', '○', '']);
});
