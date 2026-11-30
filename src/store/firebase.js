import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getDatabase, ref, get, set, update, onValue, onDisconnect, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';
import { readablePaths } from './permissions.js';
import { createRoomWith, joinRoomWith, leaveWith, sendChatWith } from './common.js';

let shared = null;
// 게임 저장소와 계정이 같은 앱과 로그인을 쓴다.
export function connectFirebase(config) {
  if (!shared) {
    const app = initializeApp(config);
    shared = { auth: getAuth(app), db: getDatabase(app) };
  }
  return shared;
}

export async function createFirebaseStore(config) {
  const { auth, db } = connectFirebase(config);
  // 로그인한 계정이나 저장된 익명 계정이 있으면 이어 쓴다. 새로고침해도 같은 자리가 된다.
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const uid = user.uid;
  let offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => { offset = snap.val() ?? 0; });
  const at = (code, path) => ref(db, path ? `rooms/${code}/${path}` : `rooms/${code}`);

  const store = {
    uid,
    now: () => Date.now() + offset,
    async read(code, path) {
      return (await get(at(code, path))).val() ?? undefined;
    },
    // undefined는 Realtime Database가 거절하므로 JSON으로 한 번 거른다.
    update: (code, paths) => update(at(code), JSON.parse(JSON.stringify(paths))),

    watch(code, callback) {
      const data = {};
      const subs = new Map(); // 경로 → {loaded, stop}
      let connected = false;
      let queued = false;
      let closed = false;
      const mine = at(code, `presence/${uid}`);

      const put = (path, value) => {
        const [top, key] = path.split('/');
        if (!key) {
          if (value === null) delete data[top]; else data[top] = value;
          return;
        }
        data[top] ??= {};
        if (value === null) delete data[top][key]; else data[top][key] = value;
        if (!Object.keys(data[top]).length) delete data[top];
      };

      const announce = () => {
        onDisconnect(mine).set({ online: false, at: serverTimestamp() })
          .then(() => (closed ? null : set(mine, { online: true, at: serverTimestamp() })))
          .catch((e) => console.warn(e));
      };

      const flush = () => {
        queued = false;
        if (closed) return;
        const want = readablePaths(data, uid);
        for (const [path, sub] of subs) {
          if (!want.includes(path)) {
            sub.stop?.();
            subs.delete(path);
            put(path, null);
          }
        }
        for (const path of want) if (!subs.has(path)) subscribe(path);
        // 모두 한 번씩 도착하기 전에는 반쪽짜리 방을 넘기지 않는다.
        if ([...subs.values()].every((s) => s.loaded)) {
          // 다른 탭이 닫히며 끊김으로 기록했으면 다시 알린다.
          if (connected && data.presence?.[uid]?.online === false) announce();
          callback(structuredClone(data));
        }
      };
      const soon = () => {
        if (queued || closed) return;
        queued = true;
        queueMicrotask(flush);
      };

      function subscribe(path) {
        const sub = { loaded: false, stop: null };
        subs.set(path, sub);
        sub.stop = onValue(at(code, path), (snap) => {
          if (subs.get(path) !== sub) return;
          sub.loaded = true;
          put(path, snap.val());
          soon();
        }, (error) => {
          if (subs.get(path) !== sub) return;
          console.warn(path, error);
          sub.loaded = true;
          put(path, null);
          soon();
          // 권한이 바뀌는 중이었을 수 있으니 잠시 뒤 다시 구독한다.
          setTimeout(() => {
            if (subs.get(path) !== sub) return;
            subs.delete(path);
            soon();
          }, 2000);
        });
      }

      const stopConnected = onValue(ref(db, '.info/connected'), (snap) => {
        connected = snap.val() === true;
        if (connected) announce();
      });
      soon();

      return () => {
        closed = true;
        stopConnected();
        for (const sub of subs.values()) sub.stop?.();
        subs.clear();
        onDisconnect(mine).cancel().catch((e) => console.warn(e));
      };
    },

    createRoom: (name, extra) => createRoomWith(store, name, extra),
    joinRoom: (code, name, extra) => joinRoomWith(store, code, name, extra),
    leave: (code) => leaveWith(store, code),
    sendChat: (code, text) => sendChatWith(store, code, text),
    sendAction: (code, action) => store.update(code, { [`actions/${uid}`]: action }),
    async claimHost(code) {
      try {
        await store.update(code, { 'meta/hostUid': uid });
        return true;
      } catch {
        return false;
      }
    },
  };
  return store;
}
