// 그림 파일과 잘라 쓸 영역. 좌표는 원본 이미지의 픽셀이다.
import { SUSPECTS, WEAPONS } from '../engine/cards.js';
import { WIDTH, ROOM_RECTS } from '../engine/board.js';

const BOARD_PX = 2000;
const CELL = BOARD_PX / WIDTH;

const file = (name, width, height, crop = { x: 0, y: 0, w: width, h: height }) =>
  ({ src: `./assets/${name}.webp`, width, height, crop });

const SUSPECT_FILES = ['plum', 'white', 'scarlet', 'green', 'mustard', 'peacock'];
const WEAPON_FILES = ['rope', 'dagger', 'wrench', 'revolver', 'candlestick', 'pipe'];
// 초상에서 얼굴이 있는 정사각형 [x, y, 한 변]
const FACES = [[400, 190, 700], [435, 200, 600], [435, 200, 670], [435, 250, 640], [450, 250, 640], [370, 230, 760]];

const ART = {};
SUSPECTS.forEach((card, i) => { ART[card] = file(`suspect_${SUSPECT_FILES[i]}`, 1493, 2000); });
// 도구 그림은 둘레의 흰 여백을 조금 잘라 크게 보이게 한다.
WEAPONS.forEach((card, i) => {
  ART[card] = file(`weapon_${WEAPON_FILES[i]}`, 2000, 2000, { x: 100, y: 100, w: 1800, h: 1800 });
});
// 장소 그림은 게임판 한 장에서 칸 배치 그대로 잘라 쓴다.
for (const [room, , x, y, w, h] of ROOM_RECTS) {
  ART[room] = file('board', BOARD_PX, BOARD_PX, { x: x * CELL, y: y * CELL, w: w * CELL, h: h * CELL });
}

export const artOf = (card) => ART[card];

export function faceOf(suspect) {
  const [x, y, size] = FACES[SUSPECTS.indexOf(suspect)];
  return { ...ART[suspect], crop: { x, y, w: size, h: size } };
}
