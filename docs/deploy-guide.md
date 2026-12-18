# 배포 · 도메인 안내서

g3biz.kr은 2026-12-18에 아래 구성으로 배포를 마쳤습니다. 이 문서는 지금 구성이 어떻게 되어 있는지, 그리고 다시 만들어야 할 때 어떤 순서로 하는지를 적어 둔 기록입니다.

## 지금 구성 한눈에 보기

| 항목 | 값 |
|---|---|
| 소스 저장소 | GitHub `makemeha2/G3BizPortal` (공개), 브랜치 `main` |
| 호스팅 | Cloudflare Pages 프로젝트 `g3bizportal` (`https://g3bizportal.pages.dev`) |
| 도메인 등록 | hosting.kr (`g3biz.kr`, 만료 2027-10-15, 자동연장 꺼짐) |
| 네임서버 | Cloudflare `delilah.ns.cloudflare.com`, `rudy.ns.cloudflare.com` |
| DNS 관리 | Cloudflare (Free 플랜). hosting.kr에서는 더 이상 DNS를 고칠 수 없음 |
| 메일 | Zoho Mail (MX·SPF·DKIM·DMARC 레코드는 Cloudflare DNS에 있음) |
| www | `www.g3biz.kr` → `https://g3biz.kr` 301 리다이렉트 (Cloudflare Redirect Rule) |

## 평소 운영

- `src/data/site.ts` 를 고치고 `main` 에 push하면 Cloudflare Pages가 자동으로 빌드·배포합니다. 1분 정도 걸립니다. 자세한 수정 방법은 [README](../README.md)를 보세요.
- `site.ts` 에 오타나 빠진 스크린샷 파일이 있으면 빌드가 실패하고, 사이트는 직전 버전 그대로 남습니다. 실패 이유는 Cloudflare 대시보드 → **Workers & Pages** → `g3bizportal` → **Deployments** → 해당 배포의 빌드 로그에 나옵니다.
- DNS 레코드를 추가하거나 고칠 때는 Cloudflare 대시보드 → `g3biz.kr` → **DNS** → **Records** 에서 합니다.
- **도메인 만료(2027-10-15) 전에 hosting.kr에서 연장**해야 합니다. 자동연장이 꺼져 있습니다.

## 저장소를 공개로 둔 이유

커밋 작성자 정보는 GitHub ID(`makemeha2`)와 사이트에 이미 공개한 이메일뿐이라 실명이 드러나지 않습니다. 커밋 작성자 이름을 실명으로 바꾸면 공개 저장소에 그대로 보이므로 주의하세요.

---

## 처음부터 다시 만들 때의 순서

아래는 실제로 진행한 순서입니다. 같은 구성을 다른 계정이나 도메인으로 다시 만들 때 따라 하면 됩니다.

### 1. Cloudflare 앱에 저장소 접근 허용

1. GitHub → **Settings** → **Applications** → **Cloudflare Workers and Pages** → **Configure**.
2. **Repository access** 의 **Only select repositories** 에 `G3BizPortal` 을 추가하고 저장합니다.
   - GitHub이 본인 확인(GitHub Mobile 또는 이메일 코드)을 요구할 수 있습니다.

### 2. Cloudflare Pages 프로젝트 만들기

1. Cloudflare 대시보드 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → `G3BizPortal` 선택.
2. 빌드 설정:

   | 항목 | 값 |
   |---|---|
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

   Node 버전은 저장소의 `.node-version`(26) 파일로 정해집니다. Node 버전 때문에 빌드가 실패하면 **Settings → Variables and Secrets** 에 `NODE_VERSION` = `24` 를 넣고 다시 배포하세요 (Astro 7은 22.23.4 이상이면 됩니다).
3. **Save and Deploy**.
   - 빌드 명령과 결과 폴더를 비운 채 저장되면 빌드 없이 저장소가 그대로 올라갑니다. 그때는 프로젝트 **Settings → Build → Build configuration** 에서 값을 넣고, **Deployments** 에서 최신 배포의 **⋯ → Retry deployment** 로 다시 배포합니다.
4. `https://g3bizportal.pages.dev` 에서 PC·휴대폰 화면과 각 `details` 를 확인합니다.

### 3. 기존 DNS 레코드 적어 두기 (메일 끊김 방지)

hosting.kr → 나의 서비스 → 도메인 → `g3biz.kr` → **네임서버/DNS** 에서 레코드를 모두 적어 둡니다. 옮기기 전 g3biz.kr에는 Zoho 메일 레코드 7개가 있었습니다.

| 유형 | 이름 | 값 |
|---|---|---|
| MX | @ | 10 `mx.zoho.com` |
| MX | @ | 20 `mx2.zoho.com` |
| MX | @ | 50 `mx3.zoho.com` |
| TXT | @ | `zoho-verification=zb67146330.zmverify.zoho.com` |
| TXT | @ | `v=spf1 include:zohomail.com ~all` |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:orderfit@g3biz.kr; ...` |
| TXT | `g3biz._domainkey` | `v=DKIM1; k=rsa; p=...` (Zoho 관리자 화면에서 확인) |

그 밖의 A·CNAME 레코드는 hosting.kr 주차 페이지용이라 옮기지 않았습니다.

### 4. Cloudflare에 g3biz.kr 추가

1. Cloudflare 대시보드 → **Add a domain** → `g3biz.kr` → **Free** 플랜.
2. Cloudflare가 기존 레코드를 자동으로 가져옵니다. **3단계 표와 한 줄씩 대조**하세요.
   - 실제로 DKIM 레코드(`g3biz._domainkey`)가 빠져 있어 직접 추가했습니다.
3. hosting.kr 주차 페이지를 가리키는 루트(`g3biz.kr`) A 레코드는 지웁니다. 남아 있으면 7단계에서 Pages 연결이 막힙니다.
4. Cloudflare가 알려주는 네임서버 2개를 복사합니다.

### 5. hosting.kr에서 네임서버 변경

1. `g3biz.kr` → **네임서버/DNS** → 네임서버 옆 연필 아이콘.
2. 소유자 인증: 등록 이메일로 받은 인증번호를 입력합니다.
3. 기존 `ns1~4.hosting.co.kr` 을 지우고 Cloudflare 네임서버 2개를 넣습니다.
   - 붙여넣기나 빠른 입력 뒤에 "IP가 존재하지 않음"이 뜨면 **마지막 글자를 지웠다가 다시 입력**하세요. 검사가 다시 돌면서 "정상"으로 바뀝니다.
4. **저장** → 확인 창에 `OK` 입력.
5. .kr 등록기관 반영은 이번에 몇 분 만에 됐습니다 (최대 하루). Cloudflare 대시보드의 `g3biz.kr` **Overview** 에서 **Check nameservers now** 를 누르면 더 빨리 **Active** 로 바뀝니다.

### 6. www 리다이렉트

1. Cloudflare → `g3biz.kr` → **Rules** → **Templates** → **Redirect from WWW to root** → **Create from template**.
2. 요청 URL `https://www.*` → 대상 `https://${1}`, **301**, **Preserve query string** 체크 → **Deploy**.
3. DNS에 `www` CNAME `g3biz.kr` (**Proxied**) 레코드가 있어야 동작합니다.

### 7. Pages에 도메인 연결

도메인이 **Active** 가 된 뒤에만 됩니다.

1. **Workers & Pages** → `g3bizportal` → **Custom domains** → **Set up a custom domain** → `g3biz.kr`.
2. Cloudflare가 `CNAME @ → g3bizportal.pages.dev` 레코드를 만듭니다 → **Activate domain**.
3. 인증서 발급까지 1~2분이면 `https://g3biz.kr` 로 접속됩니다.

`www.g3biz.kr` 은 Pages에 붙이지 않았습니다. 6단계 리다이렉트로 처리합니다.

### 8. 마무리 확인

- [x] `https://g3biz.kr` 접속, https 정상
- [x] `https://www.g3biz.kr` 과 `http://g3biz.kr` → `https://g3biz.kr` 로 이동
- [x] `https://g3biz.kr/#orderfit` 로 들어가면 OrderFit 줄이 펼쳐진 채로 보임
- [x] Cloudflare에서 MX·SPF·DKIM·DMARC 레코드 조회 정상
- [ ] 외부 메일(예: Gmail)에서 g3biz.kr 주소로 보낸 메일이 Zoho에 정상 수신
- [ ] 카카오톡·LinkedIn에 링크를 붙였을 때 미리보기(GGG 이미지) 표시
- [ ] 휴대폰으로 접속해 화면 확인
