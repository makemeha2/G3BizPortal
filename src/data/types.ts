export type Status = 'running' | 'coming-soon' | 'archived';

export const STATUS_LABEL: Record<Status, string> = {
  running: 'running',
  'coming-soon': 'coming soon',
  archived: 'archived',
};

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
  /** If set, the name links here and details shows a "site" row */
  url?: string;
  /** Public GitHub repository; adds a GitHub icon and a details "source" row */
  repo?: string;
  status: Status;
  /** One line shown in the table */
  summary: string;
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
