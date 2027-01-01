// Shared by the Worker and the Node scripts: nothing Workers-only here.
import type { AskSource } from '../../src/data/ask';
import type { Config } from './config';
import { PROMPT } from './prompt.ts';

const fold = (text: string): string => text.normalize('NFKC').toLowerCase();

const strip = (folded: string): string => folded.replace(/[^\p{L}\p{N}]/gu, '');

/** Letters and digits only, so spacing, punctuation and case do not matter. */
export const normalize = (text: string): string => strip(fold(text));

/**
 * What makes two questions the same one: as `normalize`, but it keeps the symbols
 * that change the meaning (C# and C++, 1.5 and 15). Empty without a letter or digit.
 */
export function questionKey(text: string): string {
  const folded = fold(text);
  if (!strip(folded)) return '';
  return folded.replace(/[^\p{L}\p{N}+#.]/gu, '').replace(/(?<!\p{N})\.|\.(?!\p{N})/gu, '');
}

/**
 * Each run of escapes is decoded on its own, so a stray % elsewhere hides nothing.
 * Bytes that are not UTF-8 become U+FFFD and the rest of the run is still read.
 */
export const decodePercent = (text: string): string =>
  text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    const bytes = run.slice(1).split('%').map((hex) => Number.parseInt(hex, 16));
    return new TextDecoder('utf-8', { fatal: false, ignoreBOM: true }).decode(Uint8Array.from(bytes));
  });

/** What a reader may see of the sources: titles, and addresses as written and decoded. */
export const sourceTexts = (sources: AskSource[]): string[] =>
  sources.flatMap(({ title, url }) => (url === undefined ? [title] : [title, url, decodePercent(url)]));

/** One word per line. Lines with no letter or digit would match everything, so drop them. */
export function parseBanned(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => normalize(line));
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One text in the two forms the words are compared with. */
interface Seen {
  folded: string;
  stripped: string;
}

function matcher(word: string): (text: Seen) => boolean {
  const key = normalize(word);
  // A short Latin word turns up inside other words ("qz" in "abqzcd"),
  // so it only counts when no letter or digit touches it.
  if (/^[a-z0-9]{1,4}$/.test(key)) {
    // Punctuation around the entry ("ACME.") is not part of the word; inside it ("A&B") it is.
    const literal = fold(word).replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
    const alone = new RegExp(`(?<![a-z0-9])${escapeRegExp(literal)}(?![a-z0-9])`);
    return ({ folded }) => alone.test(folded);
  }
  return ({ stripped }) => key !== '' && stripped.includes(key);
}

export function hasBanned(texts: string[], banned: string[]): boolean {
  // Prepared once for each text, not once for each word: the list may be long.
  const seen = texts.map(fold).map((folded): Seen => ({ folded, stripped: strip(folded) }));
  return banned.map(matcher).some((matches) => seen.some(matches));
}

/** Saved answers are reused only while everything that shaped them is unchanged. */
export async function reuseVersion(
  docsVersion: string,
  c: Pick<Config, 'model' | 'effort' | 'banned'>,
  prompt: string = PROMPT,
): Promise<string> {
  const parts = JSON.stringify([docsVersion, c.model, c.effort, [...c.banned].sort(), prompt]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
