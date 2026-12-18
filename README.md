# g3biz.kr — GGG (Greater Good Grove)

GGG의 서비스 목록, 지금 하는 일, 소개, 연락처를 보여주는 한 페이지짜리 정적 사이트입니다.
Astro로 만들고, Cloudflare Pages에 올라갑니다.

배포·도메인 연결은 [docs/deploy-guide.md](docs/deploy-guide.md)를 보세요.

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

`services` 배열에 항목을 추가하거나 지웁니다. **배열 순서가 곧 표의 순서**입니다.

```ts
{
  id: 'my-app',                 // 영어 소문자·숫자·하이픈. 주소 g3biz.kr/#my-app 이 됩니다
  name: 'My App',
  url: 'https://my-app.example',// 없으면 지우세요 (종료·출시 전 서비스)
  repo: 'https://github.com/makemeha2/my-app', // 공개 저장소만. 없으면 지우세요 (GitHub 아이콘이 사라짐)
  status: 'running',            // 'running' | 'coming-soon' | 'archived'
  summary: '표에 보이는 한 줄 설명',
  description: 'details(아래로 펼침)에 보이는 설명.\n줄바꿈은 \\n 으로.',
  since: '2026',                // 선택
  period: '2024 – 2025',        // 선택 (종료된 서비스의 운영 기간 등)
  stack: [                      // details에 보이는 기술 스택. 없으면 지우세요
    { label: 'front', value: 'React 19 · TypeScript' },
    { label: 'infra', value: 'Cloudflare Pages' },
  ],
  screenshots: [],              // 0~3장
},
```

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
