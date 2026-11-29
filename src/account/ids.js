// 아이디·비밀번호 로그인. Firebase에는 아이디를 예약 도메인의 메일 주소로 바꿔 보낸다.
export function normalizeId(value) {
  const id = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9]{4,16}$/.test(id) ? id : null;
}

export const emailFor = (id) => `${id}@clue.example.com`;

const WRONG = '아이디 또는 비밀번호가 틀렸습니다.';
const MESSAGES = {
  'auth/email-already-in-use': '이미 있는 아이디입니다.',
  'auth/invalid-credential': WRONG,
  'auth/invalid-login-credentials': WRONG,
  'auth/wrong-password': WRONG,
  'auth/user-not-found': WRONG,
  'auth/operation-not-allowed': '아이디 로그인이 아직 켜져 있지 않습니다. 손님으로는 할 수 있습니다.',
  'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
  'auth/too-many-requests': '시도가 너무 많았습니다. 잠시 뒤에 다시 해 주세요.',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
  PERMISSION_DENIED: '기록을 저장할 수 없습니다. Firebase 보안 규칙을 새로 게시해야 합니다.',
};

export function authMessage(error) {
  if (MESSAGES[error?.code]) return MESSAGES[error.code];
  if (/permission.?denied/i.test(error?.message ?? '')) return MESSAGES.PERMISSION_DENIED;
  return '처리하지 못했습니다. 다시 시도해 주세요.';
}
