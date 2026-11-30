import { h } from './dom.js';
import { PIECES } from '../engine/cards.js';
import { seatAvatar } from './avatars.js';
import { canStart, freeColor, nextBotId } from '../host/rules.js';
import { startGame } from '../host/host.js';

export function renderLobby(root, { room, store, code, local, guard, notify, onLeave, chatNode }) {
  const host = room.meta.hostUid === store.uid;
  const seats = Object.entries(room.seats ?? {}).sort(([, a], [, b]) => a.joinedAt - b.joinedAt);
  const check = canStart(room.seats);
  const set = guard((id, seat) => store.update(code, { [`seats/${id}`]: seat }));

  const row = ([id, seat]) => {
    const mine = id === store.uid;
    const editable = mine || (host && seat.isBot);
    const away = room.presence?.[id]?.online === false;
    return h('li', null,
      PIECES.includes(seat.color) && seatAvatar(seat),
      h('strong', null, seat.name),
      seat.title && h('span', { class: 'title-badge' }, seat.title),
      h('span', { class: 'tags' }, [mine && '나', id === room.meta.hostUid && '방장', away && '연결 끊김'].filter(Boolean).join(', ')),
      h('select', {
        'aria-label': `${seat.name} 말 색`, disabled: !editable, value: seat.color ?? '',
        onchange: (e) => set(id, { ...seat, color: e.target.value }),
      }, PIECES.map((color) => h('option', { value: color }, `${color} 탐정`))),
      seat.isBot && h('select', {
        'aria-label': `${seat.name} 난이도`, disabled: !host, value: seat.level,
        onchange: (e) => set(id, { ...seat, level: e.target.value }),
      }, h('option', { value: 'normal' }, '보통'), h('option', { value: 'hard' }, '어려움')),
      seat.isBot && host && h('button', { class: 'quiet', onclick: () => set(id, null) }, '빼기'));
  };

  const addBot = () => {
    const id = nextBotId(room.seats);
    set(id, { name: `봇 ${id.split('-')[1]}`, color: freeColor(room.seats), isBot: true, level: 'normal', joinedAt: store.now() });
  };
  const copy = guard(async () => {
    const url = new URL(location.href);
    url.searchParams.set('room', code);
    await navigator.clipboard.writeText(url.href);
    notify('초대 링크를 복사했습니다.');
  });

  // 채팅 칸은 그대로 두고 대기실 칸만 다시 그린다.
  let screen = root.querySelector('.lobby-screen');
  if (!screen) {
    screen = h('div', { class: 'lobby-screen' }, h('div', { class: 'slot' }),
      chatNode && h('section', { class: 'sheet talk' }, h('h2', null, '채팅'), chatNode));
    root.replaceChildren(screen);
  }
  screen.children[0].replaceChildren(h('section', { class: 'sheet lobby' },
    h('h1', null, local ? '혼자 연습' : '대기실'),
    !local && h('p', { class: 'room-code' }, '방 코드 ', h('b', null, code), ' ', h('button', { class: 'quiet', onclick: copy }, '초대 링크 복사')),
    h('ul', { class: 'seats' }, seats.map(row)),
    host && h('button', { disabled: seats.length >= 6, onclick: addBot }, '봇 추가'),
    host
      ? h('button', { class: 'primary', disabled: !check.ok, onclick: guard(() => startGame(store, code, room)) }, '게임 시작')
      : h('p', { class: 'hint' }, '방장이 시작하기를 기다리는 중입니다.'),
    !check.ok && h('p', { class: 'hint' }, check.reason),
    h('button', { class: 'quiet', onclick: onLeave }, '나가기')));
}
