/** Values shared by the site and the ask Worker (`worker/`). */
export const ASK_EXAMPLES: readonly string[] = [
  'OrderFit은 왜 만들었나요?',
  '어떤 일을 해왔나요?',
  'AI로 어떻게 개발하나요?',
];

export const ASK_MAX_LENGTH = 300;

/** Turnstile site keys. Public by design: they appear in the page. The secret keys stay with the Worker. */
export const ASK_SITE_KEY_PRODUCTION = '0x4AAAAAAHMccR7cqH2ciV8B';
export const ASK_SITE_KEY_DEVELOPMENT = '0x4AAAAAAHMchtcyFHSjKBnj';

/** The only places a source link may point to. */
export const ASK_LINK_PREFIXES: readonly string[] = [
  'https://g3biz.kr/',
  'https://blog.g3biz.kr/',
  'https://orderfit.biz/',
  'https://github.com/makemeha2',
];

export type AskSource = { title: string; url?: string };

export type AskReply =
  | { status: 'answered'; answer: string; sources: AskSource[] }
  | { status: 'not_found' | 'check_failed' | 'visitor_limit' | 'unavailable' };

/** What the band says while it waits, and for each reply that carries no answer. */
export const ASK_TEXTS: Readonly<Record<'waiting' | Exclude<AskReply['status'], 'answered'>, string>> = {
  waiting: '찾는 중',
  not_found: '문서에 없는 내용입니다. 직접 물어봐 주세요.',
  check_failed: '확인에 실패했습니다. 다시 시도해 주세요.',
  visitor_limit: '오늘은 더 답할 수 없습니다.',
  unavailable: '지금은 답할 수 없습니다.',
};

/** True when `url` is https on one of the allowed hosts, at or below the allowed path. */
export function isAllowedLink(url: string): boolean {
  if (!/^https:\/\//i.test(url) || !URL.canParse(url)) return false;
  const link = new URL(url);
  if (link.username || link.password) return false;
  return ASK_LINK_PREFIXES.some((prefix) => {
    const allowed = new URL(prefix);
    const base = allowed.pathname.replace(/\/$/, '');
    // `host` includes any non-default port, so another port does not match.
    return link.host === allowed.host && (link.pathname === base || link.pathname.startsWith(`${base}/`));
  });
}
