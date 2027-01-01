import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { Env } from '../src/config';

// TEST_MIGRATIONS is added by vitest.config.ts. Applying twice does nothing.
const { DB, TEST_MIGRATIONS } = env as Env & { TEST_MIGRATIONS: D1Migration[] };
await applyD1Migrations(DB!, TEST_MIGRATIONS);
