import { CENTER } from './cards.js';

export const WIDTH = 22;
export const HEIGHT = 22;

// [방, 지도 글자, x, y, 너비, 높이]
export const ROOM_RECTS = [
  ['부엌', 'K', 0, 0, 5, 5], ['식당', 'D', 7, 0, 8, 5], ['마당', 'Y', 17, 0, 5, 5],
  ['게임룸', 'G', 0, 8, 5, 6], [CENTER, 'C', 8, 8, 6, 6], ['거실', 'L', 17, 8, 5, 6],
  ['차고', 'A', 0, 17, 4, 5], ['침실', 'B', 6, 17, 4, 5], ['욕실', 'W', 12, 17, 4, 5],
  ['서재', 'S', 18, 17, 4, 5],
];

export const MAP = Array.from({ length: HEIGHT }, (_, y) =>
  Array.from({ length: WIDTH }, (_, x) => {
    const r = ROOM_RECTS.find(([, , rx, ry, w, h]) => x >= rx && x < rx + w && y >= ry && y < ry + h);
    return r ? r[1] : '.';
  }).join(''));

const doorList = {
  부엌: [[5, 2], [4, 5]],
  식당: [[6, 2], [15, 2], [10, 5]],
  마당: [[16, 2], [17, 5]],
  게임룸: [[5, 10], [2, 7]],
  [CENTER]: [[10, 7], [14, 10], [11, 14], [7, 11]],
  거실: [[16, 11], [19, 14]],
  차고: [[2, 16], [4, 19]],
  침실: [[8, 16], [10, 18]],
  욕실: [[13, 16], [11, 19]],
  서재: [[19, 16], [17, 19]],
};
export const DOORS = Object.entries(doorList)
  .flatMap(([room, cells]) => cells.map(([x, y]) => ({ room, x, y })));

export const isCorridor = (x, y) => MAP[y]?.[x] === '.';

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (x, y) => `${x},${y}`;
const doorsAt = new Map();
for (const d of DOORS) doorsAt.set(key(d.x, d.y), [...(doorsAt.get(key(d.x, d.y)) ?? []), d.room]);

// 방에서 출발하면 문 앞 칸이 첫 칸, 복도에서 출발하면 지금 칸이 0칸.
function starts(pos) {
  if (pos.room) return DOORS.filter((d) => d.room === pos.room).map((d) => ({ x: d.x, y: d.y, used: 1 }));
  return [{ x: pos.x, y: pos.y, used: 0 }];
}

export function reachable(pos, steps, blocked) {
  const cells = new Set();
  const rooms = new Set();
  const path = new Set();
  const walk = (x, y, used) => {
    const k = key(x, y);
    for (const room of doorsAt.get(k) ?? []) if (room !== pos.room) rooms.add(room);
    if (used === steps) {
      if (used > 0) cells.add(k);
      return;
    }
    path.add(k);
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      const n = key(nx, ny);
      if (isCorridor(nx, ny) && !path.has(n) && !blocked.has(n)) walk(nx, ny, used + 1);
    }
    path.delete(k);
  };
  for (const s of starts(pos)) {
    if (s.used <= steps && !(s.used > 0 && blocked.has(key(s.x, s.y)))) walk(s.x, s.y, s.used);
  }
  return { cells: [...cells], rooms: [...rooms] };
}

export function distance(pos, room) {
  if (pos.room === room) return 0;
  let frontier = starts(pos);
  const seen = new Set(frontier.map((s) => key(s.x, s.y)));
  let used = frontier[0]?.used ?? 0;
  while (frontier.length) {
    if (frontier.some((c) => doorsAt.get(key(c.x, c.y))?.includes(room))) return used;
    const next = [];
    for (const c of frontier) {
      for (const [dx, dy] of STEPS) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (isCorridor(x, y) && !seen.has(key(x, y))) {
          seen.add(key(x, y));
          next.push({ x, y });
        }
      }
    }
    frontier = next;
    used++;
  }
  return Infinity;
}
