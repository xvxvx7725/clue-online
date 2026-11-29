import { h } from './dom.js';
import { avatarImage } from './avatars.js';
import { ACHIEVEMENTS, AVATARS } from '../account/records.js';

export const statLine = (summary) => `${summary.played}판 ${summary.wins}승, 승률 ${summary.rate}%, 오답 ${summary.wrong}번`;

export function buildProfile({ profile, summary, onSave }) {
  let avatar = profile.avatar;
  const close = (event) => event.target.closest('dialog').close();
  const nickname = h('input', { maxlength: 12, value: profile.nickname, 'aria-label': '닉네임' });
  const titles = [['', '칭호 없음'], ...summary.titles.map((t) => [t, t])];
  const title = h('select', { 'aria-label': '칭호', value: summary.titles.includes(profile.title) ? profile.title : '' },
    titles.map(([value, label]) => h('option', { value }, label)));

  const picks = AVATARS.map(({ id, needs }) => {
    const locked = !summary.avatars.includes(id);
    const need = ACHIEVEMENTS.find((a) => a.id === needs);
    return h('button', {
      type: 'button', class: 'pick', disabled: locked, 'aria-pressed': String(id === avatar),
      'aria-label': locked ? `잠긴 아바타: ${need.name} 달성` : `아바타 ${id.slice(1)}`,
      onclick: () => {
        avatar = id;
        for (const [other, pick] of AVATARS.map((a, i) => [a.id, picks[i]])) pick.setAttribute('aria-pressed', String(other === id));
      },
    }, avatarImage(id), locked && h('span', null, need.name));
  });

  return h('dialog', { class: 'rulebook profile', 'aria-label': '프로필' },
    h('header', null, h('h2', null, '내 프로필'), h('button', { type: 'button', onclick: close }, '닫기')),
    h('p', { class: 'claim' }, statLine(summary)),
    h('p', { class: 'hint' }, '사람이 2명 이상인 온라인 판만 기록합니다.'),
    h('h3', null, '닉네임과 칭호'),
    h('div', { class: 'row' }, nickname, title),
    h('h3', null, '아바타'),
    h('div', { class: 'picks' }, picks),
    h('button', {
      type: 'button', class: 'primary',
      onclick: (event) => {
        onSave({ nickname: nickname.value, title: title.value || null, avatar });
        close(event);
      },
    }, '저장'),
    h('h3', null, '업적'),
    h('ul', null, ACHIEVEMENTS.map((a) => {
      const done = summary.unlocked.includes(a.id);
      return h('li', { class: `achievement${done ? ' done' : ''}` },
        h('strong', null, `${done ? '✓ ' : ''}${a.name}`), ` ${a.how} → 칭호 "${a.title}"`);
    })));
}
