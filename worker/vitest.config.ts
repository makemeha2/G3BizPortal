import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The Workers project does not load wrangler.jsonc: tests must not bind the real
// AI Search (so they pass without a Cloudflare login) or read local .dev.vars.
export default defineConfig(async () => {
  // The real migration files, applied to the test database by the setup file.
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url).href));

  return {
    test: {
      projects: [
        {
          plugins: [
            cloudflareTest({
              main: './src/index.ts',
              remoteBindings: false,
              miniflare: {
                compatibilityDate: '2026-12-31',
                durableObjects: { COUNTER: { className: 'DailyCounter', useSQLite: true } },
                d1Databases: ['DB'],
                bindings: { TEST_MIGRATIONS: migrations },
              },
            }),
          ],
          test: { name: 'worker', include: ['test/**/*.test.ts'], setupFiles: ['./test/apply-migrations.ts'] },
        },
        {
          test: { name: 'scripts', environment: 'node', include: ['scripts/**/*.test.ts'] },
        },
      ],
    },
  };
});
