# 탐정 아바타 8종 (Gemini 프롬프트)

용의자 6명(플럼, 화이트, 스칼렛, 그린, 머스타드, 피콕)과 **다른 인물**입니다. 비율 1:1, 파일 이름 `avatar_d1.png` ~ `avatar_d8.png`.
그림을 받기 전에는 게임이 탐정말 그림을 대신 씁니다.

## 먼저 보내기
이미 만든 게임 그림 한 장을 첨부하고 보냅니다.

```
We are continuing a set of 2D illustrations for a browser murder-mystery board game. Match the art style of the attached image exactly: flat 2D hand-drawn, clean dark-green ink outlines (#17231f), cel shading, subtle paper grain. I will ask for one detective avatar at a time. Every avatar: aspect ratio 1:1, head and shoulders, facing front, face large and centred so it reads inside a small circle, plain flat background, original character who looks nothing like earlier characters, no text, letters, logos or watermarks. Reply "ready".
```

| 파일 | 해금 | 프롬프트 |
|---|---|---|
| `avatar_d1.png` | 처음부터 | `A young rookie detective with short curly hair, flat cap and brown trench coat, eager grin. Background pale sage #c9d6cc.` |
| `avatar_d2.png` | 처음부터 | `A calm young woman detective with a high ponytail, round tortoiseshell glasses, mustard scarf and dark coat. Background deep green #17332f.` |
| `avatar_d3.png` | 처음부터 | `A cheerful stocky detective with a bowler hat, ginger beard and checked waistcoat. Background pale sage #c9d6cc.` |
| `avatar_d4.png` | 처음부터 | `A small clever child detective with a large deerstalker cap and magnifying glass. Background deep green #17332f.` |
| `avatar_d5.png` | 첫 해결 | `A sharp inspector with slicked silver-streaked hair, long dark overcoat and loosened tie, confident half smile. Background deep red #7d2a28.` |
| `avatar_d6.png` | 번개 추리 | `A brilliant eccentric detective with wild white-blond hair, one eyebrow raised, goggles pushed up on the forehead, teal coat. Background brass gold #d1a645.` |
| `avatar_d7.png` | 연속 해결 | `A legendary elegant woman detective with silver bob hair, wide-brimmed black hat and brooch, knowing gaze. Background deep red #7d2a28.` |
| `avatar_d8.png` | 베테랑 | `A veteran police chief with weathered face, grey stubble, peaked cap and medal on a navy coat, steady eyes. Background brass gold #d1a645.` |

받은 그림을 올려 주시면 크기를 줄여 `assets/`에 넣고 `src/ui/avatars.js`에 등록합니다.
