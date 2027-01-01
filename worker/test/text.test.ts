import { describe, expect, it } from 'vitest';
import type { Config } from '../src/config';
import { PROMPT } from '../src/prompt';
import { decodePercent, hasBanned, normalize, parseBanned, questionKey, reuseVersion, sourceTexts } from '../src/text';

describe('normalize', () => {
  it('ignores spacing, punctuation and letter case', () => {
    expect(normalize('Order Fit은, 왜?')).toBe(normalize('orderfit은 왜'));
    expect(normalize('ＡＣＭＥ １２')).toBe('acme12');
  });

  it('keeps different questions different', () => {
    expect(normalize('왜 만들었나요')).not.toBe(normalize('어떻게 만들었나요'));
  });
});

describe('questionKey', () => {
  it('tells apart questions that differ by a symbol with a meaning', () => {
    const keys = ['C# 경험이 있나요?', 'C++ 경험이 있나요?', 'C 경험이 있나요?'].map(questionKey);
    expect(new Set(keys).size).toBe(3);
    expect(questionKey('1.5년 했나요?')).not.toBe(questionKey('15년 했나요?'));
  });

  it.each([
    ['c#경험이있나요', 'C# 경험이 있나요?'],
    ['Ｃ＃ 경험이 있나요？', 'C# 경험이 있나요?'],
    ['C # 경험이, 있나요!', 'C# 경험이 있나요?'],
    ['Ｃ＋＋ 경험이 있나요.', 'c++ 경험이 있나요'],
    ['１．５년 했나요?', '1.5 년 했나요'],
    ['경력은 15.', '경력은 15'],
    ['Node.js를 쓰나요...', 'nodejs를 쓰나요'],
  ])('makes no difference between %j and %j', (one, other) => {
    expect(questionKey(one)).toBe(questionKey(other));
  });

  it('is empty without a letter or digit', () => {
    for (const text of ['???', '#', '+ . +', '']) expect(questionKey(text)).toBe('');
  });
});

describe('sourceTexts', () => {
  it('gives the title and the address, as written and decoded', () => {
    const url = `https://g3biz.kr/${encodeURIComponent('가짜회사')}`;
    expect(sourceTexts([{ title: '제목' }, { title: '둘째', url }])).toEqual([
      '제목',
      '둘째',
      url,
      'https://g3biz.kr/가짜회사',
    ]);
  });

  it('decodes around an escape that is not valid', () => {
    const word = encodeURIComponent('홍길동');
    expect(decodePercent(`100%/%zz/${word}`)).toBe('100%/%zz/홍길동');
    expect(decodePercent(`%FF${word}`)).toBe('\uFFFD홍길동');
    expect(decodePercent('%EF%BB%BFa')).toBe('\uFEFFa');
  });
});

describe('parseBanned', () => {
  it('drops blank and symbol-only lines', () => {
    expect(parseBanned('홍길동\n\n - \n')).toEqual(['홍길동']);
    expect(parseBanned('\uFEFF가짜회사\r\n ACME \r\n***\r\n')).toEqual(['가짜회사', 'ACME']);
    expect(parseBanned('')).toEqual([]);
  });
});

describe('hasBanned', () => {
  it.each([
    ['홍 길-동 씨인가요', '홍길동'],
    ['가짜 회사에 다녔나요', '가짜회사'],
    ['ＡＣＭＥ', 'acme'],
    ['acme', 'ＡＣＭＥ'],
    ['A C M E Corp', 'acmecorp'],
    ['qz에서', 'QZ'],
    ['(QZ) 출신', 'qz'],
    ['a&b에서', 'A&B'],
    ['ab1cd', 'AB1CD'],
    ['xqzabcy', 'qzabc'],
    ['q z-a b c', 'qzabc'],
    ['acme에서', 'ACME.'],
    ['acme에서', ' (ACME), '],
    ['a&b에서', '"A&B"'],
  ])('finds the word in %j', (text, word) => {
    expect(hasBanned([text], [word])).toBe(true);
  });

  it.each([
    ['abqzcd', 'qz'],
    ['qz2', 'QZ'],
    ['q z', 'qz'],
    ['axb', 'a.b'],
    ['xacmey', 'acme'],
    ['ac me', 'acme'],
    ['ab에서', 'A&B'],
    ['아무 관계 없는 문장', '홍길동'],
  ])('does not find the word in %j', (text, word) => {
    expect(hasBanned([text], [word])).toBe(false);
  });

  it('checks every text and never matches with an empty list', () => {
    expect(hasBanned(['괜찮은 답', 'ACME 소개'], ['홍길동', 'acme'])).toBe(true);
    expect(hasBanned(['홍길', '동'], ['홍길동'])).toBe(false);
    expect(hasBanned(['홍길동'], [])).toBe(false);
  });
});

describe('reuseVersion', () => {
  const config: Config = {
    enabled: true,
    model: 'fake-model',
    effort: 'low',
    visitorLimit: 2,
    siteLimit: 3,
    banned: ['홍길동', '가짜회사'],
    origins: ['https://g3biz.kr'],
    hostnames: ['g3biz.kr'],
    threshold: 0.5,
  };

  it('is a SHA-256 hex digest that uses the shared prompt by default', async () => {
    const version = await reuseVersion('docs-1', config);
    expect(version).toMatch(/^[0-9a-f]{64}$/);
    expect(await reuseVersion('docs-1', config, PROMPT)).toBe(version);
  });

  it('changes when documents, model, effort, banned words or prompt change', async () => {
    const versions = await Promise.all([
      reuseVersion('docs-1', config),
      reuseVersion('docs-2', config),
      reuseVersion('docs-1', { ...config, model: 'other-model' }),
      reuseVersion('docs-1', { ...config, effort: 'medium' }),
      reuseVersion('docs-1', { ...config, banned: ['홍길동'] }),
      reuseVersion('docs-1', config, 'another prompt'),
    ]);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('ignores the order of banned words and does not reorder them', async () => {
    const banned = [...config.banned].reverse();
    expect(await reuseVersion('docs-1', { ...config, banned })).toBe(await reuseVersion('docs-1', config));
    expect(banned).toEqual(['가짜회사', '홍길동']);
  });
});
