// 테스트와 화면 확인용 가짜 로그인. Firebase 구현과 같은 인터페이스와 오류 코드를 쓴다.
import { normalizeId } from './ids.js';
import { canWriteUser } from '../store/permissions.js';
import { cleanName } from '../host/rules.js';

const fail = (code) => Object.assign(new Error(code), { code });

export function createMemoryAccounts(backend) {
  let session = null;
  const watchers = new Set();
  const change = (next) => {
    session = next;
    for (const watcher of watchers) watcher(next ? { uid: next.uid, anonymous: false } : null);
  };

  const write = (path, value) => {
    const auth = session && { uid: session.uid, provider: 'password' };
    const db = { rooms: Object.fromEntries(backend.rooms), users: backend.users };
    if (!canWriteUser(db, auth, path, value)) throw fail('PERMISSION_DENIED');
    const [, owner, section, code] = path.split('/');
    const user = (backend.users[owner] ??= {});
    if (code) (user[section] ??= {})[code] = structuredClone(value);
    else user[section] = structuredClone(value);
  };

  const accounts = {
    async current() {
      return session && { ...session };
    },
    async signUp(rawId, password, nickname) {
      const id = normalizeId(rawId);
      if (!id) throw fail('auth/invalid-email');
      if (String(password).length < 6) throw fail('auth/weak-password');
      if (backend.logins.has(id)) throw fail('auth/email-already-in-use');
      const uid = `account-${backend.logins.size + 1}`;
      backend.logins.set(id, { uid, hash: backend.hash(password) });
      change({ uid, id });
      write(`users/${uid}/profile`, { id, nickname: cleanName(nickname), avatar: 'd1', title: null });
    },
    async signIn(rawId, password) {
      const id = normalizeId(rawId);
      const login = backend.logins.get(id);
      if (!login || login.hash !== backend.hash(password)) throw fail('auth/invalid-credential');
      change({ uid: login.uid, id });
    },
    async signOut() {
      change(null);
    },
    // 로그인한 사람이 바뀔 때마다 알려준다(다른 탭에서 바뀐 것 포함).
    onChange(callback) {
      watchers.add(callback);
      return () => watchers.delete(callback);
    },
    async profile() {
      return session ? structuredClone(backend.users[session.uid]?.profile ?? null) : null;
    },
    async saveProfile(patch) {
      const old = await accounts.profile();
      write(`users/${session?.uid}/profile`, { ...old, ...patch });
    },
    async games() {
      return session ? structuredClone(backend.users[session.uid]?.games ?? {}) : {};
    },
    async saveGame(code, record) {
      write(`users/${session?.uid}/games/${code}`, record);
    },
  };
  return accounts;
}
