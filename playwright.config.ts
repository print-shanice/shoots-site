import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { OWNER_PASSWORD } from './e2e/helpers'

const PORT = 3100
const COVER_PORT = 3101 // the same photos, with the front page opening on a cover photo
const DIR = path.resolve('.e2e')

// runs against a production build (npm run build) with generated photos, so nothing real is touched
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1, // tests share one server and its saved settings
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, dependencies: ['setup'], testIgnore: /cover\.spec\.ts/ },
    { name: 'cover', testMatch: /cover\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${COVER_PORT}` } },
  ],
  // servers start in order, so the fixture is written before the second one starts
  webServer: [
    { command: `node e2e/fixture.mjs && npx next start -H 127.0.0.1 -p ${PORT}`, port: PORT, cover: '', cache: 'cache' },
    { command: `npx next start -H 127.0.0.1 -p ${COVER_PORT}`, port: COVER_PORT, cover: 'alps-2026/a01', cache: 'cache-cover' },
  ].map(({ command, port, cover, cache }) => ({
    command,
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      STORE: 'local',
      SHOOTS_DIR: path.join(DIR, 'shoots'),
      SITE_DATA: path.join(DIR, 'site.json'),
      UPLOADS_DIR: path.join(DIR, 'uploads'),
      MEDIA_CACHE: path.join(DIR, cache),
      SHOOTS_COVER: cover,
      OWNER_PASSWORD,
      SESSION_SECRET: 'e2e-session-secret-that-is-long-enough',
      CRON_SECRET: '',
    },
  })),
})
