import { SUSPECTS, WEAPONS, ROOMS, CENTER, PASSAGES } from '../engine/cards.js';
import { distance } from '../engine/board.js';
import { pick } from '../engine/rng.js';
import { deduce } from './knowledge.js';

export function decide(view, level, rng) {
  const { types, matches, dest } = view.legal;
  if (!types.length) return null;
  const hard = level === 'hard';
  if (types.includes('show')) {
    const before = hard ? matches.filter((c) => view.shownTo[view.suggestion.by]?.includes(c)) : [];
    return { type: 'show', card: pick(before.length ? before : matches, rng) };
  }
  if (types.includes('ack')) return { type: 'ack' };

  const { candidates } = deduce(view, level);
  const solved = Object.values(candidates).every((c) => c.length === 1);
  const open = (cat) => candidates[cat].length > 1;

  if (types.includes('accuse')) {
    return {
      type: 'accuse',
      suspect: pick(candidates.suspect, rng),
      weapon: pick(candidates.weapon, rng),
      room: pick(candidates.room, rng),
    };
  }
  if (types.includes('suggest')) {
    const choose = (cat, cards) => {
      // 어려움: 이미 확정한 종류는 내 카드를 넣어 남은 종류만 물어본다.
      const mine = view.hand.filter((c) => cards.includes(c));
      if (hard && !open(cat) && mine.length) return pick(mine, rng);
      return pick(candidates[cat], rng);
    };
    return { type: 'suggest', suspect: choose('suspect', SUSPECTS), weapon: choose('weapon', WEAPONS) };
  }

  // 방의 가치: 2 = 방 후보를 지울 수 있음, 1 = 내 방 카드라서 용의자·도구만 물어볼 수 있음
  const value = (room) => {
    if (!ROOMS.includes(room)) return 0;
    if (open('room')) {
      if (candidates.room.includes(room)) return 2;
      return hard && (open('suspect') || open('weapon')) && view.hand.includes(room) ? 1 : 0;
    }
    if (!hard) return candidates.room.includes(room) ? 2 : 0;
    return candidates.room.includes(room) || view.hand.includes(room) ? 2 : 0;
  };
  const mySuspect = view.seats.find((s) => s.id === view.me).suspect;
  const here = view.tokens[mySuspect];

  if (types.includes('roll')) {
    if (!solved) {
      if (types.includes('suggestHere') && value(here.room) > 0) return { type: 'suggestHere' };
      if (types.includes('passage') && value(PASSAGES[here.room]) === 2) return { type: 'passage' };
    }
    return { type: 'roll' };
  }

  const options = [...dest.rooms.filter((r) => r !== CENTER), ...dest.cells];
  if (solved && dest.rooms.includes(CENTER)) return { type: 'move', to: CENTER };
  if (!solved) {
    const best = Math.max(0, ...dest.rooms.map(value));
    if (best > 0) return { type: 'move', to: pick(dest.rooms.filter((r) => value(r) === best), rng) };
  }
  const targets = solved ? [CENTER] : ROOMS.filter((r) => value(r) === 2);
  const posFor = (key) => {
    if (!key.includes(',')) return { room: key };
    const [x, y] = key.split(',').map(Number);
    return { x, y };
  };
  const score = (key) => Math.min(...targets.map((t) => distance(posFor(key), t)));
  const scored = options.map((to) => [to, score(to)]);
  const min = Math.min(...scored.map(([, d]) => d));
  // 중앙만 갈 수 있는데 아직 모르면 어쩔 수 없이 들어간다(이동은 건너뛸 수 없다).
  if (!scored.length) return { type: 'move', to: CENTER };
  return { type: 'move', to: pick(scored.filter(([, d]) => d === min), rng)[0] };
}
