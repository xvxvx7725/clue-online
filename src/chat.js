// 채팅의 공통 규칙. 화면과 저장소가 함께 쓴다.
export const CHAT_LIMIT = 100;
const SHOWN = 100;

// 한 줄로 만들고 길이를 자른다. 길이는 보안 규칙과 같은 단위(UTF-16)로 센다.
export function cleanMessage(value) {
  let text = '';
  for (const char of String(value ?? '').replace(/\s+/g, ' ').trim()) {
    if (text.length + char.length > CHAT_LIMIT) break;
    text += char;
  }
  return text.trim();
}

export const listMessages = (room) => Object.entries(room?.chat ?? {})
  .filter(([, m]) => typeof m?.text === 'string' && typeof m.at === 'number')
  .sort(([a, x], [b, y]) => x.at - y.at || a.localeCompare(b))
  .slice(-SHOWN)
  .map(([id, m]) => ({ id, ...m }));

// 틀린 선언으로 탈락한 사람은 정답을 알기 때문에 게임이 끝날 때까지 보낼 수 없다.
export const canChat = (room, uid) => Boolean(room?.members?.[uid])
  && !(room.meta?.status === 'playing' && room.public?.eliminated?.[uid]);
