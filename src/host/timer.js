// 방장 탭이 가려지면 Chrome은 이어지는 setTimeout을 1분에 한 번으로 늦춘다.
// Worker 안의 타이머는 그 제한을 받지 않으므로 대기만 Worker에 맡긴다.
const SOURCE = 'onmessage = (e) => setTimeout(() => postMessage(e.data.id), e.data.ms);';

const plain = (fn, ms) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

export function createScheduler({
  Worker = globalThis.Worker,
  makeUrl = () => URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' })),
} = {}) {
  if (!Worker) return plain;
  let worker;
  try {
    worker = new Worker(makeUrl());
  } catch {
    return plain;
  }
  const waiting = new Map();
  let last = 0;
  worker.onmessage = ({ data: id }) => {
    const fn = waiting.get(id);
    waiting.delete(id);
    fn?.();
  };
  return (fn, ms) => {
    const id = ++last;
    waiting.set(id, fn);
    worker.postMessage({ id, ms });
    return () => waiting.delete(id);
  };
}
