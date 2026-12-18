/**
 * Details panels open through CSS :target (works without JS).
 * This adds: Escape to close, backdrop click to close, focus on [close] when opened.
 */

function openPanel(doc: Document): HTMLElement | null {
  const id = decodeURIComponent(doc.defaultView?.location.hash.slice(1) ?? '');
  if (!id) return null;
  const el = doc.getElementById(id);
  return el && el.classList.contains('details') ? el : null;
}

function close(doc: Document): void {
  const win = doc.defaultView;
  if (win) win.location.hash = '';
}

function focusClose(doc: Document): void {
  openPanel(doc)?.querySelector<HTMLElement>('.details-close')?.focus();
}

export function initDetails(doc: Document): void {
  const win = doc.defaultView;
  if (!win) return;

  win.addEventListener('hashchange', () => focusClose(doc));

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openPanel(doc)) close(doc);
  });

  doc.addEventListener('click', (e) => {
    const panel = openPanel(doc);
    if (panel && e.target === panel) close(doc);
  });

  focusClose(doc);
}
