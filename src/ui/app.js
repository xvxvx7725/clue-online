import { h } from './dom.js';
import { renderHome } from './home.js';
import { renderLobby } from './lobby.js';
import { createGameScreen } from './game.js';
import { buildProfile } from './profile.js';
import { createConnection } from './connection.js';
import { createMemoryBackend } from '../store/memory.js';
import { runHost } from '../host/host.js';
import { freeColor, cleanName } from '../host/rules.js';
import { authMessage, normalizeId } from '../account/ids.js';
import { summarize, countsForRecord } from '../account/records.js';
import { createTracker } from '../account/tracker.js';

const remember = {
  get() { try { return localStorage.getItem('clue-name') ?? ''; } catch { return ''; } },
  set(name) { try { localStorage.setItem('clue-name', name); } catch { /* 저장 못 해도 진행 */ } },
};

export function startApp(root, makeOnlineStore, makeAccounts) {
  const connection = makeOnlineStore && createConnection(makeOnlineStore);
  const online = () => connection.get();
  const accountLink = makeAccounts && createConnection(makeAccounts);
  let session = null;
  let home = null;
  let me = null; // 로그인한 계정 {uid, profile, games}
  let tracker = null;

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
      // 계정 오류는 코드가 있고, 게임 오류는 한국어 문장을 이미 갖고 있다.
      notify(error.code || /permission.?denied/i.test(error.message) ? authMessage(error) : error.message || authMessage(error));
    }
  };
  const recordError = (error) => {
    console.warn(error);
    notify(authMessage(error));
  };

  const accountView = () => (me
    ? { state: 'in', profile: me.profile, summary: summarize(me.games) }
    : { state: accountLink ? 'guest' : 'off' });

  // 로그인 상태를 다시 읽고, 끝을 못 본 판을 확정한 뒤 첫 화면에 반영한다.
  async function refreshAccount() {
    if (!accountLink) return;
    try {
      const accounts = await accountLink.get();
      const current = await accounts.current();
      if (!current) {
        me = null;
        tracker = null;
      } else {
        tracker ??= createTracker({ account: accounts, onError: recordError });
        let games = await accounts.games();
        if (Object.values(games).some((g) => g.state === 'playing')) {
          const store = await online();
          await tracker.settle(async (code) => ({
            meta: await store.read(code, 'meta'), public: await store.read(code, 'public'),
          }));
          games = await accounts.games();
        }
        const profile = await accounts.profile()
          ?? { id: current.id, nickname: current.id, avatar: 'd1', title: null };
        me = { uid: current.uid, profile, games };
      }
      home?.setAccount(accountView());
    } catch (error) {
      console.warn(error);
      home?.setAccount({ state: 'error', message: authMessage(error) });
    }
  }

  async function changeLogin(work) {
    const accounts = await accountLink.get();
    home?.setAccount({ state: 'loading' });
    try {
      await work(accounts);
    } finally {
      // 접속(uid)이 달라지므로 저장소와 추적기를 새로 만든다.
      connection?.reset();
      tracker = null;
      me = null;
      await refreshAccount();
    }
  }
  const checkId = (id) => {
    if (!normalizeId(id)) throw new Error('아이디는 영문과 숫자 4~16자입니다.');
  };

  function setUrl(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('room', code); else url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }

  const extra = () => (me ? { avatar: me.profile.avatar, title: me.profile.title } : undefined);

  function goHome(prefill = new URL(location.href).searchParams.get('room') ?? '') {
    home = renderHome(root, {
      name: remember.get(),
      code: prefill,
      online: Boolean(makeOnlineStore),
      onCreate: guard(async (name) => {
        remember.set(name);
        const store = await online();
        enter(store, await store.createRoom(name, extra()), false);
      }),
      onJoin: guard(async (name, code) => {
        remember.set(name);
        const store = await online();
        await store.joinRoom(code, name, extra());
        enter(store, code, false);
      }),
      onPractice: guard(async (name) => {
        remember.set(name);
        const store = createMemoryBackend().connect('me');
        const code = await store.createRoom(name, extra());
        // 혼자 연습은 봇 둘을 미리 앉혀 둔다.
        let seats = await store.read(code, 'seats');
        for (const [i, level] of [[1, 'normal'], [2, 'normal']]) {
          const seat = { name: `봇 ${i}`, color: freeColor(seats), isBot: true, level, joinedAt: store.now() + i };
          await store.update(code, { [`seats/bot-${i}`]: seat });
          seats = { ...seats, [`bot-${i}`]: seat };
        }
        enter(store, code, true);
      }),
      onSignIn: guard(async (id, password) => {
        checkId(id);
        await changeLogin((accounts) => accounts.signIn(id, password));
      }),
      onSignUp: guard(async (id, password, nickname) => {
        checkId(id);
        if (password.length < 6) throw new Error('비밀번호는 6자 이상이어야 합니다.');
        await changeLogin((accounts) => accounts.signUp(id, password, nickname));
      }),
      onSignOut: guard(() => changeLogin((accounts) => accounts.signOut())),
      onProfile: () => {
        const box = buildProfile({
          profile: me.profile,
          summary: summarize(me.games),
          onSave: guard(async (patch) => {
            const accounts = await accountLink.get();
            await accounts.saveProfile({ ...patch, nickname: cleanName(patch.nickname) });
            await refreshAccount();
          }),
        });
        box.addEventListener('close', () => box.remove());
        document.body.append(box);
        box.showModal();
      },
    });
    home.setAccount(accountView());
    refreshAccount();
  }

  function enter(store, code, local) {
    if (!local) setUrl(code);
    home = null;
    const s = { store, code, local, game: null, signature: '', room: null, earned: [] };
    session = s;
    // 혼자 연습과 손님은 기록하지 않는다.
    const recorder = !local && me?.uid === store.uid ? tracker : null;
    const stopHost = runHost(store, code, { onError: (e) => console.warn(e) });
    let unwatch = () => {};
    s.leave = guard(async ({ stay = false } = {}) => {
      if (session !== s) return;
      session = null;
      stopHost();
      unwatch();
      setUrl(null);
      if (!stay) {
        if (recorder && s.room) await recorder.leave(code, s.room, store.uid);
        await store.leave(code);
      }
      goHome('');
    });
    const willLose = () => Boolean(recorder && s.room?.meta?.status === 'playing' && countsForRecord(s.room.public));
    unwatch = store.watch(code, (room) => {
      if (session !== s) return;
      if (!room.meta) return;
      s.room = room;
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
        s.game ??= createGameScreen(root, {
          store, code, local, guard, willLose, earned: () => s.earned, onLeave: () => s.leave(),
        });
        s.game.update(room);
        recorder?.see(code, room, store.uid).then((ids) => {
          if (!ids.length || session !== s) return;
          s.earned = [...s.earned, ...ids];
          s.game.update(s.room);
        });
      }
    });
  }

  // 새로고침: 주소의 방에 이미 내 자리가 있으면 바로 돌아간다.
  const code = new URL(location.href).searchParams.get('room')?.toUpperCase();
  goHome(code ?? '');
  if (code && makeOnlineStore) {
    guard(async () => {
      await refreshAccount();
      const store = await online();
      if (await store.read(code, `members/${store.uid}`)) {
        await store.joinRoom(code, remember.get());
        enter(store, code, false);
      }
    })();
  }
}
