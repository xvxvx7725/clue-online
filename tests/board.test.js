import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, CENTER, PASSAGES } from '../src/engine/cards.js';
import { MAP, DOORS, WIDTH, HEIGHT, isCorridor, reachable, distance } from '../src/engine/board.js';

const ALL = [...ROOMS, CENTER];
const doorsOf = (room) => DOORS.filter((d) => d.room === room);
const none = new Set();

test('방 9개와 중앙의 문', () => {
  assert.equal(MAP.length, HEIGHT);
  assert.ok(MAP.every((r) => r.length === WIDTH));
  for (const room of ROOMS) assert.ok(doorsOf(room).length >= 1 && doorsOf(room).length <= 3, room);
  assert.equal(doorsOf(CENTER).length, 4);
  const letters = new Map();
  for (const d of DOORS) {
    assert.ok(isCorridor(d.x, d.y), `${d.room} ${d.x},${d.y}`);
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => MAP[d.y + dy]?.[d.x + dx])
      .filter((c) => c && c !== '.');
    assert.equal(near.length, 1, `${d.room} ${d.x},${d.y}`);
    if (letters.has(d.room)) assert.equal(near[0], letters.get(d.room));
    letters.set(d.room, near[0]);
  }
  assert.equal(new Set(letters.values()).size, 10);
});

test('연결성', () => {
  for (const a of ALL) for (const b of ALL) {
    const d = distance({ room: a }, b);
    assert.ok(Number.isFinite(d), `${a}->${b}`);
    if (PASSAGES[a] !== b) assert.ok(d <= 21, `${a}->${b} = ${d}`);
  }
  assert.equal(distance({ room: '부엌' }, '부엌'), 0);
});

test('정확한 눈금', () => {
  const from = { x: 6, y: 6 };
  const { cells } = reachable(from, 3, none);
  assert.ok(cells.length > 0);
  for (const key of cells) {
    const [x, y] = key.split(',').map(Number);
    assert.equal((Math.abs(x - from.x) + Math.abs(y - from.y)) % 2, 1);
  }
});

test('방은 남아도 입장', () => {
  const d = doorsOf('부엌')[0];
  assert.ok(reachable({ x: d.x, y: d.y }, 12, none).rooms.includes('부엌'));
});

test('문 앞에서 시작', () => {
  const { cells } = reachable({ room: '식당' }, 1, none);
  assert.deepEqual(cells.sort(), doorsOf('식당').map((d) => `${d.x},${d.y}`).sort());
});

test('출발 방 재입장 불가', () => {
  assert.ok(!reachable({ room: '부엌' }, 12, none).rooms.includes('부엌'));
});

test('막힘', () => {
  const blocked = new Set(doorsOf('부엌').map((d) => `${d.x},${d.y}`));
  assert.deepEqual(reachable({ room: '부엌' }, 12, blocked), { cells: [], rooms: [] });
});
