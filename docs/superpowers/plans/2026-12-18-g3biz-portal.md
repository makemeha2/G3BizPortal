# g3biz.kr GGG 포털 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** g3biz.kr에 올릴 GGG 포털을 만든다. 서비스 목록, 각 서비스의 details, '지금 하는 일', 소개, 연락처가 담긴 한 페이지 정적 사이트다.

**Architecture:** Astro 정적 빌드로 `dist/index.html` 한 장을 만든다. 운영자가 고치는 데이터는 `src/data/site.ts` 하나에만 둔다. 서비스 표의 행과 details 패널은 둘 다 이 데이터에서 생성된다. details는 CSS `:target`으로 열리므로 JS가 없어도 동작한다. 작은 스크립트 하나가 ESC, 배경 클릭, 포커스 이동만 보탠다.

**Tech Stack:** Astro 7.x, TypeScript, Vitest, happy-dom(스크립트 테스트), node-html-parser(빌드 결과 테스트), Cloudflare Pages(Git 연동)

**Spec:** `docs/superpowers/specs/2026-12-18-g3biz-portal-design.md` (시각 기준: `.superpowers/brainstorm/446-1797571160/content/style-a-v2.html`의 "표 1")

## Global Constraints

- Node: Astro 7은 `node >=22.23.4`가 필요하다. 프로젝트 루트의 `.node-version`에 `26`을 쓴다. 이 PC의 fnm 기본값은 v20이므로 명령은 PowerShell에서 `fnm use 26` 후 실행한다. Git Bash는 fnm 훅 오류가 난다.
- 사이트에 실명을 쓰지 않는다. 이름은 `GGG` / `Greater Good Grove`만.
- 언어는 한국어(`<html lang="ko">`). 섹션 제목은 소문자 영어 `services`, `now`, `about`, `contact`.
- 스타일 값
  - 흰 바탕. 글꼴 `Verdana, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`, 본문 12px(모바일 13px).
  - 링크 색 `#094`에 밑줄. 로고 글자 `GGG`는 `Georgia, serif` 굵게.
- 표(가로선형)
  - 머리줄 `name | description | status | (빈칸)`. 머리줄 위 `2px solid #094`, 아래 `1px solid #094`.
  - 각 행 아래 `1px solid #ddd`. 세로선 없음.
  - 상태 글자는 `#777`이고 표기는 `running` / `coming soon` / `archived`.
- 금지 요소: 웹폰트, 외부 CSS/JS, 그라데이션, 그림자 카드, 둥근 카드 그리드, 애니메이션/트랜지션, 호버 효과(밑줄·색 외), 이모지 아이콘.
- details 패널: PC는 최대 폭 620px 창에 반투명 배경, 모바일(폭 ≤ 720px)은 화면 전체. 제목줄 아래 `2px solid #094`. 닫기 방법은 `[close]`, ESC, 배경 클릭.
- 스크린샷은 서비스당 0~3장, 경로는 `public/shots/<id>/`. 0장이면 스크린샷 영역을 렌더링하지 않는다.
- 확인 안 된 사실(운영 기간, 종료 사유, 출시 시점)은 지어내지 않고 문자열 `TODO`로 둔다.
- `.superpowers/`, `dist/`, `node_modules/`, `.astro/`는 git에 넣지 않는다.

## Review Focus

1. **url이 없는 서비스(archived, coming-soon):** 이름은 링크가 아닌 일반 굵은 글씨여야 하고, details에 `site` 줄이 없어야 한다. → Task 3, Task 4 테스트
2. **스크린샷 0장인 서비스:** details에 빈 회색 칸이나 빈 컨테이너가 남지 않아야 한다. → Task 4 테스트
3. **모바일 375px에서 긴 이름이나 설명:** 가로 스크롤이 생기면 안 된다(`scrollWidth <= clientWidth`). → Task 6 검증
4. **존재하지 않는 해시(`/#foo`)로 들어오거나, details 해시로 바로 들어오는 경우:** 앞의 경우는 페이지가 정상이고 스크립트 오류가 없어야 한다. 뒤의 경우는 해당 패널이 열린 채로 보여야 한다. → Task 4 테스트
5. **키보드만 쓰는 사용자:** details가 열리면 포커스가 `[close]`로 가야 하고, ESC로 닫혀야 한다. → Task 4 테스트

---

### Task 1: 프로젝트 뼈대, 테스트 환경, git

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `.node-version`, `.gitignore`, `src/pages/index.astro`(임시), `tests/build/smoke.test.ts`

**Interfaces:**
- Produces:
  - `npm run build` → `dist/index.html`
  - `npm test` = `astro build && vitest run`
  - 헬퍼 `tests/build/load.ts`의 `loadBuiltPage(): HTMLElement`. node-html-parser로 `dist/index.html`을 파싱해 root를 돌려준다.

- [ ] **Step 1: 스캐폴드.** PowerShell에서 `fnm use 26` 후 `npm create astro@latest . -- --template minimal --no-git --skip-houston --yes`를 실행한다. 폴더가 비어 있지 않다며 거부하면, 스크래치 폴더에 만들고 파일을 옮긴다.
- [ ] **Step 2: 개발 의존성 설치.** `npm i -D vitest happy-dom node-html-parser`. `vitest.config.ts`는 `getViteConfig()`(from `astro/config`)로 감싼다. `package.json`의 `"test"`를 `"astro build && vitest run"`으로 둔다.
- [ ] **Step 3: 설정 파일.** `.node-version`에 `26`을 쓴다. `.gitignore`에 `node_modules/ dist/ .astro/ .superpowers/`를 넣는다.
- [ ] **Step 4: 실패하는 스모크 테스트를 쓴다.** 파일은 `tests/build/smoke.test.ts`.

```ts
import { loadBuiltPage } from './load';
test('built page is Korean and titled GGG', () => {
  const root = loadBuiltPage();
  expect(root.querySelector('html')?.getAttribute('lang')).toBe('ko');
  expect(root.querySelector('title')?.text).toContain('GGG');
});
```

- [ ] **Step 5: 실행해서 FAIL을 확인한다.** `npm test`. 템플릿의 lang/title이 달라서 실패해야 한다.
- [ ] **Step 6: 임시 `index.astro`를 고친다.** `<html lang="ko">`, `<title>GGG — Greater Good Grove</title>`.
- [ ] **Step 7: 다시 실행해서 PASS를 확인한다.** `npm test`
- [ ] **Step 8: git 초기화와 첫 커밋.** `git init -b main`. 스펙과 플랜 문서도 함께 커밋한다.

```bash
git add -A && git commit -m "chore: scaffold Astro project with vitest"
```

---

### Task 2: 데이터 모델과 검증

**Files:**
- Create: `src/data/types.ts`, `src/data/validate.ts`, `src/data/site.ts`
- Test: `tests/data/validate.test.ts`

**Interfaces:**
- Produces (`src/data/types.ts`):

```ts
export type Status = 'running' | 'coming-soon' | 'archived';
export const STATUS_LABEL: Record<Status, string>; // running / coming soon / archived
export interface Screenshot { src: string; alt: string; width: number; height: number }
export interface Service {
  id: string; name: string; url?: string; status: Status;
  summary: string; description: string;
  since?: string; period?: string;
  screenshots: Screenshot[];
}
export interface Contact { label: string; url: string }
export interface Site {
  title: string; tagline: string; about: string[];
  now: { date: string; text: string };
  contacts: Contact[]; services: Service[];
}
```

- Produces:
  - `validateSite(site: Site): string[]` (`src/data/validate.ts`). 오류 메시지 배열을 돌려주고, 문제가 없으면 `[]`.
  - `export const site: Site` (`src/data/site.ts`)

- [ ] **Step 1: 실패하는 테스트를 쓴다.** 파일은 `tests/data/validate.test.ts`. 정상 픽스처 `ok: Site` 하나를 만들고 아래 케이스를 확인한다.
  - `validateSite(ok)` → `[]`
  - id 중복 → 메시지에 `duplicate id` 포함
  - id가 `/^[a-z0-9-]+$/`에 안 맞음(예: `"Order Fit"`) → `invalid id`
  - 스크린샷 4장 → `at most 3 screenshots`
  - 스크린샷 src가 `/shots/<id>/`로 시작하지 않음 → `screenshot path`
  - 스크린샷 width/height가 양의 정수가 아님 → `screenshot size`
  - 스크린샷 alt가 빈 문자열 → `alt`
  - 서비스 url이 `https://`로 시작하지 않음 → `url must be https`
  - 연락처 url이 `https://`나 `mailto:`가 아님 → `contact url`
  - `now.date`가 `YYYY-MM-DD` 형식이 아님 → `now.date`
  - summary가 빈 문자열 → `summary`

  실데이터 테스트도 넣는다.
  - `validateSite(site)` → `[]`
  - `site.services`의 모든 스크린샷 `src`에 대해 `existsSync('public' + src)`가 true

- [ ] **Step 2: 실행해서 FAIL을 확인한다.** `npx vitest run tests/data`. 모듈이 없어서 실패해야 한다.
- [ ] **Step 3: `types.ts`와 `validate.ts`를 구현한다.**
- [ ] **Step 4: `site.ts`에 초기 데이터를 채운다.**
  - 스펙 7장 표의 5개 서비스를 순서대로 넣는다. id는 `orderfit`, `orderfit-blog`, `heyso-minigames`, `ddeom`, `heysodiary`.
  - summary는 스펙 초안 그대로 쓴다. heyso-minigames의 summary는 `TODO`.
  - description은 `TODO`, screenshots는 `[]`.
  - tagline은 `더 넓은 곳에 이익이 되는 소프트웨어를 만듭니다.`
  - about은 스펙 5.5에 맞춘 2~3줄 초안.
  - now는 `{ date: '2026-12-18', text: 'TODO' }`.
  - contacts는 github, kakaotalk, linkedin, e-mail 4개. url 자리표시는 `https://example.com/TODO-github` 같은 형태로, e-mail은 `mailto:TODO@example.com`.
- [ ] **Step 5: 실행해서 PASS를 확인한다.** `npx vitest run tests/data`
- [ ] **Step 6: 커밋.** `git commit -m "feat: site data model and validation"`

---

### Task 3: 메인 페이지 (PC·모바일 레이아웃)

**Files:**
- Create: `src/layouts/Base.astro`, `src/components/ServiceTable.astro`, `src/components/Contacts.astro`, `src/styles/site.css`, `public/favicon.svg`
- Modify: `src/pages/index.astro`
- Test: `tests/build/page.test.ts`

**Interfaces:**
- Consumes: `site`, `STATUS_LABEL`, `Service` (Task 2), `loadBuiltPage()` (Task 1)
- Produces: 각 서비스 행 `tr[data-service="<id>"]`. 그 안의 details 링크 `a.details-link[href="#<id>"]`(Task 4가 사용).

- [ ] **Step 1: 실패하는 테스트를 쓴다.** 파일은 `tests/build/page.test.ts`. 빌드 결과에 대해 아래를 확인한다.
  - 서비스 행 수 = `site.services.length`, 순서도 같다.
  - url이 있는 서비스는 이름이 `a[href=url]`, 없는 서비스(`heysodiary`, `ddeom`)는 이름 칸에 `a`가 없다.
  - 각 행의 상태 텍스트 = `STATUS_LABEL[status]`, details 링크 href = `#<id>`.
  - `h1`에 `GGG — Greater Good Grove`가 있다.
  - `now` 섹션에 `site.now.date`가 있다.
  - 연락처 링크 4개의 href = `site.contacts[i].url`이고, 외부 링크에는 `rel="noopener"`가 있다.
  - `<link rel="stylesheet">`와 `<script src>`가 모두 외부 도메인(`http`로 시작)이 아니다.
  - `meta[name=description]`과 `meta[property="og:title"]`이 있고, `link[rel=icon]`이 있다.
- [ ] **Step 2: 실행해서 FAIL을 확인한다.** `npm test`
- [ ] **Step 3: `Base.astro`를 구현한다.**
  - `<head>`에 charset, viewport, title, description(=tagline), og:title, og:description, og:url `https://g3biz.kr/`, og:image `/og.png`(Task 5에서 생성), favicon `/favicon.svg`(초록 `G` 한 글자)를 넣는다.
- [ ] **Step 4: `index.astro`와 컴포넌트, `site.css`를 구현한다.**
  - 구조: PC에서는 왼쪽 본문(h1 → tagline → services → now → about), 오른쪽 170px 메뉴(GGG 로고글자 → contact → g3biz.kr)를 `border-left: 1px solid #ddd`로 나눈다.
  - `≤ 720px`에서는 상단에 `GGG Greater Good Grove`, 그 바로 밑에 위아래 1px `#ddd` 선 사이로 연락처 한 줄(`·` 구분)을 둔다.
  - 모바일 서비스 행: 표를 CSS로 블록화해 두 줄로 만든다. 1줄은 이름과 오른쪽 정렬 `상태 · details`, 2줄은 설명이다. 첫 행 위 `2px solid #094`, 행마다 아래 `1px solid #ddd`. 머리줄은 숨긴다.
  - 마크업은 한 벌로 하고 CSS로만 재배치한다(데이터 중복 렌더링 금지).
  - 시각 기준은 시안 파일의 "표 1"과 모바일 화면이다.
- [ ] **Step 5: 실행해서 PASS를 확인한다.** `npm test`
- [ ] **Step 6: 커밋.** `git commit -m "feat: main page layout (desktop + mobile)"`

---

### Task 4: details 패널

**Files:**
- Create: `src/components/DetailsPanel.astro`, `src/scripts/details.ts`
- Modify: `src/pages/index.astro`, `src/styles/site.css`
- Test: `tests/build/details.test.ts`, `tests/scripts/details.test.ts`

**Interfaces:**
- Consumes: `Service`, `STATUS_LABEL` (Task 2), `a.details-link[href="#<id>"]` (Task 3)
- Produces:
  - 서비스마다 `section.details#<id>[role=dialog][aria-labelledby]`. 안에 `.details-panel`이 있고, 닫기 링크는 `a.details-close[href="#"]`.
  - `initDetails(doc: Document): void` (`src/scripts/details.ts`). `index.astro`의 `<script>`에서 `initDetails(document)`로 호출한다.

- [ ] **Step 1: 실패하는 빌드 테스트를 쓴다.** 파일은 `tests/build/details.test.ts`.
  - `section.details` 수 = 서비스 수이고, 각 id = 서비스 id다.
  - url이 있는 서비스: 패널에 `site` 행이 있고 링크 href = url이다. 없는 서비스: `site` 행이 없다.
  - `since`가 있으면 `since` 행, `period`가 있으면 `period` 행이 있다.
  - 스크린샷 0장이면 `.details-shots`가 없다. n장이면 `.details-shots img`가 n개이고, 각각 `alt`, `loading="lazy"`, `width`/`height`를 가진다.
  - 각 패널에 `a.details-close[href="#"]`와 description 텍스트가 있다.
- [ ] **Step 2: 실패하는 스크립트 테스트를 쓴다.** 파일은 `tests/scripts/details.test.ts`(`// @vitest-environment happy-dom`). 최소 DOM(링크 1개와 `section.details#x`, 그 안에 `.details-panel`과 `.details-close`)으로 확인한다.
  - `location.hash='#x'` 후 `hashchange`가 일어나면 `document.activeElement`가 `#x .details-close`다.
  - `#x`가 열린 상태에서 `keydown` Escape가 일어나면 `location.hash`가 `''` 또는 `'#'`다.
  - `#x`가 열린 상태에서 `section#x` 자체(배경)를 클릭하면 닫힌다. `.details-panel` 내부를 클릭하면 닫히지 않는다.
  - `location.hash='#foo'`(없는 id)일 때 `initDetails`와 `hashchange`가 예외를 던지지 않는다.
  - 초기 해시가 `#x`인 상태에서 `initDetails`를 호출하면 포커스가 `#x .details-close`로 간다.
- [ ] **Step 3: 실행해서 FAIL을 확인한다.** `npm test`
- [ ] **Step 4: `DetailsPanel.astro`와 CSS를 구현한다.**
  - 기본은 `display:none`이고 `.details:target`일 때 `position:fixed; inset:0; background:rgba(0,0,0,.35)`의 오버레이가 된다.
  - 패널은 흰 바탕, `1px solid #888`, 최대 폭 620px. `≤720px`에서는 패널이 화면 전체를 채우고 테두리가 없다.
  - 내용 순서는 제목줄(이름 + `[close]`) → 정보 표(status / site ↗ / since / period) → 스크린샷 → 설명이다.
  - 스크린샷은 PC에서 가로 나란히, 모바일에서 `overflow-x:auto`로 옆으로 넘긴다.
  - 트랜지션은 넣지 않는다. 이미지는 `astro:assets`의 `<Image>`를 쓰지 않고 `public/` 경로 그대로 쓴다. `width`/`height` 속성은 `Screenshot` 데이터 값을 그대로 쓴다.
- [ ] **Step 5: `initDetails`를 구현한다.**
  - 닫기는 `location.hash = ''`로 한다. `:target`이 해제되도록 replaceState는 쓰지 않는다.
  - 열릴 때 `.details-close`로 포커스를 옮긴다.
- [ ] **Step 6: 실행해서 PASS를 확인한다.** `npm test`
- [ ] **Step 7: 커밋.** `git commit -m "feat: details panels with :target and keyboard support"`

---

### Task 5: 콘텐츠 채우기 (설명 초안, 웹 스크린샷, OG 이미지)

**Files:**
- Modify: `src/data/site.ts`
- Create: `public/shots/orderfit/*.jpg`, `public/shots/orderfit-blog/*.jpg`, `public/shots/heyso-minigames/*.jpg`, `public/og.png`

**Interfaces:**
- Consumes: `Site` 타입과 `validateSite` 실데이터 테스트(Task 2). 이 테스트가 이미지 파일의 존재도 확인한다.

- [ ] **Step 1: 설명 초안을 쓴다.**
  - 근거: https://orderfit.biz, https://blog.orderfit.biz, https://heyso-minigames.pages.dev, `C:\Projects\HeysoRoutine\docs\requirements.md`, `C:\Projects\HeysoDiary\CLAUDE.md`와 `HeysoDiaryDocs/`
  - 서비스마다 summary 1줄(표에 맞게 40자 안팎)과 description 2~4줄을 쓴다.
  - 사실로 확인되지 않는 기간·사유·수치는 `TODO`로 둔다. heyso-minigames는 실제 게임 목록을 보고 summary를 쓴다.
- [ ] **Step 2: 웹 스크린샷을 캡처한다.**
  - 내장 브라우저를 1280×800으로 맞추고 OrderFit, OrderFit Blog, heyso-minigames를 각 1~3장(첫 화면과 핵심 화면) 캡처한다.
  - 캡처는 `scale: 1` 스크린샷으로 하고, 저장된 파일을 `public/shots/<id>/1.jpg`, `2.jpg`…로 복사한다.
  - 각 이미지의 실제 픽셀 크기를 width/height로 기록한다.
  - 로그인이 필요한 화면, 개인 정보가 보이는 화면은 캡처하지 않는다.
- [ ] **Step 3: `site.ts`에 반영한다.** description, screenshots(src/alt/width/height)를 넣는다. 띄엄과 HeysoDiary는 screenshots `[]`(운영자가 나중에 제공).
- [ ] **Step 4: OG 이미지를 만든다.** 1200×630 크기에 흰 바탕, Georgia 굵은 초록 `GGG`, 그 아래 Verdana `Greater Good Grove · g3biz.kr`만 넣는다. 스크래치 HTML을 내장 브라우저에서 1200×630으로 캡처해 `public/og.png`로 저장한다.
- [ ] **Step 5: 실행해서 PASS를 확인한다.** `npm test`. 실데이터 검증과 이미지 존재 확인이 통과해야 한다.
- [ ] **Step 6: 커밋.** `git commit -m "content: service descriptions, screenshots, og image"`

---

### Task 6: 화면 검증 (PC 한 화면, 모바일 첫 화면, 가로 넘침)

**Files:**
- Modify: `src/styles/site.css`(필요할 때만)

- [ ] **Step 1: 미리보기 서버를 실행한다.** `npm run build && npx astro preview`(백그라운드). 내장 브라우저로 연다.
- [ ] **Step 2: PC 1280×800을 확인한다.**
  - JS로 `document.documentElement.scrollHeight <= innerHeight`를 확인한다. 기대값은 `true`(스크롤 없음).
  - 스크린샷을 찍어 시안의 "표 1"과 나란히 비교한다. 선, 색, 글자 크기, 오른쪽 메뉴를 본다.
- [ ] **Step 3: 모바일 375×812를 확인한다.**
  - 연락처 줄의 `getBoundingClientRect().bottom`과 now 섹션 bottom이 모두 `< 660`이어야 한다.
  - `document.documentElement.scrollWidth <= clientWidth`여야 한다.
- [ ] **Step 4: details 동작을 확인한다.**
  - `/#orderfit`과 `/#heysodiary`로 직접 들어가 패널이 열린 채로 보이는지 본다.
  - `[close]`, ESC, 배경 클릭으로 각각 닫히는지 본다.
  - 모바일에서 패널이 화면 전체를 덮고 스크린샷이 옆으로 넘어가는지 본다.
- [ ] **Step 5: 고친 게 있으면 `npm test` 후 커밋한다.** `git commit -m "fix: layout adjustments from visual check"`

---

### Task 7: 운영·배포 문서

**Files:**
- Create: `README.md`, `docs/deploy-guide.md`

- [ ] **Step 1: `README.md`를 쓴다.** 운영자용이고 한국어로 쓴다. 들어갈 내용:
  - 로컬 실행: `fnm use 26`, `npm i`, `npm run dev`
  - '지금 하는 일' 바꾸기: `site.ts`의 `now` 두 줄 → `npm test` → commit/push
  - 서비스 추가·삭제·상태 변경
  - 스크린샷 넣기: `public/shots/<id>/`, 3장 이하, width/height 기록
  - 남은 `TODO` 찾기: `git grep TODO src/data`
- [ ] **Step 2: `docs/deploy-guide.md`를 쓴다.** 운영자가 직접 따라 하는 순서다.
  1. GitHub에 **private** 저장소를 만들고 `git remote add origin … && git push -u origin main`
  2. Cloudflare 대시보드 → Workers & Pages → Pages → Git 연결
     - 빌드 명령 `npm run build`, 출력 `dist`
     - Node 버전은 `.node-version`으로 고정되어 있음
  3. `*.pages.dev` 주소에서 확인. **연락처 TODO가 남아 있으면 여기서 멈춘다.**
  4. hosting.kr DNS 관리에서 기존 레코드(특히 MX·TXT)를 확인하고 기록
  5. Cloudflare에 `g3biz.kr` 사이트(zone)를 추가하고, 가져온 레코드에 4번 항목이 모두 있는지 대조
  6. hosting.kr에서 네임서버를 Cloudflare가 준 2개로 변경. 전파는 최대 24~48시간
  7. Pages 프로젝트 → Custom domains에 `g3biz.kr`과 `www.g3biz.kr` 추가
  8. `www` → `g3biz.kr` 301 리다이렉트 규칙(Redirect Rules)
  9. 확인 체크리스트: https 접속, www 리다이렉트, 메일 수신(해당 시)
- [ ] **Step 3: 커밋.** `git commit -m "docs: operator README and deploy guide"`
