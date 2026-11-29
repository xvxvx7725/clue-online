// 온라인 저장소를 한 번만 만들어 쓰고, 로그인이 바뀌면 버린다.
export function createConnection(make) {
  let promise = null;
  return {
    get: () => (promise ??= make().catch((error) => {
      promise = null;
      throw error;
    })),
    reset: () => { promise = null; },
  };
}
