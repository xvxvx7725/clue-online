// 방을 지켜보며 내 계정의 기록만 쓴다. 저장 실패는 알리기만 하고 게임은 멈추지 않는다.
import { countsForRecord, recordFrom, summarize } from './records.js';

const list = (v) => (v ? Object.values(v) : []);

export function createTracker({ account, now = Date.now, onError = console.warn }) {
  let queue = Promise.resolve();
  // 같은 추적기에서의 호출은 차례로 처리한다.
  const run = (work, fallback, report = onError) => {
    const result = queue.then(work).catch((error) => {
      report(error);
      return fallback;
    });
    queue = result;
    return result;
  };
  const playing = new Set(); // 이미 시작 표시를 확인한 방
  const reported = new Set(); // 저장 실패를 이미 알린 방

  async function eligible(room, uid) {
    const pub = room?.public;
    if (!pub || !list(pub.order).includes(uid) || !countsForRecord(pub)) return false;
    return (await account.current())?.uid === uid;
  }

  async function finish(code, room, uid, left) {
    const games = await account.games();
    if (games[code]?.state === 'done') return [];
    const record = recordFrom(room.public, uid, { left, now: now() });
    const before = summarize(games).unlocked;
    const saved = await saveOnce(code, record);
    return summarize({ ...games, [code]: saved }).unlocked.filter((id) => !before.includes(id));
  }

  // 다른 기기가 먼저 확정해 거절된 것은 성공으로 보고, 저장된 기록을 돌려준다.
  async function saveOnce(code, record) {
    try {
      await account.saveGame(code, record);
      return record;
    } catch (error) {
      const stored = (await account.games().catch(() => ({})))[code];
      if (stored && (stored.state === 'done' || record.state === 'playing')) return stored;
      throw error;
    }
  }

  const isOver = (room) => room.public.turn?.phase === 'over';

  return {
    // 새로 얻은 업적 id 목록을 돌려준다.
    // 방은 자주 바뀌므로 실패는 방마다 한 번만 알리고, 다음 변화 때 조용히 다시 시도한다.
    see: (code, room, uid) => run(async () => {
      if (room?.public && !isOver(room) && playing.has(code)) return [];
      if (!await eligible(room, uid)) return [];
      // 끝난 상태와 meta가 따로 도착할 수 있으므로 둘 다 확인한다.
      if (isOver(room)) return room.meta?.status === 'over' ? finish(code, room, uid, false) : [];
      const games = await account.games();
      if (!games[code]) {
        const seats = list(room.public.seats);
        await saveOnce(code, {
          state: 'playing',
          humans: seats.filter((s) => !s.isBot).length,
          hardBot: seats.some((s) => s.isBot && s.level === 'hard'),
        });
      }
      playing.add(code);
      return [];
    }, [], (error) => {
      if (reported.has(code)) return;
      reported.add(code);
      onError(error);
    }),
    leave: (code, room, uid) => run(async () => {
      if (!await eligible(room, uid)) return [];
      if (isOver(room)) return finish(code, room, uid, false);
      return finish(code, room, uid, true);
    }, []),
    // 지난번에 끝을 보지 못한 판 가운데 끝난 것을 확정한다.
    settle: (readRoom) => run(async () => {
      const me = await account.current();
      if (!me) return [];
      const games = await account.games();
      const earned = [];
      for (const [code, game] of Object.entries(games)) {
        if (game.state !== 'playing') continue;
        try {
          const room = await readRoom(code);
          if (room?.meta?.status === 'over' && room.public) earned.push(...await finish(code, room, me.uid, false));
        } catch (error) {
          onError(error);
        }
      }
      return earned;
    }, []),
  };
}
