import { describe, expect, test } from 'vitest';
import { ASK_EXAMPLES, ASK_TEXTS } from '../../src/data/ask';
import { site } from '../../src/data/site';
import { builtCss, loadBuiltPage } from './load';

const root = loadBuiltPage();
const ask = () => root.querySelector('section.ask')!;

describe('ask band', () => {
  test('sits between the grove and the service list', () => {
    const order = root.querySelectorAll('main > .grove, main > section.ask, main > #services');
    expect(order.map((el) => el.getAttribute('class')?.split(' ')[0])).toEqual(['grove', 'ask', 'wrap']);
    expect(order[2].id).toBe('services');
  });

  test('the input is named by the heading, described by the notice and capped at 300', () => {
    const input = ask().querySelector('form.ask-form > input.ask-input')!;
    expect(ask().getAttribute('aria-labelledby')).toBe('ask-heading');
    expect(input.getAttribute('aria-labelledby')).toBe('ask-heading');
    expect(ask().querySelector('#ask-heading')?.text).toBe('GGG에 대해 물어보기');
    expect(input.getAttribute('maxlength')).toBe('300');
    expect(input.getAttribute('placeholder')).toBe('궁금한 점을 적어 주세요');
    // No name: a submit before the script loads must not put the question in the address.
    expect(input.getAttribute('name')).toBeUndefined();
    const notice = ask().querySelector(`#${input.getAttribute('aria-describedby')}`)!;
    expect(notice.getAttribute('class')).toBe('ask-notice');
    expect(notice.text.trim()).toBe(
      '개인정보는 적지 마세요. 질문은 외부 AI(Claude)로 전달되고, 질문과 답변은 개선을 위해 90일간 저장됩니다.',
    );
    expect(ask().querySelector('form.ask-form > button.ask-submit[type=submit]')?.text.trim()).toBe('묻기');
  });

  test('offers the shared example questions as plain buttons', () => {
    const buttons = ask().querySelectorAll('.ask-examples button[data-example]');
    expect(buttons.map((b) => b.text.trim())).toEqual(ASK_EXAMPLES);
    for (const b of buttons) expect(b.getAttribute('type')).toBe('button');
  });

  test('has an empty place for the human check, right after the send button', () => {
    const check = ask().querySelector('.ask-submit + .ask-check')!;
    expect(check.innerHTML.trim()).toBe('');
  });

  test('the result region is live from the start, with everything inside it hidden', () => {
    const result = ask().querySelector('.ask-result')!;
    expect(result.getAttribute('role')).toBe('status');
    expect(result.getAttribute('hidden')).toBeUndefined();
    const parts = result.childNodes.filter((n) => n.nodeType === 1) as ReturnType<typeof ask>[];
    expect(parts.map((p) => p.getAttribute('class'))).toEqual([
      'ask-question',
      'ask-answer',
      'ask-sources',
      'ask-contacts',
      'ask-foot',
    ]);
    for (const p of parts) expect(p.getAttribute('hidden'), p.getAttribute('class')).toBeDefined();
    expect(result.querySelector('.ask-sources')?.text).toContain('근거:');
    expect(result.querySelector('.ask-foot')?.text).toContain('AI가 공개용 문서를 읽고 쓴 답이라 틀릴 수 있습니다.');
    expect(result.querySelector('.ask-foot button.ask-close')?.text.trim()).toBe('닫기');
  });

  test('keeps the words the script will show, exactly', () => {
    expect(ASK_TEXTS).toEqual({
      waiting: '찾는 중',
      not_found: '문서에 없는 내용입니다. 직접 물어봐 주세요.',
      check_failed: '확인에 실패했습니다. 다시 시도해 주세요.',
      visitor_limit: '오늘은 더 답할 수 없습니다.',
      unavailable: '지금은 답할 수 없습니다.',
    });
  });

  test('has its own copy of the contacts, outside the .contacts class', () => {
    const links = ask().querySelectorAll('.ask-contacts a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(site.contacts.map((c) => c.url));
    for (const a of links) {
      if (a.getAttribute('href')!.startsWith('https://')) {
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toContain('noopener');
      }
    }
    expect(ask().querySelector('.contacts')).toBeNull();
  });

  test('is hidden when scripts are off', () => {
    expect(root.querySelectorAll('noscript').map((n) => n.text).join('')).toMatch(
      /<style>\s*\.ask\s*\{\s*display:\s*none;?\s*\}\s*<\/style>/,
    );
  });

  test('does not load the human check with the page', () => {
    for (const s of root.querySelectorAll('script')) {
      expect(s.getAttribute('src') ?? '').not.toContain('challenges.cloudflare.com');
    }
  });

  test('hidden parts stay hidden and long text wraps', () => {
    const css = builtCss();
    expect(css).toMatch(/\.ask \[hidden\]\{display:none\}/);
    for (const sel of ['.ask-question', '.ask-answer', '.ask-sources']) {
      const rules = css.match(new RegExp(`[^}]*\\${sel}[^{]*\\{[^}]*\\}`, 'g')) ?? [];
      expect(rules.some((r) => /overflow-wrap:\s*anywhere/.test(r)), sel).toBe(true);
    }
  });
});
