import { s } from './dom.js';
import { COLORS, PASSAGES, CENTER } from '../engine/cards.js';
import { WIDTH, HEIGHT, ROOM_RECTS, DOORS, isCorridor } from '../engine/board.js';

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

// dest가 있으면 갈 수 있는 칸과 방을 눌러 이동한다.
export function renderBoard(view, dest, onPick) {
  const nodes = [];
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (isCorridor(x, y)) nodes.push(s('rect', { x, y, width: 1, height: 1, class: (x + y) % 2 ? 'tile alt' : 'tile' }));
    }
  }
  for (const [room, , x, y, w, hgt] of ROOM_RECTS) {
    const center = room === CENTER;
    nodes.push(s('rect', { x: x + 0.06, y: y + 0.06, width: w - 0.12, height: hgt - 0.12, class: center ? 'room center' : 'room' }));
    nodes.push(s('text', { x: x + w / 2, y: y + 1.15, class: 'room-name' }, center ? '사건 봉투' : room));
    if (PASSAGES[room]) nodes.push(s('text', { x: x + w / 2, y: y + 1.85, class: 'passage' }, `통로 → ${PASSAGES[room]}`));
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
    weapons.forEach((name, i) => nodes.push(s('text', {
      x: x + (i % 2 ? w * 0.72 : w * 0.28), y: y + hgt - 0.3 - Math.floor(i / 2) * 0.55, class: 'weapon',
    }, name)));
  }

  // 방 안의 말은 한 줄에 놓고, 많으면 조금씩 겹쳐서 도구 이름을 가리지 않게 한다.
  const inRoom = {};
  const crowd = {};
  for (const pos of Object.values(view.tokens)) if (pos.room) crowd[pos.room] = (crowd[pos.room] ?? 0) + 1;
  for (const [suspect, pos] of Object.entries(view.tokens)) {
    let cx;
    let cy;
    if (pos.room) {
      const [, , x, y, w] = ROOM_RECTS.find(([r]) => r === pos.room);
      const i = (inRoom[pos.room] = (inRoom[pos.room] ?? -1) + 1);
      const n = crowd[pos.room];
      const gap = Math.min(1.05, (w - 1.1) / Math.max(n - 1, 1));
      cx = x + w / 2 + (i - (n - 1) / 2) * gap;
      cy = y + 2.65;
    } else {
      cx = pos.x + 0.5;
      cy = pos.y + 0.5;
    }
    const seat = view.seats.find((p) => p.suspect === suspect);
    const mine = seat?.id === view.me;
    nodes.push(s('g', { class: `token${seat ? '' : ' spare'}${mine ? ' mine' : ''}` },
      s('title', null, seat ? `${suspect} — ${seat.name}` : suspect),
      s('circle', { cx, cy, r: mine ? 0.52 : 0.44, fill: COLORS[suspect] }),
      s('text', { x: cx, y: cy + 0.18, class: suspect === '화이트' || suspect === '머스타드' ? 'dark' : '' }, suspect[0])));
  }

  return s('svg', { viewBox: `-0.2 -0.2 ${WIDTH + 0.4} ${HEIGHT + 0.4}`, class: 'board', 'aria-label': '게임판' }, nodes);
}
