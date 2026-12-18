import { experimental_AstroContainer } from 'astro/container';
import { parse } from 'node-html-parser';
import { describe, expect, test } from 'vitest';
import DetailsPanel from '../../src/components/DetailsPanel.astro';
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
  const html = await container.renderToString(DetailsPanel, { props: { service }, partial: true });
  return parse(html);
}

const rowLabels = (root: ReturnType<typeof parse>) =>
  root.querySelectorAll('.details-info th').map((th) => th.text.trim());

describe('DetailsPanel', () => {
  test('is a labelled dialog section with the service id', async () => {
    const root = await render(base);
    const section = root.querySelector('section.details#x')!;
    expect(section.getAttribute('role')).toBe('dialog');
    const labelId = section.getAttribute('aria-labelledby')!;
    expect(root.querySelector(`#${labelId}`)?.text).toContain('X Service');
  });

  test('has a close link to # and the description', async () => {
    const root = await render(base);
    expect(root.querySelector('a.details-close')?.getAttribute('href')).toBe('#');
    expect(root.querySelector('.details-panel')?.text).toContain('설명 문단입니다.');
  });

  test('description comes first, before the info table and screenshots', async () => {
    const root = await render({
      ...base,
      screenshots: [{ src: '/shots/x/1.jpg', alt: 'one', width: 1280, height: 800 }],
    });
    const order = root
      .querySelector('.details-body')!
      .childNodes.filter((n) => 'classList' in n)
      .map((n) => (n as unknown as { classList: { value: string[] } }).classList.value[0]);
    expect(order).toEqual(['details-desc', 'details-info', 'details-shots']);
  });

  test('shows status label', async () => {
    const root = await render(base);
    expect(root.querySelector('.details-info')?.text).toContain('archived');
  });

  test('no url → no site row; url → site row linking to it', async () => {
    expect(rowLabels(await render(base))).not.toContain('site');
    const withUrl = await render({ ...base, url: 'https://x.example' });
    expect(rowLabels(withUrl)).toContain('site');
    expect(withUrl.querySelector('.details-info a')?.getAttribute('href')).toBe('https://x.example');
  });

  test('since and period rows appear only when set', async () => {
    expect(rowLabels(await render(base))).toEqual(['status']);
    expect(rowLabels(await render({ ...base, since: '2026', period: '2024 – 2025' }))).toEqual([
      'status',
      'since',
      'period',
    ]);
  });

  test('repo → source row linking to the repository', async () => {
    expect(rowLabels(await render(base))).not.toContain('source');
    const root = await render({ ...base, repo: 'https://github.com/x/y' });
    expect(rowLabels(root)).toContain('source');
    expect(root.querySelector('.details-info a[href="https://github.com/x/y"]')).not.toBeNull();
  });

  test('stack rows follow a stack heading, in data order', async () => {
    const root = await render({
      ...base,
      stack: [
        { label: 'front', value: 'React 19' },
        { label: 'back', value: 'Spring Boot 3' },
      ],
    });
    expect(rowLabels(root)).toEqual(['status', 'stack', 'front', 'back']);
    expect(root.querySelector('.details-info')?.text).toContain('Spring Boot 3');
  });

  test('no stack → no stack heading', async () => {
    expect(rowLabels(await render(base))).not.toContain('stack');
  });

  test('zero screenshots → no screenshot container', async () => {
    const root = await render(base);
    expect(root.querySelector('.details-shots')).toBeNull();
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
