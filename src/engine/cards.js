export const SUSPECTS = ['플럼', '화이트', '스칼렛', '그린', '머스타드', '피콕'];
export const WEAPONS = ['밧줄', '단검', '렌치', '권총', '촛대', '파이프'];
export const ROOMS = ['마당', '게임룸', '서재', '식당', '차고', '거실', '부엌', '침실', '욕실'];
export const ALL_CARDS = [...SUSPECTS, ...WEAPONS, ...ROOMS];
export const CENTER = '중앙';

export const COLORS = {
  플럼: '#7b4fa6', 화이트: '#f4f1e8', 스칼렛: '#c8342f',
  그린: '#2f8f55', 머스타드: '#d9a420', 피콕: '#2b6cc4',
};

export const PASSAGES = { 부엌: '서재', 서재: '부엌', 마당: '차고', 차고: '마당' };

export function categoryOf(card) {
  if (SUSPECTS.includes(card)) return 'suspect';
  if (WEAPONS.includes(card)) return 'weapon';
  return 'room';
}
