import { SUSPECTS } from '../engine/cards.js';
import { seatView } from '../engine/view.js';
import { legalActions } from '../engine/game.js';
import { pick } from '../engine/rng.js';
import { decide } from '../bots/bot.js';
import { HOST_TIMEOUT } from '../store/permissions.js';

export const SHOW_TIMEOUT = 30_000;
export const TURN_TIMEOUT = 60_000;
export const BOT_DELAY = 1000;

export const cleanName = (s) => Array.from(String(s ?? '').trim()).slice(0, 12).join('').trim() || '손님';

export function freeSuspect(seats) {
  const used = new Set(Object.values(seats ?? {}).map((s) => s.suspect));
  return SUSPECTS.find((s) => !used.has(s)) ?? null;
}

export function nextBotId(seats) {
  let i = 1;
  while (seats?.[`bot-${i}`]) i++;
  return `bot-${i}`;
}

export function canStart(seats) {
  const list = Object.values(seats ?? {});
  const fail = (reason) => ({ ok: false, reason });
  if (list.length < 3) return fail('3명 이상이어야 합니다. 봇을 추가해 주세요.');
  if (list.length > 6) return fail('6명까지만 할 수 있습니다.');
  if (!list.some((s) => !s.isBot)) return fail('사람이 한 명 이상 있어야 합니다.');
  if (!list.every((s) => SUSPECTS.includes(s.suspect))) return fail('모두 캐릭터를 골라야 합니다.');
  if (new Set(list.map((s) => s.suspect)).size !== list.length) return fail('같은 캐릭터를 고른 사람이 있습니다.');
  return { ok: true, reason: '' };
}

// 방장이 지금 대신 해야 할 일. 사람을 기다리는 중이면 null.
export function nextStep(state, seats, presence, now, rng) {
  const { phase } = state.turn;
  if (phase === 'over') return null;
  const id = phase === 'disprove' ? state.suggestion.asking : state.turn.seat;
  const seat = seats.find((s) => s.id === id);
  if (seat.isBot) {
    return { seat: id, action: decide(seatView(state, id), seat.level, rng), delayMs: BOT_DELAY };
  }
  const here = presence?.[id];
  if (here?.online !== false) return null;
  const away = now - here.at;
  if (phase === 'disprove') {
    if (away < SHOW_TIMEOUT) return null;
    return { seat: id, action: { type: 'show', card: pick(legalActions(state, id).matches, rng) }, delayMs: 0 };
  }
  return away < TURN_TIMEOUT ? null : { seat: id, action: { type: 'skip' }, delayMs: 0 };
}

// 방장이 오래 끊겼을 때 이어받을 사람
export function nextHost(room, now) {
  const hostUid = room?.meta?.hostUid;
  const old = room?.presence?.[hostUid];
  if (!old || old.online !== false || old.at > now - HOST_TIMEOUT) return null;
  const seats = room.seats ?? {};
  const order = room.public?.order
    ? Object.values(room.public.order)
    : Object.keys(seats).sort((a, b) => seats[a].joinedAt - seats[b].joinedAt);
  const from = order.indexOf(hostUid);
  const rotated = [...order.slice(from + 1), ...order.slice(0, from + 1)];
  return rotated.find((id) => seats[id] && !seats[id].isBot && room.presence?.[id]?.online === true) ?? null;
}

export function staleLobbySeats(room, now) {
  return Object.entries(room.presence ?? {})
    .filter(([uid, p]) => uid !== room.meta.hostUid && room.members?.[uid]
      && p.online === false && p.at <= now - HOST_TIMEOUT)
    .map(([uid]) => uid);
}
