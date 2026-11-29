import { createGame, applyAction } from '../engine/game.js';
import { toPaths, fromRoom, isComplete } from '../store/codec.js';
import { canStart, nextStep, nextHost, staleLobbySeats } from './rules.js';
import { createScheduler } from './timer.js';

let shared = null;
const defaultSchedule = (fn, ms) => (shared ??= createScheduler())(fn, ms);

export async function startGame(store, code, room, rng = Math.random) {
  const check = canStart(room.seats);
  if (!check.ok) throw new Error(check.reason);
  const seats = Object.entries(room.seats).map(([id, s]) => ({
    id, name: s.name, color: s.color, isBot: Boolean(s.isBot), level: s.level ?? null,
    ...(s.avatar ? { avatar: s.avatar } : {}), ...(s.title ? { title: s.title } : {}),
  }));
  await store.update(code, { ...toPaths(createGame(seats, rng)), 'meta/status': 'playing' });
}

// 모든 참가자가 실행한다. 방장이면 진행하고, 아니면 방장이 끊겼는지 지켜본다.
export function runHost(store, code, { rng = Math.random, schedule = defaultSchedule, onError = console.error } = {}) {
  let room = null;
  let stopped = false;
  let busy = false;
  let committed = 0;
  let bot = null; // {version, cancel}
  let cancelTick = null;
  let cancelSoon = null;

  const dropBot = () => {
    bot?.cancel();
    bot = null;
  };

  async function write(paths) {
    busy = true;
    try {
      await store.update(code, paths);
      return true;
    } catch (error) {
      onError(error);
      return false;
    } finally {
      busy = false;
    }
  }

  async function commit(state, extra = {}) {
    const paths = { ...toPaths(state), ...extra };
    if (state.turn.phase === 'over') paths['meta/status'] = 'over';
    if (await write(paths)) {
      committed = state.version;
      soon();
    }
  }

  async function step() {
    if (stopped || busy || !room?.meta) return;
    const now = store.now();
    if (room.meta.hostUid !== store.uid) {
      dropBot();
      if (nextHost(room, now) === store.uid) {
        busy = true;
        await store.claimHost(code);
        busy = false;
      }
      return;
    }
    if (room.meta.status === 'lobby') {
      const gone = staleLobbySeats(room, now);
      if (gone.length) {
        await write(Object.fromEntries(gone.flatMap((u) => [[`members/${u}`, null], [`seats/${u}`, null]])));
      }
      return;
    }
    if (room.meta.status !== 'playing' || !isComplete(room)) return;
    if (room.public.version < committed) return; // 내가 쓴 것이 아직 안 돌아옴
    const state = fromRoom(room);

    const [uid, request] = Object.entries(room.actions ?? {})[0] ?? [];
    if (uid) {
      const clear = { [`actions/${uid}`]: null };
      const { v, ...action } = request ?? {};
      // skip은 방장 전용이므로 참가자의 요청은 버린다.
      if (v === state.version && action.type !== 'skip') {
        let result = { ok: false };
        try {
          result = applyAction(state, uid, action, rng);
        } catch (error) {
          onError(error);
        }
        if (result.ok) {
          dropBot();
          await commit(result.state, clear);
          return;
        }
      }
      if (await write(clear)) soon();
      return;
    }

    if (bot && bot.version === state.version) return;
    dropBot();
    const next = nextStep(state, state.seats, room.presence, now, rng);
    if (!next?.action) return;
    const apply = async () => {
      const result = applyAction(state, next.seat, next.action, rng);
      if (result.ok) await commit(result.state);
    };
    if (!next.delayMs) return apply();
    bot = {
      version: state.version,
      cancel: schedule(() => {
        bot = null;
        // 기다리는 동안 상황이 바뀌었으면 다시 판단한다.
        if (stopped || busy || room.meta.hostUid !== store.uid || room.public.version !== state.version) soon();
        else apply().catch(onError);
      }, next.delayMs),
    };
  }

  function soon() {
    if (stopped || cancelSoon) return;
    cancelSoon = schedule(() => {
      cancelSoon = null;
      step().catch(onError);
    }, 0);
  }

  function tick() {
    cancelTick = schedule(() => {
      soon();
      tick();
    }, 1000);
  }

  const unwatch = store.watch(code, (next) => {
    room = next;
    soon();
  });
  tick();

  return () => {
    stopped = true;
    unwatch();
    dropBot();
    cancelTick?.();
    cancelSoon?.();
  };
}
