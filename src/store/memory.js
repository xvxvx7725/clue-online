import { canRead, canWrite } from './permissions.js';
import { createRoomWith, joinRoomWith, leaveWith, sendChatWith } from './common.js';

// 한 브라우저 안에서만 사는 저장소. 혼자 연습과 테스트에 쓴다.
export function createMemoryBackend({ now = Date.now } = {}) {
  const rooms = new Map();
  const listeners = new Set();
  const users = {};
  const logins = new Map();
  // 가짜 로그인용. 비밀번호를 그대로 들고 있지 않기 위한 것일 뿐이다.
  const hash = (text) => [...String(text)].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) | 0, 7);

  const visible = (room, uid) => {
    const out = {};
    for (const top of ['meta', 'members', 'seats', 'presence', 'public', 'secret']) {
      if (room[top] !== undefined && canRead(room, uid, top)) out[top] = room[top];
    }
    for (const top of ['hands', 'private', 'notes', 'actions', 'chat']) {
      const keys = Object.keys(room[top] ?? {}).filter((k) => canRead(room, uid, `${top}/${k}`));
      if (keys.length) out[top] = Object.fromEntries(keys.map((k) => [k, room[top][k]]));
    }
    return structuredClone(out);
  };

  const notify = (listener) => {
    if (listener.queued) return;
    listener.queued = true;
    queueMicrotask(() => {
      listener.queued = false;
      const room = rooms.get(listener.code);
      if (listeners.has(listener) && room) listener.callback(visible(room, listener.uid));
    });
  };

  return {
    rooms,
    users,
    logins,
    hash,
    connect(uid) {
      const store = {
        uid,
        now,
        async read(code, path) {
          const room = rooms.get(code) ?? {};
          if (!canRead(room, uid, path)) throw new Error(`읽기 거부: ${path}`);
          return structuredClone(path.split('/').reduce((node, k) => node?.[k], room));
        },
        async update(code, paths) {
          const room = rooms.get(code) ?? {};
          for (const [path, value] of Object.entries(paths)) {
            if (!canWrite(room, uid, path, value, now())) throw new Error(`쓰기 거부: ${path}`);
          }
          const next = structuredClone(room);
          for (const [path, value] of Object.entries(paths)) {
            const [top, key] = path.split('/');
            if (!key) {
              if (value === null) delete next[top]; else next[top] = structuredClone(value);
            } else {
              next[top] ??= {};
              if (value === null) delete next[top][key]; else next[top][key] = structuredClone(value);
            }
          }
          rooms.set(code, next);
          for (const l of listeners) if (l.code === code) notify(l);
        },
        watch(code, callback) {
          const listener = { code, uid, callback, queued: false };
          listeners.add(listener);
          notify(listener);
          return () => listeners.delete(listener);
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
        // 테스트용: 접속이 끊긴 상태를 만든다.
        disconnect() {
          for (const [code, room] of rooms) {
            if (room.presence?.[uid]) {
              store.update(code, { [`presence/${uid}`]: { online: false, at: now() } });
            }
          }
        },
      };
      return store;
    },
  };
}
