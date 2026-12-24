import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Leave stress/direct Vitest runs automatic; explicit CLI options still override config.
const testWorkerLimits: Record<string, number> = { test: 4, 'test:serial': 1 }

export default defineConfig({
  base: '/aster-timetable/',
  plugins: [react(), tailwindcss()],
  server: {
    // Keep browser regressions offline without routing every request and disabling HTTP cache.
    headers: process.env.TOKI_BROWSER_REGRESSION === '1'
      ? {
        'Content-Security-Policy': "style-src 'self' 'unsafe-inline'; font-src 'self';",
        // Each regression run serves a fixed source snapshot; keep reloads out of the module request queue.
        'Cache-Control': 'max-age=3600',
      }
      : undefined,
  },
  test: {
    maxWorkers: testWorkerLimits[process.env.npm_lifecycle_event ?? ''],
    environment: 'node',
    // Diagnostic snapshots and browser artifacts can contain copied *.test.ts sources.
    exclude: [...configDefaults.exclude, 'tests/browser/**', 'test-results/**', 'artifacts/**', '.cache/**'],
  },
})
