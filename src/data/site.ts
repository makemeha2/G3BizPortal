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
    { label: 'github', url: 'https://example.com/TODO-github' },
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
      summary: '카톡·문자로 받은 도매 주문을 ERP 엑셀로 바꿔줍니다.',
      description: 'TODO',
      screenshots: [],
    },
    {
      id: 'orderfit-blog',
      name: 'OrderFit Blog',
      url: 'https://blog.orderfit.biz',
      status: 'running',
      summary: 'AI 코딩 에이전트와 혼자 만드는 개발기.',
      description: 'TODO',
      screenshots: [],
    },
    {
      id: 'heyso-minigames',
      name: 'heyso-minigames',
      url: 'https://heyso-minigames.pages.dev',
      status: 'running',
      summary: 'TODO',
      description: 'TODO',
      screenshots: [],
    },
    {
      id: 'ddeom',
      name: '띄엄',
      status: 'coming-soon',
      summary: '하루 루틴과 알림, 일기를 한 곳에. 안드로이드 앱.',
      description: 'TODO',
      screenshots: [],
    },
    {
      id: 'heysodiary',
      name: 'HeysoDiary',
      status: 'archived',
      summary: 'AI가 피드백하고 다듬어 주는 일기장 웹서비스.',
      description: 'TODO',
      screenshots: [],
    },
  ],
};
