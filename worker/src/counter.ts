import { DurableObject } from 'cloudflare:workers';

export interface Limits {
  visitor: number;
  site: number;
}

const HOUR = 3_600_000;
const KOREA = 9 * HOUR; // No daylight saving time.

/** The Korean calendar date, 'YYYY-MM-DD'. Names the day's counter object. */
export function dayKey(now: Date): string {
  return new Date(now.getTime() + KOREA).toISOString().slice(0, 10);
}

/** 01:00 Korean time on the day after `now`, in epoch milliseconds. */
export function alarmTime(now: Date): number {
  return Date.parse(`${dayKey(now)}T00:00:00+09:00`) + 25 * HOUR;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

/** The eight groups of an IPv6 address in one spelling, or null if it is not one. */
function ipv6Groups(ip: string): string[] | null {
  if (!ip.includes(':') || !/^[0-9a-f:.]+$/i.test(ip)) return null;
  let canonical: string;
  try {
    // The URL parser lowercases, drops leading zeros and turns a dotted tail into hex.
    canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = canonical.split('::').map((part) => (part ? part.split(':') : []));
  if (!tail) return head;
  return [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail];
}

/**
 * What one visitor is counted by: an IPv4 address whole, an IPv6 address by its
 * /64. Everything unreadable counts as the same visitor.
 */
export function visitorPrefix(ip: string): string {
  if (IPV4.test(ip)) return ip;
  const groups = ipv6Groups(ip);
  if (!groups) return 'unknown';
  if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
    const bytes = groups.slice(6).flatMap((group) => {
      const value = parseInt(group, 16);
      return [value >> 8, value & 0xff];
    });
    return bytes.join('.');
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

async function hmac(secret: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * One object per day, named by dayKey(). It keeps a secret, a total and a count
 * per hashed visitor, never an address, and deletes all of it at its alarm.
 * Nothing is cached in fields: the instance can outlive the deletion.
 */
export class DailyCounter extends DurableObject {
  /** Spends one question, unless a limit is reached: then nothing is counted. */
  async take(ip: string, limits: Limits): Promise<'ok' | 'visitor' | 'site'> {
    const prefix = visitorPrefix(ip);
    const { kv } = this.ctx.storage;

    for (;;) {
      const secret = await this.secret();
      const visitor = `visitor:${await hmac(secret, prefix)}`;
      // Hashing lets other events in. If the alarm wiped the day meanwhile, start
      // over, so nothing is ever written without an alarm to delete it.
      if (kv.get('secret') !== secret) continue;

      // No await from here on, so the check and the increment are one step.
      const mine = kv.get<number>(visitor) ?? 0;
      const all = kv.get<number>('site') ?? 0;
      if (mine >= limits.visitor) return 'visitor';
      if (all >= limits.site) return 'site';
      kv.put(visitor, mine + 1);
      kv.put('site', all + 1);
      return 'ok';
    }
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** The day's secret. Made on first use, together with the alarm. */
  private async secret(): Promise<string> {
    const saved = this.ctx.storage.kv.get<string>('secret');
    if (saved) return saved;

    const secret = crypto.randomUUID();
    this.ctx.storage.kv.put('secret', secret);
    // No await between the two writes: they are saved together or not at all.
    await this.ctx.storage.setAlarm(alarmTime(new Date()));
    return secret;
  }
}
