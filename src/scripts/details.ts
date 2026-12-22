/**
 * Service details open as a panel (.svc-panel#<id>) below each service's row.
 * Two links toggle each panel: the plant in the grove and '자세히' in the list,
 * both marked data-toggle="<id>".
 *
 * Without JS, the links open their panel through CSS :target.
 * With JS, the <html> gets class "js" and panels open/close by class instead:
 * - one panel is open at a time; the open service is scrolled into view
 * - the address shows #id of the open panel (replaceState: no Back-button entries)
 * - an #id in the address on load, or a later hashchange, opens that panel
 */

function panelFor(doc: Document, id: string): HTMLElement | null {
  const el = id ? doc.getElementById(id) : null;
  return el && el.classList.contains('svc-panel') ? el : null;
}

function hashId(doc: Document): string {
  const raw = doc.defaultView?.location.hash.slice(1) ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function setOpen(doc: Document, panel: HTMLElement, open: boolean): void {
  panel.classList.toggle('open', open);
  for (const link of doc.querySelectorAll(`a[data-toggle="${panel.id}"]`)) {
    link.setAttribute('aria-expanded', String(open));
    const label = link.querySelector('.more-label');
    if (label) label.textContent = open ? '접기' : '자세히';
  }
}

function openOnly(doc: Document, panel: HTMLElement): void {
  for (const other of doc.querySelectorAll<HTMLElement>('.svc-panel.open')) {
    if (other !== panel) setOpen(doc, other, false);
  }
  setOpen(doc, panel, true);
  // Closing a panel further up moves the page, so always bring the open service back into view.
  panel.closest('.svc')?.scrollIntoView({ block: 'nearest' });
}

function setAddress(doc: Document, id: string | null): void {
  const win = doc.defaultView;
  if (!win) return;
  const base = win.location.pathname + win.location.search;
  win.history.replaceState(win.history.state, '', id ? `${base}#${id}` : base);
}

/** Wires up the panels; returns a function that removes the listeners again. */
export function initDetails(doc: Document): () => void {
  doc.documentElement.classList.add('js');
  const listeners = new AbortController();
  const { signal } = listeners;

  const openFromAddress = () => {
    const panel = panelFor(doc, hashId(doc));
    if (panel) openOnly(doc, panel);
  };

  doc.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // open in a new tab, etc.
    const link = (e.target as Element | null)?.closest?.<HTMLElement>('a[data-toggle]');
    const panel = link && panelFor(doc, link.dataset.toggle ?? '');
    if (!panel) return;
    e.preventDefault();
    if (panel.classList.contains('open')) {
      setOpen(doc, panel, false);
      if (hashId(doc) === panel.id) setAddress(doc, null);
    } else {
      openOnly(doc, panel);
      setAddress(doc, panel.id);
    }
  }, { signal });

  doc.defaultView?.addEventListener('hashchange', openFromAddress, { signal });
  openFromAddress();
  return () => listeners.abort();
}
