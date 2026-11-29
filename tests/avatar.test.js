import test from 'node:test';
import assert from 'node:assert/strict';
import { avatar } from '../src/ui/cards.js';
import { tokenOf } from '../src/ui/art.js';
import { PIECES, SUSPECTS } from '../src/engine/cards.js';

test('참가자는 용의자가 아닌 탐정말로 보임', () => {
  globalThis.document = {
    createElement: (tag) => ({ tag, attrs: {}, dataset: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, append() {} }),
  };
  assert.equal(PIECES.length, 6);
  assert.ok(PIECES.every((color) => !SUSPECTS.includes(color)));
  for (const color of PIECES) {
    const icon = avatar(color);
    assert.equal(icon.tag, 'img');
    assert.equal(icon.attrs.src, tokenOf(color));
  }
});
