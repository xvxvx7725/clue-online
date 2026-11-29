import { s } from './dom.js';
import { COLORS, PASSAGES, CENTER } from '../engine/cards.js';
import { WIDTH, HEIGHT, ROOM_RECTS, DOORS, isCorridor } from '../engine/board.js';
import { artOf } from './art.js';
import { picture } from './cards.js';

const clickable = (props, label, onClick) => ({
  ...props, role: 'button', tabindex: 0, 'aria-label': label,
  onclick: onClick,
  onkeydown: (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  },
});

// 말: 둥근 머리, 잘록한 몸통, 납작한 받침. 가운데가 (0, 0)이다.
const pawn = (color) => [
  s('ellipse', { cx: 0, cy: 0.52, rx: 0.52, ry: 0.13, class: 'shadow' }),
  s('path', { d: 'M-.17-.14C-.17.14-.36.2-.37.34H.37C.36.2.17.14.17-.14Z', fill: color }),
  s('rect', { x: -0.45, y: 0.32, width: 0.9, height: 0.2, rx: 0.09, fill: color }),
  s('ellipse', { cx: 0, cy: -0.12, rx: 0.27, ry: 0.08, fill: color }),
  s('circle', { cx: 0, cy: -0.37, r: 0.27, fill: color }),
  s('ellipse', { cx: -0.09, cy: -0.46, rx: 0.08, ry: 0.06, class: 'shine' }),
];

// dest가 있으면 갈 수 있는 칸과 방을 눌러 이동한다.
export function renderBoard(view, dest, onPick) {
  const nodes = [];
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (isCorridor(x, y)) nodes.push(s('rect', { x, y, width: 1, height: 1, class: (x + y) % 2 ? 'tile alt' : 'tile' }));
    }
  }
  // 이름표: 그림 위에서도 읽히도록 어두운 바탕을 깐다.
  const plate = (cx, y, text, size, className) => {
    const w = text.length * size * 0.92 + size * 0.7;
    return [
      s('rect', { x: cx - w / 2, y: y - size * 0.98, width: w, height: size * 1.32, rx: size * 0.25, class: 'plate' }),
      s('text', { x: cx, y, class: className }, text),
    ];
  };
  for (const [room, , x, y, w, hgt] of ROOM_RECTS) {
    nodes.push(picture(artOf(room), { x, y, width: w, height: hgt }, 'none'));
    nodes.push(s('rect', { x: x + 0.06, y: y + 0.06, width: w - 0.12, height: hgt - 0.12, class: 'room' }));
    nodes.push(...plate(x + w / 2, y + 1.05, room === CENTER ? '사건 봉투' : room, 0.76, 'room-name'));
    if (PASSAGES[room]) nodes.push(...plate(x + w / 2, y + 1.8, `통로 → ${PASSAGES[room]}`, 0.44, 'passage'));
  }
  for (const d of DOORS) {
    // 문: 문 앞 칸과 방 사이의 변에 막대를 그린다.
    const [, , rx, ry, w] = ROOM_RECTS.find(([r]) => r === d.room);
    const side = d.x < rx ? { x: d.x + 0.86, y: d.y + 0.1, width: 0.26, height: 0.8 }
      : d.x >= rx + w ? { x: d.x - 0.12, y: d.y + 0.1, width: 0.26, height: 0.8 }
        : d.y < ry ? { x: d.x + 0.1, y: d.y + 0.86, width: 0.8, height: 0.26 }
          : { x: d.x + 0.1, y: d.y - 0.12, width: 0.8, height: 0.26 };
    nodes.push(s('rect', { ...side, class: 'door' }));
  }

  if (dest) {
    for (const key of dest.cells) {
      const [x, y] = key.split(',').map(Number);
      nodes.push(s('rect', clickable({ x: x + 0.08, y: y + 0.08, width: 0.84, height: 0.84, class: 'go' },
        `복도 ${x + 1}열 ${y + 1}행으로 이동`, () => onPick(key))));
    }
    for (const room of dest.rooms) {
      const [, , x, y, w, hgt] = ROOM_RECTS.find(([r]) => r === room);
      nodes.push(s('rect', clickable({ x: x + 0.15, y: y + 0.15, width: w - 0.3, height: hgt - 0.3, class: 'go room-go' },
        `${room}(으)로 이동`, () => onPick(room))));
    }
  }

  for (const [room, , x, y, w, hgt] of ROOM_RECTS) {
    const weapons = Object.entries(view.weapons).filter(([, r]) => r === room).map(([name]) => name);
    const gap = Math.min(1.35, (w - 1.1) / Math.max(weapons.length - 1, 1));
    weapons.forEach((name, i) => {
      const cx = x + w / 2 + (i - (weapons.length - 1) / 2) * gap;
      const cy = y + hgt - 1.05;
      nodes.push(s('g', { class: 'weapon' },
        s('title', null, name),
        s('circle', { cx, cy, r: 0.56 }),
        picture(artOf(name), { x: cx - 0.43, y: cy - 0.43, width: 0.86, height: 0.86 }, 'xMidYMid meet'),
        // 많이 모이면 이름이 겹치므로 위아래로 번갈아 적는다.
        plate(cx, y + hgt - (gap < 1.2 && i % 2 ? 1.75 : 0.18), name, 0.4, 'weapon-name')));
    });
  }

  // 방 안의 말은 한 줄에 놓고, 많으면 조금씩 겹쳐서 놓는다.
  const inRoom = {};
  const crowd = {};
  for (const pos of Object.values(view.tokens)) if (pos.room) crowd[pos.room] = (crowd[pos.room] ?? 0) + 1;
  Object.entries(view.tokens).forEach(([suspect, pos]) => {
    let cx;
    let cy;
    if (pos.room) {
      const [, , x, y, w] = ROOM_RECTS.find(([r]) => r === pos.room);
      const i = (inRoom[pos.room] = (inRoom[pos.room] ?? -1) + 1);
      const n = crowd[pos.room];
      const gap = Math.min(1.15, (w - 1.2) / Math.max(n - 1, 1));
      cx = x + w / 2 + (i - (n - 1) / 2) * gap;
      cy = y + 2.75;
    } else {
      cx = pos.x + 0.5;
      cy = pos.y + 0.5;
    }
    const seat = view.seats.find((p) => p.suspect === suspect);
    const mine = seat?.id === view.me;
    nodes.push(s('g', {
      class: `token${seat ? '' : ' spare'}${mine ? ' mine' : ''}`,
      transform: `translate(${cx} ${cy}) scale(${mine ? 1.1 : 0.92})`,
    },
    s('title', null, seat ? `${suspect} — ${seat.name}` : suspect),
    pawn(COLORS[suspect])));
  });

  return s('svg', { viewBox: `-0.2 -0.2 ${WIDTH + 0.4} ${HEIGHT + 0.4}`, class: 'board', 'aria-label': '게임판' }, nodes);
}
