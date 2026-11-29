import test from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler } from '../src/host/timer.js';

// 숨은 탭의 타이머 제한을 피하려면 대기는 Worker 안에서 해야 한다.
test('Worker로 기다리고 취소하면 실행하지 않음', () => {
  const posted = [];
  let worker;
  class FakeWorker {
    constructor() { worker = this; }
    postMessage(message) { posted.push(message); }
  }
  const schedule = createScheduler({ Worker: FakeWorker, makeUrl: () => 'blob:x' });
  const ran = [];
  schedule(() => ran.push('a'), 1000);
  const cancel = schedule(() => ran.push('b'), 0);
  assert.deepEqual(posted.map((m) => m.ms), [1000, 0]);
  cancel();
  for (const { id } of posted) worker.onmessage({ data: id });
  worker.onmessage({ data: posted[0].id });
  assert.deepEqual(ran, ['a']);
});

test('Worker가 없거나 만들 수 없으면 setTimeout', async () => {
  class Broken { constructor() { throw new Error('blocked'); } }
  for (const Worker of [undefined, Broken]) {
    const schedule = createScheduler({ Worker, makeUrl: () => 'blob:x' });
    const ran = [];
    schedule(() => ran.push('x'), 1)();
    await new Promise((resolve) => schedule(resolve, 5));
    assert.deepEqual(ran, []);
  }
});
