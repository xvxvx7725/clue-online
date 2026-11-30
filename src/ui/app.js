import { h } from './dom.js';
import { renderHome } from './home.js';
import { renderLobby } from './lobby.js';
import { createGameScreen } from './game.js';
import { buildProfile } from './profile.js';
import { createConnection } from './connection.js';
import { createChat } from './chat.js';
import { listMessages, canChat } from '../chat.js';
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
  const online = async () => {
    const store = await connection.get();
    storeUid = store.uid;
    return store;
  };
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

  // 화면에 보여줄 계정 상태. 처음 확인이 끝나기 전에는 loading이다.
  let view = { state: accountLink ? 'loading' : 'off' };
  let round = 0; // 늦게 끝난 이전 확인은 버린다.
  let storeUid = null; // 지금 온라인 저장소가 쓰는 uid
  let accountUid = null; // 로그인해 있다고 알고 있는 계정
  let changing = false;
  let watching = false;

  function show(next) {
    view = next;
    home?.setAccount(view);
  }

  // 로그인 상태를 다시 읽고, 끝을 못 본 판을 확정한 뒤 첫 화면에 반영한다.
  async function refreshAccount() {
    if (!accountLink) return;
    const mine = ++round;
    const stale = () => mine !== round;
    let signedIn = false;
    // 너무 오래 걸리면 손님으로라도 할 수 있게 단추를 풀어 준다.
    const slow = setTimeout(() => {
      if (!stale() && view.state === 'loading') {
        show({ state: 'error', signedIn, message: '계정 확인이 늦어지고 있습니다. 인터넷 연결을 확인해 주세요.' });
      }
    }, 8000);
    try {
      const accounts = await accountLink.get();
      if (!watching) {
        watching = true;
        accounts.onChange(onLoginChanged);
      }
      const current = await accounts.current();
      if (stale()) return;
      accountUid = current?.uid ?? null;
      if (!current) {
        me = null;
        tracker = null;
        show({ state: 'guest' });
        return;
      }
      signedIn = true;
      // 프로필을 읽기 전에도 게임은 기록할 수 있어야 한다.
      const recorder = (tracker ??= createTracker({ account: accounts, onError: recordError }));
      const games = await accounts.games();
      // 프로필만 못 읽었으면 기본값으로 보여주고 계속한다.
      const profile = await accounts.profile().catch((e) => { console.warn(e); return null; })
        ?? { id: current.id, nickname: current.id, avatar: 'd1', title: null };
      if (stale()) return;
      const apply = (list) => {
        me = { uid: current.uid, profile, games: list };
        show({ state: 'in', profile, summary: summarize(list) });
      };
      apply(games);
      // 끝을 못 본 판 확인은 화면을 막지 않고 뒤에서 한다.
      if (Object.values(games).some((g) => g.state === 'playing')) {
        online().then(async (store) => {
          await recorder.settle(async (code) => ({
            meta: await store.read(code, 'meta'), public: await store.read(code, 'public'),
          }));
          const settled = await accounts.games();
          if (!stale()) apply(settled);
        }).catch((e) => console.warn(e));
      }
    } catch (error) {
      console.warn(error);
      if (!stale()) show({ state: 'error', signedIn, message: authMessage(error) });
    } finally {
      clearTimeout(slow);
    }
  }

  // 다른 탭에서 로그인이 바뀌면 예전 접속으로는 아무것도 할 수 없다.
  function onLoginChanged(user) {
    if (changing) return;
    const uid = user?.uid ?? null;
    if (storeUid && uid !== storeUid) {
      connection.reset();
      storeUid = null;
      tracker = null;
      me = null;
      show({ state: 'loading' });
      if (session && !session.local) {
        session.leave({ stay: true });
        notify('다른 곳에서 로그인이 바뀌어 첫 화면으로 돌아왔습니다.');
      }
      refreshAccount();
    } else if ((user && !user.anonymous ? uid : null) !== accountUid) {
      tracker = null;
      me = null;
      refreshAccount();
    }
  }

  async function changeLogin(work) {
    const accounts = await accountLink.get();
    changing = true;
    round++;
    show({ state: 'loading' });
    try {
      await work(accounts);
    } finally {
      // 접속(uid)이 달라지므로 저장소와 추적기를 새로 만든다.
      changing = false;
      connection?.reset();
      storeUid = null;
      tracker = null;
      me = null;
      await refreshAccount();
    }
  }
  // 계정이 있어야 게임할 수 있다(계정 기능이 없는 설치는 예외).
  const canPlay = () => view.state === 'off' || view.state === 'in' || (view.state === 'error' && Boolean(view.signedIn));
  const needLogin = () => {
    if (!canPlay()) throw new Error('회원가입 또는 로그인해야 게임할 수 있습니다.');
  };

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
        needLogin();
        remember.set(name);
        const store = await online();
        enter(store, await store.createRoom(name, extra()), false);
      }),
      onJoin: guard(async (name, code) => {
        needLogin();
        remember.set(name);
        const store = await online();
        await store.joinRoom(code, name, extra());
        enter(store, code, false);
      }),
      onPractice: guard(async (name) => {
        needLogin();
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
            show({ state: 'loading' });
            await refreshAccount();
          }),
        });
        box.addEventListener('close', () => box.remove());
        document.body.append(box);
        box.showModal();
      },
    });
    home.setAccount(view);
    refreshAccount();
  }

  function enter(store, code, local) {
    if (!local) setUrl(code);
    home = null;
    const s = { store, code, local, game: null, signature: '', room: null, earned: [] };
    const lobbyChat = local ? null : createChat({ uid: store.uid, send: guard((text) => store.sendChat(code, text)) });
    session = s;
    // 혼자 연습과 손님은 기록하지 않는다. 추적기는 내 계정의 접속인지 스스로 확인한다.
    const recorder = local ? null : tracker;
    const stopHost = runHost(store, code, { onError: (e) => console.warn(e) });
    let unwatch = () => {};
    s.leave = guard(async ({ stay = false } = {}) => {
      if (session !== s) return;
      session = null;
      stopHost();
      unwatch();
      s.game?.dispose();
      setUrl(null);
      // 첫 화면부터 보여주고, 기록과 퇴장은 뒤에서 마친다(끊겨 있어도 갇히지 않는다).
      goHome('');
      if (stay) return;
      const recorded = recorder && s.room ? recorder.leave(code, s.room, store.uid) : null;
      await Promise.all([recorded, store.leave(code)]);
      if (recorded) await refreshAccount();
    });
    const willLose = () => Boolean(recorder && accountUid === store.uid
      && s.room?.meta?.status === 'playing' && countsForRecord(s.room.public));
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
        lobbyChat?.update({ messages: listMessages(room), people: room.seats ?? {}, canSend: canChat(room, store.uid) });
        const signature = JSON.stringify([room.meta, room.seats, room.presence]);
        if (signature === s.signature) return;
        s.signature = signature;
        renderLobby(root, { room, store, code, local, guard, notify, onLeave: () => s.leave(), chatNode: lobbyChat?.node });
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
      if (!canPlay()) return; // 로그인하면 방 코드가 채워진 첫 화면에서 들어간다.
      const store = await online();
      if (await store.read(code, `members/${store.uid}`)) {
        await store.joinRoom(code, remember.get());
        enter(store, code, false);
      }
    })();
  }
}
