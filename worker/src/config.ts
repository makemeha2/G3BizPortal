import type { DailyCounter } from './counter';
import { parseBanned } from './text';

/** Bindings and settings as Cloudflare hands them over: all optional until checked. */
export interface Env {
  // Bindings from wrangler.jsonc.
  COUNTER?: DurableObjectNamespace<DailyCounter>;
  DB?: D1Database;
  SEARCH?: AiSearchInstance;
  // Variables edited in the Cloudflare dashboard.
  ASK_ENABLED?: string;
  ASK_MODEL?: string;
  ASK_EFFORT?: string;
  ASK_THRESHOLD?: string;
  // Public variables set in wrangler.jsonc (comma separated).
  ASK_ORIGINS?: string;
  ASK_HOSTNAMES?: string;
  // Secrets.
  VISITOR_LIMIT?: string;
  SITE_LIMIT?: string;
  BANNED_WORDS?: string;
  ANTHROPIC_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export interface Config {
  enabled: boolean;
  model: string;
  effort: 'low' | 'medium';
  visitorLimit: number;
  siteLimit: number;
  banned: string[];
  origins: string[];
  hostnames: string[];
  threshold: number;
}

export function readList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const readLimit = (raw: string | undefined): number | null =>
  /^[1-9]\d*$/.test(raw?.trim() ?? '') ? Number(raw) : null;

/** A match score between 0 and 1. A blank value is not zero. */
const readThreshold = (raw: string | undefined): number | null => {
  const value = raw?.trim() ? Number(raw) : Number.NaN;
  return value >= 0 && value <= 1 ? value : null;
};

/**
 * The config, or null and the names (never the values) of what is missing or
 * invalid, so nothing runs half configured.
 */
export function readConfig(env: Env): { config: Config | null; invalid: string[] } {
  const model = env.ASK_MODEL?.trim();
  const effort = env.ASK_EFFORT?.trim();
  const threshold = readThreshold(env.ASK_THRESHOLD);
  const visitorLimit = readLimit(env.VISITOR_LIMIT);
  const siteLimit = readLimit(env.SITE_LIMIT);
  const banned = parseBanned(env.BANNED_WORDS ?? '');
  const origins = readList(env.ASK_ORIGINS);
  const hostnames = readList(env.ASK_HOSTNAMES);

  const valid = {
    ASK_MODEL: Boolean(model),
    ASK_EFFORT: effort === 'low' || effort === 'medium',
    ASK_THRESHOLD: threshold !== null,
    ASK_ORIGINS: origins.length > 0,
    ASK_HOSTNAMES: hostnames.length > 0,
    VISITOR_LIMIT: visitorLimit !== null,
    SITE_LIMIT: siteLimit !== null,
    BANNED_WORDS: banned.length > 0,
    // The keys are only checked here; they never travel with the config.
    ANTHROPIC_API_KEY: Boolean(env.ANTHROPIC_API_KEY?.trim()),
    TURNSTILE_SECRET_KEY: Boolean(env.TURNSTILE_SECRET_KEY?.trim()),
  };
  const invalid = Object.entries(valid).flatMap(([name, ok]) => (ok ? [] : [name]));
  if (invalid.length) return { config: null, invalid };

  const config: Config = {
    enabled: env.ASK_ENABLED === 'true',
    // Checked above, which the type checker does not follow.
    model: model!,
    effort: effort as Config['effort'],
    visitorLimit: visitorLimit!,
    siteLimit: siteLimit!,
    threshold: threshold!,
    banned,
    origins,
    hostnames,
  };
  return { config, invalid };
}
