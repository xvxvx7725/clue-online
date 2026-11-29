// 판마다 기록 하나를 남기고, 합계·업적·해금은 모두 그 목록에서 계산한다.
const wins = (list) => list.filter((r) => r.result === 'win');
const longestStreak = (list) => {
  let best = 0;
  let run = 0;
  for (const r of list) {
    run = r.result === 'win' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

export const ACHIEVEMENTS = [
  { id: 'first-game', name: '첫 출근', how: '1판 완료', title: '수습 탐정', met: (l) => l.length >= 1 },
  { id: 'first-win', name: '첫 해결', how: '첫 승리', title: '형사', met: (l) => wins(l).length >= 1 },
  { id: 'quick', name: '번개 추리', how: '추리 3번 이하로 승리', title: '천재 탐정', met: (l) => wins(l).some((r) => r.suggestions <= 3) },
  { id: 'streak', name: '연속 해결', how: '3연승', title: '명탐정', met: (l) => longestStreak(l) >= 3 },
  { id: 'veteran', name: '베테랑', how: '20판 완료', title: '반장', met: (l) => l.length >= 20 },
  { id: 'hard', name: '강적 격파', how: '어려움 봇이 있는 판에서 승리', title: '사냥꾼', met: (l) => wins(l).some((r) => r.hardBot) },
  { id: 'passage', name: '비밀 통로', how: '한 판에 통로 3번', title: '그림자', met: (l) => l.some((r) => r.passages >= 3) },
  { id: 'hasty', name: '성급한 판단', how: '오답 선언 누적 5번', title: '허당', met: (l) => l.reduce((n, r) => n + r.wrong, 0) >= 5 },
];

export const AVATARS = [null, null, null, null, 'first-win', 'quick', 'streak', 'veteran']
  .map((needs, i) => ({ id: `d${i + 1}`, needs }));

const list = (v) => (v ? Object.values(v) : []);

// 사람이 2명 이상인 판만 센다.
export const countsForRecord = (publicState) => list(publicState?.seats).filter((s) => !s.isBot).length >= 2;

export function recordFrom(publicState, uid, { left = false, now }) {
  const seats = list(publicState.seats);
  const mine = list(publicState.log).filter((e) => e.seat === uid);
  return {
    state: 'done',
    result: !left && publicState.winner === uid ? 'win' : 'loss',
    humans: seats.filter((s) => !s.isBot).length,
    hardBot: seats.some((s) => s.isBot && s.level === 'hard'),
    suggestions: mine.filter((e) => e.t === 'suggest').length,
    passages: mine.filter((e) => e.t === 'move' && e.via === 'passage').length,
    wrong: mine.filter((e) => e.t === 'accuse' && !e.correct).length,
    endedAt: now,
  };
}

export function summarize(games) {
  const done = list(games).filter((r) => r.state === 'done').sort((a, b) => a.endedAt - b.endedAt);
  const won = wins(done).length;
  const earned = ACHIEVEMENTS.filter((a) => a.met(done));
  const unlocked = earned.map((a) => a.id);
  return {
    played: done.length,
    wins: won,
    rate: done.length ? Math.round((won / done.length) * 100) : 0,
    wrong: done.reduce((n, r) => n + r.wrong, 0),
    unlocked,
    titles: earned.map((a) => a.title),
    avatars: AVATARS.filter((a) => !a.needs || unlocked.includes(a.needs)).map((a) => a.id),
  };
}
