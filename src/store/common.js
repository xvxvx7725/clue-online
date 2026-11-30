// 두 저장소가 함께 쓰는 방 만들기·입장·나가기. store.read/update/now/uid만 사용한다.
import { cleanName, freeColor } from '../host/rules.js';
import { cleanMessage } from '../chat.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeCode = (random = Math.random) =>
  Array.from({ length: 6 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');

// extra: 계정의 아바타와 칭호. 다른 참가자에게 보여줄 것만 좌석에 복사한다.
async function sit(store, code, name, seats, { avatar, title } = {}) {
  const clean = cleanName(name);
  const at = store.now();
  await store.update(code, {
    [`members/${store.uid}`]: { name: clean, joinedAt: at },
    [`seats/${store.uid}`]: {
      name: clean, color: freeColor(seats), isBot: false, joinedAt: at,
      ...(avatar ? { avatar } : {}), ...(title ? { title } : {}),
    },
    [`presence/${store.uid}`]: { online: true, at },
  });
}

export async function createRoomWith(store, name, extra) {
  for (let i = 0; i < 5; i++) {
    const code = makeCode();
    if (await store.read(code, 'meta')) continue;
    await store.update(code, { meta: { hostUid: store.uid, status: 'lobby', createdAt: store.now() } });
    await sit(store, code, name, {}, extra);
    return code;
  }
  throw new Error('방을 만들지 못했습니다. 다시 시도해 주세요.');
}

export async function joinRoomWith(store, code, name, extra) {
  const meta = await store.read(code, 'meta');
  if (!meta) throw new Error('그런 방이 없습니다.');
  if (await store.read(code, `members/${store.uid}`)) {
    await store.update(code, { [`presence/${store.uid}`]: { online: true, at: store.now() } });
    return;
  }
  if (meta.status !== 'lobby') throw new Error('이미 시작한 방입니다.');
  const seats = (await store.read(code, 'seats')) ?? {};
  if (Object.keys(seats).length >= 6) throw new Error('방이 가득 찼습니다.');
  await sit(store, code, name, seats, extra);
}

export async function leaveWith(store, code) {
  const meta = await store.read(code, 'meta');
  await store.update(code, { [`presence/${store.uid}`]: { online: false, at: store.now() } });
  if (meta?.status === 'lobby') {
    await store.update(code, { [`members/${store.uid}`]: null, [`seats/${store.uid}`]: null });
  }
}

export async function sendChatWith(store, code, value) {
  const text = cleanMessage(value);
  if (!text) return;
  const at = store.now();
  // 시간 순으로 늘어서고 서로 겹치지 않는 열쇠
  const id = `${at.toString(36).padStart(10, '0')}${makeCode()}`;
  await store.update(code, { [`chat/${id}`]: { uid: store.uid, text, at } });
}
