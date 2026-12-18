// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { initDetails } from '../../src/scripts/details';

function setup(initialHash = '') {
  document.body.innerHTML = `
    <a class="details-link" href="#x">details</a>
    <section class="details" id="x" role="dialog">
      <div class="details-panel">
        <a class="details-close" href="#">[close]</a>
        <p class="inner">text</p>
      </div>
    </section>`;
  location.hash = initialHash;
}

const hashChange = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
const isClosed = () => location.hash === '' || location.hash === '#';

beforeEach(() => {
  location.hash = '';
});

test('opening via hash moves focus to the close link', () => {
  setup();
  initDetails(document);
  location.hash = '#x';
  hashChange();
  expect(document.activeElement).toBe(document.querySelector('#x .details-close'));
});

test('Escape closes an open panel', () => {
  setup('#x');
  initDetails(document);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(isClosed()).toBe(true);
});

test('Escape does nothing when no panel is open', () => {
  setup('#elsewhere');
  initDetails(document);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(location.hash).toBe('#elsewhere');
});

test('clicking the backdrop closes; clicking inside the panel does not', () => {
  setup('#x');
  initDetails(document);
  document.querySelector<HTMLElement>('#x .inner')!.click();
  expect(location.hash).toBe('#x');
  document.querySelector<HTMLElement>('section#x')!.click();
  expect(isClosed()).toBe(true);
});

test('unknown hash does not throw', () => {
  setup('#foo');
  expect(() => {
    initDetails(document);
    hashChange();
  }).not.toThrow();
});

test('initial hash pointing at a panel focuses its close link', () => {
  setup('#x');
  initDetails(document);
  expect(document.activeElement).toBe(document.querySelector('#x .details-close'));
});
