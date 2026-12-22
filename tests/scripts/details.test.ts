// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from 'vitest';
import { initDetails as realInit } from '../../src/scripts/details';

let cleanups: Array<() => void> = [];
const initDetails = (doc: Document) => cleanups.push(realInit(doc));
afterEach(() => {
  cleanups.forEach((c) => c());
  cleanups = [];
});

const item = (id: string) => `
  <li class="svc" data-service="${id}">
    <a class="svc-more" data-toggle="${id}" href="#${id}" aria-expanded="false"><span class="more-label">자세히</span></a>
    <div class="svc-panel" id="${id}">${id} body</div>
  </li>`;
const plant = (id: string) => `<a class="plant" data-toggle="${id}" href="#${id}" aria-expanded="false"><b>${id}</b></a>`;

function setup(initialHash = '') {
  document.documentElement.className = '';
  document.body.innerHTML = `<div>${plant('x')}${plant('y')}</div><ul>${item('x')}${item('y')}</ul><section id="now"></section>`;
  history.replaceState(null, '', `/${initialHash}`);
}

const more = (id: string) => document.querySelector<HTMLAnchorElement>(`.svc-more[data-toggle="${id}"]`)!;
const tree = (id: string) => document.querySelector<HTMLAnchorElement>(`.plant[data-toggle="${id}"]`)!;
const isOpen = (id: string) => document.getElementById(id)!.classList.contains('open');

let scrolledTo: Array<string | undefined> = [];
beforeEach(() => {
  scrolledTo = [];
  Element.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolledTo.push(this.dataset.service);
  };
  setup();
});

test('marks the page as scripted so CSS can stop using :target', () => {
  initDetails(document);
  expect(document.documentElement.classList.contains('js')).toBe(true);
});

test.each([
  ['자세히', more],
  ['plant', tree],
])('clicking %s opens the panel, marks both toggles and changes the label', (_, toggle) => {
  initDetails(document);
  (toggle('x').firstElementChild as HTMLElement).click();
  expect(isOpen('x')).toBe(true);
  expect(more('x').getAttribute('aria-expanded')).toBe('true');
  expect(tree('x').getAttribute('aria-expanded')).toBe('true');
  expect(more('x').textContent).toBe('접기');
  expect(scrolledTo).toEqual(['x']);
});

test('opening puts #id in the address without adding history', () => {
  initDetails(document);
  const before = history.length;
  more('x').click();
  expect(location.hash).toBe('#x');
  expect(history.length).toBe(before);
});

test('clicking again closes the row and clears the address hash', () => {
  initDetails(document);
  more('x').click();
  more('x').click();
  expect(isOpen('x')).toBe(false);
  expect(more('x').textContent).toBe('자세히');
  expect(more('x').getAttribute('aria-expanded')).toBe('false');
  expect(location.hash).toBe('');
});

test('opening one closes the other, wherever it was opened from', () => {
  initDetails(document);
  more('x').click();
  tree('y').click();
  expect(isOpen('x')).toBe(false);
  expect(more('x').textContent).toBe('자세히');
  expect(tree('x').getAttribute('aria-expanded')).toBe('false');
  expect(isOpen('y')).toBe(true);
  expect(location.hash).toBe('#y');
});

test('clicks with a modifier key are left to the browser', () => {
  initDetails(document);
  more('x').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  expect(isOpen('x')).toBe(false);
});

test('initial #id in the address opens that row and shows it', () => {
  setup('#y');
  initDetails(document);
  expect(scrolledTo).toEqual(['y']);
  expect(isOpen('y')).toBe(true);
  expect(more('y').getAttribute('aria-expanded')).toBe('true');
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
