import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Service, Site } from '../../src/data/types';
import { assertValidSite, validateSite } from '../../src/data/validate';
import { site } from '../../src/data/site';

function svc(over: Partial<Service> = {}): Service {
  return {
    id: 'orderfit',
    name: 'OrderFit',
    url: 'https://orderfit.biz',
    status: 'running',
    summary: '주문을 엑셀로',
    description: '설명',
    screenshots: [{ src: '/shots/orderfit/1.jpg', alt: '첫 화면', width: 1280, height: 800 }],
    ...over,
  };
}

function siteWith(over: Partial<Site> = {}): Site {
  return {
    title: 'GGG — Greater Good Grove',
    tagline: '태그라인',
    about: ['소개'],
    now: { date: '2026-12-18', text: '고민 중' },
    contacts: [
      { label: 'github', url: 'https://github.com/x' },
      { label: 'e-mail', url: 'mailto:a@b.c' },
    ],
    services: [svc()],
    ...over,
  };
}

const errorsFor = (s: Site) => validateSite(s).join('\n');

describe('validateSite', () => {
  test('accepts a valid site', () => {
    expect(validateSite(siteWith())).toEqual([]);
  });

  test('rejects duplicate ids', () => {
    expect(errorsFor(siteWith({ services: [svc(), svc()] }))).toContain('duplicate id');
  });

  test('rejects ids that are not lowercase slugs', () => {
    expect(errorsFor(siteWith({ services: [svc({ id: 'Order Fit', screenshots: [] })] }))).toContain('invalid id');
  });

  test('rejects more than 3 screenshots', () => {
    const shot = { src: '/shots/orderfit/1.jpg', alt: 'a', width: 1, height: 1 };
    expect(errorsFor(siteWith({ services: [svc({ screenshots: [shot, shot, shot, shot] })] }))).toContain(
      'at most 3 screenshots',
    );
  });

  test('rejects screenshots outside /shots/<id>/', () => {
    const shot = { src: '/img/1.jpg', alt: 'a', width: 1, height: 1 };
    expect(errorsFor(siteWith({ services: [svc({ screenshots: [shot] })] }))).toContain('screenshot path');
  });

  test('rejects non-positive-integer screenshot sizes', () => {
    const shot = { src: '/shots/orderfit/1.jpg', alt: 'a', width: 0, height: 1.5 };
    expect(errorsFor(siteWith({ services: [svc({ screenshots: [shot] })] }))).toContain('screenshot size');
  });

  test('rejects empty screenshot alt', () => {
    const shot = { src: '/shots/orderfit/1.jpg', alt: ' ', width: 1, height: 1 };
    expect(errorsFor(siteWith({ services: [svc({ screenshots: [shot] })] }))).toContain('alt');
  });

  test('rejects non-https service url', () => {
    expect(errorsFor(siteWith({ services: [svc({ url: 'http://orderfit.biz' })] }))).toContain('url must be https');
  });

  test('rejects contact url that is neither https nor mailto', () => {
    expect(errorsFor(siteWith({ contacts: [{ label: 'x', url: 'javascript:alert(1)' }] }))).toContain('contact url');
  });

  test('rejects now.date not in YYYY-MM-DD', () => {
    expect(errorsFor(siteWith({ now: { date: '2026.12.18', text: 'x' } }))).toContain('now.date');
  });

  test('rejects unknown service keys (typos like ulr)', () => {
    const typo = { ...svc(), ulr: 'https://x.example' } as unknown as Service;
    expect(errorsFor(siteWith({ services: [typo] }))).toContain('unknown key "ulr"');
  });

  test('rejects unknown site keys', () => {
    const typo = { ...siteWith(), contcts: [] } as unknown as Site;
    expect(errorsFor(typo)).toContain('unknown key "contcts"');
  });

  test('rejects invalid status', () => {
    const bad = svc({ status: 'archivd' as Service['status'] });
    expect(errorsFor(siteWith({ services: [bad] }))).toContain('invalid status');
  });

  test('accepts a github repo and stack rows', () => {
    const ok = svc({ repo: 'https://github.com/x/y', stack: [{ label: 'front', value: 'React' }] });
    expect(validateSite(siteWith({ services: [ok] }))).toEqual([]);
  });

  test('rejects a repo that is not a https://github.com/ url', () => {
    expect(errorsFor(siteWith({ services: [svc({ repo: 'https://gitlab.com/x/y' })] }))).toContain('repo');
  });

  test('rejects empty stack label or value', () => {
    const bad = svc({ stack: [{ label: 'front', value: ' ' }] });
    expect(errorsFor(siteWith({ services: [bad] }))).toContain('stack');
  });

  test('rejects unknown stack row keys', () => {
    const bad = svc({ stack: [{ label: 'front', value: 'React', vlaue: 'x' } as never] });
    expect(errorsFor(siteWith({ services: [bad] }))).toContain('unknown key "vlaue"');
  });

  test('accepts why, tree on running and regrowing on archived services', () => {
    const services = [
      svc({ why: '이유', tree: 'pine' }),
      svc({ id: 'old', status: 'archived', regrowing: true, screenshots: [] }),
    ];
    expect(validateSite(siteWith({ services }))).toEqual([]);
  });

  test('rejects an empty why', () => {
    expect(errorsFor(siteWith({ services: [svc({ why: ' ' })] }))).toContain('why is empty');
  });

  test('rejects an unknown tree', () => {
    expect(errorsFor(siteWith({ services: [svc({ tree: 'palm' as never })] }))).toContain('invalid tree "palm"');
  });

  test('rejects tree on a service that is not running', () => {
    const bad = svc({ status: 'coming-soon', tree: 'oak' });
    expect(errorsFor(siteWith({ services: [bad] }))).toContain('tree only applies to running');
  });

  test('rejects regrowing on a service that is not archived', () => {
    expect(errorsFor(siteWith({ services: [svc({ regrowing: true })] }))).toContain('regrowing only applies to archived');
  });

  test('rejects empty summary', () => {
    expect(errorsFor(siteWith({ services: [svc({ summary: '  ' })] }))).toContain('summary');
  });
});

describe('assertValidSite', () => {
  test('passes for valid data with existing files', () => {
    expect(() => assertValidSite(siteWith(), () => true)).not.toThrow();
  });

  test('throws listing validation errors', () => {
    expect(() => assertValidSite(siteWith({ now: { date: 'x', text: '' } }), () => true)).toThrow(/now\.date/);
  });

  test('throws when a screenshot file is missing', () => {
    expect(() => assertValidSite(siteWith(), () => false)).toThrow(/missing screenshot file/);
  });
});

describe('real site data', () => {
  test('passes validation', () => {
    expect(validateSite(site)).toEqual([]);
  });

  test('every screenshot file exists under public/', () => {
    for (const s of site.services) {
      for (const shot of s.screenshots) {
        expect(existsSync('public' + shot.src), shot.src).toBe(true);
      }
    }
  });
});
