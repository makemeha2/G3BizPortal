import { describe, expect, it } from 'vitest';
import { readConfig as readSettings, type Env } from '../src/config';
import { ASK_EXAMPLES, ASK_MAX_LENGTH, isAllowedLink } from '../../src/data/ask';

// Obviously fake values only: the repository is public.
const env: Env = {
  ASK_ENABLED: 'true',
  ASK_MODEL: 'fake-model',
  ASK_EFFORT: 'low',
  ASK_THRESHOLD: '0.5',
  ASK_ORIGINS: 'https://g3biz.kr, http://localhost:4321',
  ASK_HOSTNAMES: 'g3biz.kr,localhost',
  VISITOR_LIMIT: '2',
  SITE_LIMIT: '3',
  BANNED_WORDS: '홍길동\n가짜회사\n',
  ANTHROPIC_API_KEY: 'fake-api-key',
  TURNSTILE_SECRET_KEY: 'fake-turnstile-secret',
};

const readConfig = (from: Env) => readSettings(from).config;

describe('readConfig', () => {
  it('reads every value and leaves the two keys out', () => {
    expect(readConfig(env)).toEqual({
      enabled: true,
      model: 'fake-model',
      effort: 'low',
      visitorLimit: 2,
      siteLimit: 3,
      banned: ['홍길동', '가짜회사'],
      origins: ['https://g3biz.kr', 'http://localhost:4321'],
      hostnames: ['g3biz.kr', 'localhost'],
      threshold: 0.5,
    });
  });

  it('is enabled only for the exact value true', () => {
    for (const value of ['false', 'TRUE', '1', '', undefined]) {
      expect(readConfig({ ...env, ASK_ENABLED: value })?.enabled).toBe(false);
    }
  });

  it.each([
    'ASK_MODEL',
    'ASK_EFFORT',
    'ASK_THRESHOLD',
    'ASK_ORIGINS',
    'ASK_HOSTNAMES',
    'VISITOR_LIMIT',
    'SITE_LIMIT',
    'BANNED_WORDS',
    'ANTHROPIC_API_KEY',
    'TURNSTILE_SECRET_KEY',
  ] as const)('is null when %s is missing or blank', (name) => {
    expect(readConfig({ ...env, [name]: undefined })).toBeNull();
    expect(readConfig({ ...env, [name]: '  ' })).toBeNull();
  });

  it.each([
    ['VISITOR_LIMIT', 'two'],
    ['VISITOR_LIMIT', '2abc'],
    ['VISITOR_LIMIT', '0'],
    ['SITE_LIMIT', '-3'],
    ['SITE_LIMIT', '2.5'],
    ['ASK_EFFORT', 'high'],
    ['ASK_THRESHOLD', 'high'],
    ['ASK_THRESHOLD', '1.5'],
    ['ASK_THRESHOLD', '-0.1'],
    ['BANNED_WORDS', '\n - \n'],
  ] as const)('is null when %s is %j', (name, value) => {
    expect(readConfig({ ...env, [name]: value })).toBeNull();
  });
});

describe('readConfig invalid names', () => {
  it('are empty when everything is right, whether asking is on or off', () => {
    expect(readSettings(env).invalid).toEqual([]);
    expect(readSettings({ ...env, ASK_ENABLED: undefined }).invalid).toEqual([]);
  });

  it('list everything that is missing or invalid', () => {
    expect(readSettings({ ...env, ASK_EFFORT: 'high', SITE_LIMIT: undefined })).toEqual({
      config: null,
      invalid: ['ASK_EFFORT', 'SITE_LIMIT'],
    });
    expect(readSettings({}).invalid).toHaveLength(10);
  });
});

describe('shared site values', () => {
  it('has the three example questions within the length limit', () => {
    expect(ASK_EXAMPLES).toEqual([
      'OrderFit은 왜 만들었나요?',
      '어떤 일을 해왔나요?',
      'AI로 어떻게 개발하나요?',
    ]);
    expect(ASK_MAX_LENGTH).toBe(300);
  });

  it.each([
    'https://g3biz.kr/',
    'https://blog.g3biz.kr/posts/1?a=b#c',
    'https://orderfit.biz',
    'https://github.com/makemeha2',
    'https://github.com/makemeha2/G3BizPortal',
  ])('allows %s', (url) => {
    expect(isAllowedLink(url)).toBe(true);
  });

  it.each([
    'https://g3biz.kr.evil.com/',
    'https://evil.com/https://g3biz.kr/',
    'https://www.g3biz.kr/',
    'http://g3biz.kr/',
    'https://user@g3biz.kr/',
    'https://g3biz.kr@evil.com/',
    'https://g3biz.kr:8443/',
    'https://github.com/other',
    'https://github.com/makemeha2evil',
    'https://github.com/makemeha2/../other',
    'https://github.com/makemeha2/%2e%2e/other',
    'https:g3biz.kr',
    '//g3biz.kr/',
    'javascript:alert(1)',
    'not a url',
    '',
  ])('rejects %j', (url) => {
    expect(isAllowedLink(url)).toBe(false);
  });
});
