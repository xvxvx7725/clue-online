import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { ref, get, set } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';
import { connectFirebase } from '../store/firebase.js';
import { normalizeId, emailFor } from './ids.js';
import { cleanName } from '../host/rules.js';

// 비밀번호는 Firebase Auth에만 보내고 어디에도 저장하지 않는다.
export async function createFirebaseAccounts(config) {
  const { auth, db } = connectFirebase(config);
  await auth.authStateReady();
  const user = () => (auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null);
  const mine = (path) => {
    if (!user()) throw Object.assign(new Error('로그인이 필요합니다'), { code: 'PERMISSION_DENIED' });
    return ref(db, `users/${user().uid}/${path}`);
  };
  const clean = (value) => JSON.parse(JSON.stringify(value));

  const accounts = {
    async current() {
      return user() ? { uid: user().uid, id: user().email.split('@')[0] } : null;
    },
    async signUp(rawId, password, nickname) {
      const id = normalizeId(rawId);
      await createUserWithEmailAndPassword(auth, emailFor(id), password);
      await set(mine('profile'), { id, nickname: cleanName(nickname), avatar: 'd1' });
    },
    async signIn(rawId, password) {
      await signInWithEmailAndPassword(auth, emailFor(normalizeId(rawId)), password);
    },
    async signOut() {
      await signOut(auth);
    },
    onChange(callback) {
      return onAuthStateChanged(auth, (next) => callback(next ? { uid: next.uid, anonymous: next.isAnonymous } : null));
    },
    async profile() {
      if (!user()) return null;
      const value = (await get(mine('profile'))).val();
      return value ? { title: null, ...value } : null;
    },
    async saveProfile(patch) {
      const old = await accounts.profile();
      await set(mine('profile'), clean({ id: (await accounts.current()).id, ...old, ...patch }));
    },
    async games() {
      return user() ? (await get(mine('games'))).val() ?? {} : {};
    },
    async saveGame(code, record) {
      await set(mine(`games/${code}`), clean(record));
    },
  };
  return accounts;
}
