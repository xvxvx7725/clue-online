import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryBackend } from '../src/store/memory.js';
import { createMemoryAccounts } from '../src/account/memory.js';
import { startApp } from '../src/ui/app.js';

// startApp을 돌릴 만큼만 흉내 낸 브라우저
function element(tag) {
  const el = {
    tag, attrs: {}, children: [], listeners: {}, dataset: {},
    setAttribute(k, v) { this.attrs[k] = v; if (k === 'disabled') this.disabled = true; },
    addEventListener(k, fn) { this.listeners[k] = fn; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes.filter(Boolean); },
    querySelector(selector) {
      return find(this, (n) => n !== this && n.attrs.class?.split(' ').includes(selector.slice(1)))[0] ?? null;
    },
    remove() {}, focus() {}, close() {}, showModal() {},
  };
  let disabled = false;
  Object.defineProperty(el, 'disabled', { get: () => disabled, set: (v) => { disabled = Boolean(v); } });
  return el;
}
const text = (n) => (typeof n === 'string' ? n : n.children.map(text).join(''));
const find = (n, ok) => (typeof n === 'string' ? [] : [...(ok(n) ? [n] : []), ...n.children.flatMap((c) => find(c, ok))]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 3000) => {
  for (let t = 0; t < ms; t += 10) {
    if (ok()) return;
    await sleep(10);
  }
  assert.fail(`기다렸지만 이루어지지 않음: ${ok}`);
};

function browser({ accounts: tune = (a) => a, store: tuneStore = (s) => s, signedIn = true } = {}) {
  globalThis.document = { createElement: element, createElementNS: (_n, tag) => element(tag), body: element('body') };
  globalThis.location = { href: 'http://localhost/' };
  globalThis.history = { replaceState: (_a, _b, url) => { globalThis.location.href = String(url); } };
  const backend = createMemoryBackend();
  const real = createMemoryAccounts(backend);
  const root = element('main');
  const app = {
    backend, real, root,
    button: (label) => find(root, (n) => n.tag === 'button' && text(n).startsWith(label))[0],
    press(label) {
      const target = app.button(label);
      assert.ok(target, `단추 없음: ${label} / ${text(root).slice(0, 200)}`);
      target.listeners.click({ target });
    },
    onHome: () => Boolean(find(root, (n) => n.attrs.class === 'title-screen').length),
    inGame: () => Boolean(find(root, (n) => n.attrs.class === 'game').length),
    canPlay: () => find(root, (n) => n.attrs.class === 'play')[0]?.hidden === false,
    box: () => text(find(root, (n) => n.attrs.class === 'account-box')[0] ?? element('x')),
    async start() {
      if (signedIn) await real.signUp('tester01', 'secret12', '셜록');
      const accounts = tune(real);
      startApp(root, async () => {
        const me = await real.current();
        return tuneStore(backend.connect(me?.uid ?? 'guest'));
      }, async () => accounts);
      return app;
    },
    // 내가 만든 방에 손님 한 명과 봇 하나를 앉히고 시작한다.
    async play() {
      await until(app.canPlay);
      app.press('방 만들기');
      await until(() => app.button('게임 시작'));
      const code = new URL(globalThis.location.href).searchParams.get('room');
      await backend.connect('friend').joinRoom(code, '친구');
      await until(() => app.button('봇 추가'));
      app.press('봇 추가');
      await until(() => app.button('게임 시작') && !app.button('게임 시작').disabled);
      app.press('게임 시작');
      await until(app.inGame);
      return code;
    },
    async quit() {
      app.press('나가기');
      await until(() => app.button('정말 나가기'));
      app.press('정말 나가기');
    },
  };
  return app;
}

test('나가기 확인 뒤에 지난 게임 화면이 다시 덮지 않음', async () => {
  const app = await browser().start();
  await app.play();
  await sleep(50);
  await app.quit();
  await until(app.onHome);
  await sleep(4300);
  assert.ok(app.onHome() && !app.inGame());
});

test('나가기는 네트워크를 기다리지 않고 첫 화면으로', async () => {
  const hang = new Promise(() => {});
  const app = await browser({ store: (s) => ({ ...s, leave: () => hang }) }).start();
  await app.play();
  await sleep(50);
  await app.quit();
  await until(app.onHome, 200);
});

test('계정을 확인하는 동안은 게임을 감추고, 그 뒤 게임은 기록됨', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const app = await browser({ accounts: (a) => ({ ...a, current: async () => { await gate; return a.current(); } }) }).start();
  await sleep(30);
  assert.ok(!app.canPlay());
  release();
  await app.play();
  await until(() => Object.keys(app.backend.users['account-1'].games ?? {}).length === 1);
  await app.quit();
});

test('프로필을 읽지 못해도 로그인 상태의 게임은 기록되고 로그아웃할 수 있음', async () => {
  const app = await browser({ accounts: (a) => ({ ...a, profile: async () => { throw new Error('일시 오류'); } }) }).start();
  await until(() => app.box().includes('로그아웃'));
  await app.play();
  await until(() => Object.keys(app.backend.users['account-1'].games ?? {}).length === 1);
  await app.quit();
});

test('늦게 끝난 이전 확인이 로그아웃 상태를 덮지 않음', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  let calls = 0;
  const app = await browser({
    accounts: (a) => ({ ...a, profile: async () => {
      const first = calls++ === 0;
      const value = await a.profile();
      if (first) await gate;
      return value;
    } }),
  }).start();
  await until(() => calls === 1);
  // 다른 곳에서 로그아웃한다.
  await app.real.signOut();
  await until(() => app.box().includes('회원가입 또는 로그인'));
  release();
  await sleep(50);
  assert.ok(app.box().includes('회원가입 또는 로그인') && !app.box().includes('셜록'));
});

test('게임 중 다른 탭에서 로그인이 바뀌면 첫 화면으로', async () => {
  const app = await browser().start();
  await app.play();
  await app.real.signOut();
  await until(app.onHome);
  await until(() => app.box().includes('회원가입 또는 로그인'));
});

test('보안 규칙을 게시하기 전: 안내와 로그아웃, 게임은 가능', async () => {
  const denied = async () => { throw Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }); };
  const app = await browser({ accounts: (a) => ({ ...a, games: denied, saveGame: denied, profile: denied }) }).start();
  await until(() => app.box().includes('보안 규칙'));
  await app.play();
  assert.ok(app.inGame());
  await app.quit();
  await until(app.onHome);
  await until(() => app.box().includes('로그아웃'));
  app.press('로그아웃');
  await until(() => app.box().includes('회원가입 또는 로그인'));
});

test('끝나지 않은 지난 판을 확인하느라 첫 화면이 멈추지 않음', async () => {
  const hang = new Promise(() => {});
  let slow = false;
  const app = browser({ store: (s) => ({ ...s, read: (...a) => (slow ? hang : s.read(...a)) }) });
  await app.real.signUp('tester01', 'secret12', '셜록');
  const uid = (await app.real.current()).uid;
  const code = await app.backend.connect(uid).createRoom('셜록');
  await app.real.saveGame(code, { state: 'playing', humans: 2, hardBot: false });
  slow = true;
  const accounts = app.real;
  startApp(app.root, async () => {
    const s = app.backend.connect(uid);
    return { ...s, read: () => hang };
  }, async () => accounts);
  await until(() => app.box().includes('셜록'), 500);
  assert.ok(app.canPlay());
});

test('로그인하지 않으면 방을 만들 수 없고 접속도 만들지 않음', async () => {
  let connected = 0;
  const app = await browser({ signedIn: false, store: (s) => { connected++; return s; } }).start();
  await until(() => app.box().includes('회원가입 또는 로그인'));
  for (const label of ['방 만들기', '혼자 연습']) app.press(label);
  await sleep(50);
  assert.ok(app.onHome());
  assert.equal(connected, 0);
});

test('로그인하지 않은 채 초대 링크를 열어도 입장하지 않음', async () => {
  const app = browser({ signedIn: false, store: () => { throw new Error('접속하면 안 됨'); } });
  const code = await app.backend.connect('host').createRoom('방장');
  globalThis.location.href = `http://localhost/?room=${code}`;
  await app.start();
  await sleep(80);
  assert.ok(app.onHome());
  assert.equal(Object.keys(await app.backend.connect('host').read(code, 'members')).length, 1);
});

test('게임 화면을 다시 그려도 채팅 칸은 떼어내지 않음', async () => {
  const app = await browser().start();
  const code = await app.play();
  const path = (node, target, trail = []) => (node === target ? [...trail, node]
    : typeof node === 'string' ? null
      : node.children.reduce((found, c) => found ?? path(c, target, [...trail, node]), null));
  const input = () => find(app.root, (n) => n.tag === 'input' && n.attrs.class === 'chat-input')[0];
  await until(input);
  const first = input();
  const chain = path(app.root, first);
  const removed = [];
  // 입력 칸을 담은 조상들이 자식을 갈아끼우면 입력이 끊긴다.
  for (const node of chain.slice(0, -1)) {
    const real = node.replaceChildren.bind(node);
    node.replaceChildren = (...next) => {
      removed.push(node.attrs.class ?? node.tag);
      real(...next);
    };
  }
  await app.backend.connect('friend').sendChat(code, '안녕하세요');
  await until(() => text(app.root).includes('안녕하세요'));
  await sleep(1400); // 봇과 상태 변화로 다시 그리는 동안
  assert.deepEqual(removed, []);
  assert.equal(input(), first);
  assert.ok(text(app.root).includes('채팅'));
  await app.quit();
});

test('대기실에 채팅이 있고 혼자 연습에는 없음', async () => {
  const app = await browser().start();
  await until(app.canPlay);
  app.press('방 만들기');
  await until(() => app.button('게임 시작'));
  assert.equal(find(app.root, (n) => n.attrs.class === 'chat-input').length, 1);
  app.press('나가기');
  await until(app.canPlay);
  app.press('혼자 연습');
  await until(() => app.button('게임 시작'));
  assert.equal(find(app.root, (n) => n.attrs.class === 'chat-input').length, 0);
  app.press('나가기');
  await until(app.onHome);
});
