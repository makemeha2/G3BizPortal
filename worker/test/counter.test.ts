import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/config';
import { alarmTime, dayKey, visitorPrefix, type DailyCounter } from '../src/counter';

// Obviously fake limits and documentation-range addresses only.
const limits = { visitor: 2, site: 3 };
const ip = (n: number) => `203.0.113.${n}`;

let objects = 0;
/** Storage lasts for the whole test file, so every test takes its own object. */
const fresh = () => (env as Env).COUNTER!.getByName(`test-${++objects}`);

/** Everything the object has stored, as text. */
const dump = (stub: DurableObjectStub<DailyCounter>) =>
  runInDurableObject(stub, async (_, state) => {
    const tables = state.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'")
      .toArray();
    const rows = tables.map(({ name }) => state.storage.sql.exec(`SELECT * FROM "${name}"`).toArray());
    const entries = [...state.storage.kv.list()];
    return JSON.stringify([tables, rows, entries], (_, value) =>
      value instanceof ArrayBuffer || value instanceof Uint8Array
        ? new TextDecoder().decode(value)
        : value,
    );
  });

const alarmOf = (stub: DurableObjectStub<DailyCounter>) =>
  runInDurableObject(stub, (_, state) => state.storage.getAlarm());

const secretOf = (stub: DurableObjectStub<DailyCounter>) =>
  runInDurableObject(stub, (_, state) => state.storage.kv.get<string>('secret'));

describe('dayKey', () => {
  it('turns over at Korean midnight', () => {
    expect(dayKey(new Date('2027-01-01T14:59:59.999Z'))).toBe('2027-01-01');
    expect(dayKey(new Date('2027-01-01T15:00:00.000Z'))).toBe('2027-01-02');
  });
});

describe('alarmTime', () => {
  it('is 01:00 Korean time on the day after, however early or late the first use', () => {
    const expected = Date.parse('2027-01-03T01:00:00+09:00');
    for (const time of ['00:00', '00:30', '01:00', '23:59']) {
      expect(alarmTime(new Date(`2027-01-02T${time}:00+09:00`))).toBe(expected);
    }
  });
});

describe('visitorPrefix', () => {
  it('keeps an IPv4 address whole', () => {
    expect(visitorPrefix('203.0.113.7')).toBe('203.0.113.7');
  });

  it('cuts IPv6 to its /64, however the address is spelled', () => {
    const spellings = [
      '2001:db8:0:1::1',
      '2001:DB8:0:1::2',
      '2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd',
      '2001:db8::1:0:0:0:9',
    ];
    expect(new Set(spellings.map(visitorPrefix))).toEqual(new Set(['2001:db8:0:1::/64']));
    expect(visitorPrefix('2001:db8:0:2::1')).not.toBe(visitorPrefix('2001:db8:0:1::1'));
    expect(visitorPrefix('::1')).toBe('0:0:0:0::/64');
  });

  it('reads an IPv4-mapped address as that IPv4 address', () => {
    for (const mapped of ['::ffff:203.0.113.7', '::FFFF:cb00:7107', '0:0:0:0:0:ffff:203.0.113.7']) {
      expect(visitorPrefix(mapped)).toBe('203.0.113.7');
    }
  });

  it('counts everything it cannot read as one visitor', () => {
    const bad = ['', '   ', 'unknown', '999.1.1.1', '1', '0x7f.1', 'a:b', '::1]:80', 'fe80::1%eth0'];
    expect(new Set(bad.map(visitorPrefix))).toEqual(new Set(['unknown']));
  });
});

describe('DailyCounter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stops one visitor at the visitor limit', async () => {
    const counter = fresh();
    expect(await counter.take(ip(1), limits)).toBe('ok');
    expect(await counter.take(ip(1), limits)).toBe('ok');
    expect(await counter.take(ip(1), limits)).toBe('visitor');
  });

  it('stops everyone at the site limit', async () => {
    const counter = fresh();
    for (const n of [1, 2, 3]) expect(await counter.take(ip(n), limits)).toBe('ok');
    expect(await counter.take(ip(4), limits)).toBe('site');
  });

  it('names the visitor limit when both are reached', async () => {
    const counter = fresh();
    for (const n of [1, 1, 2]) await counter.take(ip(n), limits);
    expect(await counter.take(ip(1), limits)).toBe('visitor');
  });

  it('counts a blocked request on neither side', async () => {
    const counter = fresh();
    await counter.take(ip(1), limits);
    await counter.take(ip(1), limits);

    let before = await dump(counter);
    expect(await counter.take(ip(1), limits)).toBe('visitor');
    expect(await dump(counter)).toBe(before);

    await counter.take(ip(2), limits);
    before = await dump(counter);
    expect(await counter.take(ip(3), limits)).toBe('site');
    expect(await dump(counter)).toBe(before);
  });

  it('counts two addresses in one IPv6 /64 as one visitor', async () => {
    const counter = fresh();
    expect(await counter.take('2001:db8:0:1::1', limits)).toBe('ok');
    expect(await counter.take('2001:DB8:0:1:ffff::2', limits)).toBe('ok');
    expect(await counter.take('2001:0db8:0000:0001::3', limits)).toBe('visitor');
  });

  it('counts unreadable addresses as one visitor', async () => {
    const counter = fresh();
    expect(await counter.take('', limits)).toBe('ok');
    expect(await counter.take('nonsense', limits)).toBe('ok');
    expect(await counter.take('', limits)).toBe('visitor');
  });

  it('lets exactly the limit through when calls arrive at once', async () => {
    const same = fresh();
    const one = await Promise.all(Array.from({ length: 10 }, () => same.take(ip(1), limits)));
    expect(one.filter((r) => r === 'ok')).toHaveLength(limits.visitor);

    const many = fresh();
    const all = await Promise.all(Array.from({ length: 10 }, (_, n) => many.take(ip(n), limits)));
    expect(all.filter((r) => r === 'ok')).toHaveLength(limits.site);
  });

  it('stores and logs no address', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level));
    const counter = fresh();
    const addresses = ['203.0.113.77', '2001:db8:abcd:12::99'];
    for (const address of addresses) await counter.take(address, limits);

    const stored = await dump(counter);
    expect(stored).toContain('secret');
    for (const text of [...addresses, ...addresses.map(visitorPrefix), '2001:db8']) {
      expect(stored).not.toContain(text);
    }
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it('sets the alarm at first use and never moves it', async () => {
    const counter = fresh();
    const before = alarmTime(new Date());
    await counter.take(ip(1), limits);
    const after = alarmTime(new Date());
    const alarm = await alarmOf(counter);
    expect([before, after]).toContain(alarm);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    try {
      await counter.take(ip(2), limits);
    } finally {
      vi.useRealTimers();
    }
    expect(await alarmOf(counter)).toBe(alarm);
  });

  it('deletes everything at the alarm, secret included', async () => {
    const counter = fresh();
    await counter.take(ip(1), limits);
    await counter.take(ip(1), limits);
    const secret = await secretOf(counter);

    expect(await runDurableObjectAlarm(counter)).toBe(true);
    expect(await dump(counter)).toBe('[[],[],[]]');
    expect(await alarmOf(counter)).toBeNull();

    expect(await counter.take(ip(1), limits)).toBe('ok');
    expect(await secretOf(counter)).not.toBe(secret);
    expect(await alarmOf(counter)).not.toBeNull();
  });

  it('starts over if the day is wiped while an address is being hashed', async () => {
    const counter = fresh();
    await counter.take(ip(1), limits);
    await runInDurableObject(counter, async (instance: DailyCounter, state) => {
      const sign = crypto.subtle.sign.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, 'sign').mockImplementationOnce(async (...args) => {
        await state.storage.deleteAll();
        return sign(...args);
      });
      expect(await instance.take(ip(1), limits)).toBe('ok');
    });

    expect(await alarmOf(counter)).not.toBeNull();
    expect(await counter.take(ip(1), limits)).toBe('ok');
    expect(await counter.take(ip(1), limits)).toBe('visitor');
  });
});
