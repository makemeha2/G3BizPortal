# g3biz.kr — GGG (Greater Good Grove)

GGG의 서비스 목록, 지금 하는 일, 소개, 연락처를 보여주는 한 페이지짜리 정적 사이트입니다.
Astro로 만들고, Cloudflare Pages에 올라갑니다.

배포·도메인 연결은 [docs/deploy-guide.md](docs/deploy-guide.md)를 보세요.

## 물어보기

방문자의 질문에 승인한 문서만 읽고 답하는 띠입니다. 사이트와 따로 배포하는 `worker/` 가 답을 만듭니다.
설정, 로컬 실행, 문서 올리기, 끄는 방법은 [물어보기 운영 안내](docs/deploy-guide.md#물어보기-운영-안내)에 있습니다.

`worker` 폴더에서 쓰는 명령:

```bash
npm test                # 자동 테스트 (실제 검색·Claude를 부르지 않음)
npm run docs -- check   # 문서 확인 (approve, upload)
npm run eval -- --model <이름>
npm run examples -- approve <결과 파일>
npm run scan-public     # push 전에 금지어와 키 확인
```

## 로컬에서 실행하기

Node 26이 필요합니다(`.node-version`).

```bash
fnm use 26
npm install
npm run dev      # http://localhost:4321
npm test         # 빌드 + 테스트
```

## 내용 고치기 — 파일은 하나뿐입니다

사이트에 보이는 글은 전부 [`src/data/site.ts`](src/data/site.ts) 에 있습니다.
고친 뒤 `npm test` 가 통과하면 commit → push 하세요. Cloudflare Pages가 자동으로 다시 배포합니다.

### '지금 하는 일(now)' 바꾸기

```ts
now: {
  date: '2026-12-18',          // YYYY-MM-DD
  text: '요즘 고민하는 한 줄',
},
```

### 서비스 추가 · 삭제 · 순서 바꾸기

`services` 배열에 항목을 추가하거나 지웁니다. **배열 순서가 곧 숲과 목록의 순서**입니다.

```ts
{
  id: 'my-app',                 // 영어 소문자·숫자·하이픈. 주소 g3biz.kr/#my-app 이 됩니다
  name: 'My App',
  url: 'https://my-app.example',// 없으면 지우세요 (종료·출시 전 서비스)
  repo: 'https://github.com/makemeha2/my-app', // 공개 저장소만. 없으면 지우세요
  status: 'running',            // 'running' | 'coming-soon' | 'archived'
  tree: 'oak',                  // 선택, running만: 'oak'(둥근 나무) | 'pine'(침엽수) | 'fruit'(열매 나무)
  // regrowing: true,           // 선택, archived만: 후속을 기획 중이면 그루터기에 새순이 돋습니다
  summary: '목록에 보이는 짧은 한 줄 설명',
  why: '왜 만들었는지 한 줄',     // 선택. '자세히' 맨 위에 보입니다
  description: '자세히를 누르면 보이는 설명.\n줄바꿈은 \\n 으로.',
  since: '2026',                // 선택
  period: '2024 – 2025',        // 선택 (종료된 서비스의 운영 기간 등)
  stack: [                      // '자세히'에 보이는 기술 스택. 없으면 지우세요
    { label: 'front', value: 'React 19 · TypeScript' },
    { label: 'infra', value: 'Cloudflare Pages' },
  ],
  screenshots: [],              // 0~3장
},
```

**그림은 상태를 따라갑니다.** `running`은 나무, `coming-soon`은 새싹, `archived`는 그루터기입니다.
상태를 바꿀 때 맞지 않는 `tree`나 `regrowing`이 남아 있으면 `npm test` 가 지우라고 알려줍니다.
도트 글꼴과 링크 미리보기 이미지(`/og.png`)는 빌드할 때 이 파일의 내용으로 자동으로 다시 만들어집니다.

### 스크린샷 넣기

1. 이미지를 `public/shots/<id>/` 에 넣습니다 (예: `public/shots/heysodiary/1.jpg`). 서비스당 3장까지.
2. `screenshots` 에 경로·설명·실제 픽셀 크기를 적습니다.

```ts
screenshots: [
  { src: '/shots/heysodiary/1.jpg', alt: '일기 작성 화면', width: 1280, height: 800 },
],
```

경로가 틀리거나, 파일이 없거나, 4장 이상이면 `npm test` 가 알려줍니다.

### 아직 채우지 않은 곳 찾기

```bash
git grep -n TODO src/data
```

연락처(`contacts`)에 TODO가 남아 있으면 g3biz.kr 도메인을 연결하기 전에 꼭 채우세요.
