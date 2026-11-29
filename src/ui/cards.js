import { h, s } from './dom.js';
import { SUSPECTS, WEAPONS, COLORS } from '../engine/cards.js';
import { artOf, faceOf } from './art.js';

// 이미지의 일부만 보여준다. 게임판 안에 넣을 때는 props로 위치와 크기를 준다.
export function picture({ src, width, height, crop }, props = {}, fit = 'xMidYMid slice') {
  return s('svg', {
    viewBox: `${crop.x} ${crop.y} ${crop.w} ${crop.h}`, preserveAspectRatio: fit, 'aria-hidden': 'true', ...props,
  }, s('image', { href: src, width, height }));
}

const kindOf = (card) => (SUSPECTS.includes(card) ? 'suspect' : WEAPONS.includes(card) ? 'weapon' : 'room');

export const avatar = (suspect) => picture(faceOf(suspect), { class: 'avatar', style: `border-color:${COLORS[suspect]}` });

// 초상은 칸을 채우고, 도구와 방은 전체가 보이게 넣는다.
export const cardTile = (card, tag = 'li') => h(tag, { class: `card kind-${kindOf(card)}` },
  picture(artOf(card), { class: 'art' }, kindOf(card) === 'suspect' ? 'xMidYMid slice' : 'xMidYMid meet'),
  h('span', null, card));
