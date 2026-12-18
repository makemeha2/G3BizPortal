/**
 * Service details open as a row right below each service (tr.svc-more#<id>).
 *
 * Without JS, a details link (#id) opens its row through CSS :target.
 * With JS, the <html> gets class "js" and rows open/close by class instead:
 * - clicking a details link toggles its row; several can be open at once
 * - the address shows #id of the last opened row (replaceState: no Back-button entries)
 * - an #id in the address on load, or a later hashchange, opens that row
 */

function rowFor(doc: Document, id: string): HTMLElement | null {
  const el = id ? doc.getElementById(id) : null;
  return el && el.classList.contains('svc-more') ? el : null;
}

function hashId(doc: Document): string {
  const raw = doc.defaultView?.location.hash.slice(1) ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function setOpen(doc: Document, row: HTMLElement, open: boolean): void {
  row.classList.toggle('open', open);
  row.previousElementSibling?.classList.toggle('is-open', open);
  doc.querySelector(`a.details-link[aria-controls="${row.id}"]`)?.setAttribute('aria-expanded', String(open));
}

function setAddress(doc: Document, id: string | null): void {
  const win = doc.defaultView;
  if (!win) return;
  const base = win.location.pathname + win.location.search;
  win.history.replaceState(win.history.state, '', id ? `${base}#${id}` : base);
}

/** Wires up the rows; returns a function that removes the listeners again. */
export function initDetails(doc: Document): () => void {
  doc.documentElement.classList.add('js');
  const listeners = new AbortController();
  const { signal } = listeners;

  const openFromAddress = () => {
    const row = rowFor(doc, hashId(doc));
    if (row) setOpen(doc, row, true);
  };

  doc.addEventListener('click', (e) => {
    const link = (e.target as Element | null)?.closest?.('a.details-link');
    if (!link) return;
    const row = rowFor(doc, link.getAttribute('aria-controls') ?? '');
    if (!row) return;
    e.preventDefault();
    const open = !row.classList.contains('open');
    setOpen(doc, row, open);
    if (open) setAddress(doc, row.id);
    else if (hashId(doc) === row.id) setAddress(doc, null);
  }, { signal });

  doc.defaultView?.addEventListener('hashchange', openFromAddress, { signal });
  openFromAddress();
  return () => listeners.abort();
}
