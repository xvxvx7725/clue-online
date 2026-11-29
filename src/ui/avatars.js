import { h } from './dom.js';
import { tokenOf } from './art.js';
import { avatar } from './cards.js';
import { PIECES } from '../engine/cards.js';

// 아바타 그림을 받으면 여기에 { d1: './assets/avatar_d1.webp', ... } 로 등록한다.
const AVATAR_ART = {};

// 그림이 없는 동안은 탐정말 그림을 임시로 쓴다.
export function avatarImage(id, color) {
  const index = Number(id?.slice(1) ?? 1) - 1;
  const art = AVATAR_ART[id];
  return h('img', {
    class: `avatar account${art ? '' : ` placeholder p${index + 1}`}`,
    src: art ?? tokenOf(PIECES[index % PIECES.length]),
    alt: '',
    'data-color': color,
  });
}

// 계정으로 들어온 사람은 아바타, 손님과 봇은 말 그림
export const seatAvatar = (seat) => (seat.avatar ? avatarImage(seat.avatar, seat.color) : avatar(seat.color));
