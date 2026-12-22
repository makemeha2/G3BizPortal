import { STATUS_LABEL, TREE_KINDS, type Site } from './types';

const SITE_KEYS = ['title', 'tagline', 'about', 'now', 'contacts', 'services'];
const SERVICE_KEYS = ['id', 'name', 'url', 'status', 'summary', 'description', 'since', 'period', 'screenshots', 'repo', 'stack', 'why', 'tree', 'regrowing'];
const STACK_KEYS = ['label', 'value'];
const SHOT_KEYS = ['src', 'alt', 'width', 'height'];

function unknownKeys(obj: object, allowed: string[], where: string): string[] {
  return Object.keys(obj)
    .filter((k) => !allowed.includes(k))
    .map((k) => `${where}: unknown key "${k}" (typo?)`);
}

const ID_RE = /^[a-z0-9-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isPosInt = (n: number) => Number.isInteger(n) && n > 0;
const blank = (s: string) => s.trim() === '';

/** Returns a list of problems in the site data; empty when the data is valid. */
export function validateSite(site: Site): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  errors.push(...unknownKeys(site, SITE_KEYS, 'site'));
  if (!DATE_RE.test(site.now.date)) errors.push(`now.date must be YYYY-MM-DD: "${site.now.date}"`);

  for (const c of site.contacts) {
    if (!c.url.startsWith('https://') && !c.url.startsWith('mailto:')) {
      errors.push(`contact url must be https:// or mailto: (${c.label}): "${c.url}"`);
    }
  }

  for (const s of site.services) {
    errors.push(...unknownKeys(s, SERVICE_KEYS, s.id));
    if (!Object.hasOwn(STATUS_LABEL, s.status)) errors.push(`${s.id}: invalid status "${s.status}"`);
    if (seen.has(s.id)) errors.push(`duplicate id: "${s.id}"`);
    seen.add(s.id);
    if (!ID_RE.test(s.id)) errors.push(`invalid id (use a-z, 0-9, -): "${s.id}"`);
    if (blank(s.summary)) errors.push(`${s.id}: summary is empty`);
    if (s.why !== undefined && blank(s.why)) errors.push(`${s.id}: why is empty (remove it to hide the line)`);
    if (s.tree !== undefined) {
      if (!TREE_KINDS.includes(s.tree)) errors.push(`${s.id}: invalid tree "${s.tree}" (use ${TREE_KINDS.join(', ')})`);
      if (s.status !== 'running') errors.push(`${s.id}: tree only applies to running services (remove it)`);
    }
    if (s.regrowing && s.status !== 'archived') {
      errors.push(`${s.id}: regrowing only applies to archived services (remove it)`);
    }
    if (s.url !== undefined && !s.url.startsWith('https://')) errors.push(`${s.id}: url must be https: "${s.url}"`);
    if (s.repo !== undefined && !s.repo.startsWith('https://github.com/')) {
      errors.push(`${s.id}: repo must start with https://github.com/: "${s.repo}"`);
    }
    for (const row of s.stack ?? []) {
      errors.push(...unknownKeys(row, STACK_KEYS, `${s.id} stack`));
      if (blank(row.label ?? '') || blank(row.value ?? '')) errors.push(`${s.id}: stack row needs label and value`);
    }
    if (s.screenshots.length > 3) errors.push(`${s.id}: at most 3 screenshots (has ${s.screenshots.length})`);
    for (const shot of s.screenshots) {
      errors.push(...unknownKeys(shot, SHOT_KEYS, `${s.id} screenshot`));
      if (!shot.src.startsWith(`/shots/${s.id}/`)) {
        errors.push(`${s.id}: screenshot path must start with /shots/${s.id}/: "${shot.src}"`);
      }
      if (!isPosInt(shot.width) || !isPosInt(shot.height)) {
        errors.push(`${s.id}: screenshot size must be positive integers: ${shot.src}`);
      }
      if (blank(shot.alt)) errors.push(`${s.id}: screenshot alt is empty: ${shot.src}`);
    }
  }
  return errors;
}

/**
 * Build guard: throws if the data is invalid or a screenshot file is missing,
 * so a bad edit fails the Cloudflare Pages build instead of shipping silently.
 * `fileExists` receives the screenshot src (e.g. "/shots/orderfit/1.jpg").
 */
export function assertValidSite(site: Site, fileExists: (src: string) => boolean): void {
  const errors = validateSite(site);
  for (const s of site.services) {
    for (const shot of s.screenshots) {
      if (!fileExists(shot.src)) errors.push(`${s.id}: missing screenshot file public${shot.src}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`src/data/site.ts has problems:\n- ${errors.join('\n- ')}`);
  }
}
