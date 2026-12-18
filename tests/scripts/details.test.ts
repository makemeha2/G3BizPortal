// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from 'vitest';
import { initDetails as realInit } from '../../src/scripts/details';

let cleanups: Array<() => void> = [];
const initDetails = (doc: Document) => cleanups.push(realInit(doc));
afterEach(() => {
  cleanups.forEach((c) => c());
  cleanups = [];
});

function setup(initialHash = '') {
  document.documentElement.className = '';
  document.body.innerHTML = `
    <table><tbody>
      <tr data-service="x"><td><a class="details-link" href="#x" aria-controls="x" aria-expanded="false">i</a></td></tr>
      <tr class="svc-more" id="x"><td>x body</td></tr>
      <tr data-service="y"><td><a class="details-link" href="#y" aria-controls="y" aria-expanded="false">i</a></td></tr>
      <tr class="svc-more" id="y"><td>y body</td></tr>
    </tbody></table>`;
  history.replaceState(null, '', `/${initialHash}`);
}

const link = (id: string) => document.querySelector<HTMLAnchorElement>(`a[href="#${id}"]`)!;
const isOpen = (id: string) => document.getElementById(id)!.classList.contains('open');

beforeEach(() => setup());

test('marks the page as scripted so CSS can stop using :target', () => {
  initDetails(document);
  expect(document.documentElement.classList.contains('js')).toBe(true);
});

test('clicking a details link opens its row and marks it expanded', () => {
  initDetails(document);
  link('x').click();
  expect(isOpen('x')).toBe(true);
  expect(link('x').getAttribute('aria-expanded')).toBe('true');
  expect(document.querySelector('tr[data-service="x"]')!.classList.contains('is-open')).toBe(true);
});

test('opening puts #id in the address without adding history', () => {
  initDetails(document);
  const before = history.length;
  link('x').click();
  expect(location.hash).toBe('#x');
  expect(history.length).toBe(before);
});

test('clicking again closes the row and clears the address hash', () => {
  initDetails(document);
  link('x').click();
  link('x').click();
  expect(isOpen('x')).toBe(false);
  expect(link('x').getAttribute('aria-expanded')).toBe('false');
  expect(location.hash).toBe('');
});

test('several rows can be open at once', () => {
  initDetails(document);
  link('x').click();
  link('y').click();
  expect(isOpen('x')).toBe(true);
  expect(isOpen('y')).toBe(true);
});

test('initial #id in the address opens that row', () => {
  setup('#y');
  initDetails(document);
  expect(isOpen('y')).toBe(true);
  expect(link('y').getAttribute('aria-expanded')).toBe('true');
  expect(isOpen('x')).toBe(false);
});

test('hashchange to a service id opens that row', () => {
  initDetails(document);
  history.replaceState(null, '', '/#x');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(isOpen('x')).toBe(true);
});

test.each(['#foo', '#%', '#now'])('address %s opens nothing and does not throw', (hash) => {
  setup(hash);
  expect(() => initDetails(document)).not.toThrow();
  expect(isOpen('x') || isOpen('y')).toBe(false);
});
