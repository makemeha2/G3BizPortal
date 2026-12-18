# 배포 · 도메인 연결 안내서

순서대로 직접 진행하는 문서입니다. 3단계에서 확인이 끝나기 전에는 도메인을 연결하지 마세요.

## 1. GitHub에 비공개 저장소 만들기

1. GitHub에서 **New repository** → 이름 예: `g3biz-portal` → **Private** 선택 → README 등은 추가하지 않고 생성.
2. 이 폴더에서:

   ```bash
   git switch main
   git merge g3biz-portal        # 작업 브랜치를 main에 합친 뒤
   git remote add origin https://github.com/<계정>/g3biz-portal.git
   git push -u origin main
   ```

> 비공개로 두는 이유: 공개 저장소는 커밋 작성자 정보(이름·이메일)가 그대로 보입니다. 사이트에 실명을 쓰지 않기로 했으므로 저장소도 비공개로 둡니다.

## 2. Cloudflare Pages 프로젝트 만들기

1. Cloudflare 대시보드 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. GitHub 계정을 연결하고 `g3biz-portal` 저장소를 선택합니다.
3. 빌드 설정:

   | 항목 | 값 |
   |---|---|
   | Production branch | `main` |
   | Framework preset | Astro (또는 None) |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

   Node 버전은 저장소의 `.node-version`(26) 파일로 자동 지정됩니다.
   빌드가 Node 버전 문제로 실패하면 **Settings → Variables and Secrets** 에 `NODE_VERSION` = `24` 를 넣고 다시 배포하세요 (Astro 7은 22.23.4 이상이면 됩니다).
   `src/data/site.ts` 에 오타·빠진 스크린샷 파일이 있으면 빌드가 실패하고, 로그에 무엇이 문제인지 나옵니다.
4. **Save and Deploy**. 몇 분 뒤 `https://<프로젝트명>.pages.dev` 주소가 생깁니다.

## 3. pages.dev 주소에서 확인 — 여기서 멈춤 지점

- [ ] PC와 휴대폰에서 화면 확인
- [ ] 각 `details` 열어 보기
- [ ] `git grep -n TODO src/data` 결과에 **TODO가 없음** — 특히 연락처와 '지금 하는 일'(now). 남아 있으면 채우고 push 후 다시 확인

모두 확인되면 4단계로 갑니다.

## 4. hosting.kr의 기존 DNS 레코드 확인 (메일 끊김 방지)

1. hosting.kr → 도메인 관리 → `g3biz.kr` → **DNS 레코드 관리**.
2. 지금 있는 레코드를 모두 적어 두거나 캡처합니다. 특히:
   - **MX** (메일 수신)
   - **TXT** (SPF, 도메인 인증 등)
   - 그 밖에 직접 만든 A / CNAME
3. 아무 레코드도 쓰지 않고 있다면 5단계로 바로 갑니다.

## 5. Cloudflare에 g3biz.kr 추가

1. Cloudflare 대시보드 → **Add a domain** → `g3biz.kr` → Free 플랜.
2. Cloudflare가 기존 DNS 레코드를 자동으로 가져옵니다. **4단계에서 적어 둔 레코드가 모두 들어왔는지 한 줄씩 대조**하고, 빠진 것은 직접 추가합니다.
3. Cloudflare가 알려주는 **네임서버 2개**를 복사합니다 (예: `xxx.ns.cloudflare.com`).

## 6. hosting.kr에서 네임서버 변경

1. hosting.kr → 도메인 관리 → `g3biz.kr` → **네임서버 변경**.
2. 기존 네임서버를 지우고 5단계의 Cloudflare 네임서버 2개를 입력합니다.
3. 반영에는 몇 분~최대 24~48시간이 걸립니다. Cloudflare 대시보드에서 도메인 상태가 **Active**가 되면 완료입니다.

## 7. Pages에 도메인 연결

1. **Workers & Pages** → 프로젝트 → **Custom domains** → **Set up a custom domain**.
2. `g3biz.kr` 추가. 같은 방법으로 `www.g3biz.kr` 도 추가합니다.
3. 인증서 발급까지 잠시 기다리면 `https://g3biz.kr` 로 접속됩니다.

## 8. www → g3biz.kr 리다이렉트

Cloudflare 문서의 "Redirect www to domain apex" 방식(Bulk Redirects)입니다.

1. 대시보드 → **Bulk Redirects** → **Create Bulk Redirect List**:

   | Source URL | Target URL | Status | 옵션 |
   |---|---|---|---|
   | `www.g3biz.kr` | `https://g3biz.kr` | 301 | Preserve query string, Subpath matching, Preserve path suffix, Include subdomains |

2. 이 리스트로 **Bulk Redirect Rule**을 만들고 켭니다.
3. 7단계에서 `www.g3biz.kr` 을 Pages에 붙이지 않았다면, DNS에 `A www 192.0.2.1 (Proxied)` 레코드를 만들어야 리다이렉트가 동작합니다.

## 9. 마무리 확인

- [ ] `https://g3biz.kr` 접속, 자물쇠(https) 표시
- [ ] `https://www.g3biz.kr` → `https://g3biz.kr` 로 이동
- [ ] `https://g3biz.kr/#orderfit` 링크가 details 창이 열린 채로 보임
- [ ] 카카오톡·LinkedIn에 링크를 붙였을 때 미리보기(GGG 이미지) 표시
- [ ] (메일을 쓰는 경우) 외부에서 보낸 메일이 정상 수신

## 이후 운영

`src/data/site.ts` 를 고치고 `main` 에 push 하면 Cloudflare Pages가 자동으로 다시 배포합니다. 자세한 수정 방법은 [README](../README.md)를 보세요.
