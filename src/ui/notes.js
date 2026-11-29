import { h } from './dom.js';
import { SUSPECTS, WEAPONS, ROOMS } from '../engine/cards.js';

const CYCLE = ['', '✕', '?', '○'];
const GROUPS = [['용의자', SUSPECTS], ['도구', WEAPONS], ['장소', ROOMS]];

// 추리 노트는 자동으로 채우지 않는다. 내 카드와 본 카드도 직접 지워 나간다.
export function renderNotes(marks, onChange) {
  const row = (card) => {
    const mark = marks[card] ?? '';
    const next = CYCLE[(CYCLE.indexOf(mark) + 1) % CYCLE.length];
    return h('li', { class: mark === '✕' && 'struck' },
      h('span', { class: 'card-name' }, card),
      h('button', {
        class: 'mark', 'aria-label': `${card} 표시: ${mark || '없음'}. 눌러서 바꾸기`,
        onclick: () => onChange({ ...marks, [card]: next }),
      }, mark));
  };
  return h('section', { class: 'panel notes' },
    h('h2', null, '추리 노트'),
    GROUPS.map(([title, cards]) => [h('h3', null, title), h('ul', null, cards.map(row))]));
}
