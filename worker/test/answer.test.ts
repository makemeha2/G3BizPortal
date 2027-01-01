import { describe, expect, it, vi } from 'vitest';
import { generate } from '../src/answer';
import { ClaudeError, type CallClaude, type ClaudeMessage } from '../src/claude';
import type { Config } from '../src/config';
import { PROMPT } from '../src/prompt';
import { searchDocs, type Chunk } from '../src/search';

// Made-up documents and a fake Claude only.
const config = { model: 'fake-model', effort: 'low' } as Config;
const chunk = (title: string, url?: string): Chunk => ({
  text: `${title} 본문`,
  score: 0.5,
  title,
  ...(url === undefined ? {} : { url }),
});
const chunks = [chunk('가짜 문서 1', 'https://g3biz.kr/'), chunk('가짜 문서 2')];

const cite = (...indexes: number[]) =>
  indexes.map((i) => ({ type: 'search_result_location', search_result_index: i }));

const reply = (content: ClaudeMessage['content'], stop_reason = 'end_turn'): ClaudeMessage => ({
  stop_reason,
  content,
  usage: { input_tokens: 2, output_tokens: 3 },
});

const fakeClaude = (message: ClaudeMessage) => vi.fn<CallClaude>(async () => message);

const draft = (message: ClaudeMessage, docs = chunks) =>
  generate(fakeClaude(message), config, '가짜 질문', docs, new AbortController().signal);

const cited = (...indexes: number[]) => reply([{ type: 'text', text: '가짜 답변', citations: cite(...indexes) }]);

describe('generate', () => {
  it('sends one search result per chunk and the question last', async () => {
    const call = fakeClaude(cited(0));
    const { signal } = new AbortController();
    await generate(call, config, '가짜 질문', chunks, signal);

    const result = (n: number) => ({
      type: 'search_result',
      source: `doc-${n}`,
      title: `가짜 문서 ${n}`,
      content: [{ type: 'text', text: `가짜 문서 ${n} 본문` }],
      citations: { enabled: true },
    });
    expect(call).toHaveBeenCalledWith(
      {
        model: 'fake-model',
        max_tokens: 3000,
        system: PROMPT,
        output_config: { effort: 'low' },
        messages: [
          {
            role: 'user',
            content: [result(1), result(2), { type: 'text', text: '방문자의 질문:\n가짜 질문' }],
          },
        ],
      },
      signal,
    );
  });

  it('never sends the stored file name to Claude', async () => {
    const search = async () => ({
      search_query: '가짜 질문',
      chunks: [{ id: '1', type: 'text', score: 0.5, text: '본문', item: { key: 'secret-file-name.md' } }],
    });
    const found = await searchDocs({ search } as unknown as AiSearchInstance, '가짜 질문', 0.3);
    const call = fakeClaude(cited(0));
    await generate(call, config, '가짜 질문', found, new AbortController().signal);
    expect(JSON.stringify(call.mock.calls[0]![0])).not.toContain('secret-file-name');
  });

  it('answers none without calling Claude when nothing was found', async () => {
    const call = fakeClaude(cited(0));
    await expect(generate(call, config, '가짜 질문', [], new AbortController().signal)).resolves.toEqual({
      kind: 'none',
    });
    expect(call).not.toHaveBeenCalled();
  });

  it('joins the text blocks, trims and lists sources in the order cited', async () => {
    const message = reply([
      { type: 'thinking' },
      { type: 'text', text: '\n첫 문장이고, ' },
      { type: 'text', text: '둘째 문장', citations: cite(1) },
      { type: 'text', text: '입니다.\n', citations: cite(0) },
    ]);
    await expect(draft(message)).resolves.toStrictEqual({
      kind: 'answer',
      answer: '첫 문장이고, 둘째 문장입니다.',
      sources: [{ title: '가짜 문서 2' }, { title: '가짜 문서 1', url: 'https://g3biz.kr/' }],
    });
  });

  it('lists a document once even when two of its chunks are cited', async () => {
    const same = [chunk('가짜 문서', 'https://g3biz.kr/'), chunk('가짜 문서', 'https://g3biz.kr/')];
    await expect(draft(cited(0, 1, 0), same)).resolves.toMatchObject({ sources: [{ title: '가짜 문서' }] });
    const result = await draft(cited(0, 1), same);
    expect(result.kind === 'answer' && result.sources).toHaveLength(1);
  });

  it('keeps documents apart when only the title matches', async () => {
    const two = [chunk('가짜 문서', 'https://g3biz.kr/'), chunk('가짜 문서', 'https://blog.g3biz.kr/')];
    const result = await draft(cited(0, 1), two);
    expect(result.kind === 'answer' && result.sources).toHaveLength(2);
  });

  it('keeps only the title when the url is not allowed', async () => {
    const result = await draft(cited(0), [chunk('가짜 문서', 'https://example.com/')]);
    expect(result.kind === 'answer' && result.sources).toStrictEqual([{ title: '가짜 문서' }]);
  });

  it('lists one source when two disallowed urls leave the same title', async () => {
    const two = [chunk('가짜 문서', 'https://example.com/1'), chunk('가짜 문서', 'https://example.com/2')];
    await expect(draft(cited(0, 1), two)).resolves.toMatchObject({ sources: [{ title: '가짜 문서' }] });
    const result = await draft(cited(0, 1), two);
    expect(result.kind === 'answer' && result.sources).toHaveLength(1);
  });

  it.each([
    ['there is no citation', reply([{ type: 'text', text: '가짜 답변' }])],
    ['citations are null', reply([{ type: 'text', text: '가짜 답변', citations: null as never }])],
    ['the index is unknown', cited(2, -1)],
    [
      'the citation has another type',
      reply([{ type: 'text', text: '가짜 답변', citations: [{ type: 'char_location', search_result_index: 0 }] }]),
    ],
    ['the text is empty', reply([{ type: 'text', text: ' \n', citations: cite(0) }])],
    ['Claude refused', reply([{ type: 'text', text: '가짜 답변', citations: cite(0) }], 'refusal')],
  ])('answers none when %s', async (_name, message) => {
    await expect(draft(message)).resolves.toEqual({ kind: 'none' });
  });

  it.each(['max_tokens', 'tool_use', 'pause_turn'])('throws on stop_reason %s', async (reason) => {
    const error = await draft(reply([{ type: 'text', text: '가짜 답변', citations: cite(0) }], reason)).catch((e) => e);
    expect(error).toBeInstanceOf(ClaudeError);
    expect(error.type).toBe(reason);
  });
});
