import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
    exclude: ['node_modules/**', '.next/**', 'e2e/**'],
    restoreMocks: true,
    unstubEnvs: true,
    coverage: {
      provider: 'v8',
      include: ['lib/**/*.ts', 'app/actions.ts', 'app/robots.ts', 'app/**/route.ts'],
      // talks to a live supabase project; exercised by npm run sync and the deployed site
      exclude: ['lib/store/supabase.ts', 'lib/store/index.ts', 'lib/types.ts'],
      reporter: ['text', 'html'],
      thresholds: { lines: 90, statements: 90, functions: 85, branches: 85 },
    },
  },
})
