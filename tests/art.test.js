import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ALL_CARDS, SUSPECTS, CENTER } from '../src/engine/cards.js';
import { artOf, faceOf, tokenOf, SCREENS, resultOf } from '../src/ui/art.js';

const inside = ({ crop, width, height }) => crop.x >= 0 && crop.y >= 0
  && crop.x + crop.w <= width + 0.01 && crop.y + crop.h <= height + 0.01;

test('모든 카드와 중앙에 그림이 있음', () => {
  for (const card of [...ALL_CARDS, CENTER]) {
    const art = artOf(card);
    assert.match(art.src, /^\.\/assets\//, card);
    assert.ok(existsSync(art.src), `${card}: ${art.src}`);
    assert.ok(inside(art), card);
  }
  // 용의자와 도구는 서로 다른 파일, 장소는 게임판에서 서로 다른 부분
  const keys = ALL_CARDS.map((c) => JSON.stringify([artOf(c).src, artOf(c).crop]));
  assert.equal(new Set(keys).size, ALL_CARDS.length);
});

test('방 그림은 게임 칸 배치와 같은 위치를 자름', () => {
  const cell = 2000 / 22;
  assert.deepEqual(artOf('차고').crop, { x: 0, y: 17 * cell, w: 4 * cell, h: 5 * cell });
  assert.deepEqual(artOf('식당').crop, { x: 7 * cell, y: 0, w: 8 * cell, h: 5 * cell });
});

test('말에 쓸 얼굴은 정사각형', () => {
  for (const suspect of SUSPECTS) {
    const face = faceOf(suspect);
    assert.equal(face.crop.w, face.crop.h, suspect);
    assert.ok(inside(face), suspect);
    assert.equal(face.src, artOf(suspect).src);
  }
});

test('말 6개와 화면 그림', () => {
  const files = SUSPECTS.map(tokenOf);
  assert.equal(new Set(files).size, 6);
  for (const src of [...files, ...Object.values(SCREENS)]) {
    assert.match(src, /^\.\/assets\//);
    assert.ok(existsSync(src), src);
  }
  assert.deepEqual(Object.keys(SCREENS).sort(), ['cardBack', 'envelope', 'fail', 'title', 'win']);
});

test('결과창은 이기면 승리, 지거나 탈락하면 오답 그림', () => {
  const view = (phase, winner, solution) => ({ me: 'a', turn: { phase }, winner, accusation: solution ? { solution } : null });
  assert.equal(resultOf(view('start', null)), null);
  assert.deepEqual(resultOf(view('over', 'a')), { key: 'over', art: SCREENS.win });
  assert.deepEqual(resultOf(view('over', 'b')), { key: 'over', art: SCREENS.fail });
  assert.deepEqual(resultOf(view('over', null)), { key: 'over', art: SCREENS.fail });
  assert.deepEqual(resultOf(view('start', null, {})), { key: 'out', art: SCREENS.fail });
});
