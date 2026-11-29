export const SUSPECTS = ['플럼', '화이트', '스칼렛', '그린', '머스타드', '피콕'];
export const WEAPONS = ['밧줄', '단검', '렌치', '권총', '촛대', '파이프'];
export const ROOMS = ['마당', '게임룸', '서재', '식당', '차고', '거실', '부엌', '침실', '욕실'];
export const ALL_CARDS = [...SUSPECTS, ...WEAPONS, ...ROOMS];
export const CENTER = '중앙';

// 참가자의 탐정말 색. 용의자와는 관계가 없다.
export const PIECES = ['보라', '하양', '빨강', '초록', '노랑', '파랑'];

export const PASSAGES = { 부엌: '서재', 서재: '부엌', 마당: '차고', 차고: '마당' };

export function categoryOf(card) {
  if (SUSPECTS.includes(card)) return 'suspect';
  if (WEAPONS.includes(card)) return 'weapon';
  return 'room';
}
