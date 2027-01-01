// The parts of the Cloudflare REST API the scripts use. The token and the
// account id never appear in an error. Nothing is ever created here but items.

import { DOCS_VERSION } from '../src/store.ts';
import type { RemoteItem } from './documents.ts';
import { Failure } from './private.ts';

/** The AI Search instance and the D1 database share this name. */
export const NAME = 'ask-ggg';
const INSTANCE = `/ai-search/namespaces/default/instances/${NAME}`;
/** Metadata the instance must declare, or it will not come back in the list. */
const METADATA_FIELDS = ['title', 'kind', 'url', 'hash'];

const RETRIES = 3;
const TIMEOUT = 90_000;

/** The list did not add up: it may only be lagging behind a change. */
export class IncompleteList extends Failure {}

export interface Options {
  token: string;
  accountId: string;
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<unknown>;
}

interface Reply<T> {
  success?: boolean;
  result: T;
  result_info?: { total_count?: number };
  errors?: { code?: number; message?: string }[];
}

export function cloudflare({ token, accountId, fetch, sleep }: Options) {
  const redact = (text: string) => text.replaceAll(token, '<token>').replaceAll(accountId, '<account>');

  /**
   * Retries only what may work next time: no connection, 429 and 5xx. A status in
   * `allow` counts as done; one in `allowOnRetry` only after an earlier try.
   */
  async function send<T>(
    what: string,
    path: string,
    init: RequestInit = {},
    { allow = [], allowOnRetry = [] }: { allow?: number[]; allowOnRetry?: number[] } = {},
  ): Promise<Reply<T> | null> {
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      let text: string;
      try {
        response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}${path}`, {
          ...init,
          headers: { authorization: `Bearer ${token}`, ...init.headers },
          signal: AbortSignal.timeout(TIMEOUT),
        });
        text = await response.text();
      } catch {
        if (attempt >= RETRIES) throw new Failure(`${what}: Cloudflare에 연결하지 못했습니다.`);
        await sleep(2000 * (attempt + 1));
        continue;
      }
      if (allow.includes(response.status) || (attempt > 0 && allowOnRetry.includes(response.status))) return null;
      let reply: Reply<T> | undefined;
      try {
        reply = JSON.parse(text) as Reply<T>;
      } catch {
        // Not JSON: the status says enough.
      }
      if (response.ok && reply?.success) return reply;
      if ((response.status === 429 || response.status >= 500) && attempt < RETRIES) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      const errors = (reply?.errors ?? []).map((e) => `${e.code ?? ''} ${e.message ?? ''}`.trim()).join('; ');
      throw new Failure(redact(`${what}: 실패했습니다 (HTTP ${response.status}). ${errors}`).slice(0, 500).trim());
    }
  }

  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  return {
    /** Fails unless the instance exists and keeps all the metadata. */
    async checkInstance(): Promise<void> {
      const reply = await send<{ custom_metadata?: { field_name: string }[] }>('AI Search 확인', INSTANCE, {}, { allow: [404] });
      if (!reply) throw new Failure(`AI Search에 ${NAME} 검색 공간이 없습니다.`);
      const fields = (reply.result.custom_metadata ?? []).map((field) => field.field_name.toLowerCase());
      const missing = METADATA_FIELDS.filter((field) => !fields.includes(field));
      if (missing.length) {
        throw new Failure(`AI Search ${NAME}의 custom_metadata에 ${missing.join(', ')} 항목(text)이 없습니다.`);
      }
    },

    /** Every item. Pages are read in an order that indexing does not reshuffle. */
    async listItems(): Promise<RemoteItem[]> {
      type Raw = { id: string; key: string; status: string; metadata?: { hash?: unknown } | null };
      const items = new Map<string, RemoteItem>();
      for (let page = 1; ; page++) {
        const reply = (await send<Raw[]>('문서 목록', `${INSTANCE}/items?page=${page}&per_page=50&sort_by=modified_at`))!;
        for (const { id, key, status, metadata } of reply.result) {
          const hash = typeof metadata?.hash === 'string' ? metadata.hash : undefined;
          items.set(id, { id, key, status, hash });
        }
        const total = reply.result_info?.total_count;
        if (total !== undefined && items.size >= total) break;
        if (!reply.result.length) {
          // A missed item would never be deleted, so a short list is an error.
          if (total !== undefined) throw new IncompleteList('문서 목록을 끝까지 읽지 못했습니다.');
          break;
        }
      }
      return [...items.values()];
    },

    async deleteItem(id: string): Promise<void> {
      // Already gone (an earlier try got through) is fine.
      await send('문서 지우기', `${INSTANCE}/items/${encodeURIComponent(id)}`, { method: 'DELETE' }, { allow: [404] });
    },

    async uploadItem(name: string, content: string, metadata: Record<string, string>): Promise<void> {
      const form = new FormData();
      form.set('metadata', JSON.stringify(metadata));
      // The caller polls the list, so the request does not wait for indexing.
      form.set('wait_for_completion', 'false');
      form.set('file', new Blob([content], { type: 'text/markdown' }), name);
      // 409 on a retry: an earlier try was stored and its reply was lost. The final
      // comparison of the list still checks what is there.
      await send(`${name} 올리기`, `${INSTANCE}/items`, { method: 'POST', body: form }, { allowOnRetry: [409] });
    },

    /** The D1 database with exactly this name. */
    async database() {
      const reply = (await send<{ uuid: string; name: string }[]>('D1 확인', `/d1/database?name=${NAME}`))!;
      const found = reply.result.find((db) => db.name === NAME);
      if (!found) throw new Failure(`D1에 ${NAME} 데이터베이스가 없습니다.`);

      return {
        async query<Row>(sql: string, params: string[] = []): Promise<Row[]> {
          const answer = (await send<{ success?: boolean; results?: Row[] }[]>(
            'D1 요청',
            `/d1/database/${found.uuid}/query`,
            json({ sql, params }),
          ))!;
          if (answer.result[0]?.success === false) throw new Failure('D1 요청: 실패했습니다.');
          return answer.result[0]?.results ?? [];
        },
      };
    },
  };
}

export type Cloudflare = ReturnType<typeof cloudflare>;
export type Database = Awaited<ReturnType<Cloudflare['database']>>;

/** The version of the uploaded documents, undefined before the first upload. */
export async function readDocsVersion(db: Database): Promise<string | undefined> {
  const [row] = await db.query<{ value: string }>('SELECT value FROM meta WHERE name = ?', [DOCS_VERSION]);
  return row?.value;
}
