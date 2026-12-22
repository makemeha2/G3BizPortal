export type Status = 'running' | 'coming-soon' | 'archived';

export const STATUS_LABEL: Record<Status, string> = {
  running: '운영 중',
  'coming-soon': '출시 예정',
  archived: '종료',
};

/** Kinds of grown tree a running service can have */
export const TREE_KINDS = ['oak', 'pine', 'fruit'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

export interface Screenshot {
  /** Path under public/, e.g. "/shots/orderfit/1.jpg" */
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface StackRow {
  /** Short lowercase label, e.g. "front", "back", "data", "infra" */
  label: string;
  /** e.g. "React 19 · TypeScript · Vite" */
  value: string;
}

export interface Service {
  /** Lowercase slug: URL hash (#id) and screenshot folder name */
  id: string;
  name: string;
  /** If set, the list shows '사이트 열기' and details shows the address */
  url?: string;
  /** Public GitHub repository, shown in details */
  repo?: string;
  status: Status;
  /** One short line shown in the list */
  summary: string;
  /** One line on why it was made ('왜 만들었나'); hidden when missing */
  why?: string;
  /** Which tree stands for a running service; 'oak' when missing */
  tree?: TreeKind;
  /** Archived only: a successor is planned, so the stump grows a shoot */
  regrowing?: boolean;
  /** A few lines shown in the details panel */
  description: string;
  /** Free text, e.g. "2026" */
  since?: string;
  /** Free text, e.g. "2024 – 2025" (for archived services) */
  period?: string;
  /** Tech stack rows shown in the details panel */
  stack?: StackRow[];
  /** 0–3 images; 0 hides the screenshot area */
  screenshots: Screenshot[];
}

export interface Contact {
  label: string;
  url: string;
}

export interface Site {
  title: string;
  tagline: string;
  about: string[];
  now: { date: string; text: string };
  contacts: Contact[];
  services: Service[];
}
