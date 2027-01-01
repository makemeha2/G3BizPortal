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

---

## 물어보기 운영 안내

'물어보기'는 방문자의 질문에 승인한 문서만 읽고 답하는 띠입니다. 사이트(Pages)와 따로 돌아가는 Worker `ask-ggg`(`ask.g3biz.kr`, 코드는 `worker/`)가 답을 만듭니다. 설계는 [설계 문서](superpowers/specs/2027-01-01-ask-ggg-design.md)에 있습니다.

알아 둘 것 두 가지입니다.

- `main` 에 push해도 **Worker는 다시 배포되지 않습니다.** `worker/` 를 고치면 `worker` 폴더에서 `npx wrangler deploy` 를 직접 실행하세요.
- 아래 명령은 따로 말이 없으면 **`worker` 폴더에서, Git Bash로** 실행합니다.

### 설정이 있는 곳

이 저장소는 공개이므로 여기에는 **이름만** 적습니다. 값은 어떤 파일에도, 커밋에도, 대화창에도 적지 않습니다.

| 이름 | 있는 곳 | 뜻 |
|---|---|---|
| `ANTHROPIC_API_KEY` | Cloudflare 비밀값 | 이 기능 전용 Claude 키 |
| `TURNSTILE_SECRET_KEY` | Cloudflare 비밀값 | 사람 확인(공개용 위젯)의 비밀값 |
| `BANNED_WORDS` | Cloudflare 비밀값 | 금지어. `banned.txt` 와 같아야 함 |
| `VISITOR_LIMIT` | Cloudflare 비밀값 | 방문자 한 명의 하루 횟수 |
| `SITE_LIMIT` | Cloudflare 비밀값 | 사이트 전체의 하루 횟수 |
| `ASK_ENABLED` | Cloudflare 화면의 변수 | `true` 일 때만 켜짐 |
| `ASK_MODEL` | Cloudflare 화면의 변수 | 답을 만드는 모델 |
| `ASK_EFFORT` | Cloudflare 화면의 변수 | `low` 또는 `medium` |
| `ASK_THRESHOLD` | Cloudflare 화면의 변수 | 검색 기준 점수(0~1) |
| `ASK_ORIGINS`, `ASK_HOSTNAMES` | `worker/wrangler.jsonc` | 요청을 받을 사이트 주소와 이름(공개 값) |
| `ASK_PRIVATE_DIR` | 운영자 PC의 환경변수 | 저장소 밖 비공개 폴더의 위치 |

- **비밀값 5개**와 `ASK_MODEL`, `ASK_EFFORT`, `ASK_THRESHOLD` 가운데 **하나라도 없거나 잘못되면 꺼진 것으로 봅니다.** 화면의 변수 4개 중 `ASK_ENABLED` 가 없어도 꺼집니다. 꺼진 뒤에 새로 연 페이지에는 띠가 없습니다('끄기' 참고).
- `ASK_ENABLED` 가 `true` 인데도 꺼져 있으면 Worker 기록에 `ask: missing or invalid:` 와 함께 빠지거나 잘못된 것의 **이름만** 남습니다. 보려면 `npx wrangler tail` 을 켜 둔 채 `https://ask.g3biz.kr/status` 를 엽니다.
- 화면의 변수는 Cloudflare 대시보드 → **Workers & Pages** → `ask-ggg` → **Settings** → **Variables and Secrets** 에서 고칩니다. 다시 배포해도 남습니다.
- 비밀값은 `npx wrangler secret put <이름>` 을 실행하고, 물어볼 때 값을 넣습니다. 금지어만은 아래 '금지어 고치기'의 방법을 씁니다.

비공개 폴더에 있는 것:

| 위치 | 내용 |
|---|---|
| `resume/` | 이력서 원본. Cloudflare에 올리지 않음 |
| `docs/` | 답의 재료가 되는 문서(.md) |
| `banned.txt` | 금지어, 한 줄에 하나 |
| `eval.json` | 평가 질문 |
| `results/` | 평가 결과 |
| `.env` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY` |

`ASK_PRIVATE_DIR` 는 PowerShell에서 한 번 정해 두면 새로 여는 터미널부터 적용됩니다.

```powershell
[Environment]::SetEnvironmentVariable('ASK_PRIVATE_DIR', '비공개 폴더의 전체 경로', 'User')
```

### 금지어 쓰기

`banned.txt` 에는 실명, 회사명, 고객사명, 학교명처럼 나가면 안 되는 말을 **한 줄에 하나씩** 적습니다. 띄어쓰기와 대소문자가 다른 것은 대부분 알아서 걸리지만, **표기가 여러 가지인 말은 모든 표기를 따로 적습니다.** 예를 들어 `A&B` 라는 이름이라면 이렇게 적습니다.

```
A&B
A & B
AandB
A and B
A앤B
에이앤비
```

영문·숫자 2자 이하는 엉뚱한 곳에 걸릴 수 있어 명령이 알려줍니다.

### 처음 설치하는 순서

**Worker를 먼저 켜고, 사이트는 마지막에 공개합니다.** 띠가 든 사이트를 먼저 공개하면 방문자에게 띠는 보이는데 답은 못 하게 됩니다. 그래서 `main` 이 아닌 브랜치에서 작업하고, 10단계에서 `main` 에 합칩니다.

Cloudflare에 새로 만들거나, 켜거나, 공개하는 단계는 하기 전에 확인하고 진행합니다.

**0. 준비.**

- 저장소 루트와 `worker` 폴더에서 각각 `npm install`, `worker` 폴더에서 `npx wrangler login`.
- 저장소 밖에 비공개 폴더를 만들고, 위의 '설정이 있는 곳'과 '금지어 쓰기'대로 `ASK_PRIVATE_DIR`, `banned.txt`, `.env` 를 준비합니다.
- 이 기능 전용 Claude 작업 공간과 키를 만듭니다.
- Turnstile(Cloudflare의 사람 확인) 위젯을 공개용(`g3biz.kr`)과 개발용(`localhost`) 두 개 만듭니다. 위젯마다 공개 키와 비밀값이 하나씩 나옵니다. 공개 키 두 개는 `src/data/ask.ts` 의 `ASK_SITE_KEY_PRODUCTION`, `ASK_SITE_KEY_DEVELOPMENT` 에 적습니다.
- 문서 올리기용 Cloudflare 토큰(AI Search 편집·실행, D1 편집만)을 만들어 계정 ID, Claude 키와 함께 비공개 폴더의 `.env` 에 넣습니다.

**1. 검색 공간 `ask-ggg`.** 설계 9장에서 정한 값으로 만듭니다. 검색 모델은 만든 뒤에 바꿀 수 없습니다. `wrangler ai-search create` 에는 단어 분리(`trigram`) 옵션이 없어 아래처럼 REST API로 만듭니다. 토큰은 `.env` 에서 읽으므로 명령에 적지 않습니다.

```bash
node --env-file="$ASK_PRIVATE_DIR/.env" --input-type=module <<'JS'
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai-search/namespaces/default/instances`;
const response = await fetch(url, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({
    id: 'ask-ggg',
    embedding_model: '@cf/baai/bge-m3',
    index_method: { vector: true, keyword: true },
    fusion_method: 'rrf',
    indexing_options: { keyword_tokenizer: 'trigram', file_summary: false },
    chunk_size: 512,
    chunk_overlap: 10,
    max_num_results: 8,
    score_threshold: 0,
    cache: false,
    rewrite_query: false,
    reranking: false,
    custom_metadata: ['title', 'kind', 'url', 'hash'].map((field_name) => ({ field_name, data_type: 'text' })),
  }),
});
const reply = await response.json();
console.log(response.status, reply.success, JSON.stringify(reply.errors));
JS
```

- `custom_metadata` 의 `title`, `kind`, `url`, `hash` 는 모두 text입니다. 하나라도 없으면 문서 올리기가 멈춥니다.
- `cache`(비슷한 질문 돌려쓰기), `rewrite_query`, `reranking`, 파일 요약은 **끕니다.** 단어 일치 방식(`or`)은 요청할 때 코드가 정합니다.

**2. D1(이력과 저장한 답변을 두는 데이터베이스).**

```bash
npx wrangler d1 create ask-ggg
```

출력에 나온 `database_id` 를 `worker/wrangler.jsonc` 의 `d1_databases` 에 적어 커밋합니다. **처음 배포하기 전에** 적어야 합니다. 명령이 설정 파일에 대신 추가할지 물으면 아니라고 답합니다(`DB` 항목이 이미 있습니다). 그다음 표를 만듭니다.

```bash
npx wrangler d1 migrations apply ask-ggg --remote
```

**3. 문서 올리기.** 아래 '문서 고치고 올리기'대로 합니다.

**4. 평가.** 아래 '평가'대로 하고 모델, effort(생각하는 정도), 기준 점수를 정합니다.

**5. 테스트와 공개 범위 확인.** 하나라도 실패하면 멈추고 고칩니다.

```bash
npm test && npm run typecheck && npm run scan-public   # Worker와 공개 범위
npm --prefix .. test                                   # 사이트(저장소 루트)
```

**6. Worker를 꺼진 채로 배포.** `ASK_ENABLED` 를 아직 넣지 않았으므로 꺼진 상태로 올라갑니다. `ask.g3biz.kr` 주소도 이때 연결됩니다.

```bash
npx wrangler deploy
```

**7. 값과 예시 답변 넣기.**

1. 비밀값 네 개를 넣습니다. 명령마다 값을 물어봅니다.

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put TURNSTILE_SECRET_KEY   # 공개용 위젯의 비밀값
   npx wrangler secret put VISITOR_LIMIT
   npx wrangler secret put SITE_LIMIT
   ```

2. 금지어는 파일을 그대로 넣습니다.

   ```bash
   npx wrangler secret put BANNED_WORDS < "$ASK_PRIVATE_DIR/banned.txt"
   ```

3. 화면에서 변수 `ASK_MODEL`, `ASK_EFFORT`, `ASK_THRESHOLD` 에 4단계에서 정한 값을, `ASK_ENABLED` 에 `false` 를 넣습니다.
4. 아래 '예시 답변 승인'대로 예시 질문 3개의 답을 저장합니다.

**8. 꺼져 있는지 확인.** 첫 명령은 `{"on":false}`, 다른 사이트인 척하는 둘째 명령은 `403` 이 나와야 합니다.

```bash
curl https://ask.g3biz.kr/status
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://example.com' https://ask.g3biz.kr/ask
```

**9. 켜고 CPU 시간 재기.** CPU 시간은 Worker가 질문 하나에 쓰는 계산 시간입니다(검색과 Claude를 기다리는 시간은 빠집니다). 무료 요금제의 한도가 10ms라서, 넘으면 Cloudflare가 답을 중간에 끊을 수 있습니다.

1. 터미널에서 기록을 켜 둡니다.

   ```bash
   npx wrangler tail --format json --method POST | grep --line-buffered -E '"(cpuTime|url)":'
   ```

2. 사이트에 아직 띠가 없으므로 브라우저에서 직접 질문을 보냅니다. Worker는 `g3biz.kr` 에서 온 질문만 받으므로 **`https://g3biz.kr` 을 열고** 개발자 도구(F12)의 **Console** 에 붙여 넣습니다. `공개용 공개 키` 는 `ASK_SITE_KEY_PRODUCTION` 의 값으로 바꿉니다. Chrome이 붙여넣기를 막으면 안내대로 `allow pasting` 을 먼저 입력합니다.

   ```js
   const script = document.createElement('script');
   script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
   document.head.append(script);
   const ask = async (question) => {
     const box = document.body.appendChild(document.createElement('div'));
     const token = await new Promise((resolve, reject) => {
       turnstile.render(box, {
         sitekey: '공개용 공개 키', action: 'ask', callback: resolve, 'error-callback': reject,
       });
     });
     const response = await fetch('https://ask.g3biz.kr/ask', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ question, token }),
     });
     return response.json();
   };
   ```

3. 화면에서 `ASK_ENABLED` 를 `true` 로 바꿉니다.
4. 바로 이어서 Console에서 `await ask('질문 내용')` 을 **열 번** 실행합니다. 변수를 바꾸면 Worker가 새로 배포됩니다. 배포 직후의 첫 요청이 가장 오래 걸리기 쉬우므로, 켠 뒤의 첫 질문도 열 번에 넣습니다.
   - 문서에 답이 있는 **서로 다른 질문**을 씁니다. 예시 질문이나 이미 한 질문에는 저장한 답을 보내므로 재는 뜻이 없습니다.
   - `answered` 가 나온 질문만 셉니다. 다른 결과는 검색이나 Claude를 건너뛰었을 수 있어 열 번에서 빼고 다시 합니다.
   - `unavailable` 이 나오면 켜지지 않았거나 오류가 난 것입니다. 1분 뒤에도 같으면 `npx wrangler tail` 을 따로 켜고 다시 질문해 이유를 봅니다.
   - `visitor_limit` 이 나오면 오늘 횟수를 다 쓴 것입니다. 휴대폰 연결처럼 다른 통신망에서 이어 합니다.
   - 확인 상자가 나오면 페이지 맨 아래에 있습니다.
5. 터미널에 나온 `cpuTime` 이 **모두 10 이하**여야 합니다(열 번에서 뺀 질문도 봅니다). 하나라도 넘으면 `ASK_ENABLED` 를 `false` 로 바꾸고, 원인을 해결하기 전에는 다음으로 가지 않습니다.

**10. 사이트 공개.** 작업한 브랜치를 `main` 에 병합하고 push합니다. Pages가 띠가 든 사이트를 배포합니다.

- 브랜치의 미리보기 주소와 `g3bizportal.pages.dev` 에도 띠가 보이지만 **답하지 못합니다.** Worker와 사람 확인 위젯이 `https://g3biz.kr` 만 허용하기 때문입니다. 고장이 아닙니다.

**11. 공개된 사이트 확인.** `https://g3biz.kr` 에서 봅니다.

- 예시 질문, 새 질문, 문서에 없는 질문을 하나씩 해 봅니다. 휴대폰에서도 봅니다.
- 아래 '이력 보기와 지우기'의 명령으로, 예시 질문이 저장한 답으로 나갔는지(`reused` 가 1) 봅니다.
- 질문하는 동안 `npx wrangler tail` 을 켜 두고, Worker가 남긴 기록에 질문 내용이 없는지 봅니다.
- '잠시 끄기'를 한 번 해 보고 다시 켭니다.

### 로컬에서 실행하기

먼저 있어야 하는 것:

- '처음 설치하는 순서'의 0~3단계. 검색은 PC에서 실행해도 **Cloudflare의 검색 공간**을 쓰므로, 검색 공간이 있고 문서가 올라가 있어야 답이 나옵니다.
- `npx wrangler login`
- 아래의 `worker/.dev.vars` 파일
- PC 안의 D1에 만든 표(아래 `migrations apply` 명령)

터미널 두 개를 씁니다.

```bash
# 터미널 1: 저장소 루트 — 사이트 (http://localhost:4321)
npm run dev

# 터미널 2: worker 폴더 — Worker (http://localhost:8787)
npx wrangler d1 migrations apply ask-ggg --local   # 처음 한 번. database_id를 적은 뒤나 표가 바뀐 뒤에는 다시
npx wrangler dev
```

- 사이트는 **`npm run dev`** 로 띄워야 합니다. `npm run preview` 는 배포용 빌드라서 실제 `ask.g3biz.kr` 로 요청합니다.
- 로컬에서도 검색과 Claude는 **실제로 부릅니다**(비용이 듭니다). D1과 횟수는 PC 안의 것을 씁니다.
- 로컬에서는 **저장한 답변을 다시 쓰지 않고, 승인한 예시 답변도 나오지 않습니다.** `npm run docs -- upload` 가 문서 버전을 Cloudflare의 D1에만 적기 때문입니다. 질문할 때마다 새로 답합니다.

`worker/.dev.vars` 파일에 아래 이름을 넣습니다. git이 무시하는 파일입니다.

```
ASK_ENABLED=true
ASK_MODEL=claude-sonnet-5-6
ASK_EFFORT=low
ASK_THRESHOLD=0
ASK_ORIGINS=http://localhost:4321
ASK_HOSTNAMES=localhost
ANTHROPIC_API_KEY=
TURNSTILE_SECRET_KEY=
VISITOR_LIMIT=
SITE_LIMIT=
BANNED_WORDS="첫째 단어
둘째 단어"
```

- `ASK_MODEL`, `ASK_EFFORT`, `ASK_THRESHOLD` 는 시작할 때 쓰는 값입니다. 평가로 값을 정하면 그 값으로 바꿉니다.
- `TURNSTILE_SECRET_KEY` 는 **개발용 위젯**(`localhost` 만 허용)의 비밀값입니다.
- `BANNED_WORDS` 는 큰따옴표 안에 줄을 바꿔 적습니다.
- 횟수는 시험에 편한 값을 넣습니다.

띠가 보이지 않으면 `npx wrangler dev` 를 실행한 터미널을 봅니다. `ask: missing or invalid:` 뒤에 나온 이름을 `.dev.vars` 에서 고칩니다. 그 줄이 없으면 `ASK_ENABLED` 가 정확히 `true` 인지 봅니다. 고친 뒤 1분쯤 지나 페이지를 새로 엽니다(켜짐 여부를 브라우저가 1분 동안 기억합니다).

### 문서 고치고 올리기

문서는 비공개 폴더의 `docs/` 에 있습니다. 파일 하나에 주제 하나, 머리말은 이렇게 씁니다.

```
---
title: 제목
kind: faq            # career | service | decision | blog | summary | faq
url: https://blog.g3biz.kr/...   # 공개 주소가 있을 때만
approved:            # 승인 명령이 채움
approved_hash:       # 승인 명령이 채움
---
```

```bash
npm run docs -- check                  # 머리말, 금지어, 승인 상태 확인
npm run docs -- approve 파일이름.md     # 읽어 본 문서를 승인
npm run docs -- upload                 # 바뀐 것만 올리고, 폴더에서 지운 문서는 지움
```

- 승인한 뒤에 한 글자라도 고치면 다시 승인해야 합니다.
- `upload` 가 중간에 멈추면 다시 실행하세요. 끝나기 전에는 저장한 답변을 쓰지 않습니다.
- 바뀐 문서는 **먼저 지우고 나서 새로 올립니다.** 새 내용이 검색될 때까지 몇 분 동안은 그 문서가 아예 없어서, 관련 질문에 '문서에 없는 내용'이라고 답할 수 있습니다. **많이 바꾸거나 급히 빼야 하는 내용이 있으면 먼저 기능을 끄세요.**
- 요약 문서는 원래 문서가 바뀌면 함께 고칩니다.

### 금지어 고치기

1. `banned.txt` 를 고칩니다.
2. 같은 파일로 비밀값을 다시 넣습니다. **파일과 비밀값이 다르면 검사가 약해집니다.**

   ```bash
   npx wrangler secret put BANNED_WORDS < "$ASK_PRIVATE_DIR/banned.txt"
   ```

   Windows PowerShell에서 파이프(`|`)로 넣지 마세요. 한글이 깨져 금지어가 걸리지 않게 될 수 있습니다.
3. `npm run docs -- check` 로 문서를, `npm run scan-public` 으로 저장소를 확인합니다.
4. 예시 답변을 다시 승인합니다.

### 평가

```bash
npm run eval -- --model <모델 이름>
```

| 옵션 | 뜻 |
|---|---|
| `--model` | 꼭 필요. `claude-sonnet-5-6` 또는 `claude-haiku-5-5` |
| `--effort` | `low`(기본) 또는 `medium` |
| `--threshold` | 검색 기준 점수. 기본 0 |
| `--questions` | 비공개 폴더 안의 질문 파일. 기본 `eval.json` |
| `--examples` | 질문 파일 대신 화면의 예시 질문 3개 |

- 실제 검색과 Claude를 부릅니다. 먼저 예상 비용을 보여주고 `y` 를 받아야 시작합니다.
- 이 PC에서 평가용 Worker(`wrangler.eval.jsonc`)를 잠깐 띄우고 끝나면 닫습니다. **이 설정은 배포하지 않습니다.** 사람 확인, 횟수, 답변 재사용 없이 답합니다. 키와 금지어는 `.env` 와 `banned.txt` 에서 읽으며 `.dev.vars` 는 쓰지 않습니다.
- 결과는 `results/` 에 JSON과 읽기용 Markdown으로 저장됩니다. 맞고 틀림은 Markdown의 `판정:` 에 사람이 적습니다. 자동으로 세는 것은 금지어뿐입니다.
- 끝난 질문은 바로 저장합니다. 중간에 멈추면(Ctrl+C 등) 결과 파일에 '끝나지 않은 평가'라고 남습니다.
- 실패한 질문 가운데 토큰 수를 알 수 없는 것은 비용 합계에서 빠지며, 몇 개인지 알려줍니다.
- 금지어가 든 답변 수에는 막혀서 방문자에게 안 보인 초안도 들어갑니다.

### 예시 답변 승인

화면의 예시 질문 3개는 미리 확인한 답을 저장해 둡니다. **문서, 모델, effort, 지시문, 금지어 가운데 하나라도 바뀌면 저장한 예시 답변은 모두 쓰이지 않습니다.** 다시 승인하기 전까지는 일반 질문처럼 그때그때 답합니다. 반대로 `ASK_THRESHOLD` 는 바꿔도 이미 저장한 답변이 그대로 쓰입니다.

1. `npm run docs -- upload` 를 했다면 몇 분 기다립니다.
2. Cloudflare의 `ASK_MODEL`, `ASK_EFFORT`, `ASK_THRESHOLD` 와 **같은 값**으로 평가합니다. 배포한 Worker의 코드(지시문)도 지금 PC의 코드와 같아야 합니다.

   ```bash
   npm run eval -- --model <모델 이름> --effort <low 또는 medium> --threshold <기준 점수> --examples
   ```

3. 결과를 읽고 저장합니다. 답변마다 `y` 를 한 것만 저장됩니다. 파일에 문제가 있는 항목이 하나라도 있으면 아무것도 저장하지 않습니다.

   ```bash
   npm run examples -- approve <결과 파일 이름>.json
   ```

### 이력 보기와 지우기

질문 이력은 Cloudflare 대시보드 → **Storage & Databases** → **D1** → `ask-ggg` → **Console** 에서 봅니다.

```sql
SELECT id, asked_at, question, answer, result, reused FROM history ORDER BY id DESC LIMIT 50;
```

- `asked_at` 은 UTC입니다(한국 시간은 9시간 뒤).
- `result`: `answered` 답함, `not_found` 문서에 없음, `blocked` 금지어로 막음, `error` 오류.
- 이력 한 줄을 지우려면 `DELETE FROM history WHERE id = 번호;`
- 같은 질문의 답이 '저장된 답변'에 최대 30일쯤 더 남아 있을 수 있습니다. 질문과 답을 모두 없애려면 `npm run examples -- delete "질문 내용"` 도 실행합니다(아래 '저장된 답변 하나 지우기').
- 이력은 매일 자동으로 정리되어 90일을 넘기지 않습니다. D1의 복구 기능에 지운 내용이 더 남아 있어, **완전히 사라지기까지는 최대 97일**입니다(무료 요금제).
- 평가 결과 파일과 비공개 폴더는 자동으로 지워지지 않습니다.

### 저장된 답변 하나 지우기

틀린 답이 계속 나올 때 씁니다. 띄어쓰기, 대소문자, 문장부호만 다른 질문은 함께 지워집니다. 다만 `+`, `#`, 숫자 사이의 점은 구별하므로 C#과 C++, 1.5년과 15년은 다른 질문입니다.

```bash
npm run examples -- delete "질문 내용"
```

몇 개가 있는지 보여주고 확인을 받습니다. 이력은 그대로 남습니다. 문서가 틀린 것이면 문서를 고쳐 올리세요.

### 모델 바꾸기

1. 바꿀 모델로 `npm run eval` 을 실행해 결과를 확인합니다.
2. 화면에서 `ASK_MODEL`(필요하면 `ASK_EFFORT`)을 바꿉니다. 코드는 고치지 않습니다.
3. 예시 답변을 다시 승인합니다.

목록에 없는 모델을 평가하려면 `worker/scripts/eval.ts` 의 가격표에 먼저 더해야 합니다.

### 끄기

**잠시 끄기.** 화면에서 `ASK_ENABLED` 를 `false` 로 바꿉니다. 켤 때는 `true` 입니다.

- 사이트는 페이지를 열 때 한 번만 켜짐 여부를 확인합니다. 새로 여는 페이지에서는 늦어도 1분쯤 뒤부터 띠가 없어집니다.
- **이미 열려 있는 페이지에는 띠가 남고**, 질문하면 "지금은 답할 수 없습니다."가 나옵니다.

**오래 끄기.** 켜짐 여부를 확인하지 못한 페이지에는 띠가 그대로 보입니다. 그래서 오래 끌 때는 `ASK_ENABLED` 를 `false` 로 바꾼 뒤 사이트에서 띠를 아예 뺍니다.

1. `src/pages/index.astro` 에서 지웁니다.
   - 위쪽의 `import Ask from '../components/Ask.astro';`
   - `<Ask contacts={site.contacts} />`
   - 아래쪽 `<script>` 의 `'../data/ask'` 와 `'../scripts/ask'` 를 가져오는 `import` 두 줄, `const dev = …` 와 그 위의 설명 줄, `initAsk(…)` 전체. `initDetails` 가 있는 두 줄은 남깁니다.
2. 화면의 띠를 검사하는 `tests/build/ask.test.ts` 를 지웁니다. 다른 파일은 그대로 둡니다. `src/data/ask.ts` 는 Worker도 씁니다.
3. 저장소 루트에서 `npm test` 가 통과하면 커밋해 `main` 에 push합니다. 다시 켤 때는 이 커밋을 되돌립니다.

Worker는 남겨 둡니다. Worker가 있어야 오래된 이력이 계속 지워집니다. 비용이 걱정되면 Claude Console에서 이 작업 공간의 키를 꺼 둡니다(다시 켤 때 새 키를 넣습니다).

**아예 없애기.** 반드시 '오래 끄기'를 먼저 하고, `https://g3biz.kr` 에 띠가 없는 것을 확인한 뒤에 Worker를 지웁니다. **Worker만 지우면 띠가 사라지지 않습니다.** 띠는 보이는데 답은 못 하는 상태가 됩니다. Worker를 지우면 이력을 자동으로 지우는 일도 멈추므로 D1 `ask-ggg` 도 함께 지웁니다. 이때 이력과 저장한 답변이 모두 없어집니다.

### push하기 전에 공개 범위 확인

```bash
npm run scan-public
```

추적하는 파일, 새 파일(git이 무시하는 것은 제외), **모든 브랜치의 기록 전체**에서 금지어와 키 모양 문자열을 찾습니다. 파일 이름, 커밋 번호, 종류만 보여주고, 하나라도 걸리면 실패(종료 코드 1)로 끝납니다.

- `data:` 주소 속 인코딩된 데이터와 그림 같은 이진 파일의 내용은 보지 않습니다(파일 이름은 봅니다).
- 접두어가 없는 옛 형식의 Cloudflare 토큰은 `CLOUDFLARE_API_TOKEN=...` 처럼 이름과 함께 적힌 것만 찾습니다.
- 이미 push한 키가 걸리면 기록을 고치는 것으로는 부족합니다. **먼저 그 키를 폐기**하고 새로 만드세요.
