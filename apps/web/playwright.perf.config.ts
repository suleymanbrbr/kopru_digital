import { defineConfig } from '@playwright/test';

import temel from './playwright.config';

/**
 * Performans olcumleri: `pnpm perf` (mock modda build + start; `E2E_HAZIR=1` ile build atlanir).
 * Normal e2e kosusuna girmez (`testMatch: *.perf.ts`). Olcumler tek isciyle ve sirayla yapilir; yogun
 * veri senaryosu `mock_durum=yogun1` cerezi ile acilir (bkz. `src/sunucu/yogun-senaryo.ts`).
 */
export default defineConfig({
  ...temel,
  testDir: './perf',
  testMatch: '**/*.perf.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: false,
  reporter: 'list',
  timeout: 180_000,
  projects: temel.projects?.filter((p) => p.name === 'masaustu'),
});
