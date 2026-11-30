import { h } from './dom.js';
import { SCREENS } from './art.js';
import { buildRulebook } from './rulebook.js';
import { avatarImage } from './avatars.js';
import { statLine } from './profile.js';

export function renderHome(root, {
  name, code, online, onCreate, onJoin, onPractice, onSignIn, onSignUp, onSignOut, onProfile,
}) {
  const nameInput = h('input', { id: 'name', maxlength: 12, placeholder: '손님', value: name, autocomplete: 'nickname' });
  const nameField = h('div', { class: 'field' }, h('label', { for: 'name' }, '닉네임'), nameInput);
  const accountBox = h('div', { class: 'account-box' });
  let nickname = null; // 로그인했으면 계정 닉네임
  const myName = () => nickname ?? nameInput.value;

  const codeInput = h('input', { id: 'code', maxlength: 6, placeholder: 'ABC234', value: code, autocomplete: 'off', class: 'code' });
  const join = (event) => {
    event.preventDefault();
    const value = codeInput.value.trim().toUpperCase();
    if (value) onJoin(myName(), value);
    else codeInput.focus();
  };
  const rulebook = buildRulebook();

  // 입력한 아이디가 남도록 로그인 칸은 한 번만 만든다.
  const idInput = h('input', { id: 'account-id', maxlength: 16, placeholder: '아이디 (영문·숫자 4~16자)', autocomplete: 'username', 'aria-label': '아이디' });
  const passwordInput = h('input', { type: 'password', placeholder: '비밀번호 (6자 이상)', autocomplete: 'current-password', 'aria-label': '비밀번호' });
  const loginForm = h('form', {
    class: 'login',
    onsubmit: (event) => {
      event.preventDefault();
      onSignIn(idInput.value, passwordInput.value);
    },
  },
  h('p', { class: 'claim' }, '회원가입 또는 로그인해야 게임할 수 있습니다.'),
  idInput, passwordInput,
  h('button', { type: 'submit', class: 'primary' }, '로그인'),
  h('p', { class: 'hint' }, '처음이라면 아이디와 비밀번호를 정하고, 게임에서 쓸 닉네임을 적어 가입하세요.'),
  nameField,
  h('button', { type: 'button', onclick: () => onSignUp(idInput.value, passwordInput.value, nameInput.value) }, '회원가입'),
  h('p', { class: 'hint' }, '비밀번호 찾기는 없습니다.'));

  // 계정 상태가 늦게 와도 입력 중인 칸은 그대로 두고 계정 부분만 바꾼다.
  function setAccount({ state, profile, summary, message, signedIn }) {
    nickname = state === 'in' ? profile.nickname : null;
    // 계정 기능이 없는 설치(off)는 예외로 둔다.
    play.hidden = !(state === 'in' || state === 'off' || (state === 'error' && signedIn));
    if (state === 'in') {
      accountBox.replaceChildren(h('div', { class: 'profile-card' },
        avatarImage(profile.avatar),
        h('div', null,
          h('strong', null, profile.nickname), profile.title && h('span', { class: 'title-badge' }, profile.title),
          h('p', { class: 'hint' }, statLine(summary))),
        h('div', { class: 'row' },
          h('button', { type: 'button', onclick: onProfile }, '프로필'),
          h('button', { type: 'button', class: 'quiet', onclick: onSignOut }, '로그아웃'))));
    } else if (state === 'guest') {
      accountBox.replaceChildren(loginForm);
    } else if (state === 'loading') {
      accountBox.replaceChildren(h('p', { class: 'hint' }, '계정을 확인하는 중…'));
    } else if (state === 'error') {
      accountBox.replaceChildren(h('p', { class: 'hint' }, message), signedIn
        ? h('button', { type: 'button', onclick: onSignOut }, '로그아웃')
        : loginForm);
    } else {
      accountBox.replaceChildren();
    }
  }

  const play = h('div', { class: 'play' },
    h('button', { class: 'primary', disabled: !online, onclick: () => onCreate(myName()) }, '방 만들기'),
    h('form', { class: 'join', onsubmit: join },
      h('label', { for: 'code' }, '방 코드'),
      codeInput,
      h('button', { type: 'submit', disabled: !online }, '입장')),
    !online && h('p', { class: 'hint' }, 'Firebase 설정이 없어 온라인 대전은 꺼져 있습니다. 설정 방법은 README에 있습니다.'),
    h('button', { class: online ? '' : 'primary', onclick: () => onPractice(myName()) }, '혼자 연습 (봇과 하기)'),
    h('p', { class: 'hint' }, '혼자 연습은 새로고침하면 사라집니다.'));
  play.hidden = true; // 계정 상태를 알려주기 전에는 감춘다.

  root.replaceChildren(h('div', { class: 'title-screen', style: `background-image:url(${SCREENS.title})` }, h('section', { class: 'sheet home' },
    h('h1', null, '클루'),
    h('p', { class: 'lead' }, '누가, 무엇으로, 어디서. 가장 먼저 알아내는 사람이 이깁니다.'),
    accountBox,
    play,
    h('button', { type: 'button', class: 'quiet', onclick: () => rulebook.showModal() }, '룰북 보기')),
    rulebook));
  return { setAccount };
}
