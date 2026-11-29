import { h } from './dom.js';
import { SUSPECTS, WEAPONS, ROOMS } from '../engine/cards.js';

const CYCLE = ['', '✕', '?', '○'];
const GROUPS = [['용의자', SUSPECTS], ['도구', WEAPONS], ['장소', ROOMS]];

export function renderNotes(view, marks, nameOf, onChange) {
  const row = (card) => {
    const seen = view.seen.find((x) => x.card === card);
    const auto = view.hand.includes(card) ? '내 카드'
      : view.publicCards.includes(card) ? '공개'
        : seen ? `${nameOf(seen.from)}` : null;
    const mark = marks[card] ?? '';
    const next = CYCLE[(CYCLE.indexOf(mark) + 1) % CYCLE.length];
    return h('li', { class: auto ? 'known' : '' },
      h('span', { class: 'card-name' }, card),
      auto
        ? h('span', { class: 'auto' }, auto)
        : h('button', {
          class: 'mark', 'aria-label': `${card} 표시: ${mark || '없음'}. 눌러서 바꾸기`,
          onclick: () => onChange({ ...marks, [card]: next }),
        }, mark));
  };
  return h('section', { class: 'panel notes' },
    h('h2', null, '추리 노트'),
    GROUPS.map(([title, cards]) => [h('h3', null, title), h('ul', null, cards.map(row))]));
}
