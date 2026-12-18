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
    text: 'HeysoDiary를 기준으로 운영 비용절감을 극대화하기 위한 마이크로서비스 아키텍처를 설계 및 적용 진행 중입니다.',
  },
  contacts: [
    { label: 'github', url: 'https://github.com/makemeha2' },
    { label: 'kakaotalk', url: 'https://pf.kakao.com/_xbzXNX/chat' },
    // { label: 'linkedin', url: 'https://example.com/TODO-linkedin' },
    { label: 'e-mail', url: 'mailto:makemeha2@gmail.com' },
  ],
  services: [
    {
      id: 'orderfit',
      name: 'OrderFit',
      url: 'https://orderfit.biz',
      status: 'running',
      summary: '수·발주 시스템없이 문자 등으로 주문받는 도매업을 하시는 분들을 위해 만든 AI 자동화 주문 매칭 서비스 입니다. 받은 주문을 전산에 옮겨적는 수작업에 고통받고 있었다면 무료로 사용해보세요.',
      description:
        '도매업체 영업담당자가 거래처에서 카톡·문자로 받은 주문을 붙여 넣으면, AI가 회사 품목코드를 찾아 수량·단위와 함께 정리합니다.\n' +
        '본사는 검수한 주문을 쓰던 ERP 업로드 양식 그대로 엑셀로 내려받습니다.\n' +
        '서비스형 소프트웨어 형태이며 구독을 통해 서비스를 이용할 수 있습니다. 사용할수록 우리회사에 맞는 더 똑똑해지는 서비스를 만나볼 수 있습니다.',
      stack: [
        { label: 'front', value: 'React 19 · TypeScript · MUI · TanStack Query' },
        { label: 'back', value: 'Spring Boot 3 · Java 21 · MyBatis · Spring Security' },
        { label: 'data', value: 'MariaDB · Redis · Flyway' },
        { label: 'infra', value: 'Azure VM · Docker Compose · Caddy · Bicep' },
        { label: 'ai', value: 'Grok API · OpenAI API · Azure Document Intelligence' },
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
      summary: 'AI 코딩 에이전트와 함께 개발을 하며 경험하고 기억하고 싶은 것을 기록하고 있습니다.',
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
      summary: '아이와 함께 즐길 수 있는 아이에 두뇌자극에 도움이 되는 게임들을 직접 골라서 만들었습니다.',
      description:
        '둘이서 하는 오목·리버시·기억력 카드·벽바둑·일색오목과 혼자 하는 스도쿠를 모은 브라우저 게임 사이트입니다.\n' +
        '설치 없이 한 화면에서 번갈아 두며 놀 수 있으며 게임기록은 브라우저에 저장됩니다.',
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
      summary: '갓생의 강박없이 편하게 쓰는 루틴, 일기, 디데이 등 일상의 소소한 기록, 띄엄띄엄 써도 됩니다.',
      description:
        '내 정보가 외부로 노출될까 걱정할 필요없습니다. 인터넷 없이도 편하게 쓸 수 있습니다. 내 폰에만 저장되는 나만의 기록!\n' +
        '하루 루틴을 만들어 체크하고, 기분에 따라 일기도 씁니다. 부담없이 편하게 사용하는게 목적입니다',
      stack: [
        { label: 'app', value: 'Expo · React Native · TypeScript' },
        { label: 'data', value: 'SQLite (기기 안 저장)' },
        { label: 'target', value: 'Android (Google Play)' },
      ],
      screenshots: [
        { src: '/shots/ddeom/1.jpg', alt: '오늘 화면: 하루 루틴을 시간순으로 보여주는 목록', width: 540, height: 1200 },
        { src: '/shots/ddeom/2.jpg', alt: '디데이 목록 화면 (개인 일정은 가림 처리)', width: 540, height: 1200 },
        { src: '/shots/ddeom/3.jpg', alt: 'ToDo 화면: 그룹별 할 일 목록', width: 540, height: 1200 },
      ],
    },
    {
      id: 'heysodiary',
      name: 'HeysoDiary',
      status: 'archived',
      summary: '일기를 쓰면 나를 잘 이해하는 나만의 AI가 친구가 되어 힘이 되어줍니다.',
      description:
        '일기를 쓰면 AI가 나의 사건 · 관계 · 감정을 추론하여 DB에 축적하고 매일 기억을 정리하여 나를 알아가게 됩니다.\n' + 
        '기억을 토대로 AI 친구가 피드백을 남기고, 문장을 다듬어주고, 일기에 대해 대화할 수 있던 일기장 웹서비스입니다.\n' +
        '더 안심하고 쓸 수 있는 내장형 AI와 함께 대화로 일기를 완성해나가는 HeysoDiary V2를 기획중에 있습니다.',
      period: '2025-08 ~ 2026-05',
      stack: [
        { label: 'front', value: 'React 18 · Vite · Tailwind CSS · Zustand' },
        { label: 'back', value: 'Spring Boot 3 · Java 17 · Spring Security (JWT)' },
        { label: 'data', value: 'MariaDB' },
        { label: 'infra', value: 'Docker Compose · Nginx' },
        { label: 'ai', value: 'OpenAI API · Claude API' },
      ],
      screenshots: [
        { src: '/shots/heysodiary/1.jpg', alt: '일기 화면: 감정 선택, 일기 본문, AI 코멘트 (내용은 가림 처리)', width: 1280, height: 793 },
        { src: '/shots/heysodiary/2.jpg', alt: '일기 설정 화면: AI 피드백 말투와 스타일 선택', width: 1280, height: 790 },
        { src: '/shots/heysodiary/3.jpg', alt: '관리자 화면: 사용자별 성향 프로필 (사용자 정보는 가림 처리)', width: 1280, height: 775 },
      ],
    },
  ],
};
