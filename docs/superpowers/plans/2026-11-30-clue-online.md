# 온라인 클루 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 친구끼리(+봇) 크롬에서 실시간으로 한 판을 끝까지 하는 클루 웹 게임.

**Architecture:** 순수 함수 게임 엔진을 중심에 두고, 방장 브라우저의 진행기가 행동 요청을 검증·반영하고 봇을 움직인다. 저장소는 Firebase Realtime Database와 메모리 두 가지가 같은 인터페이스를 쓴다. 빌드 단계 없이 저장소 루트를 GitHub Pages에 올린다.

**Tech Stack:** HTML, CSS, JavaScript ES 모듈, `node --test`(Node 26), Firebase JS SDK(gstatic CDN, 정확한 버전 고정), SVG 게임판. 실행 의존성 설치 없음.

**Spec:** `docs/superpowers/specs/2026-11-30-clue-online-design.md`

## Global Constraints

- 빌드 도구와 npm 의존성 없음. `package.json`은 `"type": "module"`과 `"test": "node --test"`만.
- 모든 경로는 상대 경로(GitHub Pages의 하위 경로에서 동작).
- 화면 문구는 한국어, PC 크롬 기준.
- 카드: 용의자 `플럼 화이트 스칼렛 그린 머스타드 피콕` / 도구 `밧줄 단검 렌치 권총 촛대 파이프` / 장소 `마당 게임룸 서재 식당 차고 거실 부엌 침실 욕실`.
- 인원 3~6(사람 1명 이상). 주사위 2개. 비밀 통로 `부엌↔서재`, `마당↔차고`.
- 끊김 기준: 카드 보여주기 30초, 차례 60초, 방장 30초. 봇 행동 간격 약 1초.
- `src/engine/`, `src/bots/`, `src/host/rules.js`는 DOM, Firebase, `Date.now`, `Math.random`을 직접 쓰지 않는다(`rng`, `now` 주입).
- 사용자 입력(닉네임)은 `textContent`로만 그린다.
- 계정 생성, 저장소 업로드, Firebase 설정은 사용자가 한다.

## Review Focus

1. Realtime Database는 빈 배열·빈 객체·`null`을 저장하지 않는다 → 새로고침이나 방장 교체 후 읽은 상태로 게임이 그대로 이어져야 한다. (Task 4)
2. 두 번 누르기나 재전송으로 같은 행동이 다시 온다 → 한 번만 반영된다. (Task 4)
3. 남의 차례, 없는 카드, 필드 누락 같은 잘못된 행동 → 거절되고 방장은 멈추지 않는다. (Task 2)
4. 문이 막혀 갈 곳이 없다 → 차례가 넘어간다. (Task 2)
5. 빈 닉네임·긴 닉네임·HTML 닉네임, 같은 캐릭터 동시 선택 → 1~12자로 정리, 글자 그대로 표시, 중복이면 시작 불가. (Task 4)

## File Structure

| 파일 | 책임 |
|---|---|
| `src/engine/cards.js` | 카드·캐릭터 색·통로 상수 |
| `src/engine/rng.js` | 시드 난수, 섞기 |
| `src/engine/board.js` | 격자, 문, 이동 가능 위치, 거리 |
| `src/engine/game.js` | 게임 생성과 행동 적용 |
| `src/engine/view.js` | 자리별로 보이는 정보 |
| `src/bots/knowledge.js` | 추론 |
| `src/bots/bot.js` | 행동 결정 |
| `src/host/rules.js` | 진행기의 순수 판단(끊김, 봇, 방장 교체, 로비 검사) |
| `src/host/host.js` | 저장소를 보고 진행 |
| `src/store/codec.js` | 엔진 상태 ↔ DB 경로 |
| `src/store/permissions.js`, `memory.js`, `firebase.js` | 저장소 |
| `index.html`, `css/style.css`, `src/ui/{app,home,lobby,game,board-view,notes}.js` | 화면 |
| `src/config.js`, `database.rules.json`, `README.md` | 설정, 보안 규칙, 안내 |

---

### Task 1: 카드와 게임판

**Files:** Create `package.json`, `.gitignore`(`.claude/`, `.DS_Store`, `node_modules/`), `src/engine/{cards,rng,board}.js`; Test `tests/board.test.js`

**Interfaces — Produces:**
- `cards.js`: `SUSPECTS`, `WEAPONS`, `ROOMS`(한국어 문자열 배열), `ALL_CARDS`, `categoryOf(card): 'suspect'|'weapon'|'room'`, `COLORS: Record<suspect,string>`, `PASSAGES: Record<room,room>`, `CENTER = '중앙'`
- `rng.js`: `makeRng(seed:number): () => number`, `shuffle(arr, rng): Array`(새 배열), `pick(arr, rng)`
- `board.js`: `WIDTH`, `HEIGHT`, `MAP: string[]`, `DOORS: {room,x,y}[]`(x,y는 문 앞 복도 칸), `isCorridor(x,y)`, `reachable(pos, steps, blocked:Set<'x,y'>): {cells: string[], rooms: string[]}`, `distance(pos, room): number`(막힘 무시, 최소 칸 수)
- `pos`는 `{room}` 또는 `{x,y}`. `cells`는 `'x,y'` 키이며 정확히 `steps`칸에 끝나는 곳, `rooms`는 `steps`칸 이하로 들어갈 수 있는 방(중앙 포함, 출발 방 제외).

- [ ] **Step 1: `git init` 후 실패하는 테스트 작성**
  - `방 9개와 중앙의 문`: 각 방 문 1~3개, 중앙 4개, 모든 문 칸이 복도이며 해당 방 칸과 상하좌우로 접함
  - `연결성`: 모든 방 쌍(중앙 포함)에 대해 `distance({room:a}, b) <= 21`
  - `정확한 눈금`: `reachable(pos, 3, new Set())`의 모든 `cells`는 출발점과의 맨해튼 거리 홀짝이 3과 같음
  - `방은 남아도 입장`: 문 앞 칸에서 `steps=12`면 그 방이 `rooms`에 포함
  - `문 앞에서 시작`: 방에서 `steps=1`이면 `cells`가 그 방의 비어 있는 문 앞 칸과 같음
  - `출발 방 재입장 불가`: `reachable({room:'부엌'}, 12, new Set()).rooms`에 `부엌` 없음
  - `막힘`: 방의 모든 문 앞 칸이 `blocked`면 `cells`, `rooms` 모두 빈 배열
- [ ] **Step 2:** `npm test` → FAIL (모듈 없음)
- [ ] **Step 3: 구현.** 약 24×24 `MAP`(`.` 복도, `#` 벽, 방은 글자 하나씩). 배치는 설계 §4: 위 부엌·식당·마당, 가운데 게임룸·중앙·거실, 아래 차고·침실·욕실·서재. `reachable`은 같은 칸을 다시 밟지 않는 깊이 우선 탐색.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git add -A && git commit -m "feat: cards and board"`

### Task 2: 게임 엔진

**Files:** Create `src/engine/{game,view}.js`; Test `tests/game.test.js`, `tests/helpers.js`

**Interfaces — Consumes:** Task 1. **Produces:**

```js
createGame(seats /* {id,name,suspect,isBot,level}[] */, rng) -> state
applyAction(state, seatId, action, rng) -> {ok:true, state} | {ok:false, error:string}  // 입력 state는 불변
legalActions(state, seatId) -> {types: string[], dest: {cells,rooms}|null, matches: string[]}
seatView(state, seatId) -> view
```

- `state`: `{version, seats(진행 순서), order: id[], tokens: {suspect: pos}, weapons: {weapon: room}, solution: {suspect,weapon,room}, hands: {id: card[]}, publicCards: card[], turn: {seat, phase, dice: [n,n]|null}, suggestion: null|{by,suspect,weapon,room,asking: id|null, shownBy: id|null}, dragged: {id:true}, eliminated: {id:true}, winner: id|null, log: event[], priv: {id: {seen: {card,from}[], accusation: null|{suspect,weapon,room,correct}, shownTo: Record<id, card[]>}}}`
- `phase`: `start | move | suggest | disprove | result | accuse | over`
- `action`: `{type:'roll'}`, `{type:'move', to}`(방 이름 또는 `'x,y'`), `{type:'passage'}`, `{type:'suggestHere'}`, `{type:'suggest', suspect, weapon}`, `{type:'show', card}`, `{type:'ack'}`, `{type:'accuse', suspect, weapon, room}`, `{type:'pass'}`, `{type:'skip'}`(진행기 전용, 현재 차례를 넘김)
- `event`: `{t:'roll',seat,dice}`, `{t:'move',seat,to}`, `{t:'suggest',seat,suspect,weapon,room}`, `{t:'none',seat}`, `{t:'showed',seat,to}`, `{t:'unrefuted',seat}`, `{t:'accuse',seat,suspect,weapon,room,correct}`, `{t:'skip',seat}`, `{t:'over',winner}`. 보여준 카드 이름은 절대 넣지 않는다.
- `view`: `{me, seats, order, tokens, weapons, publicCards, hand, handCounts, turn, suggestion, dragged:boolean, eliminated, winner, log, seen, accusation, shownTo, legal, reveal: null|{solution,hands}}`. `reveal`은 `phase==='over'`일 때만.
- 없는 사람은 `suggest` 처리 중에 자동으로 `none` 기록, 해당 카드가 있는 첫 사람에서 `disprove`로 멈춘다.

- [ ] **Step 1: 실패하는 테스트 작성** (`helpers.js`에 상태를 원하는 모양으로 만드는 `game({seats, hands, solution, at, phase})`)
  - `분배`: 3/4/5/6명 → 손패 6/4/3/3장, 공개 0/2/3/0장, 21장이 중복 없이 합쳐짐, 봉투는 종류별 1장
  - `준비`: 말 6개 모두 중앙, 도구 6개가 서로 다른 방, 인원 2명·7명·중복 캐릭터는 throw
  - `이동 결과`: 방 → `suggest`, 중앙 → `accuse`, 복도 → 다음 사람 `start`
  - `갈 곳 없음`: 모든 문이 막힌 방에서 `roll` → 다음 사람 차례
  - `통로`: 모서리 방에서만 가능, 도착 후 `suggest`
  - `끌려옴`: 남의 추리로 다른 방에 옮겨진 자리만 `suggestHere` 가능, 그 차례가 끝나면 불가, 이미 그 방에 있었으면 불가
  - `머무르기`: `pass`는 `start`이고 중앙이 아닌 방 안일 때만
  - `추리`: 장소는 현재 방, 용의자 말과 도구 말 이동, 다음 순서부터 확인, `none` 기록, 보여준 카드는 추리자의 `seen`에만, `log`에 카드명 없음, 탈락자도 보여줘야 함
  - `아무도 없음`: `result`로 가고 `unrefuted` 기록, `ack`로 다음 차례
  - `정답`: 맞으면 `over`와 `winner`, 틀리면 `eliminated`이고 차례에서 제외, 전원 탈락이면 `winner===null`, 한 명 남아도 `over` 아님
  - `잘못된 행동`: 남의 차례, 틀린 단계, 도달 불가 `to`, 일치하지 않는 `show`, 없는 카드명, `{}`, `null` → 모두 `{ok:false}`이고 throw 없음
  - `시야`: `JSON.stringify(seatView(state,'a'))`의 `hand`, `seen`, `publicCards` 밖에 남의 손패·`solution`이 필드로 존재하지 않음(`reveal===null`, `view.hands===undefined`)
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: 구현.** `structuredClone` 후 변경, 성공할 때마다 `version+1`.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git add -A && git commit -m "feat: game engine"`

### Task 3: 봇

**Files:** Create `src/bots/{knowledge,bot}.js`; Test `tests/bot.test.js`

**Interfaces — Consumes:** `seatView`, `distance`. **Produces:**
- `deduce(view, level: 'normal'|'hard'): {candidates: {suspect:string[], weapon:string[], room:string[]}, owner: Record<card, id|'public'|'envelope'|undefined>}`
- `decide(view, level, rng): action | null` (할 일이 없으면 `null`). 입력은 `view`뿐이며 호출 사이에 상태를 갖지 않는다.

- `normal`: 후보 = 전체 − (손패, 공개, `seen`).
- `hard`: 카드×보유처(각 자리, public, envelope) 가능표를 고정점까지 전파. 제약: `none`이면 그 자리는 셋 다 없음, `showed`면 셋 중 1장 이상, 자리별 장수 = `handCounts`, 봉투는 종류별 정확히 1장, 틀린 `accuse`의 세 장은 동시에 봉투일 수 없음.
- 행동: 세 종류 후보가 각 1개면 중앙으로 이동해 선언. 아니면 중앙에 가지 않고 후보 방으로 향함(`hard`는 통로 포함 가장 가까운 후보 방, 추리는 이미 확정된 종류에 자기 카드를 써서 남은 종류를 좁힘). `show`는 `normal` 무작위, `hard`는 `view.shownTo`로 그 사람에게 이미 보여준 카드를 우선.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `보통은 본 카드만 지움`: `none` 기록이 있어도 후보에 남음
  - `어려움 소거`: 한 카드를 전원이 `none`이고 내 손·공개에 없으면 `owner==='envelope'`
  - `어려움 연쇄`: `showed`의 두 장이 불가능하면 남은 한 장의 `owner`가 그 자리
  - `선언 조건`: 어느 종류든 후보 2개 이상이면 `accuse`를 반환하지 않음
  - `보여주기`: `hard`는 `shownTo`에 있는 일치 카드를 반환
  - `자동 대국`: 시드 1~300, 3~6명 전원 봇 → 모두 3000행동 이내 `over`, 모든 행동 `ok`, 틀린 선언 0회, 후보에서 실제 정답이 빠진 적 0회
  - `난이도 차이`: 보통 2 대 어려움 2(자리 번갈아) 300판 → 어려움 승률 > 60%
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git add -A && git commit -m "feat: bots"`

### Task 4: 저장소와 방장 진행기

**Files:** Create `src/store/{codec,permissions,memory}.js`, `src/host/{rules,host}.js`; Test `tests/store.test.js`, `tests/host.test.js`

**Interfaces — Produces:**
- 자리 id = 사람은 uid, 봇은 `bot-1`…`bot-5`. 따라서 `hands/{id}`, `private/{id}`, `notes/{id}`, `actions/{id}`의 읽기 규칙은 `auth.uid === id`.
- `codec.js`: `toPaths(state): Record<path, value>`(`public`, `hands/{id}`, `private/{id}`, `secret`; 게임 종료 시 `public/reveal`), `fromRoom(room): state`(빠진 배열·객체·null 복원), `viewFromRoom(room, uid): view`(참가자가 읽을 수 있는 경로만으로 `seatView`와 같은 모양)
- `public`에는 `legal` 계산에 필요한 값이 모두 있다(`version, seats, order, tokens, weapons, publicCards, handCounts, turn, suggestion, dragged, eliminated, winner, log`).
- Store 인터페이스: `uid`, `now(): number`, `createRoom(name): Promise<code>`, `joinRoom(code,name): Promise<void>`(이미 `members`에 있는 uid는 상태와 상관없이 resolve; 새 uid는 방이 없음/시작됨/6명이면 reject), `watch(code, cb(room)): unsubscribe`, `update(code, paths): Promise`(원자적), `sendAction(code, {v, ...action}): Promise`, `claimHost(code): Promise<boolean>`, `leave(code): Promise`
- `room`: `{meta:{hostUid,status:'lobby'|'playing'|'over',createdAt}, members, seats, presence:{uid:{online,at}}, public, hands, private, secret, notes, actions}` — 읽을 수 없는 칸은 없음
- 대기실에서 `leave`하거나 접속이 끊기면 방장 진행기가 `members`, `seats`의 그 자리를 비운다(끊김은 30초 뒤). 시작 후에는 비우지 않는다.
- 새 게임: `over`인 방은 되돌리지 않는다. "새 게임"은 첫 화면으로 가서 새 방을 만든다. `status`는 `lobby → playing → over` 한 방향이다.
- `public/version`은 이전보다 커야 한다는 조건까지 DB 규칙의 모든 조건을 `permissions.js`에도 둔다.
- 방 코드: 헷갈리는 글자를 뺀 6자(`ABCDEFGHJKMNPQRSTUVWXYZ23456789`)
- `permissions.js`: `canRead(room, uid, path)`, `canWrite(room, uid, path, value, now)` — 설계 §7 표 그대로. `createMemoryBackend({now})`는 `.connect(uid): Store`를 주고 이 함수를 강제한다.
- `rules.js`: `cleanName(s): string`(trim, 1~12자, 비면 `'손님'`), `canStart(seats): {ok, reason}`, `nextStep(state, seats, presence, now, rng): {seat, action, delayMs} | null`, `nextHost(room, now): uid|null`
- `host.js`: `runHost(store, code, {rng, schedule}): stop()` — `meta.hostUid === store.uid`일 때만 동작. `actions/{id}`의 `v`가 현재 `version`과 다르면 적용 없이 삭제. 결과와 행동 삭제를 한 번의 `update`로 쓴다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `왕복`: 게임 중간 상태를 `toPaths` → 빈 배열·빈 객체·`null`을 재귀 삭제 → `fromRoom` → 원래 상태와 `deepEqual` (막 시작한 상태와 4명 판 포함)
  - `권한`: 비방장은 남의 `hands`, `private`, `notes`, `secret` 읽기 불가, `public` 쓰기 불가; 비참가자는 `public` 읽기 불가; 방장이 온라인이면 `claimHost` 거짓, 30초 넘게 오프라인이면 참
  - `참가자 시야`: `viewFromRoom(room, uid)`가 `seatView(state, uid)`와 `deepEqual`
  - `로비`: `cleanName('')==='손님'`, 20자는 12자로, `<img>`는 문자열 유지; `canStart`는 2명·7명·캐릭터 중복·미선택에서 거짓
  - `끊김`: 보여줄 사람 29초 → `null`, 30초 → 일치 카드 `show`; 차례인 사람 59초 → `null`, 60초 → `skip`; 접속 중인 사람에게는 대신 행동하지 않음
  - `방장 교체`: 순서상 다음 접속 중인 사람, 없으면 `null`
  - `재입장`: 진행 중인 방에 기존 uid `joinRoom`은 resolve, 새 uid는 reject
  - `로비 이탈`: 대기실에서 30초 끊긴 사람의 자리가 비워지고, 진행 중에는 유지
  - `규칙`: `version`이 같거나 작은 `public` 쓰기와 `over → playing`은 거부
  - `중복 행동`: 같은 `{v, type:'roll'}` 두 번 → `roll` 기록 1개
  - `잘못된 행동`: `{type:'zzz'}` 후에도 다음 정상 행동이 처리됨
  - `통합`: 메모리 저장소에서 사람 1 + 봇 2, 사람 자리도 `decide`로 `sendAction` → `status==='over'`
  - `인계`: 진행 중 방장을 끊고 두 번째 사람이 `claimHost` → 게임이 `over`까지 진행
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: 구현.** `skip`은 `disprove` 단계의 차례에는 쓰지 않는다(보여주기 먼저 해결).
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git add -A && git commit -m "feat: store and host"`

### Task 5: 화면

**Files:** Create `index.html`, `css/style.css`, `src/ui/{app,home,lobby,game,board-view,notes}.js`, `src/config.js`(`export const firebaseConfig = null;`), `.claude/launch.json`(`python3 -m http.server 8000`)

**Interfaces — Consumes:** Store, `runHost`, `viewFromRoom`. **Produces:** `startApp(root: HTMLElement, makeStore: () => Promise<Store>)`

- [ ] **Step 1: 첫 화면과 대기실.** 닉네임, 방 만들기, 코드 입장(`?room=CODE`면 미리 채움), 설정이 없으면 "혼자 연습"만 활성(메모리 저장소, 새로고침하면 사라진다고 화면에 표시). 방을 만들거나 입장하면 주소에 `?room=CODE`를 넣고, 그 주소로 열었을 때 이미 참가자면 바로 들어간다. 대기실: 캐릭터 선택, 방장의 봇 추가·삭제·난이도, 링크 복사, 시작 불가 사유 표시.
- [ ] **Step 2: 게임 화면.** 설계 §5 배치. SVG 판, 갈 수 있는 칸·방 강조와 클릭, 말(색)·도구 표시, 주사위, `legal.types`에 있는 버튼만, 추리·선언 선택창(중앙 진입 전과 선언 전 확인), 보여줄 카드 선택, 받은 카드 알림은 본인만, 기록, 종료 시 정답과 모든 패.
- [ ] **Step 3: 추리 노트.** 21행 × 자리 열 대신 카드당 1칸(설계의 21칸). 손패·공개·본 카드 자동 표시, 나머지 클릭으로 `✕ → ? → ○ → 빈칸`, `notes/{uid}`에 저장.
- [ ] **Step 4: 브라우저 확인.** 미리보기로 열어 혼자 연습 + 봇 2로 한 판을 끝까지 진행. 통과 기준: 콘솔 오류 0, 이동·추리·카드 확인·선언·종료 화면 확인, "새 게임"으로 첫 화면에서 다시 시작, 1280×720에서 가로 스크롤 없음.
- [ ] **Step 5:** `npm test` → PASS, `git add -A && git commit -m "feat: UI"`

### Task 6: Firebase와 배포 안내

**Files:** Create `src/store/firebase.js`, `database.rules.json`, `README.md`, `.nojekyll`; Test `tests/deploy.test.js`

**Interfaces — Consumes:** Store 인터페이스, `permissions.js`. **Produces:** `createFirebaseStore(config): Promise<Store>`, `permissions.js`의 `readablePaths(room, uid): string[]`(이 uid가 구독할 방 하위 경로, 순수 함수)

- [ ] **Step 1: 실패하는 테스트 작성.** `database.rules.json`이 JSON이고 루트와 `rooms`에 `.read`/`.write` 허용이 없음; `index.html`과 `src/**`의 import·href에 `/`로 시작하는 경로 없음; `readablePaths`는 비참가자에게 `public`을 주지 않고, 참가자에게는 자기 `hands/private/notes/actions`만, 방장에게는 `hands`, `private`, `secret`, `actions`를 포함. (`config.js` 값은 사용자가 채우므로 검사하지 않는다.)
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: SDK 확인 후 구현.** `npm view firebase version`과 공식 모듈형 API 문서를 확인해 버전을 고정. 익명 로그인, 방 하위 경로별 `onValue`(권한 없는 경로는 `readablePaths`만 구독, 방장이 되면 추가 구독), `update`는 방 루트 multi-path, `onDisconnect`로 presence, `.info/connected`에서 재등록, `.info/serverTimeOffset`으로 `now()`.
- [ ] **Step 3b: 불러오기 확인.** 미리보기에서 `await import('./src/store/firebase.js')`를 실행해 고정한 SDK 주소와 가져온 이름이 모두 해석되고 콘솔 오류가 없는지 확인.
- [ ] **Step 4: 보안 규칙 작성.** `permissions.js`와 같은 조건. 추가로 `public/version`은 이전 값보다 커야 함, 방장 인계는 기존 방장 `presence`가 `online:false`이고 `at <= now - 30000`일 때만.
- [ ] **Step 5: README(한국어).** Firebase 프로젝트·익명 로그인·Realtime Database 생성, `src/config.js` 붙여넣기, 규칙 게시, GitHub 저장소·Pages(공개 저장소), 연결 확인 점검표(서로 다른 브라우저나 시크릿 창으로 두 명 입장: 익명 로그인은 같은 브라우저의 탭끼리 같은 사람이 된다 — 구현 시 공식 문서로 확인, 남의 패 읽기가 거부됨, 방장 탭 닫기 후 인계), 방장이 정답을 볼 수 있다는 주의.
- [ ] **Step 6:** `npm test` → PASS, `git add -A && git commit -m "feat: firebase and deploy guide"`

Firebase 연결과 보안 규칙의 실제 동작은 지금은 검증할 수 없다(Java 없음, 프로젝트 없음). 사용자가 구현 중에 Firebase 프로젝트를 만들어 설정값을 주고 규칙을 게시하면 Task 6에서 서로 다른 두 브라우저로 점검표를 실행한다. 그렇지 않으면 완료 보고에 "미검증"으로 적는다.
