import type { Site } from './types';

/**
 * 사이트에 보이는 모든 내용은 이 파일 하나에서 고칩니다.
 * - 서비스 순서 = 배열 순서
 * - 아직 확인되지 않은 내용은 'TODO'로 둡니다 (git grep TODO src/data 로 찾기)
 */
export const site: Site = {
  title: 'GGG — Greater Good Grove',
  tagline: '더 넓은 곳에 이익이 되는 소프트웨어를 만듭니다.',
  about: [
    'GGG는 1인 소프트웨어 공방입니다. AI와 함께 작은 문제를 푸는 서비스를 만듭니다.',
    '회사 일과 병행하고 있으며, 협업·일 이야기는 언제든 환영합니다.',
  ],
  now: {
    date: '2026-12-18',
    text: 'TODO',
  },
  contacts: [
    { label: 'github', url: 'https://github.com/makemeha2' },
    { label: 'kakaotalk', url: 'https://example.com/TODO-kakaotalk' },
    { label: 'linkedin', url: 'https://example.com/TODO-linkedin' },
    { label: 'e-mail', url: 'mailto:TODO@example.com' },
  ],
  services: [
    {
      id: 'orderfit',
      name: 'OrderFit',
      url: 'https://orderfit.biz',
      status: 'running',
      summary: '수·발주 시스템없이 문자 등으로 주문받는 도매업의 수작업을 줄이기 위해 만든 AI 자동화 주문 매칭 서비스 입니다.',
      description:
        '도매업체 영업담당자가 거래처에서 카톡·문자로 받은 주문을 붙여 넣으면, AI가 회사 품목코드를 찾아 수량·단위와 함께 정리합니다.\n' +
        '본사는 검수한 주문을 쓰던 ERP 업로드 양식 그대로 엑셀로 내려받습니다.\n' +
        '서비스형 소프트웨어 형태이며 구독을 통해 서비스를 이용할 수 있습니다. 사용할수록 우리회사에 맞는 더 똑똑해지는 서비스를 만나볼 수 있습니다.',
      stack: [
        { label: 'front', value: 'React 19 · TypeScript · MUI · TanStack Query' },
        { label: 'back', value: 'Spring Boot 3 · Java 21 · MyBatis · Spring Security' },
        { label: 'data', value: 'MariaDB · Redis · Flyway' },
        { label: 'infra', value: 'Azure VM · Docker Compose · Caddy · Bicep' },
        { label: 'ai', value: 'OpenAI API · Azure Document Intelligence' },
      ],
      screenshots: [
        { src: '/shots/orderfit/1.jpg', alt: 'OrderFit 소개 첫 화면: 문자 주문이 ERP 엑셀로 바뀌는 예시', width: 1280, height: 810 },
        { src: '/shots/orderfit/2.jpg', alt: '영업담당자용 휴대폰 주문 등록 화면', width: 1280, height: 810 },
        { src: '/shots/orderfit/3.jpg', alt: '본사 대시보드 화면', width: 1280, height: 810 },
      ],
    },
    {
      id: 'orderfit-blog',
      name: 'OrderFit Blog',
      url: 'https://blog.orderfit.biz',
      status: 'running',
      summary: 'AI 코딩 에이전트와 혼자 만드는 개발기.',
      description:
        'OrderFit을 AI 코딩 에이전트와 함께 혼자 만들며 내린 결정과 시행착오를 기록하는 블로그입니다.\n' +
        '설계 문서 작성, Git·CI 정책, 에이전트 지침서(AGENTS.md) 같은 1인 개발 회고를 씁니다.',
      stack: [
        { label: 'build', value: 'Docusaurus 3 · React 19 · MDX' },
        { label: 'infra', value: 'Cloudflare Pages' },
      ],
      screenshots: [
        { src: '/shots/orderfit-blog/1.jpg', alt: 'OrderFit 블로그 글 목록', width: 1280, height: 810 },
      ],
    },
    {
      id: 'heyso-minigames',
      name: 'heyso-minigames',
      url: 'https://heyso-minigames.pages.dev',
      repo: 'https://github.com/makemeha2/HeysoMiniGames',
      status: 'running',
      summary: '오목·리버시·스도쿠 등 브라우저에서 바로 하는 미니게임 모음.',
      description:
        '둘이서 하는 오목·리버시·기억력 카드·벽바둑·일색오목과 혼자 하는 스도쿠를 모은 브라우저 게임 사이트입니다.\n' +
        '설치 없이 한 화면에서 번갈아 두며 놀 수 있습니다.',
      stack: [
        { label: 'front', value: 'React 19 · TypeScript · Vite · PWA' },
        { label: 'infra', value: 'Cloudflare Pages' },
      ],
      screenshots: [
        { src: '/shots/heyso-minigames/1.jpg', alt: '돼지 캐릭터 돌로 두는 오목 게임 화면', width: 1280, height: 800 },
      ],
    },
    {
      id: 'ddeom',
      name: '띄엄',
      status: 'coming-soon',
      summary: '하루 루틴과 알림, 일기를 한 곳에. 안드로이드 앱.',
      description:
        '요일별 하루 루틴을 만들고, 항목마다 정해진 시각에 알림을 받는 안드로이드 앱입니다.\n' +
        '오늘 할 일을 체크하고, 같은 앱에서 그날의 일기도 씁니다. 데이터는 로그인 없이 폰 안에만 저장합니다.',
      stack: [
        { label: 'app', value: 'Expo · React Native · TypeScript' },
        { label: 'data', value: 'SQLite (기기 안 저장)' },
        { label: 'target', value: 'Android (Google Play)' },
      ],
      screenshots: [],
    },
    {
      id: 'heysodiary',
      name: 'HeysoDiary',
      status: 'archived',
      summary: 'AI가 피드백하고 다듬어 주는 일기장 웹서비스.',
      description:
        '매일 쓴 일기에 AI가 피드백을 남기고, 문장을 다듬고, 일기에 대해 대화할 수 있던 일기장 웹서비스입니다.\n' +
        'React 프론트엔드와 Spring Boot 백엔드, Docker 배포까지 혼자 만들었습니다.',
      period: 'TODO',
      stack: [
        { label: 'front', value: 'React 18 · Vite · Tailwind CSS · Zustand' },
        { label: 'back', value: 'Spring Boot 3 · Java 17 · Spring Security (JWT)' },
        { label: 'data', value: 'MariaDB' },
        { label: 'infra', value: 'Docker Compose · Nginx' },
        { label: 'ai', value: 'OpenAI API · Google 로그인' },
      ],
      screenshots: [],
    },
  ],
};
