import type { Site } from './types';

const ID_RE = /^[a-z0-9-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isPosInt = (n: number) => Number.isInteger(n) && n > 0;
const blank = (s: string) => s.trim() === '';

/** Returns a list of problems in the site data; empty when the data is valid. */
export function validateSite(site: Site): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  if (!DATE_RE.test(site.now.date)) errors.push(`now.date must be YYYY-MM-DD: "${site.now.date}"`);

  for (const c of site.contacts) {
    if (!c.url.startsWith('https://') && !c.url.startsWith('mailto:')) {
      errors.push(`contact url must be https:// or mailto: (${c.label}): "${c.url}"`);
    }
  }

  for (const s of site.services) {
    if (seen.has(s.id)) errors.push(`duplicate id: "${s.id}"`);
    seen.add(s.id);
    if (!ID_RE.test(s.id)) errors.push(`invalid id (use a-z, 0-9, -): "${s.id}"`);
    if (blank(s.summary)) errors.push(`${s.id}: summary is empty`);
    if (s.url !== undefined && !s.url.startsWith('https://')) errors.push(`${s.id}: url must be https: "${s.url}"`);
    if (s.screenshots.length > 3) errors.push(`${s.id}: at most 3 screenshots (has ${s.screenshots.length})`);
    for (const shot of s.screenshots) {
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
