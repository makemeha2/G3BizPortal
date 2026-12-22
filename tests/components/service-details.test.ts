import { experimental_AstroContainer } from 'astro/container';
import { parse } from 'node-html-parser';
import { describe, expect, test } from 'vitest';
import ServiceDetails from '../../src/components/ServiceDetails.astro';
import type { Service } from '../../src/data/types';

const base: Service = {
  id: 'x',
  name: 'X Service',
  status: 'archived',
  summary: 'sum',
  description: '설명 문단입니다.',
  screenshots: [],
};

async function render(service: Service) {
  const container = await experimental_AstroContainer.create();
  const html = await container.renderToString(ServiceDetails, { props: { service }, partial: true });
  return parse(html);
}

const labels = (root: ReturnType<typeof parse>, table: string) =>
  root.querySelectorAll(`${table} th`).map((th) => th.text.trim());

const shot = { src: '/shots/x/1.jpg', alt: 'one', width: 1280, height: 800 };

describe('ServiceDetails', () => {
  test('is a labelled region with the service id', async () => {
    const panel = (await render(base)).querySelector('.svc-panel')!;
    expect(panel.id).toBe('x');
    expect(panel.getAttribute('role')).toBe('region');
    expect(panel.getAttribute('aria-label')).toContain('X Service');
  });

  test('a minimal service shows only its description: no empty parts', async () => {
    const panel = (await render(base)).querySelector('.svc-panel')!;
    expect(panel.text.trim()).toBe('설명 문단입니다.');
    expect(panel.querySelectorAll('table, .details-why, .details-shots')).toHaveLength(0);
  });

  test('order: why, description, facts, screenshots, stack', async () => {
    const root = await render({
      ...base,
      why: '필요해서',
      since: '2026',
      stack: [{ label: 'front', value: 'React 19' }],
      screenshots: [shot],
    });
    const order = root
      .querySelector('.svc-panel')!
      .childNodes.filter((n) => 'classList' in n)
      .map((n) => (n as unknown as { classList: { value: string[] } }).classList.value[0]);
    expect(order).toEqual(['details-why', 'details-desc', 'details-info', 'details-shots', 'details-stack']);
    expect(root.querySelector('.details-why')?.text).toMatch(/왜 만들었나\s*필요해서/);
  });

  test('facts appear only when set, with links to site and repository', async () => {
    const root = await render({
      ...base,
      url: 'https://x.example',
      repo: 'https://github.com/x/y',
      since: '2026',
      period: '2024 – 2025',
    });
    expect(labels(root, '.details-info')).toEqual(['사이트', 'GitHub', '시작', '운영 기간']);
    expect(root.querySelectorAll('.details-info a').map((a) => a.getAttribute('href'))).toEqual([
      'https://x.example',
      'https://github.com/x/y',
    ]);
  });

  test('stack rows keep their labels and data order', async () => {
    const root = await render({
      ...base,
      stack: [
        { label: 'front', value: 'React 19' },
        { label: 'back', value: 'Spring Boot 3' },
      ],
    });
    expect(labels(root, '.details-stack')).toEqual(['front', 'back']);
    expect(root.querySelector('.details-stack')?.text).toContain('Spring Boot 3');
  });

  test('n screenshots → n lazy images with alt and size', async () => {
    const shots = [
      { src: '/shots/x/1.jpg', alt: 'one', width: 1280, height: 800 },
      { src: '/shots/x/2.jpg', alt: 'two', width: 640, height: 400 },
    ];
    const root = await render({ ...base, screenshots: shots });
    const imgs = root.querySelectorAll('.details-shots img');
    expect(imgs).toHaveLength(2);
    imgs.forEach((img, i) => {
      expect(img.getAttribute('src')).toBe(shots[i].src);
      expect(img.getAttribute('alt')).toBe(shots[i].alt);
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('width')).toBe(String(shots[i].width));
      expect(img.getAttribute('height')).toBe(String(shots[i].height));
    });
  });
});
