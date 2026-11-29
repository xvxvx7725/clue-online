import { h } from './dom.js';
import { renderHome } from './home.js';
import { renderLobby } from './lobby.js';
import { createGameScreen } from './game.js';
import { createMemoryBackend } from '../store/memory.js';
import { runHost } from '../host/host.js';
import { freeSuspect } from '../host/rules.js';

const remember = {
  get() { try { return localStorage.getItem('clue-name') ?? ''; } catch { return ''; } },
  set(name) { try { localStorage.setItem('clue-name', name); } catch { /* 저장 못 해도 진행 */ } },
};

export function startApp(root, makeOnlineStore) {
  let onlinePromise = null;
  const online = () => (onlinePromise ??= makeOnlineStore().catch((e) => {
    onlinePromise = null;
    throw e;
  }));
  let session = null;

  const toast = h('p', { class: 'toast', role: 'alert', hidden: true });
  document.body.append(toast);
  let toastTimer;
  function notify(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }
  const guard = (fn) => async (...args) => {
    try {
      await fn(...args);
    } catch (error) {
      console.warn(error);
      notify(error.message || '처리하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  function setUrl(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('room', code); else url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }

  function goHome(prefill = new URL(location.href).searchParams.get('room') ?? '') {
    renderHome(root, {
      name: remember.get(),
      code: prefill,
      online: Boolean(makeOnlineStore),
      onCreate: guard(async (name) => {
        remember.set(name);
        const store = await online();
        enter(store, await store.createRoom(name), false);
      }),
      onJoin: guard(async (name, code) => {
        remember.set(name);
        const store = await online();
        await store.joinRoom(code, name);
        enter(store, code, false);
      }),
      onPractice: guard(async (name) => {
        remember.set(name);
        const store = createMemoryBackend().connect('me');
        const code = await store.createRoom(name);
        // 혼자 연습은 봇 둘을 미리 앉혀 둔다.
        let seats = await store.read(code, 'seats');
        for (const [i, level] of [[1, 'normal'], [2, 'normal']]) {
          const seat = { name: `봇 ${i}`, suspect: freeSuspect(seats), isBot: true, level, joinedAt: store.now() + i };
          await store.update(code, { [`seats/bot-${i}`]: seat });
          seats = { ...seats, [`bot-${i}`]: seat };
        }
        enter(store, code, true);
      }),
    });
  }

  function enter(store, code, local) {
    if (!local) setUrl(code);
    const s = { store, code, local, game: null, signature: '' };
    session = s;
    const stopHost = runHost(store, code, { onError: (e) => console.warn(e) });
    let unwatch = () => {};
    s.leave = guard(async ({ stay = false } = {}) => {
      if (session !== s) return;
      session = null;
      stopHost();
      unwatch();
      setUrl(null);
      goHome('');
      if (!stay) await store.leave(code);
    });
    unwatch = store.watch(code, (room) => {
      if (session !== s) return;
      if (!room.meta) return;
      if (room.meta.status === 'lobby') {
        if (room.members && !room.members[store.uid]) {
          s.leave({ stay: true });
          notify('대기실에서 자리가 비워졌습니다. 다시 입장해 주세요.');
          return;
        }
        const signature = JSON.stringify([room.meta, room.seats, room.presence]);
        if (signature === s.signature) return;
        s.signature = signature;
        renderLobby(root, { room, store, code, local, guard, notify, onLeave: () => s.leave() });
      } else if (room.public) {
        s.game ??= createGameScreen(root, { store, code, local, guard, onLeave: () => s.leave() });
        s.game.update(room);
      }
    });
  }

  // 새로고침: 주소의 방에 이미 내 자리가 있으면 바로 돌아간다.
  const code = new URL(location.href).searchParams.get('room')?.toUpperCase();
  goHome(code ?? '');
  if (code && makeOnlineStore) {
    guard(async () => {
      const store = await online();
      if (await store.read(code, `members/${store.uid}`)) {
        await store.joinRoom(code, remember.get());
        enter(store, code, false);
      }
    })();
  }
}
