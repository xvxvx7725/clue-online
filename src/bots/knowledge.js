import { SUSPECTS, WEAPONS, ROOMS, ALL_CARDS } from '../engine/cards.js';

const CATEGORIES = { suspect: SUSPECTS, weapon: WEAPONS, room: ROOMS };

// view만으로 추론한다. 상태를 따로 기억하지 않으므로 방장이 바뀌어도 같다.
export function deduce(view, level) {
  return level === 'hard' ? deduceHard(view) : deduceNormal(view);
}

function deduceNormal(view) {
  const owner = {};
  for (const c of view.publicCards) owner[c] = 'public';
  for (const c of view.hand) owner[c] = view.me;
  for (const { card, from } of view.seen) owner[card] = from;
  // 아무도 보여주지 못한 내 추리에서 내 것도 공개 카드도 아닌 카드는 정답이다.
  let mine = null;
  for (const e of view.log) {
    if (e.t === 'suggest') mine = e.seat === view.me ? [e.suspect, e.weapon, e.room] : null;
    else if (e.t === 'unrefuted' && mine) for (const c of mine) owner[c] ??= 'envelope';
  }
  const candidates = {};
  for (const [cat, cards] of Object.entries(CATEGORIES)) {
    const sure = cards.find((c) => owner[c] === 'envelope');
    candidates[cat] = sure ? [sure] : cards.filter((c) => !owner[c]);
  }
  return { candidates, owner };
}

function deduceHard(view) {
  const holders = [...view.order, 'envelope'];
  const possible = new Map(ALL_CARDS.map((c) => [c, new Set(holders)]));
  let changed = false;
  const assign = (card, holder) => {
    const set = possible.get(card);
    if (set.size === 1 || !set.has(holder)) return;
    possible.set(card, new Set([holder]));
    changed = true;
  };
  const exclude = (card, holder) => {
    const set = possible.get(card);
    if (set.size > 1 && set.delete(holder)) changed = true;
  };
  const is = (card, holder) => possible.get(card).size === 1 && possible.get(card).has(holder);

  for (const card of view.publicCards) possible.set(card, new Set(['public']));
  for (const card of view.hand) possible.set(card, new Set([view.me]));
  for (const card of ALL_CARDS) if (!view.hand.includes(card)) possible.get(card).delete(view.me);
  for (const { card, from } of view.seen) possible.set(card, new Set([from]));

  const atLeastOne = []; // [자리, 카드 세 장]
  const notAll = []; // 셋이 동시에 봉투일 수 없음
  let asked = null;
  for (const e of view.log) {
    if (e.t === 'suggest') asked = [e.suspect, e.weapon, e.room];
    else if (e.t === 'none' && asked) for (const card of asked) exclude(card, e.seat);
    else if (e.t === 'showed' && asked) atLeastOne.push([e.seat, asked]);
    else if (e.t === 'accuse' && !e.correct) notAll.push([e.suspect, e.weapon, e.room]);
  }

  do {
    changed = false;
    for (const seat of view.order) {
      const could = ALL_CARDS.filter((c) => possible.get(c).has(seat));
      const sure = could.filter((c) => is(c, seat));
      if (sure.length === view.handCounts[seat]) for (const c of could) { if (!sure.includes(c)) exclude(c, seat); }
      else if (could.length === view.handCounts[seat]) for (const c of could) assign(c, seat);
    }
    for (const cards of Object.values(CATEGORIES)) {
      const could = cards.filter((c) => possible.get(c).has('envelope'));
      const sure = could.find((c) => is(c, 'envelope'));
      if (sure) for (const c of could) { if (c !== sure) exclude(c, 'envelope'); }
      else if (could.length === 1) assign(could[0], 'envelope');
    }
    for (const [seat, cards] of atLeastOne) {
      const could = cards.filter((c) => possible.get(c).has(seat));
      if (could.length === 1) assign(could[0], seat);
    }
    for (const cards of notAll) {
      const open = cards.filter((c) => !is(c, 'envelope'));
      if (open.length === 1) exclude(open[0], 'envelope');
    }
  } while (changed);

  const owner = {};
  for (const [card, set] of possible) if (set.size === 1) owner[card] = [...set][0];
  const candidates = {};
  for (const [cat, cards] of Object.entries(CATEGORIES)) {
    candidates[cat] = cards.filter((c) => possible.get(c).has('envelope'));
  }
  return { candidates, owner };
}
