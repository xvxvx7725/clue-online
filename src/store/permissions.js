// database.rules.json과 같은 조건. 한쪽을 바꾸면 다른 쪽도 바꾼다.
import { canChat, CHAT_LIMIT } from '../chat.js';

export const HOST_TIMEOUT = 30_000;
const STATUS = ['lobby', 'playing', 'over'];
const OPEN = ['meta', 'members', 'seats', 'presence'];

const isHost = (room, uid) => room?.meta?.hostUid === uid;

export function canRead(room, uid, path) {
  if (!uid) return false;
  const [top, key] = path.split('/');
  if (OPEN.includes(top)) return true;
  if (top === 'public' || top === 'chat') return Boolean(room?.members?.[uid]);
  if (top === 'hands' || top === 'private' || top === 'actions') return key === uid || isHost(room, uid);
  if (top === 'secret') return isHost(room, uid);
  if (top === 'notes') return key === uid;
  return false;
}

export function canWrite(room, uid, path, value, now) {
  if (!uid) return false;
  const [top, key] = path.split('/');
  const host = isHost(room, uid);
  const lobby = room?.meta?.status === 'lobby';
  switch (top) {
    case 'meta': {
      if (!key) return !room?.meta && value?.hostUid === uid && value?.status === 'lobby';
      if (key === 'status') return host && STATUS.indexOf(value) > STATUS.indexOf(room.meta.status);
      if (key === 'hostUid') {
        const old = room?.presence?.[room?.meta?.hostUid];
        return value === uid && Boolean(room?.members?.[uid])
          && old?.online === false && old.at <= now - HOST_TIMEOUT;
      }
      return false;
    }
    case 'members':
    case 'seats':
      return Boolean(key) && Boolean(room?.meta) && (host || (lobby && key === uid));
    case 'presence':
      return key === uid;
    case 'public':
      return !key && host && value != null
        && (room.public === undefined || value.version > room.public.version);
    case 'hands':
    case 'private':
      return Boolean(key) && host;
    case 'secret':
      return host;
    case 'notes':
      return key === uid;
    case 'chat':
      return Boolean(key) && room?.chat?.[key] === undefined && value?.uid === uid && canChat(room, uid)
        && Object.keys(value).every((k) => ['uid', 'text', 'at'].includes(k))
        && typeof value.text === 'string' && value.text.length > 0 && value.text.length <= CHAT_LIMIT
        && typeof value.at === 'number';
    case 'actions':
      return Boolean(key) && (key === uid || (host && value === null));
    default:
      return false;
  }
}

// 이 uid가 구독해야 하는 방 하위 경로. 모두 canRead를 통과하는 것만 담는다.
export function readablePaths(room, uid) {
  const paths = [...OPEN];
  const member = Boolean(room?.members?.[uid]);
  if (member) paths.push('public', 'chat', `notes/${uid}`);
  if (isHost(room, uid)) paths.push('hands', 'private', 'actions', 'secret');
  else if (member) paths.push(`hands/${uid}`, `private/${uid}`, `actions/${uid}`);
  return paths;
}

// users/{uid}: 본인만 읽고, 비밀번호 계정만 자기 것을 쓴다.
export function canReadUser(uid, path) {
  const [top, owner] = path.split('/');
  return top === 'users' && Boolean(uid) && owner === uid;
}

export function canWriteUser(db, auth, path, value) {
  const [top, owner, section, code] = path.split('/');
  if (top !== 'users' || !auth?.uid || owner !== auth.uid || auth.provider !== 'password' || value == null) return false;
  if (section === 'profile') return !code;
  if (section !== 'games' || !code) return false;
  const room = db.rooms?.[code];
  const old = db.users?.[owner]?.games?.[code];
  if (!room?.members?.[owner] || (old && old.state !== 'playing')) return false;
  return value.result !== 'win' || (room.meta?.status === 'over' && room.public?.winner === owner);
}
