import { h } from './dom.js';
import { cleanMessage, CHAT_LIMIT } from '../chat.js';

const GAP = 700; // 연속 전송 최소 간격(ms)

// 입력 중인 글(특히 한글 조합)이 끊기지 않도록 한 번 만든 칸을 계속 쓴다.
export function createChat({ uid, send, now = Date.now }) {
  let allowed = true;
  let visible = true;
  let last = -Infinity;
  let seen = null; // 이미 본 글. 처음 받기 전에는 null
  let unread = 0;
  let signature = '';

  const list = h('ol', { class: 'chat-list', 'aria-live': 'polite' });
  const input = h('input', {
    class: 'chat-input', maxlength: CHAT_LIMIT, 'aria-label': '채팅 입력', autocomplete: 'off',
    onkeydown: (event) => {
      // 한글을 조합하는 중의 Enter는 글자를 확정할 뿐이다.
      if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
    },
  });
  const button = h('button', { type: 'submit' }, '보내기');
  const form = h('form', {
    class: 'chat-form',
    onsubmit: async (event) => {
      event.preventDefault();
      const written = input.value;
      const text = cleanMessage(written);
      if (!allowed || !text || now() - last < GAP) return;
      last = now();
      input.value = '';
      try {
        await send(text);
      } catch (error) {
        if (!input.value) input.value = written;
        throw error;
      }
    },
  }, input, button);

  function setAllowed(next) {
    allowed = next;
    input.disabled = !next;
    button.disabled = !next;
    input.placeholder = next ? '메시지 입력' : '탈락한 동안에는 보낼 수 없습니다';
  }
  setAllowed(true);

  return {
    node: h('div', { class: 'chat' }, list, form),
    unread: () => unread,
    setVisible(next) {
      visible = next;
      if (next) {
        unread = 0;
        list.scrollTop = list.scrollHeight;
      }
    },
    update({ messages, people, canSend }) {
      if (canSend !== allowed) setAllowed(canSend);
      if (seen && !visible) unread += messages.filter((m) => !seen.has(m.id) && m.uid !== uid).length;
      seen = new Set(messages.map((m) => m.id));
      const next = JSON.stringify([messages.map((m) => m.id), people]);
      if (next === signature) return;
      signature = next;
      const atBottom = !(list.scrollHeight - list.scrollTop - list.clientHeight >= 8);
      list.replaceChildren(...messages.map((m) => {
        const who = people[m.uid];
        return h('li', { class: m.uid === uid ? 'mine' : '' },
          h('strong', { 'data-color': who?.color }, who?.name ?? '나간 사람'), ' ', m.text);
      }));
      if (atBottom) list.scrollTop = list.scrollHeight;
    },
  };
}
