import test from 'node:test';
import assert from 'node:assert/strict';
import { avatar } from '../src/ui/cards.js';
import { tokenOf } from '../src/ui/art.js';
import { SUSPECTS } from '../src/engine/cards.js';

test('참가자 프로필은 인물 초상이 아니라 말', () => {
  globalThis.document = {
    createElement: (tag) => ({ tag, attrs: {}, dataset: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, append() {} }),
  };
  for (const suspect of SUSPECTS) {
    const icon = avatar(suspect);
    assert.equal(icon.tag, 'img');
    assert.equal(icon.attrs.src, tokenOf(suspect));
    assert.doesNotMatch(icon.attrs.src, /suspect_/);
  }
});
