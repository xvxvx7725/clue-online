import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBoard } from '../src/ui/board-view.js';
import { seatView } from '../src/engine/view.js';
import { game } from './helpers.js';

const element = (_ns, tag) => ({
  tag, attrs: {}, children: [], dataset: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener() {},
  append(...nodes) { this.children.push(...nodes); },
});

test('판에는 참가자의 말만 있고 도구는 그리지 않음', () => {
  globalThis.document = { createElementNS: element };
  const hrefs = [];
  const walk = (node) => {
    if (typeof node === 'string') return;
    if (node.attrs.href) hrefs.push(node.attrs.href);
    node.children.forEach(walk);
  };
  walk(renderBoard(seatView(game(), 'a'), null, () => {}));
  assert.equal(hrefs.filter((h) => h.includes('token_')).length, 3);
  assert.deepEqual(hrefs.filter((h) => h.includes('weapon_')), []);
});
