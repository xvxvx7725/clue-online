import { h } from './dom.js';
import { SCREENS } from './art.js';
import { buildRulebook } from './rulebook.js';

export function renderHome(root, { name, code, online, onCreate, onJoin, onPractice }) {
  const nameInput = h('input', { id: 'name', maxlength: 12, placeholder: '손님', value: name, autocomplete: 'nickname' });
  const codeInput = h('input', { id: 'code', maxlength: 6, placeholder: 'ABC234', value: code, autocomplete: 'off', class: 'code' });
  const join = (event) => {
    event.preventDefault();
    const value = codeInput.value.trim().toUpperCase();
    if (value) onJoin(nameInput.value, value);
    else codeInput.focus();
  };

  const rulebook = buildRulebook();

  root.replaceChildren(h('div', { class: 'title-screen', style: `background-image:url(${SCREENS.title})` }, h('section', { class: 'sheet home' },
    h('h1', null, '클루'),
    h('p', { class: 'lead' }, '누가, 무엇으로, 어디서. 가장 먼저 알아내는 사람이 이깁니다.'),
    h('label', { for: 'name' }, '닉네임'),
    nameInput,
    h('button', { class: 'primary', disabled: !online, onclick: () => onCreate(nameInput.value) }, '방 만들기'),
    h('form', { class: 'join', onsubmit: join },
      h('label', { for: 'code' }, '방 코드'),
      codeInput,
      h('button', { type: 'submit', disabled: !online }, '입장')),
    !online && h('p', { class: 'hint' }, 'Firebase 설정이 없어 온라인 대전은 꺼져 있습니다. 설정 방법은 README에 있습니다.'),
    h('button', { class: online ? '' : 'primary', onclick: () => onPractice(nameInput.value) }, '혼자 연습 (봇과 하기)'),
    h('p', { class: 'hint' }, '혼자 연습은 새로고침하면 사라집니다.'),
    h('button', { type: 'button', class: 'quiet', onclick: () => rulebook.showModal() }, '룰북 보기')),
    rulebook));
}
