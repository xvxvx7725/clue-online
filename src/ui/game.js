import { h } from './dom.js';
import { renderBoard } from './board-view.js';
import { renderNotes } from './notes.js';
import { cardTile } from './cards.js';
import { seatAvatar } from './avatars.js';
import { ACHIEVEMENTS } from '../account/records.js';
import { createChat } from './chat.js';
import { listMessages, canChat } from '../chat.js';
import { SCREENS, resultOf } from './art.js';
import { SUSPECTS, WEAPONS, ROOMS, CENTER, PASSAGES } from '../engine/cards.js';
import { viewFromRoom } from '../store/codec.js';

const DICE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export function createGameScreen(root, { store, code, local, guard, onLeave, willLose = () => false, earned = () => [] }) {
  let room = null;
  let signature = '';
  let ui = { version: 0, pick: {}, confirm: null, sent: false };
  let marks = null;
  const closed = new Set(); // 닫은 결과창
  let confirmLeave = false; // 나가면 패배인 판에서는 한 번 더 묻는다.
  let confirmTimer = null;
  let disposed = false; // 방을 떠난 뒤에는 다시 그리지 않는다.
  // 화면 뼈대는 한 번만 만들고 칸 안만 갈아끼운다. 채팅 칸은 떼어내지 않는다.
  let frame = null;
  let talking = false; // 채팅 탭을 보고 있는지
  const chat = local ? null : createChat({ uid: store.uid, send: guard((text) => store.sendChat(code, text)) });
  chat?.setVisible(false);
  let dialog = null; // 봇이 움직여 화면을 다시 그려도 같은 결과창을 계속 쓴다.

  const redraw = () => {
    signature = '';
    update(room);
  };

  const send = guard(async (action) => {
    if (ui.sent) return;
    ui.sent = true;
    redraw();
    try {
      await store.sendAction(code, { v: room.public.version, ...action });
    } catch (error) {
      ui.sent = false;
      redraw();
      throw error;
    }
  });

  const saveNotes = guard(async (next) => {
    marks = next;
    redraw();
    const filled = Object.fromEntries(Object.entries(next).filter(([, v]) => v));
    await store.update(code, { [`notes/${store.uid}`]: Object.keys(filled).length ? filled : null });
  });

  function update(next) {
    if (disposed) return;
    room = next;
    if (!room?.public) return;
    updateChat();
    const mine = room.public.order && Object.values(room.public.order).includes(store.uid);
    if (!mine) {
      root.replaceChildren(h('section', { class: 'sheet' },
        h('p', null, '이번 판에는 자리가 없습니다.'),
        h('button', { onclick: onLeave }, '첫 화면으로')));
      return;
    }
    // 내 자료가 아직 안 왔으면 기다린다.
    if (!room.hands?.[store.uid]) return;
    marks ??= room.notes?.[store.uid] ?? {};
    const sig = JSON.stringify([room.public.version, room.hands[store.uid], room.private?.[store.uid], room.presence, room.meta, marks, ui.pick, ui.confirm, ui.sent, [...closed], earned(), confirmLeave]);
    if (sig === signature) return;
    if (room.public.version !== ui.version) {
      ui = { version: room.public.version, pick: {}, confirm: null, sent: false };
    }
    signature = sig;
    draw(viewFromRoom(room, store.uid));
  }

  function draw(view) {
    const seatOf = (id) => view.seats.find((p) => p.id === id);
    const nameOf = (id) => (id === view.me ? '나' : seatOf(id)?.name ?? '?');
    const { turn, legal } = view;
    const away = (id) => !seatOf(id).isBot && room.presence?.[id]?.online === false;

    const choose = (action) => {
      if (action === CENTER) {
        ui.confirm = 'center';
        redraw();
      } else send({ type: 'move', to: action });
    };

    const log = h('ol', { class: 'log' }, describeLog(view, nameOf).map((line) => h('li', null, line)));
    const previous = root.querySelector('.log');
    const atBottom = !previous || previous.scrollHeight - previous.scrollTop - previous.clientHeight < 8;
    const scroll = previous?.scrollTop ?? 0;

    frame ??= buildFrame();
    updateChat();
    frame.head.replaceChildren(h('header', null,
      h('span', { class: 'brand' }, '클루'),
      h('ul', { class: 'players', 'aria-label': '진행 순서' }, view.order.map((id) => h('li', {
        class: [turn.seat === id && turn.phase !== 'over' && 'now', view.eliminated[id] && 'out'].filter(Boolean).join(' '),
      },
      seatAvatar(seatOf(id)),
      `${nameOf(id)} (${seatOf(id).color}, `,
      h('img', { class: 'back', src: SCREENS.cardBack, alt: '카드' }),
      `${view.handCounts[id]}장)`,
      view.eliminated[id] && ' 탈락', away(id) && ' 끊김',
      seatOf(id).title && h('span', { class: 'title-badge' }, seatOf(id).title)))),
      h('span', { class: 'code-small' }, local ? '혼자 연습' : `방 ${code}`),
      h('button', {
        class: 'quiet',
        onclick: () => {
          if (!willLose() || confirmLeave) return onLeave();
          confirmLeave = true;
          // 두 번째 누름이 없으면 원래 단추로 돌아간다.
          confirmTimer = setTimeout(() => { confirmLeave = false; redraw(); }, 4000);
          return redraw();
        },
      }, confirmLeave && willLose() ? '정말 나가기 (패배)' : '나가기')));
    frame.board.replaceChildren(renderBoard(view, legal.types.includes('move') && !ui.sent && !ui.confirm ? legal.dest : null, choose));
    frame.top.replaceChildren(
      h('section', { class: 'panel actions', 'aria-live': 'polite' }, ...[actions(view, nameOf)].flat(Infinity).filter(Boolean)),
      h('section', { class: 'panel' },
        h('h2', null, '내 카드'),
        h('ul', { class: 'cards' }, view.hand.map((c) => cardTile(c))),
        ...(view.publicCards.length > 0 ? [h('h2', null, '모두에게 공개된 카드'),
          h('ul', { class: 'cards open' }, view.publicCards.map((c) => cardTile(c)))] : [])));
    frame.log.replaceChildren(log);
    frame.notes.replaceChildren(renderNotes(marks, saveNotes));
    const result = resultDialog(view, nameOf);
    // 같은 결과창은 다시 끼우지 않는다.
    if (frame.shown !== result) {
      frame.shown = result;
      frame.over.replaceChildren(...(result ? [result] : []));
    }
    log.scrollTop = atBottom ? log.scrollHeight : scroll;
  }

  function buildFrame() {
    const slot = () => h('div', { class: 'slot' });
    const parts = { head: slot(), board: slot(), top: slot(), log: slot(), notes: slot(), over: slot(), shown: null };
    const tab = (label, forChat) => h('button', {
      type: 'button', class: 'tab', 'aria-pressed': String(talking === forChat),
      onclick: () => showTalk(forChat),
    }, label);
    if (chat) {
      parts.logTab = tab('기록', false);
      parts.chatTab = tab('채팅', true);
      chat.node.hidden = true;
    }
    root.replaceChildren(h('div', { class: 'game' },
      parts.head,
      parts.board,
      h('div', { class: 'side' },
        parts.top,
        h('section', { class: 'panel log-panel' },
          chat ? h('div', { class: 'tabs' }, parts.logTab, parts.chatTab) : h('h2', null, '기록'),
          parts.log,
          chat?.node)),
      parts.notes,
      parts.over));
    return parts;
  }

  function showTalk(next) {
    talking = next;
    chat.setVisible(next);
    chat.node.hidden = !next;
    frame.log.hidden = next;
    frame.logTab.setAttribute('aria-pressed', String(!next));
    frame.chatTab.setAttribute('aria-pressed', String(next));
    updateChat();
  }

  function updateChat() {
    if (!chat || !room?.public) return;
    const people = Object.fromEntries(Object.values(room.public.seats).map((p) => [p.id, { name: p.name, color: p.color }]));
    chat.update({ messages: listMessages(room), people, canSend: canChat(room, store.uid) });
    if (frame) frame.chatTab.textContent = chat.unread() ? `채팅 (${chat.unread()})` : '채팅';
  }

  // 게임 종료와 탈락은 판 위에 크게 알린다. 닫으면 판을 볼 수 있다.
  function resultDialog(view, nameOf) {
    const result = resultOf(view);
    if (!result || closed.has(result.key)) return null;
    const key = `${result.key}:${earned().join()}`;
    if (dialog?.key !== key) dialog = { key, node: buildDialog(view, nameOf, result) };
    return dialog.node;
  }

  function buildDialog(view, nameOf, result) {
    const over = result.key === 'over';
    const solution = over ? view.reveal.solution : view.accusation.solution;
    const title = !over ? '틀렸습니다. 탈락했습니다.'
      : !view.winner ? '아무도 맞히지 못했습니다'
        : view.winner === view.me ? '정답입니다. 이겼습니다!' : `${nameOf(view.winner)} 승리`;
    return h('div', { class: 'overlay' },
      h('section', { class: 'result', role: 'dialog', 'aria-label': title },
        h('img', { class: 'scene', src: result.art, alt: '' }),
        h('h2', null, title),
        !over && h('p', { class: 'hint' }, '정답은 나에게만 보입니다. 카드는 계속 보여줘야 합니다.'),
        h('div', { class: 'answer' },
          h('img', { class: 'envelope', src: SCREENS.envelope, alt: '사건 봉투' }),
          h('ul', { class: 'cards solution' }, [solution.suspect, solution.weapon, solution.room].map((c) => cardTile(c)))),
        earned().length > 0 && h('ul', { class: 'earned' }, earned().map((id) => {
          const a = ACHIEVEMENTS.find((x) => x.id === id);
          return h('li', null, `새 업적: ${a.name} (칭호 "${a.title}")`);
        })),
        h('div', { class: 'buttons' },
          h('button', { onclick: () => { closed.add(result.key); redraw(); } }, '판 보기'),
          over && h('button', { class: 'primary', onclick: onLeave }, '새 게임'))));
  }

  function chips(key, options, label) {
    return h('fieldset', null, h('legend', null, label),
      options.map((option) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(ui.pick[key] === option),
        onclick: () => {
          ui.pick = { ...ui.pick, [key]: option };
          ui.confirm = null;
          redraw();
        },
      }, option)));
  }

  function actions(view, nameOf) {
    const { turn, suggestion, legal, winner } = view;
    const said = suggestion && h('p', { class: 'claim' },
      `${nameOf(suggestion.by)}의 추리: ${suggestion.suspect}, ${suggestion.weapon}, ${suggestion.room}`);
    const dice = turn.dice && h('p', { class: 'dice' },
      turn.dice.map((d) => h('span', null, DICE[d - 1])), ` ${turn.dice[0] + turn.dice[1]}`);

    if (turn.phase === 'over') {
      const { solution, hands } = view.reveal;
      return [
        h('h2', null, winner ? (winner === view.me ? '정답입니다. 이겼습니다!' : `${nameOf(winner)} 승리`) : '아무도 맞히지 못했습니다'),
        h('p', { class: 'claim' }, `정답: ${solution.suspect}, ${solution.weapon}, ${solution.room}`),
        h('ul', { class: 'cards solution' }, [solution.suspect, solution.weapon, solution.room].map((c) => cardTile(c))),
        h('ul', { class: 'reveal' }, view.order.map((id) => h('li', null, `${nameOf(id)}: ${hands[id].join(', ')}`))),
        h('button', { class: 'primary', onclick: onLeave }, '새 게임'),
      ];
    }
    const answer = view.accusation?.solution;
    const out = view.eliminated[view.me] && [
      h('p', { class: 'hint' }, '탈락했습니다. 카드는 계속 보여줘야 합니다.'),
      answer && h('p', { class: 'claim' }, `정답(나에게만 보임): ${answer.suspect}, ${answer.weapon}, ${answer.room}`),
    ];
    if (ui.sent) return [h('p', null, '반영하는 중…'), said];

    if (legal.types.includes('show')) {
      return [h('h2', null, '보여줄 카드를 고르세요'), said,
        h('p', { class: 'hint' }, `${nameOf(suggestion.by)}에게만 보입니다.`),
        legal.matches.map((card) => h('button', { class: 'primary', onclick: () => send({ type: 'show', card }) }, `${card} 보여주기`)), out];
    }
    if (turn.seat !== view.me) {
      const waiting = turn.phase === 'disprove'
        ? `${nameOf(suggestion.asking)}의 카드 확인을 기다리는 중`
        : `${nameOf(turn.seat)}의 차례`;
      // 남이 카드를 받는 장면은 뒷면만 보여준다.
      const passed = turn.phase === 'result' && suggestion.shownBy
        && h('div', { class: 'passed' }, h('img', { class: 'back', src: SCREENS.cardBack, alt: '뒤집힌 카드' }),
          `${nameOf(suggestion.shownBy)} → ${nameOf(suggestion.by)}`);
      return [h('h2', null, waiting), dice, said, passed, out];
    }
    if (ui.confirm === 'center') {
      return [h('h2', null, '중앙에 들어갈까요?'),
        h('img', { class: 'envelope', src: SCREENS.envelope, alt: '' }),
        h('p', null, '들어가면 바로 정답을 선언해야 합니다. 틀리면 탈락합니다.'),
        h('button', { class: 'danger', onclick: () => send({ type: 'move', to: CENTER }) }, '들어가기'),
        h('button', { onclick: () => { ui.confirm = null; redraw(); } }, '돌아가기')];
    }
    if (turn.phase === 'start') {
      const here = view.tokens[view.seats.find((p) => p.id === view.me).color].room;
      const labels = {
        roll: '주사위 굴리기',
        passage: `비밀 통로로 ${PASSAGES[here]} 가기`,
        pass: '머무르고 차례 넘기기',
      };
      return [h('h2', null, '내 차례'),
        legal.types.map((type) => h('button', { class: type === 'roll' ? 'primary' : '', onclick: () => send({ type }) }, labels[type]))];
    }
    if (turn.phase === 'move') return [h('h2', null, '이동할 곳을 누르세요'), dice, h('p', { class: 'hint' }, '게임판에 표시된 칸이나 방으로 갈 수 있습니다.')];
    if (turn.phase === 'suggest') {
      const here = view.tokens[view.seats.find((p) => p.id === view.me).color].room;
      const ready = ui.pick.suspect && ui.pick.weapon;
      return [h('h2', null, `${here}에서 추리`),
        chips('suspect', SUSPECTS, '누가'), chips('weapon', WEAPONS, '무엇으로'),
        h('button', {
          class: 'primary', disabled: !ready,
          onclick: () => send({ type: 'suggest', suspect: ui.pick.suspect, weapon: ui.pick.weapon }),
        }, '추리하기')];
    }
    if (turn.phase === 'disprove') return [h('h2', null, `${nameOf(suggestion.asking)}의 카드 확인을 기다리는 중`), said];
    if (turn.phase === 'result') {
      // 온라인에서는 받은 카드가 공개 상태보다 조금 늦게 올 수 있다.
      const last = view.seen.at(-1);
      const shown = suggestion.shownBy && last?.from === suggestion.shownBy ? last : null;
      const title = !suggestion.shownBy ? '아무도 보여주지 못했습니다'
        : shown ? `${nameOf(shown.from)}가 보여준 카드` : '카드를 받는 중…';
      return [h('h2', null, title),
        shown && cardTile(shown.card, 'div'), said,
        h('button', { class: 'primary', onclick: () => send({ type: 'ack' }) }, '확인')];
    }
    // accuse
    const ready = ui.pick.suspect && ui.pick.weapon && ui.pick.room;
    return [h('h2', null, '정답 선언'),
      chips('suspect', SUSPECTS, '누가'), chips('weapon', WEAPONS, '무엇으로'), chips('room', ROOMS, '어디서'),
      ui.confirm === 'accuse'
        ? [h('p', { class: 'claim' }, `${ui.pick.suspect}, ${ui.pick.weapon}, ${ui.pick.room}. 되돌릴 수 없습니다.`),
          h('button', {
            class: 'danger',
            onclick: () => send({ type: 'accuse', suspect: ui.pick.suspect, weapon: ui.pick.weapon, room: ui.pick.room }),
          }, '이대로 선언')]
        : h('button', { class: 'danger', disabled: !ready, onclick: () => { ui.confirm = 'accuse'; redraw(); } }, '선언하기')];
  }

  function dispose() {
    disposed = true;
    clearTimeout(confirmTimer);
  }

  return { update, dispose };
}

function describeLog(view, nameOf) {
  let received = 0; // 내가 받은 카드는 기록 순서와 seen 순서가 같다.
  return view.log.map((e) => {
    const who = e.seat ? nameOf(e.seat) : '';
    switch (e.t) {
      case 'roll': return `${who}: 주사위 ${e.dice[0]} + ${e.dice[1]}`;
      case 'move': return `${who}: ${e.via === 'passage' ? '비밀 통로로 ' : ''}${e.to.includes(',') ? '복도' : e.to}(으)로 이동`;
      case 'suggest': return `${who}의 추리: ${e.suspect}, ${e.weapon}, ${e.room}`;
      case 'none': return `${who}: 없음`;
      case 'showed': {
        const card = e.to === view.me ? view.seen[received++]?.card : null;
        return `${who} → ${nameOf(e.to)}: 카드 한 장 보여줌${card ? ` (${card})` : ''}`;
      }
      case 'unrefuted': return '아무도 보여주지 못함';
      case 'accuse': return `${who}의 선언: ${e.suspect}, ${e.weapon}, ${e.room} — ${e.correct ? '정답' : '오답, 탈락'}`;
      case 'skip': return `${who}: 연결이 끊겨 차례를 넘김`;
      default: return e.winner ? `${nameOf(e.winner)} 승리` : '승자 없이 종료';
    }
  });
}
