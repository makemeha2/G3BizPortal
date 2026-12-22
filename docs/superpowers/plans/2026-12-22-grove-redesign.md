# 작은 숲 리디자인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** g3biz.kr을 승인된 '작은 숲' 디자인으로 바꾼다.

**Architecture:** 도트 그림은 빌드 때 TypeScript로 그려 PNG로 만들고 HTML에 넣는다. 서비스는 표 대신 `ul > li`(줄 + 펼침 영역)로 렌더링한다. 펼치기는 `#id` 링크라서 JS 없이 `:target`으로 열리고, 스크립트가 하나만 열기·접기를 보탠다.

**Tech Stack:** Astro 7, Vitest, happy-dom, node:zlib(PNG), subset-font(글꼴 축소), Galmuri(OFL-1.1)

**Spec:** `docs/superpowers/specs/2026-12-22-grove-redesign-design.md`, 겉모습 기준 `.superpowers/brainstorm/grove/index.html`

## Global Constraints

- 내용은 `src/data/site.ts` 한 곳. 실명 금지. 그라데이션, 그림자 카드, 이모지, 애니메이션 금지.
- 상태 글자: `운영 중` / `출시 예정` / `종료`.
- 외부 서버의 CSS, JS, 글꼴을 쓰지 않는다.
- Galmuri11은 12px·24px, Galmuri14는 15px로만 쓴다.
- '왜 만들었나' 예시 문구를 사이트에 넣지 않는다.
- 운영자가 화면을 확인하기 전에는 push하지 않는다. 커밋도 확인 뒤에 한다.

## Review Focus

1. 아래쪽 서비스를 펼치면 위쪽이 접히며 화면이 밀림 → 펼친 항목이 보이는 곳으로 이동 (Task 3)
2. `/#foo`, `/#%`, `/#now`로 접속 → 아무것도 열리지 않고 오류 없음 (Task 3)
3. site.ts에 새 글자를 추가 → 도트 글꼴에도 자동 포함 (Task 4)
4. `tree`, `regrowing`을 맞지 않는 상태에 씀 → 이유를 알려주며 빌드 실패 (Task 1)
5. 주소·저장소·스크린샷·`why`가 없는 서비스 → 빈 칸이나 빈 제목이 남지 않음 (Task 3)

---

### Task 1: 데이터 항목과 검증
**Files:** Modify `src/data/types.ts`, `src/data/validate.ts`, `src/data/site.ts`; Test `tests/data/validate.test.ts`
**Produces:** `type TreeKind = 'oak'|'pine'|'fruit'`; `Service.why?: string`, `Service.tree?: TreeKind`, `Service.regrowing?: boolean`; 한글 `STATUS_LABEL`
- [ ] 실패 테스트: 빈 `why`, 모르는 `tree`, `running`이 아닌데 `tree`, `archived`가 아닌데 `regrowing` → 각각 오류. 올바른 값은 통과
- [ ] 구현. site.ts에 새 한 줄 소개, `pine`(blog), `fruit`(minigames), `regrowing`(HeysoDiary), 연락처 한글 이름
- [ ] `npx vitest run tests/data` 통과

### Task 2: 도트 그림
**Files:** Create `src/art/bitmap.ts`, `src/art/plants.ts`, `src/art/scene.ts`; Test `tests/art/art.test.ts`
**Produces:** `class Bitmap(w,h)` `.set(x,y,hex)` `.get(x,y)` `.draw(src,x,y)` `.toPng(scale?): Buffer` `.toDataUri()`; `plantKind(s: Service): PlantKind`; `drawPlant(kind: PlantKind): Bitmap`(36×56); `sceneTile(rowH, groundH): Bitmap`(좌우가 이어짐); `ogImage(services): Bitmap`(240×126)
- [ ] 실패 테스트: 상태별 `plantKind`, 다섯 그림이 서로 다름, 맨 아랫줄이 땅에 닿음, PNG 서명과 크기
- [ ] 시안의 그리기 코드를 옮겨 구현, 테스트 통과

### Task 3: 화면과 펼치기
**Files:** Create `src/components/Grove.astro`, `ServiceList.astro`; Modify `ServiceDetails.astro`, `Contacts.astro`, `index.astro`, `site.css`, `details.ts`; Delete `ServiceTable.astro`, `Icon.astro`; Test `tests/build/*`, `tests/components/*`, `tests/scripts/details.test.ts`
**Produces:** `li.svc[data-service] > .svc-row + .svc-panel#<id>`; 토글은 `a[data-toggle="<id>"]`(식물과 '자세히')
- [ ] 테스트를 새 구조로 고침: 순서, 상태 글자, 링크, 하나만 열림, 접기 글자, 두 토글의 `aria-expanded`, 주소, 이동, 잘못된 해시, 선택 항목 생략
- [ ] 구현, `npm test` 통과

### Task 4: 글꼴, 공유 이미지, 문서
**Files:** Create `src/fonts/*.woff2`+라이선스, `src/fonts/subset.ts`, `src/pages/fonts/[name].woff2.ts`, `src/pages/og.png.ts`; Modify `Base.astro`, `public/favicon.svg`, `README.md`; Delete `public/og.jpg`; Test `tests/build/assets.test.ts`
**Produces:** `usedCharacters(): string`, `/fonts/*.woff2`(각 100KB 미만), `/og.png`(1200×630)
- [ ] 실패 테스트: 파일 크기, site.ts의 모든 글자 포함, og 주소와 크기
- [ ] 구현, `npm test` 통과

### Task 5: 실제 화면 확인
- [ ] 1280×800, 375×812에서 시안과 비교. 접힌 상태의 PC 한 화면, 가로 스크롤 없음
- [ ] 식물, '자세히', 키보드, `#orderfit`, JS 없음 확인
