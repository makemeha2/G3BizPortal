// What the local evaluation Worker and the eval command say to each other.
// Types only, so the Node command can share them.

import type { AskReply, AskSource } from '../../src/data/ask';
import type { Result } from './store';

export interface EvalRequest {
  question: string;
  model: string;
  effort: 'low' | 'medium';
  threshold: number;
}

export interface EvalReply {
  status: AskReply['status'];
  /** What the history row would record. */
  result: Result | null;
  /** What a visitor would be shown. */
  answer: string | null;
  /** What Claude wrote, also when it was blocked or had no source. */
  draft: string | null;
  sources: AskSource[];
  chunks: { title: string; score: number }[];
  ms: number;
  tokens: { input: number; output: number };
  /** The kind of error behind a failure, never its message. */
  failure?: string;
}
